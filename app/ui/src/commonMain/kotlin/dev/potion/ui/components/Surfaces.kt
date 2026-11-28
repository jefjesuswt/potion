package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

// El estilo unificado (diseño "Potion unified", Claude Design): botones redondos, cabecera con título
// grande, grupos en tarjetas de 20 dp y estados en píldoras de texto. Contrato: docs/features/componentes.md.

/** Botón redondo sobre surface2 (atrás, menú, buscar, "+"): [IconAction] con relleno `Surface`. 44 dp en móvil; 38 dp en el sidebar. */
@Composable
fun CircleButton(icon: ImageVector, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 44.dp) =
    IconAction(icon, description, onClick, modifier, size = size, fill = IconFill.Surface)

/** Etiqueta de grupo: gris, pequeña ("FEEDBACK LOOP", "WORKFLOW"); en mayúsculas salvo [uppercase] = false. */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier, uppercase: Boolean = true) {
    Text(
        if (uppercase) text.uppercase() else text, modifier, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
        color = Potion.colors.muted, letterSpacing = 0.3.sp,
    )
}

/** Un grupo en una tarjeta de surface con esquinas de 20 dp, en vez de líneas divisorias: el caso por defecto de [InsetCard]. */
@Composable
fun GroupCard(modifier: Modifier = Modifier, padding: Boolean = true, content: @Composable ColumnScope.() -> Unit) =
    InsetCard(
        modifier, color = Potion.colors.surface, shape = PotionShapes.lg,
        padding = if (padding) PaddingValues(16.dp) else PaddingValues(0.dp), spacing = 12.dp, content = content,
    )

/** Tono de una píldora de estado o de un aviso. */
enum class Tone { Neutral, Ok, Info, Warn, Err }

/** Fondo y texto de un [Tone] (píldoras, avisos, insignias). */
@Composable
fun Tone.colors(): Pair<Color, Color> {
    val c = Potion.colors
    return when (this) {
        Tone.Neutral -> c.surface2 to c.fg
        Tone.Ok -> c.okBg to c.ok
        Tone.Info -> c.infoBg to c.info
        Tone.Warn -> c.warnBg to c.warn
        Tone.Err -> c.errBg to c.err
    }
}

/** Tamaño de una píldora: `Normal` (10×4, labelMedium) o `Small` (8×2, labelSmall: etiquetas y contadores). */
enum class PillSize(val horizontal: Dp, val vertical: Dp) { Normal(10.dp, 4.dp), Small(8.dp, 2.dp) }

/** Estado o etiqueta como píldora de texto (nunca un número suelto). */
@Composable
fun StatusPill(text: String, tone: Tone, modifier: Modifier = Modifier, size: PillSize = PillSize.Normal) {
    val (bg, fg) = tone.colors()
    Text(
        text, modifier.background(bg, PotionShapes.pill).padding(horizontal = size.horizontal, vertical = size.vertical),
        style = if (size == PillSize.Small) MaterialTheme.typography.labelSmall else MaterialTheme.typography.labelMedium,
        fontWeight = FontWeight.SemiBold, color = fg, maxLines = 1, softWrap = false,
    )
}

/** Punto de estado (herramienta en curso, paso de la tubería o de los gates). */
@Composable
fun StatusDot(color: Color, modifier: Modifier = Modifier, size: Dp = 8.dp) {
    Box(modifier.size(size).background(color, CircleShape))
}

/** Número o marca en un círculo (orden de una persona en un debate, paso del feedback loop). */
@Composable
fun CircleBadge(text: String, background: Color, color: Color, modifier: Modifier = Modifier, size: Dp = 20.dp) {
    Box(modifier.size(size).background(background, CircleShape), contentAlignment = Alignment.Center) {
        Text(
            text, color = color, fontWeight = FontWeight.Bold,
            style = if (size >= 28.dp) MaterialTheme.typography.labelLarge else MaterialTheme.typography.labelSmall,
        )
    }
}

/** Acción principal: píldora blanca a todo lo ancho, abajo. */
@Composable
fun BottomAction(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    PrimaryPill(text, onClick, modifier.padding(horizontal = 16.dp, vertical = 12.dp).fillMaxWidth().height(52.dp), enabled)
}
