package com.local.williamsms.domain

import kotlinx.serialization.Serializable

@Serializable
data class SendMessageRequest(
    val clientRequestId: String,
    val to: String,
    val message: String,
    val simSlot: Int
)

@Serializable
data class BatchMessageRequest(
    val clientMessageId: String,
    val to: String,
    val message: String
)

@Serializable
data class SendBatchRequest(
    val clientRequestId: String,
    val campaignId: String,
    val simSlot: Int,
    val messages: List<BatchMessageRequest>
)

@Serializable
data class ResourceAccepted(val id: String, val status: String)

@Serializable
data class ApiErrorBody(val error: ApiError)

@Serializable
data class ApiError(val code: String, val message: String, val details: List<ApiErrorDetail>? = null)

@Serializable
data class ApiErrorDetail(val field: String? = null, val message: String)

@Serializable
data class MessageResponse(
    val id: String,
    val clientMessageId: String,
    val status: String,
    val segmentCount: Int,
    val error: ApiError? = null
)

@Serializable
data class BatchResponse(
    val id: String,
    val status: String,
    val messages: List<MessageResponse>
)

@Serializable
data class SimResponse(val slot: Int, val subscriptionId: Int, val carrierName: String)

@Serializable
data class GatewayStatusResponse(
    val gatewayStatus: String,
    val deviceTimeUtc: String,
    val ipAddress: String,
    val port: Int,
    val queueCount: Int,
    val sims: List<SimResponse>,
    val version: String
)

@Serializable
data class GatewayConfigResponse(val sendDelayMs: Long, val retryLimit: Int)

@Serializable
data class UpdateGatewayConfigRequest(val sendDelayMs: Long, val retryLimit: Int)

@Serializable
data class ResolveUnknownRequest(val action: String)

class ApiException(val status: Int, val code: String, override val message: String) : RuntimeException(message)
