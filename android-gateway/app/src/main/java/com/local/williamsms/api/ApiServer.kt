package com.local.williamsms.api

import com.local.williamsms.BuildConfig
import com.local.williamsms.config.GatewayConfigStore
import com.local.williamsms.domain.ApiError
import com.local.williamsms.domain.ApiErrorBody
import com.local.williamsms.domain.ApiException
import com.local.williamsms.domain.GatewayConfigResponse
import com.local.williamsms.domain.GatewayRepository
import com.local.williamsms.domain.GatewayStatusResponse
import com.local.williamsms.domain.MessageResponse
import com.local.williamsms.domain.ResourceAccepted
import com.local.williamsms.domain.ResolveUnknownRequest
import com.local.williamsms.domain.SendBatchRequest
import com.local.williamsms.domain.SendMessageRequest
import com.local.williamsms.domain.SimResponse
import com.local.williamsms.domain.UpdateGatewayConfigRequest
import com.local.williamsms.security.ApiKeyStore
import com.local.williamsms.sms.SimManager
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.plugins.bodylimit.RequestBodyLimit
import io.ktor.server.plugins.PayloadTooLargeException
import io.ktor.server.plugins.origin
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.request.receiveText
import io.ktor.server.response.respond
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import java.time.Instant
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

class ApiServer(
    private val repository: GatewayRepository,
    private val simManager: SimManager,
    private val config: GatewayConfigStore,
    private val apiKeyStore: ApiKeyStore,
    private val json: Json
) {
    private var server: EmbeddedServer<*, *>? = null
    private val rateLimiter = RateLimiter()

    fun start() {
        if (server != null) return
        server = embeddedServer(CIO, host = "0.0.0.0", port = PORT) { module() }.start(wait = false)
    }

    fun stop() {
        server?.stop(1_000, 2_000)
        server = null
    }

    private fun Application.module() {
        val codec = json
        install(ContentNegotiation) { json(codec) }
        install(StatusPages) {
            exception<ApiException> { call, cause ->
                call.respond(HttpStatusCode.fromValue(cause.status), ApiErrorBody(ApiError(cause.code, cause.message)))
            }
            exception<SerializationException> { call, _ ->
                call.respond(HttpStatusCode.BadRequest, ApiErrorBody(ApiError("INVALID_JSON", "JSON tidak valid.")))
            }
            exception<PayloadTooLargeException> { call, _ ->
                call.respond(HttpStatusCode.PayloadTooLarge, ApiErrorBody(ApiError("REQUEST_TOO_LARGE", "Request body melebihi 512 KB.")))
            }
            exception<Throwable> { call, _ ->
                call.respond(HttpStatusCode.InternalServerError, ApiErrorBody(ApiError("INTERNAL_ERROR", "Gateway mengalami kesalahan internal.")))
            }
        }
        routing {
            route("/api/v1") {
                install(RequestBodyLimit) {
                    bodyLimit { MAX_BODY_BYTES.toLong() }
                }
                get("/status") {
                    authorized(call) {
                        call.respond(GatewayStatusResponse(
                            gatewayStatus = "running",
                            deviceTimeUtc = Instant.now().toString(),
                            ipAddress = localIpv4Address(),
                            port = PORT,
                            queueCount = repository.activeQueueCount(),
                            sims = simManager.activeSims().map { SimResponse(it.slot, it.subscriptionId, it.carrierName) },
                            version = BuildConfig.VERSION_NAME
                        ))
                    }
                }
                post("/messages") {
                    authorized(call) {
                        val request = receiveLimited<SendMessageRequest>(call)
                        val key = requireIdempotencyKey(call)
                        val message = repository.enqueueSingle(request, key)
                        call.respond(HttpStatusCode.Accepted, ResourceAccepted(message.id, message.status))
                    }
                }
                get("/messages/{id}") {
                    authorized(call) {
                        val message = repository.getMessage(call.parameters["id"] ?: "")
                        call.respond(MessageResponse(
                            id = message.id,
                            clientMessageId = message.clientMessageId,
                            status = message.status,
                            segmentCount = message.segmentCount,
                            error = message.errorCode?.let { ApiError(it, message.errorMessage ?: "Pengiriman gagal.") }
                        ))
                    }
                }
                post("/messages/{id}/resolve") {
                    authorized(call) {
                        val request = receiveLimited<ResolveUnknownRequest>(call)
                        val message = repository.resolveUnknown(call.parameters["id"] ?: "", request.action)
                        call.respond(MessageResponse(
                            id = message.id,
                            clientMessageId = message.clientMessageId,
                            status = message.status,
                            segmentCount = message.segmentCount,
                            error = message.errorCode?.let { ApiError(it, message.errorMessage ?: "Pengiriman gagal.") }
                        ))
                    }
                }
                post("/batches") {
                    authorized(call) {
                        val request = receiveLimited<SendBatchRequest>(call)
                        val key = requireIdempotencyKey(call)
                        val batch = repository.enqueueBatch(request, key)
                        call.respond(HttpStatusCode.Accepted, ResourceAccepted(batch.id, batch.status))
                    }
                }
                get("/batches/{id}") {
                    authorized(call) {
                        call.respond(repository.getBatchResponse(call.parameters["id"] ?: ""))
                    }
                }
                post("/batches/{id}/cancel") {
                    authorized(call) {
                        call.respond(repository.cancelBatch(call.parameters["id"] ?: ""))
                    }
                }
                get("/config") {
                    authorized(call) {
                        call.respond(GatewayConfigResponse(config.sendDelayMs, config.retryLimit))
                    }
                }
                put("/config") {
                    authorized(call) {
                        val request = receiveLimited<UpdateGatewayConfigRequest>(call)
                        if (request.sendDelayMs !in 1_000L..60_000L || request.retryLimit !in 0..5) {
                            throw ApiException(400, "INVALID_CONFIG", "Delay harus 1000 sampai 60000 ms dan retry 0 sampai 5.")
                        }
                        config.sendDelayMs = request.sendDelayMs
                        config.retryLimit = request.retryLimit
                        call.respond(GatewayConfigResponse(config.sendDelayMs, config.retryLimit))
                    }
                }
            }
        }
    }

    private suspend fun authorized(call: ApplicationCall, block: suspend () -> Unit) {
        val remote = call.request.origin.remoteAddress
        if (!rateLimiter.allow(remote)) {
            call.respond(HttpStatusCode.TooManyRequests, ApiErrorBody(ApiError("RATE_LIMITED", "Batas 30 request per menit terlampaui.")))
            return
        }
        val header = call.request.headers["Authorization"]
        val token = header?.takeIf { it.startsWith("Bearer ") }?.removePrefix("Bearer ")
        if (token == null || !apiKeyStore.verify(token)) {
            call.respond(HttpStatusCode.Unauthorized, ApiErrorBody(ApiError("UNAUTHORIZED", "API key tidak ada atau salah.")))
            return
        }
        block()
    }

    private suspend inline fun <reified T> receiveLimited(call: ApplicationCall): T {
        val body = call.receiveText()
        if (body.toByteArray(Charsets.UTF_8).size > MAX_BODY_BYTES) {
            throw ApiException(413, "REQUEST_TOO_LARGE", "Request body melebihi 512 KB.")
        }
        return json.decodeFromString(body)
    }

    private fun requireIdempotencyKey(call: ApplicationCall): String = call.request.headers["Idempotency-Key"]
        ?: throw ApiException(400, "IDEMPOTENCY_REQUIRED", "Header Idempotency-Key wajib diisi.")

    companion object {
        const val PORT = 8080
        const val MAX_BODY_BYTES = 512 * 1024
    }
}
