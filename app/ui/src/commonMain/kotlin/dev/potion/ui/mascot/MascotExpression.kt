package dev.potion.ui.mascot

/**
 * Cara de la mascota. Por defecto la pone su estado ([MascotState]); se puede forzar con el parámetro
 * `expression` de [Mascot], y las acciones ([MascotAction]) la cambian mientras duran.
 */
enum class MascotExpression {
    Neutral, Happy, Laugh, Angry, Sad, Surprised, Skeptical, Sleepy, Focused, Wink, Dizzy, Closed, Squeezed,
}

/** Ojo dibujado con trazo en lugar del óvalo. */
internal enum class EyeGlyph {
    /** ‿ dormido. */
    Closed,
    /** ^ contento. */
    Happy,
    /** > < apretado (error). */
    Squeezed,
    /** X mareado. */
    Cross,
}

/**
 * Un ojo. El óvalo se recorta con un párpado de arriba que tapa [lid] (0–1 de su alto) y se inclina
 * [tilt] grados (positivo: baja por el lado de la nariz, como al enfadarse; negativo: por fuera, como
 * de pena), y con uno de abajo que sube [bottom] (mejillas de sonrisa). [glyph] sustituye al óvalo.
 */
internal data class EyeSpec(
    val lid: Float = 0f,
    val tilt: Float = 0f,
    val bottom: Float = 0f,
    val scale: Float = 1f,
    val glyph: EyeGlyph? = null,
)

/** Los dos ojos de una expresión, más un desplazamiento de la pareja (en unidades de ojo). */
internal data class FaceSpec(val left: EyeSpec, val right: EyeSpec = left, val dy: Float = 0f)

internal object MascotFaces {
    private val open = EyeSpec()

    private val faces: Map<MascotExpression, FaceSpec> = mapOf(
        MascotExpression.Neutral to FaceSpec(open),
        MascotExpression.Happy to FaceSpec(EyeSpec(glyph = EyeGlyph.Happy)),
        // Risa: ojos de felicidad algo más grandes; el temblor lo pone la acción Laugh.
        MascotExpression.Laugh to FaceSpec(EyeSpec(glyph = EyeGlyph.Happy, scale = 1.12f), dy = -0.6f),
        MascotExpression.Angry to FaceSpec(EyeSpec(lid = 0.44f, tilt = 24f, scale = 0.96f)),
        MascotExpression.Sad to FaceSpec(EyeSpec(lid = 0.36f, tilt = -20f, bottom = 0.05f), dy = 1.2f),
        MascotExpression.Surprised to FaceSpec(EyeSpec(scale = 1.32f), dy = -0.8f),
        // Una ceja arriba: el ojo izquierdo entornado y plano, el derecho abierto.
        MascotExpression.Skeptical to FaceSpec(EyeSpec(lid = 0.48f, tilt = 4f), EyeSpec(scale = 1.06f)),
        MascotExpression.Sleepy to FaceSpec(EyeSpec(lid = 0.6f), dy = 0.8f),
        MascotExpression.Focused to FaceSpec(EyeSpec(lid = 0.26f, bottom = 0.12f)),
        MascotExpression.Wink to FaceSpec(EyeSpec(glyph = EyeGlyph.Happy), EyeSpec(scale = 1.04f)),
        MascotExpression.Dizzy to FaceSpec(EyeSpec(glyph = EyeGlyph.Cross)),
        MascotExpression.Closed to FaceSpec(EyeSpec(glyph = EyeGlyph.Closed)),
        MascotExpression.Squeezed to FaceSpec(EyeSpec(glyph = EyeGlyph.Squeezed)),
    )

    fun of(e: MascotExpression): FaceSpec = faces.getValue(e)

    /** La cara que corresponde a los ojos de un estado. */
    fun forEyes(eyes: MascotEyes): MascotExpression = when (eyes) {
        MascotEyes.Open -> MascotExpression.Neutral
        MascotEyes.Closed -> MascotExpression.Closed
        MascotEyes.Happy -> MascotExpression.Happy
        MascotEyes.Error -> MascotExpression.Squeezed
    }
}

/** Mezcla dos ojos: los números se interpolan; el glifo se resuelve con los alfas de [EyeMix]. */
internal fun lerpEye(a: EyeSpec, b: EyeSpec, t: Float): EyeSpec {
    fun m(x: Float, y: Float) = x + (y - x) * t
    return EyeSpec(m(a.lid, b.lid), m(a.tilt, b.tilt), m(a.bottom, b.bottom), m(a.scale, b.scale), if (t < 0.5f) a.glyph else b.glyph)
}
