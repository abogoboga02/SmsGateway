package com.local.williamsms.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.local.williamsms.WilliamSmsApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class SmsStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val messageId = intent.getStringExtra(AndroidSmsSender.EXTRA_MESSAGE_ID) ?: return
        val kind = intent.getStringExtra(AndroidSmsSender.EXTRA_KIND) ?: return
        val partIndex = intent.getIntExtra(AndroidSmsSender.EXTRA_PART_INDEX, -1)
        val totalParts = intent.getIntExtra(AndroidSmsSender.EXTRA_TOTAL_PARTS, 0)
        if (partIndex < 0 || totalParts < 1) return

        val callbackResultCode = resultCode
        val pending = goAsync()
        val app = context.applicationContext as WilliamSmsApplication
        CoroutineScope(Dispatchers.IO).launch {
            try {
                app.graph.repository.recordCallback(messageId, kind, partIndex, totalParts, callbackResultCode)
            } finally {
                pending.finish()
            }
        }
    }
}
