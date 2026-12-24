import { useEffect, useRef } from "preact/hooks";
import type { Switch } from "../../../kit/view/types.js";
import { ECHO_TIMES, FULL, NOTES, chordChannel, percent } from "../device.js";
import { useState } from "preact/hooks";
import { type Model, byId, useModel } from "../model.js";
import { Tag } from "../status.js";

function Slide({ m, id, label, off }: { m: Model; id: string; label: string; off?: string | null }) {
  const v = m.value(byId(id));
  return (
    <label class={`slide ${off ? "idle" : ""}`}>
      <span>{label}</span><output>{percent(v)}</output>
      <input id={`s-${id}`} type="range" min={0} max={FULL} step={41} value={v} onInput={(e) => m.act(id, { do: "set", value: Number(e.currentTarget.value) })} />
      {off && <small>{off}</small>}
    </label>
  );
}
export function Choice({ m, id, label, names }: { m: Model; id: string; label: string; names?: Record<number, string> }) {
  const c = byId(id) as Switch;
  const v = m.value(c);
  return (
    <div class="choice" role="group" aria-label={label}>
      <span>{label}</span>
      <div>{c.positions.map((p) => <button key={p.value} aria-pressed={p.value === v} onClick={() => m.act(id, { do: "set", value: p.value })}>{names?.[p.value] ?? p.label}</button>)}</div>
    </div>
  );
}
const Pad = ({ m, id, label }: { m: Model; id: string; label: string }) => (
  <button class="toggle" aria-pressed={m.value(byId(id)) === 1} onClick={() => (m.act(id, { do: "down" }), m.act(id, { do: "up" }))}>{label} {m.value(byId(id)) ? "on" : "off"}</button>
);

/** Two lines over time: what is sung, and what comes out. */
export function PitchTrace({ m }: { m: Model }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0;
    const draw = () => {
      id = requestAnimationFrame(draw);
      const c = ref.current;
      if (!c) return;
      const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
      if (c.width !== Math.round(w * r)) (c.width = Math.round(w * r)), (c.height = Math.round(h * r));
      const g = c.getContext("2d");
      if (!g) return;
      const css = getComputedStyle(c);
      g.setTransform(r, 0, 0, r, 0, 0);
      g.clearRect(0, 0, w, h);
      const lo = 54.2, hi = 69.8, y = (n: number) => h - ((n - lo) / (hi - lo)) * h;
      g.font = "12px system-ui, sans-serif";
      for (let n = 55; n < 70; n++) {
        const natural = [0, 2, 4, 5, 7, 9, 11].includes(n % 12);
        g.fillStyle = css.getPropertyValue(natural ? "--grid" : "--grid2");
        g.fillRect(28, y(n), w, 1);
        if ([0, 4, 7, 9].includes(n % 12)) {
          g.fillStyle = css.getPropertyValue("--muted");
          g.fillText(`${NOTES[n % 12]}${Math.floor(n / 12) - 1}`, 2, y(n) + 4);
        }
      }
      const line = (k: "sung" | "heard", color: string, width: number) => {
        g.strokeStyle = css.getPropertyValue(color);
        g.lineWidth = width;
        g.lineJoin = "round";
        g.beginPath();
        let up = true;
        m.singer.trace.forEach((p, i) => {
          const v = p[k];
          if (v === null) return void (up = true);
          const x = 32 + ((w - 34) * (i + 330 - m.singer.trace.length)) / 330;
          up ? g.moveTo(x, y(v)) : g.lineTo(x, y(v));
          up = false;
        });
        g.stroke();
      };
      line("sung", "--sung", 2);
      line("heard", "--accent", 3);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [m]);
  return (
    <figure class="trace">
      <canvas ref={ref} role="img" aria-label="The pitch sung and the pitch heard, over the last few seconds" />
      <figcaption><i class="sung" /> sung <i class="heard" /> heard</figcaption>
    </figure>
  );
}
export function Singer({ m }: { m: Model }) {
  useModel(m);
  const s = m.singer;
  return (
    <div class="singer">
      <div class="row">
        <button id="sing" class="main" onClick={() => void (s.playing ? Promise.resolve(s.stop()) : s.play()).then(() => m.tell())}>{s.playing ? "Stop the singer" : "Let the demo singer sing"}</button>
        <div class="choice" role="group" aria-label="Listen to"><div>
          <button aria-pressed={!s.plain} onClick={() => ((s.plain = false), m.tell())}>Through the unit</button>
          <button aria-pressed={s.plain} onClick={() => ((s.plain = true), m.tell())}>Plain voice</button>
        </div></div>
      </div>
      <PitchTrace m={m} />
      <p class="muted">The singer is made in this page, a little out of tune on purpose. The effects are our own imitation, not Audota's sound.</p>
    </div>
  );
}

