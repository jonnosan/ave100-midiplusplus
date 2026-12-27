import { ClaimTable } from "jtx-panel-kit/app/Untested";
import { BugReport } from "jtx-panel-kit/view/Links";
import { CLAIMS } from "../claims.js";
import type { Model } from "../model.js";
import { Out, pageNow, reportOf, SOURCES } from "./bits.js";

export const CC_CHART: [string, string, string][] = [
  ["20, 21, 22, 23", "Auto-Tune, Harmony, Echo, Reverb knobs", "0 to 127"],
  ["24, 25", "PITCH, EFFECTS pads", "64 and up on, below off"],
  ["26", "key button", "0 to 6 = C to B"],
  ["27", "key mode", "0 major, 1 KeyLearn, 2 minor"],
  ["28", "scale", "0 Natural, 1 Chromatic"],
  ["29", "Anti-Feedback level", "0 to 3"],
  ["30", "Recorder", "1 press, 2 stop, 3 clear"],
  ["31", "doubling", "0 +3rd, 1 unison, 2 -3rd"],
  ["102", "Vocal Erase", "0 off, anything else on"],
  ["103", "sharp / flat", "0 sharp, 1 natural, 2 flat"],
  ["104", "Recorder follows MIDI clock", "0 off; 1 to 16 beats to the bar; 64 and up = 4"],
  ["105", "echo time from MIDI clock", "0 off; 1 = 1/4, 2 = dotted 1/8, 3 = 1/8, 4 = 1/8 triplet, 5 = 1/16"],
  ["120, 123", "all notes off", "any"],
];

