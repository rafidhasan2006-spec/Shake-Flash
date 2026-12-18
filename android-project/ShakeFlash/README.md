# Shake Flash (Android)

**Made by Rafid Hasan, KUET**

Modern Kotlin + Jetpack Compose Android application supporting **Android 10 (API 29) through Android 16 (API 36)** and newer compatible versions.

## Features

- **Instant Double-Shake Flashlight (0 ms delay)**: Shake twice to turn the rear LED flashlight ON, shake twice again to turn it OFF. Toggles directly via `CameraManager.setTorchMode` with live `TorchCallback` synchronization and zero extra commit wait. No camera-launching features or gestures.
- **Works When Screen Is Off / Locked**: Enabled by default via **Work When Screen Is Off**. Runs a `specialUse` foreground service (`stopWithTask="false"`), delivers accelerometer events on a dedicated high-priority `HandlerThread` with zero batch latency (`maxReportLatencyUs = 0`), holds a `PARTIAL_WAKE_LOCK` renewed every 45 minutes alongside a Doze-safe 15-minute `AlarmManager.setAndAllowWhileIdle` ping, and runs a sensor-stall watchdog that automatically re-registers (and switches between wake-up and standard accelerometer) if an OEM HAL drops the listener on screen-off.
- **Reliable Detection**: High-pass gravity filter with automatic 1,200 ms sensor-pause gravity re-seeding (prevents wake-up false spikes), configurable sensitivity (default `2.2 g`), debounce peak slop (`120 ms`), double-shake window (`520 ms`), and post-toggle cooldown (`450 ms`).
- **Auto-Restart & Battery Exemption**: Includes `BootCompletedReceiver` (optional **Restart After Reboot**) and a direct one-tap **Unrestricted battery** action (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) to prevent OEM sleep managers from killing locked-screen detection.
- **Least-Privilege Permissions**: Does **not** request `CAMERA` or overlay permissions.

## Building an Installable APK

### Option 1: GitHub Actions (no Android Studio needed)
Push this repository to GitHub and open **Actions → Build Android APK → Run workflow**. Download the `shake-flash-debug-apk` artifact (`app-debug.apk`) and install it on your Android phone.

### Option 2: Android Studio
1. Open the `ShakeFlash` folder in Android Studio (Meerkat / Narwhal or newer) with JDK 17.
2. Wait for Gradle 8.11.1 to sync (Android Studio downloads Gradle automatically from `gradle/wrapper/gradle-wrapper.properties`).
3. Ensure Android SDK Platform 36 is installed (`Settings > Languages & Frameworks > Android SDK`).
4. **Debug APK**: `Build > Build Bundle(s) / APK(s) > Build APK(s)` (or `gradle assembleDebug` if Gradle 8.11.1 is installed on your PATH).
   - Output: `app/build/outputs/apk/debug/app-debug.apk`
5. **Signed Release APK**: `Build > Generate Signed App Bundle / APK > APK`, or create a local `keystore.properties` file at the project root:
   ```properties
   storeFile=release-keystore.jks
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=shakeflash
   keyPassword=YOUR_KEY_PASSWORD
   ```
   Then run `gradle assembleRelease`.
   - Output: `app/build/outputs/apk/release/app-release.apk`
6. **Unit Tests**: Run `gradle testDebugUnitTest` to verify `ShakeDetectorTest`.

> Note: On Samsung, Xiaomi, OnePlus, or Realme phones, grant **Unrestricted battery** inside the app and allow background activity / Autostart in device settings if the phone kills background services after extended sleep.
