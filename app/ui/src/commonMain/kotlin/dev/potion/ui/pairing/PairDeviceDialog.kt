package dev.potion.ui.pairing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import dev.potion.shared.client.buildPairingUri
import dev.potion.shared.data.PairingInfo
import dev.potion.ui.components.PotionDialog
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion

/**
 * Muestra el QR de emparejamiento (`potion://pair`), la URL WebSocket alcanzable y un PIN de 6 dígitos
 * de un solo uso para añadir otro dispositivo sin copiar el token largo.
 */
@Composable
fun PairDeviceDialog(
    token: String?,
    loadInfo: suspend () -> PairingInfo,
    onDismiss: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var reloadKey by remember { mutableIntStateOf(0) }
    var info by remember { mutableStateOf<PairingInfo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var copiedLabel by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(reloadKey) {
        error = null
        runCatching { loadInfo() }
            .onSuccess { info = it }
            .onFailure { error = it.message ?: "Could not load pairing details." }
    }

    fun copy(label: String, text: String) {
        clipboard.setText(AnnotatedString(text))
        copiedLabel = "$label copied"
    }

    PotionDialog(
        title = "Pair another device",
        onDismiss = onDismiss,
        actions = {
            SecondaryPill("New PIN", onClick = { reloadKey += 1 })
            PrimaryPill("Done", onClick = onDismiss)
        },
    ) { mod ->
        Column(
            mod.verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                "Scan this QR code with Potion on your phone or another computer, or enter the WebSocket URL and 6-digit PIN.",
                style = MaterialTheme.typography.bodyMedium,
                color = Potion.colors.muted,
                modifier = Modifier.fillMaxWidth(),
            )
            error?.let {
                Text(it, color = Potion.colors.err, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.fillMaxWidth())
            }
            val current = info
            if (current == null && error == null) {
                Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                    Text("Generating pairing code…", color = Potion.colors.muted, style = MaterialTheme.typography.bodyMedium)
                }
            } else if (current != null) {
                if (!token.isNullOrBlank()) {
                    QrCodeImage(buildPairingUri(current.wsUrl, token), size = 196.dp)
                }
                PairValueRow("WebSocket", current.wsUrl) { copy("WebSocket URL", current.wsUrl) }
                PairValueRow("PIN (5 min)", current.pin.chunked(3).joinToString(" ")) { copy("PIN", current.pin) }
                if (!token.isNullOrBlank()) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryPill("Copy pairing link", onClick = { copy("Pairing link", buildPairingUri(current.wsUrl, token)) })
                        SecondaryPill("Copy token", onClick = { copy("Token", token) })
                    }
                }
                copiedLabel?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = Potion.colors.ok, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}

@Composable
private fun PairValueRow(label: String, value: String, onCopy: () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = Potion.colors.muted)
            Text(value, style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace))
        }
        SecondaryPill("Copy", onClick = onCopy)
    }
}
