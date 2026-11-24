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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Si el chat sigue lo nuevo ([following]) y cómo volver al fondo. */
class StickToBottom internal constructor(private val list: LazyListState) {
    var following by mutableStateOf(true)
        internal set

    internal suspend fun toEnd(animate: Boolean) {
        // Antes del primer layout la lista aún no sabe cuántos items tiene: se espera a que lo sepa.
        val last = snapshotFlow { list.layoutInfo.totalItemsCount }.first { it > 0 } - 1
        // Offset enorme: el último mensaje crece mientras se escribe y hay que ver su final, no su principio.
        if (animate) list.animateScrollToItem(last, Int.MAX_VALUE) else list.scrollToItem(last, Int.MAX_VALUE)
    }
}

/**
 * Comportamiento de chat: al fondo, lo nuevo empuja lo viejo hacia arriba; si el usuario sube, se queda donde
 * está. Solo cuenta el scroll del usuario: el nuestro es instantáneo y no marca `isScrollInProgress`.
 * [content] cambia con cada mensaje o trozo de texto nuevo.
 */
@Composable
fun rememberStickToBottom(list: LazyListState, sessionId: String, content: Any?): StickToBottom {
    val stick = remember(list, sessionId) { StickToBottom(list) }
    LaunchedEffect(stick) {
        snapshotFlow { list.isScrollInProgress to list.canScrollForward }.collect { (scrolling, more) ->
            if (scrolling) stick.following = !more
        }
    }
    LaunchedEffect(stick, content) { if (stick.following) stick.toEnd(animate = false) }
    return stick
}

/** Botón redondo ↓ abajo a la derecha, sobre el input. Con spinner mientras el agente sigue escribiendo. */
@Composable
fun JumpToLatest(stick: StickToBottom, writing: Boolean, modifier: Modifier = Modifier) {
    if (stick.following) return
    val c = Potion.colors
    val scope = rememberCoroutineScope()
    Box(
        modifier.size(40.dp).clip(CircleShape).background(c.surface).border(1.dp, c.border, CircleShape)
            .clickable(role = Role.Button, onClickLabel = "Jump to latest") {
                stick.following = true
                scope.launch { stick.toEnd(animate = true) }
            }
            .testTag("jump_to_latest"),
        contentAlignment = Alignment.Center,
    ) {
        if (writing) CircularProgressIndicator(Modifier.size(36.dp), color = c.muted, strokeWidth = 2.dp)
        Icon(PotionIcons.ChevronDown, "Jump to latest", Modifier.size(18.dp), tint = c.fg)
    }
}
