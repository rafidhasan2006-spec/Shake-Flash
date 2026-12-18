package com.shakeflash.app.sensor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Deterministic JVM unit tests verifying zero-delay double-shake detection,
 * debounce slop, cooldown suppression, sensitivity thresholds, and gravity
 * re-seeding after sensor pauses.
 */
class ShakeDetectorTest {

    private class FakeScheduler : GestureScheduler {
        private data class ScheduledTask(
            val runAtMs: Long,
            val action: () -> Unit,
            var cancelled: Boolean = false
        )

        var nowMs: Long = 0L
            private set

        private val tasks = mutableListOf<ScheduledTask>()

        override fun schedule(delayMs: Long, action: () -> Unit): Cancellable {
            val task = ScheduledTask(runAtMs = nowMs + delayMs, action = action)
            tasks.add(task)
            return Cancellable { task.cancelled = true }
        }

        fun advanceTo(targetMs: Long) {
            require(targetMs >= nowMs) { "Clock cannot move backward." }
            while (true) {
                val next = tasks
                    .filter { !it.cancelled && it.runAtMs <= targetMs }
                    .minByOrNull { it.runAtMs } ?: break
                tasks.remove(next)
                nowMs = next.runAtMs
                next.action()
            }
            nowMs = targetMs
        }

        fun advanceBy(deltaMs: Long) = advanceTo(nowMs + deltaMs)
    }

    private fun createEngine(
        config: ShakeConfig = ShakeConfig(
            thresholdG = 2.2f,
            shakeSlopMs = 120L,
            gestureWindowMs = 520L,
            cooldownMs = 450L
        )
    ): Triple<ShakeEngine, FakeScheduler, MutableList<ShakeGesture>> {
        val scheduler = FakeScheduler()
        val detected = mutableListOf<ShakeGesture>()
        val engine = ShakeEngine(config, scheduler) { detected.add(it) }
        return Triple(engine, scheduler, detected)
    }

    @Test
    fun doubleShake_triggersImmediatelyWithZeroDelay() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(2.8f, clock.nowMs)
        assertTrue(detected.isEmpty())

        clock.advanceTo(280)
        engine.evaluateLinearGForce(2.9f, clock.nowMs)

        // Fires synchronously on shake #2 without waiting for any extra timer.
        assertEquals(listOf(ShakeGesture.DOUBLE_SHAKE), detected)
    }

    @Test
    fun twoDoubleShakes_separatedByCooldown_toggleTwice() {
        val (engine, clock, detected) = createEngine()

        // First double shake -> ON (cooldown ends at 280 + 450 = 730)
        clock.advanceTo(100)
        engine.evaluateLinearGForce(2.7f, clock.nowMs)
        clock.advanceTo(280)
        engine.evaluateLinearGForce(2.7f, clock.nowMs)

        // Second double shake after cooldown -> OFF
        clock.advanceTo(800)
        engine.evaluateLinearGForce(2.7f, clock.nowMs)
        clock.advanceTo(980)
        engine.evaluateLinearGForce(2.7f, clock.nowMs)

        assertEquals(
            listOf(ShakeGesture.DOUBLE_SHAKE, ShakeGesture.DOUBLE_SHAKE),
            detected
        )
    }

    @Test
    fun extraShakesDuringCooldown_fireOnlyOnce() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceTo(260)
        engine.evaluateLinearGForce(3.0f, clock.nowMs) // fires; cooldown until 710
        clock.advanceTo(420)
        engine.evaluateLinearGForce(3.1f, clock.nowMs) // ignored
        clock.advanceTo(580)
        engine.evaluateLinearGForce(3.1f, clock.nowMs) // ignored
        clock.advanceBy(1500)

        assertEquals(listOf(ShakeGesture.DOUBLE_SHAKE), detected)
    }

    @Test
    fun singleShake_isIgnored() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(3.2f, clock.nowMs)
        clock.advanceBy(2000)

        assertTrue(detected.isEmpty())
    }

    @Test
    fun rapidReboundWithinSlop_countsAsSingleShake() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceTo(170) // 70 ms < 120 ms slop
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceBy(2000)

        assertTrue(detected.isEmpty())
    }

    @Test
    fun sensitivityThreshold_filtersWeakerMotion() {
        val (engine, clock, detected) = createEngine()

        // Default threshold 2.2g rejects 1.9g shakes.
        clock.advanceTo(100)
        engine.evaluateLinearGForce(1.9f, clock.nowMs)
        clock.advanceTo(280)
        engine.evaluateLinearGForce(1.9f, clock.nowMs)
        assertTrue(detected.isEmpty())

        // Raising sensitivity (lowering threshold to 1.6g) accepts 1.9g shakes.
        engine.updateConfig(ShakeConfig(thresholdG = 1.6f))
        clock.advanceTo(1200)
        engine.evaluateLinearGForce(1.9f, clock.nowMs)
        clock.advanceTo(1380)
        engine.evaluateLinearGForce(1.9f, clock.nowMs)
        assertEquals(listOf(ShakeGesture.DOUBLE_SHAKE), detected)
    }

    @Test
    fun slowShakesOutsideGestureWindow_doNotTrigger() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceTo(800) // 700 ms > 520 ms gestureWindowMs
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceBy(1000)

        assertTrue(detected.isEmpty())
    }

    @Test
    fun firstRawSample_andLongSensorPause_reseedGravityWithoutFalseSpike() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(10)
        val first = engine.onAccelerometerSample(0f, 0f, 9.81f, clock.nowMs)
        assertEquals(0f, first, 0.001f)

        // Simulate a 3-second sensor pause while the phone rotated completely in a pocket.
        clock.advanceTo(3010)
        val afterPause = engine.onAccelerometerSample(0f, 9.81f, 0f, clock.nowMs)
        assertEquals(0f, afterPause, 0.001f)
        assertTrue(detected.isEmpty())
    }

    @Test
    fun rawAccelerometerDoubleShake_firesCallback() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(10)
        engine.onAccelerometerSample(0f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)

        clock.advanceTo(100)
        engine.onAccelerometerSample(35f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)

        clock.advanceTo(260)
        engine.onAccelerometerSample(-35f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)

        assertEquals(listOf(ShakeGesture.DOUBLE_SHAKE), detected)
    }

    @Test
    fun wakeMidShake_capturesFirstShakeWithoutPoisoningGravity() {
        val (engine, clock, detected) = createEngine()

        // Phone resting flat before a 4-second sensor pause.
        clock.advanceTo(10)
        engine.onAccelerometerSample(0f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)

        // Sensor wakes directly on shake #1 (far from 1 g).
        clock.advanceTo(4010)
        val firstWakeG = engine.onAccelerometerSample(35f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)
        assertTrue(firstWakeG >= 2.2f)

        // Shake #2 completes the double shake immediately.
        clock.advanceTo(4170)
        engine.onAccelerometerSample(-35f, 0f, GRAVITY_EARTH_MPS2, clock.nowMs)
        assertEquals(listOf(ShakeGesture.DOUBLE_SHAKE), detected)
    }

    @Test
    fun reset_clearsPendingFirstShake() {
        val (engine, clock, detected) = createEngine()

        clock.advanceTo(100)
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        engine.reset()
        clock.advanceTo(260)
        engine.evaluateLinearGForce(3.0f, clock.nowMs)
        clock.advanceBy(1000)

        assertTrue(detected.isEmpty())
    }
}
