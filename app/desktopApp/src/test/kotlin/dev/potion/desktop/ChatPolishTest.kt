package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.HubMessageCodec
import dev.potion.ui.app.BoardFab
import dev.potion.ui.chat.JumpToLatest
import dev.potion.ui.chat.rememberStickToBottom
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Chat que sigue lo nuevo solo si estás al fondo, el botón del Board en el móvil y el título que manda el hub. */
@OptIn(ExperimentalTestApi::class)
class ChatPolishTest {
    @Test fun alFondoSigueLoNuevoYSiSubesTeQuedasConElBoton() = runComposeUiTest {
        val lines = mutableStateListOf(*Array(40) { "line $it" })
        lateinit var first: () -> Int
        setContent {
            PotionTheme(dark = true) {
                val list = rememberLazyListState()
                first = { list.firstVisibleItemIndex }
                val stick = rememberStickToBottom(list, "s1", lines.toList())
                Box(Modifier.height(300.dp)) {
                    LazyColumn(Modifier.fillMaxSize().testTag("chat"), state = list) { items(lines) { Text(it, Modifier.height(40.dp)) } }
                    JumpToLatest(stick, writing = true, Modifier.align(Alignment.BottomEnd))
                }
            }
        }
        waitForIdle()
        assertTrue(first() > 30, "Empieza al fondo")
        onNodeWithTag("jump_to_latest").assertDoesNotExist()

        // Al fondo: lo nuevo empuja lo viejo.
        runOnIdle { lines += List(10) { "new $it" } }
        waitForIdle()
        assertTrue(first() > 40, "Sigue al fondo tras llegar texto nuevo")

        // El usuario sube: se queda donde está y sale el botón.
        onNodeWithTag("chat").performTouchInput { swipeDown() }
        waitForIdle()
        val where = first()
        assertTrue(where < 45, "Subió")
        runOnIdle { lines += List(10) { "more $it" } }
        waitForIdle()
        assertEquals(where, first())
        onNodeWithTag("jump_to_latest").assertIsDisplayed()

        // El botón vuelve al fondo y vuelve a seguir.
        onNodeWithTag("jump_to_latest").performClick()
        waitForIdle()
        assertTrue(first() > 50, "Vuelve al fondo")
        onNodeWithTag("jump_to_latest").assertDoesNotExist()
    }

    @Test fun elBoardTieneSuBotonConLoQueHayQueConfirmar() = runComposeUiTest {
        var opened = false
        setContent { PotionTheme(dark = true) { BoardFab(2, { opened = true }) } }
        onNodeWithContentDescription("2 to confirm", useUnmergedTree = true).assertIsDisplayed()
        onNodeWithTag("board_fab").performClick()
        assertTrue(opened)
    }

    @Test fun elHubMandaElTituloNuevoEnSessionStatus() {
        val msg = HubMessageCodec.decode("""{"type":"session.status","payload":{"sessionId":"s1","state":"idle","title":"Nova · Arreglar el login"}}""")
        assertEquals("Nova · Arreglar el login", (msg as HubMessage.Status).title)
    }
}
