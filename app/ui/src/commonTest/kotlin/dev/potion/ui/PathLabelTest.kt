package dev.potion.ui

import dev.potion.ui.components.folderName
import kotlin.test.Test
import kotlin.test.assertEquals

class PathLabelTest {
    @Test fun slash() = assertEquals("potion", folderName("/home/u/potion"))

    @Test fun backslash() = assertEquals("potion", folderName("C:\\Users\\u\\potion"))

    @Test fun trailingSlash() {
        assertEquals("potion", folderName("/home/u/potion/"))
        assertEquals("potion", folderName("C:\\Users\\u\\potion\\"))
    }

    @Test fun root() = assertEquals("/", folderName("/"))

    @Test fun bareName() = assertEquals("potion", folderName("potion"))
}
