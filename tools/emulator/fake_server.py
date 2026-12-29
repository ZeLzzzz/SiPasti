"""Server SiPasti tiruan untuk tes emulator. Isinya jawaban asli yang direkam di app/src/test/resources/fixtures."""

import json
import pathlib
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FIXTURES = pathlib.Path(__file__).parents[2] / "app/src/test/resources/fixtures"
KEY = "kunci-tiruan"
PORT = 8080


class Handler(BaseHTTPRequestHandler):
    requests = []  # (path, body), dibaca oleh run.py
    feedback_status = 204  # diubah run.py untuk mencoba yang gagal
    answered = 0  # jawaban yang sudah terkirim sampai selesai

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        Handler.requests.append((self.path, body))
        if self.headers.get("X-API-Key") != KEY:
            return self.reply(401, (FIXTURES / "error-401.json").read_bytes())
        if self.path == "/api/v1/preview":
            time.sleep(1)
            name = "preview-tokopedia-1.json" if "ZStLt9VgT" in body["url"] else "preview-tokopedia-2.json"
            return self.reply(200, (FIXTURES / name).read_bytes())
        if self.path == "/api/v1/feedback":
            if Handler.feedback_status == 204:
                self.send_response(204)
                return self.end_headers()
            return self.reply(Handler.feedback_status, b'{"error": "x", "code": "DATABASE_UNAVAILABLE"}')
        self.stream("stream-banding.txt" if body.get("session_id") or "panjang" in body["message"] else "stream-tanya.txt")

    def reply(self, status, data):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def stream(self, name):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        # Jawaban salah yang ditarik lagi dengan `reset`, seperti di server asli.
        wrong = 'event: text\ndata: {"delta":"TEKS YANG DITARIK"}\n\nevent: reset\ndata: {}\n\n'
        events = [wrong] + (FIXTURES / name).read_text().split("\n\n")
        for event in events:
            self.wfile.write((event.strip() + "\n\n").encode())
            self.wfile.flush()
            time.sleep(1.5 if "event: step" in event else 0.15)
        Handler.answered += 1

    def log_message(self, *args):
        pass


def start():
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
