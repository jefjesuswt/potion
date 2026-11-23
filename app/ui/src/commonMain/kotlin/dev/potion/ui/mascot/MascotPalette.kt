package dev.potion.ui.mascot

import androidx.compose.ui.graphics.Color

/** One palette entry (SPEC.palette). [fillDark]/[eyeDark] override in dark theme (only Ink inverts). */
data class MascotColor(
    val id: String,
    val name: String,
    val fill: Color,
    val eye: Color,
    val fillDark: Color = fill,
    val eyeDark: Color = eye,
) {
    fun fill(dark: Boolean): Color = if (dark) fillDark else fill
    fun eye(dark: Boolean): Color = if (dark) eyeDark else eye
}

object MascotPalette {
    const val DEFAULT_ID = "ink"

    val all: List<MascotColor> = listOf(
        MascotColor("ink", "Ink", fill = Color(0xFF23262B), eye = Color(0xFFFFFFFF), fillDark = Color(0xFFE9E6DF), eyeDark = Color(0xFF23262B)),
        MascotColor("slate", "Slate", fill = Color(0xFF6E7480), eye = Color(0xFFFFFFFF)),
        MascotColor("berry", "Berry", fill = Color(0xFFE0444E), eye = Color(0xFFFFFFFF)),
        MascotColor("ember", "Ember", fill = Color(0xFFE5600F), eye = Color(0xFFFFFFFF)),
        MascotColor("honey", "Honey", fill = Color(0xFFBB8209), eye = Color(0xFFFFFFFF)),
        MascotColor("moss", "Moss", fill = Color(0xFF2F9E5F), eye = Color(0xFFFFFFFF)),
        MascotColor("teal", "Teal", fill = Color(0xFF11968A), eye = Color(0xFFFFFFFF)),
        MascotColor("azure", "Azure", fill = Color(0xFF1F7FE0), eye = Color(0xFFFFFFFF)),
        MascotColor("violet", "Violet", fill = Color(0xFF8B55D6), eye = Color(0xFFFFFFFF)),
        MascotColor("orchid", "Orchid", fill = Color(0xFFD23F94), eye = Color(0xFFFFFFFF)),
    )

    private val byId = all.associateBy { it.id }

    /** Like the web engine: an unknown id falls back to the default colour. */
    fun byId(id: String): MascotColor = byId[id] ?: byId.getValue(DEFAULT_ID)
}

/** UI colours shared by every mascot (SPEC.ui). */
internal object MascotUiColors {
    val alert = Color(0xFFFFC21A)
    val alertInk = Color(0xFF2B1D00)
    val star = Color(0xFFFFC21A)
    fun badge(dark: Boolean) = if (dark) Color(0xFFECEBE7) else Color(0xFF1C1D1F)
    fun stopGray(dark: Boolean) = if (dark) Color(0xFF5F646C) else Color(0xFFA4A8AF)
    fun ring(dark: Boolean) = if (dark) Color(0xFF1A1B1E) else Color(0xFFFFFFFF)
}
