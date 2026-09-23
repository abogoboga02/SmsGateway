package com.local.williamsms.api

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RateLimiterTest {
    @Test
    fun resetsAfterWindowAndRejectsOverflow() {
        val limiter = RateLimiter(limit = 2, windowMs = 1_000)
        assertTrue(limiter.allow("client", now = 0))
        assertTrue(limiter.allow("client", now = 100))
        assertFalse(limiter.allow("client", now = 200))
        assertTrue(limiter.allow("client", now = 1_100))
    }
}
