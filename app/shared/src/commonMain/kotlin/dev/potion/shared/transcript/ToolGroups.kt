package dev.potion.shared.transcript

/**
 * Un grupo de llamadas seguidas a herramientas del mismo tipo (docs/features/herramientas-en-el-chat.md).
 * [name]: el tipo común ("Bash"); [tools]: las llamadas en orden.
 */
data class ToolGroup(val name: String, val tools: List<TranscriptItem.Tool>) {
    val running: Boolean get() = tools.any { it.running }
    val hasError: Boolean get() = tools.any { it.isError }
    val key: String get() = "g:${tools.first().toolUseId}"
    fun toolIds(): List<String> = tools.map { it.toolUseId }
}

/** El feed ya plegado: una fila suelta o un grupo de herramientas. */
sealed interface GroupedItem {
    data class Single(val item: TranscriptItem) : GroupedItem
    data class Group(val group: ToolGroup) : GroupedItem
}

/** El tipo de herramienta para su icono (docs/features/herramientas-en-el-chat.md, tabla tipo → icono). */
enum class ToolKind { Bash, Edit, Read, Search, Mcp, Agent, Other }

/** Clasifica por `name`; los `mcp__*` van juntos para que la tarjeta de Potion los aparte sin tocar esto. */
fun toolKindOf(name: String): ToolKind = when {
    name == "Bash" -> ToolKind.Bash
    name == "Edit" || name == "Write" || name == "MultiEdit" || name == "NotebookEdit" -> ToolKind.Edit
    name == "Read" -> ToolKind.Read
    name == "Grep" || name == "Glob" -> ToolKind.Search
    name.startsWith("mcp__") -> ToolKind.Mcp
    name == "Task" -> ToolKind.Agent
    else -> ToolKind.Other
}

/**
 * Resumen legible para la fila plegada: si es un objeto JSON (los MCP), enseña hasta 2 pares
 * `clave: valor`; si no, el resumen tal cual. Sin dependencias, para no engordar `shared`.
 */
fun readableSummary(summary: String, maxLen: Int = 60): String {
    val t = summary.trim()
    if (!t.startsWith("{")) return summary
    val pairs = ArrayList<String>()
    var i = 1
    fun skipWs() { while (i < t.length && t[i].isWhitespace()) i++ }
    fun quoted(): String? {
        if (i >= t.length || t[i] != '"') return null
        val out = StringBuilder()
        i++
        while (i < t.length) {
            val ch = t[i++]
            if (ch == '\\' && i < t.length) { out.append(t[i++]); continue }
            if (ch == '"') return out.toString()
            out.append(ch)
        }
        return null
    }
    while (pairs.size < 2) {
        skipWs()
        val key = quoted() ?: break
        skipWs()
        if (i >= t.length || t[i] != ':') break
        i++
        skipWs()
        val value = quoted() ?: run {
            val start = i
            while (i < t.length && t[i] != ',' && t[i] != '}') i++
            t.substring(start, i).trim().ifEmpty { return "…" }
        }
        pairs += "$key: $value"
        skipWs()
        if (i < t.length && t[i] == ',') { i++; continue }
        break
    }
    if (pairs.isEmpty()) return "…"
    val joined = pairs.joinToString(", ")
    return if (joined.length <= maxLen) joined else joined.take(maxLen - 1) + "…"
}

/**
 * Junta las [TranscriptItem.Tool] seguidas con la misma [groupKey] en un [GroupedItem.Group].
 * Cualquier otro item (texto del agente, mensaje, fin de turno, fallo) corta el grupo, y una
 * herramienta suelta queda como [GroupedItem.Single] (fila normal).
 * [groupKey] existe para que la tarjeta 3 aparte las herramientas de Potion sin tocar esto.
 */
fun groupTools(
    items: List<TranscriptItem>,
    groupKey: (TranscriptItem.Tool) -> String = { it.name },
): List<GroupedItem> {
    if (items.isEmpty()) return emptyList()
    val out = ArrayList<GroupedItem>(items.size)
    var pending = ArrayList<TranscriptItem.Tool>()
    var pendingKey: String? = null
    fun flush() {
        if (pending.isEmpty()) return
        if (pending.size == 1) out += GroupedItem.Single(pending[0])
        else out += GroupedItem.Group(ToolGroup(pendingKey!!, pending.toList()))
        pending = ArrayList()
        pendingKey = null
    }
    for (item in items) {
        if (item is TranscriptItem.Tool) {
            val key = groupKey(item)
            if (pending.isNotEmpty() && pendingKey != key) flush()
            if (pending.isEmpty()) pendingKey = key
            pending += item
        } else {
            flush()
            out += GroupedItem.Single(item)
        }
    }
    flush()
    return out
}
