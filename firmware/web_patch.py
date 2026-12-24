"""Write web/public/install/usbmidi-chord-patch.js: the bytes by which a built image differs from stock, as offsets in
the .mr file.

Only differing bytes are kept, so the file holds our code and our changes and none of the maker's. The image is longer
than stock: the page makes the longer file with zeros there, then applies the runs (the two length words of the .mr
header among them), and checks the result by SHA-256. Another compiler version gives other bytes and another hash: then
loader.js's CHORD_SHA256 changes too, and the new file has been on no unit.

    python web_patch.py AVE_100.mr BUILT.bin
"""
import hashlib
import json
import pathlib
import struct
import sys

HEADER = 0x280
TOTAL_AT, LENGTH_AT = 0x8D, 0x91  # the .mr file's length and its payload's 
STOCK_SHA = "bb66c171519dc0026136fc1630ef0ce9bf934d41085769de4e67d899dad03687"


def main():
    stock = pathlib.Path(sys.argv[1]).read_bytes()
    app = pathlib.Path(sys.argv[2]).read_bytes()
    assert hashlib.sha256(stock).hexdigest() == STOCK_SHA, "not Audota's V1.2.0 file"
    assert len(stock) - HEADER <= len(app) < 0x80000 and len(app) % 512 == 0, "not an image the page can send"
    out = bytearray(stock[:HEADER] + app)
    struct.pack_into("<I", out, TOTAL_AT, len(out))
    struct.pack_into("<I", out, LENGTH_AT, len(app))
    base = stock.ljust(len(out), b"\0")
    runs = []
    for i in range(len(out)):
        if out[i] != base[i]:
            if runs and runs[-1][0] + len(runs[-1][1]) == i:
                runs[-1][1].append(out[i])
            else:
                runs.append((i, bytearray([out[i]])))
    sha = hashlib.sha256(out).hexdigest()
    body = json.dumps([[at, b.hex()] for at, b in runs], separators=(",", ":"))
    js = pathlib.Path(__file__).resolve().parents[1] / "web" / "public" / "install" / "usbmidi-chord-patch.js"
    js.write_text("// Made by firmware/web_patch.py: our bytes only (firmware/usbmidi.c), by offset in AVE_100.mr.\n"
                  '"use strict";\n'
                  f'globalThis.AVE100_USBMIDI_CHORD = {{ length: {len(out)}, sha256: "{sha}", runs: {body} }};\n',
                  encoding="utf-8", newline="\n")
    print(f"{len(runs)} runs, {sum(len(b) for _, b in runs)} bytes; file {len(out)} bytes, SHA-256 {sha}")


if __name__ == "__main__":
    main()
