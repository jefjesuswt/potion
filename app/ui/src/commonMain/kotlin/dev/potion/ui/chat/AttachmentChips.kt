package dev.potion.ui.chat

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.AttachmentKind
import dev.potion.shared.protocol.formatAttachmentSize
import dev.potion.ui.components.IconAction
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/**
 * Banda de adjuntos sobre la fila del compositor: chips con miniatura/icono, progreso,
 * errores con reintento y avisos de límites (estados 18-20, 22-24).
 */
@Composable
fun AttachmentBand(
    state: AttachmentsState,
    nodeUnsupported: Boolean,
    modifier: Modifier = Modifier,
    reader: AttachmentReader = rememberAttachmentReader(),
) {
    val items = state.items
    val notice = state.notice
    if (items.isEmpty() && notice == null && !nodeUnsupported) return
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (items.isNotEmpty()) {
            Row(Modifier.horizontalScroll(rememberScrollState()).testTag("composer_attachments"), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items.forEachIndexed { n, item ->
                    AttachmentChip(
                        item = item,
                        tag = "composer_attachment_$n",
                        thumbnail = if (item.kind == AttachmentKind.Image) remember(item.uri) { reader.thumbnail(item.uri) } else null,
                        onRemove = { state.remove(item.key) },
                        onRetry = { state.retry(item.key) },
                    )
                }
            }
        }
        AttachmentNoticeRow(notice, nodeUnsupported, onDismiss = { state.dismissNotice() })
    }
}

@Composable
private fun AttachmentChip(item: DraftAttachment, tag: String, thumbnail: ImageBitmap?, onRemove: () -> Unit, onRetry: () -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.clip(PotionShapes.sm).background(c.surface2, PotionShapes.sm)
            .padding(horizontal = 10.dp, vertical = 8.dp).testTag(tag),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val thumb = thumbnail
            if (thumb != null) {
                Image(thumb, contentDescription = null, modifier = Modifier.size(32.dp).clip(PotionShapes.xs), contentScale = ContentScale.Crop)
            } else {
                Icon(if (item.kind == AttachmentKind.Image) PotionIcons.Image else PotionIcons.File, contentDescription = item.name, modifier = Modifier.size(32.dp), tint = c.muted)
            }
            Column(Modifier.widthIn(max = 280.dp)) {
                Text(item.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(formatAttachmentSize(item.size), style = MaterialTheme.typography.labelSmall, color = c.muted, maxLines = 1)
            }
            IconAction(PotionIcons.Close, "Remove", onRemove, size = 28.dp, modifier = Modifier.testTag("${tag}_remove"))
        }
        when {
            item.uploading -> LinearProgressIndicator(Modifier.padding(top = 6.dp).testTag("attach_uploading_${tag.substringAfterLast('_')}"))
            item.error != null -> Row(
                Modifier.padding(top = 4.dp).testTag("attach_error_${tag.substringAfterLast('_')}"),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Couldn't upload. ", style = MaterialTheme.typography.labelSmall, color = c.err)
                Text(
                    "Retry", style = MaterialTheme.typography.labelSmall, color = c.info,
                    modifier = Modifier.clip(PotionShapes.xs).clickable(role = Role.Button, onClickLabel = "Retry upload") { onRetry() }.padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
        }
    }
}

@Composable
private fun AttachmentNoticeRow(notice: AttachmentNotice?, nodeUnsupported: Boolean, onDismiss: () -> Unit) {
    val text = when {
        nodeUnsupported -> "Attachments aren't available on remote nodes"
        notice is AttachmentNotice.Limit -> notice.message
        notice is AttachmentNotice.UnsupportedType -> "Unsupported file type"
        else -> return
    }
    val tag = when {
        nodeUnsupported -> "attach_node_unsupported"
        notice is AttachmentNotice.Limit -> "attach_limit"
        else -> "attach_unsupported"
    }
    Row(
        Modifier.testTag(tag).clickable(role = Role.Button, onClickLabel = "Dismiss") { onDismiss() }
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(6.dp).clip(PotionShapes.pill).background(Potion.colors.warn))
        Text(text, style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted)
    }
}
