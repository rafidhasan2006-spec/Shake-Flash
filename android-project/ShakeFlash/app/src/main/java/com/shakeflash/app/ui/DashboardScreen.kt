package com.shakeflash.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BatterySaver
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.shakeflash.app.R
import com.shakeflash.app.data.ShakeFlashSettings
import com.shakeflash.app.ui.components.FlashlightToggleButton
import com.shakeflash.app.ui.components.PermissionStatusRow
import com.shakeflash.app.ui.components.SectionSurface
import com.shakeflash.app.ui.components.SettingSliderRow
import com.shakeflash.app.ui.components.SettingToggleRow
import com.shakeflash.app.ui.theme.FaultRed
import com.shakeflash.app.ui.theme.Hairline
import com.shakeflash.app.ui.theme.InkMuted
import com.shakeflash.app.ui.theme.InkPrimary
import com.shakeflash.app.ui.theme.Obsidian
import com.shakeflash.app.ui.theme.TorchAmber
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    uiState: ShakeFlashUiState,
    snackbarHostState: SnackbarHostState,
    onToggleFlashlight: () -> Unit,
    onToggleDetection: (Boolean) -> Unit,
    onScreenOffChange: (Boolean) -> Unit,
    onSensitivityChange: (Float) -> Unit,
    onRequestNotifications: () -> Unit,
    onRequestBatteryOptimization: () -> Unit,
    onOpenSettings: () -> Unit
) {
    val flashAvailable = uiState.hardware.hasFlashlight && !uiState.runtime.isFlashlightBusyOrUnavailable
    val flashLabel = when {
        !uiState.hardware.hasFlashlight -> "No Flash Hardware"
        uiState.runtime.isFlashlightBusyOrUnavailable -> "Flash Busy in Another App"
        uiState.runtime.isFlashlightOn -> "Flashlight On"
        else -> "Flashlight Off"
    }

    val isDetectionActive = uiState.settings.detectionEnabled || uiState.runtime.isServiceRunning

    // Invert slider display so dragging right means higher sensitivity (lower g threshold).
    val sensitivitySliderValue =
        (ShakeFlashSettings.MAX_THRESHOLD_G + ShakeFlashSettings.MIN_THRESHOLD_G) -
            uiState.settings.sensitivityThresholdG

    val sensitivityDescriptor = when {
        uiState.settings.sensitivityThresholdG <= 1.85f -> "Light"
        uiState.settings.sensitivityThresholdG <= 2.65f -> "Balanced"
        else -> "Firm"
    }

    Scaffold(
        containerColor = Obsidian,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = stringResource(R.string.app_name),
                        style = MaterialTheme.typography.titleLarge
                    )
                },
                actions = {
                    IconButton(onClick = onOpenSettings) {
                        Icon(
                            imageVector = Icons.Rounded.Settings,
                            contentDescription = "Open Settings",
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
            if (!uiState.hardware.hasAccelerometer) {
                SectionSurface {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.WarningAmber,
                            contentDescription = null,
                            tint = FaultRed
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Text(
                            text = "No accelerometer sensor detected. Shake gestures are disabled, but the manual flashlight button still works.",
                            style = MaterialTheme.typography.bodySmall,
                            color = InkPrimary
                        )
                    }
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                FlashlightToggleButton(
                    isOn = uiState.runtime.isFlashlightOn,
                    isAvailable = flashAvailable,
                    statusLabel = flashLabel,
                    onClick = onToggleFlashlight
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = when {
                        !uiState.hardware.hasAccelerometer -> "Tap above to toggle flashlight"
                        isDetectionActive && uiState.settings.screenOffEnabled ->
                            "Double shake to toggle · works when screen is off"
                        isDetectionActive ->
                            "Double shake to toggle · pauses when screen turns off"
                        else -> "Double shake to toggle · turn on Shake Detection below"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = InkMuted,
                    textAlign = TextAlign.Center
                )
            }

            SectionSurface {
                Column {
                    SettingToggleRow(
                        title = "Shake Detection",
                        subtitle = when {
                            !uiState.hardware.hasAccelerometer -> "Unavailable without accelerometer"
                            uiState.runtime.isSensorPausedForScreenOff ->
                                "Running · paused while screen is off"
                            uiState.runtime.isServiceRunning && uiState.settings.screenOffEnabled ->
                                "Active · ready when screen is on or locked"
                            uiState.runtime.isServiceRunning ->
                                "Active foreground service listening"
                            else -> "Off · accelerometer is released"
                        },
                        checked = isDetectionActive,
                        enabled = uiState.hardware.hasAccelerometer,
                        onCheckedChange = onToggleDetection
                    )
                    HorizontalDivider(color = Hairline)
                    SettingToggleRow(
                        title = "Work When Screen Is Off",
                        subtitle = if (uiState.settings.screenOffEnabled) {
                            "Double shake toggles the flashlight even while locked (holds a renewed partial wake lock)."
                        } else {
                            "Pauses shake detection as soon as the screen turns off to save battery."
                        },
                        checked = uiState.settings.screenOffEnabled,
                        enabled = uiState.hardware.hasAccelerometer,
                        onCheckedChange = onScreenOffChange
                    )
                    HorizontalDivider(color = Hairline)
                    SettingSliderRow(
                        title = "Shake Sensitivity",
                        valueLabel = String.format(
                            Locale.US,
                            "%s · %.1fg",
                            sensitivityDescriptor,
                            uiState.settings.sensitivityThresholdG
                        ),
                        subtitle = "Move right for lighter shakes, left to prevent accidental triggers.",
                        value = sensitivitySliderValue,
                        valueRange = ShakeFlashSettings.MIN_THRESHOLD_G..ShakeFlashSettings.MAX_THRESHOLD_G,
                        onValueChange = { inverted ->
                            val threshold = (
                                ShakeFlashSettings.MAX_THRESHOLD_G +
                                    ShakeFlashSettings.MIN_THRESHOLD_G
                                ) - inverted
                            onSensitivityChange(threshold)
                        }
                    )
                }
            }

            Text(
                text = "Lock-screen reliability",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(top = 4.dp)
            )

            SectionSurface {
                Column {
                    PermissionStatusRow(
                        icon = Icons.Rounded.BatterySaver,
                        title = "Unrestricted battery",
                        subtitle = if (uiState.permissions.ignoringBatteryOptimizations) {
                            "Exempt from Doze limits for reliable screen-off shakes."
                        } else {
                            "Recommended. Prevents Android from pausing shakes while locked."
                        },
                        statusText = if (uiState.permissions.ignoringBatteryOptimizations) "Set" else "Allow",
                        isGranted = uiState.permissions.ignoringBatteryOptimizations,
                        isCritical = uiState.settings.screenOffEnabled,
                        onClick = onRequestBatteryOptimization
                    )
                    HorizontalDivider(color = Hairline)
                    PermissionStatusRow(
                        icon = Icons.Rounded.Notifications,
                        title = "Notifications",
                        subtitle = if (uiState.permissions.notificationsRequiredAtRuntime) {
                            "Shows the active service status and lock-screen toggle."
                        } else {
                            "Allowed automatically on Android 10 to 12."
                        },
                        statusText = if (uiState.permissions.notificationsGranted) "Allowed" else "Off",
                        isGranted = uiState.permissions.notificationsGranted,
                        isCritical = uiState.permissions.notificationsRequiredAtRuntime,
                        onClick = onRequestNotifications
                    )
                }
            }

            Text(
                text = "On Samsung, Xiaomi, OnePlus, or Realme phones, also keep background activity / Autostart allowed if the system stops shakes after long sleep.",
                style = MaterialTheme.typography.bodySmall,
                color = InkMuted
            )

            Text(
                text = "${stringResource(R.string.app_name)} · ${stringResource(R.string.app_credit)}",
                style = MaterialTheme.typography.bodySmall,
                color = TorchAmber,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp, bottom = 16.dp)
            )
        }
    }
}
