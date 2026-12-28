"""Menjalankan aplikasi di emulator dengan server tiruan, dan mengambil screenshot tiap layar.

Dijalankan oleh .github/workflows/emulator.yml. APK-nya harus dibangun dengan local.properties:
    SIPASTI_API_KEY=kunci-tiruan
    SIPASTI_BASE_URL=http://10.0.2.2:8080
"""

import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

import fake_server

PACKAGE = "com.satriabajaringan.sipasti"
ROOT = pathlib.Path(__file__).parents[2]
SHOTS = ROOT / "screenshots"
SHARE_1 = (
    "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan! "
    "https://tk.tokopedia.com/ZStLt9VgT/"
)
SHARE_2 = "Cek barang ini https://www.tokopedia.com/liger-official-store/handsfree-jb-12"


def adb(*args, check=True):
    return subprocess.run(["adb", *args], check=check, capture_output=True, timeout=120).stdout


def shell(command, check=True):
    return adb("shell", command, check=check).decode(errors="replace")


def nodes():
    """Semua yang terlihat di layar: (teks, kelas, tengah)."""
    shell("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml", check=False)
    xml = shell("cat /sdcard/ui.xml", check=False)
    if "<hierarchy" not in xml:
        return []
    found = []
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
        text = node.get("text") or node.get("content-desc") or ""
        found.append((text, node.get("class"), ((x1 + x2) // 2, (y1 + y2) // 2)))
    return found


def wait(text, seconds=40, exact=False):
    """Menunggu teks tampil, lalu mengembalikan letaknya."""
    end = time.time() + seconds
    seen = []
    while time.time() < end:
        seen = nodes()
        # Emulator yang baru menyala kadang menampilkan ini di atas aplikasi.
        if any("Launcher isn't responding" in n[0] for n in seen):
            x, y = next(center for label, _, center in seen if label == "Wait")
            shell(f"input tap {x} {y}")
            continue
        for label, _, center in seen:
            if label == text if exact else text in label:
                return center
        time.sleep(0.5)
    shot("GAGAL")
    sys.exit(f"Tidak menemukan {text!r}. Yang ada: {[n[0] for n in seen if n[0]]}")


def scroll_to(text):
    """Menggulung obrolan ke bawah sampai teksnya terlihat."""
    for _ in range(8):
        if any(text in n[0] for n in nodes()):
            return
        shell("input swipe 540 1300 540 700 400")
        time.sleep(1)
    shot("GAGAL")
    sys.exit(f"Tidak menemukan {text!r} sesudah digulung")


def gone(text):
    assert not any(text in n[0] for n in nodes()), f"{text!r} seharusnya tidak ada"


def tap(text, exact=True):
    x, y = wait(text, exact=exact)
    shell(f"input tap {x} {y}")
    time.sleep(1)


def write(text):
    x, y = next(center for _, kind, center in nodes() if kind == "android.widget.EditText")
    shell(f"input tap {x} {y}")
    time.sleep(1)
    shell(f"input text '{text.replace(' ', '%s')}'")
    time.sleep(1)


def shot(name):
    SHOTS.mkdir(exist_ok=True)
    (SHOTS / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print("screenshot", name, flush=True)


def share(text, component=True):
    target = f"-n {PACKAGE}/.ShareActivity" if component else ""
    shell(f"am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '{text}' {target}")


def open_app():
    shell(f"am start -n {PACKAGE}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER")


def kill():
    """Seperti Android mematikan aplikasi di latar belakang."""
    shell("input keyevent KEYCODE_HOME")
    time.sleep(2)
    shell(f"am kill {PACKAGE}")
    time.sleep(1)
    pid = shell(f"pidof {PACKAGE}", check=False).strip()
    assert not pid, f"Prosesnya masih hidup: {pid}"


def wait_answer(count):
    """Menunggu jawaban ke-count selesai terkirim dan tampil."""
    end = time.time() + 90
    while fake_server.Handler.answered < count:
        assert time.time() < end, "Jawabannya tidak pernah selesai"
        time.sleep(0.5)
    time.sleep(2)
    gone("TEKS YANG DITARIK")


def chats():
    return [body for path, body in fake_server.Handler.requests if path.endswith("/chat/stream")]


def flow():
    open_app()
    wait("Cek dulu cocoknya")
    shot("01-penjelasan-share")
    tap("Mulai")
    wait("Belum ada riwayat")
    shot("02-beranda-kosong")
    tap("Pengaturan")
    wait("Versi")
    shot("03-pengaturan")
    tap("Kembali")
    tap("Mulai chat")
    wait("Share barang dari")
    shot("04-chat-kosong")

    # Barang pertama lewat daftar Share milik Android, bukan langsung ke SiPasti.
    shell("input keyevent KEYCODE_HOME")
    share(SHARE_1, component=False)
    wait("SiPasti")
    shot("05-daftar-share")
    if not any("Membuka produk" in n[0] or "Hapus" == n[0] for n in nodes()):
        tap("SiPasti", exact=False)
        if any(n[0].lower() == "just once" for n in nodes()):
            tap(next(n[0] for n in nodes() if n[0].lower() == "just once"))
    wait("Moondrop")
    shot("06-share-satu-kartu")
    assert not chats(), "Belum boleh bertanya sebelum user bertanya"

    # Kartu bertahan sesudah prosesnya mati.
    kill()
    share(SHARE_2)
    wait("Handsfree")
    wait("Moondrop")
    wait("Mending yang mana?")
    shot("07-dua-kartu-sesudah-proses-mati")
    tap("Tutup")

    # Bertanya soal barang pertama saja.
    open_app()
    share(SHARE_2)
    x, y = [c for t, _, c in nodes_when("Handsfree") if t == "Hapus"][1]
    shell(f"input tap {x} {y}")
    time.sleep(1)
    gone("Handsfree")
    write("bisa dicolok ke hp tanpa jack?")
    shot("08-mengetik")
    tap("Kirim")
    # Tanpa wait(): uiautomator menunggu layar diam, padahal jawabannya sedang mengalir.
    shot("09-sedang-bekerja")
    time.sleep(4)
    shot("10-jawaban-mengalir")
    wait_answer(1)
    shot("11-jawaban")
    scroll_to("Bisa salah")
    shot("11-kartu-di-jawaban")
    assert len(chats()[-1]["links"]) == 1
    tap("Tutup")

    # Barang kedua di chat yang sama, sesudah prosesnya mati lagi.
    kill()
    share(SHARE_2)
    wait("Handsfree")
    shot("12-barang-kedua")
    tap("Mending yang mana?")
    wait_answer(2)
    shot("13-perbandingan")
    assert chats()[-1]["session_id"] == "ses_contoh" and len(chats()[-1]["links"]) == 1
    scroll_to("Bisa salah")
    shot("14-kartu-perbandingan")

    # Diputar.
    before = len(fake_server.Handler.requests)
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    shot("15-diputar")
    wait("Moondrop")
    shell("settings put system user_rotation 0")
    time.sleep(3)
    assert len(fake_server.Handler.requests) == before, "Memutar layar tidak boleh mengirim ulang"
    tap("Tutup")

    # Riwayat.
    # Aplikasinya terakhir ditinggal di layar chat, dan Android mengembalikannya ke sana.
    open_app()
    tap("Kembali")
    wait("Lanjutkan chat")
    shot("16-riwayat")
    tap("Lanjutkan chat")
    tap("Chat baru")
    wait("Share barang dari")
    tap("Kembali")
    tap("Moondrop", exact=False)
    wait("Chat baru")
    shot("17-dibuka-dari-riwayat")


def nodes_when(text):
    wait(text)
    return nodes()


def error_flow(server):
    server.shutdown()
    server.server_close()
    write("yakin?")
    tap("Kirim")
    wait("Koneksi terputus")
    shot("18-tanpa-koneksi")
    fake_server.start()
    tap("Coba lagi")
    wait_answer(3)
    gone("Koneksi terputus")
    shot("19-sesudah-coba-lagi")
    share("teks tanpa link")
    wait("Tidak ada link barang")
    shot("20-tanpa-link")


def missing_key():
    """APK tanpa kunci, seperti yang bisa diunduh dari Actions."""
    adb("install", "-r", str(ROOT / "tanpa-kunci.apk"))
    shell(f"pm clear {PACKAGE}")
    open_app()
    tap("Mulai")
    tap("Mulai chat")
    wait("Kunci API belum diisi")
    shot("21-tanpa-kunci")


def previews():
    """Membuka tiap @Preview, sama seperti yang tampil di Android Studio."""
    source = ROOT / "app/src/main/java"
    for file in sorted(source.rglob("*.kt")):
        text = file.read_text()
        package = re.search(r"^package (\S+)", text)[1]
        for name in re.findall(r"@Preview[^\n]*\n@Composable\nprivate fun (\w+)", text):
            shell(
                f"am start -S -n {PACKAGE}/androidx.compose.ui.tooling.PreviewActivity "
                f"--es composable {package}.{file.stem}Kt.{name}"
            )
            time.sleep(2.5)
            shot(f"preview-{name}")
    crashes = shell("logcat -d -b crash")
    assert PACKAGE not in crashes, crashes


if __name__ == "__main__":
    server = fake_server.start()
    for name in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        shell(f"settings put global {name} 0")
    adb("install", "-r", str(ROOT / "app/build/outputs/apk/debug/app-debug.apk"))
    shell("logcat -b crash -c", check=False)
    try:
        flow()
        error_flow(server)
        previews()
        missing_key()
    except Exception:
        shot("GAGAL")
        raise
    finally:
        SHOTS.mkdir(exist_ok=True)
        (SHOTS / "logcat.txt").write_bytes(adb("logcat", "-d", "-t", "3000", check=False))
        (SHOTS / "requests.txt").write_text("\n".join(map(str, fake_server.Handler.requests)))
    print("SEMUA LANGKAH SELESAI")
