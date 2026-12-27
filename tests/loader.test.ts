/** The installer against the pretend unit. With Audota's file (AVE_MR=/path/to/AVE_100.mr) also with the real images. */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256 } from "jtx-panel-kit/files/bytes";
import { BLOCK, frame, greet, HEADER, inside, install, isStock, Loader, OUR_BLOCKS, ours, RECIPE, STOCK_BLOCKS, STOCK_LENGTH } from "../src/firmware/loader.js";
import { type Fault, SimLoader } from "../src/firmware/simloader.js";

const ADDRESS = 0x00800080;
const made = (blocks: number) => Uint8Array.from({ length: HEADER + BLOCK * blocks }, (_, i) => (i * 31 + (i >> 9)) & 255);
const run = async (image: Uint8Array, fault: Fault = {}, watch = {}) => {
  const u = new SimLoader(fault), w = new Loader(u), hello = await greet(w);
  return { u, hello, end: hello ? null : await install(w, image, await sha256(image), watch, 1) };
};

describe("who is there", () => {
  it("asks as the maker's updater does", () => expect([...frame(Uint8Array.of(0, 0))]).toEqual([170, 85, 2, 0, 0, 0, 18, 151]));
  it.each([
    [{ name: "GE150" }, /not an AVE-100/], [{ mode: "A" }, /not in update mode/], [{ version: "B1.1.0" }, /never seen/], [{ mute: true }, /doesn't answer/],
  ])("%j is turned away, with nothing changed", async (fault, words) => {
    const { u, hello } = await run(made(STOCK_BLOCKS), fault);
    expect(hello).toMatch(words);
    expect(u.log.started).toBe(false);
  });
});
describe("a whole install", () => {
  it.each([STOCK_BLOCKS, OUR_BLOCKS])("%i blocks, each once and in order, then the finish", async (blocks) => {
    const image = made(blocks), seen: number[] = [], { u, end } = await run(image, {}, { progress: (n: number) => seen.push(n) });
    expect(end).toEqual({ is: "done" });
    expect([u.log.finished, u.log.length, seen.length]).toEqual([true, BLOCK * blocks, blocks]);
    expect(u.log.blocks).toEqual(Array.from({ length: blocks }, (_, i) => i));
    expect(await sha256(u.flash)).toBe(await sha256(image.subarray(HEADER)));
  });
  it("any other image is refused, with nothing sent", async () => {
    const u = new SimLoader(), image = made(STOCK_BLOCKS);
    for (const [d, sum] of [[made(912), await sha256(made(912))], [image, "0".repeat(64)], [new Uint8Array(1000), await sha256(new Uint8Array(1000))]] as const)
      expect(await install(new Loader(u), d, sum)).toMatchObject({ is: "failed", written: false, why: expect.stringContaining("Nothing was sent") });
    expect(u.log.reports.length).toBe(0);
  });
  it("another unit there when it begins gets nothing but the question", async () => {
    const u = new SimLoader({ name: "GE150" }), image = made(STOCK_BLOCKS);
    expect(await install(new Loader(u), image, await sha256(image))).toMatchObject({ written: false });
    expect(u.log.frames).toEqual([0]);
  });
});
describe("a fault ends it: nothing again, no finish", () => {
  it.each<[string, Fault, RegExp, number, number]>([
    ["no answer to the start", { silentStart: true }, /stopped answering/, 0, 0],
    ["a block unanswered", { silentAt: 10 }, /stopped answering/, 10, 11],
    ["a block refused", { nakAt: 0 }, /answered 05 00/, 0, 1],
    ["a bad sum", { badCrcAt: 910 }, /damaged/, 910, 911],
    ["an answer twice", { twiceAt: 0 }, /not asked for/, 1, 1],
    ["the last answer twice", { twiceAt: 910 }, /not asked for/, 911, 911],
    ["sending stalls", { stallAt: 3 }, /stopped taking/, 3, 3],
    ["the finish can't be sent", { noFinish: true }, /unplugged/, 911, 911],
    ["unplugged", { goneAt: 400 }, /unplugged/, 400, 400],
  ])("%s", async (_, fault, words, confirmed, written) => {
    const { u, end } = await run(made(STOCK_BLOCKS), fault);
    expect(end).toMatchObject({ is: "failed", written: true, confirmed, why: expect.stringMatching(words) });
    expect([u.log.finished, u.log.blocks.length]).toEqual([false, written]);
  });
});
describe("no block outside the image, whoever asks", () => {
  const block = (at: number, size = BLOCK) => Uint8Array.of(4, at & 255, (at >>> 8) & 255, (at >>> 16) & 255, (at >>> 24) & 255, ...new Uint8Array(size));
  it("only the image's own numbers pass", () => {
    const n = OUR_BLOCKS;
    for (const at of [ADDRESS, ADDRESS + n - 1]) expect(() => inside(block(at), n)).not.toThrow();
    for (const at of [ADDRESS - 1, ADDRESS + n, 0x200, 0x800000, 0x80007f, 0, 0xffffffff, ADDRESS + 0x800000]) expect(() => inside(block(at), n)).toThrow("held back");
    for (const [d, m] of [[block(ADDRESS, 511), n], [block(ADDRESS, 513), n], [block(ADDRESS), 2000], [block(ADDRESS), NaN], [block(ADDRESS), 0]] as const) expect(() => inside(d, m)).toThrow("held back");
  });
  it("and none at all before an install began or after it ended", async () => {
    const u = new SimLoader(), w = new Loader(u), image = made(STOCK_BLOCKS);
    await expect(w.send(block(ADDRESS))).rejects.toThrow("held back");
    await greet(w);
    await install(w, image, await sha256(image), {}, 1);
    await expect(w.send(block(ADDRESS))).rejects.toThrow("held back");
  });
});

const MR = process.env.AVE_MR;
describe.skipIf(!MR || !existsSync(MR))("with Audota's own file", () => {
  it("makes exactly our firmware from it, and from nothing else", async () => {
    const stock = new Uint8Array(readFileSync(MR as string)), made = await ours(stock);
    expect(await isStock(stock)).toBe(true);
    expect([await sha256(made), made.length]).toEqual([RECIPE.result, HEADER + BLOCK * OUR_BLOCKS]);
    const top = new DataView(made.buffer);
    expect([top.getUint32(0x8d, true), top.getUint32(0x91, true)]).toEqual([made.length, made.length - HEADER]);
    const bad = stock.slice();
    bad[5000]! ^= 1;
    expect(await isStock(bad)).toBe(false);
    await expect(ours(bad)).rejects.toThrow();
    await expect(ours(made)).rejects.toThrow();
    expect(stock.length).toBe(STOCK_LENGTH);
  });
});