function Clock({ m }: { m: Model }) {
  const no = m.features?.clock ? null : "This build of the firmware can't follow MIDI clock.";
  return (
    <>
      <h2>MIDI clock <Tag of="sync" /></h2>
      <p class="muted">The clock comes from your sequencer or DAW, to the unit's USB port. This page sends none.</p>
      <label class="pick">Recorder starts and ends on bar lines
        <select id="loopsync" disabled={!!no} value={m.sync.loop} onChange={(e) => m.setSync("loop", Number(e.currentTarget.value))}>
          <option value={0}>no</option>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>yes, {n} beats to the bar</option>)}
        </select>
      </label>
      <label class="pick">Echo time
        <select id="echosync" disabled={!!no} value={m.sync.echo} onChange={(e) => m.setSync("echo", Number(e.currentTarget.value))}>
          {ECHO_TIMES.map((t, i) => <option key={t} value={i}>{t}</option>)}
        </select>
      </label>
      <p class="muted">{no ?? "What this page last set: the unit can't report it, and both are off at every power-on. A note too long for the unit's echo (397 ms) is halved until it fits. The echo needs the EFFECTS pad on."}</p>
    </>
  );
}
function Channel({ m }: { m: Model }) {
  const [want, setWant] = useState<number | null>(null);
  const n = want ?? m.channel;
  return (
    <>
      <h2>MIDI channel <Tag of="channel" /></h2>
      <div class="row">
        <label class="pick">Channel
          <select id="channel" disabled={!m.features?.channel} value={n} onChange={(e) => setWant(Number(e.currentTarget.value))}>
            {Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
        <button id="savechannel" disabled={!m.features?.channel || n === m.channel} onClick={() => void m.saveChannel(n).then(() => setWant(null))}>Save in the unit</button>
      </div>
      <p class="muted">Notes and knobs are on channel {m.channel}, chords on {chordChannel(m.channel)}. Saving writes it to the unit's flash, so it is kept through power-off. Changing between sound card and MIDI port (D + A) puts it back to 8.</p>
    </>
  );
}
function Files({ m }: { m: Model }) {
  const save = () => {
    const a = document.createElement("a");
    a.href = `data:application/json,${encodeURIComponent(m.settingsText())}`;
    a.download = "ave100-settings.json";
    a.click();
  };
  return (
    <>
      <h2>Settings files <Tag of="settings" /></h2>
      <div class="row">
        <button id="save" onClick={save}>Save the panel to a file</button>
        <label class="filepick">Load a file <input id="load" type="file" accept=".json" onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void f.text().then((t) => m.loadSettings(t));
        }} /></label>
      </div>
      <p class="muted">Knobs, switches and latching pads. Loading moves them on the unit; a real knob takes over again when turned.</p>
    </>
  );
}

export function Play({ m }: { m: Model }) {
  useModel(m);
  const s = m.state;
  const key = `${NOTES[s.root]} ${s.minor ? "minor" : "major"}`;
  const noPitch = s.pitch ? null : "The PITCH pad is off, so this does nothing now.";
  const noFx = s.effects ? null : "The EFFECTS pad is off, so this does nothing now.";
  if (m.linked && !m.controllable)
    return <p>This unit has an early build of the firmware: it follows notes (see "Notes &amp; chords") but the page can't work its panel. Install the current firmware for that.</p>;
  return (
    <>
      {m.unit && <Singer m={m} />}
      <h2>Pitch <Tag of="sound" /> <Pad m={m} id="pitch" label="PITCH" /></h2>
      <div class="grid">
        <Slide m={m} id="tune" label="Auto-Tune" off={noPitch} />
        <Slide m={m} id="harmony" label="Harmony" off={noPitch} />
      </div>
      <Choice m={m} id="scale" label="Pull to" names={{ 0: "Notes of the key", 1: "Any semitone" }} />
      <Choice m={m} id="doubling" label="Harmony sings" names={{ 0: "a third above", 1: "the same note", 2: "a third below" }} />
      <p class="now">
        {s.guide ? <>The voice follows the guide notes: see <b>Guide</b>.</>
          : s.learned && s.learn !== 10 ? <>KeyLearn: {s.learn === 0 ? "press any key button, then play the song into the unit." : "listening …"}</>
          : s.chromatic ? <>Pulls to the nearest semitone. The key ({key}) sets only the harmony.</>
          : <>Key: <b>{key}</b>. Choose it with the key buttons and the switches under them.</>}
      </p>
      <h2>Echo and reverb <Pad m={m} id="effects" label="EFFECTS" /></h2>
      <div class="grid">
        <Slide m={m} id="echo" label="Echo" off={noFx} />
        <Slide m={m} id="reverb" label="Reverb" off={noFx} />
      </div>
      <h2>Recorder and Anti-Feedback</h2>
      <div class="row">
        <button onClick={() => m.act("recorder", { do: "press" })}>{["Record", "Stop recording and play", "Record another layer", "Finish this layer", "Play"][s.recorder]}</button>
        <button disabled={s.recorder < 2 || s.recorder > 3} onClick={() => m.act("recorder", { do: "double" })}>Stop</button>
        <button disabled={s.recorder < 2} onClick={() => m.act("recorder", { do: "long" })}>Clear</button>
        <span class="muted">{m.say(byId("recorder"))}{s.recorder > 1 ? `, ${s.length.toFixed(1)} s long` : ""}</span>
      </div>
      <div class="row">
        <button onClick={() => m.act("feedback", { do: "press" })}>Next Anti-Feedback level</button>
        <span class="muted">{m.say(byId("feedback"))}</span>
      </div>
      {m.unit && <p class="muted">On the demo unit the recorder's lights and times work, but you don't hear a loop. Anti-Feedback and Vocal Erase have nothing to work on here: no microphone, no AUX input.</p>}
      <Clock m={m} />
      <Channel m={m} />
      <Files m={m} />
      {m.unit && (
        <>
          <h2>Somebody at the unit</h2>
          <div class="row">
            <button id="byhand" onClick={() => m.unit?.byHand({ knob: 3, value: Math.round(400 + Math.random() * 3600) })}>Demo: turn Reverb on the unit</button>
            <button onClick={() => m.unit?.byHand({ event: Math.floor(Math.random() * 7) })}>Demo: press a key there</button>
          </div>
          <p class="muted">What is changed on the box shows here by itself. A real knob jumps to where it points as soon as it is turned.</p>
        </>
      )}
    </>
  );
}
