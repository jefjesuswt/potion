package dev.potion.shared

/** Qué environment se ve en la lista de sesiones y en el tablero (docs/features/selector-environment.md). */
sealed interface EnvironmentFilter {
    data object All : EnvironmentFilter

    /** Solo los chats sin carpeta. */
    data object None : EnvironmentFilter

    data class Folder(val path: String) : EnvironmentFilter

    /** ¿Se ve algo cuyo environment es [key]? (null = chat sin carpeta). */
    fun matches(key: String?): Boolean = when (this) {
        All -> true
        None -> key == null
        is Folder -> key == path
    }

    val code: String get() = when (this) {
        All -> "all"
        None -> "none"
        is Folder -> path
    }

    companion object {
        fun fromCode(code: String?): EnvironmentFilter = when (code) {
            null, "", "all" -> All
            "none" -> None
            else -> Folder(code)
        }
    }
}

/** Dónde recuerda cada dispositivo el environment elegido (Android: SharedPreferences; escritorio: archivo `environment-filter`). */
interface EnvironmentFilterStore {
    fun load(): EnvironmentFilter
    fun save(filter: EnvironmentFilter)
}

class InMemoryEnvironmentFilterStore(private var value: EnvironmentFilter = EnvironmentFilter.All) : EnvironmentFilterStore {
    override fun load(): EnvironmentFilter = value
    override fun save(filter: EnvironmentFilter) { value = filter }
}
