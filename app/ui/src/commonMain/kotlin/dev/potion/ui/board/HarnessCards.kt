package dev.potion.ui.board

import dev.potion.shared.data.BoardRepository
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.HealthCheckId
import dev.potion.shared.protocol.RepoHealth
import dev.potion.ui.components.ActionRunner

/** Crea la tarjeta ([NewCard], la del diálogo del tablero) en el Backlog de su proyecto y lo dice. */
fun ActionRunner.createCard(board: BoardRepository, card: NewCard) = run {
    board.create(card.projectDir, card.title, card.body, card.feature.ifBlank { null })
    notify("Created «${card.title}» in Backlog. Assign it to a worker from the board.")
}

/**
 * "Harden repo": encarga a un agente montar lo que le falta al repo para verificarse solo (capas 2 y 3).
 * null si no falta nada. El agente prueba el harness con `harness_run` antes de guardarlo.
 */
fun hardenRepoCard(h: RepoHealth): NewCard? {
    val missing = h.checks.filterNot { it.ok }
    if (missing.isEmpty()) return null
    val stack = h.stack.ifEmpty { listOf("unknown: look at the files first") }.joinToString(", ")
    val todo = missing.joinToString("\n") { "- ${it.label}: ${it.detail} ${HOW[it.id]}" }
    return NewCard(
        h.dir,
        "Harden repo: ${missing.joinToString(", ") { it.label.lowercase() }}",
        """
        |Make this repo able to catch broken work by itself, so agents can't hand in something that doesn't build or pass.
        |
        |Stack: $stack
        |
        |Missing:
        |$todo
        |
        |Rules:
        |- Use the usual tools for this stack; don't add a dependency where a config file is enough.
        |- Don't change production logic. If a new check fails on existing code, note it in a comment instead of rewriting the code.
        |- Prove each command works with `harness_run` before saving the harness with `harness_save`. Mark the fast gates (typecheck, lint, unit) `"on": ["turn", "review"]`.
        """.trimMargin(),
        feature = "",
    )
}

private val HOW = mapOf(
    HealthCheckId.Harness to "Write `.potion/harness.json` with a gate per check below (build/typecheck, lint, tests).",
    HealthCheckId.Lint to "Set up the standard linter/formatter for the stack (e.g. Biome, ESLint, ktlint/detekt, ruff, golangci-lint) and a command that fails on errors.",
    HealthCheckId.Tests to "Set up the test runner with one real test that exercises existing code.",
    HealthCheckId.FeatureMap to "Create `docs/features/` with a `_template.md` (purpose, files, test data, expected states) and one map for the main screen or flow.",
    HealthCheckId.Ci to "Add `.github/workflows/ci.yml` running the same commands as the harness on push and pull request.",
)

/**
 * "Turn into rule" (SPEC §13, `/correct` desde la UI): un fallo que no debería repetirse se convierte en un
 * check de capa 3 que rompe el build, no en una nota que el siguiente agente olvidará.
 */
fun ruleCard(source: Card, mistake: String): NewCard = NewCard(
    source.projectDir,
    "Rule: ${mistake.lineSequence().first().take(60)}",
    """
    |Turn this mistake into a layer-3 check so it can't happen again. It came up on card ${source.id.take(8)} «${source.title}»:
    |
    |> ${mistake.trim().replace("\n", "\n> ")}
    |
    |- Add the cheapest check that fails the build when this happens: an architecture test, an invariant script, a lint rule or a type.
    |- Wire it into `.potion/harness.json` (try it with `harness_run`) so the gates run it.
    |- Show it failing on the bad case and passing on the current code. Its error message must say how to fix it.
    """.trimMargin(),
    feature = "",
)
