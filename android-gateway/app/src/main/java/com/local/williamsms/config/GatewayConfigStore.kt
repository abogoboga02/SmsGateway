package com.local.williamsms.config

import android.content.Context

class GatewayConfigStore(context: Context) {
    private val preferences = context.getSharedPreferences("gateway_config", Context.MODE_PRIVATE)

    var sendDelayMs: Long
        get() = preferences.getLong("send_delay_ms", 7_000L)
        set(value) {
            require(value in 1_000L..60_000L)
            preferences.edit().putLong("send_delay_ms", value).apply()
        }

    var retryLimit: Int
        get() = preferences.getInt("retry_limit", 2)
        set(value) {
            require(value in 0..5)
            preferences.edit().putInt("retry_limit", value).apply()
        }

    var lastDispatchAt: Long
        get() = preferences.getLong("last_dispatch_at", 0L)
        set(value) = preferences.edit().putLong("last_dispatch_at", value).apply()
}

