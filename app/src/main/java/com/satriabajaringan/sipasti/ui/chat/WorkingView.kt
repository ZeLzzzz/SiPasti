package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.ui.components.MarkdownText
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import kotlinx.coroutines.delay

/** Selama SiPasti bekerja: baris status ringkas ala Antigravity (tanpa card, bisa diperluas). */
@Composable
fun WorkingView(
    steps: List<Step>,
    writing: String,
    onOpenLink: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (writing.isNotEmpty()) {
        MarkdownText(
            text = writing,
            onOpenLink = onOpenLink,
            modifier = modifier.fillMaxWidth(),
        )
        return
    }

    val doneSteps = steps.filter { it.isDone }
    val current = steps.lastOrNull { !it.isDone }?.message ?: "Sebentar ya…"
    var expanded by remember { mutableStateOf(false) }
    var elapsedSeconds by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        while (true) {
            delay(1000L)
            elapsedSeconds += 1
        }
    }

    val pulse = rememberInfiniteTransition(label = "workingPulse")
    val textAlpha by pulse.animateFloat(
        initialValue = 0.55f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "workingAlpha",
    )
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 90f else 0f,
        label = "workingChevron",
    )

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 36.dp)
                .then(
                    if (doneSteps.isNotEmpty()) {
                        Modifier.clickable { expanded = !expanded }
                    } else {
                        Modifier
                    },
                )
                .padding(vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = current,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f, fill = false)
                    .alpha(textAlpha),
            )
            if (elapsedSeconds > 0) {
                Text(
                    text = "${elapsedSeconds}s",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }
            if (doneSteps.isNotEmpty()) {
                Icon(
                    painter = painterResource(R.drawable.ic_chevron_right),
                    contentDescription = if (expanded) "Tutup langkah" else "Lihat langkah",
                    modifier = Modifier
                        .size(16.dp)
                        .rotate(chevronRotation),
                    tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }
        }

        AnimatedVisibility(visible = expanded && doneSteps.isNotEmpty()) {
            Column(
                modifier = Modifier.padding(top = 6.dp, start = 2.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                doneSteps.forEach { step ->
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.ic_check),
                            contentDescription = "Selesai",
                            modifier = Modifier.size(14.dp),
                            tint = MaterialTheme.sipastiColors.success,
                        )
                        Text(
                            text = step.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.sipastiColors.onSurfaceMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Preview
@Composable
private fun WorkingViewStepsPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = "", onOpenLink = {}, modifier = Modifier.padding(20.dp)) }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun WorkingViewStepsLargeFontPreview() {
    SiPastiTheme {
        Surface { WorkingView(SampleData.steps, writing = "", onOpenLink = {}, modifier = Modifier.padding(20.dp)) }
    }
}

@Preview
@Composable
private fun WorkingViewWritingPreview() {
    SiPastiTheme {
        Surface {
            WorkingView(SampleData.steps, writing = SampleData.halfWritten, onOpenLink = {}, modifier = Modifier.padding(20.dp))
        }
    }
}
