package com.shakeflash.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.shakeflash.app.data.AppPreferences
import com.shakeflash.app.data.ServiceStateRepository
import com.shakeflash.app.hardware.FlashlightController
import com.shakeflash.app.hardware.HardwareCapabilities

/**
 * Application entry point holding single shared instances of hardware
 * controllers and reactive state so the UI and [ShakeDetectionService] always
 * stay synchronized without duplicate [android.hardware.camera2.CameraManager.TorchCallback]
 * listeners.
 */
class ShakeFlashApplication : Application() {

    lateinit var appPreferences: AppPreferences
        private set

    lateinit var stateRepository: ServiceStateRepository
        private set

    lateinit var hardwareCapabilities: HardwareCapabilities
        private set

    lateinit var flashlightController: FlashlightController
        private set

    private val processLifecycleObserver = object : DefaultLifecycleObserver {
        override fun onStart(owner: LifecycleOwner) {
            stateRepository.setAppInForeground(true)
        }

        override fun onStop(owner: LifecycleOwner) {
            stateRepository.setAppInForeground(false)
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()

        appPreferences = AppPreferences(this)
        stateRepository = ServiceStateRepository()
        hardwareCapabilities = HardwareCapabilities(this)
        flashlightController = FlashlightController(this, stateRepository)

        flashlightController.startObserving()
        ProcessLifecycleOwner.get().lifecycle.addObserver(processLifecycleObserver)
    }

    override fun onTerminate() {
        flashlightController.stopObserving()
        ProcessLifecycleOwner.get().lifecycle.removeObserver(processLifecycleObserver)
        super.onTerminate()
    }

    private fun createNotificationChannels() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return

        val serviceChannel = NotificationChannel(
            CHANNEL_ID_SERVICE,
            getString(R.string.channel_service_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.channel_service_description)
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
        }

        manager.createNotificationChannel(serviceChannel)
    }

    companion object {
        const val CHANNEL_ID_SERVICE = "shake_flash_service"
    }
}
