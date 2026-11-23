package dev.potion.desktop

import dev.potion.shared.client.HubEndpoint
import java.io.File

/**
 * En el mismo equipo que el hub no hace falta emparejar: el token está en $POTION_HOME/token
 * y el puerto en config.yaml (7317 por defecto).
 */
object LocalHub {
    fun discover(env: Map<String, String> = System.getenv()): HubEndpoint? {
        val home = File(env["POTION_HOME"] ?: (System.getProperty("user.home") + "/.potion"))
        val token = File(home, "token").takeIf { it.canRead() }?.readText()?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return HubEndpoint("ws://127.0.0.1:${port(File(home, "config.yaml"))}/ws", token)
    }

    internal fun port(config: File): Int =
        config.takeIf { it.canRead() }?.readLines()
            ?.firstNotNullOfOrNull { Regex("""^port:\s*(\d+)\s*(#.*)?$""").find(it.trim())?.groupValues?.get(1)?.toIntOrNull() }
            ?: 7317
}
