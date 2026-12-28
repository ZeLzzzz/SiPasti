package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pertanyaan yang langsung terkirim saat diketuk. Bisa digeser ke samping. */
@Composable
fun Suggestions(
    suggestions: List<String>,
    enabled: Boolean,
    onClick: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (suggestions.isEmpty()) return
    Row(
        modifier = modifier
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        suggestions.forEach { text ->
            SuggestionChip(onClick = { onClick(text) }, label = { Text(text) }, enabled = enabled)
        }
    }
}

/** Kolom ketik dan tombol Kirim. */
@Composable
fun ChatInput(
    text: String,
    onTextChange: (String) -> Unit,
    canSend: Boolean,
    onSend: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedTextField(
            value = text,
            onValueChange = onTextChange,
            modifier = Modifier.weight(1f),
            placeholder = { Text("Tanya soal barangnya") },
            maxLines = 4,
        )
        Button(onClick = onSend, enabled = canSend) { Text("Kirim") }
    }
}

@Preview
@Composable
private fun ChatInputPreview() {
    SiPastiTheme {
        Surface {
            Column {
                Suggestions(SampleData.suggestions, enabled = true, onClick = {})
                ChatInput(text = "", onTextChange = {}, canSend = false, onSend = {})
                ChatInput(text = "mending mana?", onTextChange = {}, canSend = true, onSend = {})
            }
        }
    }
}
