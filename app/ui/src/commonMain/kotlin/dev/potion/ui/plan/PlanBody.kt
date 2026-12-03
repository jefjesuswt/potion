package dev.potion.ui.plan

import dev.potion.ui.components.InsetCard
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PlanComment
import dev.potion.shared.protocol.PlanReview
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.PromptField
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Lectura: cada bloque; tocarlo lo elige y ofrece "Comment"; sus comentarios van debajo. */
@Composable
internal fun PlanBlocksBody(plan: PlanReview, doc: PlanDocState, text: String, actions: PlanActions) {
    val c = Potion.colors
    val blocks = splitPlanBlocks(text)
    blocks.forEachIndexed { i, block ->
        val mine = plan.comments.filter { it.version == doc.shown && it.block == i }
        val active = doc.selected == i || doc.commenting == i
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(
                Modifier.fillMaxWidth().clip(PotionShapes.xs).background(if (active) c.surface2 else c.surface.copy(alpha = 0f))
                    .testTag("plan_block_$i")
                    .clickable(role = Role.Button) { doc.selected = if (doc.selected == i) null else i }
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            ) { MarkdownText(block, style = MaterialTheme.typography.bodyMedium) }
            mine.forEach { CommentRow(it, showQuote = false, actions) }
            when {
                doc.commenting == i -> {} // la caja va fija abajo (PlanReviewView), sobre el teclado
                mine.isNotEmpty() -> Text(
                    "Add comment", style = MaterialTheme.typography.labelMedium, color = c.muted,
                    modifier = Modifier.padding(start = 26.dp).testTag("plan_comment_add_$i").clickable(role = Role.Button) { startComment(doc, i) }.padding(vertical = 4.dp),
                )
                doc.selected == i -> SecondaryPill("Comment", { startComment(doc, i) }, Modifier.padding(start = 8.dp).testTag("plan_comment_btn_$i"))
            }
        }
    }
    EarlierComments(plan.comments.filter { it.version != doc.shown }, actions)
}

private fun startComment(doc: PlanDocState, block: Int) {
    doc.commenting = block
    doc.selected = null
    doc.draft = TextFieldValue("")
}

/**
 * Caja de comentario, fija al pie del documento en vez de la barra de decisión: en el móvil, el
 * teclado tapaba sus botones si iba dentro del scroll. Cita el bloque para que se sepa a qué responde.
 */
@Composable
internal fun CommentBox(doc: PlanDocState, block: Int, quote: String, actions: PlanActions) {
    val send = {
        val t = doc.draft.text.trim()
        if (t.isNotEmpty()) {
            actions.comment(doc.shown, block, quote, t)
            doc.commenting = null
        }
    }
    val focus = remember { FocusRequester() }
    LaunchedEffect(block) { runCatching { focus.requestFocus() } }
    Column(Modifier.fillMaxWidth().padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(quote.lineSequence().first(), style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, maxLines = 1, modifier = Modifier.padding(horizontal = 4.dp))
        PromptField(doc.draft, { doc.draft = it }, "Comment on this block…", onEnter = send, tag = "plan_comment_field", textStyle = MaterialTheme.typography.bodyMedium, maxHeight = 140.dp, focusRequester = focus, sendOnImeEnter = true) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                SecondaryPill("Cancel", { doc.commenting = null })
                PrimaryPill("Comment", send, Modifier.testTag("plan_comment_send"))
            }
        }
    }
}

