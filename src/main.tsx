import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useLive } from "jtx-panel-kit/app/live";
import { Notice, Shell } from "jtx-panel-kit/app/Shell";
import { Start } from "jtx-panel-kit/app/Start";
import { Strip } from "jtx-panel-kit/app/Strip";
import { Trouble } from "jtx-panel-kit/app/Trouble";
import { noMidi } from "jtx-panel-kit/core/link";
import { LogView } from "jtx-panel-kit/view/LogView";
import { Panel } from "jtx-panel-kit/view/Panel";
import { FULL, NEWEST, NOTES, panel } from "./device.js";
import { Flasher } from "./flasher.js";
import { Model, byId, useModel } from "./model.js";
import { firmwareNow, pageNow, reportOf, SOURCES, Tag } from "./views/bits.js";
import { Firmware } from "./views/Firmware.js";
import { Guide } from "./views/Guide.js";
import { Help } from "./views/Help.js";
import { Play } from "./views/Play.js";

const TABS = [["start", "Start"], ["play", "Play"], ["guide", "Notes & chords"], ["firmware", "Firmware"], ["log", "MIDI log"], ["help", "Help"]].map(([id, name]) => ({ id: id!, name: name! }));
const m = new Model(), flasher = new Flasher();
if (location.hash === "#install") history.replaceState(null, "", "#firmware"); // its name on the page before this one

function LivePanel() {
  useModel(m, "lights");
  useModel(m);
  return <Panel data={panel} lights={m.lights} value={(c) => m.value(c)} max={FULL} say={(c) => m.say(c)} linked={m.controllable} act={(id, a) => m.act(id, a)} />;
}
const key = () => { const s = m.state; return `${NOTES[s.root]} ${s.minor ? "minor" : "major"}`; };
/** What the lights say, in words, right under them. */
function Reading() {
  useModel(m);
  const s = m.state, say = (id: string) => m.say(byId(id));
  return (
    <p class="reading">
      {s.guide ? "Following your notes" : s.learned ? (s.learn === 10 ? `Learned: ${key()}` : s.learn === 0 ? "KeyLearn: press any key button" : "KeyLearn is listening") : key()}
      <span>Auto-Tune {s.pitch ? say("tune") : "off (PITCH pad)"}</span>
      {s.recorder > 0 && <span>Recorder {say("recorder")}</span>}
      {s.feedback > 0 && <span>Anti-Feedback {say("feedback")}</span>}
    </p>
  );
}
function Volume() {
  const [vol, setVol] = useState(m.singer.volume);
  return <label class="vol">Volume <input id="volume" type="range" min={0} max={100} value={vol * 100} onInput={(e) => ((m.singer.volume = Number(e.currentTarget.value) / 100), setVol(m.singer.volume))} /></label>;
}

