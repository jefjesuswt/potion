package dev.potion.shared

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class DeepLinksTest {
    @Test
    fun sessionTaskAndCardDeepLinksBecomeWebRoutes() {
        assertEquals("/session/s-1", DeepLinks.route("potion://session/s-1"))
        assertEquals("/task/c3edd8f7-d4f7-49de-8ac0-d636857a6dfc", DeepLinks.route("potion://task/c3edd8f7-d4f7-49de-8ac0-d636857a6dfc"))
        assertEquals("/card/c3edd8f7-d4f7-49de-8ac0-d636857a6dfc", DeepLinks.route("potion://card/c3edd8f7-d4f7-49de-8ac0-d636857a6dfc"))
        assertEquals("/session/s-1", DeepLinks.route("  potion://session/s-1  "))
    }

    @Test
    fun unsupportedOrEmptyLinksAreIgnored() {
        assertNull(DeepLinks.route(null))
        assertNull(DeepLinks.route(""))
        assertNull(DeepLinks.route("https://example.com/session/s-1"))
        assertNull(DeepLinks.route("potion://pair?url=ws://hub"))
        assertNull(DeepLinks.route("potion://session/"))
    }

    @Test
    fun notificationRoutePrefersTaskForVerdicts() {
        assertEquals("/task/t-1", DeepLinks.notificationRoute("verdict", "s-1", "t-1", "c-1"))
        assertEquals("/task/t-1", DeepLinks.notificationRoute("verdict", null, "t-1", null))
        assertEquals("/session/s-1", DeepLinks.notificationRoute("permission", "s-1", null, null))
        assertEquals("/session/s-1", DeepLinks.notificationRoute("turn", "s-1", "t-1", "c-1"))
        assertNull(DeepLinks.notificationRoute("notice", null, null, null))
    }

    @Test
    fun legacyCardOnlyVerdictStaysOnCardRoute() {
        assertEquals("/card/c-1", DeepLinks.notificationRoute("verdict", "s-1", null, "c-1"))
        assertEquals("/card/c-1", DeepLinks.notificationRoute("verdict", null, null, "c-1"))
    }
}
