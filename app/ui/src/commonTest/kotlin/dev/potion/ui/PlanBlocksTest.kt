package dev.potion.ui

import dev.potion.ui.plan.PlanDiffKind
import dev.potion.ui.plan.lineCount
import dev.potion.ui.plan.planDiff
import dev.potion.ui.plan.splitPlanBlocks
import dev.potion.ui.plan.startsWithHeading
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Mismos casos que `gpui/src/ui/plan/blocks.rs` y `diff.rs`: los dos clientes cuentan los bloques igual. */
class PlanBlocksTest {
    @Test fun encabezadosParrafosListasYCodigoSonBloquesAparte() {
        val md = "# Title\nIntro line one\nline two\n\n- a\n- b\n\n```rust\nfn main() {\n\n}\n```\n## Next\n\n\nEnd"
        assertEquals(listOf("# Title", "Intro line one\nline two", "- a", "- b", "```rust\nfn main() {\n\n}\n```", "## Next", "End"), splitPlanBlocks(md))
        assertTrue(splitPlanBlocks("  \n\n").isEmpty())
    }

    @Test fun cadaPasoConservaSusSubpuntos() {
        val md = "1. Add subtract\n2. Create README:\n   - Purpose\n   - Usage\n3) Verify\n**bold** is not a list"
        assertEquals(listOf("1. Add subtract", "2. Create README:\n   - Purpose\n   - Usage", "3) Verify\n**bold** is not a list"), splitPlanBlocks(md))
        assertEquals(listOf("a", "~~~\nx\n\ny"), splitPlanBlocks("a\n\n~~~\nx\n\ny"))
    }

    @Test fun diffMarcaLoAnadidoYLoQuitado() {
        val d = planDiff("# Plan\n1. intro\n2. commands", "# Plan\n1. intro with purpose\n2. commands\n3. license")
        assertEquals(
            listOf(PlanDiffKind.Same, PlanDiffKind.Removed, PlanDiffKind.Added, PlanDiffKind.Same, PlanDiffKind.Added),
            d.map { it.kind },
        )
        assertTrue(startsWithHeading("\n# T\nx"))
        assertFalse(startsWithHeading("Intro"))
    }

    /** #53: «1 line added», no «1 lines added». */
    @Test fun lineCountUsesSingularForOne() {
        assertEquals("1 line", lineCount(1))
        assertEquals("3 lines", lineCount(3))
    }
}
