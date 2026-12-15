package dev.potion.ui.chat

import androidx.compose.material3.Surface
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.unit.Density
import dev.potion.shared.client.ConnectionState
import dev.potion.shared.client.HubApi
import dev.potion.shared.client.HubUnavailable
import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.HubMessage
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.Request
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionTheme
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import org.jetbrains.skia.EncodedImageFormat
import java.io.File
import kotlin.test.Test

/**
 * Capturas de referencia de la sesión nueva para la comparación con la web (tarjeta eecd677d,
 * docs/visual/compose/new-chat[-empty]-<tema>-<tamaño>.png): Ada con las carpetas recientes de
 * web/e2e/visual-new-chat.spec.ts (demo-app, potion, kitto) y sin ninguna, teléfono 412×915 dp a 2.625
 * y tableta 800×1280 dp a 2. Solo corre si se pide con la carpeta de salida en el entorno:
 * POTION_NEW_CHAT_SHOTS=<carpeta> ./gradlew :ui:desktopTest --tests '*NewChatShotsTest*'
 */
class NewChatShotsTest {
    private val out = System.getenv("POTION_NEW_CHAT_SHOTS")?.takeIf { it.isNotBlank() }?.let(::File)

    /** Nada se llama al pintar; si algo llamara, que se vea como hub caído y no como datos falsos. */
    private object Hub : HubApi {
        override val connection = MutableStateFlow<ConnectionState>(ConnectionState.Connected("test"))
        override val messages = MutableSharedFlow<HubMessage>()
        override suspend fun <P, R> call(request: Request<P, R>, payload: P): R = throw HubUnavailable("test")
    }

    private val ada = PersonaSummary("ada", "Ada", "coordinador", "haiku", color = "purple")
    private val recents = listOf("/home/user/coding/demo-app", "/home/user/coding/potion", "/home/user/coding/kitto")

    private data class Shot(val device: String, val w: Int, val h: Int, val density: Float)

    @Test
    fun shots() {
        val dir = out ?: return
        dir.mkdirs()
        for ((screen, folders) in listOf("new-chat" to recents, "new-chat-empty" to emptyList())) {
            for (shot in listOf(Shot("phone", 412, 915, 2.625f), Shot("tablet", 800, 1280, 2f))) {
                for (dark in listOf(false, true)) {
                    val scene = ImageComposeScene((shot.w * shot.density).toInt(), (shot.h * shot.density).toInt(), Density(shot.density)) {
                        PotionTheme(dark = dark) {
                            Surface(color = Potion.colors.bg, contentColor = Potion.colors.fg) {
                                NewChatScreen(
                                    persona = ada, recentFolders = folders, environments = EnvironmentRepository(Hub),
                                    models = emptyList(), quota = null, runtimeUsage = { null }, connected = true,
                                    onStart = { _, _, _, _, _ -> }, onBack = {},
                                )
                            }
                        }
                    }
                    scene.render(0)
                    val img = scene.render(1_000_000_000)
                    val theme = if (dark) "dark" else "light"
                    File(dir, "$screen-$theme-${shot.device}.png").writeBytes(img.encodeToData(EncodedImageFormat.PNG)!!.bytes)
                    scene.close()
                }
            }
        }
    }
}
