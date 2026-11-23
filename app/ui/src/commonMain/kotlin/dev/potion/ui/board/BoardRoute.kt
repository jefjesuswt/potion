package dev.potion.ui.board

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.VerticalDivider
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
import dev.potion.shared.data.EvidenceRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.app.BackHandlerCompat
import dev.potion.ui.components.LocalActions
import dev.potion.ui.evidence.EvidenceViewer
import dev.potion.ui.theme.Potion

/** Lo que el tablero lee y escribe. */
class BoardDeps(val board: BoardRepository, val evidence: EvidenceRepository)

/**
 * Tablero → detalle de tarjeta → visor de evidencia. En escritorio el detalle es un cajón a la
 * derecha; en el móvil, cada paso ocupa la pantalla y "atrás" vuelve al anterior.
 */
@Composable
fun BoardRoute(deps: BoardDeps, personas: List<PersonaSummary>, extraProjects: List<String>, wide: Boolean, onBack: (() -> Unit)?) {
    val actions = LocalActions.current
    val cards by deps.board.cards.collectAsState()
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
        EvidenceViewer(open, evidenceId!!, personas, deps.evidence, wide, onSelect = { evidenceId = it }, onBack = { evidenceId = null })
        return
    }
    val detail = @Composable { card: Card, mod: Modifier ->
        CardDetail(
            card, personas,
            onClose = { openId = null },
            onMove = { move(card, it) },
            onComment = { text -> actions.run { deps.board.comment(card.id, text) } },
            onOpenEvidence = { evidenceId = it.id },
            modifier = mod,
        )
    }
    if (!wide && open != null) {
        BackHandlerCompat { openId = null }
        detail(open, Modifier)
    } else {
        Row(Modifier.fillMaxSize()) {
            BoardScreen(
                cards, personas, query, { query = it },
                rejection, { rejection = null },
                openId, { openId = it.id; rejection = null }, { creating = true }, onBack,
                Modifier.weight(1f),
            )
            if (open != null) {
                VerticalDivider(color = Potion.colors.border)
                Box(Modifier.width(420.dp).fillMaxHeight()) { detail(open, Modifier) }
            }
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
        BlockReasonDialog(card.title, onBlock = { blocking = null; move(card, CardStatus.Blocked, it) }, onDismiss = { blocking = null })
    }
}
