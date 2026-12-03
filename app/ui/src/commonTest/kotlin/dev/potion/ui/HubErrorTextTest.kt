package dev.potion.ui

import dev.potion.shared.client.HubError
import dev.potion.ui.components.hubErrorText
import kotlin.test.Test
import kotlin.test.assertEquals

/** #46: `not_pending` muestra el mensaje del hub, que dice qué ya no espera (permiso, plan o preguntas). */
class HubErrorTextTest {
    @Test fun notPendingShowsTheHubMessage() {
        assertEquals("The agent is no longer waiting for this plan.", hubErrorText(HubError("not_pending", "The agent is no longer waiting for this plan.")))
        assertEquals("No free slot: the session is queued.", hubErrorText(HubError("capacity", "x")))
    }
}
