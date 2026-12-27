/** On, and off again, step by step. The same steps on a real unit and on a pretend one. What is done and allowed is flasher.ts. */
import { Sending } from "jtx-panel-kit/app/Sending";
import { Steps } from "jtx-panel-kit/app/Steps";
import { BugReport } from "jtx-panel-kit/view/Links";
import { type Flasher, hidHere, type Way } from "../flasher.js";
import { useModel, type Model } from "../model.js";
import { Out, reportOf, SOURCES, Tag } from "./bits.js";

const NAMES: Record<string, string> = { choose: "Is this for me?", risk: "What can go wrong", own: "Your settings", file: "Audota's file", find: "Update mode", send: "Install", check: "Did it take?" };

export function Firmware({ m, f, demo, connect }: { m: Model; f: Flasher; demo: () => void; connect: () => void }) {
  useModel(m);
  const w = f.walk, at = w.at, job = f.job, on = f.way === "on";
  // the notice above says why; nothing here may lead to a unit being switched off meanwhile
  if (!f.demo && job.elsewhere) return <><h1>Firmware</h1><p id="wait">The steps come back when that tab has finished.</p></>;
  const tick = (id: string, text: string) => <label class="check"><input id={id} type="checkbox" checked={w.ticked(id)} disabled={f.busy} onChange={(e) => w.tick(id, e.currentTarget.checked)} /> {text}</label>;
  const way = (id: Way, title: string, text: string) => <label class="opt"><input type="radio" name="way" id={`way-${id}`} checked={f.way === id} disabled={f.busy} onChange={() => f.begin(id)} /> <b>{title}</b> <Tag of={id === "on" ? "install" : "back"} /><span>{text}</span></label>;
  // what answers at the end must be the unit that was written; a job on it isn't cut off
  const find = async () => {
    if (!f.demo && m.link.holds) return m.notice(`Not now: ${m.link.holds}. Wait until that has ended.`);
    if (!f.demo && m.mode !== "none") await m.disconnect();
    await f.find();
  };
  const step = {
    choose: () => <>
      {way("on", "Put our firmware on", "Over Audota's, or over an earlier one of ours.")}
      {way("off", "Go back to Audota's firmware", "The same steps, with Audota's file as it is. Afterwards the unit is a sound card only, and D + A does nothing.")}
      <p>For the <b>Audota AVE-100</b> with firmware <b>V1.2.0</b> and no other. The firmware and the installer have been tried on one unit. You need the unit and its power supply, a computer with Chrome or Edge, a USB cable that carries data, and Audota's own updater file. It takes a minute or two.</p>
      <p><b>What changes:</b> nothing until you hold D + A at power-on. Then the USB socket is a MIDI port instead of a sound card, until you hold D + A again.</p></>,
    risk: () => <>
      <ul><li>Once the install starts, the old firmware is gone. If it is cut short, the unit may not start until you install again.</li>
        <li>Update mode is in a part that the install does not write, and it looks at the buttons before the firmware starts (read from its code). Tried once: the unit was switched off part-way through writing, showed no lights, then took a new install from update mode.</li>
        <li>If update mode does not come up, we know of no way back short of opening the unit with special tools, and that is untried too.</li>
        <li>Don't hold <b>C + B</b> at power-on: that is a hidden test that overwrites the settings of the two pads.</li></ul>
      <p><b>It is at your own risk</b>, and not supported by Audota.</p>
      {tick("risk", "I have read that, and accept that the unit could be left unusable.")}</>,
    own: () => <><p>There is nothing to save as a file: Audota's firmware can't give its data to a computer. It keeps little: the key button, the Anti-Feedback level, and how the pads work (hold or toggle). Neither firmware changes them when it is installed.</p>{tick("own", "I have written down what I want to keep, or don't need it.")}</>,
    file: () => <>
      {f.demo ? <><p>The pretend unit uses files of our own.</p><button class="main" id="fw-file" disabled={f.busy} onClick={() => void f.choose(null)}>Make the pretend files</button></>
        : <><p>Our firmware is Audota's with changes, so we don't hand it out. You bring Audota's file; it is checked and changed on this computer. Nothing is uploaded.</p>
          <ol><li>Download the AVE-100 updater V1.2.0 from <Out to="https://en.audota.com/downloads">Audota's download page</Out>.</li>
            <li><b>Windows:</b> run the updater's setup. The file is <code>C:\Program Files (x86)\Audota\AVE-100 Update\Firmware\AVE_100.mr</code>. You don't need to run the updater itself.</li>
            <li><b>Mac:</b> unzip it and open the disk image. Control-click AudotaUpdate, choose Show Package Contents, then Contents, MacOS, Firmware. Copy <code>AVE_100.mr</code> to your desktop.</li></ol>
          <label class={`btn ${f.files ? "" : "main"}`}>Choose AVE_100.mr<input id="maker" class="hide" type="file" accept=".mr" disabled={f.busy} onChange={(e) => { const t = e.currentTarget, x = t.files?.[0]; if (x) void f.choose(x); t.value = ""; }} /></label></>}
      {f.files && <p class="good">✓ The files are ready.</p>}</>,
    find: () => <>
      {!f.demo && f.mustGo && <p class="unknown" id="must-go"><b>Switch the unit off now.</b> After an install that broke off, the page goes on when it has seen it go.</p>}
      <ol><li>Plug the unit straight into the computer, not through a hub. Close Audota's updater.</li><li>Switch it off with the switch on the back. Hold <b>Anti-Feedback + Recorder</b> and switch it on: both lights flash red.</li>
        <li>{f.demo ? "Press the button here." : "Press the button here and choose a \"Bootloader\" entry in the browser's list. The page only asks the unit who it is."}</li></ol>
      <button id="fw-find" class={f.found ? "" : "main"} disabled={f.busy || !f.files || (!f.demo && !hidHere())} onClick={() => void find()}>{f.demo ? "Find the pretend unit" : f.found ? "Look again" : "Find my AVE-100"}</button>
      {f.demo && !f.found && <label class="check"><input id="fw-accident" type="checkbox" checked={f.accident} disabled={f.busy} onChange={(e) => { f.accident = e.currentTarget.checked; f.tell(); }} /> Pull the pretend cable half way through the install</label>}
      {f.found && <p id="fw-found" class="good">✓ An AVE-100, in update mode. Nothing has been changed.</p>}</>,
    send: () => <>
      <p><b>Don't touch the cable or the power until the unit has restarted.</b> Clearing the old firmware alone can take over a minute.</p>
      <Sending job={job} of={f.blocks} ready={!f.busy && f.found} label={on ? "Install our firmware" : "Install Audota's firmware"} send={() => void f.send()}
        none="First the old firmware is cleared, then the new one is written. It can't be stopped once it has begun."
        running={(n, of) => (n ? `Writing: ${n} of ${of}. Don't touch anything, and leave this tab open.` : "Clearing the old firmware. This can take over a minute. Don't touch anything.")}
        done="Everything was sent, and the unit confirmed every block. It restarts by itself."
        failed={(x) => (
          <div id="fw-failed"><p class="bad">{x.why}</p>
            {!x.written ? <><p>Nothing was changed by this attempt.</p>{!job.unhurt && <p><b>The install that broke off before still has to be finished:</b> the unit may not start until it is.</p>}</> : <>
              <p>{x.confirmed === f.blocks ? "Every block was confirmed, so the new firmware is probably complete; only the end failed." : `It stopped after ${x.confirmed} of ${f.blocks} blocks. The old firmware is gone.`}</p>
              <ol><li>If the unit is still on, leave it on and plugged in for 5 minutes: it may still be working.</li>
                {x.confirmed === f.blocks && <li>Switch it off and on without holding anything. If it lights and passes sound{on ? ", switch it off and on holding D + A: it should come up as a MIDI port. If it does, it is complete." : ", it is probably complete. To be sure, install it again."}</li>}
                <li>{x.confirmed === f.blocks ? "If not: go" : "Then go"} back to update mode and install again. That worked the one time it was tried, with the page before this one. <Tag of="recovery" /></li>
                <li>If both lights don't flash there, stop. Keep the unit as it is, and write down the message above.</li></ol></>}
            <button class="main" id="fw-again" onClick={() => f.again()}>Back to update mode</button></div>
        )} /></>,
    check: () => !on
      ? <p id="fw-back">The unit restarts by itself and lights as usual. Check that it passes sound. It is a sound card only now, this page can't see it any more, and D + A does nothing.</p>
      : <><ol><li>The unit restarts by itself and lights as usual. Check that it passes sound.</li>
          <li>Switch it off, hold <b>D + A</b> and switch it on: it comes up on the computer as a MIDI port called AVE-100. If D + A changes nothing, the added part was not written: install again.</li>
          <li>Connect this page to it.</li>
          <li>Then check the way back once, while nothing is wrong: switch it off, hold Anti-Feedback + Recorder, switch it on. Both lights should flash. Switch it off and on again without holding anything.</li></ol>
          <div class="row"><button id="fw-connect" class="main" onClick={() => (f.demo ? demo() : connect())}>{f.demo ? "Start the demo unit with our firmware on it" : "Connect my AVE-100"}</button></div>
          {m.mode === (f.demo ? "demo" : "unit") && m.linked && <p id="fw-answer" class="good" role="status">✓ Connected: our build {m.build} is on it. The panel is on the Play tab.</p>}
          <p><b>First use:</b> turn your speakers down. Microphone in, PITCH pad on, AUTO TUNE half-way, and sing.</p></>,
  }[at] ?? (() => null);
  return (
    <>
      <h1>Firmware</h1>
      <div class="row" role="group" aria-label="Which unit">
        <button aria-pressed={!f.demo} disabled={f.busy || !hidHere()} onClick={() => f.begin(f.way, false)}>My AVE-100</button>
        <button id="fw-demo" aria-pressed={f.demo} disabled={f.busy} onClick={() => f.begin(f.way, true)}>Practise on a pretend one</button>
      </div>
      {!hidHere() && <p class="unknown" id="no-usb"><b>This browser can't write to an AVE-100.</b> It takes Chrome or Edge on a computer. You can practise here.</p>}
      {!f.demo && job.broke && job.state.is === "none" && <p class="unknown" id="hurt-here"><b>An install broke off on this computer, and hasn't been finished since.</b> Do these steps again: that finishes it, whichever of the two you choose.</p>}
      <Steps steps={w.steps.map((s) => ({ id: s.id, name: NAMES[s.id]!, note: s.id === "choose" ? (on ? "put ours on" : "go back") : s.id === "file" ? "checked" : s.id === "find" ? "found" : "done" }))} at={at} busy={f.busy} missing={w.missing(at)[0] ?? ""} go={(id) => f.go(id)} next={() => f.next()}>
        {step()}
        {f.said && <p id="fw-said" class={f.said.bad ? "bad" : "good"} role={f.said.bad ? "alert" : "status"}>{f.said.text}</p>}
      </Steps>
      <h2>Nothing happens?</h2>
      <table id="troubles"><thead><tr><th>What you see</th><th>Try</th></tr></thead><tbody>
        <tr><td>The browser's list is empty</td><td>Both lights must be flashing. Use a cable that carries data, and no hub</td></tr>
        <tr><td>"The unit's other channel"</td><td>The unit shows up twice in the list. Choose the other "Bootloader" entry</td></tr>
        <tr><td>The lights don't flash red</td><td>Hold both buttons before you switch on, and keep them down for a few seconds</td></tr>
        <tr><td>No lights after installing</td><td>Wait 5 minutes. Then hold Anti-Feedback + Recorder at power-on and install again, ours or Audota's <Tag of="recovery" /></td></tr>
        <tr><td>It works, but this page can't see it</td><td>Switch it on holding D + A. Check that the cable carries data</td></tr>
        <tr><td>All lights in one colour, changing as you press</td><td>That is the hidden test (C + B). Press both pads firmly, wait 2 seconds, then switch off</td></tr>
      </tbody></table>
      <p>Audota's own updater, from the same download, should also put their firmware back; that is untried from ours. Something else? <BugReport about={() => reportOf(m)} />, with what the page said and what the lights show. What we add is all in <Out to={SOURCES.firmware}>the firmware's source</Out>.</p>
    </>
  );
}
