package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.BoardGetPayload
import dev.potion.shared.protocol.BoardArchivedPayload
import dev.potion.shared.protocol.CardArchivePayload
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardCommentPayload
import dev.potion.shared.protocol.CardArenaDiscardPayload
import dev.potion.shared.protocol.CardArenaPromotePayload
import dev.potion.shared.protocol.CardArenaStartPayload
import dev.potion.shared.protocol.CardRerunGatePayload
import dev.potion.shared.protocol.CardCreatePayload
import dev.potion.shared.protocol.CardMovePayload
import dev.potion.shared.protocol.CardReviewPayload
import dev.potion.shared.protocol.EvidenceAttachPayload
import dev.potion.shared.protocol.EvidenceKind
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.VerdictSubmitPayload
import dev.potion.shared.protocol.VerdictValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/**
 * Las tarjetas de todos los proyectos. Se recargan al conectar y se actualizan con `board.changed`
 * (lo que cambia un agente aparece solo). Las reglas de movimiento las aplica el hub: un rechazo
 * llega como HubError con su código (`needs_pass`, `transition`…).
 */
class BoardRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _cards = MutableStateFlow<List<Card>>(emptyList())
    val cards: StateFlow<List<Card>> = _cards.asStateFlow()
    /** Solo las archivadas (vista «Archived»): el tablero no las lista. */
    private val _archived = MutableStateFlow<List<Card>>(emptyList())
    val archived: StateFlow<List<Card>> = _archived.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.BoardChanged) upsert(msg.card) }
        scope.onEachConnect(api) { refresh(); refreshArchived() }
    }

    suspend fun refresh() {
        _cards.value = api.call(Requests.BoardGet, BoardGetPayload())
    }

    suspend fun refreshArchived() {
        _archived.value = api.call(Requests.BoardArchived, BoardArchivedPayload())
    }

    /** Archiva una tarjeta en done (a mano): sale del tablero. */
    suspend fun archive(cardId: String): Card =
        api.call(Requests.CardArchive, CardArchivePayload(cardId)).also(::upsert)

    /** Desarchiva: vuelve a done. */
    suspend fun unarchive(cardId: String): Card =
        api.call(Requests.CardUnarchive, CardArchivePayload(cardId)).also(::upsert)

    suspend fun create(projectDir: String, title: String, body: String, feature: String?): Card =
        api.call(Requests.CardCreate, CardCreatePayload(projectDir, title, body, feature?.takeIf { it.isNotBlank() })).also(::upsert)

    suspend fun move(cardId: String, to: CardStatus, reason: String? = null): Card =
        api.call(Requests.CardMove, CardMovePayload(cardId, to, reason?.takeIf { it.isNotBlank() })).also(::upsert)

    suspend fun comment(cardId: String, text: String): Card =
        api.call(Requests.CardComment, CardCommentPayload(cardId, text)).also(::upsert)

    /** Adjunta un archivo del proyecto (ruta relativa a la tarjeta o absoluta) como evidencia. */
    /** Vuelve a correr un gate de la tarjeta; no la mueve (review exige todos). */
    suspend fun rerunGate(cardId: String, gate: String): Card =
        api.call(Requests.CardRerunGate, CardRerunGatePayload(cardId, gate)).also(::upsert)

    suspend fun attachEvidence(cardId: String, path: String, kind: EvidenceKind): Card =
        api.call(Requests.EvidenceAttach, EvidenceAttachPayload(cardId, path, kind)).also(::upsert)

    /** Desde la app el veredicto es tuyo: un PASS cuenta como "de otra sesión" y la tarjeta pasa a Verified. */
    suspend fun verdict(cardId: String, verdict: VerdictValue, reason: String, evidenceIds: List<String>): Card =
        api.call(Requests.VerdictSubmit, VerdictSubmitPayload(cardId, verdict, reason, evidenceIds)).also(::upsert)

    /** Pide a [personaId] que revise una tarjeta en Review: el hub lanza su sesión y registra su veredicto. */
    suspend fun review(cardId: String, personaId: String): SessionSummary = api.call(Requests.CardReview, CardReviewPayload(cardId, personaId))

    /** Arena (0031): [personaIds] (2 o 3) hacen la tarjeta a la vez, cada una en su worktree. */
    suspend fun arena(cardId: String, personaIds: List<String>): Card =
        api.call(Requests.CardArenaStart, CardArenaStartPayload(cardId, personaIds)).also(::upsert)

    /** Se queda con un intento: su sesión pasa a owner; los demás se paran y se borran. */
    suspend fun promote(cardId: String, attemptId: String): Card =
        api.call(Requests.CardArenaPromote, CardArenaPromotePayload(cardId, attemptId)).also(::upsert)

    suspend fun discardArena(cardId: String): Card =
        api.call(Requests.CardArenaDiscard, CardArenaDiscardPayload(cardId)).also(::upsert)

    private fun upsert(card: Card) {
        if (card.archivedAt != null) {
            _cards.update { list -> list.filter { it.id != card.id } }
            _archived.update { list ->
                if (list.any { it.id == card.id }) list.map { if (it.id == card.id) card else it } else list + card
            }
            return
        }
        _archived.update { list -> list.filter { it.id != card.id } }
        _cards.update { list ->
            if (list.any { it.id == card.id }) list.map { if (it.id == card.id) card else it } else list + card
        }
    }
}
