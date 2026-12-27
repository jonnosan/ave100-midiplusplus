/** The AVE-100 in update mode, over USB HID: messages in Mooer's frames, cut into 64-byte reports. Stricter than the maker's own updater: the
 *  exact answer with a good sum each time, nothing sent twice, and no finish unless every block was answered. An answer carries no block
 *  number, so one that nobody asked for ends it too. The caller closes the wire. */
import { sha256 } from "jtx-panel-kit/files/bytes";
import { build, type Recipe } from "jtx-panel-kit/install/recipe";
import { type BlockPlan, type Outcome, sendBlocks, type Watch } from "jtx-panel-kit/install/send";
import { type HidUnit, type HidWire, type Wire, WireError } from "jtx-panel-kit/install/wire";
import { sleep } from "jtx-panel-kit/core/timer";
import recipeFile from "./recipe.json" with { type: "json" };

export const RECIPE: Recipe = recipeFile;
export const HEADER = 0x280, BLOCK = 512, STOCK_BLOCKS = 911, OUR_BLOCKS = 927, STOCK_LENGTH = HEADER + BLOCK * STOCK_BLOCKS;
const ADDRESS = 0x00800080;
/** below image offset 0x80000: the loader erases no further */
const MOST = 1023;
const WAKE = Uint8Array.of(0, 0, 0, 0, 0xff, 0xff);
/** the only loader ever seen */
const LOADER = "B1.0.0";
export const START_MS = 80_000, BLOCK_MS = 20_000, SURPLUS_MS = 500;
/** The loader has two channels; the one with 64-byte reports is the one that answers. */
export const HID: HidUnit = {
  vendorId: 0x34db, productId: 0xf000, report: 64, sendMs: 5000,
  words: { other: "That is the unit's other channel. Press the button again and choose the other \"Bootloader\" entry.", taken: "The unit is there, but another program has it. Close Audota's updater and any other copy of this page." },
};

export function crc(bytes: Uint8Array) {
  let c = 0;
  for (const b of bytes) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
  }
  return c ^ 0xffff;
}
const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
export function frame(payload: Uint8Array) {
  const body = Uint8Array.of(payload.length & 255, payload.length >> 8, ...payload), c = crc(body);
  return Uint8Array.of(0xaa, 0x55, ...body, c >> 8, c & 255);
}
export function reports(bytes: Uint8Array) {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += 63) {
    const part = bytes.subarray(i, i + 63), r = new Uint8Array(64);
    r[0] = part.length;
    r.set(part, 1);
    out.push(r);
  }
  return out;
}
/** The loader takes any block number from 0x200 up and the flash address wraps, so a wrong one can overwrite the loader itself, which has no
 *  recovery. Every message passes here just before it is sent: a data block goes only if it is whole and lies inside an image of `blocks`. */
export function inside(payload: Uint8Array, blocks: number) {
  if (payload[0] !== 4) return;
  const n = (((payload[1] ?? 0) | ((payload[2] ?? 0) << 8) | ((payload[3] ?? 0) << 16) | ((payload[4] ?? 0) << 24)) >>> 0) - ADDRESS;
  if (!(Number.isInteger(blocks) && blocks <= MOST && payload.length === 5 + BLOCK && n >= 0 && n < blocks)) throw new WireError("A block outside the image was held back.");
}

/** Whole messages over the reports. */
export class Loader implements Wire {
  /** how many blocks the image has that may go now; none until an install begins */
  blocks = 0;
  constructor(private readonly hid: HidWire) {}
  /** nothing came that wasn't asked for */
  quiet() {
    if (this.hid.waiting) throw new WireError("The unit sent something that was not asked for.");
  }
  async raw(bytes: Uint8Array) {
    this.quiet();
    for (const r of reports(bytes)) await this.hid.send(r);
  }
  async send(payload: Uint8Array) {
    inside(payload, this.blocks);
    await this.raw(frame(payload));
  }
  async receive(ms: number): Promise<Uint8Array | null> {
    let got: number[] = [];
    const end = performance.now() + ms;
    for (;;) {
      const r = await this.hid.receive(Math.max(0, end - performance.now()));
      if (!r) {
        if (got.length) throw new WireError("The unit's answer broke off part way.");
        return null;
      }
      const size = r[0] ?? 0;
      if (r.length !== 64 || size < 1 || size > 63) throw new WireError("The unit sent something that isn't its update mode's.");
      got = got.concat([...r.subarray(1, 1 + size)]);
      if (got[0] !== 0xaa || (got.length > 1 && got[1] !== 0x55)) throw new WireError("The unit's answer isn't one of its update mode's.");
      if (got.length < 4) continue;
      const n = (got[2] ?? 0) | ((got[3] ?? 0) << 8);
      if (got.length < n + 6) continue;
      if (got.length > n + 6) throw new WireError("The unit's answer has more in it than it says.");
      if (crc(Uint8Array.from(got.slice(2, n + 4))) !== (((got[n + 4] ?? 0) << 8) | (got[n + 5] ?? 0))) throw new WireError("The unit's answer arrived damaged.");
      return Uint8Array.from(got.slice(4, n + 4));
    }
  }
  close() {
    return this.hid.close();
  }
}

