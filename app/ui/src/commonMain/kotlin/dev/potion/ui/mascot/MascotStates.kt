package dev.potion.ui.mascot

/** Session states a mascot can express (design/mascots/PORTING.md §States y docs/features/mascotas-animadas.md). */
enum class MascotState {
    Idle, Starting, Running, WaitingPermission, Error, Stopped, Done,
    /** Dormida, con su color (la fila de personas de la portada). */
    Sleeping,
    /** Mirando abajo a la izquierda, a su chat (la lista de sesiones). */
    Reading,
    /** Pensando antes de responder: ojos arriba y a un lado, cabeza ladeada, puntitos que laten. */
    Thinking,
    /** Escribiendo texto en vivo: mira abajo, cabeceo corto al ritmo. */
    Writing,
    /** Trabajando (leer/buscar): bob de trabajo con mirada que recorre de lado a lado. */
    WorkingReading,
    /** Trabajando (editar/escribir archivo): ojos abajo y rebote rápido de tecleo. */
    WorkingEditing,
    /** Trabajando (ejecutar comandos y resto): bob de trabajo, cara concentrada y burbujas. */
    WorkingRunning,
    ;

    /** Etiqueta de actividad para el test tag `mascot_activity` (`thinking`, `working:reading`…). */
    val activityTag: String get() = MascotStateSpecs.of(this).id
}

/** Eye variant per state. */
enum class MascotEyes { Open, Closed, Happy, Error }

/** Overlay glyphs a state can show (see [MascotOverlays]). */
internal enum class MascotOverlay { Bubbles, Dots, Alert, Halo, Sweat, Sparkles }

/** Eye-pair pose: [tx]/[ty] in eye units, scale about the eye-pair centre. */
internal data class EyePose(val ty: Float = 0f, val sx: Float = 1f, val sy: Float = 1f, val tx: Float = 0f) {
    companion object {
        val Neutral = EyePose()
    }
}

internal data class BlinkSpec(val minMs: Int, val maxMs: Int, val anim: MascotAnim, val double: Float)

internal data class GlanceSpec(val minMs: Int, val maxMs: Int, val holdMinMs: Int, val holdMaxMs: Int)

/** Everything a state does, ported from SPEC.states. */
internal data class MascotStateSpec(
    val id: String,
    val label: String,
    val cue: String,
    val hop: List<Play> = emptyList(),
    val bob: List<Play> = emptyList(),
    /** Giro sobre su eje vertical (solo [Xf.yaw]). */
    val turn: List<Play> = emptyList(),
    val breathe: List<Play> = emptyList(),
    val eyes: MascotEyes,
    /** Expresión propia del estado cuando difiere de la derivada de [eyes] (p. ej. [MascotExpression.Focused]). */
    val expression: MascotExpression? = null,
    val pose: EyePose = EyePose.Neutral,
    val blink: BlinkSpec? = null,
    val glance: GlanceSpec? = null,
    val overlays: Set<MascotOverlay> = emptySet(),
    val desaturate: Float = 0f,
    /** En este estado, de vez en cuando hace algo por su cuenta (mirar alrededor, un rebote…). */
    val fidgets: Boolean = false,
    /** Dormida: de vez en cuando cambia levemente de postura. */
    val sleepingShift: Boolean = false,
    /** Leyendo archivos: la mirada recorre suavemente de lado a lado. */
    val scanEyes: Boolean = false,
)

/** Public catalogue entry for pickers / legends. */
data class MascotStateInfo(val state: MascotState, val id: String, val label: String, val cue: String)

internal object MascotStateSpecs {
    private val A = MascotAnims

