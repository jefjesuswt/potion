package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Burbuja de lo que escribes tú (chat, intervención en un debate): oscura, seleccionable, hasta [maxWidth]. */
@Composable
fun UserBubble(
    text: String,
    modifier: Modifier = Modifier,
    markdown: Boolean = false,
    style: TextStyle = MaterialTheme.typography.bodyLarge,
    maxWidth: Dp = 560.dp,
) {
    val c = Potion.colors
    val box = modifier.widthIn(max = maxWidth).background(c.bubbleMe, PotionShapes.lg).padding(horizontal = 14.dp, vertical = 10.dp)
    SelectionContainer {
        if (markdown) MarkdownText(
            text,
            color = c.onBubbleMe,
            inlineCodeColor = c.onBubbleMe,
            inlineCodeBackground = c.onBubbleMe.copy(alpha = 0.18f),
            style = style,
            fillWidth = false,
            modifier = box,
        )
        else Text(text, box, color = c.onBubbleMe, style = style)
    }
}

/** Burbuja de un agente (turno de un debate): surface, a todo lo ancho, con markdown. */
@Composable
fun AgentBubble(
    text: String,
    modifier: Modifier = Modifier,
    streaming: Boolean = false,
    style: TextStyle = MaterialTheme.typography.bodyMedium,
    maxWidth: Dp = Dp.Unspecified,
) {
    Box(modifier.widthIn(max = maxWidth).fillMaxWidth().background(Potion.colors.surface, PotionShapes.lg).padding(horizontal = 14.dp, vertical = 10.dp)) {
        MarkdownText(text, style = style, streaming = streaming)
    }
}
