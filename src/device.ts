/** What the page sends to an AVE-100 with our firmware, and what it reads back.
 *
 *  Controls go as ordinary Control Changes on the unit's channel; the firmware hands each to the maker's own handler.
 *  SysEx is used for three things only: ping, the channel setting, and reading two fixed blocks of memory (the lights and
 *  the positions). This page never pokes or calls: it cannot write anywhere but the channel setting. */
import { Monitor, type Reply } from "jtx-panel-kit/core/monitor";
import type { Exchange, Session } from "jtx-panel-kit/core/session";
import type { Describe } from "jtx-panel-kit/core/log";
import type { Action, Control, PanelData, Switch } from "jtx-panel-kit/view/types";
import panelJson from "./panel.json";

export const panel = panelJson as unknown as PanelData;
export const control = (id: string) => panel.controls.find((c) => c.id === id) as Control;
/** The codec has no free memory listed, so it refuses to make a poke at all. */
export const monitor = new Monitor([0xf0, 0x7d, 0x41, 0x56], 256);
export const AT = { lights: 0x20013f48, lightsLength: 84, state: 0x20001340, stateLength: 180 } as const;
export const FULL = 4095;
export const DEFAULT_CHANNEL = 8;
export const chordChannel = (channel: number) => (channel % 16) + 1;

/** Control Change numbers (firmware/usbmidi.c). */
export const CC = { tune: 20, harmony: 21, echo: 22, reverb: 23, pitch: 24, effects: 25, key: 26, mode: 27, scale: 28, feedback: 29, recorder: 30, doubling: 31, erase: 102, accidental: 103, loopSync: 104, echoSync: 105 } as const;
const SWITCH_CC: Record<string, number> = { scale: CC.scale, mode: CC.mode, doubling: CC.doubling, erase: CC.erase, accidental: CC.accidental };
const KNOB_CC: Record<string, number> = { tune: CC.tune, harmony: CC.harmony, echo: CC.echo, reverb: CC.reverb };
const PAD = { pitch: 0, effects: 1 } as const;

// ---- which build answers
export interface Features { cc: boolean; channel: boolean; clock: boolean; chords: boolean }
const BUILDS: Record<number, Features> = {
  1: { cc: false, channel: false, clock: false, chords: false },
  2: { cc: true, channel: true, clock: false, chords: false },
  3: { cc: true, channel: true, clock: true, chords: false },
  4: { cc: true, channel: true, clock: true, chords: true },
  5: { cc: true, channel: true, clock: true, chords: true }, // the guide keeps its octave through a phrase
};
/** The build that the page installs (`put` in firmware/usbmidi.c), and what the demo unit answers as. */
export const NEWEST = Math.max(...Object.keys(BUILDS).map(Number));
/** A build this page was not written for gets nothing but its number shown. */
export const featuresOf = (build: number) => BUILDS[build] ?? null;

export const ping = {
  message: monitor.encode({ op: "ping" }),
  /** the patch's build number, if it is ours on V1.2.0 */
  match: (m: Uint8Array) => {
    const r = monitor.decodeReply(m);
    return r?.op === "ping" && r.info.length === 4 && r.info[1] === 1 && r.info[2] === 2 && r.info[3] === 0 ? r.info[0] : undefined;
  },
};

async function peek(x: Exchange, address: number, length: number): Promise<Uint8Array> {
  const a: Reply = await x(monitor.encode({ op: "peek", address, length }), (m) => {
    const d = monitor.decodeReply(m);
    if (d?.op === "refused") return d;
    return d?.op === "peek" && d.address === address && d.data.length === length ? d : undefined;
  });
  if (a.op !== "peek") throw new Error("The unit refused that");
  return a.data;
}
export const readLights = (x: Exchange) => peek(x, AT.lights, AT.lightsLength);
export const readState = (x: Exchange) => peek(x, AT.state, AT.stateLength);

/** The channel command: with no argument it reads; with one (1 to 16) the unit SAVES it in its flash. */
export const channelMessage = (set?: number) => {
  if (set !== undefined && !(Number.isInteger(set) && set >= 1 && set <= 16)) throw new RangeError(`no MIDI channel ${set}`);
  return Uint8Array.from([0xf0, 0x7d, 0x41, 0x56, 0x05, ...(set === undefined ? [] : [set - 1]), 0xf7]);
};
export const matchChannel = (m: Uint8Array) =>
  m.length === 7 && m[0] === 0xf0 && m[1] === 0x7d && m[2] === 0x41 && m[3] === 0x56 && m[4] === 0x45 && (m[5] ?? 16) < 16 ? (m[5] as number) + 1 : undefined;
export const channelJob = (set?: number) => (x: Exchange) => x(channelMessage(set), matchChannel, 1000);

