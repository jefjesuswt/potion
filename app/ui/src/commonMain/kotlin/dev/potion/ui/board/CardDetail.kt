package dev.potion.ui.board

import dev.potion.ui.components.folderName
import androidx.compose.foundation.layout.PaddingValues
import dev.potion.ui.components.IconTile
import dev.potion.ui.components.ListRow
import dev.potion.ui.components.InsetCard
import dev.potion.ui.components.MenuOption
import dev.potion.ui.components.ComposerMenu
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import dev.potion.shared.protocol.VerdictValue
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.Evidence
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Verdict
import dev.potion.ui.persona.roleLabel
import dev.potion.ui.components.BottomAction
import dev.potion.ui.components.CircleButton
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.StatusPill
import androidx.compose.ui.text.font.FontWeight
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily
import androidx.compose.ui.platform.testTag
import kotlin.time.Clock

/** Detalle de una tarjeta: en escritorio, cajón a la derecha del tablero; en el móvil, pantalla completa. */
@Composable
fun CardDetail(
    card: Card,
    personas: List<PersonaSummary>,
    onClose: () -> Unit,
    onMove: (CardStatus) -> Unit,
    /** Texto del comentario y las imágenes que menciona (se adjuntan como evidencia). */
    onComment: (String, List<String>) -> Unit,
    /** Archivos del proyecto para las menciones con @. */
    searchFiles: suspend (String) -> List<String>,
    onOpenEvidence: (Evidence) -> Unit,
    /** Pide a una persona que la revise (solo en Review): el hub lanza su sesión y registra su veredicto. */
    onReview: (PersonaSummary) -> Unit,
    /** Archiva (solo en done) y desarchiva (solo archivada): salen del tablero o vuelven a done. */
    onArchive: () -> Unit = {},
    onUnarchive: () -> Unit = {},
    /** Vuelve a correr un gate (nombre) sin el resto. */
    onRerunGate: (String) -> Unit = {},
    /** Convierte un fallo (veredicto FAIL o comentario) en una tarjeta de regla de capa 3. */
    onMakeRule: (String) -> Unit = {},
    /** Arena (0031): lanzarla con unas personas, quedarse con un intento, descartarla y abrir el chat de un intento. */
    arena: ArenaActions = ArenaActions(),
    modifier: Modifier = Modifier,
) {
    val c = Potion.colors
    val now = Clock.System.now().toEpochMilliseconds()
    Column(modifier.fillMaxSize().background(c.bg)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            CircleButton(PotionIcons.Back, "Close card", onClose)
            Text("${card.id.take(8)} · ${folderName(card.projectDir)}", Modifier.weight(1f).padding(horizontal = 12.dp), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1)
            StatusPill(card.status.label(), card.status.tone())
        }
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(card.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Row(verticalAlignment = Alignment.CenterVertically) { Assignees(card.assignees, personas) }
            card.blockedReason?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.warn) }
            if (card.body.isNotBlank()) Text(card.body, style = MaterialTheme.typography.bodyMedium)
            card.gateRun?.let { GateRunCard(it, onRerun = onRerunGate, failures = card.gateFailures) }
            GateHistory(card.gateHistory, card.gateRun, now)
            card.arena?.let { ArenaSection(it, personas, arena.onPromote, arena.onDiscard, arena.onOpenSession) }
            FeedbackLoopCard(card, personas)
            FeatureMapCard(card)
            EvidenceGrid(card.evidence, onOpenEvidence)
            if (card.archivedAt == null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MoveMenu(card.status, onMove)
                if (card.status == CardStatus.Review) ReviewMenu(reviewers(personas), onReview)
                if (canStartArena(card)) ArenaButton(personas, arena.onStart)
            }
            if (card.verdicts.isNotEmpty()) SectionTitle("Agent review") { card.verdicts.forEach { v -> VerdictRow(v, personas, now, onMakeRule.takeIf { v.verdict == VerdictValue.FAIL }) } }
            SectionTitle("Comments") {
                card.comments.forEach { cm -> Note("${actorName(cm.by, personas)} · ${ago(cm.createdAt, now)}", cm.text, onMakeRule) }
                CommentComposer(searchFiles, onComment)
            }
        }
        // Lo único que espera de ti: confirmar lo que otra sesión ya verificó.
        // En Review con PASS independiente de un agente también: pipeline.md estado 8.
        // Si el hub rechaza el done directo, el tablero enseña su motivo (estado 15).
        if (canMarkDone(card)) BottomAction("Mark done", { onMove(CardStatus.Done) }, Modifier.testTag("mark_done_btn"))
        // Archivo de tarjetas (estados 2 y 6): en done se archiva a mano; la archivada se desarchiva a done.
        if (card.archivedAt != null) BottomAction("Unarchive", onUnarchive, Modifier.testTag("unarchive_btn"))
        else if (card.status == CardStatus.Done) BottomAction("Archive", onArchive, Modifier.testTag("archive_btn"))
    }
}

