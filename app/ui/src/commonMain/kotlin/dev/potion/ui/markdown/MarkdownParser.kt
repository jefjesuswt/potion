package dev.potion.ui.markdown

/** Bloques de Markdown soportados en chats y debates (mobile y desktop). */
sealed interface MdBlock {
    data class Heading(val level: Int, val text: String) : MdBlock
    data class Paragraph(val text: String) : MdBlock
    data class CodeBlock(val language: String?, val code: String, val closed: Boolean = true) : MdBlock
    data class BlockQuote(val blocks: List<MdBlock>) : MdBlock
    data class BulletList(val items: List<MdListItem>) : MdBlock
    data class OrderedList(val items: List<MdListItem>) : MdBlock
    data class Table(val headers: List<String>, val alignments: List<TableAlign>, val rows: List<List<String>>) : MdBlock
    data object ThematicBreak : MdBlock
}

data class MdListItem(val text: String, val marker: String, val level: Int = 0)

enum class TableAlign { Left, Center, Right }

/** Segmentos inline dentro de párrafos, títulos, listas y celdas de tabla. */
sealed interface MdInline {
    data class Text(val text: String) : MdInline
    data class Bold(val children: List<MdInline>) : MdInline
    data class Italic(val children: List<MdInline>) : MdInline
    data class BoldItalic(val children: List<MdInline>) : MdInline
    data class Strike(val children: List<MdInline>) : MdInline
    data class Code(val code: String) : MdInline
    data class Link(val label: List<MdInline>, val url: String) : MdInline
}

private val FENCE_OPEN = Regex("""^\s{0,3}(`{3,}|~{3,})(.*)$""")
private val HEADING = Regex("""^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$""")
private val THEMATIC = Regex("""^\s{0,3}([-*_])(\s*\1){2,}\s*$""")
private val BULLET = Regex("""^(\s*)[-*+]\s+(.*)$""")
private val ORDERED = Regex("""^(\s*)(\d+)[.)]\s+(.*)$""")
private val QUOTE = Regex("""^\s{0,3}>\s?(.*)$""")
private val TABLE_SEP_CELL = Regex("""^:?-+:?$""")

