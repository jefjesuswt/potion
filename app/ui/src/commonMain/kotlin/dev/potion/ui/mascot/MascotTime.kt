package dev.potion.ui.mascot

import androidx.compose.animation.core.withInfiniteAnimationFrameMillis
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.LongState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

/**
 * Reloj compartido por pantalla/ventana para todas las mascotas (`docs/features/mascotas-animadas.md`,
 * estado 8). Mantiene un único bucle `withInfiniteAnimationFrameMillis` mientras haya al menos una
 * mascota visible y animada (`activeCount > 0`), y cero frames cuando todas están detenidas o fuera
 * de pantalla. Leer [timeMs] solo en la fase de dibujo redibuja el Canvas sin recomponer.
 */
class MascotClock {
    private val _timeMs = mutableLongStateOf(0L)
    val timeMs: LongState get() = _timeMs

    private var _activeCount by mutableIntStateOf(0)
    val activeCount: Int get() = _activeCount
    internal val hasActive: Boolean get() = _activeCount > 0

    private var pausedAtMs = 0L

    internal fun acquire() {
        _activeCount++
    }

    internal fun release() {
        _activeCount = (_activeCount - 1).coerceAtLeast(0)
    }

    internal suspend fun runWhileActive() {
        val resumeOffset = pausedAtMs
        val start = withInfiniteAnimationFrameMillis { it }
        val base = start - resumeOffset
        try {
            while (true) {
                withInfiniteAnimationFrameMillis { frameMs ->
                    _timeMs.longValue = (frameMs - base).coerceAtLeast(pausedAtMs)
                }
            }
        } finally {
            pausedAtMs = _timeMs.longValue
        }
    }
}

/** Reloj compartido provisto por la raíz de la pantalla/app; si es null, cada mascota crea uno propio. */
val LocalMascotClock = compositionLocalOf<MascotClock?> { null }

/** Crea y dirige un único [MascotClock] para el subárbol actual. */
@Composable
fun rememberMascotClock(): MascotClock {
    val clock = remember { MascotClock() }
    LaunchedEffect(clock, clock.hasActive) {
        if (clock.hasActive) clock.runWhileActive()
    }
    return clock
}
