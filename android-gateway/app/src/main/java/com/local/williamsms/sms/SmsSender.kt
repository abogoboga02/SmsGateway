package com.local.williamsms.sms

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.telephony.SmsManager

interface SmsSender {
    fun segmentCount(subscriptionId: Int, message: String): Int
    fun send(messageId: String, subscriptionId: Int, destination: String, message: String)
}

class AndroidSmsSender(private val context: Context) : SmsSender {
    override fun segmentCount(subscriptionId: Int, message: String): Int = manager(subscriptionId).divideMessage(message).size

    override fun send(messageId: String, subscriptionId: Int, destination: String, message: String) {
        val smsManager = manager(subscriptionId)
        val parts = smsManager.divideMessage(message)
        val sentIntents = ArrayList<PendingIntent>(parts.size)
        val deliveryIntents = ArrayList<PendingIntent>(parts.size)
        parts.indices.forEach { index ->
            sentIntents += callbackIntent(messageId, "sent", index, parts.size)
            deliveryIntents += callbackIntent(messageId, "delivery", index, parts.size)
        }
        if (parts.size == 1) {
            smsManager.sendTextMessage(destination, null, parts.first(), sentIntents.first(), deliveryIntents.first())
        } else {
            smsManager.sendMultipartTextMessage(destination, null, parts, sentIntents, deliveryIntents)
        }
    }

    @Suppress("DEPRECATION")
    private fun manager(subscriptionId: Int): SmsManager {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(SmsManager::class.java).createForSubscriptionId(subscriptionId)
        } else {
            SmsManager.getSmsManagerForSubscriptionId(subscriptionId)
        }
    }

    private fun callbackIntent(messageId: String, kind: String, index: Int, total: Int): PendingIntent {
        val intent = Intent(context, SmsStatusReceiver::class.java).apply {
            action = if (kind == "sent") ACTION_SENT else ACTION_DELIVERED
            data = Uri.parse("williamsms://sms/$messageId/$kind/$index")
            putExtra(EXTRA_MESSAGE_ID, messageId)
            putExtra(EXTRA_KIND, kind)
            putExtra(EXTRA_PART_INDEX, index)
            putExtra(EXTRA_TOTAL_PARTS, total)
        }
        return PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    companion object {
        const val ACTION_SENT = "com.local.williamsms.SMS_SENT"
        const val ACTION_DELIVERED = "com.local.williamsms.SMS_DELIVERED"
        const val EXTRA_MESSAGE_ID = "message_id"
        const val EXTRA_KIND = "kind"
        const val EXTRA_PART_INDEX = "part_index"
        const val EXTRA_TOTAL_PARTS = "total_parts"
    }
}

