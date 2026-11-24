package dev.potion.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import dev.potion.ui.mascot.MascotPlayground
import dev.potion.ui.theme.PotionTheme

/** Banco de pruebas de las mascotas (no es la app): `./gradlew :desktopApp:runMascots`. */
fun main() = application {
    Window(onCloseRequest = ::exitApplication, title = "Potion · Mascots", state = rememberWindowState(width = 1100.dp, height = 900.dp)) {
        PotionTheme { MascotPlayground(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) }
    }
}
