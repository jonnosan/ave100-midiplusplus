import { describe, expect, it } from "vitest";
import { tap } from "jtx-panel-kit/core/port";
import { Session } from "jtx-panel-kit/core/session";
import { Log } from "jtx-panel-kit/core/log";
import type { Action } from "jtx-panel-kit/view/types";
import {
  AT, act, ccFor, channelJob, channelMessage, chordChannel, control, controlChange, describer, featuresOf, monitor, note, panel,
  parseSettings, ping, read, readLights, readState, settingsOf,
} from "../src/device.js";
import { DemoUnit } from "../src/unit.js";
import { harmonyOf, targetOf } from "../src/sound.js";

function box() {
  const unit = new DemoUnit();
  unit.start();
  const sent: number[][] = [];
  const log = new Log(describer());
  const s = new Session(tap(unit, (d, m) => (d === "out" && sent.push([...m]), log.add(d, m))), ping);
  let state: Uint8Array = new Uint8Array(180);
  const see = async () => {
    unit.step(3);
    state = (await s.run(readState)) as Uint8Array;
    return read(state);
  };
  const go = async (id: string, a: Action) => {
    await act(s, id, a, state, unit.channel);
    return see();
  };
  const light = async (id: string) => {
    const l = (await s.run(readLights)) as Uint8Array;
    const c = control(id) as { lights: number[] };
    return Array.from(l.subarray(3 * (c.lights[0] ?? 0), 3 * (c.lights[0] ?? 0) + 3));
  };
  return { unit, s, log, sent, see, go, light, end: () => s.close() };
}

describe("the panel file", () => {
  it("names each light once and all 28", () => {
    const l = panel.controls.flatMap((c) => ("lights" in c ? (c.lights ?? []) : []));
    expect(l.sort((a, b) => a - b)).toEqual(Array.from({ length: 28 }, (_, i) => i));
  });
  it("lies inside the drawing", () => {
    const [x, y, w, h] = panel.view;
    for (const c of panel.controls) expect(c.x > x && c.y > y && c.x < x + w && c.y < y + h, c.id).toBe(true);
  });
  it("has a message for every control the page can work", () => {
    const s = new Uint8Array(180);
    for (const c of panel.controls) {
      if (c.kind === "knob") expect(ccFor(c.id, { do: "set", value: 4095 }, s)?.[1], c.id).toBe(127);
      if (c.kind === "switch") for (const p of c.positions) expect(ccFor(c.id, { do: "set", value: p.value }, s)?.[0], c.id).toBeGreaterThan(19);
      if (c.kind === "pad") expect(ccFor(c.id, { do: "down" }, s)?.[0], c.id).toBeGreaterThan(19);
      if (c.kind === "button") expect(ccFor(c.id, { do: "press" }, s)?.[0], c.id).toBeGreaterThan(19);
    }
  });
});

describe("builds", () => {
  it("knows what each has, and nothing of one it was not written for", () => {
    expect(featuresOf(1)?.cc).toBe(false);
    expect(featuresOf(2)).toMatchObject({ cc: true, clock: false });
    expect(featuresOf(3)).toMatchObject({ clock: true, chords: false });
    expect(featuresOf(4)?.chords).toBe(true);
    expect(featuresOf(5)).toBeNull();
  });
  it("takes a ping answer from our V1.2.0 patch only", () => {
    const reply = (...info: number[]) => ping.match(monitor.encodeReply({ op: "ping", info }));
    expect(reply(4, 1, 2, 0)).toBe(4);
    expect(reply(4, 1, 3, 0)).toBeUndefined();
    expect(reply(4)).toBeUndefined();
  });
});

