package dev.potion.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * Tokens de color de los prototipos (design/prototypes/assets/potion.css, oklch → sRGB).
 * La interfaz es neutra: el color lo ponen las mascotas. Los estados siempre van con texto o forma.
 */
@Immutable
data class PotionColors(
    val bg: Color,
    val surface: Color,
    val surface2: Color,
    val surface3: Color,
    val fg: Color,
    val muted: Color,
    val border: Color,
    val primary: Color,
    val onPrimary: Color,
    val bubbleMe: Color,
    val onBubbleMe: Color,
    val ok: Color, val okBg: Color,
    val info: Color, val infoBg: Color,
    val warn: Color, val warnBg: Color, val warnFill: Color,
    val err: Color, val errBg: Color,
    /** Naranja de acento (el modo Auto del compositor). */
    val orange: Color,
    val focus: Color,
    val isDark: Boolean,
) {
    companion object {
        val Light = PotionColors(
            bg = Color(0xFFF3F4F6), surface = Color(0xFFFFFFFF), surface2 = Color(0xFFECEEF0), surface3 = Color(0xFFE0E2E5),
            fg = Color(0xFF17181B), muted = Color(0xFF585B61), border = Color(0xFFDEE0E3),
            primary = Color(0xFF0E0F12), onPrimary = Color(0xFFFCFCFC),
            bubbleMe = Color(0xFF17181B), onBubbleMe = Color(0xFFF8F8F8),
            ok = Color(0xFF137738), okBg = Color(0xFFDCF7E1),
            info = Color(0xFF145EC1), infoBg = Color(0xFFE2F0FF),
            warn = Color(0xFF8A5100), warnBg = Color(0xFFFFEECB), warnFill = Color(0xFFF2B036),
            err = Color(0xFFBE2323), errBg = Color(0xFFFFE9E5),
            orange = Color(0xFFC2410C),
            focus = Color(0xFF276ED2),
            isDark = false,
        )
        val Dark = PotionColors(
            bg = Color(0xFF0B0C0E), surface = Color(0xFF141517), surface2 = Color(0xFF1E1F22), surface3 = Color(0xFF2B2D30),
            fg = Color(0xFFEDEEF1), muted = Color(0xFFA1A5AB), border = Color(0xFF26282B),
            primary = Color(0xFFF1F2F4), onPrimary = Color(0xFF0E0F12),
            bubbleMe = Color(0xFF313337), onBubbleMe = Color(0xFFF5F5F5),
            ok = Color(0xFF6FD087), okBg = Color(0xFF1A3520),
            info = Color(0xFF7FB7FF), infoBg = Color(0xFF1A2E4C),
            warn = Color(0xFFF7C15F), warnBg = Color(0xFF422B06), warnFill = Color(0xFFF2B036),
            err = Color(0xFFFF8880), errBg = Color(0xFF4E201E),
            orange = Color(0xFFFF9A52),
            focus = Color(0xFF7FB7FF),
            isDark = true,
        )
    }
}

val LocalPotionColors = staticCompositionLocalOf { PotionColors.Light }
