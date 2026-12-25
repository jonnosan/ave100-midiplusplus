import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Panel } from "../../kit/view/Panel.js";
import { PortPicker } from "../../kit/view/PortPicker.js";
import { FULL, NOTES, panel } from "./device.js";
import { Model, byId, useModel } from "./model.js";
import { Tag } from "./status.js";
import { Guide } from "./views/Guide.js";
import { Help, REPO } from "./views/Help.js";
import { Install } from "./views/Install.js";
import { BugReport, LogView } from "./views/LogView.js";
import { Play } from "./views/Play.js";

const TABS = { play: "Play", guide: "Notes & chords", install: "Install", help: "Help", log: "MIDI log" } as const;
type Tab = keyof typeof TABS;
const m = new Model();
addEventListener("pagehide", () => m.stop());

function LivePanel() {
  useModel(m, "lights");
  useModel(m);
  return <Panel data={panel} lights={m.lights} value={(c) => m.value(c)} max={FULL} say={(c) => m.say(c)} linked={m.controllable} act={(id, a) => m.act(id, a)} />;
}

/** What the lights say, in words, right under them. */
function Reading() {
  useModel(m);
  const s = m.state;
  const say = (id: string) => m.say(byId(id));
  return (
    <p class="reading">
      {s.guide ? "Following your notes" : s.learned ? (s.learn === 10 ? `Learned: ${NOTES[s.root]} ${s.minor ? "minor" : "major"}` : s.learn === 0 ? "KeyLearn: press any key button" : "KeyLearn is listening") : `${NOTES[s.root]} ${s.minor ? "minor" : "major"}`}
      <span>Auto-Tune {s.pitch ? say("tune") : "off (PITCH pad)"}</span>
      {s.recorder > 0 && <span>Recorder {say("recorder")}</span>}
      {s.feedback > 0 && <span>Anti-Feedback {say("feedback")}</span>}
    </p>
  );
}

function Bar() {
  useModel(m);
  const phase = m.session?.status.phase;
  const [vol, setVol] = useState(m.singer.volume);
  const who = m.unit ? "Demo unit" : m.ports?.chosen.output?.name ?? "Your unit";
  const words = !m.session ? "Not connected"
    : m.session.status.busy ? m.session.status.busy
    : m.linked ? who
    : phase === "ready" ? `${who}: firmware build ${m.build}, which this page does not know`
    : phase === "checking" ? `${who}, asking …`
    : phase === "unplugged" ? "No port: choose the unit's ports below" : `${who} does not answer`;
  return (
    <header class="bar">
      <span class={`lamp ${m.linked ? "on" : m.session ? "wait" : ""}`} />
      <strong>{words}</strong>
      {m.linked && <span class="muted">firmware V1.2.0, our build {m.build}, channel {m.channel}</span>}
      <span class="grow" />
      {m.session && (
        <>
          {m.unit && <label class="vol">Volume <input id="volume" type="range" min={0} max={100} value={vol * 100} onInput={(e) => ((m.singer.volume = Number(e.currentTarget.value) / 100), setVol(m.singer.volume))} /></label>}
          <button disabled={!m.linked} onClick={() => m.allNotesOff()}>Notes off</button>
          <button onClick={() => m.stop()}>Disconnect</button>
        </>
      )}
    </header>
  );
}

function Start({ go }: { go: (t: Tab) => void }) {
  return (
    <section class="start">
      <h1>AVE-100 MIDI++</h1>
      <p class="lead">Firmware that makes the Audota AVE-100 vocal processor a MIDI instrument, and its front panel in your browser.</p>
      <div class="ways">
        <div class="way">
          <h2>Your unit <Tag of="connect" /></h2>
          <p>An AVE-100 with this firmware, on a USB cable, switched over to MIDI (hold D + A at power-on).</p>
          <button class="main" id="mine" onClick={() => void m.connect().then(() => go("play"))}>Connect my unit</button>
        </div>
        <div class="way">
          <h2>Demo unit</h2>
          <p>No hardware needed. A simulated AVE-100 with a singer of its own.</p>
          <button id="demo" onClick={() => (m.demo(), go("play"))}>Start the demo unit</button>
        </div>
        <div class="way">
          <h2>My unit still has its original firmware</h2>
          <p>What you need, what can go wrong, and every step.</p>
          <button id="stock" onClick={() => go("install")}>See how to install it</button>
        </div>
      </div>
    </section>
  );
}

