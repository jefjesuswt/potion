package dev.potion.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/**
 * Hoja inferior del móvil, abierta del todo y sobre surface. Con [title], lleva arriba su [SheetHeader]
 * (título y ✕); sin él, el contenido pone su propia cabecera (la misma que en el cajón de escritorio).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PotionSheet(onDismiss: () -> Unit, title: String? = null, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Potion.colors.surface) {
        // La hoja va en su propia ventana: sin esto, sus test tags no llegan a uiautomator (las pruebas en el emulador).
        Column(Modifier.exposeTestTags()) {
            title?.let { SheetHeader(it, onDismiss) }
            content()
        }
    }
}

/** Título de una hoja o un cajón con la ✕ a la derecha. */
@Composable
fun SheetHeader(title: String, onDismiss: () -> Unit, modifier: Modifier = Modifier, closeLabel: String = "Close") {
    Row(
        modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 12.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
        IconAction(PotionIcons.Close, closeLabel, onDismiss, size = 38.dp)
    }
}
