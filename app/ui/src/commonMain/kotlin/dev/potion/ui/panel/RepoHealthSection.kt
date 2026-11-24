package dev.potion.ui.panel

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.HealthCheck
import dev.potion.shared.protocol.RepoHealth
import dev.potion.ui.board.NewCard
import dev.potion.ui.board.hardenRepoCard
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion

/**
 * Salud del repo de la sesión: qué tiene para verificarse solo (harness, linter, tests, feature maps, CI).
 * Si falta algo, "Harden repo" crea una tarjeta que encarga montarlo.
 */
@Composable
fun RepoHealthSection(dir: String, load: suspend (String) -> RepoHealth, onCreateCard: (NewCard) -> Unit) {
    val health by produceState<RepoHealth?>(null, dir) { value = runCatching { load(dir) }.getOrNull() }
    val h = health
    PanelSection("Repo health", h?.let { r -> "${r.checks.count { it.ok }}/${r.checks.size}" }) {
        if (h == null) return@PanelSection PanelEmpty("Checking…")
        Column(Modifier.fillMaxWidth().testTag("repo_health"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            h.checks.forEach { CheckRow(it) }
            hardenRepoCard(h)?.let { card -> SecondaryPill("Harden repo", { onCreateCard(card) }) }
        }
    }
}

@Composable
private fun CheckRow(c: HealthCheck) {
    val colors = Potion.colors
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
        Box(Modifier.size(16.dp), contentAlignment = Alignment.Center) {
            Text(if (c.ok) "✓" else "✕", color = if (c.ok) colors.ok else colors.err, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
        }
        Column(Modifier.weight(1f)) {
            Text(c.label, style = MaterialTheme.typography.bodyMedium)
            Text(c.detail, style = MaterialTheme.typography.bodySmall, color = colors.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}
