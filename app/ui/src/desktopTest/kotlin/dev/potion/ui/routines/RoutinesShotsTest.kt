package dev.potion.ui.routines

import androidx.compose.material3.Surface
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.RoutineRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.shared.protocol.Routine
import dev.potion.shared.protocol.RoutineAccess
import dev.potion.shared.protocol.RoutineMissedRuns
import dev.potion.shared.protocol.RoutineNotify
import dev.potion.shared.protocol.RoutineRunStatus
import dev.potion.shared.protocol.RoutineSchedule
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import org.jetbrains.skia.EncodedImageFormat
import java.io.File
import kotlin.test.Test

/**
 * Capturas de referencia de la pantalla de rutinas para la comparación con la web (tarjeta J7,
 * docs/visual/compose/routines-<tema>-<tamaño>.png): mismos datos que web/e2e/visual/routines-seed.ts,
 * teléfono 412×915 dp a 2.625 (1080×2400) y tableta 800×1280 dp a 2 (1600×2560). Solo corre si se pide
 * con la carpeta de salida en el entorno:
 * POTION_ROUTINE_SHOTS=<carpeta> ./gradlew :ui:desktopTest --tests '*RoutinesShotsTest*'
 */
class RoutinesShotsTest {
    private val out = System.getenv("POTION_ROUTINE_SHOTS")?.takeIf { it.isNotBlank() }?.let(::File)

    private class Hub(private val routines: List<Routine>) : HubApi {
        override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
        override val messages = MutableSharedFlow<HubMessage>()

        @Suppress("UNCHECKED_CAST")
        override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = routines as R
    }

    private val personas = listOf(
        PersonaSummary("ada", "Ada", "coordinador", "opus", color = "purple"),
        PersonaSummary("kai", "Kai", "worker", "haiku", color = "teal"),
        PersonaSummary("vera", "Vera", "verificador", "haiku", color = "amber"),
        PersonaSummary("rex", "Rex", "revisor", "haiku", color = "red"),
    )

    /** Las cinco rutinas de routines-seed.ts, con las estadísticas que el hub calcula de sus corridas. */
    private fun routines(now: Long): List<Routine> {
        val min = 60_000L
        val h = 60 * min
        val env = "/home/user/coding/demo-app"
        val s = RoutineRunStatus.Success
        val e = RoutineRunStatus.Error
        return listOf(
            Routine(
                id = "rt-deps", name = "Dependency audit", personaId = "kai", projectDir = env,
                prompt = "Check outdated dependencies and open a card if a major bump is pending.",
                schedule = RoutineSchedule.Cron("0 9 * * 1-5"), enabled = true, timezone = "America/Caracas",
                access = RoutineAccess(commands = listOf("npm outdated", "git status")),
                nextRunAt = now + 2 * h + 5 * min, lastRunAt = now - 14 * h, lastStatus = s,
                recent = listOf(s, s, s, s, s), lastSummary = "2 minor bumps, nothing risky", lastDurationMs = 42_000,
                createdAt = 1, updatedAt = 1,
            ),
            Routine(
                id = "rt-repo", name = "Repo status", personaId = "vera", projectDir = env,
                prompt = "Run git status and summarize uncommitted changes.",
                schedule = RoutineSchedule.Cron("30 8 * * 1-5"), enabled = true, timezone = "Europe/Madrid",
                access = RoutineAccess(commands = listOf("git status", "git log")),
                missedRuns = RoutineMissedRuns.Skip, notify = RoutineNotify.Always,
                nextRunAt = now + 20 * h, lastRunAt = now - 3 * h, lastStatus = e,
                recent = listOf(e, e, RoutineRunStatus.Missed, s), failureStreak = 2,
                lastSummary = "git log: not allowed with a pipe", lastDurationMs = 8_000, createdAt = 2, updatedAt = 2,
            ),
            Routine(
                id = "rt-cleanup", name = "Weekly cleanup", personaId = "kai", projectDir = null,
                prompt = "Delete merged worktree branches older than two weeks.",
                schedule = RoutineSchedule.Weekly(5, 17, 30), enabled = true, access = RoutineAccess(edits = true),
                nextRunAt = now + 72 * h, createdAt = 3, updatedAt = 3,
            ),
            Routine(
                id = "rt-gates", name = "Gates check", personaId = "kai", projectDir = env,
                prompt = "Run the quick gates and report anything that fails.",
                schedule = RoutineSchedule.Interval(120), enabled = false,
                access = RoutineAccess(web = true, commands = listOf("bun test")), notify = RoutineNotify.Never,
                lastRunAt = now - 30 * h, lastStatus = e, recent = listOf(e, s), failureStreak = 1,
                lastSummary = "2 tests failed", lastDurationMs = 95_000, createdAt = 4, updatedAt = 4,
            ),
            Routine(
                id = "rt-smoke", name = "Nightly smoke", personaId = "rex", projectDir = env,
                prompt = "Open the app, sign in and check the board loads.",
                schedule = RoutineSchedule.Once(now - 2 * min), enabled = true, access = RoutineAccess(web = true),
                lastRunAt = now - 2 * min, lastStatus = RoutineRunStatus.Running, recent = listOf(RoutineRunStatus.Running),
                createdAt = 5, updatedAt = 5,
            ),
        )
    }

    private data class Shot(val device: String, val w: Int, val h: Int, val density: Float)

    @Test
    fun shots() {
        val dir = out ?: return
        dir.mkdirs()
        val repo = RoutineRepository(Hub(routines(System.currentTimeMillis())), CoroutineScope(Dispatchers.Unconfined))
        for (shot in listOf(Shot("phone", 412, 915, 2.625f), Shot("tablet", 800, 1280, 2f))) {
            for (dark in listOf(false, true)) {
                val scene = ImageComposeScene((shot.w * shot.density).toInt(), (shot.h * shot.density).toInt(), Density(shot.density)) {
                    PotionTheme(dark = dark) {
                        // Como en la app: el texto sin color propio hereda el del fondo (fg).
                        Surface(color = Potion.colors.bg, contentColor = Potion.colors.fg) {
                            RoutinesScreen(repo, personas, wide = false, onBack = {})
                        }
                    }
                }
                scene.render(0)
                val img = scene.render(1_000_000_000)
                val theme = if (dark) "dark" else "light"
                File(dir, "routines-$theme-${shot.device}.png").writeBytes(img.encodeToData(EncodedImageFormat.PNG)!!.bytes)
                scene.close()
            }
        }
    }
}
