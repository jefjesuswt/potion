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
