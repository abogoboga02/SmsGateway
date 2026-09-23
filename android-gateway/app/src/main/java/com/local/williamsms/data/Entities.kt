package com.local.williamsms.data

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index

@Entity(tableName = "batches", indices = [Index(value = ["clientRequestId"], unique = true)])
data class BatchEntity(
    @androidx.room.PrimaryKey val id: String,
    val clientRequestId: String,
    val payloadHash: String,
    val status: String,
    val simSlot: Int,
    val subscriptionId: Int,
    val createdAt: Long,
    val updatedAt: Long,
    val terminalAt: Long? = null
)

@Entity(
    tableName = "messages",
    foreignKeys = [
        ForeignKey(
            entity = BatchEntity::class,
            parentColumns = ["id"],
            childColumns = ["batchId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("batchId"), Index("status"), Index(value = ["clientMessageId", "batchId"], unique = true)]
)
data class MessageEntity(
    @androidx.room.PrimaryKey val id: String,
    val clientMessageId: String,
    val batchId: String,
    val toE164: String,
    val body: String,
    val simSlot: Int,
    val subscriptionId: Int,
    val status: String,
    val attemptCount: Int = 0,
    val segmentCount: Int,
    val nextAttemptAt: Long,
    val createdAt: Long,
    val updatedAt: Long,
    val sentAt: Long? = null,
    val deliveredAt: Long? = null,
    val errorCode: String? = null,
    val errorMessage: String? = null
)

@Entity(
    tableName = "callback_parts",
    primaryKeys = ["messageId", "kind", "partIndex"],
    foreignKeys = [
        ForeignKey(
            entity = MessageEntity::class,
            parentColumns = ["id"],
            childColumns = ["messageId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("messageId")]
)
data class CallbackPartEntity(
    val messageId: String,
    val kind: String,
    val partIndex: Int,
    val totalParts: Int,
    val resultCode: Int,
    val receivedAt: Long
)

@Entity(tableName = "idempotency")
data class IdempotencyEntity(
    @androidx.room.PrimaryKey val key: String,
    val payloadHash: String,
    val resourceType: String,
    val resourceId: String,
    val createdAt: Long
)

