/** What was tried on a real AVE-100 through this page: the labels, Help's table and the README come from here. A demo unit doesn't count, and
 *  neither do the scripts that tried the firmware itself. */
import type { Claims } from "jtx-panel-kit/core/claims";

const ON = "On our AVE-100 through this page from its public address, 27 Dec 2026";
export const CLAIMS = {
  connect: { part: "Connecting, a second tab, the lead pulled", unit: true, how: `${ON}: found by itself, build 5; taking the unit over; unplugged and back` },
  panel: { part: "The panel, both ways", unit: true, how: `${ON}: knobs, keys, pads, KeyLearn's flashing` },
  sound: { part: "Pitch, echo, reverb, Recorder, Anti-Feedback", unit: true, how: "On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages" },
  guide: { part: "The voice follows notes", unit: true, how: `${ON}: a steady tone came out as the eight notes sent, measured` },
  chords: { part: "Harmony from chords", unit: true, how: "On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages" },
  sync: { part: "Following MIDI clock", unit: true, how: "On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages" },
  channel: { part: "Setting the MIDI channel", unit: true, how: `${ON}: 5, then 8 again, read back after a new connection` },
  settings: { part: "Settings files", unit: true, how: `${ON}: five controls changed and put back. The key is in the file only since then: on the demo unit` },
  install: { part: "Putting our firmware on", unit: true, how: `${ON}: over Audota's, 927 blocks, about 5 seconds; it then answered as build 5` },
  back: { part: "Going back to Audota's firmware", unit: true, how: `${ON}: 911 blocks, about 5 seconds; a sound card again` },
  recovery: { part: "Installing again after one that was cut off", unit: false, how: "Tried once with the page before this one, 24 Dec 2026: switched off part-way through writing. This one: on a pretend unit" },
  firefox: { part: "Firefox", unit: false, how: "Not tried" },
} as const satisfies Claims;