export const controlChange = (channel: number, cc: number, value: number) => Uint8Array.of(0xb0 | (channel - 1), cc, value & 127);
export const note = (channel: number, n: number, on: boolean) => Uint8Array.of((on ? 0x90 : 0x80) | (channel - 1), n, on ? 100 : 0);
export const allOff = (channel: number) => controlChange(channel, 123, 0);

/** The one Control Change a named action comes to, or null if nothing needs sending. Throws for anything else. */
export function ccFor(id: string, a: Action, state: Uint8Array): [number, number] | null {
  const c = panel.controls.find((k) => k.id === id);
  if (!c || c.kind === "fixed") throw new RangeError(`${id} can't be worked from here`);
  if (c.kind === "knob" && a.do === "set") return [KNOB_CC[id] as number, Math.round((Math.max(0, Math.min(FULL, a.value)) * 127) / FULL)];
  if (c.kind === "switch" && a.do === "set") {
    if (!c.positions.some((p) => p.value === a.value)) throw new RangeError(`${id} has no position ${a.value}`);
    return [SWITCH_CC[id] as number, a.value];
  }
  if (c.kind === "pad" && (a.do === "down" || a.do === "up")) {
    const i = PAD[id as keyof typeof PAD];
    const cc = i ? CC.effects : CC.pitch;
    if ((state[0xac + i] ?? 0) !== 0) return [cc, a.do === "down" ? 127 : 0]; // momentary: held or let go
    return a.do === "down" ? [cc, state[9 + i] ? 0 : 127] : null; // latching: the other state
  }
  if (c.kind === "button") {
    if (id.startsWith("key") && a.do === "press") return [CC.key, c.press];
    if (id === "feedback" && a.do === "press") return [CC.feedback, ((state[6] ?? 0) + 1) % 4];
    const v = { press: 1, double: 2, long: 3 }[a.do as "press" | "double" | "long"];
    if (id === "recorder" && v) return [CC.recorder, v];
  }
  throw new RangeError(`${id} has no such move`);
}
/** The only way from the page to the unit's controls. */
export function act(s: Session, id: string, a: Action, state: Uint8Array, channel: number): Promise<unknown> {
  let cc: [number, number] | null;
  try {
    cc = ccFor(id, a, state);
  } catch (e) {
    return Promise.reject(e);
  }
  if (!cc) return Promise.resolve();
  const [n, v] = cc;
  // a knob or switch still waiting is replaced by the newer value
  return s.run(async () => s.port.send(controlChange(channel, n, v)), { control: true, ...(a.do === "set" ? { key: id } : {}) });
}

// ---- the state in words
export const u16 = (s: Uint8Array, at: number) => (s[at] ?? 0) | ((s[at + 1] ?? 0) << 8);
export const NOTES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
export const noteName = (n: number) => `${NOTES[n % 12]}${Math.floor(n / 12) - 1}`;
const KEY = [11, 9, 7, 5, 4, 2, 0]; // by the key button's number, B first
export function read(s: Uint8Array) {
  const learned = s[4] === 1;
  const root = learned ? (s[0x10] ?? 0) % 12 : ((KEY[s[3] ?? 6] ?? 0) + (s[5] === 0 ? 1 : s[5] === 2 ? 11 : 0)) % 12;
  const minor = learned ? s[0x11] === 1 : s[4] === 2;
  return {
    chromatic: s[0] === 1, doubling: s[1] ?? 1, erase: s[2] === 1, learned, learn: s[0xf] ?? 0, root, minor,
    guide: s[0] === 1 && s[4] === 1, feedback: s[6] ?? 0, pitch: s[9] === 1, effects: s[10] === 1, recorder: s[11] ?? 0,
    position: u16(s, 0x14) / 10, length: u16(s, 0x16) / 10, tune: u16(s, 0x18), harmony: u16(s, 0x1a), echo: u16(s, 0x1c), reverb: u16(s, 0x1e), amount: u16(s, 0x28),
  };
}
export type PanelState = ReturnType<typeof read>;
export const RECORDER = ["empty", "recording", "playing", "recording another layer", "stopped"];
export const percent = (v: number) => (v === 0 ? "off" : `${Math.round((v / FULL) * 100)} %`);
export const ECHO_TIMES = ["the unit's own (397 ms)", "a quarter note", "a dotted eighth", "an eighth", "an eighth triplet", "a sixteenth"];

