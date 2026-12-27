/** The page's one source of truth: which unit, does it answer, what it last said, and what a hand is changing just now. */
import { useLive } from "jtx-panel-kit/app/live";
import { Link } from "jtx-panel-kit/core/link";
import { Log } from "jtx-panel-kit/core/log";
import type { MidiAccessLike } from "jtx-panel-kit/core/midi";
import { Poller } from "jtx-panel-kit/core/poller";
import { Session } from "jtx-panel-kit/core/session";
import { Topics } from "jtx-panel-kit/core/topics";
import type { Action, Control } from "jtx-panel-kit/view/types";
import {
  CC, DEFAULT_CHANNEL, LETTERS, RECORDER, act, allOff, channelJob, chordChannel, control, controlChange, describer, featuresOf, note,
  parseSettings, percent, ping, read, readLights, readState, settingsOf, type Features, type PanelState,
} from "./device.js";
import { Singer } from "./sound.js";
import { DemoUnit } from "./unit.js";

type Topic = "lights" | "state";

/** Shown while no unit answers: every knob down, no light, the switches at their middle or left. */
const REST = new Uint8Array(180);
REST.set([0, 1, 0, 6, 0, 1]);
export class Model {
  readonly log = new Log(describer());
  /** the unit or the demo unit: connecting, the ports, one tab at a time (the kit's) */
  readonly link: Link;
  lights: Uint8Array = new Uint8Array(84);
  bytes: Uint8Array = REST.slice();
  /** the patch's build number, once it has answered */
  build = 0;
  channel: number = DEFAULT_CHANNEL;
  /** what this page last set CC 104 and 105 to: the unit can't report them, and both are off on a new connection */
  sync = { loop: 0, echo: 0 };
  /** what the hand says, until a reading that began after the unit took it */
  private hands = new Map<string, { v: number; settled: number }>();
  private readings = 0;
  private readonly topics = new Topics<Topic>();
  readonly singer = new Singer(() => (this.unit && this.linked ? this.state : null), () => this.unit?.target ?? -1, (n) => this.unit?.level(n), () => this.unit?.chord ?? []);

  constructor(midi?: () => Promise<MidiAccessLike>) {
    this.link = new Link({
      name: "ave100-unit", log: this.log, remember: "ave100-ports",
      // the kit's session only notes that the ping was answered, so read the build number as it goes by
      session: (port) => new Session(port, { message: ping.message, match: (x) => { const b = ping.match(x); if (b !== undefined && b !== this.build) (this.build = b), this.tell(); return b; } }, 500),
      begin: (s) => this.begin(s),
      end: () => this.allNotesOff(),
    }, midi);
    this.link.on(() => this.tell());
  }
  get unit() { return this.link.demo as DemoUnit | null; }
  get mode() { return this.link.mode; }
  get ports() { return this.link.ports; }
  get session() { return this.link.session; }
  get message() { return this.link.message; }

  on(t: Topic, fn: () => void) {
    return this.topics.on(t, fn);
  }
  tell(t: Topic = "state") {
    this.topics.tell(t);
  }
  notice(text: string) {
    this.link.say(text);
  }
  get features(): Features | null {
    return featuresOf(this.build);
  }
  /** it answers and its build is one this page knows */
  get linked() {
    return this.link.linked && !!this.features;
  }
  get controllable() {
    return this.linked && !!this.features?.cc;
  }
  get state(): PanelState {
    return read(this.bytes);
  }

  demo() {
    return this.link.startDemo(new DemoUnit());
  }
  /** Only from a click: the browser may ask for permission. */
  async connect(): Promise<boolean> {
    if (!(await this.link.connect())) return false;
    const ports = this.ports;
    // a port that names itself an AVE-100, if exactly one does and none was remembered; nothing but a ping goes out until it answers
    for (const side of ["input", "output"] as const) {
      const named = ports?.ports(side).filter((p) => /AVE[-_]100/.test(p.name)) ?? [];
      if (ports && !ports.chosen[side] && !ports.waitingFor(side) && named.length === 1) void ports.choose(side, named[0]!.id);
    }
    return true;
  }
  disconnect() {
    return this.link.disconnect();
  }

