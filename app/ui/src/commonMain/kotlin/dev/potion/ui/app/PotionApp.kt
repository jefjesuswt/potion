package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.ui.components.PotionNoticesHost
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.pairing.PairingScreen
import dev.potion.ui.playful.Reactions
import dev.potion.ui.playful.watchHubReactions
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme

/** Raíz de la UI, común a Android y escritorio. [defaultHubUrl] sugiere la URL al emparejar. */
@Composable
fun PotionApp(graph: PotionGraph, defaultHubUrl: String = "ws://127.0.0.1:7317/ws") {
    val theme by graph.theme.collectAsState()
    PotionTheme(theme) {
        val snackbar = remember { SnackbarHostState() }
        val actions = rememberActionRunner(snackbar)
        val reactions = rememberReactions(graph)
        val connection by graph.hub.connection.collectAsState()
        ProvideAppLocals(graph, actions, reactions) {
            Scaffold(
                snackbarHost = { PotionNoticesHost(snackbar, reactions) },
                containerColor = Potion.colors.bg,
                // Cada pantalla aplica screenInsets para pintar detrás de las barras del sistema.
                contentWindowInsets = WindowInsets(0),
            ) { _ ->
                when (connection) {
                    ConnectionState.NotPaired, ConnectionState.Unauthorized -> Box(Modifier.screenInsets(Potion.colors.bg)) {
                        PairingScreen(
                            initialUrl = graph.endpoint.value?.url ?: defaultHubUrl,
                            rejected = connection == ConnectionState.Unauthorized,
                            onPair = graph::pair,
                            onPairWithPin = graph::pairWithPin,
                        )
                    }
                    else -> Workspace(graph, connection)
                }
            }
        }
    }
}

/** Las reacciones del modo lúdico, con las del tablero y las rutinas escuchando mientras vive la app. */
@Composable
private fun rememberReactions(graph: PotionGraph): Reactions {
    val scope = rememberCoroutineScope()
    val reactions = remember(graph, scope) {
        Reactions(scope, mode = { graph.playfulMode.value }) { id -> graph.personas.personas.value.firstOrNull { it.id == id } }
    }
    LaunchedEffect(reactions) { watchHubReactions(graph.board.cards, graph.routines.routines, reactions) }
    return reactions
}

/** El espacio de trabajo una vez emparejado: ancho (sidebar + área principal) o de móvil (portada + pantallas). */
@Composable
private fun Workspace(graph: PotionGraph, connection: ConnectionState) {
    val sessions by graph.sessions.sessions.collectAsState()
    val nav = rememberWorkspaceNavigator(sessions)
    val data = rememberWorkspaceData(graph, nav.search)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (maxWidth >= 840.dp) WideLayout(graph, data, nav, connection) else PhoneLayout(graph, data, nav, connection)
    }
}

/** Fondo de pantalla completa (también detrás de las barras del sistema) y contenido apartado de ellas y del teclado. */
@Composable
internal fun Modifier.screenInsets(color: Color): Modifier =
    fillMaxSize().background(color).windowInsetsPadding(WindowInsets.safeDrawing)
