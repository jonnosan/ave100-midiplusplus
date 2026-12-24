// A simulated AVE-100 loader, for the demo unit and the tests. It answers as ours did (gear U4, U8); how the real
// one behaves when something goes wrong is not known, so the faults here are inventions to exercise the page.
"use strict";
(function (root) {
  function simUnit(fault = {}) {
    // fault: {name, mode, version, silentStart, silentAt, badCrcAt, nakAt, twiceAt, stallAt, noFinish}
    // (the *At numbers count blocks from 0)
    let stream = [];
    const queue = [], log = { frames: [], image: [], blocks: [], length: 0, started: false, finished: false, reports: [] };
    const reply = (payload, spoil) => {
      const f = [...root.Ave100.frame(payload)];
      if (spoil) f[f.length - 1] ^= 1;
      queue.push(...root.Ave100.reports(Uint8Array.from(f)));
    };
    const pad = (s, n) => Array.from({ length: n }, (_, i) => s.charCodeAt(i) || 0);
    function handle(p) {
      log.frames.push(p[0]);
      if (p[0] === 0) {
        reply([1, ...pad(fault.name || "AVE-100", 32), ...[0, 1, 2].flatMap(() => pad(fault.version || "B1.0.0", 7)),
               ...pad(fault.mode || "B", 2)]);
      } else if (p[0] === 2) {
        log.started = true;
        log.length = (p[6] | (p[7] << 8) | (p[8] << 16) | (p[9] << 24)) >>> 0;
        if (!fault.silentStart) reply([3, 1]);
      } else if (p[0] === 4) {
        const n = (p[1] | (p[2] << 8) | (p[3] << 16) | (p[4] << 24)) - root.Ave100.ADDRESS;
        log.image.push(...p.slice(5));
        log.blocks.push(n);
        if (fault.silentAt !== n) reply([5, fault.nakAt === n ? 0 : 1], fault.badCrcAt === n);
        if (fault.twiceAt === n) reply([5, 1]);
      } else if (p[0] === 0xff) {
        log.finished = true;
      }
    }
    return {
      log,
      async send(r) {
        if (fault.stallAt !== undefined && log.image.length === fault.stallAt * root.Ave100.BLOCK && log.started)
          return new Promise(() => {});
        if (fault.noFinish && r[0] === 8 && r[5] === 0xff) throw new Error("the device went away");
        log.reports.push(r);
        stream.push(...r.slice(1, 1 + r[0]));
        while (stream.length) {
          if (stream[0] !== 0xaa) { stream = []; break; }       // the wake-up bytes
          const n = stream[2] | (stream[3] << 8);
          if (stream.length < 4 || stream.length < n + 6) break;
          handle(stream.slice(4, n + 4));
          stream = stream.slice(n + 6);
        }
      },
      async receive() { return queue.shift() || null; },
      pending: () => queue.length,
    };
  }
  root.simUnit = simUnit;
})(globalThis);
