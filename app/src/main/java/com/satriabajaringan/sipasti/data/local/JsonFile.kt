package com.satriabajaringan.sipasti.data.local

import com.satriabajaringan.sipasti.data.remote.SiPastiJson
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer

/** Menyimpan satu objek sebagai file JSON di HP. */
class JsonFile<T>(
    private val file: File,
    private val serializer: KSerializer<T>,
    private val scope: CoroutineScope,
) {
    // Satu per satu, supaya simpanan terakhir yang menang.
    private val writer = Dispatchers.IO.limitedParallelism(1)

    /** null kalau file-nya belum ada atau rusak. */
    fun read(): T? = try {
        if (file.exists()) SiPastiJson.decodeFromString(serializer, file.readText()) else null
    } catch (e: IOException) {
        null
    } catch (e: IllegalArgumentException) { // JSON rusak
        null
    }

    fun write(value: T) {
        scope.launch(writer) {
            try {
                // Lewat file sementara: kalau aplikasi mati di tengah jalan, file lama tetap utuh.
                val temporary = File(file.path + ".tmp")
                temporary.writeText(SiPastiJson.encodeToString(serializer, value))
                Files.move(temporary.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            } catch (e: IOException) {
                // Penyimpanan HP penuh: chat tetap jalan, hanya tidak tersimpan.
            }
        }
    }
}
