package dev.potion.ui.board

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionSummary
import dev.potion.shared.protocol.VerdictValue

// Lógica del tablero sin Compose (se prueba en UiLogicTest). Las reglas de movimiento son del hub.

enum class BoardFilter(val label: String) { All("All"), WithVerdict("With verdict"), Blocked("Blocked"), Archived("Archived") }

fun CardStatus.label(): String = when (this) {
    CardStatus.Backlog -> "Backlog"
    CardStatus.Ready -> "Ready"
    CardStatus.InProgress -> "In progress"
    CardStatus.Review -> "Review"
    CardStatus.Verified -> "Verified"
    CardStatus.Done -> "Done"
    CardStatus.Blocked -> "Blocked"
}

/** Lo que pide el hub para entrar en la columna (se muestra con un candado). */
fun CardStatus.lockHint(): String? = when (this) {
    CardStatus.Verified -> "Needs a PASS from another session"
    CardStatus.Done -> "Needs your confirmation"
    else -> null
}

/**
 * Las columnas en orden, con las tarjetas del proyecto y filtro elegidos (las recientes arriba). Sin filtro
 * salen las siete; con filtro, solo las que tienen algo (columnas vacías solo estorban).
 */
fun boardColumns(cards: List<Card>, filter: BoardFilter): List<Pair<CardStatus, List<Card>>> {
    if (filter == BoardFilter.Archived) return emptyList()
    val shown = cards.filter {
        when (filter) {
            BoardFilter.All -> true
            BoardFilter.WithVerdict -> it.verdicts.isNotEmpty()
            BoardFilter.Blocked -> it.status == CardStatus.Blocked
        }
    }
    return CardStatus.entries.map { s -> s to shown.filter { it.status == s }.sortedByDescending { it.updatedAt } }
        .filter { filter == BoardFilter.All || it.second.isNotEmpty() }
}

fun projectsOf(cards: List<Card>): List<String> = cards.map { it.projectDir }.distinct().sorted()

fun actorName(a: Actor, personas: List<PersonaSummary>): String = when (a) {
    Actor.Human -> "You"
    is Actor.Session -> personas.firstOrNull { it.id == a.personaId }?.name ?: a.personaId
}

/** "now", "5 min ago", "3 h ago", "2 d ago". */
fun ago(ts: Long, now: Long): String {
    val min = (now - ts).coerceAtLeast(0) / 60_000
    return when {
        min < 1 -> "now"
        min < 60 -> "$min min ago"
        min < 60 * 24 -> "${min / 60} h ago"
        else -> "${min / (60 * 24)} d ago"
    }
}

/** Cómo se ve un archivo de evidencia en la app. */
enum class EvidenceView { Image, Table, Text, Video, External }

fun evidenceView(fileName: String): EvidenceView = when (fileName.substringAfterLast('.', "").lowercase()) {
    "png", "jpg", "jpeg", "webp", "gif", "bmp" -> EvidenceView.Image
    "tsv" -> EvidenceView.Table
    "txt", "log", "md", "csv", "json", "xml", "yaml", "yml", "diff", "patch" -> EvidenceView.Text
    "mp4", "webm", "mov", "mkv" -> EvidenceView.Video
    else -> EvidenceView.External
}

/** Filas de un `.tsv` (la primera es la cabecera). Las filas cortas se rellenan para que la tabla cuadre. */
fun parseTsv(text: String): List<List<String>> {
    val rows = text.lineSequence().filter { it.isNotBlank() }.map { it.split("\t") }.toList()
    val width = rows.maxOfOrNull { it.size } ?: 0
    return rows.map { it + List(width - it.size) { "" } }
}

/** Dar un veredicto tiene sentido mientras la tarjeta está en marcha (no en Backlog, Ready ni Done). */
fun CardStatus.takesVerdict(): Boolean = this !in setOf(CardStatus.Backlog, CardStatus.Ready, CardStatus.Done)

/** A quién pedir una revisión: revisores y verificadores; si no hay ninguno, cualquiera salvo el coordinador. */
fun reviewers(personas: List<PersonaSummary>): List<PersonaSummary> =
    personas.filter { it.role in setOf("revisor", "verificador") }.ifEmpty { personas.filter { it.role != "coordinador" } }

/** La sesión a la que pedir otra verificación: la que dio el último veredicto, si fue FAIL o BLOCKED. */
fun reverifyTarget(card: Card): Actor.Session? =
    card.verdicts.lastOrNull()?.takeIf { it.verdict != VerdictValue.PASS }?.by as? Actor.Session

/** El mensaje que recibe esa sesión: punteros, no contexto pegado (SPEC §6). */
fun reverifyMessage(card: Card): String =
    "Please verify card ${card.id} («${card.title}») again. Its evidence: " +
        card.evidence.joinToString { "${it.id} ${it.path}" }.ifEmpty { "none yet" } +
        ". Submit your verdict with verdict_submit."

/**
 * Anchos de las columnas de una tabla para llenar [available]. Cada columna arranca en su ancho
 * natural, con tope [minCol]; lo que sobra va primero a las que no llegan a su ancho natural (en
 * proporción a lo que les falta). Si sobra aún más, todo se escala a lo ancho. Si no cabe ni al
 * mínimo, se devuelve el mínimo (y la tabla hace scroll).
 */
fun tsvColumnWidths(natural: List<Float>, available: Float, minCol: Float): List<Float> {
    val start = natural.map { minOf(it, minCol) }
    val extra = available - start.sum()
    if (extra <= 0f) return start
    val need = natural.zip(start) { n, s -> n - s }
    val needSum = need.sum()
    if (extra <= needSum) return start.zip(need) { s, d -> s + extra * d / needSum }
    return natural.map { it * available / natural.sum() }
}

/** Cuántas columnas del tablero van por fila y con qué ancho (dp), para que quepan sin scroll horizontal. */
data class BoardGrid(val perRow: Int, val width: Float)

/** Worker al que escribir desde el detalle (feature steer-desde-la-tarjeta, estados 1-4):
 * solo en curso, con owner y sesión viva. Sin owner, con la sesión parada o fuera de curso
 * no hay campo (GPUI `steer_target`). */
fun steerTarget(card: Card, sessions: List<SessionSummary>): SessionSummary? {
    if (card.status != CardStatus.InProgress) return null
    val owner = card.ownerSessionId ?: return null
    return sessions.firstOrNull { it.id == owner && it.state.isLive }
}

fun boardGrid(available: Float, count: Int, minCol: Float, gap: Float, maxCol: Float = Float.MAX_VALUE): BoardGrid {
    val perRow = ((available + gap) / (minCol + gap)).toInt().coerceIn(1, count.coerceAtLeast(1))
    // Con pocas columnas (p. ej. filtrando) no se estiran a todo el ancho: se quedan en [maxCol] a la izquierda.
    return BoardGrid(perRow, ((available - gap * (perRow - 1)) / perRow).coerceAtMost(maxCol))
}
