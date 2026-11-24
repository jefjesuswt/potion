package dev.potion.desktop

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import dev.potion.ui.components.PotionSnackbarHost
import dev.potion.ui.components.SNACKBAR_MAX_LINES
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertTrue

/** Un aviso largo en una pantalla de móvil no crece: se corta en [SNACKBAR_MAX_LINES] líneas. */
@OptIn(ExperimentalTestApi::class)
class SnackbarTest {
    @Test fun unAvisoLargoSeCortaEnDosLineas() = runComposeUiTest {
        val long = "Added to Backlog: «Rule: El estado 'esperando permiso' no se distingue en modo oscuro» " + "y más texto ".repeat(20)
        setContent {
            val state = remember { SnackbarHostState() }
            LaunchedEffect(Unit) { state.showSnackbar(long) }
            PotionTheme(dark = true) { Box(Modifier.width(360.dp)) { PotionSnackbarHost(state) } }
        }
        val shown = hasText(long, substring = true)
        waitUntil(timeoutMillis = 2_000) { onAllNodes(shown).fetchSemanticsNodes().isNotEmpty() }
        val layouts = mutableListOf<TextLayoutResult>()
        onAllNodes(shown).fetchSemanticsNodes().first().config.getOrNull(SemanticsActions.GetTextLayoutResult)?.action?.invoke(layouts)
        val lines = layouts.first().lineCount
        assertTrue(lines <= SNACKBAR_MAX_LINES, "El aviso ocupa $lines líneas")
    }
}