/** Parsea texto Markdown en bloques; tolera bloques de código aún sin cerrar durante streaming. */
fun parseMarkdown(input: String): List<MdBlock> {
    if (input.isEmpty()) return emptyList()
    val lines = input.replace("\r\n", "\n").split("\n")
    val blocks = mutableListOf<MdBlock>()
    var i = 0

    while (i < lines.size) {
        val line = lines[i]
        if (line.isBlank()) {
            i++
            continue
        }

        // Bloque de código cercado (``` o ~~~). Si está abierto en streaming, llega hasta el final.
        FENCE_OPEN.matchEntire(line)?.let { m ->
            val fence = m.groupValues[1]
            val fenceChar = fence[0]
            val lang = m.groupValues[2].trim().substringBefore(' ').ifEmpty { null }
            val body = mutableListOf<String>()
            var closed = false
            i++
            while (i < lines.size) {
                val trimmed = lines[i].trim()
                if (trimmed.length >= fence.length && trimmed.all { it == fenceChar }) {
                    closed = true
                    i++
                    break
                }
                body.add(lines[i])
                i++
            }
            blocks.add(MdBlock.CodeBlock(lang, body.joinToString("\n"), closed))
            continue
        }

        // Encabezados (# .. ######)
        HEADING.matchEntire(line)?.let { m ->
            blocks.add(MdBlock.Heading(m.groupValues[1].length, m.groupValues[2].trim()))
            i++
            continue
        }

        // Regla horizontal (---, ***, ___)
        if (THEMATIC.matches(line)) {
            blocks.add(MdBlock.ThematicBreak)
            i++
            continue
        }

        // Tabla GFM: fila de cabecera + separador |---|
        if (i + 1 < lines.size) {
            val alignments = parseTableSeparator(lines[i + 1])
            val headers = if (alignments != null) splitTableRow(line) else null
            if (alignments != null && headers != null && headers.size == alignments.size && headers.isNotEmpty()) {
                val rows = mutableListOf<List<String>>()
                i += 2
                while (i < lines.size && lines[i].isNotBlank() && '|' in lines[i] && !startsSpecialBlock(lines[i])) {
                    val cells = splitTableRow(lines[i]) ?: break
                    rows.add(List(headers.size) { idx -> cells.getOrElse(idx) { "" } })
                    i++
                }
                blocks.add(MdBlock.Table(headers, alignments, rows))
                continue
            }
        }

        // Cita (> ...)
        if (QUOTE.matches(line)) {
            val quoted = mutableListOf<String>()
            while (i < lines.size) {
                val qm = QUOTE.matchEntire(lines[i]) ?: break
                quoted.add(qm.groupValues[1])
                i++
            }
            blocks.add(MdBlock.BlockQuote(parseMarkdown(quoted.joinToString("\n"))))
            continue
        }

        // Lista con viñetas
        if (BULLET.matches(line)) {
            val items = mutableListOf<MdListItem>()
            while (i < lines.size) {
                val bm = BULLET.matchEntire(lines[i]) ?: break
                val level = (bm.groupValues[1].length / 2).coerceAtMost(3)
                val buf = StringBuilder(bm.groupValues[2])
                i++
                while (i < lines.size && lines[i].isNotBlank() && lines[i].startsWith("  ") && !startsAnyBlock(lines[i])) {
                    buf.append(' ').append(lines[i].trim())
                    i++
                }
                items.add(MdListItem(buf.toString().trim(), if (level % 2 == 0) "•" else "◦", level))
            }
            blocks.add(MdBlock.BulletList(items))
            continue
        }

        // Lista numerada
        if (ORDERED.matches(line)) {
            val items = mutableListOf<MdListItem>()
            while (i < lines.size) {
                val om = ORDERED.matchEntire(lines[i]) ?: break
                val level = (om.groupValues[1].length / 2).coerceAtMost(3)
                val marker = "${om.groupValues[2]}."
                val buf = StringBuilder(om.groupValues[3])
                i++
                while (i < lines.size && lines[i].isNotBlank() && lines[i].startsWith("  ") && !startsAnyBlock(lines[i])) {
                    buf.append(' ').append(lines[i].trim())
                    i++
                }
                items.add(MdListItem(buf.toString().trim(), marker, level))
            }
            blocks.add(MdBlock.OrderedList(items))
            continue
        }

        // Párrafo normal: junta líneas seguidas hasta línea vacía u otro bloque.
        val para = mutableListOf<String>()
        while (i < lines.size && lines[i].isNotBlank()) {
            if (para.isNotEmpty() && (startsAnyBlock(lines[i]) || isTableStart(lines, i))) break
            para.add(lines[i])
            i++
        }
        blocks.add(MdBlock.Paragraph(para.joinToString("\n")))
    }

    return blocks
}

private fun startsSpecialBlock(line: String): Boolean =
    FENCE_OPEN.matches(line) || HEADING.matches(line) || THEMATIC.matches(line) || QUOTE.matches(line)

private fun startsAnyBlock(line: String): Boolean =
    startsSpecialBlock(line) || BULLET.matches(line) || ORDERED.matches(line)

private fun isTableStart(lines: List<String>, index: Int): Boolean {
    if (index + 1 >= lines.size) return false
    val sep = parseTableSeparator(lines[index + 1]) ?: return false
    val head = splitTableRow(lines[index]) ?: return false
    return head.size == sep.size && head.isNotEmpty()
}

private fun parseTableSeparator(line: String): List<TableAlign>? {
    if ('|' !in line) return null
    val cells = splitTableRow(line) ?: return null
    if (cells.isEmpty() || !cells.all { TABLE_SEP_CELL.matches(it) && '-' in it }) return null
    return cells.map { cell ->
        when {
            cell.startsWith(':') && cell.endsWith(':') -> TableAlign.Center
            cell.endsWith(':') -> TableAlign.Right
            else -> TableAlign.Left
        }
    }
}

private fun splitTableRow(line: String): List<String>? {
    if ('|' !in line) return null
    val trimmed = line.trim().removePrefix("|").removeSuffix("|")
    val cells = mutableListOf<String>()
    val cur = StringBuilder()
    var i = 0
    while (i < trimmed.length) {
        if (trimmed[i] == '\\' && i + 1 < trimmed.length && trimmed[i + 1] == '|') {
            cur.append('|')
            i += 2
        } else if (trimmed[i] == '|') {
            cells.add(cur.toString().trim())
            cur.setLength(0)
            i++
        } else {
            cur.append(trimmed[i])
            i++
        }
    }
    cells.add(cur.toString().trim())
    return cells.takeIf { it.isNotEmpty() }
}
