package com.local.williamsms.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat

data class ActiveSim(val slot: Int, val subscriptionId: Int, val carrierName: String)

class SimManager(private val context: Context) {
    fun activeSims(): List<ActiveSim> {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
            return emptyList()
        }
        val manager = context.getSystemService(SubscriptionManager::class.java)
        return manager.activeSubscriptionInfoList.orEmpty()
            .filter { it.simSlotIndex >= 0 }
            .map { info -> ActiveSim(info.simSlotIndex + 1, info.subscriptionId, info.carrierName?.toString().orEmpty()) }
            .sortedBy { it.slot }
    }

    fun requireSubscriptionId(slot: Int): Int = activeSims().firstOrNull { it.slot == slot }?.subscriptionId
        ?: throw IllegalStateException("SIM $slot tidak aktif.")
}

