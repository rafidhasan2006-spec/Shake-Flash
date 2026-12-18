package com.shakeflash.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import java.io.IOException

private val Context.shakeFlashDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "shake_flash_prefs"
)

/**
 * Persisted user preferences for double-shake flashlight detection and
 * locked-screen behavior.
 *
 * Lower [sensitivityThresholdG] values trigger more easily (higher sensitivity).
 */
data class ShakeFlashSettings(
    val detectionEnabled: Boolean = false,
    val screenOffEnabled: Boolean = true,
    val startOnBootEnabled: Boolean = true,
    val sensitivityThresholdG: Float = DEFAULT_THRESHOLD_G,
    val shakeSlopMs: Long = DEFAULT_SHAKE_SLOP_MS,
    val gestureWindowMs: Long = DEFAULT_GESTURE_WINDOW_MS,
    val cooldownMs: Long = DEFAULT_COOLDOWN_MS,
    val batteryFriendlyMode: Boolean = false,
    val hapticFeedbackEnabled: Boolean = true
) {
    companion object {
        const val MIN_THRESHOLD_G = 1.4f
        const val MAX_THRESHOLD_G = 3.6f
        const val DEFAULT_THRESHOLD_G = 2.2f

        const val MIN_SHAKE_SLOP_MS = 80L
        const val MAX_SHAKE_SLOP_MS = 260L
        const val DEFAULT_SHAKE_SLOP_MS = 120L

        const val MIN_GESTURE_WINDOW_MS = 300L
        const val MAX_GESTURE_WINDOW_MS = 850L
        const val DEFAULT_GESTURE_WINDOW_MS = 520L

        const val MIN_COOLDOWN_MS = 250L
        const val MAX_COOLDOWN_MS = 1800L
        const val DEFAULT_COOLDOWN_MS = 450L
    }
}

class AppPreferences(private val context: Context) {

    private object Keys {
        val DETECTION_ENABLED = booleanPreferencesKey("detection_enabled")
        val SCREEN_OFF_ENABLED = booleanPreferencesKey("screen_off_enabled")
        val START_ON_BOOT_ENABLED = booleanPreferencesKey("start_on_boot_enabled")
        val SENSITIVITY_THRESHOLD_G = floatPreferencesKey("sensitivity_threshold_g")
        val SHAKE_SLOP_MS = longPreferencesKey("shake_slop_ms")
        val GESTURE_WINDOW_MS = longPreferencesKey("gesture_window_ms")
        val COOLDOWN_MS = longPreferencesKey("cooldown_ms")
        val BATTERY_FRIENDLY_MODE = booleanPreferencesKey("battery_friendly_sampling")
        val HAPTIC_FEEDBACK = booleanPreferencesKey("haptic_feedback")
    }

    val settingsFlow: Flow<ShakeFlashSettings> = context.shakeFlashDataStore.data
        .catch { exception ->
            if (exception is IOException) {
                emit(emptyPreferences())
            } else {
                throw exception
            }
        }
        .map { prefs ->
            ShakeFlashSettings(
                detectionEnabled = prefs[Keys.DETECTION_ENABLED] ?: false,
                screenOffEnabled = prefs[Keys.SCREEN_OFF_ENABLED] ?: true,
                startOnBootEnabled = prefs[Keys.START_ON_BOOT_ENABLED] ?: true,
                sensitivityThresholdG = (prefs[Keys.SENSITIVITY_THRESHOLD_G]
                    ?: ShakeFlashSettings.DEFAULT_THRESHOLD_G)
                    .coerceIn(
                        ShakeFlashSettings.MIN_THRESHOLD_G,
                        ShakeFlashSettings.MAX_THRESHOLD_G
                    ),
                shakeSlopMs = (prefs[Keys.SHAKE_SLOP_MS]
                    ?: ShakeFlashSettings.DEFAULT_SHAKE_SLOP_MS)
                    .coerceIn(
                        ShakeFlashSettings.MIN_SHAKE_SLOP_MS,
                        ShakeFlashSettings.MAX_SHAKE_SLOP_MS
                    ),
                gestureWindowMs = (prefs[Keys.GESTURE_WINDOW_MS]
                    ?: ShakeFlashSettings.DEFAULT_GESTURE_WINDOW_MS)
                    .coerceIn(
                        ShakeFlashSettings.MIN_GESTURE_WINDOW_MS,
                        ShakeFlashSettings.MAX_GESTURE_WINDOW_MS
                    ),
                cooldownMs = (prefs[Keys.COOLDOWN_MS]
                    ?: ShakeFlashSettings.DEFAULT_COOLDOWN_MS)
                    .coerceIn(
                        ShakeFlashSettings.MIN_COOLDOWN_MS,
                        ShakeFlashSettings.MAX_COOLDOWN_MS
                    ),
                batteryFriendlyMode = prefs[Keys.BATTERY_FRIENDLY_MODE] ?: false,
                hapticFeedbackEnabled = prefs[Keys.HAPTIC_FEEDBACK] ?: true
            )
        }

