"""Build usbmidi.c into a copy of the application image inside Audota's V1.2.0 update file. Needs clang on the PATH.

    python build.py AVE_100.mr OUT.bin          then: python web_patch.py AVE_100.mr OUT.bin

OUT.bin holds the maker's code with ours in it: keep it to yourself and don't commit it. It is 8 KB longer than stock.
The C file is our own; the addresses below say where in the maker's image it is called from.
"""

import hashlib
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
HEADER = 0x280  # of the .mr file, before the application image
SHA = "eb998e2f8c145a9a014ca6ff711acc58c143bb29781d734e5d3f67e0f2290f5a"  # the application image
ITCM, CODE_AT, ROOM = 0x400, 0x23E28, 0x768
PART2_AT, PART2_ROOM = 0x253F8, 0x408  # image offset of the second piece (zeros in stock)
# The third piece: added after the stock image, its last word making the sum of all MAGIC (hook_usb checks it).
# The loader erases to image offset 0x80000 whatever we add up to there.
PART3_AT, PART3_SIZE, MAGIC = 0x71E00, 0x2000, 0x494D5641
OFF = 0x670 - ITCM  # ITCM address -> offset in the image
HOOKS = {0x1BBAC: (0x1A900, "hook_usb"), 0x15594: (0x26B8, "hook_sample"),
             0x2BD0: (0x5F30, "hook_snap"), 0x1BB84: (0x1E168, "hook_panel"), 0x1BB56: (0x1E478, "hook_event"),
             0x33C6: (0x59E8, "hook_shift")}


def bl(at, to):
    o = to - (at + 4)
    s, i1, i2 = (o >> 24) & 1, (o >> 23) & 1, (o >> 22) & 1
    return struct.pack("<HH", 0xF000 | s << 10 | (o >> 12) & 0x3FF,
                       0xD000 | (i1 ^ s ^ 1) << 13 | (i2 ^ s ^ 1) << 11 | (o >> 1) & 0x7FF)


