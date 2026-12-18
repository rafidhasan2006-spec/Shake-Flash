package com.shakeflash.app.ui

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FlashlightOn
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.shakeflash.app.R
import com.shakeflash.app.ShakeFlashApplication
import com.shakeflash.app.service.ShakeDetectionService
import com.shakeflash.app.ui.theme.Hairline
import com.shakeflash.app.ui.theme.InkPrimary
import com.shakeflash.app.ui.theme.Obsidian
import com.shakeflash.app.ui.theme.SurfaceRaised
import com.shakeflash.app.ui.theme.TorchAmber
import com.shakeflash.app.util.PermissionHelper
import kotlinx.coroutines.delay

private const val ROUTE_DASHBOARD = "dashboard"
private const val ROUTE_SETTINGS = "settings"

@Composable
fun ShakeFlashApp(application: ShakeFlashApplication) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }
    var showSplash by rememberSaveable { mutableStateOf(true) }

    val viewModel: ShakeFlashViewModel = viewModel(
        factory = ShakeFlashViewModel.Factory(application)
    )
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) {
        if (showSplash) {
            delay(1_250L)
            showSplash = false
        }
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        viewModel.refreshSystemStatus()
        if (granted) {
            if (uiState.settings.detectionEnabled) {
                ShakeDetectionService.start(context)
            }
        } else {
            application.stateRepository.postStatusMessage(
                "Notification permission denied. Shake detection still works, but the lock-screen status notification is hidden."
            )
        }
    }

    // Re-check runtime permissions and battery optimization state on resume.
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.refreshSystemStatus()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(uiState.runtime.statusMessage) {
        val message = uiState.runtime.statusMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message)
        viewModel.clearStatusMessage()
    }

    Box(modifier = Modifier.fillMaxSize()) {
        NavHost(navController = navController, startDestination = ROUTE_DASHBOARD) {
            composable(ROUTE_DASHBOARD) {
                DashboardScreen(
                    uiState = uiState,
                    snackbarHostState = snackbarHostState,
                    onToggleFlashlight = viewModel::toggleFlashlight,
                    onToggleDetection = { enabled ->
                        viewModel.setDetectionEnabled(enabled)
                        if (enabled &&
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                            !uiState.permissions.notificationsGranted
                        ) {
                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        }
                    },
                    onScreenOffChange = viewModel::setScreenOffEnabled,
                    onSensitivityChange = viewModel::updateSensitivityThreshold,
                    onRequestNotifications = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                            !uiState.permissions.notificationsGranted
                        ) {
                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            PermissionHelper.openNotificationSettings(context)
                        }
                    },
                    onRequestBatteryOptimization = {
                        PermissionHelper.requestIgnoreBatteryOptimizations(context)
                    },
                    onOpenSettings = { navController.navigate(ROUTE_SETTINGS) }
                )
            }

            composable(ROUTE_SETTINGS) {
                SettingsScreen(
                    uiState = uiState,
                    onNavigateBack = { navController.popBackStack() },
                    onGestureWindowChange = viewModel::updateGestureWindow,
                    onCooldownChange = viewModel::updateCooldown,
                    onShakeSlopChange = viewModel::updateShakeSlop,
                    onScreenOffChange = viewModel::setScreenOffEnabled,
                    onStartOnBootChange = viewModel::setStartOnBootEnabled,
                    onBatteryFriendlyChange = viewModel::setBatteryFriendlyMode,
                    onHapticFeedbackChange = viewModel::setHapticFeedbackEnabled,
                    onResetDefaults = viewModel::resetSettingsToDefaults
                )
            }
        }

        AnimatedVisibility(
            visible = showSplash,
            exit = fadeOut(animationSpec = tween(durationMillis = 300))
        ) {
            SplashOverlay(onDismiss = { showSplash = false })
        }
    }
}

@Composable
private fun SplashOverlay(onDismiss: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Obsidian)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss
            ),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Surface(
                modifier = Modifier.size(72.dp),
                shape = RoundedCornerShape(20.dp),
                color = SurfaceRaised,
                border = BorderStroke(1.dp, Hairline)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Rounded.FlashlightOn,
                        contentDescription = null,
                        tint = TorchAmber,
                        modifier = Modifier.size(34.dp)
                    )
                }
            }
            Spacer(modifier = Modifier.height(18.dp))
            Text(
                text = stringResource(R.string.app_name),
                style = MaterialTheme.typography.headlineMedium,
                color = InkPrimary
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = stringResource(R.string.app_credit),
                style = MaterialTheme.typography.bodyMedium,
                color = TorchAmber
            )
        }
    }
}
