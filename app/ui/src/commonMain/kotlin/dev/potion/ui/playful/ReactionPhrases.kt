package dev.potion.ui.playful

import dev.potion.ui.mascot.MascotAction

/** Las frases de un momento: neutra (`Off`), base y una por clase (rol). Android aún va solo en inglés. */
data class ReactionPhrases(val off: String, val base: String, val byClass: Map<String, String> = emptyMap())

/**
 * Los momentos que reaccionan (`docs/features/ludico.md`, fase 1). [id] y [action] son los de
 * `protocol/examples/reactions.json`; `ReactionPhrasesParityTest` comprueba que esta tabla coincide con él.
 */
enum class ReactionMoment(val id: String, val action: MascotAction, val phrases: ReactionPhrases) {
    MemorySaved("memory_saved", MascotAction.Nod, ReactionPhrases(
        "Saved", "Got it, I'll remember.",
        classes("Noted in the plan.", "Filed in my toolbox.", "Recorded and checked.", "Wisdom kept."),
    )),
    UserSaved("user_saved", MascotAction.Nod, ReactionPhrases("Saved", "Now I know you a bit better.")),
    LearningApproved("learning_approved", MascotAction.Jump, ReactionPhrases(
        "Approved", "Learned something new!",
        classes("One more piece of the plan.", "New trick learned!", "Checked and learned.", "Knowledge grows."),
    )),
    CompactionApproved("compaction_approved", MascotAction.Celebrate, ReactionPhrases(
        "Approved", "Lighter memory, same wisdom.",
        classes("A cleaner plan.", "Workbench tidied.", "Leaner, still correct.", "Less said, more known."),
    )),
    LearningRejected("learning_rejected", MascotAction.Sigh, ReactionPhrases(
        "Rejected", "Fair enough, forgotten.",
        classes("Off the plan.", "Scrapped.", "Discarded, as it should be.", "Not every idea is wise."),
    )),
    CardVerified("card_verified", MascotAction.Celebrate, ReactionPhrases(
        "Verified", "Verified. Nice work!",
        classes("One step closer.", "Done and dusted.", "Checked twice.", "A wise call."),
    )),
    GatesPassed("gates_passed", MascotAction.Bounce, ReactionPhrases(
        "Gates passed", "All gates green.",
        classes("Right on track.", "Built to spec.", "Every check passes.", "Sound work."),
    )),
    GatesFailed("gates_failed", MascotAction.ShakeHead, ReactionPhrases(
        "Gates failed", "A gate failed, back to it.",
        classes("Plan B, then.", "Back to the bench.", "Caught one.", "There's a lesson in there."),
    )),
    PlanApproved("plan_approved", MascotAction.Nod, ReactionPhrases(
        "Plan approved", "Plan approved, let's go.",
        classes("The plan is set.", "On it.", "I'll keep an eye on it.", "A sound plan."),
    )),
    RoutineDone("routine_done", MascotAction.Bounce, ReactionPhrases(
        "Routine done", "Routine done.",
        classes("Right on schedule.", "Another one done.", "Ran clean.", "Steady as ever."),
    )),
    PersonaSaved("persona_saved", MascotAction.Spin, ReactionPhrases(
        "Saved", "Looking good.",
        classes("Ready to lead.", "Ready to work.", "Ready to check.", "Ready to advise."),
    )),
}

/** Las clases lúdicas son los roles incluidos, por id. */
val PLAYFUL_CLASSES = listOf("coordinador", "worker", "verificador", "revisor")

private fun classes(coordinador: String, worker: String, verificador: String, revisor: String) =
    PLAYFUL_CLASSES.zip(listOf(coordinador, worker, verificador, revisor)).toMap()
