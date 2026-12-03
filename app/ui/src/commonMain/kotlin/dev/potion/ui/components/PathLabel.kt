package dev.potion.ui.components

/**
 * Nombre corto de una carpeta: su último tramo, con `/` o `\` (el hub puede estar en Windows) y sin la barra
 * final. Si no queda nada (la raíz, `/`), devuelve la ruta tal cual. Es la etiqueta de carpeta de toda la app.
 */
fun folderName(path: String): String =
    path.trimEnd('/', '\\').substringAfterLast('/').substringAfterLast('\\').ifEmpty { path }
