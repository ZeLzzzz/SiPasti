package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.ui.components.MarkdownText
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Selama SiPasti bekerja: langkah-langkahnya, lalu jawaban yang sedang ditulis. */
@Composable
fun WorkingView(
    steps: List<Step>,
    writing: String,
    onOpenLink: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (writing.isNotEmpty()) {
            MarkdownText(writing, onOpenLink)
        } else {
            steps.filter { it.isDone }.forEach { step ->
                Text("Selesai: ${step.message}", style = MaterialTheme.typography.bodySmall)
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                Text(steps.lastOrNull { !it.isDone }?.message ?: "Sebentar ya...")
            }
        }
    }
}

@Preview
@Composable
private fun WorkingViewStepsPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = "", onOpenLink = {}) }
    }
}

@Preview
@Composable
private fun WorkingViewWritingPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = SampleData.halfWritten, onOpenLink = {}) }
    }
}
