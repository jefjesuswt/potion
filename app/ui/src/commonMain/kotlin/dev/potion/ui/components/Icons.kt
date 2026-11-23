package dev.potion.ui.components

import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color

/** Los pocos iconos de trazo que usa la app (24×24, trazo 1.8 como en los prototipos). */
object PotionIcons {
    val Send = stroke("send", "M12 19V5 M6 11l6-6 6 6")
    val Stop = filled("stop", "M7 7h10v10H7z")
    val Plus = stroke("plus", "M12 5v14 M5 12h14")
    val Back = stroke("back", "M15 5l-7 7 7 7")
    val ChevronDown = stroke("chevron-down", "M6 9l6 6 6-6")
    val Queue = stroke("queue", "M4 7h16 M4 12h16 M4 17h10")
    val Close = stroke("close", "M6 6l12 12 M18 6L6 18")
    val Folder = stroke("folder", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z")
    val Chat = stroke("chat", "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z")
    val Repo = stroke("repo", "M6 3h11a1 1 0 0 1 1 1v14H7a2 2 0 0 0-2 2V5a2 2 0 0 1 1-2z M5 20a2 2 0 0 0 2 1h11v-3")
    val Monitor = stroke("monitor", "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M9 21h6 M12 17v4")
    val Terminal = stroke("terminal", "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M7 10l3 2-3 2 M12 15h5")
    val Diff = stroke("diff", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M10 11h5 M12.5 8.5v5 M10 17h5")
    val Layers = stroke("layers", "M12 3l9 5-9 5-9-5 9-5z M3 13l9 5 9-5")
    val Panel = stroke("panel", "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M15 4v16")
    val WifiOff = stroke("wifi-off", "M2 8.5a15 15 0 0 1 20 0 M5 12a10 10 0 0 1 14 0 M8.5 15.5a5 5 0 0 1 7 0 M12 19h.01 M3 3l18 18")

    private fun stroke(name: String, d: String) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        addPath(
            pathData = PathParser().parsePathString(d).toNodes(),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
    }.build()

    private fun filled(name: String, d: String) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        addPath(pathData = PathParser().parsePathString(d).toNodes(), fill = SolidColor(Color.Black))
    }.build()
}
