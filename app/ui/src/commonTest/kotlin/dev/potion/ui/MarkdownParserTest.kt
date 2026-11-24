package dev.potion.ui

import dev.potion.ui.markdown.MdBlock
import dev.potion.ui.markdown.MdInline
import dev.potion.ui.markdown.TableAlign
import dev.potion.ui.markdown.parseInline
import dev.potion.ui.markdown.parseMarkdown
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class MarkdownParserTest {
    @Test fun parrafosEncabezadosListasYCitas() {
        val md = """
            # Título
            
            Un párrafo con **negrita** y *cursiva*.
            
            - uno
              - anidado
            - dos
            
            1. primero
            2. segundo
            
            > Nota importante
            > con **énfasis**
            
            ---
        """.trimIndent()
        val blocks = parseMarkdown(md)
        assertEquals(6, blocks.size)
        assertEquals(MdBlock.Heading(1, "Título"), blocks[0])
        assertEquals(MdBlock.Paragraph("Un párrafo con **negrita** y *cursiva*."), blocks[1])
        val bullets = assertIs<MdBlock.BulletList>(blocks[2])
        assertEquals(listOf(0, 1, 0), bullets.items.map { it.level })
        assertEquals(listOf("uno", "anidado", "dos"), bullets.items.map { it.text })
        val ordered = assertIs<MdBlock.OrderedList>(blocks[3])
        assertEquals(listOf("1.", "2."), ordered.items.map { it.marker })
        val quote = assertIs<MdBlock.BlockQuote>(blocks[4])
        assertEquals(listOf(MdBlock.Paragraph("Nota importante\ncon **énfasis**")), quote.blocks)
        assertEquals(MdBlock.ThematicBreak, blocks[5])
    }

    @Test fun tablaGfmConAlineaciones() {
        val md = """
            | Runtime | Límite | Estado |
            |:--------|:------:|-------:|
            | claude  | 2      | **OK** |
            | agy     | 2      | `ready`|
        """.trimIndent()
        val table = assertIs<MdBlock.Table>(parseMarkdown(md).single())
        assertEquals(listOf("Runtime", "Límite", "Estado"), table.headers)
        assertEquals(listOf(TableAlign.Left, TableAlign.Center, TableAlign.Right), table.alignments)
        assertEquals(listOf(listOf("claude", "2", "**OK**"), listOf("agy", "2", "`ready`")), table.rows)
    }

    @Test fun bloqueDeCodigoCerradoYAbiertoEnStreaming() {
        val closed = assertIs<MdBlock.CodeBlock>(parseMarkdown("```kotlin\nval x = 1\n```").single())
        assertEquals(MdBlock.CodeBlock("kotlin", "val x = 1", closed = true), closed)

        val streaming = assertIs<MdBlock.CodeBlock>(parseMarkdown("```ts\nconst a = 2").single())
        assertEquals(MdBlock.CodeBlock("ts", "const a = 2", closed = false), streaming)
    }

    @Test fun formatoInlineRespetaSnakeCaseCodigoYEnlaces() {
        assertEquals(
            listOf(
                MdInline.Text("usa "),
                MdInline.Code("max_turns"),
                MdInline.Text(" en "),
                MdInline.Bold(listOf(MdInline.Text("foo_bar_baz"))),
                MdInline.Text(" y "),
                MdInline.Italic(listOf(MdInline.Text("cursiva"))),
                MdInline.Text(" con "),
                MdInline.Link(listOf(MdInline.Text("docs")), "https://example.com"),
            ),
            parseInline("usa `max_turns` en **foo_bar_baz** y _cursiva_ con [docs](https://example.com)"),
        )
        // Los guiones bajos dentro de identificadores no abren cursiva.
        assertEquals(listOf(MdInline.Text("my_var_name")), parseInline("my_var_name"))
    }
}
