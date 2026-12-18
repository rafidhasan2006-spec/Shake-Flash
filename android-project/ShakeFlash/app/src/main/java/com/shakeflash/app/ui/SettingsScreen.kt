package com.shakeflash.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.FlashlightOn
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shakeflash.app.BuildConfig
import com.shakeflash.app.R
import com.shakeflash.app.data.ShakeFlashSettings
import com.shakeflash.app.ui.components.PermissionStatusRow
import com.shakeflash.app.ui.components.SectionSurface
import com.shakeflash.app.ui.components.SettingSliderRow
import com.shakeflash.app.ui.components.SettingToggleRow
import com.shakeflash.app.ui.theme.Hairline
import com.shakeflash.app.ui.theme.InkMuted
import com.shakeflash.app.ui.theme.InkPrimary
import com.shakeflash.app.ui.theme.Obsidian
import java.util.Locale
import kotlin.math.roundToLong

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    uiState: ShakeFlashUiState,
    onNavigateBack: () -> Unit,
    onGestureWindowChange: (Long) -> Unit,
    onCooldownChange: (Long) -> Unit,
    onShakeSlopChange: (Long) -> Unit,
    onScreenOffChange: (Boolean) -> Unit,
    onStartOnBootChange: (Boolean) -> Unit,
    onBatteryFriendlyChange: (Boolean) -> Unit,
    onHapticFeedbackChange: (Boolean) -> Unit,
    onResetDefaults: () -> Unit
) {
    val accelSubtitle = when {
        uiState.hardware.accelerometerName == null -> "Required for shake gestures"
        uiState.hardware.hasWakeUpAccelerometer -> "${uiState.hardware.accelerometerName} · wake-up"
        else -> uiState.hardware.accelerometerName
    }

    Scaffold(
        containerColor = Obsidian,
        topBar = {
            TopAppBar(
                title = { Text(text = "Settings", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "Back",
                            tint = InkPrimary
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = Obsidian,
                    titleContentColor = InkPrimary
                )
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(text = "Double-shake timing · 0 ms trigger", style = MaterialTheme.typography.titleMedium)
            SectionSurface {
                Column {
                    SettingSliderRow(
                        title = "Double-Shake Window",
                        valueLabel = String.format(Locale.US, "%d ms", uiState.settings.gestureWindowMs),
                        subtitle = "Maximum gap between shake #1 and shake #2. The flashlight toggles immediately when shake #2 lands.",
                        value = uiState.settings.gestureWindowMs.toFloat(),
                        valueRange = ShakeFlashSettings.MIN_GESTURE_WINDOW_MS.toFloat()..
                            ShakeFlashSettings.MAX_GESTURE_WINDOW_MS.toFloat(),
                        onValueChange = { onGestureWindowChange((it / 10f).roundToLong() * 10L) }
                    )
                    HorizontalDivider(color = Hairline)
                    SettingSliderRow(
                        title = "Post-Toggle Cooldown",
                        valueLabel = String.format(Locale.US, "%d ms", uiState.settings.cooldownMs),
                        subtitle = "Brief quiet period after toggling so rebound motion or extra shakes cannot flip the light right back.",
                        value = uiState.settings.cooldownMs.toFloat(),
                        valueRange = ShakeFlashSettings.MIN_COOLDOWN_MS.toFloat()..
                            ShakeFlashSettings.MAX_COOLDOWN_MS.toFloat(),
                        onValueChange = { onCooldownChange((it / 50f).roundToLong() * 50L) }
                    )
                    HorizontalDivider(color = Hairline)
                    SettingSliderRow(
                        title = "Debounce (Peak Slop)",
                        valueLabel = String.format(Locale.US, "%d ms", uiState.settings.shakeSlopMs),
                        subtitle = "Minimum gap between counted peaks so one sharp bump is never counted twice.",
                        value = uiState.settings.shakeSlopMs.toFloat(),
                        valueRange = ShakeFlashSettings.MIN_SHAKE_SLOP_MS.toFloat()..
                            ShakeFlashSettings.MAX_SHAKE_SLOP_MS.toFloat(),
                        onValueChange = { onShakeSlopChange((it / 10f).roundToLong() * 10L) }
                    )
                }
            }

            Text(text = "Screen-off & behavior", style = MaterialTheme.typography.titleMedium)
            SectionSurface {
                Column {
                    SettingToggleRow(
                        title = "Work When Screen Is Off",
                        subtitle = "Keeps the accelerometer listening while locked using a renewed partial wake lock.",
                        checked = uiState.settings.screenOffEnabled,
                        onCheckedChange = onScreenOffChange
                    )
                    HorizontalDivider(color = Hairline)
                    SettingToggleRow(
                        title = "Restart After Reboot",
                        subtitle = "Automatically resume shake detection after restarting your phone (when enabled).",
                        checked = uiState.settings.startOnBootEnabled,
                        onCheckedChange = onStartOnBootChange
                    )
                    HorizontalDivider(color = Hairline)
                    SettingToggleRow(
                        title = "Battery-Friendly Sampling",
                        subtitle = "Uses ~30 Hz instead of 50 Hz accelerometer sampling. Does not turn off screen-off detection.",
                        checked = uiState.settings.batteryFriendlyMode,
                        onCheckedChange = onBatteryFriendlyChange
                    )
                    HorizontalDivider(color = Hairline)
                    SettingToggleRow(
                        title = "Haptic Feedback",
                        subtitle = "Short vibration pulse when a double shake toggles the flashlight.",
                        checked = uiState.settings.hapticFeedbackEnabled,
                        onCheckedChange = onHapticFeedbackChange
                    )
                }
            }

            Text(text = "Hardware status", style = MaterialTheme.typography.titleMedium)
            SectionSurface {
                Column {
                    PermissionStatusRow(
                        icon = Icons.Rounded.Sensors,
                        title = "Accelerometer",
                        subtitle = accelSubtitle,
                        statusText = if (uiState.hardware.hasAccelerometer) "Ready" else "Missing",
                        isGranted = uiState.hardware.hasAccelerometer,
                        isCritical = true
                    )
                    HorizontalDivider(color = Hairline)
                    PermissionStatusRow(
                        icon = Icons.Rounded.FlashlightOn,
                        title = "LED Flashlight",
                        subtitle = "Controlled via CameraManager without CAMERA permission",
                        statusText = if (uiState.hardware.hasFlashlight) "Ready" else "Missing",
                        isGranted = uiState.hardware.hasFlashlight,
                        isCritical = true
                    )
                }
            }

            OutlinedButton(
                onClick = onResetDefaults,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(imageVector = Icons.Rounded.Refresh, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text(text = "Reset defaults")
            }

            Text(
                text = "Shake Flash ${BuildConfig.VERSION_NAME} · ${stringResource(R.string.app_credit)} · No ads · No analytics",
                style = MaterialTheme.typography.bodySmall,
                color = InkMuted,
                modifier = Modifier.padding(bottom = 16.dp)
            )
        }
    }
}
