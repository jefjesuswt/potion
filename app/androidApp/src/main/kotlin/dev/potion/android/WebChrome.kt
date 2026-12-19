package dev.potion.android

import android.graphics.Color
import android.os.Build
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.graphics.toArgb
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import dev.potion.ui.theme.PotionColors

/**
 * Edge-to-edge de la WebView (targetSdk 37): el contenido queda entre las
 * barras del sistema y el teclado, y el fondo/iconos de las barras siguen el tema.
 */
internal class WebChrome(private val activity: ComponentActivity, private val web: WebView) {
    val root = FrameLayout(activity).apply {
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        addView(web)
    }

    init {
        activity.enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        // La WebView ignora el padding del propio View: los insets van en el contenedor.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val imeMask = WindowInsetsCompat.Type.ime()
            val ime = insets.getInsets(imeMask)
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            val handled = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or imeMask
            WindowInsetsCompat.Builder(insets).setInsets(handled, Insets.NONE).build()
        }
    }

    fun requestInsets() = ViewCompat.requestApplyInsets(root)

    fun setDark(dark: Boolean) {
        val color = (if (dark) PotionColors.Dark else PotionColors.Light).bg.toArgb()
        root.setBackgroundColor(color)
        web.setBackgroundColor(color)
        val window = activity.window
        window.decorView.setBackgroundColor(color)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
    }

}
