package dev.potion.ui.components

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Ejecuta una orden al hub y, si falla, lo cuenta en el snackbar en vez de tragarse el error. */
class ActionRunner(private val scope: CoroutineScope, private val snackbar: SnackbarHostState) {
    fun run(block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
            } catch (e: HubError) {
                snackbar.showSnackbar(hubErrorText(e))
            } catch (e: HubUnavailable) {
                snackbar.showSnackbar(e.message ?: "Can't reach the hub.")
            }
        }
    }

    fun notify(message: String) {
        scope.launch { snackbar.showSnackbar(message) }
    }
}

val LocalActions = compositionLocalOf<ActionRunner> { error("Sin ActionRunner: envuelve la app en PotionApp") }

@Composable
fun rememberActionRunner(snackbar: SnackbarHostState): ActionRunner {
    val scope = rememberCoroutineScope()
    return remember(scope, snackbar) { ActionRunner(scope, snackbar) }
}

/**
 * El texto del aviso para un error del hub. Solo se reescriben los códigos cuyo mensaje es técnico; el resto
 * (p. ej. `not_pending`, que dice qué ya no espera: un permiso, un plan, unas preguntas) se muestra tal cual (#46).
 */
internal fun hubErrorText(e: HubError) = when (e.code) {
    "capacity" -> "No free slot: the session is queued."
    "not_live" -> "The session is no longer active."
    "invalid_path" -> "Invalid folder: ${e.message}"
    else -> e.message
}
