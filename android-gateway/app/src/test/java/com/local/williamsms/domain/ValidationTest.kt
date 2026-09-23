package com.local.williamsms.domain

import org.junit.Assert.assertThrows
import org.junit.Test

class ValidationTest {
    @Test
    fun acceptsIndonesianE164Phone() {
        validatePhone("+6281234567890")
    }

    @Test
    fun rejectsLocalPhoneAtApiBoundary() {
        assertThrows(ApiException::class.java) { validatePhone("081234567890") }
    }

    @Test
    fun rejectsBlankAndOversizedMessages() {
        assertThrows(ApiException::class.java) { validateMessage(" ") }
        assertThrows(ApiException::class.java) { validateMessage("a".repeat(4097)) }
    }
}

