package com.shakeflash.app.hardware

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager

data class DeviceHardwareSnapshot(
    val hasFlashlight: Boolean,
    val hasAccelerometer: Boolean,
    val hasWakeUpAccelerometer: Boolean,
    val accelerometerName: String?
)

/**
 * Safely probes flashlight and accelerometer hardware without crashing on
 * restricted, emulated, or sensor-less devices.
 */
class HardwareCapabilities(private val context: Context) {

    fun inspect(): DeviceHardwareSnapshot {
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val wakeUpAccel = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true)
        val accelerometer = wakeUpAccel ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        return DeviceHardwareSnapshot(
            hasFlashlight = hasFlashHardware(),
            hasAccelerometer = accelerometer != null,
            hasWakeUpAccelerometer = wakeUpAccel != null,
            accelerometerName = accelerometer?.name
        )
    }

    fun hasFlashHardware(): Boolean {
        val pm = context.packageManager
        if (pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) {
            return true
        }
        val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
            ?: return false
        return runCatching {
            cameraManager.cameraIdList.any { id ->
                cameraManager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
        }.getOrDefault(false)
    }

    fun hasAccelerometer(): Boolean {
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        return sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true) != null ||
            sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null
    }
}
