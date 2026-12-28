package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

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
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = if (isError) colors.errorContainer else colors.secondaryContainer,
        contentColor = if (isError) colors.onErrorContainer else colors.onSecondaryContainer,
        shape = MaterialTheme.shapes.medium,
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
            Text(message)
            if (buttonText != null) TextButton(onClick = onClick) { Text(buttonText) }
        }
    }
}

@Preview
@Composable
private fun MessageBoxErrorPreview() {
    SiPastiTheme {
        MessageBox("Koneksi terputus. Cek internetmu, lalu coba lagi.", isError = true, buttonText = "Coba lagi")
    }
}

@Preview
@Composable
private fun MessageBoxNoticePreview() {
    SiPastiTheme {
        MessageBox("Tidak ada link barang di teks itu.", buttonText = "Oke")
    }
}
