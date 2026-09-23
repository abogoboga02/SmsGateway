package com.local.williamsms.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface GatewayDao {
    @Insert
    suspend fun insertBatch(batch: BatchEntity)

    @Insert
    suspend fun insertMessages(messages: List<MessageEntity>)

    @Insert
    suspend fun insertIdempotency(record: IdempotencyEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCallbackPart(part: CallbackPartEntity)

    @Update
    suspend fun updateMessage(message: MessageEntity)

    @Query("SELECT * FROM batches WHERE id = :id")
    suspend fun getBatch(id: String): BatchEntity?

    @Query("SELECT * FROM messages WHERE id = :id")
    suspend fun getMessage(id: String): MessageEntity?

    @Query("SELECT * FROM messages WHERE batchId = :batchId ORDER BY createdAt, id")
    suspend fun getBatchMessages(batchId: String): List<MessageEntity>

    @Query("SELECT * FROM idempotency WHERE `key` = :key")
    suspend fun getIdempotency(key: String): IdempotencyEntity?

    @Query("SELECT COUNT(*) FROM messages WHERE status IN ('queued', 'sending')")
    suspend fun activeQueueCount(): Int

    @Query("SELECT COUNT(*) FROM messages WHERE status IN ('queued', 'sending')")
    fun observeActiveQueueCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM messages WHERE status = 'unknown'")
    fun observeUnknownCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM messages WHERE status = 'sending'")
    suspend fun sendingCount(): Int

    @Query("SELECT * FROM messages WHERE status = 'queued' AND nextAttemptAt <= :now ORDER BY createdAt, id LIMIT 1")
    suspend fun nextQueued(now: Long): MessageEntity?

    @Query("SELECT * FROM callback_parts WHERE messageId = :messageId AND kind = :kind ORDER BY partIndex")
    suspend fun getCallbackParts(messageId: String, kind: String): List<CallbackPartEntity>

    @Query("DELETE FROM callback_parts WHERE messageId = :messageId")
    suspend fun deleteCallbackParts(messageId: String)

    @Query("UPDATE messages SET status = 'unknown', updatedAt = :now, errorCode = 'PROCESS_INTERRUPTED', errorMessage = 'Proses berhenti ketika status pengiriman belum pasti.' WHERE status = 'sending'")
    suspend fun recoverSendingAsUnknown(now: Long): Int

    @Query("UPDATE messages SET status = 'cancelled', updatedAt = :now WHERE batchId = :batchId AND status = 'queued'")
    suspend fun cancelQueued(batchId: String, now: Long): Int

    @Query("UPDATE batches SET status = :status, updatedAt = :now, terminalAt = :terminalAt WHERE id = :batchId")
    suspend fun updateBatchStatus(batchId: String, status: String, now: Long, terminalAt: Long?)

    @Query("DELETE FROM batches WHERE terminalAt IS NOT NULL AND terminalAt < :cutoff AND status IN ('completed', 'partial_failed', 'cancelled')")
    suspend fun deleteExpiredBatches(cutoff: Long): Int

    @Query("DELETE FROM idempotency WHERE createdAt < :cutoff")
    suspend fun deleteExpiredIdempotency(cutoff: Long): Int
}

