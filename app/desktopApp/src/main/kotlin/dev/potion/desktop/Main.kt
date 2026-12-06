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
import dev.potion.shared.push.NotificationsState
import dev.potion.ui.app.PotionApp
import dev.potion.ui.settings.LocalNotificationsAccess
import dev.potion.ui.settings.NotificationsAccess
import kotlinx.coroutines.flow.MutableStateFlow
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
        clientName = "desktop",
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
            // En el escritorio no hay notificaciones de sistema (feature map, estado 16).
            val desktopNotifications = remember {
                val state = MutableStateFlow(NotificationsState(desktop = true))
                object : NotificationsAccess {
                    override val state: MutableStateFlow<NotificationsState> = state
                    override fun refresh() = Unit
                    override fun enable() = Unit
                    override fun disable() = Unit
                    override fun sendTest() = Unit
                    override fun retry() = Unit
                    override fun openSystemSettings() = Unit
                    override fun allowBackground() = Unit
                }
            }
            // Sin foco, el hub manda push (ntfy) en vez de contar con que miras la ventana.
            val focused = LocalWindowInfo.current.isWindowFocused
            LaunchedEffect(focused) { graph.hub.setForeground(focused) }
            val base = LocalDensity.current
            val density = if (uiScale != 1f && base.density == 1f) Density(uiScale, base.fontScale) else base
            CompositionLocalProvider(LocalDensity provides density, LocalNotificationsAccess provides desktopNotifications) {
                PotionApp(graph)
            }
        }
    }
}
