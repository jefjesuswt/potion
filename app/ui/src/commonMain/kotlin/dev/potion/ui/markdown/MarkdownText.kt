package dev.potion.ui.markdown

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionColors
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily
import kotlinx.coroutines.delay

/**
 * Renderiza Markdown real (títulos, negritas, cursivas, listas, citas, tablas y bloques de código
 * con botón de copiar) tanto en móvil como en escritorio.
 */
@Composable
fun MarkdownText(
    markdown: String,
    modifier: Modifier = Modifier,
    style: TextStyle = MaterialTheme.typography.bodyLarge,
    color: Color = Potion.colors.fg,
    streaming: Boolean = false,
    /** false = ocupa solo lo que mide el texto (p. ej. dentro de una burbuja). */
    fillWidth: Boolean = true,
) {
    val blocks = remember(markdown) { parseMarkdown(markdown) }
    val mono = monoFamily()
    if (blocks.isEmpty()) {
        if (streaming) Text("▍", modifier, style = style, color = color)
        return
    }
    Column(if (fillWidth) modifier.fillMaxWidth() else modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        blocks.forEachIndexed { index, block ->
            val cursor = streaming && index == blocks.lastIndex
            BlockView(block, style, color, mono, cursor)
        }
    }
}

@Composable
private fun BlockView(block: MdBlock, baseStyle: TextStyle, color: Color, mono: FontFamily, cursor: Boolean) {
    val c = Potion.colors
    when (block) {
        is MdBlock.Heading -> {
            val headingStyle = when (block.level) {
                1 -> MaterialTheme.typography.titleLarge
                2 -> MaterialTheme.typography.titleMedium
                3 -> MaterialTheme.typography.titleSmall
                else -> MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold)
            }
            InlineText(block.text, headingStyle, color, mono, cursor, Modifier.padding(top = 4.dp))
        }
        is MdBlock.Paragraph -> InlineText(block.text, baseStyle, color, mono, cursor)
        is MdBlock.CodeBlock -> CodeBlockView(block.language, if (cursor) block.code + " ▍" else block.code, block.code, mono)
        is MdBlock.BlockQuote -> BlockQuoteView(block.blocks, baseStyle, mono, cursor)
        is MdBlock.BulletList -> ListView(block.items, baseStyle, color, mono, cursor)
        is MdBlock.OrderedList -> ListView(block.items, baseStyle, color, mono, cursor)
        is MdBlock.Table -> TableView(block, baseStyle, color, mono)
        MdBlock.ThematicBreak -> HorizontalDivider(Modifier.padding(vertical = 4.dp), color = c.border)
    }
}

@Composable
private fun InlineText(
    raw: String,
    style: TextStyle,
    color: Color,
    mono: FontFamily,
    cursor: Boolean,
    modifier: Modifier = Modifier,
    textAlign: TextAlign? = null,
) {
    val c = Potion.colors
    val uriHandler = LocalUriHandler.current
    val inlines = remember(raw) { parseInline(raw) }
    val annotated = remember(inlines, c, mono, cursor) {
        buildAnnotatedString {
            appendInlines(inlines, c, mono) { url -> runCatching { uriHandler.openUri(url) } }
            if (cursor) append(" ▍")
        }
    }
    SelectionContainer {
        Text(annotated, modifier, color = color, style = style, textAlign = textAlign)
    }
}

private fun AnnotatedString.Builder.appendInlines(
    nodes: List<MdInline>,
    c: PotionColors,
    mono: FontFamily,
    onOpenUrl: (String) -> Unit,
) {
    for (node in nodes) {
        when (node) {
            is MdInline.Text -> append(node.text)
            is MdInline.Bold -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { appendInlines(node.children, c, mono, onOpenUrl) }
            is MdInline.Italic -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { appendInlines(node.children, c, mono, onOpenUrl) }
            is MdInline.BoldItalic -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, fontStyle = FontStyle.Italic)) {
                appendInlines(node.children, c, mono, onOpenUrl)
            }
            is MdInline.Strike -> withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough, color = c.muted)) {
                appendInlines(node.children, c, mono, onOpenUrl)
            }
            is MdInline.Code -> withStyle(SpanStyle(fontFamily = mono, background = c.surface2)) { append(" ${node.code} ") }
            is MdInline.Link -> withLink(
                LinkAnnotation.Url(
                    url = node.url,
                    styles = TextLinkStyles(SpanStyle(color = c.info, textDecoration = TextDecoration.Underline)),
                    linkInteractionListener = { onOpenUrl(node.url) },
                ),
            ) { appendInlines(node.label, c, mono, onOpenUrl) }
        }
    }
}

