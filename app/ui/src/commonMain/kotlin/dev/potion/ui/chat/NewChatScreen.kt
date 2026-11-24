package dev.potion.ui.chat

import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.shared.protocol.SessionSettings
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.persona.PersonaMascot
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentPicker
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.persona.PersonaLooks
import dev.potion.ui.persona.roleLabel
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
    models: List<ModelOption>,
    quota: Quota?,
    /** Uso de un runtime sin cuota propia (opencode), para el anillo del pie. */
    runtimeUsage: suspend (String) -> RuntimeUsage?,
    connected: Boolean,
    onStart: (environment: Environment, text: String, settings: SessionSettings) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val look = PersonaLooks.of(persona)
    // La carpeta reciente más usada es la apuesta por defecto; si no hay, solo chatear.
    var env by rememberSaveable(persona.id, stateSaver = EnvironmentSaver) {
        mutableStateOf(recentFolders.firstOrNull()?.let { Environment.Folder(it) } ?: Environment.None)
    }
    // Modelo, esfuerzo y modo de la sesión que se va a crear: los de la persona, salvo que los cambies aquí.
    var settings by remember(persona.id) { mutableStateOf(persona.defaultSettings) }
    Column(modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().height(52.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (onBack != null) IconButton(onBack) { Icon(PotionIcons.Back, "Back", Modifier.size(20.dp)) }
            PersonaMascot(look, MascotState.Idle, 28.dp, primary = look.primary, modifier = Modifier.padding(start = if (onBack == null) 8.dp else 0.dp))
            Text(persona.name, style = MaterialTheme.typography.titleSmall)
            Text("/", color = Potion.colors.muted)
            Text("New session", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
        }
        HorizontalDivider(color = Potion.colors.border)
        Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
            // Con el teclado abierto en el móvil no cabe todo: se desplaza.
            Column(Modifier.verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                PersonaMascot(look, MascotState.Idle, 72.dp, primary = look.primary)
                Text("What are we working on?", style = MaterialTheme.typography.headlineSmall)
                Text("${persona.name} · ${roleLabel(persona.role)}. Same memory as always, fresh context.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
                EnvironmentPicker(env, recentFolders, environments, onChange = { env = it })
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Composer(
                agentName = persona.name,
                busy = false,
                enabled = connected,
                placeholder = if (connected) "Message ${persona.name}…" else "Can't reach the hub",
                onSend = { text, _ -> onStart(env, text, settings) },
                onInterrupt = {},
                modifier = Modifier.widthIn(max = 720.dp),
                triggers = remember(env, persona.runtime) { chatTriggers(environments, persona.runtime, (env as? Environment.Folder)?.path) },
            )
            ComposerFooter(settings, models, contextTokens = 0, quota = quota, onChange = { settings = it }, runtime = persona.runtime,
                usage = { runtimeUsage(persona.runtime) }, modifier = Modifier.widthIn(max = 720.dp))
        }
    }
}

private val EnvironmentSaver = androidx.compose.runtime.saveable.Saver<Environment, String>(
    save = { (it as? Environment.Folder)?.path ?: "" },
    restore = { if (it.isEmpty()) Environment.None else Environment.Folder(it) },
)