  /** The unit is this tab's. Returns what ends it. */
  private begin(s: Session): () => void {
    let was = "";
    const look = () => {
      const now = s.status.phase;
      if (now === was) return;
      was = now;
      if (now === "ready") void this.greet(s);
      else if (now !== "checking") this.forget();
    };
    const off = s.subscribe(look);
    look();
    let turn = 0;
    const poller = new Poller(
      s,
      [
        { every: 1, job: async (x) => {
          if (!this.features) return;
          const taking = this.state.recorder === 1 || this.state.recorder === 3;
          if (taking && turn++ % 10) return; // go easy on the unit during a take
          this.lights = await readLights(x);
          this.tell("lights");
        } },
        { every: 3, job: async (x) => {
          if (!this.features) return;
          const began = ++this.readings;
          const b = await readState(x);
          const changed = b.some((v, i) => v !== this.bytes[i] && (i < 0x14 || i > 0x15));
          this.bytes = b;
          let freed = false;
          for (const [k, h] of this.hands) if (began > h.settled) freed = this.hands.delete(k) || freed;
          if (changed || freed) this.tell();
        } },
      ],
      { gapMs: 30, retryMs: 1000, paused: () => document.hidden || (!!this.ports && this.ports.link !== "open") },
    );
    return () => {
      off();
      poller.stop();
      this.singer.stop();
      this.build = 0;
      this.channel = DEFAULT_CHANNEL;
      this.forget();
    };
  }
  /** A unit that has just answered: its channel. Clock following is off again on a new connection. */
  private async greet(s: Session) {
    this.sync = { loop: 0, echo: 0 };
    this.channel = DEFAULT_CHANNEL;
    if (this.features?.channel) {
      try {
        this.channel = (await s.run(channelJob())) as number;
      } catch {
        return;
      }
    }
    this.tell();
  }
  private forget() {
    this.lights = new Uint8Array(84); // what it showed last may not be so any more
    this.bytes = REST.slice();
    this.playing.clear();
    this.hands.clear();
    this.tell("lights");
  }
  stop() {
    this.link.stop();
  }

  value(c: Control): number {
    const h = this.hands.get(c.id);
    if (h) return h.v;
    const s = this.bytes;
    if (c.kind === "knob") return (s[c.state] ?? 0) | ((s[c.state + 1] ?? 0) << 8);
    return c.kind === "switch" || c.kind === "pad" ? (s[c.state] ?? 0) : 0;
  }
  act(id: string, a: Action) {
    const s = this.session;
    if (!s || !this.controllable) return;
    if (a.do === "set") this.hands.set(id, { v: a.value, settled: Infinity });
    // while KeyLearn has the key, a key button starts it listening and chooses nothing
    const key = a.do === "press" && this.value(control("mode")) !== 1 ? LETTERS.indexOf(id.replace(/^key/, "") || "-") : -1, as = key < 0 ? id : "key";
    if (key >= 0) this.hands.set(as, { v: key, settled: Infinity });
    const mine = this.hands.get(as);
    act(s, id, a, this.bytes, this.channel)
      .then(() => mine && (mine.settled = this.readings))
      .catch(() => {
        this.hands.delete(as);
        this.notice("That change was not sent: the unit is not ready.");
      });
    this.tell();
    this.tell("lights");
  }
  say(c: Control): string {
    const s = this.state;
    if (c.kind === "knob") return percent(this.value(c));
    if (c.kind === "pad") return this.value(c) ? "on" : "off";
    if (c.id === "feedback") return s.feedback ? `level ${s.feedback} of 3` : "off";
    if (c.id === "recorder") return RECORDER[s.recorder] ?? "";
    if (c.kind === "switch") {
      const v = this.value(c);
      return c.positions.find((p) => p.value === v)?.label || ({ doubling: "unison", mode: "KeyLearn", accidental: "natural" }[c.id] ?? "");
    }
    return "";
  }

