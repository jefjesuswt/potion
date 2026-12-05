package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Página de una sección (Permissions, Evals, Skills & MCP, Settings): cabecera con atrás redondo y título
 * grande; el contenido va en una columna centrada y con scroll, sobre el fondo.
 */
@Composable
fun Page(title: String, subtitle: String, onBack: (() -> Unit)?, content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    val pad = if (onBack == null) 24.dp else 16.dp
    Column(Modifier.fillMaxSize().background(c.bg)) {
        ScreenHeader(title, onBack)
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(start = pad, end = pad, top = 4.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Text(subtitle, Modifier.padding(horizontal = 4.dp), style = MaterialTheme.typography.bodyMedium, color = c.muted)
                content()
            }
        }
    }
}

/** Un bloque de ajustes: etiqueta en mayúsculas, explicación opcional y las filas en una tarjeta. */
@Composable
fun PageSection(title: String, description: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionLabel(title, Modifier.padding(start = 4.dp))
        description?.let { Text(it, Modifier.padding(horizontal = 4.dp), style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted) }
        GroupCard(padding = false) { Column(Modifier.padding(horizontal = 16.dp, vertical = 2.dp), content = content) }
    }
}

/** Una fila de ajuste: etiqueta en negrita y explicación a la izquierda, el valor o control a la derecha. */
@Composable
fun SettingRow(label: String, detail: String? = null, trailing: @Composable RowScope.() -> Unit = {}) {
    val c = Potion.colors
    Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
            detail?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted) }
        }
        trailing()
    }
}

/** Valor de solo lectura a la derecha de una fila. */
@Composable
fun SettingValue(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
}

/** Un desplegable de solo lectura (aún no se edita desde la app): muestra el valor como en un select. */
@Composable
fun SettingSelect(value: String) {
    val c = Potion.colors
    Row(
        Modifier.border(1.dp, c.border, PotionShapes.xs).padding(start = 10.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(value, style = MaterialTheme.typography.bodySmall, color = c.fg)
        Icon(PotionIcons.ChevronDown, null, Modifier.size(12.dp), tint = c.muted)
    }
}

/** Un interruptor (interactivo si recibe [onCheckedChange]; si es null, de solo lectura). */
@Composable
fun SettingSwitch(
    checked: Boolean,
    onCheckedChange: ((Boolean) -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    val interactive = onCheckedChange != null
    Switch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        enabled = interactive,
        modifier = modifier.semantics { stateDescription = if (checked) "On" else "Off" },
        colors = SwitchDefaults.colors(
            checkedTrackColor = c.primary, checkedThumbColor = c.onPrimary,
            uncheckedTrackColor = c.surface3, uncheckedThumbColor = c.muted, uncheckedBorderColor = c.border,
            disabledCheckedTrackColor = c.fg.copy(alpha = 0.5f), disabledCheckedThumbColor = c.surface,
            disabledUncheckedTrackColor = c.surface3, disabledUncheckedThumbColor = c.muted, disabledUncheckedBorderColor = c.border,
        ),
    )
}

/** Opciones en segmentos (p. ej. el tema). Sin [onSelect], es de solo lectura. */
@Composable
fun SettingChoices(
    options: List<String>,
    selected: String,
    onSelect: ((String) -> Unit)? = null,
    tagPrefix: String? = null,
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    Row(modifier.background(c.surface3, PotionShapes.sm).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        options.forEach { o ->
            val on = o == selected
            Text(
                o, style = MaterialTheme.typography.labelMedium, color = if (on) c.fg else c.muted,
                modifier = Modifier
                    .then(if (tagPrefix != null) Modifier.testTag("${tagPrefix}_${o.lowercase()}") else Modifier)
                    .clip(PotionShapes.xs)
                    .then(if (on) Modifier.background(c.surface, PotionShapes.xs) else Modifier)
                    .then(if (onSelect != null) Modifier.clickable(role = Role.RadioButton) { onSelect(o) } else Modifier)
                    .semantics { this.selected = on }
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
    }
}

/** Etiqueta "Soon" para lo que ya tiene sitio en la UI pero aún no funciona. */
@Composable
fun SoonTag() = StatusPill("Soon", Tone.Info)

/** Un chip de estado pequeño (ok/neutro). */
@Composable
fun StatusTag(text: String, ok: Boolean) = StatusPill(text, if (ok) Tone.Ok else Tone.Neutral)
