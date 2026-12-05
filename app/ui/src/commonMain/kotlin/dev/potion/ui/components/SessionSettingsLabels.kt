package dev.potion.ui.components

import dev.potion.shared.protocol.AGY
import dev.potion.shared.protocol.CLAUDE
import dev.potion.shared.protocol.EffortLevel
import dev.potion.shared.protocol.ModelOption
import dev.potion.shared.protocol.OPENCODE
import dev.potion.shared.protocol.PermissionMode

// Nombres visibles de los ajustes de una sesión (runtime, modelo, esfuerzo, modo) y uso del contexto: el pie del
// compositor, el editor de personas, Ajustes y el panel de entorno los muestran igual.

/** Nombre visible de un runtime. */
fun runtimeLabel(runtime: String): String = when (runtime) {
    CLAUDE -> "Claude"
    OPENCODE -> "OpenCode"
    AGY -> "Gemini (agy)"
    else -> runtime
}

/** Nombre visible del modelo: el del catálogo de la cuenta y, si no está, el del alias del SDK. */
fun modelLabel(model: String, models: List<ModelOption> = emptyList()): String =
    models.firstOrNull { it.value == model }?.displayName ?: when (model.lowercase()) {
        "opus" -> "Opus 5.5"
        "sonnet" -> "Sonnet 5.5"
        "haiku" -> "Haiku 5.5"
        "fable" -> "Fable 5.2"
        else -> fullModelLabel(model) ?: model.substringAfter('/')
    }

private val fullModelId = Regex("""claude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)""")

/** «claude-sonnet-5-5» → «Sonnet 5.5» (los subagentes informan el id completo del modelo). */
private fun fullModelLabel(model: String): String? = fullModelId.matchEntire(model.lowercase())?.destructured
    ?.let { (family, major, minor) -> "${family.replaceFirstChar { it.uppercase() }} $major.$minor" }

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
