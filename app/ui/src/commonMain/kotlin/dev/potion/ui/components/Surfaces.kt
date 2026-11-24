package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

// El estilo unificado (diseño "Potion unified", Claude Design): botones redondos, cabecera con título
// grande, grupos en tarjetas de 20 dp y estados en píldoras de texto.

/** Botón redondo sobre surface2 (atrás, menú, buscar, "+"). 44 dp en móvil; 38 dp en el sidebar. */
@Composable
fun CircleButton(icon: ImageVector, description: String, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    Box(
        modifier.size(size).clip(CircleShape).background(Potion.colors.surface2).clickable(role = Role.Button, onClickLabel = description, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, description, Modifier.size(if (size < 40.dp) 18.dp else 20.dp), tint = Potion.colors.fg) }
}

/** Cabecera de pantalla: atrás redondo, título grande en negrita y acciones redondas a la derecha. */
@Composable
fun ScreenHeader(title: String, onBack: (() -> Unit)?, modifier: Modifier = Modifier, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        modifier.fillMaxWidth()
            .padding(horizontal = if (onBack == null) 24.dp else 16.dp, vertical = 12.dp)
            .heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        onBack?.let { CircleButton(PotionIcons.Back, "Back", it) }
        Text(title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 1, modifier = Modifier.weight(1f))
        actions()
    }
}

/** Etiqueta de grupo: mayúsculas, gris, pequeña ("FEEDBACK LOOP", "WORKFLOW"). */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(), modifier, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold,
        color = Potion.colors.muted, letterSpacing = 0.3.sp,
    )
}

/** Un grupo en una tarjeta de surface con esquinas de 20 dp, en vez de líneas divisorias. */
@Composable
fun GroupCard(modifier: Modifier = Modifier, padding: Boolean = true, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().clip(PotionShapes.lg).background(Potion.colors.surface)
            .then(if (padding) Modifier.padding(16.dp) else Modifier),
        verticalArrangement = Arrangement.spacedBy(12.dp), content = content,
    )
}

/** Tono de una píldora de estado. */
enum class Tone { Neutral, Ok, Info, Warn, Err }

/** Estado como píldora de texto (nunca un número suelto). */
@Composable
fun StatusPill(text: String, tone: Tone, modifier: Modifier = Modifier) {
    val c = Potion.colors
    val (bg, fg) = when (tone) {
        Tone.Neutral -> c.surface2 to c.fg
        Tone.Ok -> c.okBg to c.ok
        Tone.Info -> c.infoBg to c.info
        Tone.Warn -> c.warnBg to c.warn
        Tone.Err -> c.errBg to c.err
    }
    Pill(text, bg, fg, modifier)
}

@Composable
private fun Pill(text: String, bg: Color, fg: Color, modifier: Modifier) =
    Text(
        text, modifier.background(bg, PotionShapes.pill).padding(horizontal = 10.dp, vertical = 4.dp),
        style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = fg, maxLines = 1,
    )

/** Acción principal: píldora blanca a todo lo ancho, abajo. */
@Composable
fun BottomAction(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    PrimaryPill(text, onClick, modifier.padding(horizontal = 16.dp, vertical = 12.dp).fillMaxWidth().height(52.dp), enabled)
}
