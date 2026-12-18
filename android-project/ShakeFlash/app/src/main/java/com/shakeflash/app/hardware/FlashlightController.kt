package com.shakeflash.app.hardware

import android.content.Context
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.shakeflash.app.data.ServiceStateRepository

sealed interface TorchResult {
    data class Success(val isEnabled: Boolean) : TorchResult
    data class Unavailable(val reason: String) : TorchResult
    data class Error(val message: String) : TorchResult
}

/**
 * Controls the device LED flashlight via [CameraManager.setTorchMode] and keeps
 * [ServiceStateRepository] synchronized via [CameraManager.TorchCallback].
 *
 * Works on Android 10-16 (API 29-36) without requesting runtime CAMERA permission,
 * including from the foreground service while the screen is off or locked.
 * Thread-safe for concurrent calls from the dedicated sensor thread and UI thread.
 */
class FlashlightController(
    context: Context,
    private val stateRepository: ServiceStateRepository
) {
    private val cameraManager: CameraManager? =
        context.applicationContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager

    private val mainHandler = Handler(Looper.getMainLooper())
    private val lock = Any()

    @Volatile
    private var torchCameraId: String? = null

    @Volatile
    private var isTorchOn: Boolean = false

    @Volatile
    private var isCallbackRegistered: Boolean = false

    private val torchCallback = object : CameraManager.TorchCallback() {
        override fun onTorchModeChanged(cameraId: String, enabled: Boolean) {
            val matched = synchronized(lock) {
                val activeId = torchCameraId ?: resolveTorchCameraId()
                if (cameraId == activeId) {
                    isTorchOn = enabled
                    true
                } else {
                    false
                }
            }
            if (matched) {
                stateRepository.setFlashlightOn(enabled)
            }
        }

        override fun onTorchModeUnavailable(cameraId: String) {
            val matched = synchronized(lock) {
                val activeId = torchCameraId ?: resolveTorchCameraId()
                if (cameraId == activeId) {
                    isTorchOn = false
                    true
                } else {
                    false
                }
            }
            if (matched) {
                stateRepository.setFlashlightUnavailable(true)
            }
        }
    }

    fun startObserving() {
        synchronized(lock) {
            if (isCallbackRegistered) return
            val manager = cameraManager ?: return
            resolveTorchCameraId()
            runCatching {
                manager.registerTorchCallback(torchCallback, mainHandler)
                isCallbackRegistered = true
            }.onFailure { error ->
                Log.w(TAG, "Unable to register TorchCallback", error)
            }
        }
    }

    fun stopObserving() {
        synchronized(lock) {
            if (!isCallbackRegistered) return
            val manager = cameraManager ?: return
            runCatching {
                manager.unregisterTorchCallback(torchCallback)
            }.onFailure { error ->
                Log.w(TAG, "Unable to unregister TorchCallback", error)
            }
            isCallbackRegistered = false
        }
    }

    fun toggle(): TorchResult {
        return synchronized(lock) {
            setEnabledLocked(!isTorchOn)
        }
    }

    fun setEnabled(enabled: Boolean): TorchResult {
        return synchronized(lock) {
            setEnabledLocked(enabled)
        }
    }

    private fun setEnabledLocked(enabled: Boolean, allowRetry: Boolean = true): TorchResult {
        val manager = cameraManager
            ?: return TorchResult.Unavailable("Camera service is unavailable on this device.")

        val cameraId = torchCameraId ?: resolveTorchCameraId()
            ?: return TorchResult.Unavailable("This device does not have a controllable LED flashlight.")

        return try {
            manager.setTorchMode(cameraId, enabled)
            isTorchOn = enabled
            stateRepository.setFlashlightOn(enabled)
            TorchResult.Success(enabled)
        } catch (e: CameraAccessException) {
            val isTransient = e.reason == CameraAccessException.CAMERA_ERROR ||
                e.reason == CameraAccessException.CAMERA_DISCONNECTED
            if (allowRetry && isTransient) {
                Log.w(TAG, "Transient CameraAccessException (${e.reason}); retrying torch toggle", e)
                torchCameraId = null
                try {
                    Thread.sleep(RETRY_DELAY_MS)
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                }
                return setEnabledLocked(enabled, allowRetry = false)
            }

            val reason = when (e.reason) {
                CameraAccessException.CAMERA_IN_USE,
                CameraAccessException.MAX_CAMERAS_IN_USE ->
                    "Flashlight is currently in use by another app (such as the Camera)."
                CameraAccessException.CAMERA_DISABLED ->
                    "Camera and flashlight are disabled by device policy."
                CameraAccessException.CAMERA_DISCONNECTED ->
                    "Flashlight hardware was disconnected."
                else -> "Unable to access flashlight right now."
            }
            Log.w(TAG, "CameraAccessException toggling torch: ${e.reason}", e)
            stateRepository.setFlashlightUnavailable(
                e.reason == CameraAccessException.CAMERA_IN_USE ||
                    e.reason == CameraAccessException.MAX_CAMERAS_IN_USE
            )
            TorchResult.Unavailable(reason)
        } catch (e: SecurityException) {
            Log.w(TAG, "SecurityException toggling torch", e)
            TorchResult.Error("System denied access to the flashlight.")
        } catch (e: IllegalArgumentException) {
            torchCameraId = null
            if (allowRetry) {
                Log.w(TAG, "Stale cameraId when toggling torch; retrying after re-resolve", e)
                return setEnabledLocked(enabled, allowRetry = false)
            }
            Log.w(TAG, "Invalid cameraId when toggling torch", e)
            TorchResult.Unavailable("No valid flashlight unit was found.")
        } catch (e: Exception) {
            Log.e(TAG, "Unexpected error toggling torch", e)
            TorchResult.Error("Unexpected error while controlling flashlight.")
        }
    }

    private fun resolveTorchCameraId(): String? {
        val manager = cameraManager ?: return null
        return runCatching {
            val ids = manager.cameraIdList
            // Prefer the rear-facing camera LED flash.
            val backId = ids.firstOrNull { id ->
                val chars = manager.getCameraCharacteristics(id)
                chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true &&
                    chars.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
            }
            val selected = backId ?: ids.firstOrNull { id ->
                manager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
            torchCameraId = selected
            selected
        }.onFailure { error ->
            Log.w(TAG, "Failed to inspect camera characteristics", error)
        }.getOrNull()
    }

    companion object {
        private const val TAG = "FlashlightController"
        private const val RETRY_DELAY_MS = 50L
    }
}
