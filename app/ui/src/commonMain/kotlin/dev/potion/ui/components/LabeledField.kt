package dev.potion.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/**
 * Campo de texto con su etiqueta encima. Con [max], no deja pasar del tope y muestra cuánto ocupa
 * (la memoria y USER.md tienen tope a propósito).
 */
@Composable
fun LabeledField(label: String, value: String, placeholder: String = "", lines: Int = 1, number: Boolean = false, max: Int? = null, onChange: (String) -> Unit) {
    var text by remember(value) { mutableStateOf(value) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge)
        OutlinedTextField(
            text, { if (max == null || it.length <= max) { text = it; onChange(it) } },
            placeholder = { Text(placeholder) }, singleLine = lines == 1, minLines = lines,
            supportingText = max?.let { m -> { Text("${text.length} / $m", color = if (text.length > m * 9 / 10) Potion.colors.warn else Potion.colors.muted) } },
            keyboardOptions = if (number) KeyboardOptions(keyboardType = KeyboardType.Number) else KeyboardOptions.Default,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
