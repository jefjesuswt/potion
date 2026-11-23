package dev.potion.ui.pairing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubEndpoint
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.theme.Potion

/**
 * Emparejamiento manual: URL del hub y token (`~/.potion/token`). El QR del SPEC §15 llega después;
 * en escritorio, la app ya lee el token local y no pasa por aquí.
 */
@Composable
fun PairingScreen(initialUrl: String, rejected: Boolean, onPair: (HubEndpoint) -> Unit) {
    var url by remember { mutableStateOf(initialUrl) }
    var token by remember { mutableStateOf("") }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(Modifier.widthIn(max = 420.dp).padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Mascot("flask", "violet", if (rejected) MascotState.Error else MascotState.Idle, 64.dp, primary = true)
            Text("Conecta con tu hub", style = MaterialTheme.typography.headlineSmall)
            Text(
                "La URL es la del hub por Tailscale (o localhost) y el token está en ~/.potion/token del equipo del hub.",
                style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted,
            )
            if (rejected) Text("El hub rechazó el token. Vuelve a copiarlo.", color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(url, { url = it }, label = { Text("URL del hub") }, placeholder = { Text("ws://100.x.y.z:7317/ws") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(token, { token = it.trim() }, label = { Text("Token") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            PrimaryPill("Conectar", { onPair(HubEndpoint(normalizeHubUrl(url), token)) }, enabled = url.isNotBlank() && token.length >= 16)
        }
    }
}

/** Acepta "100.1.2.3:7317", "http://…" o "ws://…/ws" y devuelve siempre la URL del WebSocket. */
fun normalizeHubUrl(input: String): String {
    var u = input.trim().trimEnd('/')
    u = when {
        u.startsWith("http://") -> "ws://" + u.removePrefix("http://")
        u.startsWith("https://") -> "wss://" + u.removePrefix("https://")
        u.startsWith("ws://") || u.startsWith("wss://") -> u
        else -> "ws://$u"
    }
    return if (u.endsWith("/ws")) u else "$u/ws"
}
