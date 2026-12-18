package com.shakeflash.app.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.shakeflash.app.ShakeFlashApplication
import com.shakeflash.app.data.RuntimeState
import com.shakeflash.app.data.ShakeFlashSettings
import com.shakeflash.app.hardware.DeviceHardwareSnapshot
import com.shakeflash.app.hardware.TorchResult
import com.shakeflash.app.service.ShakeDetectionService
import com.shakeflash.app.util.PermissionHelper
import com.shakeflash.app.util.PermissionSnapshot
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class ShakeFlashUiState(
    val settings: ShakeFlashSettings = ShakeFlashSettings(),
    val runtime: RuntimeState = RuntimeState(),
    val hardware: DeviceHardwareSnapshot = DeviceHardwareSnapshot(
        hasFlashlight = true,
        hasAccelerometer = true,
        hasWakeUpAccelerometer = false,
        accelerometerName = null
    ),
    val permissions: PermissionSnapshot = PermissionSnapshot(
        notificationsGranted = true,
        notificationsRequiredAtRuntime = false,
        ignoringBatteryOptimizations = false
    )
)

class ShakeFlashViewModel(
    private val app: ShakeFlashApplication
) : ViewModel() {

    private val hardwareFlow = MutableStateFlow(app.hardwareCapabilities.inspect())
    private val permissionsFlow = MutableStateFlow(PermissionHelper.inspect(app))

    val uiState: StateFlow<ShakeFlashUiState> = combine(
        app.appPreferences.settingsFlow,
        app.stateRepository.state,
        hardwareFlow,
        permissionsFlow
    ) { settings, runtime, hardware, permissions ->
        ShakeFlashUiState(
            settings = settings,
            runtime = runtime,
            hardware = hardware,
            permissions = permissions
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000L),
        initialValue = ShakeFlashUiState(
            hardware = hardwareFlow.value,
            permissions = permissionsFlow.value
        )
    )

    fun refreshSystemStatus() {
        hardwareFlow.value = app.hardwareCapabilities.inspect()
        permissionsFlow.value = PermissionHelper.inspect(app)
    }

    fun toggleFlashlight() {
        when (val result = app.flashlightController.toggle()) {
            is TorchResult.Success -> Unit
            is TorchResult.Unavailable -> app.stateRepository.postStatusMessage(result.reason)
            is TorchResult.Error -> app.stateRepository.postStatusMessage(result.message)
        }
    }

    fun setDetectionEnabled(enabled: Boolean) {
        viewModelScope.launch {
            if (enabled) {
                if (!app.hardwareCapabilities.hasAccelerometer()) {
                    app.appPreferences.setDetectionEnabled(false)
                    app.stateRepository.postStatusMessage(
                        "Cannot enable shake detection: no accelerometer sensor found."
                    )
                    return@launch
                }
                val started = ShakeDetectionService.start(app)
                if (started) {
                    app.appPreferences.setDetectionEnabled(true)
                } else {
                    app.appPreferences.setDetectionEnabled(false)
                    app.stateRepository.postStatusMessage(
                        "Android blocked starting the background service. Try again while the app is open."
                    )
                }
            } else {
                app.appPreferences.setDetectionEnabled(false)
                ShakeDetectionService.stop(app)
            }
        }
    }

    fun setScreenOffEnabled(enabled: Boolean) {
        viewModelScope.launch {
            app.appPreferences.setScreenOffEnabled(enabled)
        }
    }

    fun setStartOnBootEnabled(enabled: Boolean) {
        viewModelScope.launch {
            app.appPreferences.setStartOnBootEnabled(enabled)
        }
    }

    fun updateSensitivityThreshold(thresholdG: Float) {
        viewModelScope.launch {
            app.appPreferences.setSensitivityThresholdG(thresholdG)
        }
    }

    fun updateShakeSlop(slopMs: Long) {
        viewModelScope.launch {
            app.appPreferences.setShakeSlopMs(slopMs)
        }
    }

    fun updateGestureWindow(windowMs: Long) {
        viewModelScope.launch {
            app.appPreferences.setGestureWindowMs(windowMs)
        }
    }

    fun updateCooldown(cooldownMs: Long) {
        viewModelScope.launch {
            app.appPreferences.setCooldownMs(cooldownMs)
        }
    }

    fun setBatteryFriendlyMode(enabled: Boolean) {
        viewModelScope.launch {
            app.appPreferences.setBatteryFriendlyMode(enabled)
        }
    }

    fun setHapticFeedbackEnabled(enabled: Boolean) {
        viewModelScope.launch {
            app.appPreferences.setHapticFeedbackEnabled(enabled)
        }
    }

    fun resetSettingsToDefaults() {
        viewModelScope.launch {
            app.appPreferences.resetToDefaults()
            app.stateRepository.postStatusMessage("Settings restored to defaults.")
        }
    }

    fun clearStatusMessage() {
        app.stateRepository.postStatusMessage(null)
    }

    class Factory(private val app: ShakeFlashApplication) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            require(modelClass.isAssignableFrom(ShakeFlashViewModel::class.java)) {
                "Unknown ViewModel class: ${modelClass.name}"
            }
            return ShakeFlashViewModel(app) as T
        }
    }
}
