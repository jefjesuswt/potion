package dev.potion.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.potion.shared.ThemeMode
import dev.potion.ui.resources.Res
import dev.potion.ui.resources.inter_variable
import dev.potion.ui.resources.jetbrains_mono
import org.jetbrains.compose.resources.Font

/** Radios de los prototipos: tarjetas 16–20, burbujas 18–22, botones en píldora. */
object PotionShapes {
    val xs = RoundedCornerShape(8.dp)
    val sm = RoundedCornerShape(12.dp)
    val md = RoundedCornerShape(16.dp)
    val lg = RoundedCornerShape(20.dp)
    val xl = RoundedCornerShape(28.dp)
    val pill = RoundedCornerShape(percent = 50)
}

object Potion {
    val colors: PotionColors
        @Composable @ReadOnlyComposable get() = LocalPotionColors.current
}

@Composable
fun monoFamily() = FontFamily(Font(Res.font.jetbrains_mono))

@Composable
fun PotionTheme(mode: ThemeMode, content: @Composable () -> Unit) =
    PotionTheme(dark = mode.isDark(isSystemInDarkTheme()), content = content)

@Composable
fun PotionTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val c = if (dark) PotionColors.Dark else PotionColors.Light
    val inter = FontFamily(
        Font(Res.font.inter_variable, FontWeight.Normal),
        Font(Res.font.inter_variable, FontWeight.Medium),
        Font(Res.font.inter_variable, FontWeight.SemiBold),
    )
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = c.primary, onPrimary = c.onPrimary,
        background = c.bg, onBackground = c.fg,
        surface = c.surface, onSurface = c.fg, onSurfaceVariant = c.muted,
        surfaceVariant = c.surface2, surfaceContainer = c.surface2, surfaceContainerHigh = c.surface3,
        outline = c.border, outlineVariant = c.border,
        error = c.err, errorContainer = c.errBg,
        secondaryContainer = c.surface2, onSecondaryContainer = c.fg,
    )
    // Sin color en la base: así el texto hereda el del contenedor (p. ej. el de un botón primario).
    val base = TextStyle(fontFamily = inter)
    val type = Typography(
        bodyLarge = base.copy(fontSize = 15.sp, lineHeight = 22.sp),
        bodyMedium = base.copy(fontSize = 14.sp, lineHeight = 20.sp),
        bodySmall = base.copy(fontSize = 12.sp, lineHeight = 16.sp, color = c.muted),
        labelLarge = base.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
        labelMedium = base.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
        labelSmall = base.copy(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, color = c.muted),
        titleSmall = base.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
        titleMedium = base.copy(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
        titleLarge = base.copy(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
        headlineSmall = base.copy(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold),
    )
    val shapes = Shapes(small = PotionShapes.sm, medium = PotionShapes.md, large = PotionShapes.lg, extraLarge = PotionShapes.xl)
    CompositionLocalProvider(LocalPotionColors provides c) {
        MaterialTheme(colorScheme = scheme, typography = type, shapes = shapes, content = content)
    }
}
