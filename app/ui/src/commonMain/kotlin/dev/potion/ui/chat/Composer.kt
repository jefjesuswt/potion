package dev.potion.ui.chat

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.SendMode
import dev.potion.ui.components.LocalActions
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
) {
    val c = Potion.colors
    val actions = LocalActions.current
    var value by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val text = value.text
    val canSend = enabled && text.isNotBlank()
    fun send(mode: SendMode) {
        if (!canSend) return
        onSend(text.trim(), mode)
        value = TextFieldValue("")
    }

    SuggestingPromptField(value, { value = it }, triggers, placeholder, onEnter = { send(SendMode.Steer) }, modifier, enabled) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // ponytail: adjuntar aún no existe en el protocolo; el botón tiene su sitio y avisa.
            IconButton({ actions.notify("Attaching files is coming soon.") }, Modifier.size(32.dp), enabled = enabled) {
                Icon(PotionIcons.Plus, "Attach", Modifier.size(18.dp), tint = c.muted)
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
