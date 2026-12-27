/** The firmware steps: what is chosen and found, and the job that writes. Views only draw it. What is sent is firmware/loader.ts. */
import { keep, kept } from "jtx-panel-kit/core/store";
import { sha256 } from "jtx-panel-kit/files/bytes";
import { BUSY_TAB, SendJob, type SendState } from "jtx-panel-kit/install/job";
import { Walk } from "jtx-panel-kit/install/walk";
import { type HidLike, hidOf, type HidWire, openHid, WireError } from "jtx-panel-kit/install/wire";
import { BLOCK, greet, HEADER, HID, install, isStock, Loader, OUR_BLOCKS, ours, RECIPE, STOCK_BLOCKS } from "./firmware/loader.js";
import { SimLoader } from "./firmware/simloader.js";

export type Way = "on" | "off";
/** the maker's file and ours, with the sum each must have when it is sent */
interface Files { stock: Uint8Array; ours: Uint8Array; sums: Record<Way, string> }
const STEPS = [
  { id: "choose" }, { id: "risk", ticks: [{ id: "risk", text: "read what can go wrong" }] }, { id: "own", ticks: [{ id: "own", text: "look after your settings" }] },
  { id: "file" }, { id: "find" }, { id: "send" }, { id: "check" },
] as const;
/** Files of our own for the pretend unit: nothing of the maker's, and no real unit is ever sent them (`sums`, and `demo` in `send`). */
const pretend = async (): Promise<Files> => {
  let s = 7;
  const stock = Uint8Array.from({ length: HEADER + BLOCK * STOCK_BLOCKS }, () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 24), o = new Uint8Array(HEADER + BLOCK * OUR_BLOCKS);
  o.set(stock);
  o.fill(0x42, stock.length);
  return { stock, ours: o, sums: { on: await sha256(o), off: await sha256(stock) } };
};
/** which way a job that broke off was going, so that finishing it means that one */
const WAY = "ave100:way";
export const hidHere = () => hidOf() !== null;
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const AGAIN = "Switch it off, hold Anti-Feedback + Recorder, switch it on, and look for it again.";

export class Flasher {
  way: Way = "on";
  /** on a pretend unit */
  demo: boolean;
  files: Files | null = null;
  /** something is being read or looked for */
  waiting = false;
  /** a unit in update mode is there and has said who it is */
  found = false;
  said: { text: string; bad: boolean } | null = null;
  /** pull the pretend cable half way */
  accident = false;
  walk = this.steps();
  readonly job: SendJob;
  /** An install broke off, and the unit hasn't been seen to go since: its update mode may hold half a message, so it must be switched off first. */
  mustGo = false;
  private went = false;
  private unit: Loader | null = null;
  private readonly ears = new Set<() => void>();

  /** @param pace ms the pretend unit takes over a block */
  constructor(private readonly hid: () => HidLike | null = hidOf, private readonly pace = 3) {
    const self = this;
    this.demo = !hid();
    // the start erases, so the first block's place in the job is already too late to be told
    this.job = new SendJob({ name: "ave100", get blocks() { return self.blocks; }, firstWritten: 0, tell: () => this.tell() });
    if (this.demo) this.job.use(false);
    hid()?.addEventListener("disconnect", (e) => {
      const d = e.device as { vendorId?: number; productId?: number };
      if (d.vendorId !== HID.vendorId || d.productId !== HID.productId) return;
      this.went = true;
      if (this.mustGo) { this.mustGo = false; this.said = null; this.tell(); }
    });
  }
  on(fn: () => void) { this.ears.add(fn); return () => void this.ears.delete(fn); }
  tell() { for (const e of [...this.ears]) e(); }
  get blocks() { return this.way === "off" ? STOCK_BLOCKS : OUR_BLOCKS; }
  private steps() {
    const w = new Walk("ave100", STEPS, {
      until: "send",
      lacks: (s) => {
        if (s === "file" && !this.files) return ["choose Audota's file"];
        if (this.job.state.is === "done") return []; // the unit was let go of after it
        return s === "find" && !this.found ? ["find the unit"] : s === "send" ? ["install it"] : [];
      },
      running: () => this.busy,
    });
    w.subscribe(() => this.tell());
    return w;
  }
  get busy() { return this.job.running || this.waiting || (!this.demo && this.job.elsewhere); }
  private forget() { void this.unit?.close(); this.unit = null; this.found = false; }

