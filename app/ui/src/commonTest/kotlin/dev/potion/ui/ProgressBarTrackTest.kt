package dev.potion.ui

import androidx.compose.ui.graphics.compositeOver
import dev.potion.ui.components.progressTrackColor
import dev.potion.ui.theme.PotionColors
import kotlin.test.Test
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class ProgressBarTrackTest {
    @Test fun trackContrastsWithRowBackgroundsInBothThemes() {
        for (c in listOf(PotionColors.Light, PotionColors.Dark)) {
            val track = progressTrackColor(c)
            assertNotEquals(c.surface, track)
            assertNotEquals(c.surface2, track)
            assertNotEquals(c.surface3, track)
            assertTrue(track.alpha > 0f && track.alpha < 0.5f, "track must stay translucent so it contrasts on any surface")
            for (bg in listOf(c.surface, c.surface2, c.surface3)) {
                assertNotEquals(bg, track.compositeOver(bg), "composited track must remain visible over $bg")
            }
        }
    }
}
