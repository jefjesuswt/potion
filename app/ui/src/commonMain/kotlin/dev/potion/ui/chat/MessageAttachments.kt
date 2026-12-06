package dev.potion.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.AttachmentInfo
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.shared.protocol.formatAttachmentSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Chips de adjuntos de un mensaje ya enviado (estados 21, 26, 29): nombre y tamaño, con icono.
 * Sin miniatura: tras un replay el archivo local ya no está (feature map, estado 26).
 */
@Composable
fun MessageAttachments(attachments: List<AttachmentInfo>, modifier: Modifier = Modifier) {
    if (attachments.isEmpty()) return
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        attachments.forEachIndexed { n, a ->
            Row(
                Modifier.testTag("message_attachment_$n")
                    .clip(PotionShapes.sm).background(Potion.colors.surface2, PotionShapes.sm)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    if (a.kind == AttachmentKind.Image) PotionIcons.Image else PotionIcons.File,
                    contentDescription = null, tint = Potion.colors.muted,
                )
                Text(
                    a.name, style = MaterialTheme.typography.bodySmall,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                )
                Text(formatAttachmentSize(a.size), style = MaterialTheme.typography.labelSmall, color = Potion.colors.muted)
            }
        }
    }
}
