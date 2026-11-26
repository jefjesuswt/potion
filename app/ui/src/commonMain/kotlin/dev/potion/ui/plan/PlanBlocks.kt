package dev.potion.ui.plan

/**
 * Parte el markdown de un plan en bloques de primer nivel: lo que se comenta y lo que el hub cita.
 * Un bloque es una tanda de líneas no vacías; el código cercado va entero, cada encabezado es un
 * bloque y cada paso de una lista de primer nivel (con sus subpuntos) también. Igual que `gpui/src/ui/plan/blocks.rs`:
 * el índice de bloque es parte del contrato con el hub, así que los dos clientes deben partir igual.
 */
fun splitPlanBlocks(markdown: String): List<String> {
    val blocks = mutableListOf<String>()
    val current = mutableListOf<String>()
    var fence: String? = null
    fun flush() {
        if (current.isNotEmpty()) blocks += current.joinToString("\n")
        current.clear()
    }
    for (line in markdown.lines()) {
        val trimmed = line.trimStart()
        val open = fence
        if (open != null) {
            current += line
            if (trimmed.startsWith(open)) {
                fence = null
                flush()
            }
            continue
        }
        val marker = listOf("```", "~~~").firstOrNull { trimmed.startsWith(it) }
        when {
            marker != null -> { flush(); fence = marker; current += line }
            line.isBlank() -> flush()
            trimmed.startsWith("#") -> { flush(); blocks += line }
            isTopLevelItem(line) -> { flush(); current += line }
            else -> current += line
        }
    }
    flush()
    return blocks
}

private val ORDERED_ITEM = Regex("""^\d+[.)] """)

private fun isTopLevelItem(line: String): Boolean =
    (line.length > 1 && line[0] in "-*+" && line[1] == ' ') || ORDERED_ITEM.containsMatchIn(line)

/** Si el plan empieza con un encabezado (entonces la cabecera no repite el título). */
fun startsWithHeading(markdown: String): Boolean =
    markdown.lineSequence().firstOrNull { it.isNotBlank() }?.trimStart()?.startsWith("#") == true
