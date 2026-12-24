# The firmware

`usbmidi.c` is our own code: USB-MIDI mode, panel control, the MIDI-note guide, the looper and echo following MIDI
clock, and harmony voices following MIDI chords. It is added to Audota's V1.2.0, which is not here and is not ours to
give out.

Build, with clang (LLVM) on the PATH and your own `AVE_100.mr`:

    python build.py AVE_100.mr built.bin
    python web_patch.py AVE_100.mr built.bin

The first puts our code into a copy of the image inside the file (keep `built.bin` to yourself: it is mostly Audota's).
The second writes `web/public/install/usbmidi-chord-patch.js`, which holds only the bytes that differ. With the clang
used here (clang version 23.1.7) the result is byte for byte what has been installed on a unit: SHA-256 `38c6b40f…`. Another
compiler version gives other bytes; then the installer refuses them until `CHORD_SHA256` in `loader.js` is changed, and
the new build has been on no unit.

The emulator tests used while writing it are not in this repo: they need Audota's code. So there is no automated test of
the firmware here.

## Limits of what is in it

The addresses in `usbmidi.c` and `build.py` are places in Audota's V1.2.0 image, found by reading it. They are useless
on any other version, and `build.py` refuses any other file.