describe("page to demo unit, over the messages", () => {
  it("knobs, keys, switches and lights", async () => {
    const b = box();
    expect((await b.go("tune", { do: "set", value: 4095 })).tune).toBe(4095);
    expect(await b.light("tune")).toEqual([255, 242, 0]);
    expect((await b.go("keyA", { do: "press" })).root).toBe(9);
    expect(await b.light("keyA")).toEqual([255, 48, 0]);
    expect((await b.go("mode", { do: "set", value: 2 })).minor).toBe(true);
    expect((await b.go("accidental", { do: "set", value: 0 })).root).toBe(10);
    expect((await b.go("accidental", { do: "set", value: 2 })).root).toBe(8);
    for (const v of [2, 1, 0]) expect((await b.go("doubling", { do: "set", value: v })).doubling).toBe(v);
    b.end();
  });
  it("latching pads go to the other state; momentary ones are held", async () => {
    const b = box();
    expect((await b.see()).pitch).toBe(true);
    await b.go("pitch", { do: "down" });
    expect((await b.go("pitch", { do: "up" })).pitch).toBe(false);
    expect((await b.go("pitch", { do: "down" })).pitch).toBe(true);
    b.unit.padsMomentary(true);
    await b.see();
    await b.go("effects", { do: "down" });
    expect(b.sent.filter((m) => m[1] === 25).at(-1)).toEqual([0xb7, 25, 127]);
    await b.go("effects", { do: "up" });
    expect(b.sent.filter((m) => m[1] === 25).at(-1)).toEqual([0xb7, 25, 0]);
    b.end();
  });
  it("Anti-Feedback goes round; the recorder's presses", async () => {
    const b = box();
    await b.see();
    const seen = [];
    for (let i = 0; i < 4; i++) seen.push((await b.go("feedback", { do: "press" })).feedback);
    expect(seen).toEqual([1, 2, 3, 0]);
    const r = [];
    for (const a of ["press", "press", "press", "press", "double", "long"] as const) r.push((await b.go("recorder", { do: a })).recorder);
    expect(r).toEqual([1, 2, 3, 2, 4, 0]);
    b.end();
  });
  it("reads and saves the channel, then follows it", async () => {
    const b = box();
    expect(await b.s.run(channelJob())).toBe(8);
    expect(await b.s.run(channelJob(16))).toBe(16);
    expect((await b.go("scale", { do: "set", value: 1 })).chromatic).toBe(true);
    expect(b.sent.at(-2)?.[0]).toBe(0xbf);
    expect(chordChannel(16)).toBe(1);
    for (const bad of [0, 17, 1.5]) expect(() => channelMessage(bad)).toThrow();
    b.end();
  });
  it("chords on the next channel, three at most; all notes off lets them go", async () => {
    const b = box();
    await b.see();
    for (const n of [60, 64, 67, 71]) b.s.port.send(note(9, n, true));
    expect(b.unit.chord).toEqual([64, 67, 71]);
    expect(b.unit.target).toBe(-1);
    b.s.port.send(note(9, 67, false));
    expect(b.unit.chord).toEqual([64, 71]);
    b.s.port.send(controlChange(8, 123, 0));
    expect(b.unit.chord).toEqual([]);
    b.end();
  });
  it("the guide: the newest held note, 2 s after its end, then none", async () => {
    const b = box();
    await b.go("mode", { do: "set", value: 1 });
    await b.go("scale", { do: "set", value: 1 });
    b.s.port.send(note(8, 53, true));
    b.s.port.send(note(8, 57, true));
    expect(b.unit.target).toBe(57);
    b.s.port.send(note(8, 57, false));
    b.s.port.send(note(8, 53, false));
    b.unit.step(150);
    expect(b.unit.target).toBe(53);
    b.unit.step(80);
    expect(b.unit.target).toBe(-1);
    b.end();
  });
  it("never pokes or calls, sends nothing for what isn't a control, and says every message in words", async () => {
    const b = box();
    await b.see();
    const before = b.sent.length;
    await expect(act(b.s, "mic", { do: "set", value: 1 }, new Uint8Array(180), 8)).rejects.toThrow();
    await expect(act(b.s, "tune", { do: "press" }, new Uint8Array(180), 8)).rejects.toThrow();
    await expect(act(b.s, "scale", { do: "set", value: 7 }, new Uint8Array(180), 8)).rejects.toThrow();
    expect(b.sent.length).toBe(before);
    for (const c of panel.controls) {
      if (c.kind === "button") for (const d of ["press", ...(c.double ? ["double", "long"] : [])] as ("press" | "double" | "long")[]) await b.go(c.id, { do: d });
      if (c.kind === "switch") for (const p of c.positions) await b.go(c.id, { do: "set", value: p.value });
      if (c.kind === "knob") await b.go(c.id, { do: "set", value: 77 });
    }
    for (const m of b.sent) if (m[0] === 0xf0) expect([0, 1, 5]).toContain(m[4]);
    expect(() => monitor.encode({ op: "poke", address: AT.state, data: Uint8Array.of(1) })).toThrow();
    expect(b.log.entries.filter((e) => /unknown|\?$/.test(e.text) && !/firmware|channel\?/.test(e.text)).map((e) => e.text)).toEqual([]);
    b.end();
  });
});

describe("settings files", () => {
  it("round trip, and anything else is refused whole", async () => {
    const b = box();
    await b.see();
    const state = (await b.s.run(readState)) as Uint8Array;
    const file = JSON.stringify(settingsOf(state));
    expect(parseSettings(file)).toEqual(settingsOf(state));
    for (const bad of ["", "{}", "null", file.replace("AVE-100", "SR-18"), file.replace('"tune":2660', '"tune":9999'), file.replace('"tune"', '"mic"'), file.replace('"scale":0', '"scale":5')])
      expect(() => parseSettings(bad), bad).toThrow("not a settings file");
    b.end();
  });
});

describe("the demo's correction", () => {
  const s = { ...read(new Uint8Array(180)), root: 0, minor: false, chromatic: false, guide: false, doubling: 0 };
  it("goes to the key, any semitone, or the guide in the nearest octave", () => {
    expect(targetOf(60.4, s, -1)).toBe(60);
    expect(targetOf(61.2, s, -1)).toBe(62);
    expect(targetOf(61.2, { ...s, chromatic: true }, -1)).toBe(61);
    expect(targetOf(50, { ...s, guide: true }, 77)).toBe(53);
    expect(targetOf(50, { ...s, guide: true }, -1)).toBeNull();
    expect(harmonyOf(60, s)).toBe(64);
    expect(harmonyOf(60, { ...s, doubling: 2 })).toBe(57);
  });
});
