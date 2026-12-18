package com.shakeflash.app.sensor

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.os.Handler
import android.os.Looper
import kotlin.math.sqrt

const val GRAVITY_EARTH_MPS2 = 9.80665f
const val SENSOR_PAUSE_RESET_MS = 1_200L
private const val STATIONARY_MIN_MPS2 = 7.0f
private const val STATIONARY_MAX_MPS2 = 13.0f

enum class ShakeGesture {
    DOUBLE_SHAKE
}

/**
 * Tuning parameters for the zero-delay double-shake state machine.
 *
 * @property thresholdG Linear acceleration threshold in multiples of gravity (g).
 * @property shakeSlopMs Minimum gap between two distinct shake peaks (debounce).
 * @property gestureWindowMs Maximum gap allowed between shake #1 and shake #2.
 * @property cooldownMs Quiet period after committing a double shake to ignore rebound motion.
 * @property lowPassAlpha Smoothing factor (0..1) for gravity isolation high-pass filter.
 */
data class ShakeConfig(
    val thresholdG: Float = 2.2f,
    val shakeSlopMs: Long = 120L,
    val gestureWindowMs: Long = 520L,
    val cooldownMs: Long = 450L,
    val lowPassAlpha: Float = 0.8f
)

fun interface Cancellable {
    fun cancel()
}

interface GestureScheduler {
    fun schedule(delayMs: Long, action: () -> Unit): Cancellable
}

/**
 * Pure, deterministic, zero-delay state machine for double-shake detection.
 *
 * Fires [ShakeGesture.DOUBLE_SHAKE] synchronously the instant shake #2 lands
 * inside [ShakeConfig.gestureWindowMs] (0 ms commit delay), then enforces
 * [ShakeConfig.cooldownMs] so rebound motion or extra shakes cannot flip the
 * flashlight straight back.
 *
 * After a sensor pause longer than [SENSOR_PAUSE_RESET_MS]:
 * - If the first sample is near 1 g (phone resting or rotated in a pocket),
 *   re-seeds the gravity vector silently and returns 0 g to prevent false triggers.
 * - If the first sample is far from 1 g (phone woke directly mid-shake), keeps
 *   the prior unit-scaled gravity estimate instead of poisoning gravity with the
 *   shake spike so shake #1 is captured immediately.
 */