// ---- the panel's settings as a file
export interface Settings { device: "AVE-100"; knobs: Record<string, number>; switches: Record<string, number>; pads: Record<string, number>; /** "C" to "B"; not in files of before 27 Dec 2026, and not while KeyLearn has the key */ key?: string }
/** the key buttons, in the order of CC 26 */
export const LETTERS = "CDEFGAB";
export function settingsOf(state: Uint8Array): Settings {
  const s: Settings = { device: "AVE-100", knobs: {}, switches: {}, pads: {} };
  for (const c of panel.controls) {
    if (c.kind === "knob") s.knobs[c.id] = u16(state, c.state);
    if (c.kind === "switch") s.switches[c.id] = state[c.state] ?? 0;
    if (c.kind === "pad") s.pads[c.id] = state[c.state] ?? 0;
  }
  if (state[4] !== 1) s.key = LETTERS[6 - (state[3] ?? 6)] ?? "C";
  return s;
}
/** Text from a file to settings; anything that does not fit this panel is refused whole. */
export function parseSettings(text: string): Settings {
  const refuse = () => new Error("That is not a settings file from this page");
  let s: Settings;
  try {
    s = JSON.parse(text) as Settings;
  } catch {
    throw refuse();
  }
  const fits = (o: unknown, kind: Control["kind"], ok: (c: Control, v: number) => boolean) =>
    typeof o === "object" && o !== null &&
    Object.entries(o).every(([id, v]) => panel.controls.some((c) => c.id === id && c.kind === kind && Number.isInteger(v) && ok(c, v as number)));
  if (s?.device !== "AVE-100" || !fits(s.knobs, "knob", (_, v) => v >= 0 && v <= FULL) ||
      !fits(s.switches, "switch", (c, v) => (c as Switch).positions.some((p) => p.value === v)) || !fits(s.pads, "pad", (_, v) => v === 0 || v === 1) ||
      (s.key !== undefined && !(typeof s.key === "string" && s.key.length === 1 && LETTERS.includes(s.key))))
    throw refuse();
  return s;
}

// ---- the log's words
const pc = (v: number) => percent(Math.round((v * FULL) / 127));
const CC_WORDS: Record<number, (v: number) => string> = {
  20: (v) => `Auto-Tune to ${pc(v)}`, 21: (v) => `Harmony to ${pc(v)}`, 22: (v) => `Echo to ${pc(v)}`, 23: (v) => `Reverb to ${pc(v)}`,
  24: (v) => `PITCH pad ${v >= 64 ? "on" : "off"}`, 25: (v) => `EFFECTS pad ${v >= 64 ? "on" : "off"}`,
  26: (v) => `press key ${"CDEFGAB"[v] ?? "?"}`, 27: (v) => `key mode ${["major", "KeyLearn", "minor"][v] ?? "?"}`,
  28: (v) => `scale ${v ? "Chromatic" : "Natural"}`, 29: (v) => `Anti-Feedback level ${v}`,
  30: (v) => ["", "Recorder press", "Recorder stop", "Recorder clear"][v] || "Recorder ?",
  31: (v) => `doubling ${["+3rd", "unison", "-3rd"][v] ?? "?"}`, 102: (v) => `Vocal Erase ${v ? "on" : "off"}`,
  103: (v) => `sharp/flat: ${["sharp", "natural", "flat"][v] ?? "?"}`,
  104: (v) => (v ? `looper follows MIDI clock, ${v >= 64 ? 4 : v} beats to the bar` : "looper free of MIDI clock"),
  105: (v) => `echo time: ${ECHO_TIMES[v] ?? "?"}`, 120: () => "all sound off", 123: () => "all notes off",
};
export function describer(): Describe {
  return (dir, m) => {
    const kind = (m[0] ?? 0) >> 4;
    const ch = ((m[0] ?? 0) & 15) + 1;
    if (kind === 9 && m[2]) return { text: `note ${noteName(m[1] ?? 0)} starts, channel ${ch}` };
    if (kind === 8 || kind === 9) return { text: `note ${noteName(m[1] ?? 0)} ends, channel ${ch}` };
    if (kind === 11) return { text: `${CC_WORDS[m[1] ?? 0]?.(m[2] ?? 0) ?? `controller ${m[1]}`}, channel ${ch}` };
    if (dir === "out") {
      if (m.length === 6 && m[4] === 5) return { text: "which MIDI channel?" };
      if (m.length === 7 && m[4] === 5) return { text: `save MIDI channel ${(m[5] ?? 0) + 1} in the unit` };
      const r = monitor.decodeRequest(m);
      if (r?.op === "ping") return { text: "is our firmware there?" };
      if (r?.op === "peek" && r.address === AT.lights) return { text: "read the lights", poll: true };
      if (r?.op === "peek" && r.address === AT.state) return { text: "read the positions", poll: true };
      return { text: "unknown" };
    }
    const channel = matchChannel(m);
    if (channel) return { text: `the channel is ${channel}` };
    const r = monitor.decodeReply(m);
    if (r?.op === "ping") return { text: `yes: build ${r.info[0]} on V${r.info.slice(1).join(".")}` };
    if (r?.op === "peek" && r.address === AT.lights) return { text: "the lights", poll: true };
    if (r?.op === "peek" && r.address === AT.state) return { text: "the positions", poll: true };
    if (r?.op === "refused") return { text: "refused" };
    return { text: "unknown" };
  };
}
