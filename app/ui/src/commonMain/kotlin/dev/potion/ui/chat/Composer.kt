package dev.potion.ui.chat

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.input.TextFieldValue
import dev.potion.ui.components.SuggestingPromptField
import dev.potion.ui.components.SuggestionTrigger
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.SendMode
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RoundIconButton
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Compositor, con el aspecto del de Claude Code: una caja redondeada con el texto arriba y, debajo,
 * "+" a la izquierda y enviar a la derecha.
 * - Sesión libre: enviar abre un turno.
 * - Agente trabajando: enviar hace steer (lo explica la pista), "Queue" espera al final del turno,
 *   y sin texto el botón pasa a detener (interrupt).
 * - Adjuntos (docs/decisions/0051 §4): el "+" sube archivos al hub y el envío lleva sus ids. Sin texto
 *   pero con adjuntos, el envío está activo (estado 27). `attachments` null = hub viejo sin `capabilities`:
 *   no se pinta el "+" (estado 25). El botón del micrófono compartirá esta fila y estas reglas (otra tarjeta).
 * El pie con el modelo, el modo y el uso va fuera, en [ComposerFooter].
 */
@Composable
fun Composer(
    agentName: String,
    busy: Boolean,
    enabled: Boolean,
    placeholder: String,
    onSend: (String, SendMode) -> Unit,
    onInterrupt: () -> Unit,
    modifier: Modifier = Modifier,
    /** `@` archivos y `/` comandos (ver [chatTriggers]). */
    triggers: List<SuggestionTrigger> = emptyList(),
    /** Adjuntos; null si el hub no anuncia `attachments` en `welcome.capabilities`. */
    attachments: ComposerAttachments? = null,
) {
    val c = Potion.colors
    var value by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val text = value.text
    val draft = attachments?.state
    val canSend = enabled && (draft?.canSend ?: true) && (text.isNotBlank() || (draft?.uploadedIds?.isNotEmpty() == true))
    fun send(mode: SendMode) {
        if (!canSend) return
        onSend(text.trim(), mode)
        value = TextFieldValue("")
    }

    SuggestingPromptField(value, { value = it }, triggers, placeholder, onEnter = { send(SendMode.Steer) }, modifier, enabled) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            draft?.let { AttachmentBand(it, nodeUnsupported = attachments?.nodeSession == true, modifier = Modifier.fillMaxWidth()) }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // El "+" y el micrófono comparten fila, tamaño y reglas (feature map, "Compositor compartido").
            if (attachments != null) {
                IconAction(
                    PotionIcons.Plus, "Attach", attachments.onPick, size = 32.dp,
                    enabled = enabled && attachments.state.canSend && !attachments.nodeSession,
                    modifier = Modifier.testTag("composer_attach"),
                )
            }
            Box(Modifier.weight(1f)) {
                if (busy && enabled) {
                    Text(
                        buildAnnotatedString {
                            append("$agentName is working · your message ")
                            withStyle(SpanStyle(color = c.fg, fontWeight = FontWeight.Medium)) { append("joins the current turn") }
                        },
                        style = MaterialTheme.typography.labelSmall, color = c.muted, maxLines = 1,
                    )
                }
            }
            if (busy && canSend) {
                Text(
                    "Queue",
                    style = MaterialTheme.typography.labelLarge, color = c.fg,
                    modifier = Modifier.clip(PotionShapes.xs)
                        .clickable(role = Role.Button, onClickLabel = "Send when the turn ends") { send(SendMode.Queue) }
                        .padding(horizontal = 8.dp, vertical = 6.dp),
                )
            }
            if (busy && !canSend) {
                RoundIconButton(PotionIcons.Stop, "Stop", onInterrupt, Modifier.size(32.dp), enabled = enabled)
            } else {
                RoundIconButton(PotionIcons.Send, if (busy) "Send now (steer)" else "Send", { send(SendMode.Steer) }, Modifier.size(32.dp), enabled = canSend)
            }
            }
        }
    }
}

/**
 * Lo que el compositor necesita para los adjuntos: el borrador, si la sesión corre en un nodo
 * (el "+" se desactiva: los adjuntos no cruzan al nodo) y cómo abrir el selector.
 */
class ComposerAttachments(val state: AttachmentsState, val nodeSession: Boolean, val onPick: () -> Unit)
