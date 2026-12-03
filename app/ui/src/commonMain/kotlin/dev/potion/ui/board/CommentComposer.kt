package dev.potion.ui.board

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RoundIconButton
import dev.potion.ui.components.SuggestingPromptField
import dev.potion.ui.components.SuggestionTrigger
import dev.potion.ui.components.fileSuggestion
import dev.potion.ui.components.isImagePath

private val MENTIONS = Regex("""(?:^|\s)@([^\s@]+)""")

/** Imágenes mencionadas en un comentario: se adjuntan a la tarjeta como evidencia. */
fun mentionedImages(text: String): List<String> = MENTIONS.findAll(text).map { it.groupValues[1] }.filter(::isImagePath).distinct().toList()

/**
 * Escribir un comentario en una tarjeta: markdown, y `@` para mencionar un archivo o carpeta del proyecto de
 * la tarjeta. Las imágenes mencionadas van también a la evidencia.
 */
@Composable
internal fun CommentComposer(
    searchFiles: suspend (String) -> List<String>,
    onSend: (text: String, images: List<String>) -> Unit,
    modifier: Modifier = Modifier,
) {
    var value by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val triggers = remember(searchFiles) { listOf(SuggestionTrigger('@') { q -> searchFiles(q).map(::fileSuggestion) }) }
    fun send() {
        val text = value.text.trim()
        if (text.isEmpty()) return
        onSend(text, mentionedImages(text))
        value = TextFieldValue("")
    }
    SuggestingPromptField(
        value, { value = it }, triggers, "Add a comment", onEnter = ::send, modifier,
        tag = "comment_field", textStyle = MaterialTheme.typography.bodyMedium, maxHeight = 200.dp, sendOnImeEnter = true,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f))
            RoundIconButton(PotionIcons.Send, "Send comment", ::send, Modifier.size(32.dp), enabled = value.text.isNotBlank())
        }
    }
}
