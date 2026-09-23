package com.local.williamsms

import android.content.Context
import com.local.williamsms.api.ApiServer
import com.local.williamsms.config.GatewayConfigStore
import com.local.williamsms.data.GatewayDatabase
import com.local.williamsms.domain.GatewayRepository
import com.local.williamsms.security.ApiKeyStore
import com.local.williamsms.sms.AndroidSmsSender
import com.local.williamsms.sms.SimManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json

class AppGraph(context: Context) {
    val database = GatewayDatabase.create(context)
    val config = GatewayConfigStore(context)
    val apiKeyStore = ApiKeyStore(context)
    val simManager = SimManager(context)
    val json = Json { ignoreUnknownKeys = false; encodeDefaults = true }
    val repository = GatewayRepository(database, simManager, AndroidSmsSender(context), config, json)
    val apiServer = ApiServer(repository, simManager, config, apiKeyStore, json)

    private val _gatewayRunning = MutableStateFlow(false)
    val gatewayRunning = _gatewayRunning.asStateFlow()

    fun setGatewayRunning(running: Boolean) {
        _gatewayRunning.value = running
    }
}
