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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.RoundIconButton
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Compositor (prototipo: `.composer`). El texto y el botón van en la misma fila.
 * - Sesión libre: enviar abre un turno.
 * - Agente trabajando: enviar hace steer (lo explica la pista de abajo), "Encolar" espera al final
 *   del turno, y sin texto el botón pasa a detener (interrupt), como en Claude Code.
 * El pie con el modelo y el contexto va fuera, en [ComposerFooter].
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
    var text by rememberSaveable { mutableStateOf("") }
    val canSend = enabled && text.isNotBlank()
    fun send(mode: SendMode) {
        if (!canSend) return
        onSend(text.trim(), mode)
        text = ""
    }

    Column(
        modifier.fillMaxWidth()
            .background(c.surface, PotionShapes.lg)
            .border(1.dp, c.border, PotionShapes.lg)
            .padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f).heightIn(min = 36.dp, max = 220.dp).padding(vertical = 7.dp)) {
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
            if (busy && !canSend) {
                RoundIconButton(PotionIcons.Stop, "Detener", onInterrupt, enabled = enabled)
            } else {
                RoundIconButton(PotionIcons.Send, if (busy) "Enviar ahora (steer)" else "Enviar", { send(SendMode.Steer) }, enabled = canSend)
            }
        }
        if (busy && enabled) {
            Row(Modifier.fillMaxWidth().padding(top = 2.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    buildAnnotatedString {
                        append("↱ $agentName trabaja: tu mensaje ")
                        withStyle(SpanStyle(color = c.fg, fontWeight = FontWeight.SemiBold)) { append("entra en el turno en curso") }
                    },
                    style = MaterialTheme.typography.labelSmall,
                    modifier = Modifier.weight(1f),
                )
                if (canSend) {
                    Text(
                        "Encolar",
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.clickable(role = Role.Button, onClickLabel = "Enviar al terminar el turno") { send(SendMode.Queue) }
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
        }
    }
}
