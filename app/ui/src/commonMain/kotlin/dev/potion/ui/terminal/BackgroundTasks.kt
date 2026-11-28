package dev.potion.ui.terminal

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubError
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.data.SessionRepository
import dev.potion.shared.data.TaskRepository
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.TaskOutput
import dev.potion.shared.protocol.TaskStatus
import dev.potion.ui.board.ago
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.monoFamily
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.time.Clock

/** Cuántas terminadas se ven en el sidebar, además de todas las que siguen corriendo. */
private const val ENDED_SHOWN = 3
private const val POLL_MS = 1_000L

/** Las del sidebar: todas las que corren y las últimas terminadas. */
fun sidebarTasks(tasks: List<BackgroundTask>): List<BackgroundTask> =
    tasks.filter { it.status == TaskStatus.Running } + tasks.filter { it.status != TaskStatus.Running }.take(ENDED_SHOWN)

/**
 * Sección del sidebar con los comandos que los agentes tienen en segundo plano (Bash con
 * `run_in_background`). Tocar uno abre su salida, que se refresca sola mientras corre.
 */
@Composable
fun BackgroundTasksSection(tasks: TaskRepository, sessions: SessionRepository) {
    val all by tasks.tasks.collectAsState()
    val list = sidebarTasks(all)
    if (list.isEmpty()) return
    val titles by sessions.sessions.collectAsState()
    var open by remember { mutableStateOf<BackgroundTask?>(null) }
    val now = Clock.System.now().toEpochMilliseconds()
    Column(Modifier.fillMaxWidth().padding(bottom = 8.dp).testTag("background_tasks")) {
        Text(
            "Background tasks · ${all.count { it.status == TaskStatus.Running }} running",
            style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted,
            modifier = Modifier.padding(start = 16.dp, top = 4.dp, bottom = 4.dp),
        )
        list.forEach { t -> TaskRow(t, titles.firstOrNull { it.id == t.sessionId }?.title, ago(t.endedAt ?: t.startedAt, now)) { open = t } }
    }
    open?.let { t ->
        val live = all.firstOrNull { it.sessionId == t.sessionId && it.taskId == t.taskId } ?: t
        TaskOutputDialog(live, { tasks.output(live) }, onStop = { tasks.stop(live) }) { open = null }
    }
}

@Composable
private fun TaskRow(t: BackgroundTask, sessionTitle: String?, when_: String, onClick: () -> Unit) {
    val c = Potion.colors
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 6.dp).testTag("task:${t.taskId}"),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).background(t.status.color(), androidx.compose.foundation.shape.CircleShape))
        Column(Modifier.weight(1f)) {
            Text(t.description, style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily()), color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(sessionTitle, when_).joinToString(" · "), style = MaterialTheme.typography.labelSmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** La salida de una tarea, refrescada cada segundo mientras corre. */
@Composable
fun TaskOutputDialog(
    task: BackgroundTask,
    read: suspend () -> TaskOutput?,
    onStop: (suspend () -> Unit)? = null,
    onDismiss: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var output by remember { mutableStateOf<TaskOutput?>(null) }
    var gone by remember { mutableStateOf(false) }
    var stopping by remember(task.sessionId, task.taskId) { mutableStateOf(false) }
    var stopError by remember(task.sessionId, task.taskId) { mutableStateOf<String?>(null) }
    LaunchedEffect(task.status) {
        do {
            runCatching { read() }.onSuccess { if (it == null) gone = true else output = it }
            if (task.status != TaskStatus.Running || gone) break
            delay(POLL_MS)
        } while (true)
    }
    PotionDialog(
        title = task.description,
        onDismiss = onDismiss,
        actions = {
            if (task.status == TaskStatus.Running && onStop != null) {
                SecondaryPill(
                    "Stop",
                    onClick = {
                        stopping = true
                        stopError = null
                        scope.launch {
                            try {
                                onStop()
                            } catch (e: HubError) {
                                stopError = e.message
                            } catch (e: HubUnavailable) {
                                stopError = e.message ?: "Can't reach the hub."
                            } finally {
                                stopping = false
                            }
                        }
                    },
                    modifier = Modifier.testTag("stop_task_btn"),
                    enabled = !stopping,
                )
            }
            TextButton(onDismiss) { Text("Close") }
        },
        titleAction = { StatusPill(task.status.label(), task.status.tone()) },
    ) { mod ->
        Column(mod.testTag("task_output"), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            stopError?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = Potion.colors.err) }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                val o = output
                when {
                    o != null -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (o.truncated) Text("Showing the last 8 KB.", style = MaterialTheme.typography.labelSmall)
                        ReadOnlyTerminal(o.output, Modifier.weight(1f).fillMaxWidth())
                    }
                    gone -> Text("The session that ran it has ended, so its output can't be read anymore.", style = MaterialTheme.typography.bodySmall)
                    else -> Text("Loading…", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

private fun TaskStatus.label() = when (this) {
    TaskStatus.Running -> "running"
    TaskStatus.Completed -> "done"
    TaskStatus.Failed -> "failed"
    TaskStatus.Stopped -> "stopped"
}

private fun TaskStatus.tone() = when (this) {
    TaskStatus.Running -> Tone.Info
    TaskStatus.Completed -> Tone.Ok
    TaskStatus.Failed -> Tone.Err
    TaskStatus.Stopped -> Tone.Neutral
}

@Composable
private fun TaskStatus.color() = when (this) {
    TaskStatus.Running -> Potion.colors.info
    TaskStatus.Completed -> Potion.colors.ok
    TaskStatus.Failed -> Potion.colors.err
    TaskStatus.Stopped -> Potion.colors.muted
}
