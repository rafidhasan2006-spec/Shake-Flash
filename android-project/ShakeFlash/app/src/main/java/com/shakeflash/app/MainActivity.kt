package com.shakeflash.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import com.shakeflash.app.service.ShakeDetectionService
import com.shakeflash.app.ui.ShakeFlashApp
import com.shakeflash.app.ui.theme.ShakeFlashTheme
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private val app: ShakeFlashApplication
        get() = application as ShakeFlashApplication

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        super.onCreate(savedInstanceState)

        restoreServiceIfPreviouslyEnabled()

        setContent {
            ShakeFlashTheme {
                ShakeFlashApp(application = app)
            }
        }
    }

    private fun restoreServiceIfPreviouslyEnabled() {
        lifecycleScope.launch {
            val settings = app.appPreferences.settingsFlow.first()
            val runtime = app.stateRepository.state.value
            if (settings.detectionEnabled && !runtime.isServiceRunning) {
                if (app.hardwareCapabilities.hasAccelerometer()) {
                    ShakeDetectionService.start(this@MainActivity)
                } else {
                    app.appPreferences.setDetectionEnabled(false)
                }
            }
        }
    }
}