    suspend fun setDetectionEnabled(enabled: Boolean) {
        context.shakeFlashDataStore.edit { it[Keys.DETECTION_ENABLED] = enabled }
    }

    suspend fun setScreenOffEnabled(enabled: Boolean) {
        context.shakeFlashDataStore.edit { it[Keys.SCREEN_OFF_ENABLED] = enabled }
    }

    suspend fun setStartOnBootEnabled(enabled: Boolean) {
        context.shakeFlashDataStore.edit { it[Keys.START_ON_BOOT_ENABLED] = enabled }
    }

    suspend fun setSensitivityThresholdG(thresholdG: Float) {
        val clamped = thresholdG.coerceIn(
            ShakeFlashSettings.MIN_THRESHOLD_G,
            ShakeFlashSettings.MAX_THRESHOLD_G
        )
        context.shakeFlashDataStore.edit { it[Keys.SENSITIVITY_THRESHOLD_G] = clamped }
    }

    suspend fun setShakeSlopMs(slopMs: Long) {
        val clamped = slopMs.coerceIn(
            ShakeFlashSettings.MIN_SHAKE_SLOP_MS,
            ShakeFlashSettings.MAX_SHAKE_SLOP_MS
        )
        context.shakeFlashDataStore.edit { it[Keys.SHAKE_SLOP_MS] = clamped }
    }

    suspend fun setGestureWindowMs(windowMs: Long) {
        val clamped = windowMs.coerceIn(
            ShakeFlashSettings.MIN_GESTURE_WINDOW_MS,
            ShakeFlashSettings.MAX_GESTURE_WINDOW_MS
        )
        context.shakeFlashDataStore.edit { it[Keys.GESTURE_WINDOW_MS] = clamped }
    }

    suspend fun setCooldownMs(cooldownMs: Long) {
        val clamped = cooldownMs.coerceIn(
            ShakeFlashSettings.MIN_COOLDOWN_MS,
            ShakeFlashSettings.MAX_COOLDOWN_MS
        )
        context.shakeFlashDataStore.edit { it[Keys.COOLDOWN_MS] = clamped }
    }

    suspend fun setBatteryFriendlyMode(enabled: Boolean) {
        context.shakeFlashDataStore.edit { it[Keys.BATTERY_FRIENDLY_MODE] = enabled }
    }

    suspend fun setHapticFeedbackEnabled(enabled: Boolean) {
        context.shakeFlashDataStore.edit { it[Keys.HAPTIC_FEEDBACK] = enabled }
    }

    suspend fun resetToDefaults() {
        context.shakeFlashDataStore.edit { prefs ->
            val keepEnabled = prefs[Keys.DETECTION_ENABLED] ?: false
            prefs.clear()
            prefs[Keys.DETECTION_ENABLED] = keepEnabled
        }
    }
}
