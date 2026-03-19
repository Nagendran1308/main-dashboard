"""
proxy_server.py
─────────────────────────────────────────────────────
Local Python proxy that forwards requests from the Angular UI
to api.anthropic.com — solving the browser CORS block.

HOW TO RUN:
  1. Make sure Python 3 is installed (https://python.org)
  2. Set your Anthropic API key (one of two ways):
       Windows:  set ANTHROPIC_API_KEY=sk-ant-xxxxx
       Mac/Linux: export ANTHROPIC_API_KEY=sk-ant-xxxxx
     OR just edit ANTHROPIC_KEY below directly.
  3. Open a terminal in this folder and run:
       python proxy_server.py
  4. Open your dashboard at:  http://localhost:3000

No extra packages needed — uses Python standard library only.
─────────────────────────────────────────────────────
"""

import http.server
import urllib.request
import urllib.error
import json
import os
import mimetypes

# ── CONFIG ────────────────────────────────────────────
PORT          = 3000

Key = os.getenv("GEMINI_KEY")
print("key_111", Key)
# REPLACE with:
GEMINI_KEY = Key
# ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + Key
# ─────────────────────────────────────────────────────

CORS_HEADERS = {
    "Access-Control-Allow-Origin":  "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-api-key, anthropic-version",
}


class ProxyHandler(http.server.BaseHTTPRequestHandler):

    # ── Silence default request logs (keep it clean) ──
    def log_message(self, fmt, *args):
        print(f"  → {self.command} {self.path}")

    # ── CORS preflight ────────────────────────────────
    def do_OPTIONS(self):
        self.send_response(204)
        for k, v in CORS_HEADERS.items():
            self.send_header(k, v)
        self.end_headers()

    # ── Static file serving ───────────────────────────
    def do_GET(self):
        # Map "/" to main_dashboard.html
        file_path = "main_dashboard.html" if self.path == "/" else self.path.lstrip("/")

        # Block directory traversal
        safe_path = os.path.normpath(os.path.join(os.getcwd(), file_path))
        if not safe_path.startswith(os.getcwd()):
            self.send_error(403, "Forbidden")
            return

        if not os.path.isfile(safe_path):
            self.send_error(404, f"Not found: {self.path}")
            return

        mime, _ = mimetypes.guess_type(safe_path)
        mime = mime or "application/octet-stream"

        with open(safe_path, "rb") as f:
            data = f.read()

        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        for k, v in CORS_HEADERS.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    # ── API proxy ─────────────────────────────────────
    def do_POST(self):
        if self.path != "/api/chat":
            self.send_error(404, "Not found")
            return

        # Read request body from the browser
        length   = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(length)

        # # Forward to Anthropic
        # req = urllib.request.Request(
        #     ANTHROPIC_URL,
        #     data    = raw_body,
        #     method  = "POST",
        #     headers = {
        #         "Content-Type":      "application/json",
        #         "x-api-key":         ANTHROPIC_KEY,
        #         "anthropic-version": "2023-06-01",
        #     },
        # )

        # REPLACE with:
        incoming = json.loads(raw_body)
        messages = incoming.get("messages", [])
        contents = []
        for i, msg in enumerate(messages):
            role    = "model" if msg["role"] == "assistant" else "user"
            content = msg["content"]
            if i == 0 and role == "user":
                content = "You are a Crisis Management AI assistant for flood and substation risk monitoring.\n\n" + content
            contents.append({"role": role, "parts": [{"text": content}]})

        gemini_payload = json.dumps({"contents": contents}).encode("utf-8")

        req = urllib.request.Request(
            GEMINI_URL,
            data    = gemini_payload,
            method  = "POST",
            headers = {"Content-Type": "application/json"},
        )

        # try:
        #     with urllib.request.urlopen(req) as resp:
        #         status      = resp.status
        #         resp_body   = resp.read()

        try:
            with urllib.request.urlopen(req) as resp:
                resp_body = resp.read()
            data       = json.loads(resp_body)
            reply_text = data["candidates"][0]["content"]["parts"][0]["text"]
            resp_body  = json.dumps({
                "content": [{"type": "text", "text": reply_text}]
            }).encode("utf-8")
            status = 200

        except urllib.error.HTTPError as e:
            status    = e.code
            resp_body = e.read()

        except Exception as e:
            error_payload = json.dumps({"error": {"message": str(e)}}).encode()
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            for k, v in CORS_HEADERS.items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(error_payload)
            return

        # Return Anthropic's response to the browser
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(resp_body)))
        for k, v in CORS_HEADERS.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(resp_body)


# ── START ─────────────────────────────────────────────
if __name__ == "__main__":
    server = http.server.HTTPServer(("", PORT), ProxyHandler)
    print()
    print("  ✅  Crisis Dashboard Proxy running!")
    print()
    print("  🌐  Open your dashboard at:")
    print(f"       http://localhost:{PORT}")
    print()

    #     print("  ⚠️   API key not set! Edit proxy_server.py or run:")
    #     print("       set ANTHROPIC_API_KEY=sk-ant-...   (Windows)")
    #     print("       export ANTHROPIC_API_KEY=sk-ant-... (Mac/Linux)")
    #     print()
    # else:
    #     print("  🔑  API key loaded ✓")
    #     print()
    if GEMINI_KEY == Key:
        print("  ⚠️   Gemini API key not set! Edit proxy_server.py")
        print("       Set GEMINI_KEY = 'AIzaSy...'")
        print()
    else:
        print("  🔑  Gemini API key loaded ✓")
        print()
    print("  Press Ctrl+C to stop.")
    print()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  🛑  Server stopped.")
