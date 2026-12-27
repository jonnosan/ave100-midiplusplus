/** The page's own rules, with a pretend HID unit and a pretend browser MIDI. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeMidi } from "jtx-panel-kit/testing/fakemidi";
import { sha256 } from "jtx-panel-kit/files/bytes";
import type { HidDeviceLike, HidLike } from "jtx-panel-kit/install/wire";
import { claimRows } from "jtx-panel-kit/core/claims";
import { readFileSync } from "node:fs";
import { CLAIMS } from "../src/claims.js";
import { Flasher } from "../src/flasher.js";
import { type Fault, SimLoader } from "../src/firmware/simloader.js";
import { Model } from "../src/model.js";
import { DemoUnit } from "../src/unit.js";

const until = async (f: () => unknown, ms = 5000) => { for (const end = Date.now() + ms; !f(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error(`waited for ${f}`); };
/** A browser's HID with one unit behind it, over the pretend loader. */
function fakeHid(fault: Fault = {}, bytes = 64) {
  const ears = new Set<(e: { data: DataView }) => void>(), gone = new Set<(e: { device: unknown }) => void>();
  const o = { sim: new SimLoader(fault), asked: 0, nothing: false };
  const flush = async () => { while (o.sim.waiting) { const r = (await o.sim.receive())!; ears.forEach((f) => f({ data: new DataView(r.buffer, r.byteOffset, r.byteLength) })); } };
  const d: HidDeviceLike & { opened: boolean } = {
    vendorId: 0x34db, productId: 0xf000, opened: false, collections: [{ outputReports: [{ items: [{ reportSize: 8, reportCount: bytes }] }] }],
    open: async () => void (d.opened = true), close: async () => void (d.opened = false),
    sendReport: async (_, r) => { await o.sim.send(r); await flush(); },
    addEventListener: (_, f) => void ears.add(f), removeEventListener: (_, f) => void ears.delete(f),
  };
  const hid: HidLike = { requestDevice: async () => (o.asked++, o.nothing ? [] : [d]), addEventListener: (_, f) => void gone.add(f), removeEventListener: (_, f) => void gone.delete(f) };
  return { hid, o, d, leave: () => gone.forEach((f) => f({ device: d })), again: (f: Fault = {}) => (o.sim = new SimLoader(f)) };
}
/** As far as the send step, on the pretend unit. */
async function toSend(f: Flasher) {
  f.next();
  f.walk.tick("risk", true), f.next();
  f.walk.tick("own", true), f.next();
  await f.choose(null);
  f.next();
  await f.find();
  f.next();
}
afterEach(() => vi.unstubAllGlobals());