/** Bloque de código cercado: cabecera con lenguaje + botón de copiar y cuerpo desplazable en horizontal. */
@Suppress("DEPRECATION")
@Composable
private fun CodeBlockView(language: String?, displayCode: String, copyCode: String, mono: FontFamily) {
    val c = Potion.colors
    val clipboard = LocalClipboardManager.current
    var copied by remember(copyCode) { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            delay(1_800)
            copied = false
        }
    }
    Column(
        Modifier.fillMaxWidth().clip(PotionShapes.md).background(c.surface2).border(1.dp, c.border, PotionShapes.md),
    ) {
        Row(
            Modifier.fillMaxWidth().background(c.surface3.copy(alpha = 0.5f)).padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                language ?: "code",
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = mono),
                color = c.muted,
                modifier = Modifier.weight(1f),
            )
            Row(
                Modifier.clip(PotionShapes.xs)
                    .clickable(role = Role.Button, onClickLabel = "Copy code") {
                        clipboard.setText(AnnotatedString(copyCode))
                        copied = true
                    }
                    .padding(horizontal = 6.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    if (copied) PotionIcons.Check else PotionIcons.Copy,
                    contentDescription = if (copied) "Copied" else "Copy",
                    modifier = Modifier.size(13.dp),
                    tint = if (copied) c.ok else c.muted,
                )
                Text(
                    if (copied) "Copied" else "Copy",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (copied) c.ok else c.muted,
                )
            }
        }
        HorizontalDivider(color = c.border)
        SelectionContainer {
            Box(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(12.dp)) {
                Text(
                    displayCode,
                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = mono, color = c.fg),
                )
            }
        }
    }
}

@Composable
private fun BlockQuoteView(blocks: List<MdBlock>, baseStyle: TextStyle, mono: FontFamily, cursor: Boolean) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().height(IntrinsicSize.Min)
            .clip(PotionShapes.xs).background(c.surface2.copy(alpha = 0.55f))
            .padding(end = 12.dp, top = 8.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.width(3.dp).fillMaxHeight().background(c.muted.copy(alpha = 0.5f)))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            blocks.forEachIndexed { idx, child ->
                BlockView(child, baseStyle, c.muted, mono, cursor && idx == blocks.lastIndex)
            }
        }
    }
}

@Composable
private fun ListView(items: List<MdListItem>, baseStyle: TextStyle, color: Color, mono: FontFamily, cursor: Boolean) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        items.forEachIndexed { idx, item ->
            Row(
                Modifier.fillMaxWidth().padding(start = (item.level * 16).dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(item.marker, style = baseStyle, color = Potion.colors.muted)
                InlineText(item.text, baseStyle, color, mono, cursor && idx == items.lastIndex, Modifier.weight(1f))
            }
        }
    }
}

/** Tabla GFM con scroll horizontal para que nunca se aplaste en móvil y con formato inline por celda. */
@Composable
private fun TableView(table: MdBlock.Table, baseStyle: TextStyle, color: Color, mono: FontFamily) {
    val c = Potion.colors
    val widths = remember(table) {
        table.headers.indices.map { col ->
            val maxChars = maxOf(
                table.headers[col].length,
                table.rows.maxOfOrNull { it.getOrElse(col) { "" }.length } ?: 0,
            )
            (maxChars * 8 + 28).coerceIn(96, 260).dp
        }
    }
    val cellStyle = baseStyle.copy(fontSize = MaterialTheme.typography.bodySmall.fontSize, lineHeight = MaterialTheme.typography.bodyMedium.lineHeight)
    Box(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) {
        Column(
            Modifier.width(IntrinsicSize.Max)
                .clip(PotionShapes.sm)
                .border(1.dp, c.border, PotionShapes.sm),
        ) {
            Row(Modifier.fillMaxWidth().background(c.surface2)) {
                table.headers.forEachIndexed { col, cell ->
                    InlineText(
                        cell,
                        MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color,
                        mono,
                        cursor = false,
                        modifier = Modifier.width(widths[col]).padding(horizontal = 12.dp, vertical = 8.dp),
                        textAlign = table.alignments.getOrElse(col) { TableAlign.Left }.toTextAlign(),
                    )
                }
            }
            table.rows.forEach { row ->
                HorizontalDivider(color = c.border)
                Row(Modifier.fillMaxWidth().background(c.surface)) {
                    row.forEachIndexed { col, cell ->
                        InlineText(
                            cell,
                            cellStyle,
                            color,
                            mono,
                            cursor = false,
                            modifier = Modifier.width(widths[col]).padding(horizontal = 12.dp, vertical = 8.dp),
                            textAlign = table.alignments.getOrElse(col) { TableAlign.Left }.toTextAlign(),
                        )
                    }
                }
            }
        }
    }
}

private fun TableAlign.toTextAlign(): TextAlign = when (this) {
    TableAlign.Left -> TextAlign.Start
    TableAlign.Center -> TextAlign.Center
    TableAlign.Right -> TextAlign.End
}
