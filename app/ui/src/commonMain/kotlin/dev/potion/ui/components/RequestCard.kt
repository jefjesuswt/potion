package dev.potion.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Something the agent asks of you in the chat (a permission, questions, a plan to review): one card with the
 * same skeleton. While it [waiting] it has the warning border and is announced to screen readers.
 *
 * - [leading]: mascot or icon; [title] (in [titleColor]) with [subtitle] lines under it; [status] pill at the end.
 * - [content]: the body; [actions]: buttons, aligned to the right.
 */
@Composable
fun RequestCard(
    title: String,
    waiting: Boolean,
    modifier: Modifier = Modifier,
    titleColor: Color = Color.Unspecified,
    leading: (@Composable () -> Unit)? = null,
    subtitle: (@Composable ColumnScope.() -> Unit)? = null,
    status: (@Composable () -> Unit)? = null,
    actions: (@Composable RowScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit = {},
) {
    val c = Potion.colors
    val waitingMods = if (waiting) Modifier.border(1.dp, c.warnFill.copy(alpha = 0.5f), PotionShapes.lg).semantics { liveRegion = LiveRegionMode.Polite } else Modifier
    GroupCard(modifier.then(waitingMods)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            leading?.invoke()
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = titleColor)
                subtitle?.invoke(this)
            }
            status?.invoke()
        }
        content()
        if (actions != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically, content = actions)
        }
    }
}