def compile_c(source):
    with tempfile.TemporaryDirectory() as d:
        o = Path(d) / "g.o"
        subprocess.run(["clang", "-target", "thumbv7em-none-eabihf", "-mcpu=cortex-m7", "-Oz", "-ffreestanding",
                        "-fno-unwind-tables", "-fno-math-errno", "-ffp-contract=off", "-fno-builtin", "-Wall",
                        "-mno-outline", "-fno-jump-tables",  # no code or tables where the piece rules can't see them
                        "-c", str(HERE / source), "-o", str(o)], check=True)
        e = o.read_bytes()
    shoff, = struct.unpack_from("<I", e, 0x20)
    n, strx = struct.unpack_from("<HH", e, 0x30)
    sec = [struct.unpack_from("<10I", e, shoff + 40 * i) for i in range(n)]
    names = [e[sec[strx][4] + s[0] :].split(b"\0")[0].decode() for s in sec]
    for nm, s in zip(names, sec, strict=True):
        if nm.startswith((".data", ".bss", ".rodata")) and s[5]:
            raise SystemExit(f"section {nm} is not empty: the source must be self-contained")
    t = names.index(".text")
    text = bytearray(e[sec[t][4] : sec[t][4] + sec[t][5]])
    sy = next(s for s in sec if s[1] == 2)
    st = sec[sy[6]][4]
    syms, ends = {}, {}
    for i in range(sy[5] // 16):
        nm, val, size, _inf, _oth, sh = struct.unpack_from("<IIIBBH", e, sy[4] + 16 * i)
        if sh == t and e[st + nm] != ord("$"):  # not the compiler's code/data marks
            name = e[st + nm :].split(b"\0")[0].decode()
            syms[name], ends[name] = val & ~1, (val & ~1) + size
    for s in sec:
        if s[1] == 9 and s[7] == t:  # relocations of .text: addresses of our own functions and tables
            for i in range(s[5] // 8):
                at, info = struct.unpack_from("<II", e, s[4] + 8 * i)
                relocate(text, at, info & 255, struct.unpack_from("<IIIBBH", e, sy[4] + 16 * (info >> 8)), t)
    return text, syms, ends


def relocate(text, at, kind, sym, t):
    _nm, val, _sz, inf, _oth, sh = sym
    assert sh == t, "the source must be self-contained"
    a, b = struct.unpack_from("<HH", text, at)
    if kind in (47, 48):  # MOVW, MOVT
        add = (a & 15) << 12 | (a >> 10 & 1) << 11 | (b >> 12 & 7) << 8 | b & 255
        thumb = 1 if inf & 15 == 2 else 0
        v = CODE_AT + val + (add if add < 0x8000 else add - 0x10000) | thumb
        v = v >> 16 if kind == 48 else v & 0xFFFF
        struct.pack_into("<HH", text, at, a & 0xFBF0 | v >> 12 | (v >> 11 & 1) << 10,
                         b & 0x8F00 | (v >> 8 & 7) << 12 | v & 255)
    elif kind == 2:  # a 32-bit word
        thumb = 1 if inf & 15 == 2 else 0
        struct.pack_into("<I", text, at, struct.unpack_from("<I", text, at)[0] + CODE_AT + val | thumb)
    else:
        raise SystemExit(f"relocation type {kind} at {at:#x} is not handled")


def main():
    stock = Path(sys.argv[1]).read_bytes()[HEADER:]
    assert hashlib.sha256(stock).hexdigest() == SHA, "not Audota's V1.2.0 file"
    img = bytearray(stock)
    text, syms, ends = compile_c("usbmidi.c")
    room = ROOM + PART2_ROOM + PART3_SIZE - 4
    assert len(text) <= room, f"{len(text)} bytes do not fit in {room}"
    assert len(img) == PART3_AT
    # hook_sample and hook_shift run in the audio interrupt before hook_usb has copied anything; all six hooks run
    # outside MIDI mode, so they must not depend on the third piece.
    assert all(ends[n] <= ROOM for n in ("hook_usb", "hook_sample", "hook_snap", "hook_shift"))
    assert ends["hook_panel"] <= ROOM + PART2_ROOM and ends["hook_event"] <= ROOM + PART2_ROOM
    assert syms["hook_usb"] < syms["hook_sample"] < syms["hook_snap"] < syms["hook_panel"]
    assert not any(img[PART2_AT : PART2_AT + PART2_ROOM])
    second = text[ROOM : ROOM + PART2_ROOM]
    img[PART2_AT : PART2_AT + len(second)] = second
    third = bytearray(text[ROOM + PART2_ROOM :].ljust(PART3_SIZE, b"\0"))
    words = struct.unpack(f"<{PART3_SIZE // 4}I", third)
    struct.pack_into("<I", third, PART3_SIZE - 4, (MAGIC - sum(words[:-1])) & 0xFFFFFFFF)
    img += third
    at = CODE_AT + OFF
    assert not any(img[at : at + ROOM])
    img[at : at + len(text[:ROOM])] = text[:ROOM]
    for site, (old, name) in HOOKS.items():
        assert img[site + OFF : site + OFF + 4] == bl(site, old), hex(site)
        img[site + OFF : site + OFF + 4] = bl(site, CODE_AT + syms[name])
    for o, was, new in ((0x61C, 0x23A28, 0x23A28 + ROOM), (0x65C, 0x1A898, 0x1A898 + 0xC00)):
        assert struct.unpack_from("<I", img, o)[0] == was
        struct.pack_into("<I", img, o, new)
    Path(sys.argv[2]).write_bytes(img)
    diff = sum(a != b for a, b in zip(img[: len(stock)], stock, strict=True))
    print(f"code {len(text)} of {room} bytes; {diff} bytes differ from stock; length {len(img)}, stock {len(stock)}")


main()
