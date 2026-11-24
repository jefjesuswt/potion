package dev.potion.desktop

import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopScaleTest {
    @Test fun respetaOverrideExplicito() {
        assertEquals(1.5f, DesktopScale.detect(mapOf("POTION_SCALE" to "1.5")) { error("no debe llamar hyprctl") })
    }

    @Test fun leeEscalaDeHyprlandSoloConZeroScalingActivo() {
        val env = mapOf("HYPRLAND_INSTANCE_SIGNATURE" to "abc")
        val monitors = """[{"name":"DP-1","focused":false,"scale":1.0},{"name":"eDP-1","focused":true,"scale":1.2}]"""
        val scaleOn = DesktopScale.detect(env) { cmd ->
            if ("getoption" in cmd) "bool: true\nset: true" else monitors
        }
        assertEquals(1.2f, scaleOn)

        val scaleOff = DesktopScale.detect(env) { cmd ->
            if ("getoption" in cmd) "bool: false\nset: false" else monitors
        }
        assertEquals(1f, scaleOff)
    }

    @Test fun sinHyprlandMantieneEscalaUno() {
        assertEquals(1f, DesktopScale.detect(emptyMap()) { error("no debe llamar hyprctl") })
    }
}