const text = (b: Uint8Array) => String.fromCharCode(...b).split("\0")[0] ?? "";
/** Who is there: null if it is an AVE-100 in update mode with the loader we know, or why not. Changes nothing. */
async function who(w: Wire): Promise<string | null> {
  await w.send(Uint8Array.of(0, 0));
  const p = await w.receive(2000);
  if (!p) return "The unit doesn't answer.";
  if (p.length !== 56 || p[0] !== 1) return "The unit answered something else than expected.";
  const name = text(p.subarray(1, 33)), mode = text(p.subarray(54, 56)), versions = [33, 40, 47].map((i) => text(p.subarray(i, i + 7)));
  if (name !== "AVE-100") return `This is not an AVE-100 (it says "${name}").`;
  if (mode !== "B") return "The unit is not in update mode.";
  if (versions.some((v) => v !== LOADER)) return `Its update mode is one this page has never seen (${versions.join(", ")}).`;
  return null;
}
/** Wakes the loader and asks who it is. */
export async function greet(w: Loader): Promise<string | null> {
  try {
    await w.raw(WAKE);
    return await who(w);
  } catch (e) {
    if (e instanceof WireError) return e.message;
    throw e;
  }
}
const same = (a: Uint8Array, ...b: number[]) => a.length === b.length && b.every((v, i) => v === a[i]);
const answered = (a: Uint8Array) => `The unit answered ${[...a.subarray(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(" ")}, which is not a yes.`;
/** `allowed`: the one image that may be sent, by its SHA-256. */
export async function install(w: Loader, image: Uint8Array, allowed: string, watch: Watch = {}, surplusMs = SURPLUS_MS): Promise<Outcome> {
  const blocks = (image.length - HEADER) / BLOCK;
  if (blocks !== STOCK_BLOCKS && blocks !== OUR_BLOCKS) return { is: "failed", confirmed: 0, written: false, stopped: false, why: "The page's file isn't one it knows. Nothing was sent." };
  const plan: BlockPlan = {
    allowed: [allowed], ready: who, startWrites: true, firstWritten: 0, pauseMs: 0,
    start: Uint8Array.of(2, 0, ...u32(ADDRESS), ...u32(BLOCK * blocks)), startMs: START_MS,
    blocks, blockMs: () => BLOCK_MS,
    block: (d, n) => [Uint8Array.of(4, ...u32(ADDRESS + n), ...d.subarray(HEADER + n * BLOCK, HEADER + (n + 1) * BLOCK))],
    refusal: (a, to) => (to === "start" ? same(a, 3, 1) : same(a, 5, 1)) ? null : answered(a),
    silent: "The unit stopped answering.",
    finish: async () => {
      await sleep(surplusMs); // one answer too many would mean that a block's was not its own
      w.quiet();
      await w.send(Uint8Array.of(0xff, 0)); // no answer: the unit restarts
      return null;
    },
  };
  w.blocks = blocks;
  try {
    return await sendBlocks(w, image, plan, watch);
  } finally {
    w.blocks = 0;
  }
}
export const isStock = async (file: Uint8Array) => file.length === STOCK_LENGTH && (await sha256(file)) === RECIPE.stock;
/** The maker's file made longer, with our changes in it. Refuses anything but the maker's file. The .mr header's two lengths are among the changes. */
export const ours = (stock: Uint8Array) => build(stock, RECIPE, { length: STOCK_LENGTH, keep: [] });