describe("the firmware steps on the pretend unit", () => {
  it.each(["on", "off"] as const)("the way %s, from the first step to the last", async (way) => {
    const f = new Flasher(() => null, 0);
    f.begin(way);
    await toSend(f);
    expect(f.walk.at).toBe("send");
    await f.send();
    expect([f.job.state.is, f.blocks]).toEqual(["done", way === "on" ? 927 : 911]);
    f.next();
    expect(f.walk.at).toBe("check");
  }, 30_000);
  it("a cable pulled half way: it says so, and the same steps from update mode finish it", async () => {
    const f = new Flasher(() => null, 0);
    f.accident = true;
    await toSend(f);
    await f.send();
    expect(f.job.state).toMatchObject({ is: "failed", written: true, confirmed: 400 });
    expect([f.job.broke, f.found]).toEqual([true, false]);
    await f.send(); // nothing to send to
    expect(f.job.state).toMatchObject({ confirmed: 400 });
    f.again();
    expect(f.walk.at).toBe("find");
    await f.find();
    f.next();
    await f.send();
    expect([f.job.state.is, f.job.broke]).toEqual(["done", false]);
  }, 30_000);
  it("no step opens before those it needs", async () => {
    const f = new Flasher(() => null, 0);
    for (const id of ["own", "file", "find", "send", "check"]) { f.go(id); expect(f.walk.at).toBe("choose"); }
    await f.send();
    expect(f.job.state.is).toBe("none");
  });
});
describe("a real unit over HID", () => {
  it("Audota's file only: any other is refused, and then nothing can be looked for or sent", async () => {
    const h = fakeHid(), f = new Flasher(() => h.hid, 0);
    await f.choose(new Blob([new Uint8Array(467_072)]));
    expect([f.files, f.said?.bad]).toEqual([null, true]);
    await f.find();
    expect(h.o.asked).toBe(0);
  });
  it("the pretend files never reach a real unit: they go when the way changes to it", async () => {
    const h = fakeHid(), f = new Flasher(() => h.hid, 0);
    f.begin("on", true);
    await f.choose(null);
    expect(f.files).not.toBeNull();
    f.begin("on", false);
    expect(f.files).toBeNull();
    await f.find();
    expect(h.o.asked).toBe(0);
  });
  /** Audota's file isn't here, so made files stand in: what is tested is the way they go. */
  const ready = async (h: ReturnType<typeof fakeHid>) => {
    const f = new Flasher(() => h.hid, 0), d = new Flasher(() => null, 0);
    await d.choose(null);
    f.next(), f.walk.tick("risk", true), f.next(), f.walk.tick("own", true), f.next();
    f.files = d.files;
    f.next();
    return f;
  };
  it("whole, over its reports", async () => {
    const h = fakeHid(), f = await ready(h);
    await f.find();
    f.next();
    await f.send();
    expect(f.job.state.is).toBe("done");
    expect(await sha256(h.o.sim.flash)).toBe(await sha256(f.files!.ours.subarray(0x280)));
    expect([h.o.sim.log.finished, h.d.opened]).toEqual([true, false]);
  }, 30_000);
  it("another unit, the other channel, none chosen: said, and nothing begun", async () => {
    const h = fakeHid({ name: "GE150" }), f = await ready(h);
    await f.find();
    expect([f.found, f.said?.text]).toEqual([false, expect.stringContaining('it says "GE150"')]);
    expect(h.o.sim.log.started).toBe(false);
    const other = fakeHid({}, 1024), g = await ready(other);
    await g.find();
    expect([g.found, g.said?.text, other.o.sim.log.reports.length]).toEqual([false, expect.stringContaining("other channel"), 0]);
    other.o.nothing = true;
    await g.find();
    expect(g.said?.text).toContain("No unit was chosen");
  });
  it("switched off after it was found: it has to be found again before anything is sent", async () => {
    const h = fakeHid(), f = await ready(h);
    await f.find();
    f.next();
    expect(f.walk.at).toBe("send");
    h.leave();
    expect([f.found, f.walk.at, f.said?.bad]).toEqual([false, "find", true]);
    await f.send();
    expect(h.o.sim.log.started).toBe(false);
  });
});
describe("connecting", () => {
  it("takes a port that names itself, sends nothing but a ping until it answers, and lets go of notes at the end", async () => {
    vi.stubGlobal("navigator", { requestMIDIAccess: () => null, userAgent: "test" });
    vi.stubGlobal("document", { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
    const midi = new FakeMidi(), m = new Model(async () => midi);
    midi.plug("a", "Other synth"), midi.plug("b", "AVE-100");
    expect(await m.connect()).toBe(true);
    await until(() => m.ports!.link === "open" && midi.outs.get("b")!.got.length);
    expect([midi.outs.get("a")!.got.length, midi.outs.get("b")!.got.every((x) => x.d[4] === 0)]).toEqual([0, true]);
    // now it answers, as the demo unit does
    const unit = new DemoUnit(), out = midi.outs.get("b")!, send = out.send;
    unit.start();
    unit.listen((x) => midi.ins.get("b")!.feed([...x]));
    out.send = (d, at) => (send(d, at), unit.send(Uint8Array.from(d)));
    await until(() => m.linked);
    expect(m.build).toBe(4);
    m.note(60, true);
    const before = out.got.length;
    await m.disconnect();
    expect(out.got.slice(before).map((x) => x.d).filter((d) => d[0]! >> 4 === 11)).toEqual([[0xb7, 123, 0], [0xb8, 123, 0]]);
    expect([m.mode, m.build, m.linked]).toEqual(["none", 0, false]);
    unit.close();
  }, 15_000);
});
it("the README's table is the page's", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  for (const row of claimRows(CLAIMS)) expect(readme).toContain(row);
});
