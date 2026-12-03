package dev.potion.ui.markdown

/** Parsea formato inline: código, enlaces, negrita, cursiva, negrita+cursiva y tachado. */
fun parseInline(text: String): List<MdInline> {
    if (text.isEmpty()) return emptyList()
    val out = mutableListOf<MdInline>()
    val plain = StringBuilder()
    fun flushPlain() {
        if (plain.isNotEmpty()) {
            out.add(MdInline.Text(plain.toString()))
            plain.setLength(0)
        }
    }

    var i = 0
    val n = text.length
    while (i < n) {
        val ch = text[i]

        // Escape con barra invertida
        if (ch == '\\' && i + 1 < n && text[i + 1] in "\\`*_~[]()|") {
            plain.append(text[i + 1])
            i += 2
            continue
        }

        // Código inline (`...` o ``...``)
        if (ch == '`') {
            var ticks = 0
            while (i + ticks < n && text[i + ticks] == '`') ticks++
            val delim = "`".repeat(ticks)
            val end = text.indexOf(delim, i + ticks)
            if (end > i + ticks) {
                flushPlain()
                val raw = text.substring(i + ticks, end)
                val code = if (raw.length >= 2 && raw.startsWith(' ') && raw.endsWith(' ') && raw.any { it != ' ' }) raw.substring(1, raw.length - 1) else raw
                out.add(MdInline.Code(code))
                i = end + ticks
                continue
            }
            plain.append(delim)
            i += ticks
            continue
        }

        // Enlace [etiqueta](url)
        if (ch == '[') {
            val closeBracket = findClosingBracket(text, i)
            if (closeBracket > i && closeBracket + 1 < n && text[closeBracket + 1] == '(') {
                val closeParen = text.indexOf(')', closeBracket + 2)
                if (closeParen > closeBracket + 2) {
                    val label = text.substring(i + 1, closeBracket)
                    val url = text.substring(closeBracket + 2, closeParen).trim()
                    if (url.isNotEmpty()) {
                        flushPlain()
                        out.add(MdInline.Link(parseInline(label), url))
                        i = closeParen + 1
                        continue
                    }
                }
            }
        }

        // ***negrita+cursiva***
        if (text.startsWith("***", i)) {
            val end = text.indexOf("***", i + 3)
            if (end > i + 3) {
                flushPlain()
                out.add(MdInline.BoldItalic(parseInline(text.substring(i + 3, end))))
                i = end + 3
                continue
            }
        }

        // **negrita** o __negrita__
        if (text.startsWith("**", i) || (text.startsWith("__", i) && isWordBoundaryBefore(text, i))) {
            val delim = text.substring(i, i + 2)
            val end = findClosingDelim(text, i + 2, delim, wordBoundary = delim == "__")
            if (end > i + 2) {
                flushPlain()
                out.add(MdInline.Bold(parseInline(text.substring(i + 2, end))))
                i = end + 2
                continue
            }
        }

        // ~~tachado~~
        if (text.startsWith("~~", i)) {
            val end = text.indexOf("~~", i + 2)
            if (end > i + 2) {
                flushPlain()
                out.add(MdInline.Strike(parseInline(text.substring(i + 2, end))))
                i = end + 2
                continue
            }
        }

        // *cursiva* o _cursiva_ (respetando snake_case_identifiers)
        if ((ch == '*' && !text.startsWith("**", i)) || (ch == '_' && !text.startsWith("__", i) && isWordBoundaryBefore(text, i))) {
            if (i + 1 < n && !text[i + 1].isWhitespace()) {
                val end = findClosingSingle(text, i + 1, ch)
                if (end > i + 1) {
                    flushPlain()
                    out.add(MdInline.Italic(parseInline(text.substring(i + 1, end))))
                    i = end + 1
                    continue
                }
            }
        }

        plain.append(ch)
        i++
    }
    flushPlain()
    return out
}

private fun findClosingBracket(s: String, start: Int): Int {
    var depth = 0
    for (j in start until s.length) {
        when (s[j]) {
            '[' -> depth++
            ']' -> if (--depth == 0) return j
            '\n' -> return -1
        }
    }
    return -1
}

private fun isWordBoundaryBefore(s: String, index: Int): Boolean =
    index == 0 || !s[index - 1].isLetterOrDigit()

private fun isWordBoundaryAfter(s: String, endExclusive: Int): Boolean =
    endExclusive >= s.length || !s[endExclusive].isLetterOrDigit()

private fun findClosingDelim(s: String, from: Int, delim: String, wordBoundary: Boolean): Int {
    var pos = from
    while (pos < s.length) {
        val hit = s.indexOf(delim, pos)
        if (hit < 0) return -1
        if (hit > from && !s[hit - 1].isWhitespace() && (!wordBoundary || isWordBoundaryAfter(s, hit + delim.length))) {
            return hit
        }
        pos = hit + 1
    }
    return -1
}

private fun findClosingSingle(s: String, from: Int, ch: Char): Int {
    var pos = from
    while (pos < s.length) {
        val hit = s.indexOf(ch, pos)
        if (hit < 0) return -1
        val doubled = (hit + 1 < s.length && s[hit + 1] == ch) || (hit > 0 && s[hit - 1] == ch)
        if (!doubled && !s[hit - 1].isWhitespace() && (ch != '_' || isWordBoundaryAfter(s, hit + 1))) {
            return hit
        }
        pos = hit + 1
    }
    return -1
}
