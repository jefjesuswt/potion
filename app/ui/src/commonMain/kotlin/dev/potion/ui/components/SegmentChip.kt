package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Opción de un grupo segmentado (prototipo: `.seg`): la elegida, en píldora del color primario. */
@Composable
fun SegmentChip(text: String, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Text(
        text,
        style = MaterialTheme.typography.labelMedium,
        color = if (selected) c.onPrimary else c.fg,
        modifier = Modifier
            .background(if (selected) c.primary else Color.Transparent, PotionShapes.pill)
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 5.dp),
    )
}
