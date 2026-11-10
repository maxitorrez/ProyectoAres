"""Detector de palabras clave de Ares (Vosk, vocabulario cerrado).

Protocolo por stdin/stdout, sin red ni archivos:
  entrada: [4 bytes longitud little-endian][PCM int16 mono 16 kHz]; longitud 0 = salir
  salida:  una línea JSON por pedido: {"text": "..."}
Al arrancar imprime {"ready": true, "missing": [...]} con las palabras que el
modelo no conoce.
Uso: python -I vosk_kws.py <carpeta_modelo> <gramática JSON>
"""
import json
import os
import struct
import sys

import vosk

MAX_BYTES = 16000 * 2 * 30  # 30 s


def vocab(model_dir):
    path = os.path.join(model_dir, "graph", "words.txt")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return {line.split()[0] for line in f if line.strip()}


def main():
    model_dir, grammar_json = sys.argv[1], sys.argv[2]
    grammar = [g for g in json.loads(grammar_json) if isinstance(g, str)]
    vosk.SetLogLevel(-1)
    words = vocab(model_dir)
    missing = sorted({w for g in grammar if g != "[unk]" for w in g.split()} - words) if words else []
    model = vosk.Model(model_dir)
    out = sys.stdout
    out.write(json.dumps({"ready": True, "missing": missing}) + "\n")
    out.flush()
    stdin = sys.stdin.buffer
    while True:
        head = stdin.read(4)
        if len(head) < 4:
            break
        (n,) = struct.unpack("<I", head)
        if n == 0:
            break
        if n > MAX_BYTES:
            stdin.read(n)
            out.write(json.dumps({"text": "", "error": "audio demasiado largo"}) + "\n")
            out.flush()
            continue
        pcm = stdin.read(n)
        rec = vosk.KaldiRecognizer(model, 16000, json.dumps(grammar, ensure_ascii=False))
        rec.AcceptWaveform(pcm)
        text = json.loads(rec.FinalResult()).get("text", "")
        out.write(json.dumps({"text": text}, ensure_ascii=False) + "\n")
        out.flush()


if __name__ == "__main__":
    main()
