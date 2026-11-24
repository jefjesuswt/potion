package dev.potion.ui.board

import dev.potion.ui.components.rememberPaneWidth
import dev.potion.ui.components.ResizablePane
import dev.potion.ui.components.HandleSide
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.data.BoardRepository
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.EvidenceKind
import dev.potion.shared.data.EvidenceRepository
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SendMode
import dev.potion.ui.app.BackHandlerCompat
import dev.potion.ui.components.LocalActions
import dev.potion.ui.evidence.EvidenceViewer

/** Lo que el tablero lee y escribe. [sessions] sirve para pedir otra verificación a quien dio el veredicto. */
class BoardDeps(val board: BoardRepository, val evidence: EvidenceRepository, val sessions: SessionRepository, val environments: EnvironmentRepository)

/**
 * Tablero → detalle de tarjeta → visor de evidencia. En escritorio el detalle es un cajón a la
 * derecha; en el móvil, cada paso ocupa la pantalla y "atrás" vuelve al anterior.
 */
@Composable
fun BoardRoute(deps: BoardDeps, personas: List<PersonaSummary>, extraProjects: List<String>, wide: Boolean, onBack: (() -> Unit)?, onOpenSession: (String) -> Unit = {}) {
    val actions = LocalActions.current
    val cards by deps.board.cards.collectAsState()
    val sessions by deps.sessions.sessions.collectAsState()
    var query by remember { mutableStateOf(BoardQuery()) }
    var openId by remember { mutableStateOf<String?>(null) }
    var evidenceId by remember { mutableStateOf<String?>(null) }
    var rejection by remember { mutableStateOf<MoveRejection?>(null) }
    var creating by remember { mutableStateOf(false) }
    var blocking by remember { mutableStateOf<Card?>(null) }
    val open = cards.firstOrNull { it.id == openId }

    fun move(card: Card, to: CardStatus, reason: String? = null) {
        if (to == CardStatus.Blocked && reason == null) {
            blocking = card
            return
        }
        rejection = null
        actions.run {
            try {
                deps.board.move(card.id, to, reason)
            } catch (e: HubError) {
                rejection = MoveRejection(card.title, to, e.code, e.message)
            }
        }
    }

    if (open != null && evidenceId != null) {
        BackHandlerCompat { evidenceId = null }
        EvidenceViewer(
            open, evidenceId!!, personas, deps.evidence, wide,
            onSelect = { evidenceId = it }, onBack = { evidenceId = null },
            onVerdict = { v, reason, evId -> actions.run { deps.board.verdict(open.id, v, reason, listOf(evId)) } },
            onReverify = { s ->
                actions.run {
                    deps.sessions.send(s.sessionId, reverifyMessage(open), SendMode.Queue)
                    actions.notify("Asked ${actorName(s, personas)} to verify «${open.title}» again.")
                }
            },
        )
        return
    }
    val detail = @Composable { card: Card, mod: Modifier ->
        CardDetail(
            card, personas,
            onClose = { openId = null },
            onMove = { move(card, it) },
            onComment = { text, images ->
                actions.run {
                    images.forEach { deps.board.attachEvidence(card.id, it, EvidenceKind.Screenshot) }
                    deps.board.comment(card.id, text)
                }
            },
            searchFiles = { q -> deps.environments.files(card.projectDir, q) },
            onOpenEvidence = { evidenceId = it.id },
            onReview = { p ->
                actions.run {
                    deps.board.review(card.id, p.id)
                    actions.notify("${p.name} is reviewing «${card.title}». The verdict lands on the card.")
                }
            },
            onRerunGate = { g -> actions.run { deps.board.rerunGate(card.id, g) } },
            onMakeRule = { text -> actions.createCard(deps.board, ruleCard(card, text)) },
            arena = ArenaActions(
                onStart = { ids -> actions.run { deps.board.arena(card.id, ids) } },
                onPromote = { a -> actions.run { deps.board.promote(card.id, a.id) } },
                onDiscard = { actions.run { deps.board.discardArena(card.id) } },
                onOpenSession = onOpenSession,
            ),
            modifier = mod,
        )
    }
    if (!wide && open != null) {
        BackHandlerCompat { openId = null }
        detail(open, Modifier)
    } else {
        val detailWidth = rememberPaneWidth(420.dp)
        Row(Modifier.fillMaxSize()) {
            BoardScreen(
                cards, personas, query, { query = it },
                rejection, { rejection = null },
                openId, { openId = it.id; rejection = null }, { creating = true }, ::move, onBack, wide,
                Modifier.weight(1f), BoardLive(sessions, onOpenSession),
            )
            if (open != null) ResizablePane(detailWidth, HandleSide.Start, max = 720.dp) { detail(open, Modifier) }
        }
    }

    if (creating) {
        NewCardDialog(
            (projectsOf(cards) + extraProjects).distinct(), query.projectDir,
            onCreate = { n ->
                creating = false
                actions.run { openId = deps.board.create(n.projectDir, n.title, n.body, n.feature).id }
            },
            onDismiss = { creating = false },
        )
    }
    blocking?.let { card ->
        ReasonDialog(
            "Block «${card.title}»", "Why is it blocked?", "Block",
            onConfirm = { blocking = null; move(card, CardStatus.Blocked, it) }, onDismiss = { blocking = null },
        )
    }
}
