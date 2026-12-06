package dev.potion.desktop

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.loadImageBitmap
import androidx.compose.ui.res.useResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import dev.potion.shared.PotionGraph
import dev.potion.ui.app.PotionApp
import java.io.File

fun main(args: Array<String>) {
    val target = parseLaunchArgs(args, File(System.getProperty("user.home"), ".config/potion"))
    val endpoints = FileEndpointStore(File(target.configDir, "endpoint.json"))
    // Primer arranque o destino explícito (--potion-home / --url + --token): se empareja solo sin pisar la config real.
    when {
        target.explicit != null -> endpoints.save(target.explicit)
        target.discoverHome != null -> LocalHub.discover(mapOf("POTION_HOME" to target.discoverHome))?.let(endpoints::save)
        endpoints.load() == null -> LocalHub.discover()?.let(endpoints::save)
    }
    val graph = PotionGraph(
        endpoints,
        FileSeqStore(File(target.configDir, "last-seq")),
        themeStore = FileThemeStore(File(target.configDir, "theme")),
        reduceMotionStore = FileReduceMotionStore(File(target.configDir, "reduce-motion")),
        playfulModeStore = FilePlayfulModeStore(File(target.configDir, "playful-mode")),
        environmentFilterStore = FileEnvironmentFilterStore(File(target.configDir, "environment-filter")),
    )
    val uiScale = DesktopScale.detect()

    application {
        Window(
            onCloseRequest = { graph.close(); exitApplication() },
            title = "Potion",
            icon = remember { BitmapPainter(useResource("potion-icon.png", ::loadImageBitmap)) },
            state = rememberWindowState(width = 1280.dp, height = 820.dp),
        ) {
            // Sin foco, el hub manda push (ntfy) en vez de contar con que miras la ventana.
            val focused = LocalWindowInfo.current.isWindowFocused
            LaunchedEffect(focused) { graph.hub.setForeground(focused) }
            val base = LocalDensity.current
            val density = if (uiScale != 1f && base.density == 1f) Density(uiScale, base.fontScale) else base
            CompositionLocalProvider(LocalDensity provides density) {
                PotionApp(graph)
            }
        }
    }
}
