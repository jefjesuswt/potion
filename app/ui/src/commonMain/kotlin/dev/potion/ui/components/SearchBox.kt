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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Caja de una línea en píldora: con lupa y "borrar" es la búsqueda (sidebar, ajustes); sin ellas
 * ([icon] / [clearable] = false), un campo suelto (la dirección del navegador). Con [onGo], Intro lo envía.
 */
@Composable
fun SearchBox(
    query: String,
    onQuery: (String) -> Unit,
    description: String?,
    modifier: Modifier = Modifier,
    placeholder: String = "Search",
    icon: Boolean = true,
    clearable: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
    onGo: (() -> Unit)? = null,
) {
    val c = Potion.colors
    Row(
        modifier.background(c.surface2, PotionShapes.pill).padding(horizontal = 14.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (icon) Icon(PotionIcons.Search, null, Modifier.size(16.dp), tint = c.muted)
        Box(Modifier.weight(1f)) {
            if (query.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = c.muted)
            BasicTextField(
                query, onQuery, singleLine = true,
                textStyle = MaterialTheme.typography.bodyMedium.copy(color = c.fg), cursorBrush = SolidColor(c.fg),
                keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = if (onGo != null) ImeAction.Go else ImeAction.Default),
                keyboardActions = KeyboardActions(onGo = { onGo?.invoke() }),
                modifier = Modifier.fillMaxWidth().then(if (description != null) Modifier.semantics { contentDescription = description } else Modifier),
            )
        }
        if (clearable && query.isNotEmpty()) {
            Icon(PotionIcons.Close, "Clear search", Modifier.size(16.dp).clickable { onQuery("") }, tint = c.muted)
        }
    }
}