function App() {
  useModel(m);
  useLive((again) => flasher.on(again));
  const [tab, setTab] = useState("start");
  useEffect(() => { const bye = () => m.stop(); addEventListener("pagehide", bye); return () => removeEventListener("pagehide", bye); }, []);
  useEffect(() => scrollTo(0, 0), [tab]);
  const go = (t: string) => setTab(t), firmware = () => go("firmware");
  // a real unit is being written to, from here or from another tab: nothing here may connect, or give advice that ends in its power being cut
  const writing = flasher.job.elsewhere || (!flasher.demo && flasher.job.running), wait = () => (m.notice("Not now: firmware is going into an AVE-100. Wait until that has ended."), true);
  const demo = () => { if (m.demo()) go("play"); }, mine = () => void (writing ? wait() : m.connect().then((ok) => ok && go("play")));
  const { link } = m, on = m.mode !== "none", f = flasher;
  // it answers, but this page was not written for its build
  const strange = link.linked && !m.features, playing = tab === "play" || tab === "guide";
  const inUse = <button class="main" id="in-use" onClick={() => go("play")}>In use now: show it</button>;
  const causes = (
    <ul>
      <li><b>Is it a sound card just now?</b> That is how it starts until you change it. Switch it off, hold <b>D + A</b>, and switch it on.</li>
      <li><b>Still Audota's firmware?</b> Then D + A changes nothing: <button class="link" onClick={firmware}>put ours on</button> first.</li>
      <li><b>The wrong port?</b> Choose the one called AVE-100 for both directions.</li><li><b>The cable:</b> it must carry data, not only power.</li>
      <li><b>Another program</b> may have the port, on Windows above all: close it.</li>
    </ul>);
  return (
    <Shell name="AVE-100 MIDI++" lamp={m.linked ? "on" : on ? "wait" : "off"} busy={link.elsewhere ? null : m.session?.status.busy ?? null}
      status={strange ? `${link.words} · build ${m.build}, which this page does not know` : `${link.words}${m.linked ? ` · V1.2.0, our build ${m.build}, channel ${m.channel}` : ""}`}
      actions={on ? <>{m.unit && <Volume />}<button id="notes-off" disabled={!m.linked} onClick={() => m.allNotesOff()}>Notes off</button><button id="disconnect" onClick={() => void m.disconnect().then(() => go("start"))}>Disconnect</button></>
        : <><button id="hdr-demo" onClick={demo}>Demo unit</button><button id="hdr-mine" disabled={writing} onClick={mine}>Connect…</button></>}
      tabs={TABS} tab={tab} go={go} beside={tab === "play"}
      notices={<>
        {m.message && <Notice id="message">{m.message}</Notice>}
        {f.job.elsewhere && <Notice alert id="other-tab"><b>Another tab of this page is writing to an AVE-100.</b> Don't touch its power or its cable, and go on in that tab.</Notice>}
        {f.job.running && tab !== "firmware" && !f.job.elsewhere && <Notice id="busy-flash">Installing. Don't touch the unit's power or cable, and leave this tab open.</Notice>}
        {!f.demo && f.job.broke && tab !== "firmware" && <Notice alert id="hurt">An install on an AVE-100 broke off on this computer, and hasn't been finished since: it may not start until it is, or start and not be whole. <button class="small" id="mend" onClick={() => { f.finish(); firmware(); }}>Finish it</button> <button class="small" id="mended" onClick={() => void f.job.runs()}>It was installed whole since, some other way</button></Notice>}
        {on && !writing && !playing && tab !== "start" && (link.elsewhere || link.silent) && <Notice id="trouble-away">{link.words}. <button class="small" onClick={() => go("play")}>What to do</button></Notice>}
      </>}
      panel={tab === "start" || !on ? null : tab === "play" ? <>
          <LivePanel />
          {m.linked && <Reading />}
          <p class="caption">{m.controllable ? <>Drag a knob, click everything else. <Tag of="panel" /></> : m.linked ? "This build shows the panel but can't work it from here." : "The panel wakes up when the unit answers."}</p>
        </> : m.linked ? <Strip words={m.state.guide ? "Following your notes" : key()} more={m.mode === "demo" ? "demo unit" : "connected"} show={() => go("play")}><LivePanel /></Strip> : null}
      about={() => reportOf(m)} sources={SOURCES} small={<>{pageNow}. An independent project, not made or endorsed by Audota. The firmware has been tried on one unit.</>}>
      {tab === "start" ? <Start name="AVE-100 MIDI++" lead="Firmware that makes the Audota AVE-100 vocal processor a MIDI instrument, and its front panel in your browser." text="Your voice follows the notes you play, harmonies come from your chords, and knobs, pads and looper answer to MIDI. Free, and unofficial."
          picture={<img src="./ave-100.jpg" alt="The Audota AVE-100 from above, lit" />} cant={noMidi()}
          demo={{ id: "demo", title: "Demo unit", text: "No hardware needed. A simulated AVE-100 with a singer of its own.", children: m.mode === "demo" ? inUse : <button class={on ? "" : "main"} id="demo" onClick={demo}>{on ? "Start the demo unit instead" : "Start the demo unit"}</button> }}
          cards={[{ id: "mine", title: "My AVE-100 has this firmware", text: <>On a USB cable, switched over to MIDI: hold D + A at power-on. <Tag of="connect" /></>, children: m.mode === "unit" ? inUse : <button class="main" id="mine" disabled={!!noMidi() || writing} onClick={mine}>{on ? "Connect it instead of the demo" : "Connect my AVE-100"}</button> },
            { id: "stock", title: "My unit still has its original firmware", text: "What you need, what can go wrong, every step, and how to go back.", children: <button id="stock" onClick={firmware}>Show me</button> }]} />
        : tab === "firmware" ? <Firmware m={m} f={f} demo={() => void m.demo()} connect={() => void m.connect()} />
        : tab === "log" ? <LogView log={m.log} what="lights and positions" about={() => `${pageNow}; ${firmwareNow(m)}`} report={() => reportOf(m)} />
        : tab === "help" ? <Help m={m} go={go} />
        : !on ? <><h1>{tab === "play" ? "Play" : "Notes and chords"}</h1><p>This part needs a unit, or the demo unit.</p><div class="row"><button class="main" id="play-demo" onClick={demo}>Start the demo unit</button><button onClick={mine}>Connect my AVE-100</button></div></>
        : strange ? <section id="strange"><h1>A firmware build this page does not know</h1><p>The unit answers as build {m.build}. This page knows builds 1 to {NEWEST} and won't guess what another one has. Load the page again to get the newest one.</p></section>
        : writing && !m.linked ? <p id="wait-play">Firmware is going into an AVE-100. This part comes back when that has ended.</p>
        : link.elsewhere || link.silent ? <Trouble link={link} causes={causes} />
        : !m.linked ? <p>Asking the unit…</p>
        : tab === "guide" ? <Guide m={m} /> : <Play m={m} />}
    </Shell>
  );
}
render(<App />, document.getElementById("app") as HTMLElement);
