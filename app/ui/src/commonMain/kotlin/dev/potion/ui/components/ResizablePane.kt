package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableFloatState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/** Cursor de redimensionar en horizontal (escritorio); en el móvil no hay paneles laterales. */
expect val ResizeCursor: PointerIcon

/** Por qué lado del panel va el asa: End para el sidebar (a su derecha), Start para los paneles de la derecha. */
enum class HandleSide { Start, End }

/** Ancho en dp de un panel. Créalo fuera del `if` que lo muestra para que no se pierda al cerrarlo y abrirlo. */
@Composable
fun rememberPaneWidth(initial: Dp): MutableFloatState = rememberSaveable { mutableFloatStateOf(initial.value) }

/** Un panel lateral con un asa para cambiar su ancho arrastrando. El asa hace también de separador. */
@Composable
fun ResizablePane(
    width: MutableFloatState,
    handle: HandleSide,
    modifier: Modifier = Modifier,
    min: Dp = 240.dp,
    max: Dp = 640.dp,
    content: @Composable BoxScope.() -> Unit,
) {
    val density = LocalDensity.current.density
    val drag = { dx: Float ->
        val delta = dx / density * if (handle == HandleSide.End) 1 else -1
        width.floatValue = (width.floatValue + delta).coerceIn(min.value, max.value)
    }
    Row(modifier.fillMaxHeight()) {
        if (handle == HandleSide.Start) PaneHandle(drag)
        Box(Modifier.width(width.floatValue.dp).fillMaxHeight(), content = content)
        if (handle == HandleSide.End) PaneHandle(drag)
    }
}

@Composable
private fun PaneHandle(onDrag: (Float) -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    val dragged by interaction.collectIsDraggedAsState()
    val active = hovered || dragged
    Box(
        Modifier.width(7.dp).fillMaxHeight().testTag("pane_handle").semantics { contentDescription = "Resize panel" }
            .pointerHoverIcon(ResizeCursor).hoverable(interaction)
            .draggable(rememberDraggableState(onDrag), Orientation.Horizontal, interactionSource = interaction),
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.width(if (active) 3.dp else 1.dp).fillMaxHeight().background(if (active) Potion.colors.muted else Potion.colors.border))
    }
}
