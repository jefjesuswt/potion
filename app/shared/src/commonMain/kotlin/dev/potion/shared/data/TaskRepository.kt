package dev.potion.shared.data

import dev.potion.shared.client.HubApi
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Requests
import dev.potion.shared.protocol.TaskOutput
import dev.potion.shared.protocol.TaskOutputPayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** Comandos que los agentes tienen en segundo plano, los más nuevos primero. Se recargan al conectar. */
class TaskRepository(private val api: HubApi, scope: CoroutineScope) {
    private val _tasks = MutableStateFlow<List<BackgroundTask>>(emptyList())
    val tasks: StateFlow<List<BackgroundTask>> = _tasks.asStateFlow()

    init {
        scope.onMessage(api) { msg -> if (msg is HubMessage.TaskChanged) upsert(msg.task) }
        scope.onEachConnect(api) { _tasks.value = api.call(Requests.TasksList, Requests.NoPayload) }
    }

    /** El final de su salida; null si la sesión ya no vive y no se puede leer. */
    suspend fun output(task: BackgroundTask): TaskOutput? = api.call(Requests.TaskOutputGet, TaskOutputPayload(task.sessionId, task.taskId))

    /** Detiene una tarea en curso (idempotente si ya terminó). */
    suspend fun stop(task: BackgroundTask): BackgroundTask =
        api.call(Requests.TaskStop, TaskOutputPayload(task.sessionId, task.taskId)).also { upsert(it) }

    private fun upsert(t: BackgroundTask) = _tasks.update { list ->
        val same = { o: BackgroundTask -> o.sessionId == t.sessionId && o.taskId == t.taskId }
        if (list.any(same)) list.map { if (same(it)) t else it } else listOf(t) + list
    }
}
