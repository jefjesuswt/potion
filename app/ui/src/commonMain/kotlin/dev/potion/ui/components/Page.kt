package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Página de una sección del pie del sidebar (Permissions, Evals, Skills & MCP, Settings): cabecera con
 * título y, en el móvil, "atrás"; el contenido va en una columna centrada y con scroll.
 */
@Composable
fun Page(title: String, subtitle: String, onBack: (() -> Unit)?, content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    Column(Modifier.fillMaxSize().background(c.surface)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            onBack?.let { IconButton(it) { Icon(PotionIcons.Back, "Back", Modifier.size(20.dp)) } }
            Column(Modifier.padding(start = if (onBack == null) 8.dp else 0.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = c.muted)
            }
        }
        HorizontalDivider(color = c.border)
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 760.dp).fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(24.dp), content = content)
        }
    }
}

/**
 * Un bloque de ajustes, como en el panel de configuración de Claude: título, explicación opcional y
 * filas separadas por una línea, sin caja alrededor.
 */
@Composable
fun PageSection(title: String, description: String? = null, content: @Composable ColumnScope.() -> Unit) {
    val c = Potion.colors
    Column {
        Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        description?.let { Text(it, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall, color = c.muted) }
        Column(Modifier.fillMaxWidth().padding(top = 4.dp), content = content)
    }
}

/** Una fila de ajuste: etiqueta en negrita y explicación a la izquierda, el valor o control a la derecha. */
@Composable
fun SettingRow(label: String, detail: String? = null, first: Boolean = false, trailing: @Composable RowScope.() -> Unit = {}) {
    val c = Potion.colors
    if (!first) HorizontalDivider(color = c.border)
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

/** Un interruptor de solo lectura. */
@Composable
fun SettingSwitch(checked: Boolean) {
    val c = Potion.colors
    Switch(
        checked, onCheckedChange = null, enabled = false, modifier = Modifier.semantics { stateDescription = if (checked) "On" else "Off" },
        colors = SwitchDefaults.colors(
            disabledCheckedTrackColor = c.fg.copy(alpha = 0.5f), disabledCheckedThumbColor = c.surface,
            disabledUncheckedTrackColor = c.surface3, disabledUncheckedThumbColor = c.muted, disabledUncheckedBorderColor = c.border,
        ),
    )
}

/** Opciones en segmentos (p. ej. el tema), de solo lectura. */
@Composable
fun SettingChoices(options: List<String>, selected: String) {
    val c = Potion.colors
    Row(Modifier.background(c.surface3, PotionShapes.sm).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        options.forEach { o ->
            val on = o == selected
            Text(
                o, style = MaterialTheme.typography.labelMedium, color = if (on) c.fg else c.muted,
                modifier = Modifier.then(if (on) Modifier.background(c.surface, PotionShapes.xs) else Modifier).padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
    }
}

/** Etiqueta "Soon" para lo que ya tiene sitio en la UI pero aún no funciona. */
@Composable
fun SoonTag() {
    val c = Potion.colors
    Text(
        "Soon", style = MaterialTheme.typography.labelSmall, color = c.info,
        modifier = Modifier.background(c.infoBg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** Un chip de estado pequeño (ok/aviso/neutro). */
@Composable
fun StatusTag(text: String, ok: Boolean) {
    val c = Potion.colors
    Text(
        text, style = MaterialTheme.typography.labelSmall, color = if (ok) c.ok else c.muted,
        modifier = Modifier.background(if (ok) c.okBg else c.surface3, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}
