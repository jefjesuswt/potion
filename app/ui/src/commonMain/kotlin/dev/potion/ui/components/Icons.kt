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
    val Forward = stroke("forward", "M9 5l7 7-7 7")
    val ChevronDown = stroke("chevron-down", "M6 9l6 6 6-6")
    val ChevronUp = stroke("chevron-up", "M6 15l6-6 6 6")
    val ChevronRight = stroke("chevron-right", "M9 6l6 6-6 6")
    val Check = stroke("check", "M5 12l5 5 9-10")
    val Bell = stroke("bell", "M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0")
    val Queue = stroke("queue", "M4 7h16 M4 12h16 M4 17h10")
    val User = stroke("user", "M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M4 20a8 8 0 0 1 16 0")
    val Map = stroke("map", "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15")
    val Close = stroke("close", "M6 6l12 12 M18 6L6 18")
    val Folder = stroke("folder", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z")
    val Chat = stroke("chat", "M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z")
    val Repo = stroke("repo", "M6 3h11a1 1 0 0 1 1 1v14H7a2 2 0 0 0-2 2V5a2 2 0 0 1 1-2z M5 20a2 2 0 0 0 2 1h11v-3")
    val Globe = stroke("globe", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M3 12h18 M12 3c3 3.2 3 14.8 0 18 M12 3c-3 3.2-3 14.8 0 18")
    val Monitor = stroke("monitor", "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M9 21h6 M12 17v4")
    val Terminal = stroke("terminal", "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z M7 10l3 2-3 2 M12 15h5")
    val Refresh = stroke("refresh", "M20 12a8 8 0 1 1-2.3-5.6 M20 4v5h-5")
    val Diff = stroke("diff", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M10 11h5 M12.5 8.5v5 M10 17h5")
    val Layers = stroke("layers", "M12 3l9 5-9 5-9-5 9-5z M3 13l9 5 9-5")
    val Panel = stroke("panel", "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M15 4v16")
    val Board = stroke("board", "M4 4h4v16H4z M10 4h4v10h-4z M16 4h4v13h-4z")
    val Lock = stroke("lock", "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3")
    val Image = stroke("image", "M4 5h16v14H4z M4 16l5-5 4 4 2-2 5 5 M15.5 9.5h.01")
    val Video = stroke("video", "M4 6h11v12H4z M15 10l5-3v10l-5-3")
    val File = stroke("file", "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M14 3v5h5")
    val External = stroke("external", "M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5")
    val WifiOff =stroke("wifi-off", "M2 8.5a15 15 0 0 1 20 0 M5 12a10 10 0 0 1 14 0 M8.5 15.5a5 5 0 0 1 7 0 M12 19h.01 M3 3l18 18")
    val Search = stroke("search", "M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M16.5 16.5L21 21")
    val Settings = stroke("settings", "M4 7h9 M17 7h3 M4 17h3 M11 17h9 M13 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M7 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0")
    val Shield = stroke("shield", "M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z")
    val Plug = stroke("plug", "M9 3v5 M15 3v5 M7 8h10v3a5 5 0 0 1-10 0z M12 16v5")
    val Flask = stroke("flask", "M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3 M7.5 15h9")
    val Edit = stroke("edit", "M4 20h4l10.5-10.5a1.5 1.5 0 0 0-4-4L4 16v4z M13.5 6.5l4 4")
    val Copy = stroke("copy", "M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1")
    val Clock = stroke("clock", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M12 7v5l3 2")
    val Brain = stroke("brain", "M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z")
    val GitBranch = stroke("git-branch", "M6 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5 M6 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5 M18 5.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5 M6 8.5v7 M18 10.5c0 4-6 3-12 5")
    val Worktree = stroke("worktree", "M6 4.3a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0 -4.4 M18 4.3a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0 -4.4 M12 16.3a2.2 2.2 0 1 0 0 4.4a2.2 2.2 0 1 0 0 -4.4 M6 8.7c0 3.5 6 3 6 7.6 M18 8.7c0 3.5-6 3-6 7.6")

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
