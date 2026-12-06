package dev.potion.android

import android.graphics.Color
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import dev.potion.android.push.AndroidNotificationsAccess
import dev.potion.android.push.rememberAndroidNotificationsAccess
import dev.potion.ui.app.PotionApp
import dev.potion.ui.settings.LocalNotificationsAccess

@OptIn(ExperimentalComposeUiApi::class)
class MainActivity : ComponentActivity() {
    private val graph get() = (application as PotionApplication).graph
    /** Acceso vigente a notificaciones, para releer el estado al volver de los ajustes del sistema. */
    private var notifications: AndroidNotificationsAccess? = null
    private val localNetworkPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) graph.hub.retryNow()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        requestLocalNetworkIfNeeded()
        setContent {
            val theme by graph.theme.collectAsState()
            val dark = theme.isDark(isSystemInDarkTheme())
            SideEffect {
                val style = if (dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }
            // Los test tags de Compose salen como resource-id para uiautomator: así verify-potion-android
            // pulsa por tag y no por texto ni coordenadas (docs/decisions/0045).
            Box(Modifier.semantics { testTagsAsResourceId = true }) {
                val access = rememberAndroidNotificationsAccess(graph, onAccess = { notifications = it })
                CompositionLocalProvider(LocalNotificationsAccess provides access) {
                    PotionApp(graph, defaultHubUrl = "ws://100.")
                }
            }
        }
    }

    private fun requestLocalNetworkIfNeeded() {
        if (Build.VERSION.SDK_INT < 37) return
        val perm = "android.permission.ACCESS_LOCAL_NETWORK"
        if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {
            localNetworkPermission.launch(perm)
        }
    }

    // En segundo plano, el hub manda push (ntfy) en lugar de esperar a que mires la app.
    override fun onStart() {
        super.onStart()
        graph.hub.setForeground(true)
    }

    override fun onResume() {
        super.onResume()
        // Al volver de los ajustes del sistema, el permiso o la batería pueden haber cambiado.
        notifications?.refresh()
    }

    override fun onStop() {
        graph.hub.setForeground(false)
        super.onStop()
    }
}
