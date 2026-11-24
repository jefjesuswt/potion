package dev.potion.desktop

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.shared.protocol.Debate
import dev.potion.shared.protocol.DebateStatus
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.sessions.PersonaGroup
import dev.potion.ui.sessions.SessionList
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test

/** Un debate nuevo se pinta encima de las personas: la barra lateral tiene que subir para que se vea. */
@OptIn(ExperimentalTestApi::class)
class SidebarNewDebateTest {
    private val personas = listOf(
        PersonaSummary("ada", "Ada", "coordinador", "opus", "violet", "flask"),
        PersonaSummary("kai", "Kai", "worker", "sonnet", "teal", "cloud"),
    ) + (1..30).map { PersonaSummary("w$it", "Worker $it", "worker", "sonnet", "teal", "cloud") } // más de lo que cabe: hay scroll

    @Test fun elDebateNuevoQuedaALaVista() = runComposeUiTest {
        var debates by mutableStateOf(emptyList<Debate>())
        setContent {
            PotionTheme(dark = true) {
                Surface(Modifier.fillMaxSize(), color = Potion.colors.bg) {
                    SessionList(
                        PersonaGroup.build(personas, emptyList()), expanded = emptySet(),
                        selectedSessionId = null, draftPersonaId = null, pendingBySession = emptyMap(),
                        onPersonaTap = {}, onNewSession = {}, onSelect = {},
                        debates = debates, personas = personas,
                    )
                }
            }
        }
        onNodeWithText("Ada").assertIsDisplayed()
        debates = listOf(
            Debate(
                id = "d1", topic = "Tabs o espacios", personaIds = listOf("ada", "kai"), maxTurns = 4,
                sessionIds = emptyMap(), turns = emptyList(), round = 0, speaking = "ada",
                status = DebateStatus.Running, endedBy = null, createdAt = 1, updatedAt = 1,
            ),
        )
        waitForIdle()
        onNodeWithText("Tabs o espacios").assertIsDisplayed()
    }
}
