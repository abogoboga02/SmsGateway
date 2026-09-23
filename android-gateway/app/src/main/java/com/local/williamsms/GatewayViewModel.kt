package com.local.williamsms

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.local.williamsms.api.ApiServer
import com.local.williamsms.api.localIpv4Address
import com.local.williamsms.domain.SendMessageRequest
import com.local.williamsms.service.GatewayService
import com.local.williamsms.sms.ActiveSim
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class GatewayUiState(
    val running: Boolean = false,
    val queueCount: Int = 0,
    val unknownCount: Int = 0
)

class GatewayViewModel(private val graph: AppGraph) : ViewModel() {
    val gatewayState: StateFlow<GatewayUiState> = combine(
        graph.gatewayRunning,
        graph.repository.observeQueueCount(),
        graph.repository.observeUnknownCount()
    ) { running, queue, unknown -> GatewayUiState(running, queue, unknown) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), GatewayUiState())

    private val _activeSims = MutableStateFlow<List<ActiveSim>>(emptyList())
    val activeSims = _activeSims.asStateFlow()

    private val _apiKey = MutableStateFlow<String?>(null)
    val apiKey = _apiKey.asStateFlow()

    private val _operationMessage = MutableStateFlow<String?>(null)
    val operationMessage = _operationMessage.asStateFlow()

    val ipAddress: String get() = localIpv4Address()
    val port: Int get() = ApiServer.PORT
    val sendDelayMs: Long get() = graph.config.sendDelayMs
    val retryLimit: Int get() = graph.config.retryLimit

    init {
        refreshSims()
        if (!graph.apiKeyStore.hasKey()) _apiKey.value = graph.apiKeyStore.rotate()
    }

    fun refreshSims() {
        _activeSims.value = graph.simManager.activeSims()
    }

    fun startGateway(context: Context) {
        ContextCompat.startForegroundService(context, Intent(context, GatewayService::class.java))
        _operationMessage.value = "Gateway sedang dimulai."
    }

    fun stopGateway(context: Context) {
        context.stopService(Intent(context, GatewayService::class.java))
        _operationMessage.value = "Gateway dihentikan."
    }

    fun rotateApiKey() {
        _apiKey.value = graph.apiKeyStore.rotate()
        _operationMessage.value = "API key lama tidak berlaku lagi. Salin key baru ke laptop."
    }

    fun dismissApiKey() {
        _apiKey.value = null
    }

    fun updateConfig(delayMs: Long, retryLimit: Int) {
        if (delayMs !in 1_000L..60_000L || retryLimit !in 0..5) {
            _operationMessage.value = "Delay harus 1000 sampai 60000 ms dan retry 0 sampai 5."
            return
        }
        graph.config.sendDelayMs = delayMs
        graph.config.retryLimit = retryLimit
        _operationMessage.value = "Pengaturan antrean tersimpan."
    }

    fun sendTest(context: Context, destination: String, message: String, simSlot: Int) {
        viewModelScope.launch {
            try {
                val phone = normalizePhone(destination)
                val id = UUID.randomUUID().toString()
                val queued = graph.repository.enqueueSingle(SendMessageRequest(id, phone, message, simSlot), id)
                startGateway(context)
                _operationMessage.value = "SMS masuk antrean dengan ID ${queued.id}."
            } catch (error: Exception) {
                _operationMessage.value = error.message ?: "SMS uji gagal masuk antrean."
            }
        }
    }

    fun clearMessage() {
        _operationMessage.value = null
    }

    private fun normalizePhone(value: String): String {
        var input = value.trim().replace(Regex("[\\s()\\-]"), "")
        input = when {
            input.matches(Regex("^08\\d+$")) -> "+62${input.drop(1)}"
            input.matches(Regex("^628\\d+$")) -> "+$input"
            input.matches(Regex("^8\\d+$")) -> "+62$input"
            else -> input
        }
        require(input.matches(Regex("^\\+628\\d{7,11}$"))) { "Nomor penerima tidak valid." }
        return input
    }
}