  /** A job that broke off, here or before a reload: from the first step, the way it was going. */
  finish() { this.begin(kept(WAY) === "off" ? "off" : "on", false); }
  go(id: string) {
    if (this.busy) return;
    const at = (x: string) => this.walk.steps.findIndex((s) => s.id === x);
    this.said = null;
    if (at(id) < at("send") && this.job.state.is !== "none") { this.job.reset(); this.forget(); }
    this.walk.go(id);
    this.tell();
  }
  next() { this.said = null; this.walk.next(); this.tell(); }
  /** From the first step, on a real or a pretend unit. */
  begin(way: Way = this.way, demo = this.demo) {
    if (this.busy || (!demo && !this.hid())) return;
    this.forget();
    if (demo !== this.demo) this.files = null;
    this.job.use(!demo); this.job.reset();
    this.demo = demo; this.way = way; this.said = null; this.accident = false;
    this.walk = this.steps();
    this.tell();
  }
  /** Straight back to update mode after a job that broke off: what was read and ticked stays. */
  again() {
    if (this.busy) return;
    this.forget(); this.job.reset(); this.said = null;
    this.walk.go("find");
  }
  async choose(file: Blob | null) {
    if (this.busy) return;
    this.waiting = true; this.forget(); this.job.reset(); this.files = null; this.said = null; this.tell();
    try {
      if (!file) this.files = await pretend();
      else {
        const stock = new Uint8Array(await file.arrayBuffer());
        if (!(await isStock(stock))) throw new Error("This is not Audota's AVE-100 V1.2.0 file (AVE_100.mr). Nothing was done with it.");
        this.files = { stock, ours: await ours(stock), sums: { on: RECIPE.result, off: RECIPE.stock } };
      }
      this.said = { text: file ? "That is the right file. Our version was made from it and checked, on this computer." : "Pretend files made.", bad: false };
    } catch (e) { this.said = { text: why(e), bad: true }; }
    this.waiting = false; this.tell();
  }
  /** Asks who is there, and changes nothing. */
  async find() {
    const f = this.files;
    if (this.busy || !f) return;
    if (!this.demo && this.mustGo) { this.said = { text: "Switch the unit off first: after an install that broke off, the page waits until it has seen it go. If it is off already, load this page again.", bad: true }; return this.tell(); }
    this.forget(); this.job.reset(); this.said = null; this.waiting = true; this.tell();
    let unit: Loader | null = null;
    try {
      const wire = await this.open(() => {
        if (!unit || this.unit !== unit) return;
        this.found = false; // while it is written to, the sender notices by itself
        if (!this.job.running && this.job.state.is === "none") { this.said = { text: `The unit was unplugged or switched off. ${AGAIN}`, bad: true }; if (this.walk.at === "send") this.walk.go("find"); }
        this.tell();
      });
      if (!wire) this.said = { text: "No unit was chosen. If the list was empty, the unit isn't in update mode yet.", bad: true };
      else {
        unit = this.unit = new Loader(wire);
        // in another tab an install may have begun while the browser's list was open: then not a word goes out from here
        const there = unit, asked = await this.job.alone(() => greet(there)), not = asked ? asked.said : BUSY_TAB;
        if (not && !asked) { this.forget(); this.said = { text: not, bad: true }; }
        else if (not) { this.forget(); this.said = { text: `${not} Nothing was changed. ${AGAIN}`, bad: true }; }
        else this.found = true;
      }
    } catch (e) {
      this.forget();
      if (!(e instanceof WireError)) throw e;
      this.said = { text: `${e.message} Nothing was changed.`, bad: true };
    } finally { this.waiting = false; this.tell(); }
  }
  private async open(gone: () => void): Promise<HidWire | null> {
    if (this.demo) return new SimLoader(this.accident ? { goneAt: 400 } : {}, this.pace);
    const hid = this.hid();
    if (!hid) throw new WireError("This browser can't reach the unit: use Chrome or Edge on a computer.");
    return openHid(hid, HID, gone);
  }

  async send() {
    const f = this.files, unit = this.unit, { way, demo } = this;
    if (this.busy || !f || !unit || !this.found || this.job.state.is !== "none") return;
    this.said = null; this.went = false;
    await this.job.run(async (watch) => {
      if (!demo) keep(WAY, way); // here it is this tab's: one that was refused must not change it
      return install(unit, way === "on" ? f.ours : f.stock, f.sums[way], watch);
    });
    const end = this.job.state as SendState;
    if (!demo && end.is === "failed" && end.written) this.mustGo = !this.went;
    this.forget(); this.accident = false; // also after a failure: the unit needs its power taken away, and is found again
    this.tell();
  }
}
