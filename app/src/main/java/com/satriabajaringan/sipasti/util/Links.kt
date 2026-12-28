package com.satriabajaringan.sipasti.util

private val LINK = Regex("""https?://[^\s<>"{}|\\^`\[\]]+""", RegexOption.IGNORE_CASE)

/** Link pertama di teks Share, atau null kalau tidak ada. */
fun findLink(text: String): String? =
    LINK.find(text)?.value?.trimEnd('.', ',', '!', '?', ';', ':', ')')
