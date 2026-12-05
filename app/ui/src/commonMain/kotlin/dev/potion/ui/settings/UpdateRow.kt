package dev.potion.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.potion.shared.protocol.DeployInfo
import dev.potion.shared.protocol.DeployState
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.SettingRow
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Cómo leer y lanzar el autodespliegue a través del hub. */
class UpdateAccess(
    val status: suspend () -> DeployInfo,
    val check: suspend () -> DeployInfo,
    val start: suspend () -> Unit,
)

enum class UpdateAction { Check, Update }

/** Lo que muestra la fila «Version» (estados 1–7 de docs/features/actualizar.md). */
data class UpdateRowView(
    val value: String,
    val detail: String?,
    val failed: Boolean = false,
    val nodes: List<String> = emptyList(),
    val action: UpdateAction? = null,
    val actionEnabled: Boolean = true,
)

const val UPDATE_UNAVAILABLE = "Updates run on the main hub's machine (needs ~/.potion/deploy/repo)"

fun newChangesText(behind: Int, latest: String?): String {
    val head = if (behind == 1) "1 new change on main" else "$behind new changes on main"
    return latest?.let { "$head ($it)" } ?: head
}

fun updateRowView(info: DeployInfo): UpdateRowView {
    val value = "${info.version} · ${info.commit}"
    val run = info.status
    val behind = info.behind
    val idleAction = if (behind != null && behind > 0) UpdateAction.Update else UpdateAction.Check
    return when {
        run?.state == DeployState.Running ->
            UpdateRowView(value, listOfNotNull("Updating…", run.step).joinToString(" · "), action = UpdateAction.Update, actionEnabled = false)
        !info.available -> UpdateRowView(value, UPDATE_UNAVAILABLE)
        // Un fallo se queda a la vista hasta el siguiente intento: el hub sigue con la versión de antes.
        run?.state == DeployState.Failed ->
            UpdateRowView(value, "Update failed at ${run.step ?: "?"}: ${run.error ?: "?"}", failed = true, action = idleAction)
        behind != null && behind > 0 -> UpdateRowView(value, newChangesText(behind, info.latest), action = UpdateAction.Update)
        // Solo si el hub corre lo que se desplegó; si no, el «done» es viejo.
        run?.state == DeployState.Done && run.commit == info.commit ->
            UpdateRowView(
                value, "Updated to ${run.commit}", action = UpdateAction.Check,
                nodes = run.nodes.orEmpty().map { n -> "${n.name}: ${n.result}" + (n.error?.let { " ($it)" } ?: "") },
            )
        behind == 0 -> UpdateRowView(value, "Up to date", action = UpdateAction.Check)
        else -> UpdateRowView(value, null, action = UpdateAction.Check)
    }
}

/**
 * Fila «Version» de Ajustes → Hub. Comprueba `main` al aparecer (también al volver tras el reinicio
 * de una actualización, porque la fila solo se compone con el hub conectado) y consulta cada 2 s mientras corre.
 */
@Composable
fun UpdateRow(access: UpdateAccess) {
    var info by remember { mutableStateOf<DeployInfo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun run(call: suspend () -> DeployInfo) = scope.launch {
        busy = true
        error = null
        runCatching { call() }.onSuccess { info = it }.onFailure { error = it.message ?: "Couldn't reach the hub." }
        busy = false
    }
    LaunchedEffect(Unit) { run(access.check) }
    val running = info?.status?.state == DeployState.Running
    LaunchedEffect(running) {
        while (running) {
            delay(2_000)
            runCatching { access.status() }.onSuccess { info = it }
        }
    }
    val view = info?.let(::updateRowView)
    Column(Modifier.testTag("settings_version")) {
        SettingRow("Version") {
            view?.let { Text(it.value, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted) }
            when (view?.action) {
                UpdateAction.Check -> SecondaryPill("Check", { run(access.check) }, Modifier.testTag("update_check"), enabled = !busy)
                UpdateAction.Update -> PrimaryPill(
                    "Update",
                    { run { access.start(); access.status() } },
                    Modifier.testTag("update_start"),
                    enabled = !busy && view.actionEnabled,
                )
                null -> {}
            }
        }
        view?.detail?.let {
            Text(
                it,
                Modifier.testTag(if (view.failed) "update_error" else "update_detail"),
                style = MaterialTheme.typography.bodyMedium,
                color = if (view.failed) Potion.colors.err else Potion.colors.muted,
            )
        }
        view?.nodes?.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted) }
        error?.let { Text(it, Modifier.testTag("update_error"), style = MaterialTheme.typography.bodyMedium, color = Potion.colors.err) }
    }
}
