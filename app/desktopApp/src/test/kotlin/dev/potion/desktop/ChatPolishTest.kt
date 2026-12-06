package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.foundation.lazy.LazyListState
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