    private val specs: Map<MascotState, MascotStateSpec> = mapOf(
        MascotState.Idle to MascotStateSpec(
            "idle", "Idle", "Calm breathing, turns slowly side to side, random blinks, glances around.",
            bob = listOf(A.bob.at()), turn = listOf(A.turn.at()), breathe = listOf(A.breathe.at()), eyes = MascotEyes.Open,
            blink = BlinkSpec(2200, 5600, A.blink, 0.22f), glance = GlanceSpec(3500, 9000, 600, 1600), fidgets = true,
        ),
        MascotState.Starting to MascotStateSpec(
            "starting", "Starting / queued", "Sleepy half-closed eyes, slow sway, waiting dots.",
            bob = listOf(A.sway.at()), breathe = listOf(A.doze.at()), eyes = MascotEyes.Open,
            pose = EyePose(ty = 1.8f, sx = 1f, sy = 0.42f),
            blink = BlinkSpec(3000, 6500, A.blinkSlow, 0f),
            overlays = setOf(MascotOverlay.Dots),
        ),
        MascotState.Running to MascotStateSpec(
            "running", "Running", "Focused: eyes down on the work, quick busy bob, bubbles rising.",
            bob = listOf(A.busyBob.at()), breathe = listOf(A.busySquash.at()), eyes = MascotEyes.Open,
            pose = EyePose(ty = 3.4f, sx = 1f, sy = 0.86f),
            blink = BlinkSpec(2800, 6500, A.blink, 0.1f),
            overlays = setOf(MascotOverlay.Bubbles),
        ),
        MascotState.WaitingPermission to MascotStateSpec(
            "waiting_permission", "Needs permission",
            "Looks straight at you with wide eyes, hops twice, “!” badge and pulsing ring.",
            hop = listOf(A.attnHop.at()), breathe = listOf(A.attnSquash.at()), eyes = MascotEyes.Open,
            pose = EyePose(ty = -0.5f, sx = 1.16f, sy = 1.16f),
            blink = BlinkSpec(1600, 3800, A.blink, 0.35f),
            overlays = setOf(MascotOverlay.Halo, MascotOverlay.Alert),
        ),
        MascotState.Error to MascotStateSpec(
            "error", "Error", "Squeezed >< eyes, one shake on entry, sweat drop.",
            hop = listOf(A.shake.at()), breathe = listOf(A.breathe.at()), eyes = MascotEyes.Error,
            overlays = setOf(MascotOverlay.Sweat),
        ),
        MascotState.Stopped to MascotStateSpec(
            "stopped", "Stopped", "Eyes closed, colour drained, perfectly still.",
            eyes = MascotEyes.Closed, desaturate = 0.8f,
        ),
        MascotState.Done to MascotStateSpec(
            "done", "Done", "Happy ^^ squint, a little hop and sparkle, then calm.",
            hop = listOf(A.hop.at()), breathe = listOf(A.hopSquash.at(), A.breathe.at(760)), eyes = MascotEyes.Happy,
            glance = GlanceSpec(4000, 9000, 700, 1400),
            overlays = setOf(MascotOverlay.Sparkles),
        ),
        MascotState.Sleeping to MascotStateSpec(
            "sleeping", "Asleep", "Eyes closed, slow dozing breath and a slight turn, colour kept.",
            turn = listOf(A.turnDoze.at()), breathe = listOf(A.doze.at()), eyes = MascotEyes.Closed,
            sleepingShift = true,
        ),
        MascotState.Reading to MascotStateSpec(
            "reading", "Reading", "Turned to the left with eyes down, on its chat; calm breathing and blinks.",
            bob = listOf(A.bob.at()), turn = listOf(A.turnLeft.at()), breathe = listOf(A.breathe.at()), eyes = MascotEyes.Open,
            pose = EyePose(ty = 3f, sx = 1f, sy = 0.9f, tx = -2.5f),
            blink = BlinkSpec(2600, 6000, A.blink, 0.15f),
        ),
        MascotState.Thinking to MascotStateSpec(
            "thinking", "Thinking", "Eyes up and aside, tilted head, pulsing dots and slow sway.",
            bob = listOf(A.thinkSway.at()), turn = listOf(A.thinkTurn.at()), breathe = listOf(A.breathe.at()),
            eyes = MascotEyes.Open,
            pose = EyePose(ty = -2.8f, sx = 1f, sy = 0.96f, tx = 2.2f),
            blink = BlinkSpec(2200, 5600, A.blink, 0.22f),
            overlays = setOf(MascotOverlay.Dots),
        ),
        MascotState.Writing to MascotStateSpec(
            "writing", "Writing", "Eyes down on its text with a short rhythmic nod and occasional blinks.",
            bob = listOf(A.writeNod.at()), breathe = listOf(A.breathe.at()),
            eyes = MascotEyes.Open,
            pose = EyePose(ty = 3.5f, sx = 1f, sy = 0.9f),
            blink = BlinkSpec(2600, 6000, A.blink, 0.15f),
        ),
        MascotState.WorkingReading to MascotStateSpec(
            "working:reading", "Reading files", "Working bob with eyes scanning side to side.",
            bob = listOf(A.busyBob.at()), turn = listOf(A.scanTurn.at()), breathe = listOf(A.busySquash.at()),
            eyes = MascotEyes.Open,
            pose = EyePose(ty = 1.2f, sx = 1f, sy = 0.92f),
            blink = BlinkSpec(2800, 6500, A.blink, 0.1f),
            scanEyes = true,
        ),
        MascotState.WorkingEditing to MascotStateSpec(
            "working:editing", "Editing files", "Eyes down with a short fast typing bounce.",
            bob = listOf(A.typeBob.at()), breathe = listOf(A.typeSquash.at()),
            eyes = MascotEyes.Open,
            pose = EyePose(ty = 3.4f, sx = 1f, sy = 0.88f),
            blink = BlinkSpec(2800, 6500, A.blink, 0.1f),
        ),
        MascotState.WorkingRunning to MascotStateSpec(
            "working:running", "Running command", "Working bob, focused face and rising bubbles.",
            bob = listOf(A.busyBob.at()), breathe = listOf(A.busySquash.at()),
            eyes = MascotEyes.Open, expression = MascotExpression.Focused,
            pose = EyePose(ty = 2.6f, sx = 1f, sy = 0.9f),
            blink = BlinkSpec(2800, 6500, A.blink, 0.1f),
            overlays = setOf(MascotOverlay.Bubbles),
        ),
    )

    fun of(state: MascotState): MascotStateSpec = specs.getValue(state)
}

object MascotStates {
    private val aliases = mapOf("queued" to "starting", "success" to "done")

    val all: List<MascotStateInfo> = MascotState.entries.map { s ->
        val spec = MascotStateSpecs.of(s)
        MascotStateInfo(s, spec.id, spec.label, spec.cue)
    }

    /** Web id ("waiting_permission", "queued"…) → state; unknown ids fall back to [MascotState.Idle]. */
    fun fromId(id: String): MascotState {
        val key = aliases[id] ?: id
        return all.firstOrNull { it.id == key }?.state ?: MascotState.Idle
    }
}
