package dev.potion.ui.plan

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.PlanReviewRepository
import dev.potion.shared.protocol.PlanReview
import dev.potion.shared.protocol.PlanStatus
import dev.potion.ui.components.ActionRunner
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SegmentChip
import dev.potion.ui.theme.Potion

/** Lo que el documento pide fuera: leer versiones y las órdenes al hub. Así se prueba sin hub. */
class PlanActions(
    val loadVersion: suspend (version: Int) -> String,
    val comment: (version: Int, block: Int, quote: String, text: String) -> Unit,
    val deleteComment: (commentId: String) -> Unit,
    val edit: (text: String) -> Unit,
    val approve: () -> Unit,
    val requestChanges: () -> Unit,
)

/** Las órdenes de un plan sobre el repositorio; los errores van al snackbar. [onApproved], tras aprobarlo bien. */
fun PlanReviewRepository.actionsFor(planId: String, runner: ActionRunner, onApproved: (PlanReview) -> Unit = {}) = PlanActions(
    loadVersion = { v -> version(planId, v).text },
    comment = { v, b, q, t -> runner.run { comment(planId, v, b, q, t) } },
    deleteComment = { id -> runner.run { deleteComment(planId, id) } },
    edit = { t -> runner.run { edit(planId, t) } },
    approve = { runner.run { onApproved(approve(planId)) } },
    requestChanges = { runner.run { requestChanges(planId) } },
)

enum class PlanMode { Read, Compare, Edit }

/** Qué se ve y qué se está escribiendo en el documento. */
class PlanDocState(latest: Int) {
    var shown by mutableStateOf(latest)
    var mode by mutableStateOf(PlanMode.Read)
    /** Bloque tocado: muestra "Comment" debajo (en el móvil no hay hover). */
    var selected by mutableStateOf<Int?>(null)
    var commenting by mutableStateOf<Int?>(null)
    var draft by mutableStateOf(TextFieldValue(""))
    var editor by mutableStateOf(TextFieldValue(""))
    val texts = mutableStateMapOf<Int, String>()
}

/**
 * El plan como documento (`plan_doc`), en la vista Agent del panel: en el móvil, dentro de la hoja
 * inferior. Comentarios bajo su bloque, versiones, diff, editor y la decisión fija abajo.
 */
@Composable
fun PlanReviewView(plan: PlanReview, actions: PlanActions, onBack: () -> Unit, modifier: Modifier = Modifier) {
    val c = Potion.colors
    val versions = plan.versions.map { it.version }
    val latest = versions.lastOrNull() ?: 1
    val doc = remember(plan.id) { PlanDocState(latest) }
    // Llega una versión nueva: se muestra esa.
    LaunchedEffect(latest) { doc.shown = latest; doc.mode = PlanMode.Read; doc.selected = null; doc.commenting = null }
    val previous = versions.filter { it < doc.shown }.maxOrNull()
    LaunchedEffect(plan.id, doc.shown, previous) {
        for (v in listOfNotNull(doc.shown, previous)) if (v !in doc.texts) runCatching { actions.loadVersion(v) }.onSuccess { doc.texts[v] = it }
    }
    val text = doc.texts[doc.shown]

    Column(modifier.fillMaxSize().testTag("plan_doc")) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("‹ Agent", style = MaterialTheme.typography.labelLarge, modifier = Modifier.testTag("plan_back").clickable(role = Role.Button, onClick = onBack).padding(vertical = 6.dp))
            Spacer(Modifier.weight(1f))
            PlanStatusPill(plan)
        }
        if (text != null && !startsWithHeading(text)) Text(plan.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("Versions", style = MaterialTheme.typography.labelSmall, color = c.muted)
            versions.forEach { v -> SegmentChip("v$v", v == doc.shown) { doc.shown = v; doc.selected = null; doc.commenting = null; if (doc.mode == PlanMode.Edit) doc.mode = PlanMode.Read } }
            Spacer(Modifier.width(8.dp))
            if (previous != null) SegmentChip("Compare with v$previous", doc.mode == PlanMode.Compare) { doc.mode = if (doc.mode == PlanMode.Compare) PlanMode.Read else PlanMode.Compare }
            if (plan.status != PlanStatus.Approved) SegmentChip("Edit", doc.mode == PlanMode.Edit) {
                if (doc.mode == PlanMode.Edit) doc.mode = PlanMode.Read else { doc.editor = TextFieldValue(text.orEmpty()); doc.mode = PlanMode.Edit }
            }
        }
        HorizontalDivider(color = c.border)
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            when {
                text == null -> Text("Loading the plan…", style = MaterialTheme.typography.bodySmall, color = c.muted)
                doc.mode == PlanMode.Compare && previous != null -> PlanCompare(plan, doc, previous, actions)
                doc.mode == PlanMode.Edit -> PlanEditor(doc, actions)
                else -> PlanBlocksBody(plan, doc, text, actions)
            }
        }
        // Al pie: la caja de comentario mientras comentas (sobre el teclado en el móvil) o la decisión.
        val commenting = doc.commenting
        if (commenting != null && text != null) {
            HorizontalDivider(color = c.border)
            CommentBox(doc, commenting, splitPlanBlocks(text).getOrElse(commenting) { "" }, actions)
        } else if (doc.mode != PlanMode.Edit) {
            HorizontalDivider(color = c.border)
            DecisionBar(plan, doc.shown, latest, actions)
        }
    }
}

@Composable
private fun DecisionBar(plan: PlanReview, shown: Int, latest: Int, actions: PlanActions) {
    val c = Potion.colors
    val unsent = plan.comments.count { !it.sent }
    val hint = when {
        !plan.awaiting -> "The agent is not waiting for an answer on this plan."
        shown != latest -> "You are reading v$shown. Approving uses the latest version (v$latest)."
        else -> "Request changes sends each commented block, quoted, with your comment."
    }
    Column(Modifier.fillMaxWidth().padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(hint, style = MaterialTheme.typography.bodySmall, color = c.muted)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SecondaryPill(if (unsent > 0) "Request changes ($unsent)" else "Request changes", actions.requestChanges, Modifier.weight(1f).testTag("plan_request_changes"), enabled = plan.awaiting)
            PrimaryPill("Approve", actions.approve, Modifier.weight(1f).testTag("plan_approve"), enabled = plan.awaiting)
        }
    }
}
