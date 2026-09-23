package com.local.williamsms.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.local.williamsms.R
import com.local.williamsms.WilliamSmsApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

class GatewayService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var worker: Job? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.sym_action_email)
            .setContentTitle(getString(R.string.gateway_notification_title))
            .setContentText(getString(R.string.gateway_notification_text))
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
        val serviceType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, serviceType)

        val graph = (application as WilliamSmsApplication).graph
        worker = scope.launch {
            try {
                graph.repository.recoverInterrupted()
                graph.repository.cleanup()
                graph.apiServer.start()
                graph.setGatewayRunning(true)
                var lastCleanupAt = System.currentTimeMillis()
                while (isActive) {
                    graph.repository.dispatchNext()
                    if (System.currentTimeMillis() - lastCleanupAt >= 60L * 60L * 1_000L) {
                        graph.repository.cleanup()
                        lastCleanupAt = System.currentTimeMillis()
                    }
                    delay(500)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                Log.e(TAG, "Gateway service stopped: ${error::class.java.simpleName}")
                graph.setGatewayRunning(false)
                stopSelf()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY

    override fun onDestroy() {
        val graph = (application as WilliamSmsApplication).graph
        worker?.cancel()
        runBlocking { worker?.join() }
        graph.apiServer.stop()
        graph.setGatewayRunning(false)
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createChannel() {
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.gateway_channel_name), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        private const val TAG = "WilliamSmsGateway"
        private const val CHANNEL_ID = "gateway"
        private const val NOTIFICATION_ID = 1101
    }
}
