package dev.potion.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentPicker
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.theme.Potion

/**
 * Chat nuevo y vacío con una persona, como en Claude: eliges dónde trabajar y escribes.
 * La sesión se crea en el hub con el primer mensaje.
 */
@Composable
fun NewChatScreen(
    persona: PersonaSummary,
    recentFolders: List<String>,
    environments: EnvironmentRepository,
    connected: Boolean,
    onStart: (environment: Environment, text: String) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val look = PersonaLooks.of(persona)
    // La carpeta reciente más usada es la apuesta por defecto; si no hay, solo chatear.
    var env by rememberSaveable(persona.id, stateSaver = EnvironmentSaver) {
        mutableStateOf(recentFolders.firstOrNull()?.let { Environment.Folder(it) } ?: Environment.None)
    }
    Column(modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (onBack != null) IconButton(onBack) { Icon(PotionIcons.Back, "Volver", Modifier.size(20.dp)) }
            Mascot(look.shape, look.color, MascotState.Idle, 28.dp, primary = look.primary, modifier = Modifier.padding(start = if (onBack == null) 8.dp else 0.dp))
            Text(persona.name, style = MaterialTheme.typography.titleSmall)
            Text("/", color = Potion.colors.muted)
            Text("Nueva sesión", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
        }
        HorizontalDivider(color = Potion.colors.border)
        Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Mascot(look.shape, look.color, MascotState.Idle, 72.dp, primary = look.primary)
                Text("¿Qué hacemos hoy?", style = MaterialTheme.typography.headlineSmall)
                Text("${persona.name} · ${persona.role}. Misma memoria de siempre, contexto limpio.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
                EnvironmentPicker(env, recentFolders, environments, onChange = { env = it })
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Composer(
                agentName = persona.name,
                busy = false,
                enabled = connected,
                placeholder = if (connected) "Escribe a ${persona.name}…" else "Sin conexión con el hub",
                onSend = { text, _ -> onStart(env, text) },
                onInterrupt = {},
                modifier = Modifier.widthIn(max = 720.dp),
            )
            ComposerFooter(persona.model, contextTokens = 0, modifier = Modifier.widthIn(max = 720.dp))
        }
    }
}

private val EnvironmentSaver = androidx.compose.runtime.saveable.Saver<Environment, String>(
    save = { (it as? Environment.Folder)?.path ?: "" },
    restore = { if (it.isEmpty()) Environment.None else Environment.Folder(it) },
)
