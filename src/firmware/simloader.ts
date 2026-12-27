/** A pretend AVE-100 in update mode, for practising and for the tests. It answers as ours did; how the real one behaves when something goes
 *  wrong is not known, so the faults are inventions to exercise the page. */
import type { HidWire } from "jtx-panel-kit/install/wire";
import { WireError } from "jtx-panel-kit/install/wire";
import { sleep } from "jtx-panel-kit/core/timer";
import { BLOCK, frame, reports } from "./loader.js";

/** The *At numbers count blocks from 0. */
export interface Fault {
  name?: string; mode?: string; version?: string; mute?: boolean;
  silentStart?: boolean; silentAt?: number; badCrcAt?: number; nakAt?: number; twiceAt?: number; stallAt?: number; noFinish?: boolean;
  /** the cable is pulled when this block arrives */
  goneAt?: number;
}
export class SimLoader implements HidWire {
  readonly log = { frames: [] as number[], blocks: [] as number[], image: [] as Uint8Array[], length: 0, started: false, finished: false, reports: [] as Uint8Array[] };
  private stream: number[] = [];
  private queue: Uint8Array[] = [];
  private shut = false;
  private gone = false;
  /** @param paceMs how long it takes over a block */
  constructor(private readonly fault: Fault = {}, private readonly paceMs = 0) {}
  get waiting() {
    return this.queue.length;
  }
  /** what the unit's memory holds now, block after block */
  get flash() {
    const out = new Uint8Array(BLOCK * this.log.image.length);
    this.log.image.forEach((b, i) => out.set(b, i * BLOCK));
    return out;
  }
  private reply(payload: number[], spoil = false) {
    const f = frame(Uint8Array.from(payload));
    if (spoil) f[f.length - 1]! ^= 1;
    this.queue.push(...reports(f));
  }
  private handle(p: number[]) {
    const { fault, log } = this, pad = (s: string, n: number) => Array.from({ length: n }, (_, i) => s.charCodeAt(i) || 0);
    log.frames.push(p[0]!);
    if (p[0] === 0 && !fault.mute) this.reply([1, ...pad(fault.name ?? "AVE-100", 32), ...[0, 1, 2].flatMap(() => pad(fault.version ?? "B1.0.0", 7)), ...pad(fault.mode ?? "B", 2)]);
    if (p[0] === 2) {
      log.started = true;
      log.length = (p[6]! | (p[7]! << 8) | (p[8]! << 16) | (p[9]! << 24)) >>> 0;
      if (!fault.silentStart) this.reply([3, 1]);
    }
    if (p[0] === 4) {
      const n = ((p[1]! | (p[2]! << 8) | (p[3]! << 16) | (p[4]! << 24)) >>> 0) - 0x00800080;
      if (fault.goneAt === n) return void (this.gone = true);
      log.image.push(Uint8Array.from(p.slice(5)));
      log.blocks.push(n);
      if (fault.silentAt !== n) this.reply([5, fault.nakAt === n ? 0 : 1], fault.badCrcAt === n);
      if (fault.twiceAt === n) this.reply([5, 1]);
    }
    if (p[0] === 0xff) log.finished = true;
  }
  private there() {
    if (this.gone) throw new WireError("The unit was unplugged or switched off.");
    if (this.shut) throw new WireError("The connection is closed.");
  }
  async send(r: Uint8Array) {
    this.there();
    const { fault, log } = this;
    if (fault.stallAt !== undefined && log.started && log.blocks.length === fault.stallAt) throw new WireError("The unit has stopped taking messages.");
    if (fault.noFinish && r[0] === 8 && r[5] === 0xff) throw new WireError("The unit was unplugged or switched off.");
    log.reports.push(r.slice());
    this.stream.push(...r.subarray(1, 1 + r[0]!));
    while (this.stream.length) {
      const s = this.stream;
      if (s[0] !== 0xaa) { this.stream = []; break; } // the wake-up bytes
      const n = s[2]! | (s[3]! << 8);
      if (s.length < 4 || s.length < n + 6) break;
      this.stream = s.slice(n + 6);
      this.handle(s.slice(4, n + 4));
    }
  }
  async receive() {
    if (this.paceMs) await sleep(this.log.started && !this.log.blocks.length ? 1200 : this.paceMs);
    this.there();
    const got = this.queue.shift();
    if (got) return got;
    this.shut = true;
    return null;
  }
  async close() {
    this.shut = true;
  }
}
