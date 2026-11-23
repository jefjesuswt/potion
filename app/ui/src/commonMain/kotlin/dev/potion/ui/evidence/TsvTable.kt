package dev.potion.ui.evidence

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.VerdictValue
import dev.potion.ui.board.VerdictChip
import dev.potion.ui.board.tsvColumnWidths
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/**
 * Un `.tsv` (p. ej. `decisions.tsv`) como tabla (prototipo: desktop-evidencia): cabecera gris,
 * filas separadas por una línea, la primera columna en monoespaciada y PASS/FAIL/BLOCKED como chip.
 * Las columnas llenan el ancho y el texto se parte. Si no caben ni a su ancho mínimo (panel estrecho,
 * móvil), cada fila se ve como una ficha de «campo: valor».
 */
@Composable
fun TsvTable(rows: List<List<String>>, modifier: Modifier = Modifier) {
    if (rows.isEmpty()) {
        Text("Empty file.", modifier, color = Potion.colors.muted)
        return
    }
    BoxWithConstraints(modifier) {
        // ponytail: ancho "natural" estimado a ~8 dp por carácter más el relleno; medir el texto si se queda corto.
        val natural = rows.first().indices.map { i -> rows.maxOf { it[i].length } * 8f + 32f }
        val fitted = tsvColumnWidths(natural, maxWidth.value, MIN_COLUMN)
        if (fitted.sum() > maxWidth.value) {
            TsvRecords(rows)
            return@BoxWithConstraints
        }
        val widths = fitted.map { it.dp }
        val c = Potion.colors
        SelectionContainer {
            Column(
                Modifier.verticalScroll(rememberScrollState())
                    .clip(PotionShapes.lg).border(1.dp, c.border, PotionShapes.lg),
            ) {
                TsvRow(rows.first(), widths, header = true)
                rows.drop(1).forEach {
                    HorizontalDivider(Modifier.width(widths.fold(0.dp) { a, b -> a + b }), color = c.border)
                    TsvRow(it, widths, header = false)
                }
            }
        }
    }
}

private const val MIN_COLUMN = 96f

/** Cada fila como una ficha: el nombre de la columna arriba, en gris, y el valor debajo. */
@Composable
private fun TsvRecords(rows: List<List<String>>) {
    val c = Potion.colors
    val header = rows.first()
    SelectionContainer {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            rows.drop(1).forEach { row ->
                Column(
                    Modifier.fillMaxWidth().background(c.surface, PotionShapes.lg).border(1.dp, c.border, PotionShapes.lg).padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    row.forEachIndexed { i, cell ->
                        if (cell.isBlank()) return@forEachIndexed
                        Column {
                            Text(header[i], style = MaterialTheme.typography.labelSmall, color = c.muted)
                            Cell(cell, mono = i == 0)
                        }
                    }
                }
            }
        }
    }
}

/** Un valor: PASS/FAIL/BLOCKED como chip; si no, texto (monoespaciado en la primera columna). */
@Composable
private fun Cell(text: String, mono: Boolean, modifier: Modifier = Modifier) {
    val verdict = VerdictValue.entries.firstOrNull { it.name == text.trim() }
    if (verdict != null) {
        Row(modifier) { VerdictChip(verdict) }
    } else {
        Text(
            text, modifier, color = Potion.colors.fg,
            style = if (mono) MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()) else MaterialTheme.typography.bodyMedium,
        )
    }
}

@Composable
private fun TsvRow(cells: List<String>, widths: List<Dp>, header: Boolean) {
    val c = Potion.colors
    Row(Modifier.background(if (header) c.surface2 else c.surface)) {
        cells.forEachIndexed { i, cell ->
            val cellMod = Modifier.width(widths[i]).padding(horizontal = 14.dp, vertical = 10.dp)
            if (header) {
                Text(cell, cellMod, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium), color = c.muted)
            } else {
                Cell(cell, mono = i == 0, cellMod)
            }
        }
    }
}
