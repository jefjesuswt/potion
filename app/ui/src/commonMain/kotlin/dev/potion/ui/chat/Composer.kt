package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.testTag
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
) {
    val c = Potion.colors
    val actions = LocalActions.current
    var text by rememberSaveable { mutableStateOf("") }
    val canSend = enabled && text.isNotBlank()
    fun send(mode: SendMode) {
        if (!canSend) return
        onSend(text.trim(), mode)
        text = ""
    }

    Column(
        modifier.fillMaxWidth()
            .background(c.surface2, PotionShapes.lg)
            .border(1.dp, c.border, PotionShapes.lg)
            .padding(10.dp),
    ) {
        Box(Modifier.fillMaxWidth().heightIn(min = 40.dp, max = 240.dp).padding(horizontal = 6.dp, vertical = 6.dp)) {
            if (text.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = c.muted, maxLines = 1)
            BasicTextField(
                value = text,
                onValueChange = { text = it },
                enabled = enabled,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.fg),
                cursorBrush = SolidColor(c.fg),
                modifier = Modifier.fillMaxWidth().testTag("composer").onPreviewKeyEvent { e ->
                    // Escritorio: Intro envía, Mayús+Intro hace salto de línea.
                    if (e.type == KeyEventType.KeyDown && e.key == Key.Enter && !e.isShiftPressed) {
                        send(SendMode.Steer); true
                    } else false
                },
            )
        }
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
