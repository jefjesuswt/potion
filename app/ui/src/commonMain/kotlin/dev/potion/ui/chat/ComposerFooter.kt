package dev.potion.ui.chat

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.Quota
import dev.potion.shared.protocol.RuntimeUsage
import dev.potion.shared.protocol.SessionSettings
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Pie del compositor, como en Claude Code: fuera de la caja, a la derecha y sin fondo.
 * `Opus 5.5 High` (modelo y esfuerzo) · `Auto` (modo de permisos) · anillo de uso del plan ([UsageRing]).
 * Una persona de opencode tiene lo mismo con lo suyo: sus modelos (por proveedor), sus esfuerzos (las
 * variantes del modelo), sus modos (agentes build y plan) y su uso ([RuntimeUsageRing], que [usage] pide).
 */
@Composable
fun ComposerFooter(
    settings: SessionSettings,
    models: List<ModelOption>,
    contextTokens: Long,
    quota: Quota?,
    onChange: (SessionSettings) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    runtime: String = CLAUDE,
    usage: (suspend () -> RuntimeUsage?)? = null,
) {
    val own = models.filter { it.runtime == runtime }
    val claude = runtime == CLAUDE
    Row(
        modifier.fillMaxWidth().padding(top = 6.dp, end = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.End),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ModelPicker(settings, own, enabled, onChange, byProvider = !claude)
        ModePicker(settings, if (claude) CLAUDE_MODES else OPENCODE_MODES, enabled, onChange)
        if (claude) UsageRing(quota, contextTokens) else RuntimeUsageRing(usage, contextTokens)
    }
}

@Composable
private fun ModelPicker(settings: SessionSettings, models: List<ModelOption>, enabled: Boolean, onChange: (SessionSettings) -> Unit, byProvider: Boolean) {
    var open by remember { mutableStateOf(false) }
    // El esfuerzo es una segunda página del mismo menú, como el submenú "Esfuerzo ›" de Claude Code.
    var effortPage by remember { mutableStateOf(false) }
    val current = models.firstOrNull { it.value == settings.model }
    val efforts = current?.efforts ?: EffortLevel.entries
    fun close() { open = false; effortPage = false }
    Box {
        FooterChip(enabled, "Model and effort", { open = true }) {
            // Un solo Text: el nombre y el esfuerzo comparten línea base y no bailan al cambiar de peso.
            Text(buildAnnotatedString {
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = Potion.colors.fg)) { append(modelLabel(settings.model, models)) }
                if (efforts.isNotEmpty()) append(" " + effortLabel(settings.effort))
            })
        }
        ComposerMenu(open, ::close, maxHeight = 420.dp) {
            if (!effortPage) {
                // Siempre igual de alto: con un modelo sin esfuerzo (Haiku) la fila sale desactivada.
                val effortRow = @Composable {
                    MenuOption("Effort", submenu = if (efforts.isEmpty()) "Not supported" else effortLabel(settings.effort), enabled = efforts.isNotEmpty()) {
                        effortPage = true
                    }
                }
                val option = @Composable { m: ModelOption ->
                    MenuOption(m.displayName, selected = m.value == settings.model) {
                        close()
                        // Si el modelo nuevo no admite el esfuerzo elegido, vuelve al suyo por defecto.
                        onChange(settings.copy(model = m.value, effort = settings.effort?.takeIf { it in m.efforts }))
                    }
                }
                val all = models.ifEmpty { listOf(ModelOption(settings.model, modelLabel(settings.model, models))) }
                if (byProvider) {
                    // Muchos modelos: el esfuerzo arriba (sin bajar hasta el final) y los modelos por proveedor.
                    effortRow()
                    all.groupBy { it.value.substringBefore('/') }.forEach { (provider, list) ->
                        MenuDivider()
                        MenuTitle(providerLabel(provider))
                        list.forEach { option(it) }
                    }
                } else {
                    MenuTitle("Model")
                    all.forEach { option(it) }
                    MenuDivider()
                    effortRow()
                }
            } else {
                MenuTitle("Effort", onBack = { effortPage = false })
                Text(
                    "How long it thinks before acting. More effort is better on hard work and uses more of your plan.",
                    style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted,
                    modifier = Modifier.padding(horizontal = 10.dp).padding(bottom = 6.dp),
                )
                MenuOption("Persona default", selected = settings.effort == null) { close(); onChange(settings.copy(effort = null)) }
                efforts.forEach { e ->
                    MenuOption(
                        effortLabel(e), selected = settings.effort == e,
                        // Consejos de Claude: en opencode cada proveedor cobra a su manera.
                        tag = if (!byProvider && e == EffortLevel.Medium) "Recommended" else null,
                        description = if (!byProvider && e == EffortLevel.Max) "Uses 3.5× or more of your plan" else null,
                    ) { close(); onChange(settings.copy(effort = e)) }
                }
            }
        }
    }
}

