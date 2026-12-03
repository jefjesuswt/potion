package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.PopupProperties
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.delay

/** Una sugerencia del autocompletado: lo que se inserta tras el carácter que la abrió, y cómo se ve. */
data class Suggestion(val insert: String, val label: String, val detail: String = "", val icon: ImageVector? = null)

/**
 * Lo que abre sugerencias al escribirlo: `@` (archivos, en cualquier sitio tras un espacio) o `/` (comandos,
 * solo al principio del mensaje). [search] recibe lo escrito tras el carácter.
 */
class SuggestionTrigger(val char: Char, val atStart: Boolean = false, val search: suspend (String) -> List<Suggestion>)

/** Un disparador abierto justo antes del cursor: cuál, qué se busca y dónde empieza (el carácter). */
data class OpenToken(val trigger: SuggestionTrigger, val query: String, val start: Int)

fun openToken(value: TextFieldValue, triggers: List<SuggestionTrigger>): OpenToken? {
    if (!value.selection.collapsed) return null
    val before = value.text.substring(0, value.selection.start)
    return triggers.firstNotNullOfOrNull { t ->
        val c = t.char // "@" y "/" no necesitan escape en una regex
        val re = if (t.atStart) Regex("""^\s*$c(\S*)$""") else Regex("""(?:^|\s)$c([^\s$c]*)$""")
        re.find(before)?.let { m -> OpenToken(t, m.groupValues[1], m.groups[1]!!.range.first - 1) }
    }
}

/** Cambia lo escrito tras el disparador por la sugerencia. Una carpeta ("src/") deja la búsqueda abierta para seguir bajando. */
fun applySuggestion(value: TextFieldValue, token: OpenToken, insert: String): TextFieldValue {
    val end = value.selection.start
    val piece = token.trigger.char + insert + if (insert.endsWith("/")) "" else " "
    return TextFieldValue(value.text.substring(0, token.start) + piece + value.text.substring(end), TextRange(token.start + piece.length))
}

/**
 * [PromptField] con autocompletado: al escribir un disparador ([triggers]) sale una lista flotante sobre la
 * caja, sin quitarle el foco. ↑/↓ mueven, Intro o Tab eligen, Esc cierra. Sin lista abierta, Intro es [onEnter].
 */
@Composable
fun SuggestingPromptField(
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    triggers: List<SuggestionTrigger>,
    placeholder: String,
    onEnter: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tag: String = "composer",
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    maxHeight: Dp = 240.dp,
    /** Ver [PromptField]: la Intro del teclado en pantalla envía. */
    sendOnImeEnter: Boolean = false,
    actions: @Composable ColumnScope.() -> Unit,
) {
    val token = openToken(value, triggers)
    var items by remember { mutableStateOf(emptyList<Suggestion>()) }
    var highlighted by remember { mutableIntStateOf(0) }
    LaunchedEffect(token?.trigger, token?.query) {
        items = emptyList()
        highlighted = 0
        if (token == null) return@LaunchedEffect
        delay(120) // no preguntar al hub por cada tecla
        items = runCatching { token.trigger.search(token.query) }.getOrDefault(emptyList())
    }
    val open = token != null && items.isNotEmpty()
    fun pick(s: Suggestion) {
        onValueChange(applySuggestion(value, token!!, s.insert))
        items = emptyList()
    }
    var width by remember { mutableStateOf(0.dp) }
    val density = LocalDensity.current
    Box(modifier.fillMaxWidth().onSizeChanged { width = with(density) { it.width.toDp() } }) {
        DropdownMenu(
            expanded = open, onDismissRequest = { items = emptyList() },
            properties = PopupProperties(focusable = false), modifier = Modifier.width(width).heightIn(max = 360.dp).testTag("suggestions"),
            containerColor = Potion.colors.surface2, shape = PotionShapes.md,
        ) { items.forEachIndexed { i, s -> SuggestionRow(s, i == highlighted) { pick(s) } } }
        PromptField(
            value, onValueChange, placeholder, onEnter = { if (open) pick(items[highlighted]) else onEnter() },
            enabled = enabled, tag = tag, textStyle = textStyle, maxHeight = maxHeight, sendOnImeEnter = sendOnImeEnter,
            onKey = { key ->
                when {
                    !open -> false
                    key == Key.DirectionDown -> { highlighted = (highlighted + 1) % items.size; true }
                    key == Key.DirectionUp -> { highlighted = (highlighted - 1 + items.size) % items.size; true }
                    key == Key.Tab -> { pick(items[highlighted]); true }
                    key == Key.Escape -> { items = emptyList(); true }
                    else -> false
                }
            },
            actions = actions,
        )
    }
}

@Composable
private fun SuggestionRow(s: Suggestion, highlighted: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 6.dp).clip(PotionShapes.sm).background(if (highlighted) c.surface else c.surface2)
            .clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        s.icon?.let { Icon(it, null, Modifier.size(16.dp), tint = c.muted) }
        Text(s.label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 1)
        Text(s.detail, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private val IMAGE_EXT = setOf("png", "jpg", "jpeg", "gif", "webp")

fun isImagePath(path: String): Boolean = path.substringAfterLast('.').lowercase() in IMAGE_EXT

/** Un archivo o carpeta del proyecto (rutas del hub, carpetas con "/" al final) como sugerencia de `@`. */
fun fileSuggestion(path: String): Suggestion {
    val folder = path.endsWith("/")
    val trimmed = path.trimEnd('/')
    val icon = when {
        folder -> PotionIcons.Folder
        isImagePath(path) -> PotionIcons.Image
        else -> PotionIcons.File
    }
    return Suggestion(path, trimmed.substringAfterLast('/') + if (folder) "/" else "", trimmed.substringBeforeLast('/', ""), icon)
}
