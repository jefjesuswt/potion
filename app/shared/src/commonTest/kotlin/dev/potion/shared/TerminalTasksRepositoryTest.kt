package dev.potion.shared

import dev.potion.shared.data.TaskRepository
import dev.potion.shared.data.TerminalRepository
import dev.potion.shared.protocol.BackgroundTask
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.TaskStatus
import dev.potion.shared.protocol.TerminalInfo
import dev.potion.shared.protocol.TerminalOpenPayload
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.ListSerializer
import kotlin.test.Test
import kotlin.test.assertEquals

class TerminalTasksRepositoryTest {
    private fun task(id: String, status: TaskStatus = TaskStatus.Running, at: Long = 1) = BackgroundTask("s1", id, "cmd $id", status, at)

    @Test fun lasTareasSeCarganAlConectarYSeActualizanConTaskChanged() = runTest {
        val api = FakeApi()
        api.answers["tasks.list"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(ListSerializer(BackgroundTask.serializer()), listOf(task("a"))))
        val repo = TaskRepository(api, backgroundScope)
        runCurrent()
        assertEquals(listOf("a"), repo.tasks.value.map { it.taskId })

        api.messages.emit(HubMessage.TaskChanged(task("b", at = 2)))
        api.messages.emit(HubMessage.TaskChanged(task("a", TaskStatus.Failed)))
        runCurrent()
        assertEquals(listOf("b" to TaskStatus.Running, "a" to TaskStatus.Failed), repo.tasks.value.map { it.taskId to it.status })

        api.answers["task.stop"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(BackgroundTask.serializer(), task("b", TaskStatus.Stopped, at = 2)))
        val stopped = repo.stop(task("b", at = 2))
        assertEquals(TaskStatus.Stopped, stopped.status)
        assertEquals(listOf("b" to TaskStatus.Stopped, "a" to TaskStatus.Failed), repo.tasks.value.map { it.taskId to it.status })
    }

    @Test fun abrirLaTerminalOtraVezSeReenganchaALaMismaShellYCerrarlaEmpiezaDeCero() = runTest {
        val api = FakeApi()
        api.answers["terminal.open"] = CompletableDeferred(ProtocolJson.encodeToJsonElement(TerminalInfo.serializer(), TerminalInfo("t1", "zsh", "")))
        val repo = TerminalRepository(api)
        repo.open(80, 24)
        repo.open(100, 30)
        repo.close("t1")
        repo.open(80, 24)
        val opens = api.payloads.filterIsInstance<TerminalOpenPayload>()
        assertEquals(listOf(null, "t1", null), opens.map { it.terminalId })
    }
}
