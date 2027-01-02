package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.MAX_TITLE_LENGTH
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors

/** Dialog dari menu chat yang tidak bergantung pada server. "Kirim masukan" diatur oleh FeedbackUiState. */
internal enum class ChatDialog { HELP, RENAME, DELETE }

@Composable
internal fun HelpDialog(onDismiss: () -> Unit) {
    ChatAlertDialog(title = "Cara pakai SiPasti", confirmText = "Selesai", onConfirm = onDismiss, onDismiss = onDismiss) {
        Text(
            "1. Buka barang di Tokopedia atau Shopee.\n" +
                "2. Tekan Share, lalu pilih SiPasti.\n" +
                "3. Tanya apa saja, bisa sampai tiga barang sekaligus.",
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

@Composable
internal fun RenameDialog(currentTitle: String, onRename: (String) -> Unit, onDismiss: () -> Unit) {
    var title by rememberSaveable { mutableStateOf(currentTitle.take(MAX_TITLE_LENGTH)) }
    ChatAlertDialog(
        title = "Ganti nama",
        confirmText = "Simpan",
        canConfirm = title.isNotBlank(),
        onConfirm = {
            onRename(title)
            onDismiss()
        },
        dismissText = "Batal",
        onDismiss = onDismiss,
    ) {
        DialogTextField(
            value = title,
            onValueChange = { title = it.take(MAX_TITLE_LENGTH) },
            label = "Nama chat",
            singleLine = true,
        )
    }
}

@Composable
internal fun DeleteDialog(onDelete: () -> Unit, onDismiss: () -> Unit) {
    ChatAlertDialog(
        title = "Hapus chat ini?",
        confirmText = "Hapus chat",
        confirmColor = MaterialTheme.colorScheme.error,
        onConfirm = {
            onDelete()
            onDismiss()
        },
        dismissText = "Batal",
        onDismiss = onDismiss,
    ) {
        Text(
            "Chat ini hilang dari riwayat di HP ini dan tidak bisa dikembalikan.",
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

@Composable
internal fun FeedbackDialog(
    state: FeedbackUiState,
    text: String,
    onTextChange: (String) -> Unit,
    onSend: () -> Unit,
    onDismiss: () -> Unit,
) {
    ChatAlertDialog(
        title = "Kirim masukan",
        confirmText = if (state.isSending) "Mengirim…" else "Kirim",
        canConfirm = text.isNotBlank() && !state.isSending,
        onConfirm = onSend,
        dismissText = "Batal",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Di atas kolomnya, supaya tidak tertutup keyboard.
            if (state.errorMessage != null) {
                Text(
                    text = "Belum terkirim. ${state.errorMessage}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                )
            }
            DialogTextField(
                value = text,
                onValueChange = onTextChange,
                label = "Apa yang kurang, atau yang kamu suka?",
                enabled = !state.isSending,
                modifier = Modifier.heightIn(min = 120.dp, max = 220.dp),
            )
            Text(
                text = "Masukanmu, juga tanya jawab yang kamu beri jempol, disimpan di server sampai dihapus.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.sipastiColors.onSurfaceMuted,
            )
        }
    }
}

@Composable
private fun DialogTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    singleLine: Boolean = false,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        enabled = enabled,
        textStyle = MaterialTheme.typography.bodyLarge,
        label = { Text(label) },
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        singleLine = singleLine,
        shape = MaterialTheme.shapes.small,
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
        ),
    )
}

/** Gaya yang sama untuk semua dialog di chat. */
@Composable
private fun ChatAlertDialog(
    title: String,
    confirmText: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    canConfirm: Boolean = true,
    confirmColor: Color = MaterialTheme.colorScheme.primary,
    dismissText: String? = null,
    content: @Composable () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
        titleContentColor = MaterialTheme.colorScheme.onSurface,
        textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        title = { Text(title, style = MaterialTheme.typography.titleMedium) },
        text = content,
        confirmButton = {
            TextButton(onClick = onConfirm, enabled = canConfirm) {
                Text(confirmText, color = if (canConfirm) confirmColor else Color.Unspecified)
            }
        },
        dismissButton = if (dismissText == null) null else {
            {
                TextButton(onClick = onDismiss) {
                    Text(dismissText, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        },
    )
}

@Preview
@Composable
private fun HelpDialogPreview() {
    SiPastiTheme { HelpDialog(onDismiss = {}) }
}

@Preview
@Composable
private fun RenameDialogPreview() {
    SiPastiTheme { RenameDialog(SampleData.earphone.title.orEmpty(), onRename = {}, onDismiss = {}) }
}

@Preview
@Composable
private fun DeleteDialogPreview() {
    SiPastiTheme { DeleteDialog(onDelete = {}, onDismiss = {}) }
}

@Preview
@Composable
private fun FeedbackDialogErrorPreview() {
    SiPastiTheme {
        FeedbackDialog(
            state = FeedbackUiState(isOpen = true, errorMessage = "Koneksi terputus. Cek internetmu, lalu coba lagi."),
            text = "Kartunya bagus, tapi jawabannya kepanjangan.",
            onTextChange = {},
            onSend = {},
            onDismiss = {},
        )
    }
}
