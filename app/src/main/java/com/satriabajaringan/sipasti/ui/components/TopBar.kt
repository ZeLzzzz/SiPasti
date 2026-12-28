package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Baris paling atas di semua layar. Tombolnya muncul kalau teksnya diisi. */
@Composable
fun TopBar(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    leftButton: String? = null,
    onLeftClick: () -> Unit = {},
    rightButton: String? = null,
    onRightClick: () -> Unit = {},
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leftButton != null) TextButton(onClick = onLeftClick) { Text(leftButton) }
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 8.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, maxLines = 1)
            if (subtitle != null) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (rightButton != null) TextButton(onClick = onRightClick) { Text(rightButton) }
    }
}

@Preview
@Composable
private fun TopBarPreview() {
    SiPastiTheme {
        Surface {
            TopBar(
                title = "SiPasti",
                subtitle = SampleData.earphone.title,
                leftButton = "Tutup",
                rightButton = "Chat baru",
            )
        }
    }
}
