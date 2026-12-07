package dev.potion.desktop

import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import dev.potion.ui.board.SteerWorkerCard
import dev.potion.ui.components.LocalActions
import dev.potion.ui.components.rememberActionRunner
import dev.potion.ui.theme.PotionTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** «Message the worker» desde el detalle (docs/features/steer-desde-la-tarjeta.md). Sin hub: el envío es falso. */
@OptIn(ExperimentalTestApi::class)
class SteerWorkerTest {
    @Composable
    private fun frame(cardId: String, onSteer: (String, () -> Unit, () -> Unit) -> Unit) {
        PotionTheme(dark = true) {
            CompositionLocalProvider(LocalActions provides rememberActionRunner(remember { SnackbarHostState() })) {
                SteerWorkerCard(cardId, "Kai", onSteer)
            }
        }
    }

    @Test fun elBorradorNoViajaDeTarjeta() = runComposeUiTest {
        val sent = mutableListOf<String>()
        var id by mutableStateOf("a")
        setContent { frame(id) { t, _, _ -> sent += t } }
        onNodeWithTag("steer_field").performTextInput("para Kai")
        id = "b"
        waitForIdle()
        onNodeWithTag("steer_field").assertTextEquals("")
        assertTrue(sent.isEmpty(), "nada viaja a otra tarjeta: $sent")
    }

    @Test fun enviadoVaciaElCampoConAck() = runComposeUiTest {
        var ack: (() -> Unit)? = null
        val sent = mutableListOf<String>()
        setContent { frame("a") { t, ok, _ -> sent += t; ack = ok } }
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").performClick()
        assertEquals(listOf("hola"), sent)
        ack!!()
        onNodeWithTag("steer_field").assertTextEquals("")
    }

    @Test fun errorConservaElTexto() = runComposeUiTest {
        setContent { frame("a") { _, _, _ -> } }
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").performClick()
        onNodeWithTag("steer_field").assertTextEquals("hola")
    }

    @Test fun ackTardioNoBorraLoNuevo() = runComposeUiTest {
        var ack: (() -> Unit)? = null
        setContent { frame("a") { _, ok, _ -> ack = ok } }
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").performClick()
        onNodeWithTag("steer_field").performTextInput(" y mas")
        ack!!()
        onNodeWithTag("steer_field").assertTextEquals("hola y mas")
    }

    @Test fun dobleClicMandaUnaSolaVez() = runComposeUiTest {
        val sent = mutableListOf<String>()
        setContent { frame("a") { t, _, _ -> sent += t } }
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").performClick()
        onNodeWithTag("steer_send_btn").performClick()
        assertEquals(listOf("hola"), sent)
    }

    @Test fun errorReactivaElBoton() = runComposeUiTest {
        var fail: (() -> Unit)? = null
        setContent { frame("a") { _, _, no -> fail = no } }
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").performClick()
        fail!!()
        onNodeWithTag("steer_send_btn").assertIsEnabled()
    }

    @Test fun elBotonSoloSeActivaConTexto() = runComposeUiTest {
        setContent { frame("a") { _, _, _ -> } }
        onNodeWithTag("steer_send_btn").assertIsNotEnabled()
        onNodeWithTag("steer_field").performTextInput("hola")
        onNodeWithTag("steer_send_btn").assertIsEnabled()
    }
}
