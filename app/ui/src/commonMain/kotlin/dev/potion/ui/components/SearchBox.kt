package dev.potion.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Caja de búsqueda con lupa y "borrar" (sidebar, navegación de ajustes). */
@Composable
fun SearchBox(query: String, onQuery: (String) -> Unit, description: String, modifier: Modifier = Modifier, placeholder: String = "Search") {
    val c = Potion.colors
    Row(
        modifier.background(c.surface2, PotionShapes.pill).padding(horizontal = 14.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(PotionIcons.Search, null, Modifier.size(16.dp), tint = c.muted)
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = c.muted)
            BasicTextField(
                query, onQuery, singleLine = true,
                textStyle = MaterialTheme.typography.bodyMedium.copy(color = c.fg), cursorBrush = SolidColor(c.fg),
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = description },
            )
        }
        if (query.isNotEmpty()) {
            Icon(PotionIcons.Close, "Clear search", Modifier.size(16.dp).clickable { onQuery("") }, tint = c.muted)
        }
    }
}
