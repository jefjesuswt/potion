package dev.potion.ui.playful

import dev.potion.shared.PlayfulMode
import dev.potion.ui.mascot.MascotAction

/** Qué dice y enseña una reacción: [action] solo en `Full`; sin mascota en `Off`. */
data class ReactionPick(val text: String, val showMascot: Boolean, val action: MascotAction?)

/**
 * Elige la reacción de forma determinista: `Full` usa la voz de la clase (rol) y cae a la frase base si
 * no hay persona o el rol es propio; `Subtle`, la frase base con la mascota quieta; `Off`, la neutra.
 */
fun pickReaction(mode: PlayfulMode, moment: ReactionMoment, role: String?): ReactionPick {
    val phrases = moment.phrases
    return when (mode) {
        PlayfulMode.Full -> ReactionPick(phrases.byClass[role] ?: phrases.base, showMascot = true, action = moment.action)
        PlayfulMode.Subtle -> ReactionPick(phrases.base, showMascot = true, action = null)
        PlayfulMode.Off -> ReactionPick(phrases.off, showMascot = false, action = null)
    }
}
