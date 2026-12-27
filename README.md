# AVE-100 MIDI++

![The Audota AVE-100 from above, lit](public/ave-100.jpg)

Alternative firmware for the **Audota AVE-100** vocal processor, and its front panel as a web page:
<https://ave100.jamtronix.com>.

It is Audota's firmware V1.2.0 with things added. An independent project, not made, supported or endorsed by Audota.

> **Tried on one unit.** Installing from the public page, going back to the original firmware, recovery after an
> install cut off part-way, and the panel have worked on one AVE-100. Processor load with three chord voices has not
> been measured. Installing can leave a unit unusable. At your own risk.

## What it adds

- **A USB-MIDI mode.** Hold D + A at power-on to change the USB socket between sound card and MIDI port.
- **Panel control** by MIDI CC: knobs, pads, key, Recorder, switches.
- **The voice follows MIDI notes** (Key on KeyLearn, Scale on Chromatic).
- **Harmony from MIDI chords:** up to three voices from keys held on a second channel.
- **MIDI clock:** the Recorder can start and end on bar lines; the echo can take its time from the tempo.
- **A settable MIDI channel,** kept through power-off.

## Install

You need the unit and its power supply, Chrome or Edge on a computer, a USB cable that carries data, and `AVE_100.mr`
from [Audota's updater V1.2.0](https://en.audota.com/downloads). We don't hand out firmware: the installer changes your
copy of Audota's file in the browser and checks the result by SHA-256. Nothing is uploaded.

The page's Firmware tab goes through it step by step (and lets you practise on a pretend unit first):

1. Get `AVE_100.mr`. On Windows, after running the updater's setup:
   `C:\Program Files (x86)\Audota\AVE-100 Update\Firmware\AVE_100.mr`. On a Mac: inside the disk image, AudotaUpdate,
   Show Package Contents, Contents, MacOS, Firmware.
2. Switch the unit off (switch on the back), hold **Anti-Feedback + Recorder**, switch it on. Both lights flash red.
3. Open <https://ave100.jamtronix.com/#firmware>, choose the file, find the unit, install.
4. Wait for the unit to restart. Check it passes sound. Switch it off, hold **D + A**, switch it on: it shows up as a
   MIDI port called AVE-100.
5. Check the way back while nothing is wrong: hold Anti-Feedback + Recorder at power-on, see both lights flash, then
   switch off and on again without holding anything.

Never hold **C + B** at power-on: it is a hidden test that overwrites the pads' settings.

## Going back to the original firmware

Choose **Go back to Audota's firmware** on the Firmware tab: the same steps, with Audota's file as it is. Audota's own updater should also
work. The first has been done on one unit; Audota's updater has not been tried from this firmware. If an install is
cut short, the unit may show no lights: enter update mode and install again. Tried once, by switching off part-way
through writing. Update mode is in a part the install does not write, and it reads the buttons first.

## MIDI chart

Channel 8 as it comes. Chords are on the next channel up (9; from 16 it wraps to 1).

| CC | Control | Values |
|---|---|---|
| 20, 21, 22, 23 | Auto-Tune, Harmony, Echo, Reverb knobs | 0 to 127 |
| 24, 25 | PITCH, EFFECTS pads | 64 and up on, below off |
| 26 | key button | 0 to 6 = C to B |
| 27 | key mode | 0 major, 1 KeyLearn, 2 minor |
| 28 | scale | 0 Natural, 1 Chromatic |
| 29 | Anti-Feedback level | 0 to 3 |
| 30 | Recorder | 1 press, 2 stop, 3 clear |
| 31 | doubling | 0 +3rd, 1 unison, 2 -3rd |
| 102 | Vocal Erase | 0 off, else on |
| 103 | sharp / flat | 0 sharp, 1 natural, 2 flat |
| 104 | Recorder follows MIDI clock | 0 off; 1 to 16 beats to the bar; 64 and up = 4 |
| 105 | echo time from MIDI clock | 0 off; 1 = 1/4, 2 = dotted 1/8, 3 = 1/8, 4 = 1/8 triplet, 5 = 1/16 |
| 120, 123 | all notes off | any |

CC 104 and 105 are off at every power-on and USB connection. Notes on the unit's channel (pitch bend 2 semitones) lead
the voice when the guide is on; the last note is held for 2 seconds.

SysEx: `F0 7D 41 56 00 F7` answers `F0 7D 41 56 40 05 01 02 00 F7` (build 5 on V1.2.0).
`F0 7D 41 56 05 F7` reads the channel and `F0 7D 41 56 05 cc F7` (cc 0 to 15) saves it; both answer
`F0 7D 41 56 45 cc F7`. The firmware also has memory read, write and call commands used in development (the page
only reads the lights and switch positions), so treat the MIDI port as full access to the unit.

## In this repository

| Folder | What |
|---|---|
| `src/` | the page (Preact); the installer is in `src/firmware/`, and `recipe.json` there holds our bytes |
| (dependency) | [jtx-panel-kit](https://github.com/jonnosan/jtx-panel-kit) at a fixed commit (`package.json`): MIDI, the sender, the steps, the look |
| `firmware/` | our C code and the scripts that make the patch: [firmware/README.md](firmware/README.md) |
| `altstrument/` | draft entries for the [Altstrument](https://github.com/philmillman/altstrument) catalogue |
| `tests/` | `npm test`; with Audota's file too: `AVE_MR=/path/to/AVE_100.mr npm test`. `browser.py` walks the built page in Chrome |

    npm ci && npm test && npm run build

Publishing is by GitHub Pages from `main` (`.github/workflows/pages.yml`); a branch `next`, if there is one, is at `/next/`.

## What was tried on a real unit

| Part | On a real unit | How |
|---|---|---|
| Connecting, a second tab, the lead pulled | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: found by itself, build 5; taking the unit over; unplugged and back |
| The panel, both ways | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: knobs, keys, pads, KeyLearn's flashing |
| Pitch, echo, reverb, Recorder, Anti-Feedback | yes | On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages |
| The voice follows notes | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: a steady tone came out as the eight notes sent, measured |
| Harmony from chords | yes | On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages |
| Following MIDI clock | yes | On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages |
| Setting the MIDI channel | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: 5, then 8 again, read back after a new connection |
| Settings files | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: five controls changed and put back. The key is in the file only since then: on the demo unit |
| Putting our firmware on | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: over Audota's, 927 blocks, about 5 seconds; it then answered as build 5 |
| Going back to Audota's firmware | yes | On our AVE-100 through this page from its public address, 27 Dec 2026: 911 blocks, about 5 seconds; a sound card again |
| Installing again after one that was cut off | no | Tried once with the page before this one, 24 Dec 2026: switched off part-way through writing. This one: on a pretend unit |
| Firefox | no | Not tried |

MIT licence; [third-party notices](THIRD-PARTY.md). The licence covers this project's own code and drawings. It gives no rights in Audota's firmware, which is not part of this repository.
