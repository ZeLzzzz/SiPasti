package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.ui.components.MarkdownText
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors

/** Selama SiPasti bekerja: langkah-langkahnya, lalu jawaban yang sedang ditulis. */
@Composable
fun WorkingView(
    steps: List<Step>,
    writing: String,
    onOpenLink: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (writing.isNotEmpty()) {
        Surface(
            modifier = modifier.padding(end = 24.dp),
            color = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            shape = SiPastiBubbleShape,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            MarkdownText(
                text = writing,
                onOpenLink = onOpenLink,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            )
        }
    } else {
        Surface(
            modifier = modifier
                .fillMaxWidth()
                .padding(end = 32.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLowest,
            shape = MaterialTheme.shapes.medium,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                steps.filter { it.isDone }.forEach { step ->
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_check),
                            contentDescription = "Selesai",
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.sipastiColors.success,
                        )
                        Text(
                            text = step.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                val current = steps.lastOrNull { !it.isDone }?.message ?: "Sebentar ya…"
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(16.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        text = current,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }
}

@Preview
@Composable
private fun WorkingViewStepsPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = "", onOpenLink = {}, modifier = Modifier.padding(16.dp)) }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun WorkingViewStepsLargeFontPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = "", onOpenLink = {}, modifier = Modifier.padding(16.dp)) }
    }
}

@Preview
@Composable
private fun WorkingViewWritingPreview() {
    SiPastiTheme {
        Surface {
            WorkingView(SampleData.steps, writing = SampleData.halfWritten, onOpenLink = {}, modifier = Modifier.padding(16.dp))
        }
    }
}
