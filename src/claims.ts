/** What was tried on a real AVE-100 through this page: the labels, Help's table and the README come from here. A demo unit doesn't count, and
 *  neither do the scripts that tried the firmware itself. */
import type { Claims } from "jtx-panel-kit/core/claims";

const SAME = "On our AVE-100 through the page before this one, 24 Dec 2026; this one sends the same messages";
const SENDS = "On our AVE-100 through the page before this one, 24 Dec 2026. This one's installer is new: it sends the same bytes, on a pretend unit";
export const CLAIMS = {
  connect: { part: "Connecting", unit: false, how: "New here: one tab at a time, and taking the unit over. The page before it, 24 Dec 2026: connecting worked" },
  panel: { part: "The panel, both ways", unit: true, how: SAME },
  sound: { part: "Pitch, echo, reverb, Recorder, Anti-Feedback", unit: true, how: SAME },
  guide: { part: "The voice follows notes", unit: true, how: SAME },
  chords: { part: "Harmony from chords", unit: true, how: SAME },
  sync: { part: "Following MIDI clock", unit: true, how: SAME },
  channel: { part: "Setting the MIDI channel", unit: true, how: SAME },
  settings: { part: "Settings files", unit: true, how: SAME },
  install: { part: "Putting our firmware on", unit: false, how: SENDS },
  back: { part: "Going back to Audota's firmware", unit: false, how: SENDS },
  recovery: { part: "Installing again after one that was cut off", unit: false, how: `${SENDS}. Tried once, switched off part-way through writing` },
  firefox: { part: "Firefox", unit: false, how: "Not tried" },
} as const satisfies Claims;
