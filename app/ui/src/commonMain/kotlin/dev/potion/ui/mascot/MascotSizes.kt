package dev.potion.ui.mascot

/**
 * Size → amplitude tier (SPEC.sizes). [amp] scales idle/working motion, [ampA] attention and one-shots;
 * [cueScale] enlarges the overlays at emit/cue, [badgeScale] the primary badge.
 */
internal data class SizeTier(
    val maxDp: Float,
    val amp: Float,
    val ampA: Float,
    val eyeBoost: Float,
    val strokeBoost: Float,
    val cueScale: Float,
    val badgeScale: Float,
    val shine: Boolean,
) {
    /** Small avatars (≤ 28) get a thicker halo stroke. */
    val small: Boolean get() = maxDp <= 28f

    fun ampOf(kind: MascotAmp?): Float = when (kind) {
        MascotAmp.Idle -> amp
        MascotAmp.Attention -> ampA
        null -> 1f
    }

    companion object {
        private val tiers = listOf(
            SizeTier(28f, amp = 0.40f, ampA = 0.85f, eyeBoost = 1.18f, strokeBoost = 1.2f, cueScale = 1.40f, badgeScale = 1.25f, shine = false),
            SizeTier(56f, amp = 0.65f, ampA = 1.00f, eyeBoost = 1.00f, strokeBoost = 1.0f, cueScale = 1.15f, badgeScale = 1.10f, shine = true),
            SizeTier(Float.MAX_VALUE, amp = 1f, ampA = 1f, eyeBoost = 1f, strokeBoost = 1f, cueScale = 1f, badgeScale = 1f, shine = true),
        )

        /** [sizeDp] plays the role of the web's CSS px. */
        fun of(sizeDp: Float): SizeTier = tiers.first { sizeDp <= it.maxDp }
    }
}
