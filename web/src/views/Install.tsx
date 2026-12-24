import { Tag } from "../status.js";

/** Everything an owner reads before installing. The install itself is its own page (install/), so that nothing else of this
 *  page is running while firmware goes to a unit. */
export function Install() {
  return (
    <div class="install">
      <h1>Putting our firmware on <Tag of="install" /></h1>
      <p class="notice"><b>UNTESTED ON A UNIT through this page.</b> At your own risk. The same installer, run from a copy on one computer, put this firmware on one unit. <b>Update mode, the way back, has not been checked with this build</b> (it was with the builds before it).</p>
      <ol class="steps">
        <li>
          <h3>Is this for me?</h3>
          <p>For the <b>Audota AVE-100</b> with firmware <b>V1.2.0</b> and no other. You need the unit and its power supply, a computer with Chrome or Edge, a USB cable that carries data, and Audota's own updater file. It takes a minute or two: erasing alone can take over a minute. Never cut the power while it runs.</p>
          <p><b>What changes:</b> nothing until you hold D + A at power-on. Then the USB socket is a MIDI port instead of a sound card, until you hold D + A again.</p>
        </li>
        <li>
          <h3>What can go wrong</h3>
          <ul>
            <li>Once the install starts, the old firmware is probably gone. If it is cut short, the unit may not start.</li>
            <li>Update mode is in a part the install does not write, and it looks at the buttons before the firmware starts (read from its code). So a bad install should be repairable. <b>That has never been tried with broken firmware.</b></li>
            <li>If update mode does not come up, we know of no way back short of opening the unit with special tools, and that is untried too.</li>
            <li>Don't hold <b>C + B</b> at power-on: that is a hidden test that overwrites the settings of the two pads.</li>
          </ul>
          <p>You do this at your own risk. Audota does not support it, and it may void your warranty.</p>
        </li>
        <li>
          <h3>Write down your settings</h3>
          <p>The original firmware can't give its data to a computer. It keeps little: the key button, the Anti-Feedback level, and how the pads work (hold or toggle). The new firmware does not change them.</p>
        </li>
        <li>
          <h3>Get Audota's firmware file</h3>
          <p>Our firmware is Audota's with changes, so we do not hand it out. You bring Audota's file; the installer changes it in your browser and checks the result. Nothing is uploaded.</p>
          <ol class="sub">
            <li>Download the AVE-100 updater V1.2.0 from <a href="https://en.audota.com/downloads" target="_blank" rel="noopener">Audota's download page</a>.</li>
            <li><b>Windows:</b> run the updater's setup. The file is <code>C:\Program Files (x86)\Audota\AVE-100 Update\Firmware\AVE_100.mr</code>. You do not need to run the updater itself.</li>
            <li><b>Mac:</b> unzip it and open the disk image. Control-click AudotaUpdate, choose Show Package Contents, then Contents, MacOS, Firmware.</li>
          </ol>
        </li>
        <li>
          <h3>Install <Tag of="install" /></h3>
          <p>Plug the unit straight into the computer. Switch it off with the switch on the back, hold <b>Anti-Feedback + Recorder</b>, and switch it on: both lights flash red. Then follow the installer.</p>
          <p><a class="button main" href="install/index.html" target="_blank" rel="noopener">Open the installer</a></p>
        </li>
        <li>
          <h3>Did it take?</h3>
          <p>The unit restarts by itself and lights as usual. Check that it passes sound. Then switch it off, hold <b>D + A</b> and switch it on: it should come up on the computer as a MIDI port called AVE-100. Come back here and press <b>Connect my unit</b> on the Play tab. If D + A changes nothing, the added part was not written: install again.</p>
          <p>Then check the way back once, while nothing is wrong: switch off, hold Anti-Feedback + Recorder, switch on. Both lights should flash. Switch off and on again without holding anything.</p>
        </li>
        <li>
          <h3>Nothing happens?</h3>
          <table>
            <thead><tr><th>What you see</th><th>What to try</th></tr></thead>
            <tbody>
              <tr><td>The installer finds no unit</td><td>Both lights must be flashing. Use a data cable, no hub. In the browser's list choose a "Bootloader" entry; if it says it is the other channel, choose the other one</td></tr>
              <tr><td>The lights don't flash red</td><td>Hold both buttons before you switch on, and keep them down for a few seconds</td></tr>
              <tr><td>No lights after installing <Tag of="recovery" /></td><td>Wait 5 minutes. Then hold Anti-Feedback + Recorder at power-on and install again, ours or Audota's</td></tr>
              <tr><td>It works, but this page can't see it</td><td>Switch it on holding D + A. Check that the cable carries data</td></tr>
              <tr><td>All lights in one colour, changing as you press</td><td>That is the hidden test (C + B). Press both pads firmly, wait 2 seconds, then switch off</td></tr>
            </tbody>
          </table>
        </li>
        <li>
          <h3>First use</h3>
          <p>Turn your speakers down. Microphone in, PITCH pad on, AUTO TUNE half-way, and sing.</p>
        </li>
      </ol>
      <h2>Going back to Audota's firmware <Tag of="back" /></h2>
      <p>Enter update mode the same way, open the installer, and choose <b>Audota's file as it is</b>. Afterwards the unit is a sound card only and D + A does nothing. <b>Going from our firmware back to Audota's has not yet been done on any unit.</b> Audota's own updater, from the same download, should work too: also untried from our firmware.</p>
    </div>
  );
}
