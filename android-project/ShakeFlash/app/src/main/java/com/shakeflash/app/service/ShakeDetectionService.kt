package com.shakeflash.app.service

import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.ForegroundServiceStartNotAllowedException
import android.app.Notification
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.shakeflash.app.MainActivity
import com.shakeflash.app.R
import com.shakeflash.app.ShakeFlashApplication
import com.shakeflash.app.data.ShakeFlashSettings
import com.shakeflash.app.hardware.TorchResult
import com.shakeflash.app.sensor.ShakeConfig
import com.shakeflash.app.sensor.ShakeDetector
import com.shakeflash.app.sensor.ShakeGesture
import com.shakeflash.app.util.PermissionHelper
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground service responsible for continuous double-shake flashlight
 * detection when enabled, including while the phone screen is completely OFF,
 * locked, or running in the background.
 *
 * Uses [ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE] for compatibility
 * with Android 14-16 (API 34-36) while supporting Android 10+ (API 29+).
 *
 * Screen-off reliability measures:
 * - Delivers accelerometer events on a dedicated high-priority [HandlerThread]
 *   with zero FIFO batch latency (`maxReportLatencyUs = 0`).
 * - Acquires a [PowerManager.PARTIAL_WAKE_LOCK] immediately on `ACTION_SCREEN_OFF`,
 *   renewed both by a coroutine (every 45 min) and a Doze-safe inexact
 *   [AlarmManager.setAndAllowWhileIdle] ping (every 15 min, no exact-alarm
 *   permission required).
 * - Monitors live sensor delivery with a stall watchdog (450 ms after screen-off,
 *   then every 5 s while locked). If an OEM sensor HAL silently drops the
 *   listener, it re-registers automatically and alternates between the wake-up
 *   and standard [Sensor.TYPE_ACCELEROMETER] if one variant repeatedly stalls.
 * - Releases the wake lock, watchdog, and alarm immediately when the screen
 *   turns on, screen-off detection is disabled, or the service stops.
 */
class ShakeDetectionService : LifecycleService() {

    private val app: ShakeFlashApplication
        get() = application as ShakeFlashApplication

    private var sensorManager: SensorManager? = null
    private var wakeUpAccelerometer: Sensor? = null
    private var standardAccelerometer: Sensor? = null
    private var useWakeUpAccelerometer = true

    private var sensorThread: HandlerThread? = null
    private var sensorHandler: Handler? = null
    private var shakeDetector: ShakeDetector? = null

    private var powerManager: PowerManager? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var alarmManager: AlarmManager? = null

    private var wakeLockRenewalJob: Job? = null
    private var sensorWatchdogJob: Job? = null
    private var watchdogAlarmIntent: PendingIntent? = null

    @Volatile
    private var currentSettings: ShakeFlashSettings = ShakeFlashSettings()

    @Volatile
    private var isScreenInteractive = true

    @Volatile
    private var lastSensorEventElapsedMs = 0L

    private var sensorRegisteredElapsedMs = 0L
    private var consecutiveSensorStalls = 0

