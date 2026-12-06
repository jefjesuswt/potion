package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Offset finito y mayor que cualquier mensaje: Compose lo acota al final del item sin sumarlo a otras distancias (nada de `Int.MAX_VALUE`). */
private const val END_OFFSET = 1 shl 24

/** Si el chat sigue lo nuevo ([following]) y cómo volver al fondo. */
class StickToBottom internal constructor(private val list: LazyListState, private val scope: CoroutineScope) {
    var following by mutableStateOf(true)
        internal set

    /** Nuestra animación hacia el fondo está en marcha: su `isScrollInProgress` no es del usuario. */
    internal var animating = false
        private set

    /** Vuelve al fondo y sigue lo nuevo. Corre en el scope del chat: el botón desaparece al pulsarlo y no puede cancelarlo. */
    fun jumpToLatest() {
        following = true
        scope.launch { toEnd(animate = true) }
    }

    internal suspend fun toEnd(animate: Boolean) {
        if (animate) {
            animating = true
            try {
                list.animateScrollToItem(lastIndex(), END_OFFSET)
            } finally {
                // `isScrollInProgress` sigue en true un instante tras acabar o cancelarse: no es del usuario.
                withContext(NonCancellable) { snapshotFlow { list.isScrollInProgress }.first { !it } }
                animating = false
            }
        }
        // Offset enorme: el último mensaje crece mientras se escribe y hay que ver su final, no su principio.
        // Tras animar se vuelve a calcular: mientras tanto han podido llegar items y texto.
        list.scrollToItem(lastIndex(), END_OFFSET)
    }

    // Antes del primer layout la lista aún no sabe cuántos items tiene: se espera a que lo sepa.
    private suspend fun lastIndex() = snapshotFlow { list.layoutInfo.totalItemsCount }.first { it > 0 } - 1
}

/**
 * Comportamiento de chat: al fondo, lo nuevo empuja lo viejo hacia arriba; si el usuario sube, se queda donde
 * está. Solo cuenta el scroll del usuario: el instantáneo no marca `isScrollInProgress` y el animado se ignora con `animating`.
 * [content] cambia con cada mensaje o trozo de texto nuevo.
 */
@Composable
fun rememberStickToBottom(list: LazyListState, sessionId: String, content: Any?): StickToBottom {
    val scope = rememberCoroutineScope()
    val stick = remember(list, sessionId) { StickToBottom(list, scope) }
    LaunchedEffect(stick) {
        snapshotFlow { list.isScrollInProgress to list.canScrollForward }.collect { (scrolling, more) ->
            if (scrolling && !stick.animating) stick.following = !more
        }
    }
    LaunchedEffect(stick, content) {
        // Un frame: el item que ha crecido aún no está medido y el scroll se quedaría un delta corto.
        if (stick.following) { withFrameNanos { }; if (stick.following) stick.toEnd(animate = false) }
    }
    return stick
}

/** Botón redondo ↓ abajo a la derecha, sobre el input. Con spinner mientras el agente sigue escribiendo. */
@Composable
fun JumpToLatest(stick: StickToBottom, writing: Boolean, modifier: Modifier = Modifier) {
    if (stick.following) return
    val c = Potion.colors
    Box(
        modifier.size(40.dp).clip(CircleShape).background(c.surface).border(1.dp, c.border, CircleShape)
            .clickable(role = Role.Button, onClickLabel = "Jump to latest") { stick.jumpToLatest() }
            .testTag("jump_to_latest"),
        contentAlignment = Alignment.Center,
    ) {
        if (writing) CircularProgressIndicator(Modifier.size(36.dp), color = c.muted, strokeWidth = 2.dp)
        Icon(PotionIcons.ChevronDown, "Jump to latest", Modifier.size(18.dp), tint = c.fg)
    }
}
