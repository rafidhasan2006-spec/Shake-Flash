package com.shakeflash.app.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.shakeflash.app.ShakeFlashApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * Restores [ShakeDetectionService] after device reboot or app update when the
 * user has both Shake Detection and Restart After Reboot enabled.
 *
 * Uses [Intent.ACTION_BOOT_COMPLETED] (after first unlock) so DataStore in
 * credential-encrypted storage is safely readable.
 */
class BootCompletedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            return
        }

        val app = context.applicationContext as? ShakeFlashApplication ?: return
        val pendingResult = goAsync()

        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val settings = app.appPreferences.settingsFlow.first()
                if (settings.detectionEnabled &&
                    settings.startOnBootEnabled &&
                    app.hardwareCapabilities.hasAccelerometer()
                ) {
                    val started = ShakeDetectionService.start(app)
                    if (!started) {
                        Log.w(TAG, "System blocked restarting service after $action")
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Unable to inspect preferences after $action", e)
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        private const val TAG = "BootCompletedReceiver"
    }
}
