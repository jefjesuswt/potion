package dev.potion.ui.mascot

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp

/**
 * Banco de pruebas de las mascotas: una grande que sigue al ratón con la mirada (y la cabeza), botones
 * para cada cara y cada acción, y las escenas de dos. No es parte de la app; lo abre `:desktopApp:runMascots`.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MascotPlayground(modifier: Modifier = Modifier) {
    var shape by remember { mutableStateOf("circle") }
    var color by remember { mutableStateOf("teal") }
    var expression by remember { mutableStateOf<MascotExpression?>(null) }
    var outfit by remember { mutableStateOf(MascotOutfit.None) }
    var look by remember { mutableStateOf<MascotLook?>(null) }
    var follow by remember { mutableStateOf(true) }
    var toward by remember { mutableStateOf(1) }
    var cue by remember { mutableStateOf<MascotCue?>(null) }
    var nextId by remember { mutableLongStateOf(1L) }
    var duo by remember { mutableStateOf(MascotDuo.Fight) }
    var area by remember { mutableStateOf(IntSize.Zero) }

    // Surface: da el color de texto del tema (sin ella, el texto sale negro sobre el fondo oscuro).
    Surface(modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Mascots", style = MaterialTheme.typography.headlineSmall)
        Section("Shape") { MascotShapes.all.forEach { s -> Chip(s.id, shape == s.id) { shape = s.id } } }
        Section("Color") { MascotPalette.all.forEach { c -> Chip(c.id, color == c.id) { color = c.id } } }

        // Escenario: con "follow mouse", la mirada sigue al puntero por toda esta caja.
        Box(
            Modifier.fillMaxWidth().height(260.dp).background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.large)
                .onSizeChanged { area = it }
                .pointerInput(follow) {
                    if (!follow) return@pointerInput
                    awaitPointerEventScope {
                        while (true) {
                            val e = awaitPointerEvent()
                            val p = e.changes.firstOrNull()?.position ?: continue
                            look = when (e.type) {
                                PointerEventType.Exit -> null
                                else -> if (area.width == 0) null else MascotLook(
                                    ((p.x / area.width) * 2f - 1f).coerceIn(-1f, 1f),
                                    ((p.y / area.height) * 2f - 1f).coerceIn(-1f, 1f),
                                )
                            }
                        }
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Mascot(shape, color, MascotState.Idle, 170.dp, expression = expression, look = if (follow) look else null, cue = cue, outfit = outfit)
        }
        Section("Look") {
            Chip("follow mouse", follow) { follow = !follow }
        }
        Section("Expression") {
            Chip("from state", expression == null) { expression = null }
            MascotExpression.entries.forEach { e -> Chip(e.name, expression == e) { expression = e } }
        }
        Section("Action") {
            Chip("→ right", toward == 1) { toward = 1 }
            Chip("← left", toward == -1) { toward = -1 }
            MascotAction.entries.forEach { a -> Chip(a.name, false) { cue = MascotCue(a, nextId++, toward) } }
        }
        Section("Hat") { MascotHat.entries.forEach { h -> Chip(h.name, outfit.hat == h) { outfit = outfit.copy(hat = h) } } }
        Section("Neck") { MascotNeckwear.entries.forEach { n -> Chip(n.name, outfit.neck == n) { outfit = outfit.copy(neck = n) } } }
        Section("Two mascots") { MascotDuo.entries.forEach { d -> Chip(d.name, duo == d) { duo = d } } }
        Box(Modifier.fillMaxWidth().height(200.dp).background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.large), contentAlignment = Alignment.Center) {
            MascotDuoScene(MascotCast(shape, color), MascotCast("triangle", "orchid"), duo, 120.dp)
        }
    }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { content() }
    }
}

@Composable
private fun Chip(text: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(selected, onClick, label = { Text(text) })
}
