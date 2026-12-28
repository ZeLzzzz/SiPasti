package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors

/** Kotak pesan: yang gagal (isError) atau pemberitahuan biasa. Tombolnya boleh tidak ada. */
@Composable
fun MessageBox(
    message: String,
    modifier: Modifier = Modifier,
    isError: Boolean = false,
    buttonText: String? = null,
    onClick: () -> Unit = {},
) {
    val colors = MaterialTheme.colorScheme
    val extra = MaterialTheme.sipastiColors
    val containerColor = if (isError) extra.errorPanel else colors.secondaryContainer
    val contentColor = if (isError) colors.onErrorContainer else colors.onSecondaryContainer
    val borderColor = if (isError) extra.errorPanelBorder else colors.outlineVariant
    val iconRes = if (isError) R.drawable.ic_alert_circle else R.drawable.ic_info
    val iconTint = if (isError) colors.error else colors.onSecondaryContainer

    Surface(
        modifier = modifier.fillMaxWidth(),
        color = containerColor,
        contentColor = contentColor,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, borderColor),
    ) {
        Column(
            modifier = Modifier.padding(
                start = 14.dp,
                end = 14.dp,
                top = 12.dp,
                bottom = if (buttonText != null) 4.dp else 12.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Icon(
                    painter = painterResource(iconRes),
                    contentDescription = null,
                    modifier = Modifier
                        .padding(top = 2.dp)
                        .size(20.dp),
                    tint = iconTint,
                )
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = contentColor,
                    modifier = Modifier.weight(1f),
                )
            }
            if (buttonText != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                ) {
                    TextButton(
                        onClick = onClick,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(
                            text = buttonText,
                            style = MaterialTheme.typography.labelLarge,
                            color = colors.primary,
                        )
                    }
                }
            }
        }
    }
}

@Preview
@Composable
private fun MessageBoxErrorPreview() {
    SiPastiTheme {
        MessageBox(
            "Koneksi terputus. Cek internetmu, lalu coba lagi.",
            modifier = Modifier.padding(16.dp),
            isError = true,
            buttonText = "Coba lagi",
        )
    }
}

@Preview(fontScale = 2f)
@Composable
private fun MessageBoxLargeFontPreview() {
    SiPastiTheme {
        MessageBox(
            "Koneksi terputus. Cek internetmu, lalu coba lagi.",
            modifier = Modifier.padding(16.dp),
            isError = true,
            buttonText = "Coba lagi",
        )
    }
}

@Preview
@Composable
private fun MessageBoxNoticePreview() {
    SiPastiTheme {
        MessageBox(
            "Tidak ada link barang di teks itu.",
            modifier = Modifier.padding(16.dp),
            buttonText = "Oke",
        )
    }
}
