package com.local.williamsms.security

import android.content.Context
import android.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom

class ApiKeyStore(context: Context) {
    private val preferences = context.getSharedPreferences("api_key", Context.MODE_PRIVATE)
    private val random = SecureRandom()

    fun hasKey(): Boolean = preferences.contains(KEY_HASH)

    fun rotate(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        val raw = Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
        preferences.edit().putString(KEY_HASH, hash(raw)).apply()
        return raw
    }

    fun verify(candidate: String): Boolean {
        val stored = preferences.getString(KEY_HASH, null) ?: return false
        return MessageDigest.isEqual(stored.toByteArray(Charsets.UTF_8), hash(candidate).toByteArray(Charsets.UTF_8))
    }

    private fun hash(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(digest, Base64.NO_WRAP)
    }

    private companion object {
        const val KEY_HASH = "sha256"
    }
}
