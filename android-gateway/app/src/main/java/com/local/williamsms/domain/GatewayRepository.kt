package com.local.williamsms.domain

import android.app.Activity
import android.telephony.SmsManager
import androidx.room.withTransaction
import com.local.williamsms.config.GatewayConfigStore
import com.local.williamsms.data.BatchEntity
import com.local.williamsms.data.CallbackPartEntity
import com.local.williamsms.data.GatewayDatabase
import com.local.williamsms.data.IdempotencyEntity
import com.local.williamsms.data.MessageEntity
import com.local.williamsms.sms.SimManager
import com.local.williamsms.sms.SmsSender
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class GatewayRepository(
    private val database: GatewayDatabase,
    private val simManager: SimManager,
    private val smsSender: SmsSender,
    private val config: GatewayConfigStore,
    private val json: Json
) {
    private val dao = database.gatewayDao()

    fun observeQueueCount(): Flow<Int> = dao.observeActiveQueueCount()
    fun observeUnknownCount(): Flow<Int> = dao.observeUnknownCount()
    suspend fun activeQueueCount(): Int = dao.activeQueueCount()

    suspend fun enqueueSingle(request: SendMessageRequest, idempotencyKey: String): MessageEntity {
        validateSingle(request, idempotencyKey)
        val payloadHash = hash(json.encodeToString(request))
        val subscriptionId = requireSubscription(request.simSlot)
        val now = System.currentTimeMillis()
        val batchId = "batch_${UUID.randomUUID()}"
        val message = MessageEntity(
            id = "sms_${UUID.randomUUID()}",
            clientMessageId = request.clientRequestId,
            batchId = batchId,
            toE164 = request.to,
            body = request.message,
            simSlot = request.simSlot,
            subscriptionId = subscriptionId,
            status = "queued",
            segmentCount = smsSender.segmentCount(subscriptionId, request.message),
            nextAttemptAt = now,
            createdAt = now,
            updatedAt = now
        )
        return database.withTransaction {
            val existing = dao.getIdempotency(idempotencyKey)
            if (existing != null) {
                if (existing.payloadHash != payloadHash) throw ApiException(409, "IDEMPOTENCY_CONFLICT", "Idempotency key pernah dipakai untuk payload lain.")
                return@withTransaction dao.getMessage(existing.resourceId)
                    ?: throw ApiException(500, "RESOURCE_MISSING", "Resource idempotency tidak ditemukan.")
            }
            requireQueueCapacity(1)
            dao.insertBatch(BatchEntity(batchId, request.clientRequestId, payloadHash, "queued", request.simSlot, subscriptionId, now, now))
            dao.insertMessages(listOf(message))
            dao.insertIdempotency(IdempotencyEntity(idempotencyKey, payloadHash, "message", message.id, now))
            message
        }
    }

    suspend fun enqueueBatch(request: SendBatchRequest, idempotencyKey: String): BatchEntity {
        validateBatch(request, idempotencyKey)
        val payloadHash = hash(json.encodeToString(request))
        val subscriptionId = requireSubscription(request.simSlot)
        val now = System.currentTimeMillis()
        val batchId = "batch_${UUID.randomUUID()}"
        val batch = BatchEntity(batchId, request.clientRequestId, payloadHash, "queued", request.simSlot, subscriptionId, now, now)
        val messages = request.messages.map { item ->
            MessageEntity(
                id = "sms_${UUID.randomUUID()}",
                clientMessageId = item.clientMessageId,
                batchId = batchId,
                toE164 = item.to,
                body = item.message,
                simSlot = request.simSlot,
                subscriptionId = subscriptionId,
                status = "queued",
                segmentCount = smsSender.segmentCount(subscriptionId, item.message),
                nextAttemptAt = now,
                createdAt = now,
                updatedAt = now
            )
        }
        return database.withTransaction {
            val existing = dao.getIdempotency(idempotencyKey)
            if (existing != null) {
                if (existing.payloadHash != payloadHash) throw ApiException(409, "IDEMPOTENCY_CONFLICT", "Idempotency key pernah dipakai untuk payload lain.")
                return@withTransaction dao.getBatch(existing.resourceId)
                    ?: throw ApiException(500, "RESOURCE_MISSING", "Resource idempotency tidak ditemukan.")
            }
            requireQueueCapacity(messages.size)
            dao.insertBatch(batch)
            dao.insertMessages(messages)
            dao.insertIdempotency(IdempotencyEntity(idempotencyKey, payloadHash, "batch", batch.id, now))
            batch
        }
    }

    suspend fun getMessage(id: String): MessageEntity = dao.getMessage(id)
        ?: throw ApiException(404, "MESSAGE_NOT_FOUND", "Pesan tidak ditemukan.")

    suspend fun getBatchResponse(id: String): BatchResponse {
        val batch = dao.getBatch(id) ?: throw ApiException(404, "BATCH_NOT_FOUND", "Batch tidak ditemukan.")
        val messages = dao.getBatchMessages(id)
        return BatchResponse(batch.id, calculateBatchStatus(messages), messages.map(::toMessageResponse))
    }

    suspend fun cancelBatch(id: String): BatchResponse {
        dao.getBatch(id) ?: throw ApiException(404, "BATCH_NOT_FOUND", "Batch tidak ditemukan.")
        val now = System.currentTimeMillis()
        dao.cancelQueued(id, now)
        reconcileBatch(id, now)
        return getBatchResponse(id)
    }

    suspend fun resolveUnknown(id: String, action: String): MessageEntity {
        val message = getMessage(id)
        if (message.status != "unknown") {
            throw ApiException(409, "MESSAGE_NOT_UNKNOWN", "Hanya pesan berstatus unknown yang dapat diselesaikan manual.")
        }
        val now = System.currentTimeMillis()
        val updated = when (action) {
            "mark_sent" -> message.copy(
                status = "sent",
                sentAt = now,
                updatedAt = now,
                errorCode = null,
                errorMessage = null
            )
            "requeue" -> message.copy(
                status = "queued",
                attemptCount = 0,
                nextAttemptAt = now,
                updatedAt = now,
                errorCode = "MANUAL_REQUEUE",
                errorMessage = "Dimasukkan ulang manual dengan risiko SMS duplikat."
            )
            else -> throw ApiException(400, "INVALID_RESOLUTION", "Action harus mark_sent atau requeue.")
        }
        dao.updateMessage(updated)
        dao.deleteCallbackParts(id)
        reconcileBatch(message.batchId, now)
        return updated
    }

    suspend fun recoverInterrupted() {
        dao.recoverSendingAsUnknown(System.currentTimeMillis())
    }

    suspend fun dispatchNext(): Boolean {
        if (dao.sendingCount() > 0) return false
        val now = System.currentTimeMillis()
        if (now - config.lastDispatchAt < config.sendDelayMs) return false
        val message = dao.nextQueued(now) ?: return false
        val activeSubscription = runCatching { simManager.requireSubscriptionId(message.simSlot) }.getOrNull()
        if (activeSubscription != message.subscriptionId) {
            dao.updateMessage(message.copy(
                status = "failed",
                updatedAt = now,
                errorCode = "SIM_CHANGED",
                errorMessage = "Subscription SIM berubah sejak pesan masuk antrean."
            ))
            reconcileBatch(message.batchId, now)
            return true
        }
        dao.deleteCallbackParts(message.id)
        dao.updateMessage(message.copy(
            status = "sending",
            attemptCount = message.attemptCount + 1,
            updatedAt = now,
            errorCode = null,
            errorMessage = null
        ))
        config.lastDispatchAt = now
        try {
            smsSender.send(message.id, message.subscriptionId, message.toE164, message.body)
        } catch (error: SecurityException) {
            markImmediateFailure(message.id, "SMS_PERMISSION_DENIED", "Izin SEND_SMS tidak tersedia.", retryable = false)
        } catch (error: UnsupportedOperationException) {
            markImmediateFailure(message.id, "SMS_NOT_SUPPORTED", "Perangkat tidak mendukung pengiriman SMS.", retryable = false)
        } catch (error: RuntimeException) {
            markImmediateFailure(message.id, "MODEM_REJECTED", error.message ?: "Modem menolak pengiriman.", retryable = false)
        }
        reconcileBatch(message.batchId, now)
        return true
    }

    suspend fun recordCallback(messageId: String, kind: String, partIndex: Int, totalParts: Int, resultCode: Int) {
        val message = dao.getMessage(messageId) ?: return
        if (kind == "sent" && message.status != "sending") return
        if (kind == "delivery" && message.status !in setOf("sending", "sent", "delivered")) return
        val now = System.currentTimeMillis()
        dao.insertCallbackPart(CallbackPartEntity(messageId, kind, partIndex, totalParts, resultCode, now))
        val parts = dao.getCallbackParts(messageId, kind)
        if (parts.size < totalParts) return

        if (kind == "sent") {
            val failed = parts.firstOrNull { it.resultCode != Activity.RESULT_OK }
            if (failed == null) {
                val deliveredParts = dao.getCallbackParts(messageId, "delivery")
                val delivered = deliveredParts.size >= totalParts && deliveredParts.all { it.resultCode == Activity.RESULT_OK }
                dao.updateMessage(message.copy(
                    status = if (delivered) "delivered" else "sent",
                    sentAt = now,
                    deliveredAt = if (delivered) now else null,
                    updatedAt = now,
                    errorCode = null,
                    errorMessage = null
                ))
            } else {
                val retryable = failed.resultCode in setOf(SmsManager.RESULT_ERROR_NO_SERVICE, SmsManager.RESULT_ERROR_RADIO_OFF)
                markImmediateFailure(messageId, resultCodeName(failed.resultCode), "Android melaporkan kegagalan pengiriman.", retryable)
            }
        } else if (kind == "delivery" && parts.all { it.resultCode == Activity.RESULT_OK }) {
            val latest = dao.getMessage(messageId) ?: return
            if (latest.status in setOf("sent", "delivered")) {
                dao.updateMessage(latest.copy(status = "delivered", deliveredAt = now, updatedAt = now))
            }
        }
        reconcileBatch(message.batchId, now)
    }

    suspend fun cleanup() {
        val cutoff = System.currentTimeMillis() - 7L * 24L * 60L * 60L * 1_000L
        dao.deleteExpiredBatches(cutoff)
        dao.deleteExpiredIdempotency(cutoff)
    }

    private suspend fun markImmediateFailure(messageId: String, code: String, description: String, retryable: Boolean) {
        val message = dao.getMessage(messageId) ?: return
        val now = System.currentTimeMillis()
        val shouldRetry = retryable && message.attemptCount <= config.retryLimit
        dao.updateMessage(message.copy(
            status = if (shouldRetry) "queued" else "failed",
            nextAttemptAt = if (shouldRetry) now + config.sendDelayMs else message.nextAttemptAt,
            updatedAt = now,
            errorCode = code,
            errorMessage = description
        ))
        if (shouldRetry) dao.deleteCallbackParts(messageId)
    }

    private suspend fun reconcileBatch(batchId: String, now: Long) {
        val messages = dao.getBatchMessages(batchId)
        val status = calculateBatchStatus(messages)
        val terminal = status in setOf("completed", "partial_failed", "cancelled")
        dao.updateBatchStatus(batchId, status, now, if (terminal) now else null)
    }

    private fun calculateBatchStatus(messages: List<MessageEntity>): String {
        if (messages.isEmpty()) return "queued"
        if (messages.all { it.status == "cancelled" }) return "cancelled"
        if (messages.any { it.status == "sending" }) return "running"
        if (messages.any { it.status == "queued" }) return if (messages.any { it.status in setOf("sent", "delivered", "failed", "unknown") }) "running" else "queued"
        if (messages.any { it.status in setOf("failed", "unknown") }) return "partial_failed"
        return "completed"
    }

    private fun toMessageResponse(message: MessageEntity): MessageResponse = MessageResponse(
        id = message.id,
        clientMessageId = message.clientMessageId,
        status = message.status,
        segmentCount = message.segmentCount,
        error = message.errorCode?.let { ApiError(it, message.errorMessage ?: "Pengiriman gagal.") }
    )

    private suspend fun requireQueueCapacity(additional: Int) {
        if (dao.activeQueueCount() + additional > MAX_QUEUE_MESSAGES) {
            throw ApiException(429, "QUEUE_CAPACITY_REACHED", "Antrean aktif mencapai batas $MAX_QUEUE_MESSAGES pesan.")
        }
    }

    private fun requireSubscription(slot: Int): Int {
        if (slot !in 1..2) throw ApiException(400, "INVALID_SIM_SLOT", "SIM harus 1 atau 2.")
        return try {
            simManager.requireSubscriptionId(slot)
        } catch (_: IllegalStateException) {
            throw ApiException(409, "SIM_NOT_AVAILABLE", "SIM $slot tidak aktif.")
        }
    }

    private fun validateSingle(request: SendMessageRequest, idempotencyKey: String) {
        requireUuid(request.clientRequestId, "clientRequestId")
        if (idempotencyKey != request.clientRequestId) throw ApiException(400, "IDEMPOTENCY_MISMATCH", "Idempotency-Key harus sama dengan clientRequestId.")
        validatePhone(request.to)
        validateMessage(request.message)
    }

    private fun validateBatch(request: SendBatchRequest, idempotencyKey: String) {
        requireUuid(request.clientRequestId, "clientRequestId")
        if (idempotencyKey != request.clientRequestId) throw ApiException(400, "IDEMPOTENCY_MISMATCH", "Idempotency-Key harus sama dengan clientRequestId.")
        if (request.messages.isEmpty() || request.messages.size > 100) throw ApiException(400, "INVALID_BATCH_SIZE", "Batch harus berisi 1 sampai 100 pesan.")
        val ids = mutableSetOf<String>()
        request.messages.forEach {
            if (!ids.add(it.clientMessageId)) throw ApiException(400, "DUPLICATE_CLIENT_MESSAGE_ID", "clientMessageId harus unik dalam batch.")
            validatePhone(it.to)
            validateMessage(it.message)
        }
    }

    private fun hash(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private fun resultCodeName(resultCode: Int): String = when (resultCode) {
        SmsManager.RESULT_ERROR_GENERIC_FAILURE -> "GENERIC_FAILURE"
        SmsManager.RESULT_ERROR_RADIO_OFF -> "RADIO_OFF"
        SmsManager.RESULT_ERROR_NULL_PDU -> "NULL_PDU"
        SmsManager.RESULT_ERROR_NO_SERVICE -> "NO_SERVICE"
        SmsManager.RESULT_ERROR_LIMIT_EXCEEDED -> "LIMIT_EXCEEDED"
        else -> "SMS_ERROR_$resultCode"
    }

    private companion object {
        const val MAX_QUEUE_MESSAGES = 1_000
    }
}
