package dev.potion.shared

/** Tema de la app: sigue al sistema, claro u oscuro (espejo de GPUI `ThemePref`). */
enum class ThemeMode(val label: String, val code: String) {
    System("System", "system"),
    Light("Light", "light"),
    Dark("Dark", "dark"),
    ;

    fun isDark(systemDark: Boolean): Boolean = when (this) {
        System -> systemDark
        Light -> false
        Dark -> true
    }

    companion object {
        fun fromCode(code: String?): ThemeMode = when (code?.trim()?.lowercase()) {
            "light" -> Light
            "dark" -> Dark
            else -> System
        }
    }
}

/** Dónde guarda cada plataforma la preferencia de tema (Android: SharedPreferences; escritorio: archivo `theme`). */
interface ThemeStore {
    fun load(): ThemeMode
    fun save(mode: ThemeMode)
}

class InMemoryThemeStore(private var value: ThemeMode = ThemeMode.System) : ThemeStore {
    override fun load(): ThemeMode = value
    override fun save(mode: ThemeMode) { value = mode }
}

/** Preferencia «Reduce motion» de la app (Android: SharedPreferences; escritorio: archivo `reduce-motion`). */
interface ReduceMotionStore {
    fun load(): Boolean
    fun save(reduced: Boolean)
}

class InMemoryReduceMotionStore(private var value: Boolean = false) : ReduceMotionStore {
    override fun load(): Boolean = value
    override fun save(reduced: Boolean) { value = reduced }
}
