package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Pie del sidebar (prototipo: Tablero, Permisos, Evals…). Por ahora, el tablero. */
@Composable
fun SidebarFooter(boardSelected: Boolean, waitingForYou: Int, onBoard: () -> Unit) {
    val c = Potion.colors
    Column {
        HorizontalDivider(color = c.border)
        Row(
            Modifier.fillMaxWidth().padding(8.dp)
                .background(if (boardSelected) c.surface3 else Color.Transparent, PotionShapes.sm)
                .clickable(role = Role.Button, onClick = onBoard)
                .padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(PotionIcons.Board, null, Modifier.size(18.dp), tint = c.fg)
            Text("Board", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            if (waitingForYou > 0) {
                Text(
                    "$waitingForYou to confirm", style = MaterialTheme.typography.labelSmall, color = c.ok,
                    modifier = Modifier.background(c.okBg, PotionShapes.pill).padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
        }
    }
}
