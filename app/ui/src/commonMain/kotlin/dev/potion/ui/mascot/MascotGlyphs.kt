package dev.potion.ui.mascot

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.vector.PathParser

/** Eye geometry (SPEC.eye), per eye in eye-local units (eye centre = 0,0), before the pair's scale. */
internal object EyeGlyphs {
    const val RX = 4.4f
    const val RY = 6.6f
    const val STROKE = 4.2f
    const val GLANCE_X = 4.5f
    /** Cuánto se mueven los ojos al mirar arriba o abajo. */
    const val GLANCE_Y = 3.2f
    const val CLOSED = "M-5 0.5Q0 3.5 5 0.5"
    const val HAPPY = "M-5 2.5Q0 -4.5 5 2.5"
    const val ERROR_L = "M-3.5 -4.5L3 0L-3.5 4.5"
    const val ERROR_R = "M3.5 -4.5L-3 0L3.5 4.5"
    /** X de mareo. */
    const val CROSS = "M-4 -4.5L4 4.5M4 -4.5L-4 4.5"
    const val SWEAT = "M0 -5C2.6 -1.6 3.6 0.4 3.6 2A3.6 3.6 0 0 1 -3.6 2C-3.6 0.4 -2.6 -1.6 0 -5Z"
}

/** Overlay and badge geometry from the web markup (local units around emit / cue / badge centre). */
internal object OverlayGlyphs {
    const val SPARK = "M0 -6Q1 -1 6 0Q1 1 0 6Q-1 1 -6 0Q-1 -1 0 -6Z"
    const val STAR = "M-0.45 -5.89Q0 -7 0.45 -5.89L1.63 -2.97Q1.82 -2.51 2.32 -2.47L5.46 -2.25Q6.66 -2.16 5.74 -1.39" +
        "L3.33 0.64Q2.95 0.96 3.07 1.45L3.82 4.49Q4.11 5.66 3.09 5.03L0.42 3.36Q0 3.1 -0.42 3.36L-3.09 5.03" +
        "Q-4.11 5.66 -3.82 4.49L-3.07 1.45Q-2.95 0.96 -3.33 0.64L-5.74 -1.39Q-6.66 -2.16 -5.46 -2.25L-2.32 -2.47" +
        "Q-1.82 -2.51 -1.63 -2.97Z"

    /** Bubble centres and radii around emit. */
    val bubbles = listOf(Offset(-3f, 0f) to 3.4f, Offset(3.5f, 0f) to 2.5f, Offset(0f, 0f) to 3f)
    val dots = listOf(Offset(-8.5f, 0f), Offset(0f, 0f), Offset(8.5f, 0f))
    const val DOT_R = 3.8f

    /** Second sparkle: translate(-13 11) scale(.6) inside the cue group. */
    val spark2Offset = Offset(-13f, 11f)
    const val SPARK2_SCALE = 0.6f

    const val BADGE_R = 12.5f
    const val BADGE_RING = 3.5f
    val primaryBadge = Offset(83f, 84f)
    const val STAR_SCALE = 1.12f
    const val BANG_STROKE = 3.6f
    const val BANG_DOT_R = 2f
}

/** Parsed-path cache: each SVG `d` string is parsed once (`PathParser().parsePathString(d).toPath()`). */
internal object MascotPaths {
    private val cache = HashMap<String, Path>()

    fun of(d: String): Path = cache.getOrPut(d) { PathParser().parsePathString(d).toPath() }
}
