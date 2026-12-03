package dev.potion.ui

import dev.potion.shared.protocol.ChooseDraft
import dev.potion.shared.protocol.DebateGoal
import dev.potion.shared.protocol.DebateOutcomeApplied
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.shared.protocol.ProtocolJson
import dev.potion.shared.protocol.RejectedOption
import dev.potion.ui.debate.GoalKind
import dev.potion.ui.debate.NewDebateForm
import dev.potion.ui.debate.OutcomeDraft
import dev.potion.ui.debate.appliedLine
import dev.potion.ui.debate.needsModerator
import dev.potion.ui.debate.readDraft
import dev.potion.ui.debate.toJson
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** Debates con objetivo (docs/features/debates.md): formulario, borrador por tipo y lo que dejó al aprobarse. */
class DebateGoalModelTest {
    private val ada = PersonaSummary("ada", "Ada", "coordinador", "m")
    private val kai = PersonaSummary("kai", "Kai", "worker", "m")
    private val rex = PersonaSummary("rex", "Rex", "revisor", "m")
    private val personas = listOf(ada, kai, rex)

    /** Estado 1: «Start» solo se puede pulsar con el formulario completo. */
    @Test fun startOnlyWhenTheFormIsComplete() {
        val empty = NewDebateForm(personaIds = listOf("kai", "rex"))
        assertNull(empty.toPayload(personas), "sin pregunta")
        val oneOption = empty.copy(question = "SQLite or Postgres?", options = listOf("SQLite", ""))
        assertNull(oneOption.toPayload(personas), "elegir necesita 2 opciones")
        val ok = oneOption.withOption(1, "Postgres").toPayload(personas)
        assertNotNull(ok)
        assertEquals(DebateGoal.Choose("SQLite or Postgres?", listOf("SQLite", "Postgres")), ok.goal)
        assertEquals("SQLite or Postgres?", ok.topic, "sin tema, va la pregunta")
        assertNull(NewDebateForm(question = "q", options = listOf("a", "b"), personaIds = listOf("kai")).toPayload(personas), "hacen falta dos personas")
    }

    @Test fun decisionAndCardsNeedAFolder() {
        val form = NewDebateForm(kind = GoalKind.Decision, question = "Where do outcomes live?", personaIds = listOf("kai", "rex"))
        assertNull(form.toPayload(personas))
        assertEquals("/code/demo", form.copy(projectDir = "/code/demo").toPayload(personas)?.projectDir)
        assertNotNull(form.copy(kind = GoalKind.Risks).toPayload(personas), "riesgos no necesita carpeta")
    }

    @Test fun moderatorOnlyWithoutACoordinator() {
        assertEquals(true, needsModerator(listOf(kai, rex)))
        assertEquals(false, needsModerator(listOf(ada, kai)))
        val base = NewDebateForm(kind = GoalKind.Risks, question = "q", personaIds = listOf("kai", "rex"))
        assertEquals("kai", base.toPayload(personas)?.moderatorId, "por defecto, quien habla primero")
        assertEquals("rex", base.copy(moderatorId = "rex").toPayload(personas)?.moderatorId)
        assertNull(base.copy(personaIds = listOf("ada", "kai")).toPayload(personas)?.moderatorId, "con coordinador redacta él")
    }

    @Test fun optionsStayBetweenTwoAndFive() {
        var form = NewDebateForm()
        repeat(6) { form = form.addOption() }
        assertEquals(5, form.options.size)
        repeat(6) { form = form.removeOption(0) }
        assertEquals(2, form.options.size)
    }

    /** Estado 4: el borrador llega sin tipo y se lee con el del objetivo; de ida y vuelta igual. */
    @Test fun readsTheDraftOfItsGoal() {
        val draft = ChooseDraft(0, listOf("Bundled in Bun"), listOf(RejectedOption("JSON files", "No atomic updates")))
        val json = ProtocolJson.encodeToJsonElement(ChooseDraft.serializer(), draft) as JsonObject
        val read = readDraft(DebateGoal.Choose("q", listOf("SQLite", "JSON files")), json)
        assertIs<OutcomeDraft.Choose>(read)
        assertEquals(draft, read.draft)
        assertEquals(json, read.toJson())
        assertNull(readDraft(DebateGoal.Risks("q"), json), "un borrador que no encaja con el objetivo")
        assertNull(readDraft(DebateGoal.Free, json))
    }

    /** Estado 6: qué dejó el resultado al aprobarse. */
    @Test fun appliedLineSaysWhatWasSaved() {
        assertEquals("Saved docs/decisions/0002-outcomes.md", appliedLine(DebateOutcomeApplied(path = "docs/decisions/0002-outcomes.md")))
        assertEquals("3 cards added to Backlog", appliedLine(DebateOutcomeApplied(cardIds = listOf("a", "b", "c"))))
        assertEquals("1 card added to Backlog", appliedLine(DebateOutcomeApplied(cardIds = listOf("a"))))
        assertEquals("Choice saved", appliedLine(DebateOutcomeApplied(saved = true)))
    }
}
