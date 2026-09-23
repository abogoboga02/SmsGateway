package com.local.williamsms.api

class RateLimiter(private val limit: Int = 30, private val windowMs: Long = 60_000L) {
    private data class Window(var startedAt: Long, var count: Int)
    private val windows = mutableMapOf<String, Window>()

    @Synchronized
    fun allow(key: String, now: Long = System.currentTimeMillis()): Boolean {
        val window = windows[key]
        if (window == null || now - window.startedAt >= windowMs) {
            windows[key] = Window(now, 1)
            return true
        }
        if (window.count >= limit) return false
        window.count += 1
        return true
    }
}

