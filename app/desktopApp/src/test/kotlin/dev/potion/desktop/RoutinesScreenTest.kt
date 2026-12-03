package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.RoutineRepository
import dev.potion.shared.protocol.Empty
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineDraft
import dev.potion.shared.protocol.RoutineIdPayload
import dev.potion.shared.protocol.RoutineRun
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineRunsPayload
import dev.potion.shared.protocol.RoutineSavePayload
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.shared.protocol.RoutineTrigger
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.routines.RoutinesScreen
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals

/** Hub falso que registra llamadas de rutinas (`routines.list`, `routine.save`, `routine.run`, `routine.runs`, `routine.delete`). */
private class FakeRoutinesHub(initial: List<Routine> = emptyList()) : HubApi {
    override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
    override val messages = MutableSharedFlow<HubMessage>(extraBufferCapacity = 64)

    var routines = initial.toMutableList()
    var runsByRoutine = mutableMapOf<String, List<RoutineRun>>()
    val saved = mutableListOf<RoutineDraft>()
    val runNowIds = mutableListOf<String>()
    val deletedIds = mutableListOf<String>()

    @Suppress("UNCHECKED_CAST")
    override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = when (request.type) {
        "routines.list" -> routines.toList()
        "routine.save" -> {
            val draft = (payload as RoutineSavePayload).routine
            saved += draft
            val id = draft.id ?: "rt-${saved.size}"
            val updated = Routine(
                id = id,
                name = draft.name,
                personaId = draft.personaId,
                projectDir = draft.projectDir,
                prompt = draft.prompt,
                schedule = draft.schedule,
                enabled = draft.enabled,
                nextRunAt = if (draft.enabled) System.currentTimeMillis() + 3_600_000L else null,
                createdAt = 1_000L,
                updatedAt = 2_000L,
            )
            routines.removeAll { it.id == id }
            routines.add(0, updated)
            updated
        }
        "routine.run" -> {
            val id = (payload as RoutineIdPayload).routineId
            runNowIds += id
            RoutineRun(
                id = "run-${runNowIds.size}",
                routineId = id,
                sessionId = "s-run-${runNowIds.size}",
                trigger = RoutineTrigger.Manual,
                status = RoutineRunStatus.Running,
                startedAt = System.currentTimeMillis(),
            )
        }
        "routine.runs" -> {
            val p = payload as RoutineRunsPayload
            runsByRoutine[p.routineId].orEmpty()
        }
        "routine.delete" -> {
            val id = (payload as RoutineIdPayload).routineId
            deletedIds += id
            routines.removeAll { it.id == id }
            Empty
        }
        else -> Empty
    } as R
}

@OptIn(ExperimentalTestApi::class)
class RoutinesScreenTest {
    private val personas = listOf(
        PersonaSummary("ada", "Ada", "coordinador", "opus"),
        PersonaSummary("kai", "Kai", "worker", "sonnet"),
    )

    private val sampleRoutine = Routine(
        id = "rt-1",
        name = "Daily audit",
        personaId = "ada",
        projectDir = "/code/potion",
        prompt = "Check blocked cards.",
        schedule = RoutineSchedule.Daily(9, 0),
        enabled = true,
        nextRunAt = System.currentTimeMillis() + 7_200_000L,
        lastStatus = RoutineRunStatus.Success,
        createdAt = 1_000L,
        updatedAt = 2_000L,
    )