@Composable
private fun ModePicker(settings: SessionSettings, modes: List<ModeOption>, enabled: Boolean, onChange: (SessionSettings) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = modes.firstOrNull { it.mode == settings.permissionMode }?.label ?: modeLabel(settings.permissionMode)
    Box {
        FooterChip(enabled, "Permission mode", { open = true }) { Text(label, color = modeColor(settings.permissionMode)) }
        ComposerMenu(open, { open = false }) {
            MenuTitle("Mode")
            modes.forEach { m ->
                MenuOption(m.label, selected = settings.permissionMode == m.mode, description = m.hint) {
                    open = false; onChange(settings.copy(permissionMode = m.mode))
                }
            }
        }
    }
}

/** Un modo que el pie ofrece, con su nombre en ese runtime y qué hace. */
private class ModeOption(val mode: PermissionMode, val label: String, val hint: String)

// ponytail: "Don't ask" (omitir permisos) no se ofrece desde la app; sale si la persona lo trae.
private val CLAUDE_MODES = listOf(
    ModeOption(PermissionMode.Auto, "Auto", "Decides by itself and asks before anything risky"),
    ModeOption(PermissionMode.Default, "Manual", "Asks before every action"),
    ModeOption(PermissionMode.AcceptEdits, "Accept edits", "Edits files without asking; asks for the rest"),
    ModeOption(PermissionMode.Plan, "Plan", "Proposes a plan before touching anything"),
)

/** opencode no pregunta a Potion: el modo elige su agente (el hub lo traduce en settingsArgs). */
private val OPENCODE_MODES = listOf(
    ModeOption(PermissionMode.Default, "Build", "Build agent: edits files and runs commands as opencode allows"),
    ModeOption(PermissionMode.Plan, "Plan", "Plan agent: reads and proposes, changes nothing"),
    ModeOption(PermissionMode.Auto, "Auto", "Build agent, approving everything it would ask about"),
)

/** Nombre visible de un proveedor de opencode: "opencode-go" es "OpenCode Go". */
fun providerLabel(provider: String): String = when (provider) {
    "opencode" -> "OpenCode Zen"
    "opencode-go" -> "OpenCode Go"
    else -> provider
}

/** Un valor del pie: texto sin caja, que se aclara al pasar por encima (no lleva flecha, como en Claude Code). */
@Composable
private fun FooterChip(enabled: Boolean, description: String, onClick: () -> Unit, content: @Composable () -> Unit) {
    Row(
        Modifier.clip(PotionShapes.xs)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = description, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 5.dp)
            .semantics { contentDescription = description },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CompositionLocalProvider(LocalTextStyle provides MaterialTheme.typography.labelLarge.copy(color = Potion.colors.muted)) { content() }
    }
}

/** Color del modo en el pie: Plan amarillo, Auto naranja, Manual y Accept edits azul. */
@Composable
fun modeColor(m: PermissionMode): Color = Potion.colors.let { c ->
    when (m) {
        PermissionMode.Plan -> c.warn
        PermissionMode.Auto -> c.orange
        PermissionMode.Default, PermissionMode.AcceptEdits -> c.info
        PermissionMode.DontAsk -> c.err
    }
}

/** Nombre visible del modelo: el del catálogo de la cuenta y, si no está, el del alias del SDK. */
fun modelLabel(model: String, models: List<ModelOption> = emptyList()): String =
    models.firstOrNull { it.value == model }?.displayName ?: when (model.lowercase()) {
        "opus" -> "Opus 5.5"
        "sonnet" -> "Sonnet 5.5"
        "haiku" -> "Haiku 5.5"
        "fable" -> "Fable 5.2"
        else -> model.substringAfter('/')
    }

fun effortLabel(e: EffortLevel?): String = when (e) {
    null -> "Default"
    EffortLevel.None -> "Off"
    EffortLevel.Minimal -> "Minimal"
    EffortLevel.Low -> "Low"
    EffortLevel.Medium -> "Medium"
    EffortLevel.High -> "High"
    EffortLevel.XHigh -> "Extra high"
    EffortLevel.Max -> "Max"
}

fun modeLabel(m: PermissionMode): String = when (m) {
    PermissionMode.Auto -> "Auto"
    PermissionMode.Plan -> "Plan"
    PermissionMode.Default -> "Manual"
    PermissionMode.AcceptEdits -> "Accept edits"
    PermissionMode.DontAsk -> "Don't ask"
}

const val CONTEXT_WINDOW_TOKENS = 200_000L

/** Fracción de la ventana de contexto usada (0–1). */
fun contextFraction(tokens: Long): Float = (tokens.toFloat() / CONTEXT_WINDOW_TOKENS).coerceIn(0f, 1f)
