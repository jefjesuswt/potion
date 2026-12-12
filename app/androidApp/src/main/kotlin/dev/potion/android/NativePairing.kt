package dev.potion.android

import android.graphics.Color
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import dev.potion.android.push.rememberAndroidNotificationsAccess
import dev.potion.ui.app.PotionApp
import dev.potion.ui.settings.LocalNotificationsAccess

/** Pairing nativo mínimo: solo la primera vez, antes de que exista un hub en el Keystore. */
@OptIn(ExperimentalComposeUiApi::class)
internal fun MainActivity.showNativePairing() {
    enableEdgeToEdge()
    setContent {
        val theme by graph.theme.collectAsState()
        val dark = theme.isDark(isSystemInDarkTheme())
        SideEffect {
            val style = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
            enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
        }
        Box(Modifier.semantics { testTagsAsResourceId = true }) {
            val access = rememberAndroidNotificationsAccess(graph, onAccess = { notifications = it })
            CompositionLocalProvider(LocalNotificationsAccess provides access) {
                PotionApp(graph, defaultHubUrl = "ws://100.")
            }
        }
    }
}
