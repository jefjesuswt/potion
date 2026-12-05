package dev.potion.ui.playful

import androidx.compose.runtime.staticCompositionLocalOf
import dev.potion.shared.PlayfulMode
import dev.potion.shared.protocol.PersonaSummary
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Una reacción en pantalla. [persona] null = la mascota de Potion. [id] cambia con cada una (repite la acción). */
data class Reaction(val id: Long, val moment: ReactionMoment, val pick: ReactionPick, val persona: PersonaSummary?)

const val REACTION_MS = 2_500L

/**
 * Las reacciones del modo lúdico: como mucho una a la vez; la nueva sustituye a la anterior y cada una
 * dura [REACTION_MS]. [personaOf] busca la persona por id para su mascota y su clase.
 */
class Reactions(
    private val scope: CoroutineScope,
    private val mode: () -> PlayfulMode,
    private val personaOf: (String) -> PersonaSummary? = { null },
) {
    private val _current = MutableStateFlow<Reaction?>(null)
    val current: StateFlow<Reaction?> = _current.asStateFlow()
    private var nextId = 0L
    private var timer: Job? = null

    fun react(moment: ReactionMoment, persona: PersonaSummary?) {
        val reaction = Reaction(++nextId, moment, pickReaction(mode(), moment, persona?.role), persona)
        _current.value = reaction
        timer?.cancel()
        timer = scope.launch {
            delay(REACTION_MS)
            if (_current.value?.id == reaction.id) _current.value = null
        }
    }

    fun reactFor(moment: ReactionMoment, personaId: String?) = react(moment, personaId?.let(personaOf))
}

/** null fuera de [dev.potion.ui.app.PotionApp] (p. ej. en tests de una pantalla suelta): no hay reacción. */
val LocalReactions = staticCompositionLocalOf<Reactions?> { null }
