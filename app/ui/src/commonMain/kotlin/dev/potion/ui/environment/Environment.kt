package dev.potion.ui.environment

/** Dónde trabaja una sesión nueva. */
sealed interface Environment {
    /** Solo chatear: el hub la pone en su carpeta de chats (persiste). */
    data object None : Environment
    data class Folder(val path: String) : Environment {
        /** El último tramo; con `/` o `\` (el hub puede estar en Windows). */
        val name: String get() = path.trimEnd('/', '\\').substringAfterLast('/').substringAfterLast('\\').ifEmpty { path }
    }
}

/** Sesión sin carpeta de proyecto (`~/.potion/chats` o ruta vacía). */
fun isNoEnvironment(dir: String): Boolean {
    val norm = dir.replace('\\', '/').trimEnd('/')
    return norm.isEmpty() || norm.endsWith("/.potion/chats") || "/.potion/chats/" in norm
}

/** Carpetas usadas por sesiones anteriores, sin repetir y sin la carpeta de chats del hub. */
fun recentFolders(projectDirs: List<String>): List<String> =
    projectDirs.filterNot(::isNoEnvironment).distinct().take(5)

/** "/home/yo/coding/potion" → ["/", "home", "yo", "coding", "potion"] con la ruta de cada tramo. */
fun breadcrumb(path: String): List<Pair<String, String>> {
    val parts = path.trim('/').split('/').filter { it.isNotEmpty() }
    return listOf("/" to "/") + parts.mapIndexed { i, p -> p to "/" + parts.take(i + 1).joinToString("/") }
}
