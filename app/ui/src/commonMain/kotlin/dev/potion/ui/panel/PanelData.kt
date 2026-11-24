package dev.potion.ui.panel

import dev.potion.shared.transcript.Transcript
import dev.potion.shared.transcript.TranscriptItem

/** Un comando de terminal que lanzó el agente, con lo que devolvió. */
/** La salida de un gate abierta desde el chat: va arriba del panel Terminal. */
data class GateLog(val title: String, val output: String)

data class TerminalEntry(val key: String, val command: String, val output: String?, val isError: Boolean) {
    val running: Boolean get() = output == null
}

/** Los Bash de la conversación, en orden. El resumen del hub viene como "Bash · comando". */
fun terminalEntries(t: Transcript): List<TerminalEntry> =
    t.items.filterIsInstance<TranscriptItem.Tool>().filter { it.name == "Bash" }.map {
        TerminalEntry(it.key, it.summary.removePrefix("Bash · "), it.output ?: it.result, it.isError)
    }

/** Lo que el agente está haciendo ahora: la última herramienta sin resultado, si la hay. */
fun currentTool(t: Transcript): TranscriptItem.Tool? =
    t.items.lastOrNull { it is TranscriptItem.Tool && it.running } as TranscriptItem.Tool?

/** La última herramienta que usó, terminada o no. */
fun lastTool(t: Transcript): TranscriptItem.Tool? = t.items.lastOrNull { it is TranscriptItem.Tool } as TranscriptItem.Tool?

/** Turnos terminados: sirve para refrescar el diff cuando el agente acaba un turno. */
fun finishedTurns(t: Transcript): Int = t.items.count { it is TranscriptItem.TurnEnded }

enum class DiffLineKind { Added, Removed, Hunk, Meta, Context }

/** Clasifica cada línea de un diff unificado para colorearla. */
fun diffLines(diff: String): List<Pair<DiffLineKind, String>> =
    diff.lines().dropLastWhile { it.isEmpty() }.map { line ->
        val kind = when {
            line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ") ||
                line.startsWith("new file") || line.startsWith("deleted file") -> DiffLineKind.Meta
            line.startsWith("@@") -> DiffLineKind.Hunk
            line.startsWith("+") -> DiffLineKind.Added
            line.startsWith("-") -> DiffLineKind.Removed
            else -> DiffLineKind.Context
        }
        kind to line
    }

/** Las líneas de un diff sin la cabecera de git (diff, index, ---, +++): lo que interesa ver. */
fun diffBody(diff: String): List<Pair<DiffLineKind, String>> = diffLines(diff).filter { it.first != DiffLineKind.Meta }
