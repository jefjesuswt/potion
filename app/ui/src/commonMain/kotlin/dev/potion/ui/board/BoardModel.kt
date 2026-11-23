package dev.potion.ui.board

import dev.potion.shared.protocol.Actor
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.PersonaSummary

// Lógica del tablero sin Compose (se prueba en UiLogicTest). Las reglas de movimiento son del hub.

enum class BoardFilter(val label: String) { All("All"), WithVerdict("With verdict"), Blocked("Blocked") }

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

/** Las siete columnas, siempre en orden, con las tarjetas del proyecto y filtro elegidos (las recientes arriba). */
fun boardColumns(cards: List<Card>, projectDir: String?, filter: BoardFilter): List<Pair<CardStatus, List<Card>>> {
    val shown = cards.filter { projectDir == null || it.projectDir == projectDir }.filter {
        when (filter) {
            BoardFilter.All -> true
            BoardFilter.WithVerdict -> it.verdicts.isNotEmpty()
            BoardFilter.Blocked -> it.status == CardStatus.Blocked
        }
    }
    return CardStatus.entries.map { s -> s to shown.filter { it.status == s }.sortedByDescending { it.updatedAt } }
}

fun projectsOf(cards: List<Card>): List<String> = cards.map { it.projectDir }.distinct().sorted()

fun projectName(dir: String): String = dir.trimEnd('/', '\\').substringAfterLast('/').substringAfterLast('\\').ifEmpty { dir }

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
enum class EvidenceView { Image, Text, Video, External }

fun evidenceView(fileName: String): EvidenceView = when (fileName.substringAfterLast('.', "").lowercase()) {
    "png", "jpg", "jpeg", "webp", "gif", "bmp" -> EvidenceView.Image
    "txt", "log", "md", "tsv", "csv", "json", "xml", "yaml", "yml", "diff", "patch" -> EvidenceView.Text
    "mp4", "webm", "mov", "mkv" -> EvidenceView.Video
    else -> EvidenceView.External
}
