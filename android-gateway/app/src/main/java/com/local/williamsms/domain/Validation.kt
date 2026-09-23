package com.local.williamsms.domain

import java.util.UUID

private val indonesianMobile = Regex("^\\+628\\d{7,11}$")

fun requireUuid(value: String, field: String) {
    try {
        UUID.fromString(value)
    } catch (_: IllegalArgumentException) {
        throw ApiException(400, "INVALID_REQUEST", "$field harus berupa UUID.")
    }
}

fun validatePhone(value: String) {
    if (!indonesianMobile.matches(value)) {
        throw ApiException(400, "INVALID_PHONE", "Nomor harus memakai format +628.")
    }
}

fun validateMessage(value: String) {
    if (value.isBlank()) throw ApiException(400, "EMPTY_MESSAGE", "Pesan tidak boleh kosong.")
    if (value.length > 4096) throw ApiException(400, "MESSAGE_TOO_LONG", "Pesan melebihi 4096 karakter.")
}

