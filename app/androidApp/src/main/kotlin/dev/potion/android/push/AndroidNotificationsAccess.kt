package dev.potion.android.push

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.push.NotificationsState
import dev.potion.shared.push.PushDeviceFlags
import dev.potion.shared.push.resolveNotificationsState
import dev.potion.ui.settings.NotificationsAccess
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

class AndroidNotificationsAccess(
    private val context: Context,
    private val graph: PotionGraph,
) : NotificationsAccess {    override val state = MutableStateFlow(load(null, null))
    private var scope: CoroutineScope? = null
    /** Último detalle conocido; hasta saberlo se supone minimal para no pedir actualizar en vano. */
    private var lastDetail: String? = "minimal"
    /** El refresco en curso: se cancela al pedir otro para no pisar un estado más nuevo. */
    private var statusJob: Job? = null

    fun attach(scope: CoroutineScope) {
        this.scope = scope
    }

    override fun refresh() {
        state.value = load(graph.hub.connection.value, lastDetail)
        refreshStatusAsync()
    }

    private fun refreshStatusAsync() {
        statusJob?.cancel()
        statusJob = scope?.launch { runCatching { refreshWithStatus() } }
    }

    suspend fun refreshWithStatus() {
        val connection = graph.hub.connection.value
        // Si falla tras reconectar (carrera con el arranque del hub), se reintenta una vez;
        // el estado se escribe siempre para no quedarse en «Can't reach the hub.» estando conectado.
        var status = if (connection is ConnectionState.Connected) runCatching { graph.push.status() }.getOrNull() else null
        if (connection is ConnectionState.Connected && status == null) {
            kotlinx.coroutines.delay(1_000)
            // Si la conexión cambió durante la espera, este resultado ya es viejo: no se escribe.
            if (graph.hub.connection.value != connection) return
            status = runCatching { graph.push.status() }.getOrNull()
        }
        // null con hub conectado = anterior a la 0052 (o push apagado): pide actualizar.
        lastDetail = status?.detail
        state.value = load(connection, lastDetail)
    }

    private fun load(connection: ConnectionState?, detail: String?): NotificationsState {
        val appCtx = context.applicationContext
        val manager = appCtx.getSystemService(NotificationManager::class.java)
        // areNotificationsEnabled existe desde API 24 y el minSdk es 26: vale en todas.
        // En Android 8-12 el usuario también puede bloquearlas desde ajustes del sistema.
        val power = appCtx.getSystemService(PowerManager::class.java)
        return resolveNotificationsState(
            connection,
            detail,
            PushDeviceFlags(
                notificationsBlocked = manager?.areNotificationsEnabled() == false,
                paired = connection != null && connection !is ConnectionState.NotPaired,
                serviceOn = NotificationRelayService.isEnabled(appCtx),
                batteryUnrestricted = power?.isIgnoringBatteryOptimizations(appCtx.packageName) != false,
            ),
        )
    }

    override fun enable() {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            (context as? Activity)?.let {
                ActivityCompat.requestPermissions(it, arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 41)
            }
        }
        NotificationRelayService.start(context.applicationContext)
        refresh()
    }

    override fun disable() {
        NotificationRelayService.stop(context.applicationContext)
        refresh()
    }

    override fun sendTest() {
        scope?.launch { runCatching { graph.push.test() } }
    }

    override fun retry() {
        graph.hub.retryNow()
        refreshStatusAsync()
    }

    override fun openSystemSettings() {
        val intent = if (Build.VERSION.SDK_INT >= 26) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    override fun allowBackground() {
        val intent = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${context.packageName}"),
        )
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(intent) }
    }
}

/** Estado real del teléfono y del hub (decisión 0052 §7, opción a). */
@Composable
fun rememberAndroidNotificationsAccess(
    graph: PotionGraph,
    onAccess: (AndroidNotificationsAccess) -> Unit = {},
): NotificationsAccess {
    val context = LocalContext.current
    val connection by graph.hub.connection.collectAsState()
    val access = remember(graph, context) {
        AndroidNotificationsAccess(context, graph).also {
            it.attach(graph.scope)
            onAccess(it)
        }
    }
    // La conexión manda: al cambiar, se relee el estado (incluido push.status).
    LaunchedEffect(connection) {
        runCatching { access.refreshWithStatus() }
    }
    return access
}
