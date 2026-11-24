package dev.potion.ui.terminal

import com.johnan.terminal.core.ArrowDirection
import com.johnan.terminal.ui.encodeModifiedArrowKey

/** Teclas de la barra extra del móvil (las que el teclado del sistema no tiene). */
enum class ExtraKey(val label: String) {
    Esc("Esc"), Tab("Tab"), Ctrl("Ctrl"), Up("↑"), Down("↓"), Left("←"), Right("→"), Pipe("|"), Tilde("~"),
}

/**
 * Secuencia que manda una flecha: con Ctrl o Alt, la de xterm con modificador; si no, la normal (CSI)
 * o la de "application cursor keys" (SS3) cuando la pide la app de la shell (vim, htop, less…).
 */
fun arrowSequence(dir: ArrowDirection, applicationCursorKeys: Boolean, ctrl: Boolean = false, alt: Boolean = false): String =
    encodeModifiedArrowKey(dir, isShift = false, isAlt = alt, isCtrl = ctrl)
        ?: ((if (applicationCursorKeys) "\u001BO" else "\u001B[") + when (dir) {
            ArrowDirection.UP -> 'A'
            ArrowDirection.DOWN -> 'B'
            ArrowDirection.RIGHT -> 'C'
            ArrowDirection.LEFT -> 'D'
        })

/** Ctrl+letra (y los símbolos de control clásicos) como byte de control; lo demás pasa igual. */
fun withCtrl(text: String): String {
    val ch = text.singleOrNull() ?: return text
    return when (ch) {
        in 'a'..'z' -> (ch - 'a' + 1).toChar().toString()
        in 'A'..'Z' -> (ch - 'A' + 1).toChar().toString()
        '@', ' ' -> "\u0000"
        '[' -> "\u001B"
        '\\' -> "\u001C"
        ']' -> "\u001D"
        '^' -> "\u001E"
        '_', '/' -> "\u001F"
        else -> text
    }
}

/** Lo que manda una tecla de la barra; null para Ctrl, que solo se queda pulsada para la siguiente. */
fun ExtraKey.sequence(applicationCursorKeys: Boolean, ctrl: Boolean): String? = when (this) {
    ExtraKey.Esc -> "\u001B"
    ExtraKey.Tab -> "\t"
    ExtraKey.Ctrl -> null
    ExtraKey.Up -> arrowSequence(ArrowDirection.UP, applicationCursorKeys, ctrl)
    ExtraKey.Down -> arrowSequence(ArrowDirection.DOWN, applicationCursorKeys, ctrl)
    ExtraKey.Left -> arrowSequence(ArrowDirection.LEFT, applicationCursorKeys, ctrl)
    ExtraKey.Right -> arrowSequence(ArrowDirection.RIGHT, applicationCursorKeys, ctrl)
    else -> label.let { if (ctrl) withCtrl(it) else it }
}
