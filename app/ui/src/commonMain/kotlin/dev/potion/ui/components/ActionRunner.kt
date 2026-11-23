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
                snackbar.showSnackbar(errorText(e))
            } catch (e: HubUnavailable) {
                snackbar.showSnackbar(e.message ?: "Sin conexión con el hub.")
            }
        }
    }

    fun notify(message: String) {
        scope.launch { snackbar.showSnackbar(message) }
    }

    private fun errorText(e: HubError) = when (e.code) {
        "capacity" -> "No hay hueco: la sesión queda en cola. ${e.message}"
        "not_live" -> "La sesión ya no está activa."
        "not_pending" -> "Ese permiso ya se resolvió."
        "invalid_path" -> "Carpeta no válida: ${e.message}"
        else -> e.message
    }
}

val LocalActions = compositionLocalOf<ActionRunner> { error("Sin ActionRunner: envuelve la app en PotionApp") }

@Composable
fun rememberActionRunner(snackbar: SnackbarHostState): ActionRunner {
    val scope = rememberCoroutineScope()
    return remember(scope, snackbar) { ActionRunner(scope, snackbar) }
}
