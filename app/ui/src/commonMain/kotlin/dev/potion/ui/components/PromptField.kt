package dev.potion.ui.components

import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Caja de escritura de Potion (chat y comentarios): texto que crece hasta [maxHeight] y, debajo, la fila
 * de acciones ([actions]). Intro envía ([onEnter]); Mayús+Intro, salto de línea. [onKey] ve antes cada
 * tecla (p. ej. para navegar sugerencias) y puede quedársela devolviendo true.
 */
@Composable
fun PromptField(
    value: TextFieldValue,
    onValueChange: (TextFieldValue) -> Unit,
    placeholder: String,
    onEnter: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tag: String = "composer",
    textStyle: TextStyle = MaterialTheme.typography.bodyLarge,
    maxHeight: Dp = 240.dp,
    onKey: (Key) -> Boolean = { false },
    /** Para darle el foco al abrir (p. ej. la caja de comentario de un plan). */
    focusRequester: FocusRequester? = null,
    /**
     * La Intro del teclado en pantalla envía (cajas de comentario). En Android esa tecla llega por el IME,
     * no como evento de tecla, así que sin esto inserta un salto de línea (#47). El chat lo deja apagado.
     */
    sendOnImeEnter: Boolean = false,
    actions: @Composable ColumnScope.() -> Unit,
) {
    val c = Potion.colors
    Column(modifier.fillMaxWidth().background(c.surface2, PotionShapes.lg).border(1.dp, c.border, PotionShapes.lg).padding(10.dp)) {
        Box(Modifier.fillMaxWidth().heightIn(min = 40.dp, max = maxHeight).padding(6.dp)) {
            if (value.text.isEmpty()) Text(placeholder, style = textStyle, color = c.muted, maxLines = 1)
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                enabled = enabled,
                textStyle = textStyle.copy(color = c.fg),
                cursorBrush = SolidColor(c.fg),
                keyboardOptions = if (sendOnImeEnter) KeyboardOptions(imeAction = ImeAction.Send) else KeyboardOptions.Default,
                keyboardActions = KeyboardActions(onSend = { onEnter() }),
                modifier = Modifier.fillMaxWidth().testTag(tag).then(focusRequester?.let { Modifier.focusRequester(it) } ?: Modifier).onPreviewKeyEvent { e ->
                    when {
                        e.type != KeyEventType.KeyDown -> false
                        onKey(e.key) -> true
                        e.key == Key.Enter && !e.isShiftPressed -> { onEnter(); true }
                        else -> false
                    }
                },
            )
        }
        actions()
    }
}
