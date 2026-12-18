package com.shakeflash.app.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.FlashlightOff
import androidx.compose.material.icons.rounded.FlashlightOn
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.shakeflash.app.ui.theme.FaultRed
import com.shakeflash.app.ui.theme.Hairline
import com.shakeflash.app.ui.theme.InkMuted
import com.shakeflash.app.ui.theme.InkPrimary
import com.shakeflash.app.ui.theme.NominalGreen
import com.shakeflash.app.ui.theme.Obsidian
import com.shakeflash.app.ui.theme.SurfaceDark
import com.shakeflash.app.ui.theme.SurfaceRaised
import com.shakeflash.app.ui.theme.TorchAmber

@Composable
fun FlashlightToggleButton(
    isOn: Boolean,
    isAvailable: Boolean,
    statusLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val scale by animateFloatAsState(
        targetValue = if (isOn) 1.04f else 1f,
        animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
        label = "torchScale"
    )
    val ringColor by animateColorAsState(
        targetValue = when {
            !isAvailable -> Hairline
            isOn -> TorchAmber
            else -> Hairline
        },
        animationSpec = tween(durationMillis = 100),
        label = "torchRing"
    )
    val fillColor by animateColorAsState(
        targetValue = if (isOn && isAvailable) TorchAmber else SurfaceRaised,
        animationSpec = tween(durationMillis = 100),
        label = "torchFill"
    )
    val iconTint by animateColorAsState(
        targetValue = when {
            !isAvailable -> InkMuted
            isOn -> Obsidian
            else -> InkPrimary
        },
        animationSpec = tween(durationMillis = 100),
        label = "torchIconTint"
    )

    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(196.dp)
                .background(
                    brush = Brush.radialGradient(
                        colors = if (isOn && isAvailable) {
                            listOf(TorchAmber.copy(alpha = 0.24f), Color.Transparent)
                        } else {
                            listOf(Color.Transparent, Color.Transparent)
                        }
                    ),
                    shape = CircleShape
                )
        ) {
            Surface(
                modifier = Modifier
                    .size(144.dp)
                    .scale(scale),
                shape = CircleShape,
                color = fillColor,
                border = BorderStroke(1.5.dp, ringColor),
                onClick = onClick,
                enabled = isAvailable
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = if (isOn) Icons.Rounded.FlashlightOn else Icons.Rounded.FlashlightOff,
                        contentDescription = statusLabel,
                        tint = iconTint,
                        modifier = Modifier.size(48.dp)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))
        Text(
            text = statusLabel,
            style = MaterialTheme.typography.titleLarge,
            color = if (isOn && isAvailable) TorchAmber else InkPrimary
        )
    }
}

@Composable
fun SectionSurface(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = SurfaceDark,
        border = BorderStroke(1.dp, Hairline),
        content = content
    )
}

@Composable
fun SettingToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    enabled: Boolean = true,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clickable(enabled = enabled, role = Role.Switch) { onCheckedChange(!checked) }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = if (enabled) InkPrimary else InkMuted
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = InkMuted
            )
        }
        Spacer(modifier = Modifier.width(12.dp))
        Switch(
            checked = checked,
            enabled = enabled,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Obsidian,
                checkedTrackColor = TorchAmber,
                uncheckedThumbColor = InkPrimary,
                uncheckedTrackColor = SurfaceRaised,
                uncheckedBorderColor = Hairline
            )
        )
    }
}

@Composable
fun SettingSliderRow(
    title: String,
    valueLabel: String,
    subtitle: String,
    value: Float,
    valueRange: ClosedFloatingPointRange<Float>,
    steps: Int = 0,
    onValueChange: (Float) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(text = title, style = MaterialTheme.typography.titleMedium)
            Text(
                text = valueLabel,
                style = MaterialTheme.typography.labelMedium,
                color = TorchAmber
            )
        }
        Spacer(modifier = Modifier.height(2.dp))
        Text(text = subtitle, style = MaterialTheme.typography.bodySmall, color = InkMuted)
        Spacer(modifier = Modifier.height(6.dp))
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = valueRange,
            steps = steps,
            colors = SliderDefaults.colors(
                thumbColor = TorchAmber,
                activeTrackColor = TorchAmber,
                inactiveTrackColor = Hairline
            )
        )
    }
}

@Composable
fun PermissionStatusRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    statusText: String,
    isGranted: Boolean,
    isCritical: Boolean = false,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    val statusColor = when {
        isGranted -> NominalGreen
        isCritical -> FaultRed
        else -> TorchAmber
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (onClick != null) {
                    Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .clickable(onClick = onClick)
                } else {
                    Modifier
                }
            )
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = InkMuted,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.bodyMedium, color = InkPrimary)
            Text(text = subtitle, style = MaterialTheme.typography.bodySmall, color = InkMuted)
        }
        Spacer(modifier = Modifier.width(8.dp))
        Icon(
            imageVector = if (isGranted) Icons.Rounded.CheckCircle else Icons.Rounded.WarningAmber,
            contentDescription = null,
            tint = statusColor,
            modifier = Modifier.size(16.dp)
        )
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = statusText,
            style = MaterialTheme.typography.labelMedium,
            color = statusColor
        )
        if (onClick != null) {
            Spacer(modifier = Modifier.width(2.dp))
            Icon(
                imageVector = Icons.Rounded.ChevronRight,
                contentDescription = "Configure",
                tint = InkMuted,
                modifier = Modifier.size(18.dp)
            )
        }
    }
}
