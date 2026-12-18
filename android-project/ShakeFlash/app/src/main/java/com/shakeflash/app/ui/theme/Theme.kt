package com.shakeflash.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val ShakeFlashDarkScheme = darkColorScheme(
    primary = TorchAmber,
    onPrimary = Obsidian,
    primaryContainer = TorchAmberSoft,
    onPrimaryContainer = TorchAmber,
    secondary = SurfaceRaised,
    onSecondary = InkPrimary,
    background = Obsidian,
    onBackground = InkPrimary,
    surface = SurfaceDark,
    onSurface = InkPrimary,
    surfaceVariant = SurfaceRaised,
    onSurfaceVariant = InkMuted,
    outline = Hairline,
    outlineVariant = Hairline,
    error = FaultRed,
    onError = Obsidian
)

@Composable
fun ShakeFlashTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ShakeFlashDarkScheme,
        typography = ShakeFlashTypography,
        content = content
    )
}