  setSync(what: "loop" | "echo", value: number) {
    if (!this.linked || !this.features?.clock) return;
    this.sync[what] = value;
    this.session?.port.send(controlChange(this.channel, what === "loop" ? CC.loopSync : CC.echoSync, value));
    this.tell();
  }
  /** The unit writes this to its flash, so only on the owner's click. */
  async saveChannel(n: number) {
    const s = this.session;
    if (!s || !this.linked || !this.features?.channel) return;
    this.allNotesOff();
    try {
      this.channel = (await s.run(channelJob(n), { control: true })) as number;
      this.notice(`The unit is now on MIDI channel ${this.channel}, chords on ${chordChannel(this.channel)}.`);
    } catch {
      this.notice("The unit did not answer. It was not sent again: reconnect and see which channel it says.");
    }
    this.tell();
  }

  settingsText() {
    const s = settingsOf(this.bytes);
    // what a hand has just set counts, though the unit hasn't been read since
    for (const kind of [s.knobs, s.switches]) for (const id of Object.keys(kind)) if (this.hands.has(id)) kind[id] = this.value(control(id));
    const key = this.hands.get("key");
    if (s.switches.mode === 1) delete s.key;
    else if (key || !s.key) s.key = LETTERS[key?.v ?? 6 - (this.bytes[3] ?? 6)] ?? "C";
    return JSON.stringify(s, null, 1);
  }
  /** Send a saved panel back, control by control, at the unit's pace. */
  async loadSettings(text: string) {
    let s;
    const unit = this.session;
    try {
      s = parseSettings(text);
    } catch (e) {
      return this.notice((e as Error).message);
    }
    const momentary = !!(this.bytes[0xac] || this.bytes[0xad]);
    for (const [id, v] of [...Object.entries(s.pads), ...Object.entries(s.knobs), ...Object.entries(s.switches)]) {
      if (!this.controllable || this.session !== unit) return this.notice("Stopped: the unit went away part way through.");
      const c = control(id);
      if (c.kind === "pad") {
        if (!momentary && v !== this.value(c)) this.act(id, { do: "down" });
      } else this.act(id, { do: "set", value: v });
      await new Promise((r) => setTimeout(r, 40));
    }
    if (s.key && s.switches.mode !== 1 && this.controllable && this.session === unit) this.act(`key${s.key}`, { do: "press" }); // last: the mode is right by now
    this.notice(momentary ? "Sent. The pads are momentary, so they were left alone." : "Sent.");
  }

  /** notes this page holds down, as channel * 128 + note */
  playing = new Set<number>();
  isPlaying(n: number, chord = false) {
    return this.playing.has((chord ? chordChannel(this.channel) : this.channel) * 128 + n);
  }
  note(n: number, on: boolean, chord = false) {
    const ch = chord ? chordChannel(this.channel) : this.channel;
    if (!this.linked || this.playing.has(ch * 128 + n) === on) return;
    if (on) this.playing.add(ch * 128 + n);
    else this.playing.delete(ch * 128 + n);
    this.session?.port.send(note(ch, n, on));
    this.tell();
  }
  allNotesOff() {
    this.playing.clear();
    if (this.linked) {
      this.session?.port.send(allOff(this.channel));
      this.session?.port.send(allOff(chordChannel(this.channel)));
    }
    this.tell();
  }
  guide(on: boolean) {
    this.act("mode", { do: "set", value: on ? 1 : 0 });
    this.act("scale", { do: "set", value: on ? 1 : 0 });
  }
}
export const byId = control;

/** Draw again when that part of the model changes. */
export const useModel = (m: Model, t: Topic = "state") => useLive((again) => m.on(t, again), [m, t]);
