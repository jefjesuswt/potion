package dev.potion.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sin

// Micro-animaciones reutilizables del kit (docs/features/pipeline.md, docs/decisions/0043).

/** Punto con un arco girando alrededor (1 vuelta/s): trabajo en curso. */
@Composable
fun MiniSpinner(
    color: Color,
    modifier: Modifier = Modifier,
    size: Dp = 14.dp,
    dotSize: Dp = 6.dp,
    strokeWidth: Dp = 1.6.dp,
) {
    val angle by rememberInfiniteTransition().animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(1000, easing = LinearEasing), RepeatMode.Restart),
    )
    Canvas(modifier.size(size)) {
        val stroke = strokeWidth.toPx()
        val inset = stroke / 2f
        val arcSize = Size(this.size.width - stroke, this.size.height - stroke)
        drawArc(
            color = color.copy(alpha = 0.2f),
            startAngle = 0f,
            sweepAngle = 360f,
            useCenter = false,
            topLeft = Offset(inset, inset),
            size = arcSize,
            style = Stroke(stroke),
        )
        drawArc(
            color = color,
            startAngle = angle - 90f,
            sweepAngle = 110f,
            useCenter = false,
            topLeft = Offset(inset, inset),
            size = arcSize,
            style = Stroke(stroke, cap = StrokeCap.Round),
        )
        drawCircle(color = color, radius = dotSize.toPx() / 2f)
    }
}

/** Tres puntitos que laten en secuencia (1,5 s): espera a otro. */
@Composable
fun WaitingDots(
    color: Color,
    modifier: Modifier = Modifier,
    dotSize: Dp = 2.5.dp,
    spacing: Dp = 2.dp,
) {
    val phase by rememberInfiniteTransition().animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1500, easing = LinearEasing), RepeatMode.Restart),
    )
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(spacing)) {
        repeat(3) { i ->
            val wave = sin(((phase - i / 3f + 1f) % 1f) * 2.0 * PI).toFloat()
            val alpha = 0.25f + 0.75f * ((wave + 1f) / 2f)
            Canvas(Modifier.size(dotSize)) { drawCircle(color.copy(alpha = alpha)) }
        }
    }
}

/** Punto con un anillo cuya opacidad pulsa despacio (1,6 s): listo para empezar. */
@Composable
fun PulseRing(
    color: Color,
    modifier: Modifier = Modifier,
    size: Dp = 14.dp,
    dotSize: Dp = 7.dp,
    strokeWidth: Dp = 1.5.dp,
) {
    val ringAlpha by rememberInfiniteTransition().animateFloat(
        initialValue = 0.15f,
        targetValue = 0.75f,
        animationSpec = infiniteRepeatable(tween(800, easing = FastOutSlowInEasing), RepeatMode.Reverse),
    )
    Canvas(modifier.size(size)) {
        val stroke = strokeWidth.toPx()
        drawCircle(
            color = color.copy(alpha = ringAlpha),
            radius = (this.size.minDimension - stroke) / 2f,
            style = Stroke(stroke),
        )
        drawCircle(color = color, radius = dotSize.toPx() / 2f)
    }
}

/** Pop breve de una sola vez (escala 1 → 1,25 → 1 en 300 ms) al activarse [active]. */
@Composable
fun PopEffect(active: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val scale = remember { Animatable(1f) }
    LaunchedEffect(active) {
        if (!active) {
            scale.snapTo(1f)
            return@LaunchedEffect
        }
        scale.snapTo(1f)
        scale.animateTo(1.25f, tween(150, easing = FastOutSlowInEasing))
        scale.animateTo(1f, tween(150, easing = FastOutSlowInEasing))
    }
    Box(modifier.graphicsLayer { scaleX = scale.value; scaleY = scale.value }) { content() }
}

/** Sacudida corta de una sola vez (3 oscilaciones en 400 ms) al activarse [active]. */
@Composable
fun ShakeEffect(active: Boolean, modifier: Modifier = Modifier, amplitude: Dp = 3.dp, content: @Composable () -> Unit) {
    val progress = remember { Animatable(0f) }
    val ampPx = with(LocalDensity.current) { amplitude.toPx() }
    LaunchedEffect(active) {
        if (!active) {
            progress.snapTo(0f)
            return@LaunchedEffect
        }
        progress.snapTo(0f)
        progress.animateTo(1f, tween(400, easing = LinearEasing))
    }
    val dx = if (active) (sin(progress.value * 3.0 * 2.0 * PI) * (1.0 - progress.value) * ampPx).toFloat() else 0f
    Box(modifier.graphicsLayer { translationX = dx }) { content() }
}

/**
 * Contorno de aviso (1,5 dp) con un brillo que respira despacio (ciclo de 2 s, sin saltos).
 * Con [glow] = false (modo lúdico apagado), deja solo el contorno.
 */
fun Modifier.breathingBorder(
    active: Boolean,
    color: Color,
    cornerRadius: Dp = 20.dp,
    width: Dp = 1.5.dp,
    glow: Boolean = true,
): Modifier = composed {
    if (!active) return@composed this
    val pulse = if (glow) {
        rememberInfiniteTransition().animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(1000, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        ).value
    } else 0f
    drawWithContent {
        val radiusPx = cornerRadius.toPx()
        if (glow) {
            val outerAlpha = 0.08f + 0.16f * pulse
            val innerAlpha = 0.14f + 0.24f * pulse
            val spreadOuter = 5.dp.toPx()
            val spreadInner = 2.5.dp.toPx()
            drawRoundRect(
                color = color.copy(alpha = outerAlpha),
                topLeft = Offset(-spreadOuter / 2f, -spreadOuter / 2f),
                size = Size(size.width + spreadOuter, size.height + spreadOuter),
                cornerRadius = CornerRadius(radiusPx + spreadOuter / 2f),
                style = Stroke(spreadOuter),
            )
            drawRoundRect(
                color = color.copy(alpha = innerAlpha),
                topLeft = Offset(-spreadInner / 2f, -spreadInner / 2f),
                size = Size(size.width + spreadInner, size.height + spreadInner),
                cornerRadius = CornerRadius(radiusPx + spreadInner / 2f),
                style = Stroke(spreadInner),
            )
        }
        drawContent()
        val strokePx = width.toPx()
        drawRoundRect(
            color = color,
            topLeft = Offset(strokePx / 2f, strokePx / 2f),
            size = Size(size.width - strokePx, size.height - strokePx),
            cornerRadius = CornerRadius((radiusPx - strokePx / 2f).coerceAtLeast(0f)),
            style = Stroke(strokePx),
        )
    }
}