/** El hub decide si el movimiento vale; si no, el tablero muestra por qué. */
@Composable
private fun ReviewMenu(reviewers: List<PersonaSummary>, onReview: (PersonaSummary) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        SecondaryPill("Ask for review…", { open = true })
        ComposerMenu(open, { open = false }) {
            reviewers.forEach { p -> MenuOption("${p.name} · ${roleLabel(p.role)}") { open = false; onReview(p) } }
        }
    }
}

@Composable
private fun MoveMenu(current: CardStatus, onMove: (CardStatus) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        SecondaryPill("Move to…", { open = true })
        ComposerMenu(open, { open = false }) {
            CardStatus.entries.filter { it != current }.forEach { s ->
                MenuOption(s.label(), trailingIcon = s.lockHint()?.let { PotionIcons.Lock }, trailingDescription = s.lockHint()) { open = false; onMove(s) }
            }
        }
    }
}

@Composable
private fun VerdictRow(v: Verdict, personas: List<PersonaSummary>, now: Long, onMakeRule: ((String) -> Unit)?) {
    val by = actorName(v.by, personas) + ((v.by as? dev.potion.shared.protocol.Actor.Session)?.let { " · ${it.sessionId}" } ?: "")
    InsetCard(color = Potion.colors.surface, padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp), spacing = 4.dp) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            VerdictChip(v.verdict)
            Text("$by · ${ago(v.createdAt, now)}", style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(v.reason, style = MaterialTheme.typography.bodyMedium)
        onMakeRule?.let { RuleLink { it(v.reason) } }
    }
}

@Composable
fun EvidenceRow(e: Evidence, personas: List<PersonaSummary>, now: Long, selected: Boolean = false, onClick: () -> Unit) {
    val c = Potion.colors
    ListRow(
        e.fileName, onClick, selected = selected, color = c.surface, shape = PotionShapes.md,
        onClickLabel = "Open ${e.fileName}", contentPadding = PaddingValues(8.dp),
        titleStyle = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
        subtitle = "${e.kind.name.lowercase()} · ${actorName(e.addedBy, personas)} · ${ago(e.addedAt, now)}",
        leading = { IconTile(evidenceIcon(e), background = c.surface) },
    )
}

fun evidenceIcon(e: Evidence): ImageVector = when (evidenceView(e.fileName)) {
    EvidenceView.Image -> PotionIcons.Image
    EvidenceView.Video -> PotionIcons.Video
    EvidenceView.Table, EvidenceView.Text, EvidenceView.External -> PotionIcons.File
}

@Composable
private fun Note(header: String, text: String, onMakeRule: (String) -> Unit) {
    InsetCard(color = Potion.colors.surface, padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)) {
        Text(header, style = MaterialTheme.typography.bodySmall, color = Potion.colors.muted)
        MarkdownText(text, style = MaterialTheme.typography.bodyMedium)
        RuleLink { onMakeRule(text) }
    }
}

/** "Turn into rule": que el fallo acabe en un check que rompe el build (SPEC §13), no en una nota. */
@Composable
private fun RuleLink(onClick: () -> Unit) {
    Text(
        "Turn into rule", Modifier.padding(top = 4.dp).clip(PotionShapes.xs).clickable(role = Role.Button, onClick = onClick),
        style = MaterialTheme.typography.labelSmall, color = Potion.colors.muted,
    )
}


