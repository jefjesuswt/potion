package dev.potion.ui.mascot

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.LongState
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.animation.core.withInfiniteAnimationFrameMillis

/**
 * The mascot's own clock: milliseconds since its first frame, ticking every frame. Read it only in the draw
 * phase so each tick redraws the canvas without recomposing. Before the first frame it reads 0, so the very
 * first draw already matches the first animated frame. `withInfiniteAnimationFrameMillis` lets UI tests pause
 * the loop (InfiniteAnimationPolicy); with a plain frame loop a test never becomes idle.
 */
@Composable
internal fun rememberMascotTime(): LongState {
    val ms = remember { mutableLongStateOf(0L) }
    LaunchedEffect(ms) {
        val start = withInfiniteAnimationFrameMillis { it }
        while (true) withInfiniteAnimationFrameMillis { ms.longValue = it - start }
    }
    return ms
}
