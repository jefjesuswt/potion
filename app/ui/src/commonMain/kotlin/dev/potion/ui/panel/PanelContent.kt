package dev.potion.ui.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.PlanReviewRepository
import dev.potion.shared.protocol.PlanReview
import dev.potion.ui.plan.PlanReviewView
import dev.potion.ui.plan.PlanSummary
import dev.potion.ui.plan.actionsFor
import androidx.compose.runtime.remember
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.data.TerminalRepository
import dev.potion.shared.data.TranscriptRepository
import dev.potion.shared.data.WorkspaceRepository
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.transcript.Transcript
import dev.potion.ui.board.createCard
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Lo que el panel necesita del hub. */
class PanelDeps(
    val transcripts: TranscriptRepository,
    val workspace: WorkspaceRepository,
    val environments: EnvironmentRepository,
    val board: BoardRepository,
    val terminal: TerminalRepository,
    val plans: PlanReviewRepository,
    /** El navegador compartido del proyecto de la sesión (docs/decisions/0042). */
    val browser: (projectDir: String) -> BrowserRepository,
)

/** Lo que el panel muestra: una sesión, su conversación y las sesiones que lanzó. */
data class PanelSubject(
    val session: SessionSummary,
    val persona: PersonaSummary?,
    val transcript: Transcript,
    val children: List<SessionSummary>,
    val personas: List<PersonaSummary>,
    /** Salida de un gate abierta desde el chat (panel Terminal). */
    val gateLog: GateLog? = null,
    /** El plan de la sesión y si está abierto en la vista Agent (docs/features/plan-review.md). */
    val plan: PlanReview? = null,
    val planOpen: Boolean = false,
    val onPlanOpen: (Boolean) -> Unit = {},
)

@Composable
fun PanelBody(view: PanelView, subject: PanelSubject, deps: PanelDeps, onOpenSession: (String) -> Unit, modifier: Modifier = Modifier, compact: Boolean = false) {
    val refresh = finishedTurns(subject.transcript)
    val actions = LocalActions.current
    Box(modifier) {
        when (view) {
            PanelView.Agent -> {
                val plan = subject.plan
                if (subject.planOpen && plan != null) {
                    PlanReviewView(plan, remember(plan.id, actions) { deps.plans.actionsFor(plan.id, actions) }, onBack = { subject.onPlanOpen(false) })
                } else {
                    AgentScreenView(subject.session, subject.children, subject.personas, deps.transcripts, plan = { PlanSummary(plan) { subject.onPlanOpen(true) } })
                }
            }
            PanelView.Terminal -> TerminalView(deps.terminal, compact, subject.gateLog)
            PanelView.Diff -> DiffView(subject.session.id, deps.workspace, refresh)
            PanelView.Browser -> {
                val repo = remember(subject.session.projectDir) { deps.browser(subject.session.projectDir) }
                dev.potion.ui.browser.BrowserView(repo)
            }
            PanelView.Environment -> EnvironmentView(
                subject.session, subject.persona, subject.transcript.contextTokens, subject.children, subject.personas,
                deps.workspace, refresh, onOpenSession,
                health = { RepoHealthSection(subject.session.projectDir, deps.environments::health) { card -> actions.createCard(deps.board, card) } },
            )
        }
    }
}

/** Escritorio: columna derecha de 400 dp con título y cerrar (prototipo: `.rpanel`). */
@Composable
fun RightPanel(view: PanelView, subject: PanelSubject, deps: PanelDeps, onClose: () -> Unit, onOpenSession: (String) -> Unit) {
    Column(Modifier.fillMaxSize().padding(start = 16.dp, end = 8.dp, top = 8.dp)) {
        Row(Modifier.fillMaxWidth().height(40.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(view.label, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            IconButton(onClose) { Icon(PotionIcons.Close, "Close panel", Modifier.size(16.dp)) }
        }
        PanelBody(view, subject, deps, onOpenSession, Modifier.weight(1f).fillMaxWidth().padding(end = 8.dp))
    }
}

/** Móvil: las mismas vistas en una hoja inferior, con pestañas arriba. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PanelSheet(view: PanelView, subject: PanelSubject, deps: PanelDeps, onView: (PanelView) -> Unit, onDismiss: () -> Unit, onOpenSession: (String) -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Potion.colors.surface) {
        Column(Modifier.fillMaxWidth().fillMaxHeight(0.85f).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) {
            Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                PanelView.entries.forEach { v -> PanelTab(v, selected = v == view) { onView(v) } }
            }
            PanelBody(view, subject, deps, { onDismiss(); onOpenSession(it) }, Modifier.weight(1f).fillMaxWidth(), compact = true)
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.PanelTab(v: PanelView, selected: Boolean, onClick: () -> Unit) {
    val c = Potion.colors
    Column(
        Modifier.weight(1f)
            .clip(PotionShapes.sm)
            .background(if (selected) c.surface3 else androidx.compose.ui.graphics.Color.Transparent)
            .clickable(role = androidx.compose.ui.semantics.Role.Tab, onClick = onClick)
            .padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Icon(v.icon, null, Modifier.size(18.dp), tint = if (selected) c.fg else c.muted)
        Text(v.label, style = MaterialTheme.typography.labelSmall, color = if (selected) c.fg else c.muted, maxLines = 1)
    }
}

/** Iconos de vista para la barra superior (escritorio): solo icono, con tooltip; el activo, marcado. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PanelToggles(current: PanelView?, onToggle: (PanelView) -> Unit) {
    val c = Potion.colors
    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        PanelView.entries.forEach { v ->
            TooltipBox(TooltipDefaults.rememberTooltipPositionProvider(), { PlainTooltip { Text(v.label) } }, rememberTooltipState()) {
                IconButton(
                    { onToggle(v) },
                    modifier = Modifier.size(34.dp).then(if (v == current) Modifier.clip(PotionShapes.xs).background(c.surface3) else Modifier),
                ) { Icon(v.icon, v.label, Modifier.size(18.dp), tint = if (v == current) c.fg else c.muted) }
            }
        }
    }
}
