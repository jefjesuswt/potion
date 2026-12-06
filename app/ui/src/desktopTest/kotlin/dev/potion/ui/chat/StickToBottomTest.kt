package dev.potion.ui.chat

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Chat que sigue lo nuevo solo si estás al fondo (docs/features/chat.md, estado 3), también mientras el agente escribe. */
@OptIn(ExperimentalTestApi::class)
class StickToBottomTest {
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

    /** Mientras el agente escribe: crece el último mensaje, cambia el nº de items y sale/entra la fila «thinking». */
    @Test fun elBotonLlevaAlFinalMientrasElAgenteEscribe() = runComposeUiTest {
        val msgs = mutableStateListOf(*Array(120) { "m$it" to 40 })
        val thinking = mutableStateOf(true)
        lateinit var list: LazyListState
        setContent {
            PotionTheme(dark = true) {
                list = rememberLazyListState()
                val stick = rememberStickToBottom(list, "s1", listOf(msgs.size, msgs.lastOrNull(), thinking.value))
                Box(Modifier.height(300.dp)) {
                    LazyColumn(Modifier.fillMaxSize().testTag("chat"), state = list) {
                        items(msgs, key = { it.first }) { (k, h) -> Text(k, Modifier.height(h.dp)) }
                        if (thinking.value) item(key = "thinking") { Text("X is thinking…", Modifier.height(30.dp)) }
                    }
                    JumpToLatest(stick, writing = true, Modifier.align(Alignment.BottomEnd))
                }
            }
        }
        waitForIdle()
        onNodeWithTag("chat").performTouchInput { repeat(8) { swipeDown() } }
        waitForIdle()
        assertTrue(list.firstVisibleItemIndex < 100, "Subió")
        onNodeWithTag("jump_to_latest").assertIsDisplayed()

        mainClock.autoAdvance = false
        onNodeWithTag("jump_to_latest").performClick()
        var n = 0
        repeat(120) { frame ->
            mainClock.advanceTimeByFrame()
            if (frame % 3 == 0) runOnIdle {
                n++
                // delta: crece el último mensaje; de vez en cuando entra uno nuevo y la fila thinking parpadea
                if (n % 5 == 0) { msgs += "n$n" to 20; thinking.value = true }
                else { val l = msgs.lastIndex; msgs[l] = msgs[l].first to msgs[l].second + 10; thinking.value = n % 4 != 0 }
            }
        }
        mainClock.autoAdvance = true
        waitForIdle()
        assertTrue(!list.canScrollForward, "Debe quedar al final, no en ${list.firstVisibleItemIndex} de ${msgs.size}")
        onNodeWithTag("jump_to_latest").assertDoesNotExist()
    }
}
