package com.satriabajaringan.sipasti.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Tombol ikon di baris atas. [label] tidak terlihat, tapi dibacakan TalkBack. */
class TopBarButton(@param:DrawableRes val iconRes: Int, val label: String, val onClick: () -> Unit)

/** Baris paling atas di Beranda dan Pengaturan. Tombolnya bulat, sama dengan kepala chat. */
@Composable
fun TopBar(
    title: String,
    modifier: Modifier = Modifier,
    showLogo: Boolean = false,
    leftButton: TopBarButton? = null,
    rightButton: TopBarButton? = null,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 10.dp)
            .heightIn(min = 48.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leftButton != null) CircleButton(leftButton)
        if (showLogo) {
            Image(
                painter = painterResource(R.drawable.ic_sipasti_logo),
                contentDescription = null, // namanya sudah ada di judul
                modifier = Modifier
                    .padding(start = 4.dp)
                    .size(36.dp),
            )
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (rightButton != null) CircleButton(rightButton)
    }
}

/** Terlihat 42dp, area sentuhnya 48dp. */
@Composable
private fun CircleButton(button: TopBarButton) {
    Box(
        modifier = Modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = button.onClick),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier.size(42.dp),
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerLowest,
            shadowElevation = 6.dp,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    painter = painterResource(button.iconRes),
                    contentDescription = button.label,
                    modifier = Modifier.size(20.dp),
                    tint = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

@Preview
@Composable
private fun TopBarPreview() {
    SiPastiTheme { TopBarSamples() }
}

@Preview(fontScale = 2f)
@Composable
private fun TopBarLargeFontPreview() {
    SiPastiTheme { TopBarSamples() }
}

@Composable
private fun TopBarSamples() {
    Surface {
        Column {
            TopBar(
                title = "SiPasti",
                showLogo = true,
                rightButton = TopBarButton(R.drawable.ic_settings, "Pengaturan", onClick = {}),
            )
            TopBar(
                title = "Pengaturan",
                leftButton = TopBarButton(R.drawable.ic_back, "Kembali", onClick = {}),
            )
        }
    }
}
