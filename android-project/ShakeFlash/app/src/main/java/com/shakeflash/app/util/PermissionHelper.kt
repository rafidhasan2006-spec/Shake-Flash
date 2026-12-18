package com.shakeflash.app.util

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat

data class PermissionSnapshot(
    val notificationsGranted: Boolean,
    val notificationsRequiredAtRuntime: Boolean,
    val ignoringBatteryOptimizations: Boolean
)

/**
 * Checks only the permissions genuinely needed by Shake Flash and builds safe
 * system Settings intents with fallbacks to App Details.
 */
object PermissionHelper {

    fun inspect(context: Context): PermissionSnapshot {
        return PermissionSnapshot(
            notificationsGranted = hasNotificationPermission(context),
            notificationsRequiredAtRuntime = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU,
            ignoringBatteryOptimizations = isIgnoringBatteryOptimizations(context)
        )
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            ?: return false
        return runCatching {
            powerManager.isIgnoringBatteryOptimizations(context.packageName)
        }.getOrDefault(false)
    }

    fun openNotificationSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startSafelyOrAppDetails(context, intent)
    }

    /**
     * Opens Android's direct one-tap battery optimization exemption prompt so
     * locked-screen shake detection stays reliable. Falls back to the system
     * battery optimization list (or App Details) if already exempted or blocked.
     */
    @SuppressLint("BatteryLife")
    fun requestIgnoreBatteryOptimizations(context: Context) {
        if (!isIgnoringBatteryOptimizations(context)) {
            val directIntent = Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val started = runCatching {
                context.startActivity(directIntent)
                true
            }.getOrDefault(false)
            if (started) return
        }
        openBatteryOptimizationSettings(context)
    }

    fun openBatteryOptimizationSettings(context: Context) {
        val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startSafelyOrAppDetails(context, intent)
    }

    fun openAppDetails(context: Context) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${context.packageName}")
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(intent) }
    }

    private fun startSafelyOrAppDetails(context: Context, intent: Intent) {
        val started = runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
        if (!started) {
            openAppDetails(context)
        }
    }
}
