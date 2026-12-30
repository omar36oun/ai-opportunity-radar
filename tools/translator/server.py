"""
Local English -> Arabic translation server for AI Opportunity Radar (optional).

It loads one small CTranslate2 model (quickmt-en-ar, about 360 MB, CC-BY-4.0) and answers on the loopback
interface only. The radar starts it on demand and stops it after 15 idle minutes; nothing here touches the network.

  python -I server.py --model <model folder> [--port 0] [--fake]

  POST /translate   body {"text": "..."}  ->  {"text": "...", "seconds": 0.4}
  GET  /health      ->  {"ok": true, "model": "quickmt-en-ar"}

--fake answers "[ar] <text>" without a model. It exists for the test suite and for checking the plumbing.
Rules: loopback only, a Host header other than 127.0.0.1 / localhost is refused (DNS rebinding), at most 1500
characters per request, one request at a time, no logging of the text.
"""
import argparse
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

MAX_BODY = 16 * 1024
MAX_CHARS = 1500
MODEL_NAME = "quickmt-en-ar"


def load_translator(model_dir):
    import ctranslate2
    import sentencepiece as spm

    translator = ctranslate2.Translator(
        model_dir, device="cpu", compute_type="int8", intra_threads=max(1, min(4, os.cpu_count() or 2)), inter_threads=1
    )
    src = spm.SentencePieceProcessor(model_file=os.path.join(model_dir, "src.spm.model"))
    tgt = spm.SentencePieceProcessor(model_file=os.path.join(model_dir, "tgt.spm.model"))

    def translate(text):
        tokens = src.encode(text, out_type=str)
        out = translator.translate_batch([tokens], beam_size=4, max_decoding_length=400)[0].hypotheses[0]
        return tgt.decode(out)

    return translate


def make_handler(translate):
    class Handler(BaseHTTPRequestHandler):
        server_version = "RadarTranslator"
        sys_version = ""

        def log_message(self, fmt, *args):  # never log request text
            return

        def _json(self, code, body):
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _host_ok(self):
            host = (self.headers.get("Host") or "").split(":")[0].lower()
            return host in ("127.0.0.1", "localhost")

        def do_GET(self):
            if not self._host_ok():
                return self._json(403, {"error": "host"})
            if self.path == "/health":
                return self._json(200, {"ok": True, "model": MODEL_NAME})
            return self._json(404, {"error": "not found"})

        def do_POST(self):
            if not self._host_ok():
                return self._json(403, {"error": "host"})
            if self.path != "/translate":
                return self._json(404, {"error": "not found"})
            try:
                length = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                length = -1
            if length <= 0 or length > MAX_BODY:
                return self._json(413, {"error": "body size"})
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
                text = body.get("text")
            except Exception:
                return self._json(400, {"error": "json"})
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_CHARS:
                return self._json(400, {"error": "text"})
            started = time.time()
            try:
                result = translate(text.strip())
            except Exception:
                return self._json(500, {"error": "translation failed"})
            return self._json(200, {"text": result, "seconds": round(time.time() - started, 2)})

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--fake", action="store_true")
    args = parser.parse_args()
    if args.fake:
        translate = lambda text: "[ar] " + text
    else:
        translate = load_translator(args.model)
    server = HTTPServer(("127.0.0.1", args.port), make_handler(translate))
    print("READY %d" % server.server_address[1], flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
