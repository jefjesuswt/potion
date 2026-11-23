package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.Request
import dev.potion.ui.environment.Environment
import dev.potion.ui.environment.EnvironmentPicker
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** La bienvenida de un chat nuevo: dónde trabajar, con las opciones a la vista como en Claude Code. */
@OptIn(ExperimentalTestApi::class)
class EnvironmentPickerTest {
    private val dir = File(System.getProperty("potion.e2e.evidence") ?: System.getenv("POTION_E2E_EVIDENCE") ?: "build/composer").apply { mkdirs() }

    // ponytail: no se pulsa Explorar ni Clonar, así que el hub nunca se llama.
    private val noHub = object : HubApi {
        override val connection = MutableStateFlow<ConnectionState>(ConnectionState.NotPaired)
        override val messages = emptyFlow<HubMessage>()
        override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = error("sin hub")
    }

    @Test fun eligeCarpetaOSoloChatear() = runComposeUiTest {
        var chosen: Environment = Environment.Folder("C:\\code\\potion")
        setContent {
            PotionTheme(dark = true) {
                var env by remember { mutableStateOf(chosen) }
                Box(Modifier.fillMaxSize().background(Potion.colors.bg).padding(24.dp), contentAlignment = Alignment.Center) {
                    EnvironmentPicker(env, listOf("C:\\code\\potion", "/home/yo/walroos"), EnvironmentRepository(noHub)) { env = it; chosen = it }
                }
            }
        }
        // Rutas de Windows: solo el nombre de la carpeta.
        onNodeWithText("potion").assertExists()
        onNodeWithText("walroos").performClick()
        assertEquals(Environment.Folder("/home/yo/walroos"), chosen)
        onNodeWithText("No environment").performClick()
        assertEquals(Environment.None, chosen)
        onNodeWithText("Browse folders…").assertExists()
        shot(dir, "e1-entorno")
    }
}