/** Un comentario: cursiva con raya lateral (ámbar sin enviar), como en escritorio. */
@Composable
internal fun CommentRow(comment: PlanComment, showQuote: Boolean, actions: PlanActions) {
    val c = Potion.colors
    Row(Modifier.padding(start = 12.dp).height(IntrinsicSize.Min).testTag("plan_comment_${comment.id}")) {
        Box(Modifier.width(2.dp).fillMaxHeight().background(if (comment.sent) c.border else c.warn))
        Column(Modifier.padding(start = 12.dp, top = 2.dp, bottom = 2.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (showQuote) Text(comment.quote, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(PotionIcons.Chat, null, Modifier.padding(top = 3.dp).size(14.dp), tint = if (comment.sent) c.muted else c.warn)
                Text(comment.text, style = MaterialTheme.typography.bodyMedium, fontStyle = FontStyle.Italic)
            }
            Row(Modifier.padding(start = 22.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(if (comment.sent) "Sent to the agent" else "Not sent yet", style = MaterialTheme.typography.bodySmall, color = c.muted)
                if (!comment.sent) Text(
                    "Delete", style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.testTag("plan_comment_delete_${comment.id}").clickable(role = Role.Button) { actions.deleteComment(comment.id) },
                )
            }
        }
    }
}

/** Comentarios de otras versiones, al final, bajo "From vN" y con su cita. */
@Composable
internal fun EarlierComments(comments: List<PlanComment>, actions: PlanActions) {
    comments.groupBy { it.version }.toSortedMap().forEach { (v, list) ->
        Text("From v$v", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = Potion.colors.muted, modifier = Modifier.padding(top = 10.dp))
        list.forEach { CommentRow(it, showQuote = true, actions) }
    }
}

/** Diff (`plan_diff`) entre la versión mostrada y la anterior, y los comentarios de la anterior. */
@Composable
internal fun PlanCompare(plan: PlanReview, doc: PlanDocState, previous: Int, actions: PlanActions) {
    val c = Potion.colors
    val old = doc.texts[previous]
    val new = doc.texts[doc.shown]
    if (old == null || new == null) {
        Text("Loading the plan…", style = MaterialTheme.typography.bodySmall, color = c.muted)
        return
    }
    val lines = planDiff(old, new)
    val added = lines.count { it.kind == PlanDiffKind.Added }
    val removed = lines.count { it.kind == PlanDiffKind.Removed }
    Text("v$previous → v${doc.shown}: ${lineCount(added)} added, $removed removed", style = MaterialTheme.typography.titleSmall)
    Column(Modifier.fillMaxWidth().testTag("plan_diff").border(1.dp, c.border, PotionShapes.sm).clip(PotionShapes.sm).padding(vertical = 6.dp)) {
        val mono = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily())
        lines.forEach { l ->
            val (sign, fg, bg) = when (l.kind) {
                PlanDiffKind.Added -> Triple("+", c.ok, c.okBg)
                PlanDiffKind.Removed -> Triple("-", c.err, c.errBg)
                PlanDiffKind.Same -> Triple(" ", c.fg, c.surface.copy(alpha = 0f))
            }
            Row(Modifier.fillMaxWidth().background(bg).padding(horizontal = 8.dp, vertical = 1.dp)) {
                Text(sign, style = mono, color = fg, modifier = Modifier.width(12.dp))
                Text(l.text.ifEmpty { " " }, style = mono, color = fg)
            }
        }
    }
    EarlierComments(plan.comments.filter { it.version == previous }, actions)
}

/** Editor (`plan_editor`): el markdown crudo; guardar crea una versión tuya. */
@Composable
internal fun PlanEditor(doc: PlanDocState, actions: PlanActions) {
    Text("Your edit becomes a new version. If you approve it, the agent follows your text.", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
    val save = {
        val t = doc.editor.text
        if (t.isNotBlank()) { actions.edit(t); doc.mode = PlanMode.Read }
    }
    val c = Potion.colors
    InsetCard(border = c.border) {
        BasicTextField(
            doc.editor, { doc.editor = it },
            textStyle = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily(), color = c.fg),
            cursorBrush = SolidColor(c.fg),
            modifier = Modifier.fillMaxWidth().heightIn(min = 216.dp).testTag("plan_editor"),
        )
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
        SecondaryPill("Cancel", { doc.mode = PlanMode.Read })
        PrimaryPill("Save as new version", save, Modifier.testTag("plan_edit_save"))
    }
}

/** «1 line», «3 lines» (#53). */
internal fun lineCount(n: Int): String = if (n == 1) "1 line" else "$n lines"
