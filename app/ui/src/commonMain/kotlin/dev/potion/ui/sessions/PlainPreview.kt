package dev.potion.ui.sessions

import dev.potion.ui.markdown.MdBlock
import dev.potion.ui.markdown.MdInline
import dev.potion.ui.markdown.parseInline
import dev.potion.ui.markdown.parseMarkdown

// Vista previa de un mensaje en una línea de texto plano (listas y búsqueda).

private val IMG_MD = Regex("""!\[([^\]]*)]\([^)]*\)""")
private val TRUNCATED_LINK = Regex("""\[([^\]]+)]\([^)]*$""")
private val STRAY_DELIMS = Regex("""`+|\*\*|__|~~""")
private val MULTI_WS = Regex("""\s+""")

/** Texto plano de una línea para vistas previas y búsqueda: quita markdown y colapsa espacios. */
fun plainPreview(markdown: String): String {
    if (markdown.isBlank()) return ""
    val out = StringBuilder()
    fun add(s: String) { if (s.isNotBlank()) { if (out.isNotEmpty()) out.append(' '); out.append(s) } }
    fun nodes(list: List<MdInline>, b: StringBuilder) {
        for (n in list) when (n) {
            is MdInline.Text -> b.append(n.text.replace(TRUNCATED_LINK, "$1").replace(STRAY_DELIMS, ""))
            is MdInline.Code -> b.append(n.code)
            is MdInline.Bold -> nodes(n.children, b)
            is MdInline.Italic -> nodes(n.children, b)
            is MdInline.BoldItalic -> nodes(n.children, b)
            is MdInline.Strike -> nodes(n.children, b)
            is MdInline.Link -> nodes(n.label, b)
        }
    }
    fun inline(raw: String) = add(buildString { nodes(parseInline(raw.replace(IMG_MD, "$1")), this) })
    fun blocks(list: List<MdBlock>) {
        for (b in list) when (b) {
            is MdBlock.Heading -> inline(b.text)
            is MdBlock.Paragraph -> inline(b.text)
            is MdBlock.CodeBlock -> add(b.code)
            is MdBlock.BlockQuote -> blocks(b.blocks)
            is MdBlock.BulletList -> b.items.forEach { inline(it.text) }
            is MdBlock.OrderedList -> b.items.forEach { inline(it.text) }
            is MdBlock.Table -> { b.headers.forEach(::inline); b.rows.forEach { it.forEach(::inline) } }
            MdBlock.ThematicBreak -> Unit
        }
    }
    blocks(parseMarkdown(markdown))
    return out.toString().replace(MULTI_WS, " ").trim()
}