    private var isForegroundStarted = false
    private var isSensorRegistered = false
    private var registeredSamplingPeriodUs: Int? = null
    private var registeredSensor: Sensor? = null
    private var isScreenReceiverRegistered = false
    private var isWatchdogReceiverRegistered = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    isScreenInteractive = false
                    app.stateRepository.setScreenInteractive(false)
                    // Acquire wake lock immediately before the CPU suspends.
                    if (shouldHoldWakeLock()) {
                        startWakeLockMaintenance()
                    }
                    updateSensorRegistration()
                    updateNotification()
                }
                Intent.ACTION_SCREEN_ON,
                Intent.ACTION_USER_PRESENT -> {
                    val interactive = refreshScreenInteractive()
                    if (interactive) {
                        stopSensorWatchdog()
                        stopWakeLockMaintenance()
                        consecutiveSensorStalls = 0
                        if (isSensorRegistered) {
                            recoverSensorIfStalled(SENSOR_STALL_THRESHOLD_MS)
                        }
                    }
                    updateSensorRegistration()
                    updateNotification()
                }
            }
        }
    }

    private val watchdogReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != ACTION_WATCHDOG_PING) return
            if (shouldHoldWakeLock()) {
                acquireWakeLock()
                recoverSensorIfStalled(SENSOR_STALL_THRESHOLD_MS)
                scheduleNextWatchdogAlarm()
            } else {
                cancelWatchdogAlarm()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()

        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        wakeUpAccelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true)
        standardAccelerometer = sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, false)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        useWakeUpAccelerometer = wakeUpAccelerometer != null

        powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        alarmManager = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        refreshScreenInteractive()

        wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            WAKE_LOCK_TAG
        )?.apply {
            setReferenceCounted(false)
        }

        val thread = HandlerThread("ShakeFlashSensor", Process.THREAD_PRIORITY_MORE_FAVORABLE).apply {
            start()
        }
        sensorThread = thread
        sensorHandler = Handler(thread.looper)

        shakeDetector = ShakeDetector(
            initialConfig = currentSettings.toShakeConfig(),
            looper = thread.looper,
            onSampleReceived = {
                lastSensorEventElapsedMs = SystemClock.elapsedRealtime()
            },
            onGestureDetected = ::handleGesture
        )

        val screenFilter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        ContextCompat.registerReceiver(
            this,
            screenReceiver,
            screenFilter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        isScreenReceiverRegistered = true

        ContextCompat.registerReceiver(
            this,
            watchdogReceiver,
            IntentFilter(ACTION_WATCHDOG_PING),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        isWatchdogReceiverRegistered = true

        observeSettings()
        observeNotificationState()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)

        when (intent?.action) {
            ACTION_STOP -> {
                ensureForegroundIfNeededBeforeStop()
                lifecycleScope.launch {
                    app.appPreferences.setDetectionEnabled(false)
                    stopServiceCleanly()
                }
                return START_NOT_STICKY
            }
            ACTION_TOGGLE_FLASH -> {
                ensureForeground()
                toggleFlashlight()
                return START_STICKY
            }
            ACTION_START -> {
                if (activeAccelerometer() == null) {
                    app.stateRepository.postStatusMessage(
                        "No accelerometer sensor was found on this device."
                    )
                    ensureForegroundIfNeededBeforeStop()
                    lifecycleScope.launch {
                        app.appPreferences.setDetectionEnabled(false)
                        stopServiceCleanly()
                    }
                    return START_NOT_STICKY
                }
                refreshScreenInteractive()
                ensureForeground()
                app.stateRepository.setServiceRunning(true)
                updateSensorRegistration()
                updateNotification()
                return START_STICKY
            }
            else -> {
                // Process recreated by the system (START_STICKY) with a null intent.
                refreshScreenInteractive()
                ensureForeground()
                lifecycleScope.launch {
                    val saved = app.appPreferences.settingsFlow.first()
                    if (!saved.detectionEnabled || activeAccelerometer() == null) {
                        stopServiceCleanly()
                    } else {
                        currentSettings = saved
                        shakeDetector?.updateConfig(saved.toShakeConfig())
                        app.stateRepository.setServiceRunning(true)
                        updateSensorRegistration()
                        updateNotification()
                    }
                }
                return START_STICKY
            }
        }
    }

    override fun onDestroy() {
        stopSensorWatchdog()
        unregisterSensor()
        stopWakeLockMaintenance()

        shakeDetector?.release()
        shakeDetector = null
        sensorHandler?.removeCallbacksAndMessages(null)
        sensorHandler = null
        sensorThread?.quitSafely()
        sensorThread = null

        if (isScreenReceiverRegistered) {
            runCatching { unregisterReceiver(screenReceiver) }
            isScreenReceiverRegistered = false
        }
        if (isWatchdogReceiverRegistered) {
            runCatching { unregisterReceiver(watchdogReceiver) }
            isWatchdogReceiverRegistered = false
        }

        app.stateRepository.setServiceRunning(false)
        app.stateRepository.setSensorPausedForScreenOff(false)
        isForegroundStarted = false
        super.onDestroy()
    }

    private fun refreshScreenInteractive(): Boolean {
        val interactive = powerManager?.isInteractive ?: true
        isScreenInteractive = interactive
        app.stateRepository.setScreenInteractive(interactive)
        return interactive
    }

    private fun activeAccelerometer(): Sensor? {
        return if (useWakeUpAccelerometer) {
            wakeUpAccelerometer ?: standardAccelerometer
        } else {
            standardAccelerometer ?: wakeUpAccelerometer
        }
    }

    private fun hasAlternateAccelerometer(): Boolean {
        val wake = wakeUpAccelerometer
        val std = standardAccelerometer
        return wake != null && std != null && wake != std
    }

    private fun observeSettings() {
        lifecycleScope.launch {
            app.appPreferences.settingsFlow.collectLatest { settings ->
                currentSettings = settings
                shakeDetector?.updateConfig(settings.toShakeConfig())
                if (isForegroundStarted) {
                    updateSensorRegistration()
                    updateNotification()
                }
            }
        }
    }

    private fun observeNotificationState() {
        lifecycleScope.launch {
            app.stateRepository.state
                .map { Triple(it.isFlashlightOn, it.isSensorPausedForScreenOff, it.isScreenInteractive) }
                .distinctUntilChanged()
                .collectLatest {
                    if (isForegroundStarted) {
                        updateNotification()
                    }
                }
        }
    }

    /**
     * Invoked on [sensorThread] the instant shake #2 completes.
     * All operations here are thread-safe so the main UI thread never blocks it.
     */
    private fun handleGesture(gesture: ShakeGesture) {
        if (gesture != ShakeGesture.DOUBLE_SHAKE) return
        val now = System.currentTimeMillis()

        // Keep CPU awake through the hardware torch call when triggered while locked.
        if (!isScreenInteractive) {
            acquireWakeLock()
        }

        // Toggle the hardware LED first for instant response on shake #2.
        val result = app.flashlightController.toggle()
        vibrateDoubleShake()

        when (result) {
            is TorchResult.Success -> {
                val label = if (result.isEnabled) "Flashlight turned ON" else "Flashlight turned OFF"
                app.stateRepository.recordGesture(gesture, now, "Double shake · $label")
            }
            is TorchResult.Unavailable -> {
                app.stateRepository.recordGesture(gesture, now, result.reason)
            }
            is TorchResult.Error -> {
                app.stateRepository.recordGesture(gesture, now, result.message)
            }
        }
    }

    private fun toggleFlashlight() {
        when (val result = app.flashlightController.toggle()) {
            is TorchResult.Success -> Unit
            is TorchResult.Unavailable -> app.stateRepository.postStatusMessage(result.reason)
            is TorchResult.Error -> app.stateRepository.postStatusMessage(result.message)
        }
    }

    private fun shouldHoldWakeLock(): Boolean {
        return isForegroundStarted &&
            currentSettings.screenOffEnabled &&
            !isScreenInteractive &&
            activeAccelerometer() != null
    }

    private fun updateSensorRegistration() {
        val manager = sensorManager
        val sensor = activeAccelerometer()
        val detector = shakeDetector
        val handler = sensorHandler

        if (manager == null || sensor == null || detector == null || handler == null) {
            stopSensorWatchdog()
            unregisterSensor()
            stopWakeLockMaintenance()
            return
        }

        val shouldPauseForScreenOff = !isScreenInteractive && !currentSettings.screenOffEnabled
        app.stateRepository.setSensorPausedForScreenOff(shouldPauseForScreenOff)

        if (shouldPauseForScreenOff) {
            stopSensorWatchdog()
            unregisterSensor()
            stopWakeLockMaintenance()
            return
        }

        val desiredSamplingPeriodUs = if (currentSettings.batteryFriendlyMode) {
            BATTERY_FRIENDLY_SAMPLING_US
        } else {
            SensorManager.SENSOR_DELAY_GAME
        }

        val needsRebind = isSensorRegistered &&
            (registeredSamplingPeriodUs != desiredSamplingPeriodUs || registeredSensor != sensor)
        if (needsRebind) {
            unregisterSensor()
        }

        if (!isSensorRegistered) {
            detector.reset()
            val registered = runCatching {
                manager.registerListener(detector, sensor, desiredSamplingPeriodUs, 0, handler)
            }.getOrDefault(false)

            isSensorRegistered = registered
            registeredSamplingPeriodUs = if (registered) desiredSamplingPeriodUs else null
            registeredSensor = if (registered) sensor else null
            if (registered) {
                sensorRegisteredElapsedMs = SystemClock.elapsedRealtime()
            } else {
                Log.w(TAG, "Failed to register accelerometer listener")
            }
        }

        if (isSensorRegistered && shouldHoldWakeLock()) {
            startWakeLockMaintenance()
            startSensorWatchdog()
        } else {
            stopSensorWatchdog()
            stopWakeLockMaintenance()
        }
    }

    private fun unregisterSensor() {
        if (!isSensorRegistered) return
        val detector = shakeDetector
        if (detector != null) {
            runCatching { sensorManager?.unregisterListener(detector) }
            detector.reset()
        }
        isSensorRegistered = false
        registeredSamplingPeriodUs = null
        registeredSensor = null
    }

    private fun startSensorWatchdog() {
        if (sensorWatchdogJob?.isActive == true) return
        sensorWatchdogJob = lifecycleScope.launch {
            // Fast initial probe catches OEM HALs that drop listeners immediately on screen-off.
            delay(INITIAL_SCREEN_OFF_CHECK_MS)
            if (isActive && shouldHoldWakeLock()) {
                recoverSensorIfStalled(INITIAL_SCREEN_OFF_STALL_MS)
            }
            while (isActive && shouldHoldWakeLock()) {
                delay(SENSOR_WATCHDOG_INTERVAL_MS)
                if (shouldHoldWakeLock()) {
                    recoverSensorIfStalled(SENSOR_STALL_THRESHOLD_MS)
                }
            }
        }
    }

    private fun stopSensorWatchdog() {
        sensorWatchdogJob?.cancel()
        sensorWatchdogJob = null
    }

    private fun recoverSensorIfStalled(thresholdMs: Long) {
        if (!isForegroundStarted || activeAccelerometer() == null) return
        val shouldPause = !isScreenInteractive && !currentSettings.screenOffEnabled
        if (shouldPause) return

        val now = SystemClock.elapsedRealtime()
        val lastActivity = maxOf(lastSensorEventElapsedMs, sensorRegisteredElapsedMs)
        val silentMs = now - lastActivity

        if (!isSensorRegistered || silentMs >= thresholdMs) {
            consecutiveSensorStalls += 1
            Log.w(
                TAG,
                "Accelerometer silent for ${silentMs} ms (stall #$consecutiveSensorStalls); re-registering"
            )
            if (consecutiveSensorStalls >= 2 && hasAlternateAccelerometer()) {
                useWakeUpAccelerometer = !useWakeUpAccelerometer
                consecutiveSensorStalls = 0
                Log.w(TAG, "Switched accelerometer variant; useWakeUp=$useWakeUpAccelerometer")
            }
            if (shouldHoldWakeLock()) {
                acquireWakeLock()
            }
            unregisterSensor()
            updateSensorRegistration()
        } else {
            consecutiveSensorStalls = 0
        }
    }

    private fun startWakeLockMaintenance() {
        acquireWakeLock()
        scheduleNextWatchdogAlarm()
        if (wakeLockRenewalJob?.isActive == true) return
        wakeLockRenewalJob = lifecycleScope.launch {
            while (isActive) {
                delay(WAKE_LOCK_RENEW_INTERVAL_MS)
                if (shouldHoldWakeLock()) {
                    acquireWakeLock()
                    scheduleNextWatchdogAlarm()
                } else {
                    break
                }
            }
        }
    }

    private fun stopWakeLockMaintenance() {
        wakeLockRenewalJob?.cancel()
        wakeLockRenewalJob = null
        cancelWatchdogAlarm()
        releaseWakeLock()
    }

    private fun scheduleNextWatchdogAlarm() {
        val manager = alarmManager ?: return
        val pendingIntent = watchdogAlarmIntent ?: PendingIntent.getBroadcast(
            this,
            REQ_WATCHDOG_PING,
            Intent(ACTION_WATCHDOG_PING).setPackage(packageName),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        ).also { watchdogAlarmIntent = it }

        val triggerAt = SystemClock.elapsedRealtime() + WATCHDOG_ALARM_INTERVAL_MS
        runCatching {
            manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
        }.onFailure { Log.w(TAG, "Unable to schedule Doze watchdog alarm", it) }
    }

    private fun cancelWatchdogAlarm() {
        val pendingIntent = watchdogAlarmIntent ?: return
        runCatching {
            alarmManager?.cancel(pendingIntent)
            pendingIntent.cancel()
        }
        watchdogAlarmIntent = null
    }

    private fun acquireWakeLock() {
        val lock = wakeLock ?: return
        // With setReferenceCounted(false), calling acquire(timeout) refreshes the deadline.
        runCatching { lock.acquire(WAKE_LOCK_TIMEOUT_MS) }
            .onFailure { Log.w(TAG, "Unable to acquire wake lock", it) }
    }

    private fun releaseWakeLock() {
        val lock = wakeLock ?: return
        if (lock.isHeld) {
            runCatching { lock.release() }
                .onFailure { Log.w(TAG, "Unable to release wake lock", it) }
        }
    }

    private fun ensureForeground() {
        val notification = buildServiceNotification()
        if (!isForegroundStarted) {
            val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            } else {
                0
            }
            ServiceCompat.startForeground(this, NOTIFICATION_ID_SERVICE, notification, fgsType)
            isForegroundStarted = true
        }
    }

    private fun ensureForegroundIfNeededBeforeStop() {
        if (!isForegroundStarted) {
            runCatching { ensureForeground() }
        }
    }

    private fun stopServiceCleanly() {
        stopSensorWatchdog()
        unregisterSensor()
        stopWakeLockMaintenance()
        app.stateRepository.setServiceRunning(false)
        app.stateRepository.setSensorPausedForScreenOff(false)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        isForegroundStarted = false
        stopSelf()
    }

    @SuppressLint("MissingPermission")
    private fun updateNotification() {
        if (!PermissionHelper.hasNotificationPermission(this)) return
        runCatching {
            NotificationManagerCompat.from(this)
                .notify(NOTIFICATION_ID_SERVICE, buildServiceNotification())
        }.onFailure { Log.w(TAG, "Unable to update service notification", it) }
    }

    private fun buildServiceNotification(): Notification {
        val runtime = app.stateRepository.state.value
        val title = if (runtime.isFlashlightOn) {
            getString(R.string.notification_service_title_torch_on)
        } else {
            getString(R.string.notification_service_title_active)
        }
        val body = when {
            runtime.isSensorPausedForScreenOff ->
                getString(R.string.notification_service_text_paused)
            !runtime.isScreenInteractive && currentSettings.screenOffEnabled ->
                getString(R.string.notification_service_text_locked_ready)
            else ->
                getString(R.string.notification_service_text_ready)
        }

        val openAppIntent = PendingIntent.getActivity(
            this,
            REQ_OPEN_APP,
            Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val toggleFlashIntent = PendingIntent.getService(
            this,
            REQ_TOGGLE_FLASH,
            Intent(this, ShakeDetectionService::class.java).setAction(ACTION_TOGGLE_FLASH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = PendingIntent.getService(
            this,
            REQ_STOP,
            Intent(this, ShakeDetectionService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, ShakeFlashApplication.CHANNEL_ID_SERVICE)
            .setSmallIcon(R.drawable.ic_notification_flash)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openAppIntent)
            .addAction(0, getString(R.string.notification_action_toggle_flash), toggleFlashIntent)
            .addAction(0, getString(R.string.notification_action_stop), stopIntent)
            .build()
    }

    private fun vibrateDoubleShake() {
        if (!currentSettings.hapticFeedbackEnabled) return
        runCatching {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val manager = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                manager?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return

            if (!vibrator.hasVibrator()) return
            val effect = VibrationEffect.createOneShot(40L, VibrationEffect.DEFAULT_AMPLITUDE)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val attrs = VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_HARDWARE_FEEDBACK)
                    .build()
                vibrator.vibrate(effect, attrs)
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(effect)
            }
        }
    }

    private fun ShakeFlashSettings.toShakeConfig(): ShakeConfig {
        return ShakeConfig(
            thresholdG = sensitivityThresholdG,
            shakeSlopMs = shakeSlopMs,
            gestureWindowMs = gestureWindowMs,
            cooldownMs = cooldownMs,
            lowPassAlpha = if (batteryFriendlyMode) 0.72f else 0.8f
        )
    }

    companion object {
        private const val TAG = "ShakeDetectionService"
        private const val WAKE_LOCK_TAG = "ShakeFlash::LockedScreenAccelerometer"
        private const val WAKE_LOCK_TIMEOUT_MS = 60L * 60L * 1000L // 1 hour
        private const val WAKE_LOCK_RENEW_INTERVAL_MS = 45L * 60L * 1000L // 45 min
        private const val WATCHDOG_ALARM_INTERVAL_MS = 15L * 60L * 1000L // 15 min (> 9 min Doze cap)
        private const val INITIAL_SCREEN_OFF_CHECK_MS = 450L
        private const val INITIAL_SCREEN_OFF_STALL_MS = 300L
        private const val SENSOR_WATCHDOG_INTERVAL_MS = 5_000L
        private const val SENSOR_STALL_THRESHOLD_MS = 1_500L
        private const val BATTERY_FRIENDLY_SAMPLING_US = 33_333 // ~30 Hz

        private const val NOTIFICATION_ID_SERVICE = 1001
        private const val REQ_OPEN_APP = 101
        private const val REQ_TOGGLE_FLASH = 102
        private const val REQ_STOP = 104
        private const val REQ_WATCHDOG_PING = 105

        const val ACTION_START = "com.shakeflash.app.action.START"
        const val ACTION_STOP = "com.shakeflash.app.action.STOP"
        const val ACTION_TOGGLE_FLASH = "com.shakeflash.app.action.TOGGLE_FLASH"
        private const val ACTION_WATCHDOG_PING = "com.shakeflash.app.action.WATCHDOG_PING"

        /**
         * Starts (or updates) the single foreground service instance safely,
         * catching Android 12+ background start restrictions.
         */
        fun start(context: Context): Boolean {
            val intent = Intent(context, ShakeDetectionService::class.java).setAction(ACTION_START)
            return try {
                ContextCompat.startForegroundService(context.applicationContext, intent)
                true
            } catch (e: Exception) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    e is ForegroundServiceStartNotAllowedException
                ) {
                    Log.w(TAG, "Foreground service start blocked from background", e)
                } else {
                    Log.e(TAG, "Failed to start ShakeDetectionService", e)
                }
                false
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, ShakeDetectionService::class.java)
            runCatching { context.applicationContext.stopService(intent) }
        }
    }
}
