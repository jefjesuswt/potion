package dev.potion.ui.plan

enum class PlanDiffKind { Same, Added, Removed }

data class PlanDiffLine(val kind: PlanDiffKind, val text: String)

/** Diff por líneas entre dos versiones (subsecuencia común más larga), como `gpui/src/ui/plan/diff.rs`. */
fun planDiff(old: String, new: String): List<PlanDiffLine> {
    val a = old.lines()
    val b = new.lines()
    val lcs = Array(a.size + 1) { IntArray(b.size + 1) }
    for (i in a.indices.reversed()) for (j in b.indices.reversed()) {
        lcs[i][j] = if (a[i] == b[j]) lcs[i + 1][j + 1] + 1 else maxOf(lcs[i + 1][j], lcs[i][j + 1])
    }
    val out = mutableListOf<PlanDiffLine>()
    var i = 0
    var j = 0
    while (i < a.size && j < b.size) {
        when {
            a[i] == b[j] -> { out += PlanDiffLine(PlanDiffKind.Same, a[i]); i++; j++ }
            lcs[i + 1][j] >= lcs[i][j + 1] -> { out += PlanDiffLine(PlanDiffKind.Removed, a[i]); i++ }
            else -> { out += PlanDiffLine(PlanDiffKind.Added, b[j]); j++ }
        }
    }
    while (i < a.size) out += PlanDiffLine(PlanDiffKind.Removed, a[i++])
    while (j < b.size) out += PlanDiffLine(PlanDiffKind.Added, b[j++])
    return out
}
