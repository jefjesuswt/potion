package dev.potion.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.potion.shared.data.QuestionRepository
import dev.potion.shared.protocol.PermissionRequest
import dev.potion.shared.protocol.QuestionSetStatus

/** Lo que espera al usuario por sesión: permisos y preguntas pendientes (docs/features/clarify.md). */
@Composable
fun rememberWaitingBySession(permissions: List<PermissionRequest>, questions: QuestionRepository): Map<String, Int> {
    val sets by questions.sets.collectAsState()
    val asked = sets.filter { it.status == QuestionSetStatus.Pending }.map { it.sessionId }
    return (permissions.map { it.sessionId } + asked).groupingBy { it }.eachCount()
}