class ShakeEngine(
    initialConfig: ShakeConfig = ShakeConfig(),
    private val scheduler: GestureScheduler,
    private val onGestureDetected: (ShakeGesture) -> Unit
) {
    private val lock = Any()
    private var config: ShakeConfig = initialConfig
    private val gravity = FloatArray(3)
    private var gravityInitialized = false
    private var lastSampleMs = 0L

    private var shakeCount = 0
    private var lastShakeMs = 0L
    private var cooldownUntilMs = 0L

    private var pendingExpiry: Cancellable? = null

    fun updateConfig(newConfig: ShakeConfig) {
        synchronized(lock) {
            config = newConfig
        }
    }

    fun reset() {
        synchronized(lock) {
            cancelTimersLocked()
            shakeCount = 0
            lastShakeMs = 0L
            cooldownUntilMs = 0L
            lastSampleMs = 0L
            gravityInitialized = false
        }
    }

    /**
     * Feeds a raw accelerometer sample (m/s^2, including gravity) and extracts
     * orientation-independent linear g-force via a first-order high-pass filter.
     */
    fun onAccelerometerSample(x: Float, y: Float, z: Float, timestampMs: Long): Float {
        var gForce = 0f
        var fired = false

        synchronized(lock) {
            val gapAfterPause = lastSampleMs > 0L &&
                (timestampMs < lastSampleMs || (timestampMs - lastSampleMs) > SENSOR_PAUSE_RESET_MS)
            lastSampleMs = timestampMs

            if (!gravityInitialized || gapAfterPause) {
                val magnitude = sqrt(x * x + y * y + z * z)
                val isNearOneG = magnitude in STATIONARY_MIN_MPS2..STATIONARY_MAX_MPS2

                if (gapAfterPause) {
                    cancelTimersLocked()
                    shakeCount = 0
                    lastShakeMs = 0L
                }

                if (!gravityInitialized && (isNearOneG || magnitude < 0.001f)) {
                    gravity[0] = x
                    gravity[1] = y
                    gravity[2] = z
                    gravityInitialized = true
                    return 0f
                }

                if (isNearOneG) {
                    gravity[0] = x
                    gravity[1] = y
                    gravity[2] = z
                    gravityInitialized = true
                    return 0f
                }

                // Woke mid-shake: preserve normalized prior gravity (or seed scaled 1 g baseline)
                // so the first shake peak is not swallowed or absorbed into gravity.
                if (gravityInitialized) {
                    val prevMag = sqrt(
                        gravity[0] * gravity[0] +
                            gravity[1] * gravity[1] +
                            gravity[2] * gravity[2]
                    )
                    if (prevMag > 0.001f) {
                        val scale = GRAVITY_EARTH_MPS2 / prevMag
                        gravity[0] *= scale
                        gravity[1] *= scale
                        gravity[2] *= scale
                    }
                } else {
                    val scale = GRAVITY_EARTH_MPS2 / magnitude
                    gravity[0] = x * scale
                    gravity[1] = y * scale
                    gravity[2] = z * scale
                    gravityInitialized = true
                }
            }

            val alpha = config.lowPassAlpha.coerceIn(0.5f, 0.95f)
            gravity[0] = alpha * gravity[0] + (1f - alpha) * x
            gravity[1] = alpha * gravity[1] + (1f - alpha) * y
            gravity[2] = alpha * gravity[2] + (1f - alpha) * z

            val linearX = x - gravity[0]
            val linearY = y - gravity[1]
            val linearZ = z - gravity[2]

            gForce = sqrt(
                linearX * linearX + linearY * linearY + linearZ * linearZ
            ) / GRAVITY_EARTH_MPS2

            fired = evaluateLinearGForceLocked(gForce, timestampMs)
        }

        if (fired) {
            onGestureDetected(ShakeGesture.DOUBLE_SHAKE)
        }
        return gForce
    }

    /**
     * Evaluates an already gravity-compensated acceleration magnitude in g-force.
     * Fires [onGestureDetected] synchronously outside the internal lock when
     * shake #2 completes a double shake.
     */
    fun evaluateLinearGForce(gForce: Float, timestampMs: Long): Boolean {
        val fired = synchronized(lock) {
            evaluateLinearGForceLocked(gForce, timestampMs)
        }
        if (fired) {
            onGestureDetected(ShakeGesture.DOUBLE_SHAKE)
        }
        return fired
    }

    private fun evaluateLinearGForceLocked(gForce: Float, timestampMs: Long): Boolean {
        if (timestampMs < cooldownUntilMs) return false
        if (gForce < config.thresholdG) return false

        // Peak debounce: collapse a single brisk flick and its rebound into one peak.
        if (lastShakeMs > 0L && (timestampMs - lastShakeMs) < config.shakeSlopMs) {
            return false
        }

        // Start a fresh sequence if the previous shake fell outside the gesture window.
        if (lastShakeMs > 0L && (timestampMs - lastShakeMs) > config.gestureWindowMs) {
            cancelTimersLocked()
            shakeCount = 0
        }

        lastShakeMs = timestampMs
        shakeCount += 1

        return if (shakeCount == 1) {
            cancelTimersLocked()
            pendingExpiry = scheduler.schedule(config.gestureWindowMs) {
                onSequenceExpired()
            }
            false
        } else {
            // Instant 0 ms commit on shake #2.
            cancelTimersLocked()
            shakeCount = 0
            cooldownUntilMs = timestampMs + config.cooldownMs
            true
        }
    }

    private fun onSequenceExpired() {
        synchronized(lock) {
            if (shakeCount == 1) {
                shakeCount = 0
                pendingExpiry = null
            }
        }
    }

    private fun cancelTimersLocked() {
        pendingExpiry?.cancel()
        pendingExpiry = null
    }
}

/**
 * Android [SensorEventListener] adapter backed by the supplied [Looper]
 * (typically a dedicated high-priority sensor [android.os.HandlerThread] so
 * screen-off and background detection never contend with the main UI thread).
 * Call [release] when unregistering the sensor to guarantee zero leaked callbacks.
 */
class ShakeDetector(
    initialConfig: ShakeConfig = ShakeConfig(),
    looper: Looper = Looper.getMainLooper(),
    private val onSampleReceived: (() -> Unit)? = null,
    onGestureDetected: (ShakeGesture) -> Unit
) : SensorEventListener {

    private val handler = Handler(looper)

    private val looperScheduler = object : GestureScheduler {
        override fun schedule(delayMs: Long, action: () -> Unit): Cancellable {
            val runnable = Runnable { action() }
            handler.postDelayed(runnable, delayMs)
            return Cancellable { handler.removeCallbacks(runnable) }
        }
    }

    private val engine = ShakeEngine(
        initialConfig = initialConfig,
        scheduler = looperScheduler,
        onGestureDetected = onGestureDetected
    )

    fun updateConfig(config: ShakeConfig) {
        engine.updateConfig(config)
    }

    fun reset() {
        engine.reset()
    }

    fun release() {
        engine.reset()
        handler.removeCallbacksAndMessages(null)
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null || event.sensor.type != Sensor.TYPE_ACCELEROMETER) return
        if (event.values.size < 3) return
        onSampleReceived?.invoke()
        // Convert monotonic sensor nanoseconds to milliseconds to avoid wall-clock jumps.
        val timestampMs = event.timestamp / 1_000_000L
        engine.onAccelerometerSample(
            x = event.values[0],
            y = event.values[1],
            z = event.values[2],
            timestampMs = timestampMs
        )
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {
        // No action required; gravity filter adapts smoothly across accuracy updates.
    }
}
