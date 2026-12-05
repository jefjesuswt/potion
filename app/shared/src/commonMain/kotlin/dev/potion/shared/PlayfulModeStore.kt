package dev.potion.shared

/** Modo lúdico (`docs/features/ludico.md`): cuánto juego se ve. Por defecto, `Subtle`. */
enum class PlayfulMode(val label: String, val code: String) {
    Full("Full", "full"),
    Subtle("Subtle", "subtle"),
    Off("Off", "off"),
    ;

    companion object {
        fun fromCode(code: String?): PlayfulMode = entries.firstOrNull { it.code == code?.trim()?.lowercase() } ?: Subtle
    }
}

/** Dónde guarda cada dispositivo su modo lúdico (Android: SharedPreferences; escritorio: archivo `playful-mode`). */
interface PlayfulModeStore {
    fun load(): PlayfulMode
    fun save(mode: PlayfulMode)
}

class InMemoryPlayfulModeStore(private var value: PlayfulMode = PlayfulMode.Subtle) : PlayfulModeStore {
    override fun load(): PlayfulMode = value
    override fun save(mode: PlayfulMode) { value = mode }
}
