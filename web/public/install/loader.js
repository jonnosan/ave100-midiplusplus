// The AVE-100 update-mode exchange, as seen between Audota's updater and one unit. Two files only go to a unit: Audota's
// own V1.2.0 and the same made longer with our changes (usbmidi-chord-patch.js).
// A transport is {send(Uint8Array of 64), receive(ms) -> Uint8Array of 64 or null, pending() -> reports waiting}.
// Stricter than the maker's updater (I6): exact answer and CRC each time, nothing resent, no finish unless every
// block was answered. A block's answer carries no number, so a report nobody asked for stops the run.
"use strict";
(function (root) {
  const STOCK_SHA256 = "bb66c171519dc0026136fc1630ef0ce9bf934d41085769de4e67d899dad03687";
  const CHORD_SHA256 = "2e8fc9c3145f7160411bef70b3574781664e68d185144940833da351e70aab0f"; // chord_test.py's build
  const HEADER = 0x280, BLOCK = 512, BLOCKS = 911, ADDRESS = 0x00800080;
  const CHORD_BLOCKS = 927;                       // ours: 8 KB more than stock
  const MAX_BLOCKS = 1023;                        // below image offset 0x80000: the loader erases no further (U22)
  const WAKE = [0, 0, 0, 0, 0xff, 0xff];
  const LOADER = "B1.0.0";                        // the only loader ever seen (gear U4)
  const SEND_MS = 5000, SURPLUS_MS = 500;

  function crc(bytes) {
    let c = 0;
    for (const b of bytes) {
      c ^= b << 8;
      for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
    }
    return c ^ 0xffff;
  }
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

  function frame(payload) {
    const body = [payload.length & 255, payload.length >> 8, ...payload];
    const c = crc(body);
    return Uint8Array.from([0xaa, 0x55, ...body, c >> 8, c & 255]);
  }

  function reports(bytes) {
    const out = [];
    for (let i = 0; i < bytes.length; i += 63) {
      const part = bytes.slice(i, i + 63), r = new Uint8Array(64);
      r[0] = part.length;
      r.set(part, 1);
      out.push(r);
    }
    return out;
  }

  async function sha256(bytes) {
    const d = await root.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  class Failure extends Error {
    // erased: the start command has gone out, so the old firmware may no longer be there
    constructor(message, erased = false) { super(message); this.erased = erased; }
  }

  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  function quiet(transport) {
    if (transport.pending()) throw new Failure("the unit sent something that was not asked for");
  }

  async function write(transport, bytes) {
    quiet(transport);
    for (const r of reports(bytes)) {
      let timer;
      const stalled = new Promise((_, no) => { timer = setTimeout(() => no(new Failure("sending stalled")), SEND_MS); });
      try { await Promise.race([transport.send(r), stalled]); } finally { clearTimeout(timer); }
    }
  }

  // One whole frame's payload, or a Failure. Anything left over or malformed is a Failure too.
  async function answer(transport, ms) {
    let got = [];
    const end = performance.now() + ms;
    for (;;) {
      const r = await transport.receive(Math.max(0, end - performance.now()));
      if (!r) throw new Failure(got.length ? "the answer broke off part way" : "no answer");
      if (r.length !== 64 || r[0] < 1 || r[0] > 63) throw new Failure("a report that is not the loader's");
      got = got.concat([...r.slice(1, 1 + r[0])]);
      if (got[0] !== 0xaa || (got.length > 1 && got[1] !== 0x55)) throw new Failure("an answer that is not a frame");
      if (got.length < 4) continue;
      const n = got[2] | (got[3] << 8);
      if (got.length < n + 6) continue;
      if (got.length > n + 6) throw new Failure("more bytes than the answer holds");
      if (crc(got.slice(2, n + 4)) !== ((got[n + 4] << 8) | got[n + 5])) throw new Failure("an answer with a bad CRC");
      return got.slice(4, n + 4);
    }
  }

  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const text = (bytes) => String.fromCharCode(...bytes).split("\0")[0];

  async function version(transport) {
    await write(transport, frame([0, 0]));
    const p = await answer(transport, 2000);
    if (p.length !== 56 || p[0] !== 1) throw new Failure("not a version answer");
    const fields = [33, 40, 47].map((i) => text(p.slice(i, i + 7)));
    const v = { name: text(p.slice(1, 33)), version: fields[1], mode: text(p.slice(54, 56)) };
    if (v.name !== "AVE-100") throw new Failure(`this is not an AVE-100 (it says "${v.name}")`);
    if (v.mode !== "B") throw new Failure(`the unit is not in update mode (mode "${v.mode}")`);
    if (fields.some((f) => f !== LOADER)) throw new Failure(`a loader this page has never seen (${fields.join(", ")})`);
    return v;
  }

  // Wake the loader and ask what it is. Changes nothing.
  async function connect(transport) {
    await write(transport, Uint8Array.from(WAKE));
    return version(transport);
  }

  async function checkFile(mr) {
    const sized = [BLOCKS, CHORD_BLOCKS].some((n) => mr.length === HEADER + BLOCK * n);
    const hash = sized ? await sha256(mr) : "";
    if (hash === STOCK_SHA256) return "stock";
    if (hash === CHORD_SHA256) return "chord";
    throw new Failure("this is not Audota's AVE-100 V1.2.0 file (AVE_100.mr)");
  }

  // The stock file made longer, with our changes in it. Refuses anything but the stock file.
  const chordFile = (stock) => longer(stock, root.AVE100_USBMIDI_CHORD, "chord");

  async function longer(stock, patch, kind) {
    if ((await checkFile(stock)) !== "stock") throw new Failure("our changes are made to Audota's own file only");
    const out = new Uint8Array(patch.length);     // zeros after the stock file, then our runs
    out.set(stock);
    for (const [at, hex] of patch.runs)
      for (let i = 0; i < hex.length; i += 2) out[at + i / 2] = parseInt(hex.slice(i, i + 2), 16);
    if ((await checkFile(out)) !== kind) throw new Failure("the changed file is not the expected one");
    return out;
  }

  // The loader takes any block number from 0x200 up and the flash address wraps, so a wrong one can overwrite the
  // loader itself, which has no recovery (gear U23). Every message passes here just before it is sent: a data block
  // goes only if it is whole and lies inside an image of `blocks` blocks.
  function inside(payload, blocks) {
    if (payload[0] !== 4) return;
    const address = (payload[1] | (payload[2] << 8) | (payload[3] << 16) | (payload[4] << 24)) >>> 0;
    const n = address - ADDRESS;
    if (!(Number.isInteger(blocks) && blocks <= MAX_BLOCKS && payload.length === 5 + BLOCK && n >= 0 && n < blocks))
      throw new Failure("a block outside the image: not sent");
  }

  async function install(transport, file, progress = () => {}) {
    const mr = file.slice();                        // nobody else's to change once it is checked
    await checkFile(mr);
    const blocks = (mr.length - HEADER) / BLOCK;
    await version(transport);                       // still there, still the right unit, still in update mode
    let done = 0;
    const step = async (payload, expected, ms) => {
      inside(payload, blocks);
      await write(transport, frame(payload));
      const p = await answer(transport, ms);
      if (!same(p, expected)) throw new Failure("the unit answered " + p.map((b) => b.toString(16)).join(" "));
    };
    try {
      progress("erasing", 0, blocks);
      await step([2, 0, ...u32(ADDRESS), ...u32(BLOCK * blocks)], [3, 1], 80000);
      for (; done < blocks; done++) {
        const at = HEADER + done * BLOCK;
        await step([4, ...u32(ADDRESS + done), ...mr.slice(at, at + BLOCK)], [5, 1], 20000);
        progress("writing", done + 1, blocks);
      }
      await sleep(SURPLUS_MS);                      // one answer too many would mean a block's was not its own
      quiet(transport);
      await write(transport, frame([0xff, 0]));     // no answer: the unit restarts
    } catch (e) {
      const failed = new Failure(`stopped after ${done} of ${blocks} blocks: ${e.message}`, true);
      failed.allWritten = done === blocks;
      throw failed;
    }
    progress("sent", blocks, blocks);
  }

  // The WebHID side. One per device: it holds the only queue of what the unit sent.
  function hidTransport(device) {
    const queue = [];
    let wake = null, gone = false;
    device.addEventListener("inputreport", (e) => {
      queue.push(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength).slice());
      if (wake) wake();
    });
    const lost = () => new Failure("the unit was unplugged or switched off");
    return {
      device,
      unplugged() { gone = true; if (wake) wake(); },
      pending: () => queue.length,
      send(r) { return gone ? Promise.reject(lost()) : device.sendReport(0, r); },
      async receive(ms) {
        if (!queue.length && !gone) {
          await new Promise((done) => { const t = setTimeout(done, ms); wake = () => { clearTimeout(t); done(); }; });
          wake = null;
        }
        if (gone) throw lost();
        return queue.shift() || null;
      },
    };
  }

  // The loader has two HID channels (gear U2); the one with 64-byte reports is the one that answers (U3).
  const bits = (d) => (d.collections[0]?.outputReports?.[0]?.items || [])
    .reduce((n, i) => n + i.reportSize * i.reportCount, 0);
  const choose = (devices) => devices.find((d) => bits(d) === 64 * 8);

  root.Ave100 = { hidTransport, choose, chordFile, inside, CHORD_BLOCKS, STOCK_SHA256, HEADER, BLOCK, BLOCKS, ADDRESS, crc, frame, reports, Failure, connect, install, checkFile };
})(globalThis);
