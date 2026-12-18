package com.shakeflash.app.data

import com.shakeflash.app.sensor.ShakeGesture
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Process-wide reactive snapshot shared safely between [ShakeDetectionService],
 * [FlashlightController], and the Jetpack Compose UI.
 */
data class RuntimeState(
    val isServiceRunning: Boolean = false,
    val isSensorPausedForScreenOff: Boolean = false,
    val isScreenInteractive: Boolean = true,
    val isFlashlightOn: Boolean = false,
    val isFlashlightBusyOrUnavailable: Boolean = false,
    val isAppInForeground: Boolean = false,
    val lastGesture: ShakeGesture? = null,
    val lastGestureTimestampMs: Long = 0L,
    val statusMessage: String? = null
)

class ServiceStateRepository {

    private val _state = MutableStateFlow(RuntimeState())
    val state: StateFlow<RuntimeState> = _state.asStateFlow()

    fun setServiceRunning(running: Boolean) {
        _state.update {
            it.copy(
                isServiceRunning = running,
                isSensorPausedForScreenOff = if (running) it.isSensorPausedForScreenOff else false
            )
        }
    }

    fun setSensorPausedForScreenOff(paused: Boolean) {
        _state.update { it.copy(isSensorPausedForScreenOff = paused) }
    }

    fun setScreenInteractive(interactive: Boolean) {
        _state.update { it.copy(isScreenInteractive = interactive) }
    }

    fun setFlashlightOn(enabled: Boolean) {
        _state.update {
            it.copy(
                isFlashlightOn = enabled,
                isFlashlightBusyOrUnavailable = false
            )
        }
    }

    fun setFlashlightUnavailable(unavailable: Boolean) {
        _state.update {
            it.copy(
                isFlashlightBusyOrUnavailable = unavailable,
                isFlashlightOn = if (unavailable) false else it.isFlashlightOn
            )
        }
    }

    fun setAppInForeground(inForeground: Boolean) {
        _state.update { it.copy(isAppInForeground = inForeground) }
    }

    fun recordGesture(gesture: ShakeGesture, timestampMs: Long, message: String) {
        _state.update {
            it.copy(
                lastGesture = gesture,
                lastGestureTimestampMs = timestampMs,
                statusMessage = message
            )
        }
    }

    fun postStatusMessage(message: String?) {
        _state.update { it.copy(statusMessage = message) }
    }
}