function Silent({ go }: { go: (t: Tab) => void }) {
  if (m.session?.status.phase === "ready")
    return (
      <section>
        <h1>A firmware build this page does not know</h1>
        <p>The unit answers as build {m.build}. This page knows builds 1 to 4 and won't guess what another one has. Reload to get the newest page.</p>
      </section>
    );
  return (
    <section>
      <h1>The unit does not answer</h1>
      <ul>
        <li><b>Is it a sound card just now?</b> That is how it starts until you switch it over. Switch it off, hold <b>D + A</b>, and switch it on.</li>
        <li><b>Still the original firmware?</b> Then D + A changes nothing: it needs ours first.</li>
        <li><b>Otherwise:</b> check the cable (it must carry data, not only power), the two ports above, and close other programs that use the unit (on Windows a port often serves one program at a time).</li>
      </ul>
      <p class="muted">The page keeps asking and goes on by itself when the unit answers.</p>
      <button class="main" onClick={() => go("install")}>Installing, going back, recovery</button>
    </section>
  );
}

function App() {
  useModel(m);
  const fromHash = () => (location.hash.slice(1) in TABS ? (location.hash.slice(1) as Tab) : "play");
  const [tab, setTab] = useState<Tab>(fromHash);
  useEffect(() => {
    const h = () => setTab(fromHash());
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  const go = (t: Tab) => {
    try { history.replaceState(null, "", `#${t}`); } catch { /* a sandboxed page has no address to change */ }
    setTab(t);
  };
  const names = Object.keys(TABS) as Tab[];
  const needs = tab === "play" || tab === "guide";
  const asking = m.session?.status.phase === "checking";
  return (
    <>
      <Bar />
      {m.message && <p class="notice" role="alert">{m.message}</p>}
      {m.ports && <PortPicker ports={m.ports} onChoose={() => m.remember()} />}
      <div class="page">
        <aside class="unit">
          <LivePanel />
          {m.linked && <Reading />}
          <p class="caption">{m.controllable ? <>Drag a knob, click everything else. <Tag of="panel" /></> : m.linked ? "This build shows the panel but can't work it from here." : m.session ? "The page can't see this unit's lights: it does not answer." : "The panel wakes up when a unit is connected."}</p>
        </aside>
        <main>
          <nav role="tablist" aria-label="Views">
            {names.map((t, i) => (
              <button key={t} role="tab" id={`tab-${t}`} aria-selected={t === tab} tabIndex={t === tab ? 0 : -1} onClick={() => go(t)}
                onKeyDown={(e) => {
                  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
                  if (!d) return;
                  const n = names[(i + d + names.length) % names.length] as Tab;
                  go(n);
                  document.getElementById(`tab-${n}`)?.focus();
                }}>{TABS[t]}</button>
            ))}
          </nav>
          <div class="view" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === "install" ? <Install />
              : tab === "help" ? <Help go={go} m={m} />
              : tab === "log" ? <LogView m={m} />
              : !m.session ? <Start go={go} />
              : needs && !m.linked && !asking ? <Silent go={go} />
              : tab === "guide" ? <Guide m={m} /> : <Play m={m} />}
          </div>
        </main>
      </div>
      <footer>
        <p><BugReport m={m} /> · Source code: <a href={`${REPO}/tree/main/firmware`} target="_blank" rel="noopener">the firmware</a>, <a href={REPO} target="_blank" rel="noopener">this page</a></p>
        An independent project, not made or endorsed by Audota. The firmware and this page have been tried on one unit.</footer>
    </>
  );
}
render(<App />, document.getElementById("app") as HTMLElement);
