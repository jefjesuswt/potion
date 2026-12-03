package dev.potion.shared

import dev.potion.shared.data.withStatus
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.HubMessageCodec
import dev.potion.shared.protocol.PermissionMode
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import kotlin.test.Test
import kotlin.test.assertEquals

/** #45: al aprobar un plan, `session.status` trae los ajustes nuevos y la sesión deja de estar en modo plan. */
class SessionStatusSettingsTest {
    private val session = SessionSummary(
        id = "s1", personaId = "kai", projectDir = "/p", title = "Plan", state = SessionState.WaitingPermission,
        model = "sonnet", permissionMode = PermissionMode.Plan, createdAt = 0, updatedAt = 0,
    )

    @Test fun statusWithSettingsChangesTheMode() {
        val msg = HubMessageCodec.decode(
            """{"type":"session.status","ts":1,"payload":{"sessionId":"s1","state":"running","settings":{"model":"sonnet","effort":null,"permissionMode":"default"}}}""",
        ) as HubMessage.Status
        val next = session.withStatus(msg)
        assertEquals(SessionState.Running, next.state)
        assertEquals(PermissionMode.Default, next.permissionMode)
    }

    @Test fun statusWithoutSettingsKeepsTheMode() {
        val msg = HubMessageCodec.decode("""{"type":"session.status","ts":1,"payload":{"sessionId":"s1","state":"running"}}""") as HubMessage.Status
        assertEquals(PermissionMode.Plan, session.withStatus(msg).permissionMode)
    }
}