    @Test fun listaVaciaMuestraNoRoutinesYet() = runComposeUiTest {
        val hub = FakeRoutinesHub()
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 640.dp)) {
                    RoutinesScreen(repo, personas)
                }
            }
        }
        waitForIdle()
        onNodeWithTag("routines_empty").assertIsDisplayed()
        onNodeWithText("No routines yet").assertIsDisplayed()
        onNodeWithTag("routine_new").assertIsDisplayed()
    }

    @Test fun conRutinaMuestraNombreInterruptorYRunNowEnviaRoutineRun() = runComposeUiTest {
        val hub = FakeRoutinesHub(listOf(sampleRoutine))
        hub.runsByRoutine["rt-1"] = listOf(
            RoutineRun("run-0", "rt-1", "s-99", RoutineTrigger.Schedule, RoutineRunStatus.Success, System.currentTimeMillis() - 60_000L),
        )
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 640.dp)) {
                    RoutinesScreen(repo, personas)
                }
            }
        }
        waitForIdle()
        onNodeWithTag("routines_list").assertIsDisplayed()
        onNodeWithTag("routine_item_rt-1").assertIsDisplayed()
        onNodeWithText("Daily audit").assertIsDisplayed()
        onNodeWithTag("routine_toggle_rt-1").assertIsDisplayed()

        onNodeWithTag("routine_run_rt-1").performClick()
        waitForIdle()
        assertEquals(listOf("rt-1"), hub.runNowIds)

        onNodeWithTag("routine_runs_toggle_rt-1").performClick()
        waitForIdle()
        onNodeWithTag("routine_runs_rt-1").assertIsDisplayed()
        onNodeWithText("Run history").assertIsDisplayed()

        onNodeWithTag("routine_toggle_rt-1").performClick()
        waitForIdle()
        assertEquals(false, hub.saved.last().enabled)
        onNodeWithText("Paused").assertIsDisplayed()
    }

    @Test fun guardarDesdeEditorEnviaRoutineSaveConLosCampos() = runComposeUiTest {
        val hub = FakeRoutinesHub()
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 720.dp)) {
                    RoutinesScreen(repo, personas)
                }
            }
        }
        waitForIdle()
        onNodeWithTag("routine_new").performClick()
        waitForIdle()
        onNodeWithTag("routine_editor").assertIsDisplayed()

        onNodeWithTag("routine_name").performTextInput("Nightly gates")
        onNodeWithTag("routine_persona_kai").performClick()
        onNodeWithTag("routine_project").performTextInput("/repo/potion")
        onNodeWithTag("routine_prompt").performTextInput("Run fast gates and report failures.")
        onNodeWithTag("routine_kind_interval").performScrollTo().performClick()
        waitForIdle()
        onNodeWithTag("routine_every").performScrollTo().performTextClearance()
        onNodeWithTag("routine_every").performTextInput("30")
        onNodeWithTag("routine_save").performClick()
        waitForIdle()

        assertEquals(1, hub.saved.size)
        val draft = hub.saved.single()
        assertEquals("Nightly gates", draft.name)
        assertEquals("kai", draft.personaId)
        assertEquals("/repo/potion", draft.projectDir)
        assertEquals("Run fast gates and report failures.", draft.prompt)
        assertEquals(RoutineSchedule.Interval(30), draft.schedule)
        assertEquals(true, draft.enabled)
        onNodeWithText("Nightly gates").assertIsDisplayed()
    }

    @Test fun borrarEnviaRoutineDelete() = runComposeUiTest {
        val hub = FakeRoutinesHub(listOf(sampleRoutine))
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 720.dp)) {
                    RoutinesScreen(repo, personas)
                }
            }
        }
        waitForIdle()
        onNodeWithTag("routine_item_rt-1").performClick()
        waitForIdle()
        onNodeWithTag("routine_editor").assertIsDisplayed()

        onNodeWithTag("routine_delete").performClick()
        waitForIdle()

        assertEquals(listOf("rt-1"), hub.deletedIds)
        onNodeWithText("No routines yet").assertIsDisplayed()
    }

    @Test fun historialMuestraTituloDeSesionORunEnVezDelId() = runComposeUiTest {
        val hub = FakeRoutinesHub(listOf(sampleRoutine))
        // 2026-11-28 09:05 UTC
        val ts = 1_795_856_700_000L
        hub.runsByRoutine["rt-1"] = listOf(
            RoutineRun("run-titled", "rt-1", "s-raw-1", RoutineTrigger.Schedule, RoutineRunStatus.Success, ts),
            RoutineRun("run-untitled", "rt-1", "s-raw-2", RoutineTrigger.Manual, RoutineRunStatus.Success, ts),
        )
        val sessions = listOf(
            SessionSummary("s-raw-1", "ada", "/code/potion", "Ada · Audit blocked cards", SessionState.Idle, createdAt = ts, updatedAt = ts),
            SessionSummary("s-raw-2", "ada", "/code/potion", "", SessionState.Idle, createdAt = ts, updatedAt = ts),
        )
        val opened = mutableListOf<String>()
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 640.dp)) {
                    RoutinesScreen(repo, personas, sessions = sessions, onOpenSession = { opened += it })
                }
            }
        }
        waitForIdle()
        onNodeWithTag("routine_runs_toggle_rt-1").performClick()
        waitForIdle()

        onNodeWithText("Audit blocked cards").assertIsDisplayed()
        onNodeWithText("Run").assertIsDisplayed()
        onNodeWithText("s-raw-1", substring = true).assertDoesNotExist()
        onNodeWithText("s-raw-2", substring = true).assertDoesNotExist()

        onNodeWithText("Audit blocked cards").performClick()
        assertEquals(listOf("s-raw-1"), opened)
    }

    @Test fun rutinaSemanalMuestraNombreDelDiaYProximaEjecucionLegible() = runComposeUiTest {
        val nextAt = System.currentTimeMillis() + 3 * 86_400_000L + 60_000L
        val weekly = sampleRoutine.copy(
            id = "rt-weekly",
            name = "Friday digest",
            schedule = RoutineSchedule.Weekly(5, 17, 30),
            nextRunAt = nextAt,
        )
        val hub = FakeRoutinesHub(listOf(weekly))
        val repo = RoutineRepository(hub, CoroutineScope(Dispatchers.Unconfined))

        setContent {
            PotionTheme(dark = true) {
                Box(Modifier.size(960.dp, 640.dp)) {
                    RoutinesScreen(repo, personas)
                }
            }
        }
        waitForIdle()
        onNodeWithText("Ada · weekly Fri 17:30").assertIsDisplayed()
        onNodeWithText("weekly 5", substring = true).assertDoesNotExist()
        onNodeWithText("next in 3 d").assertIsDisplayed()
        onNodeWithText(nextAt.toString(), substring = true).assertDoesNotExist()
    }
}
