package dev.potion.ui.pairing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.normalizeHubUrl
import dev.potion.shared.client.parsePairingUri
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.mascot.Mascot
import dev.potion.ui.mascot.MascotState
import dev.potion.ui.theme.Potion
import kotlinx.coroutines.launch

/**
 * Emparejamiento con el hub: por QR (móvil), enlace `potion://pair`, o URL + PIN de 6 dígitos / token.
 */
@Composable
fun PairingScreen(
    initialUrl: String,
    rejected: Boolean,
    onPair: (HubEndpoint) -> Unit,
    onPairWithPin: suspend (url: String, pin: String) -> Unit = { _, _ -> error("PIN pairing unavailable") },
) {
    var url by remember { mutableStateOf(initialUrl) }
    var secret by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun applyScanned(raw: String) {
        val ep = parsePairingUri(raw)
        if (ep != null) {
            error = null
            onPair(ep)
        } else {
            error = "That QR code is not a valid Potion pairing link."
        }
    }

    val scanQr = rememberQrScanner(::applyScanned)
    val digits = secret.filter { !it.isWhitespace() }
    val isPin = digits.length == 6 && digits.all(Char::isDigit)
    val isToken = digits.length >= 16
    val canConnect = !busy && url.isNotBlank() && (isPin || isToken)

    fun handleInput(raw: String, fallback: (String) -> Unit) {
        val ep = parsePairingUri(raw)
        if (ep != null) {
            url = ep.url
            secret = ep.token
            error = null
        } else {
            fallback(raw)
        }
    }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 420.dp).verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Mascot("flask", "violet", if (rejected || error != null) MascotState.Error else MascotState.Idle, 64.dp, primary = true)
            Text("Connect to your hub", style = MaterialTheme.typography.headlineSmall)
            Text(
                "Scan the QR code from the hub or another paired device, or enter the WebSocket URL and 6-digit PIN (or token).",
                style = MaterialTheme.typography.bodyMedium,
                color = Potion.colors.muted,
            )
            if (rejected) {
                Text("The hub rejected the token. Pair again.", color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium)
            }
            error?.let {
                Text(it, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium)
            }
            OutlinedTextField(
                value = url,
                onValueChange = { handleInput(it) { v -> url = v } },
                label = { Text("Hub URL") },
                placeholder = { Text("ws://100.x.y.z:7317/ws") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = secret,
                onValueChange = { handleInput(it) { v -> secret = v.trim() } },
                label = { Text("6-digit PIN or token") },
                placeholder = { Text("482915") },
                singleLine = true,
                visualTransformation = if (isToken) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                PrimaryPill(
                    text = if (busy) "Connecting…" else "Connect",
                    enabled = canConnect,
                    onClick = {
                        error = null
                        if (isPin) {
                            busy = true
                            scope.launch {
                                runCatching { onPairWithPin(url, digits) }
                                    .onFailure { error = it.message ?: "Could not connect to the hub." }
                                busy = false
                            }
                        } else {
                            onPair(HubEndpoint(normalizeHubUrl(url), digits))
                        }
                    },
                )
                if (scanQr != null) {
                    SecondaryPill("Scan QR", onClick = scanQr, enabled = !busy)
                }
            }
        }
    }
}
