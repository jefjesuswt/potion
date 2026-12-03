package dev.potion.ui.persona

import dev.potion.shared.protocol.PersonaProfile
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.session.SessionActivity
import dev.potion.shared.session.WorkKind
import dev.potion.ui.components.Tone
import dev.potion.ui.mascot.MascotHat
import dev.potion.ui.mascot.MascotState

/** Explicación compartida para sesiones en cola (cabecera, banner, lista y compositor). */
const val QUEUED_HINT = "Starts when a slot frees up"

/** Cómo se ve una persona: forma y color de su mascota, si es el coordinador (estrella) y el sombrero de su rol. */
data class PersonaLook(val shape: String, val color: String, val primary: Boolean, val hat: MascotHat = MascotHat.None)

object PersonaLooks {
    // persona.yaml todavía solo tiene `color` con nombres genéricos (DIRECTION.md §7: falta `avatar`).
    private val legacyColors = mapOf(
        "purple" to "violet", "red" to "berry", "amber" to "honey", "yellow" to "honey", "blue" to "azure",
        "pink" to "orchid", "green" to "moss", "orange" to "ember", "gray" to "slate", "grey" to "slate", "black" to "ink",
    )
    private val shapeByRole = mapOf("coordinador" to "flask", "worker" to "circle", "verificador" to "triangle", "revisor" to "hexagon")
    /** Un sombrero por rol (ADR 0023). Los roles propios van sin sombrero. */
    private val hatByRole = mapOf(
        "coordinador" to MascotHat.Captain, "worker" to MascotHat.HardHat,
        "verificador" to MascotHat.Detective, "revisor" to MascotHat.GradCap,
    )
    private val fallbackColors = listOf("teal", "azure", "violet", "orchid", "moss", "ember", "honey", "berry")

    fun of(p: PersonaProfile): PersonaLook = of(PersonaSummary(p.id, p.name, p.role, p.model, p.color, p.shape))

    fun of(p: PersonaSummary?): PersonaLook {
        if (p == null) return PersonaLook("circle", "slate", primary = false)
        val color = p.color?.let { legacyColors[it] ?: it } ?: fallbackColors[(p.id.hashCode() and 0x7fffffff) % fallbackColors.size]
        return PersonaLook(p.shape ?: shapeByRole[p.role] ?: "circle", color, primary = p.role == "coordinador", hatByRole[p.role] ?: MascotHat.None)
    }
}

/** El estado de la sesión es el indicador principal de la mascota. En cola queda en reposo. */
fun SessionState?.toMascot(): MascotState = when (this) {
    SessionState.Starting -> MascotState.Starting
    SessionState.Running -> MascotState.Running
    SessionState.WaitingPermission -> MascotState.WaitingPermission
    SessionState.Error -> MascotState.Error
    SessionState.Stopped -> MascotState.Stopped
    SessionState.Queued, SessionState.Idle, null -> MascotState.Idle
}

/** En una lista de sesiones, las que no hacen nada (incluidas las en cola) miran su chat; las demás muestran su estado. */
fun SessionState?.listMascot(): MascotState = when (this) {
    SessionState.Idle, SessionState.Stopped, SessionState.Queued, null -> MascotState.Reading
    else -> toMascot()
}

/** Traduce la actividad en vivo de una sesión a su estado de mascota (`docs/features/mascotas-animadas.md`). */
fun SessionActivity.toMascotState(): MascotState = when (this) {
    SessionActivity.Idle -> MascotState.Idle
    SessionActivity.Starting -> MascotState.Starting
    SessionActivity.Thinking -> MascotState.Thinking
    SessionActivity.Writing -> MascotState.Writing
    is SessionActivity.Working -> when (kind) {
        WorkKind.Reading -> MascotState.WorkingReading
        WorkKind.Editing -> MascotState.WorkingEditing
        WorkKind.Running -> MascotState.WorkingRunning
    }
    SessionActivity.WaitingPermission -> MascotState.WaitingPermission
    SessionActivity.Done -> MascotState.Done
    SessionActivity.Error -> MascotState.Error
    SessionActivity.Stopped -> MascotState.Stopped
}

/** En una lista de sesiones, en reposo miran a su chat (`Reading`); en marcha muestran su actividad real. */
fun SessionActivity.listMascot(): MascotState = when (this) {
    SessionActivity.Idle, SessionActivity.Stopped -> MascotState.Reading
    else -> toMascotState()
}

/** Tono de color de cada estado de sesión para chips y avisos. */
fun SessionState.tone(): Tone = when (this) {
    SessionState.Queued, SessionState.WaitingPermission -> Tone.Warn
    SessionState.Starting, SessionState.Running -> Tone.Info
    SessionState.Idle -> Tone.Ok
    SessionState.Stopped -> Tone.Neutral
    SessionState.Error -> Tone.Err
}

/** Texto del estado (los colores nunca van solos). */
fun SessionState.label(): String = when (this) {
    SessionState.Queued -> "Queued"
    SessionState.Starting -> "Starting"
    SessionState.Idle -> "Ready"
    SessionState.Running -> "Working"
    SessionState.WaitingPermission -> "Waiting for permission"
    SessionState.Stopped -> "Stopped"
    SessionState.Error -> "Error"
}

/** Nombre visible del rol. El id de persona.yaml no cambia: es el nombre del archivo del rol en roles/. */
fun roleLabel(role: String): String = when (role) {
    "coordinador" -> "Coordinator"
    "worker" -> "Worker"
    "verificador" -> "Verifier"
    "revisor" -> "Reviewer"
    else -> role.replaceFirstChar { it.uppercase() }
}