export function Help({ go, m }: { m: Model; go: (t: string) => void }) {
  return (
    <div class="help">
      <h2>Start</h2>
      <ul>
        <li><b>No unit at hand?</b> The demo unit has the whole panel and a singer. Nothing to install.</li>
        <li><b>With the unit:</b> one USB cable that carries data, from the unit's OTG socket to the computer. The unit needs its own power supply too. Hold D + A at power-on so that it is a MIDI port.</li>
        <li><b>Browser:</b> Chrome or Edge on a computer. Firefox may work, untested. Safari, iPhone and iPad have no MIDI: there only the demo unit works.</li>
        <li><b>First:</b> connect, sing, and turn AUTO TUNE up and down.</li>
      </ul>
      <h2>Controls</h2>
      <ul>
        <li>Drag a knob up or down; hold Shift for fine steps. With the keyboard: Tab to it, then the arrow keys, Page Up and Page Down, Home and End.</li>
        <li>Recorder: click to record, click again to play. Two quick clicks stop it, holding it for a second clears it.</li>
        <li>On "Notes &amp; chords" the keys A to K of your computer play notes.</li>
        <li>A dimmed control does nothing just now; the text under it says why.</li>
      </ul>
      <h2>The AVE-100 with our firmware</h2>
      <ul>
        <li>It is the maker's firmware with things added. As a sound card it is as before.</li>
        <li><b>D + A held at power-on</b> changes the USB socket between sound card and MIDI port. It stays that way until you do it again. As a MIDI port it is no sound card.</li>
        <li><b>Voice follows notes:</b> set Key to KeyLearn and Scale to Chromatic, then play notes on the unit's channel.</li>
        <li><b>Chords:</b> keys on the next channel up replace the harmony's third with up to three voices. Needs PITCH on, the Harmony knob up and doubling on a third.</li>
        <li><b>MIDI clock:</b> the Recorder can start and end on bar lines, and the echo can take its time from the tempo. Both are off at every power-on.</li>
      </ul>
      <h3>MIDI chart</h3>
      <p>Channel 8 as it comes. SysEx <code>F0 7D 41 56 05 cc F7</code> sets the channel (cc 0 to 15) and saves it.</p>
      <table>
        <thead><tr><th>CC</th><th>Control</th><th>Values</th></tr></thead>
        <tbody>{CC_CHART.map(([n, what, v]) => <tr key={n}><td>{n}</td><td>{what}</td><td>{v}</td></tr>)}</tbody>
      </table>
      <h2>Firmware</h2>
      <p><button onClick={() => go("firmware")}>Installing, going back, recovery</button></p>
      <p>When a unit is connected, the bar at the top shows its build. This page: {pageNow}.</p>
      <h2>Limits</h2>
      <ul>
        <li>MIC gain and the 48 V switch can only be set by hand: the unit's firmware doesn't know where they are.</li>
        <li>A knob set from the page or by MIDI stays there until somebody turns the real one. Then it jumps to where that points.</li>
        <li>The unit can't say whether it is following MIDI clock, so the page shows what it last set.</li>
        <li>The key, the Anti-Feedback level and the pads are saved in the unit by its own firmware when changed; automating them keeps saving.</li>
        <li>The voice is read a little late, so when a singer changes note there is a short moment at the wrong pitch.</li>
        <li>On the demo unit: no microphone, no AUX input, no loop to hear, no MIDI clock, and the sound is an imitation.</li>
      </ul>
      <h2>What was tried on a real AVE-100</h2>
      <p>On one unit only. The parts marked <span class="untested">untested</span> on the page are the ones with a "no" here.</p>
      <ClaimTable claims={CLAIMS} />
      <h2>Nothing happens?</h2>
      <ul>
        <li>The unit doesn't answer: it is probably a sound card just now. Switch it on holding D + A.</li>
        <li>Still nothing: does it have our firmware? Does the cable carry data? Are the right two ports chosen? Is another program using them?</li>
        <li>No sound from the demo: press "Let the demo singer sing" and look at Volume at the top.</li>
        <li>The guide does nothing: it needs KeyLearn and Chromatic, both, and the PITCH pad on.</li>
        <li>Chords do nothing: PITCH on, Harmony up, doubling not on unison, and the chord channel is the unit's channel plus one.</li>
        <li>Still stuck, or something is wrong? <BugReport about={() => reportOf(m)} /> on GitHub (it needs a free account there). The form opens with this page's version, the firmware and your browser filled in; please add the <a href="#log" onClick={(e) => (e.preventDefault(), go("log"))}>MIDI log</a>.</li>
      </ul>
      <h2>More</h2>
      <ul>
        <li><Out to={SOURCES.firmware}>The source code of the firmware</Out></li>
        <li><Out to={SOURCES.page}>Source of this page, install guide and licence</Out></li>
        <li><Out to="https://github.com/jonnosan/jtx-undocumented-midi-details/tree/main/ave-100">Technical notes on the AVE-100</Out></li>
        <li><Out to="https://en.audota.com/downloads">Audota's manual and updater</Out></li>
      </ul>
      <h2>Credits</h2>
      <ul>
        <li>Page and firmware changes by Jonno Downes. MIT licence.</li>
        <li><Out to="https://preactjs.com">Preact</Out> (MIT licence) and <Out to="https://github.com/jonnosan/jtx-panel-kit">jtx-panel-kit</Out> (MIT licence) draw the page.</li>
        <li><Out to="https://github.com/maarthome/mooer-ge100pro">maarthome/mooer-ge100pro</Out>, for how Mooer's USB update messages work.</li>
        <li>Studied with <Out to="https://github.com/NationalSecurityAgency/ghidra">Ghidra</Out> and tried out in <Out to="https://www.unicorn-engine.org">Unicorn</Out>.</li>
      </ul>
      <p>An independent project, not made, supported or endorsed by Audota or Mooer. AVE-100 and Audota are names of their owners, used only to say what this works with.</p>
      <h2>Privacy</h2>
      <p>The page sends nothing anywhere (Report a bug opens GitHub, where you see what you send). It keeps two things in your browser: the names of the two MIDI ports you chose and, if an install broke off, that it did, until it is finished. A firmware or settings file you choose is read in your browser only.</p>
    </div>
  );
}
