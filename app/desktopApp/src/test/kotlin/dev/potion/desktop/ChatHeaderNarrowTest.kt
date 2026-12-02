package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.chat.ChatHeader
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertTrue

/** En un móvil, un estado largo («Waiting for permission») no deja el título de la sesión en cero. */
@OptIn(ExperimentalTestApi::class)
class ChatHeaderNarrowTest {
    @Test fun elTituloSigueVisibleMientrasPidePermiso() = runComposeUiTest {
        val session = SessionSummary("s1", "kai", "/code/p", "Kai · Listado de archivos", SessionState.WaitingPermission, createdAt = 1L, updatedAt = 1L)
        setContent {
            PotionTheme(dark = false) {
                Box(Modifier.size(390.dp, 80.dp).background(Potion.colors.bg)) {
                    ChatHeader(
                        session = session, persona = PersonaSummary("kai", "Kai", "worker", "sonnet"), siblings = listOf(session),
                        onSelectSession = {}, onNewSession = {}, onBack = {}, onStopSession = {},
                    )
                }
            }
        }
        waitForIdle()
        val title = onNodeWithText("Listado de archivos", useUnmergedTree = true).getBoundsInRoot()
        assertTrue(title.right - title.left >= 60.dp, "session title squeezed to ${title.right - title.left}")
    }
}
