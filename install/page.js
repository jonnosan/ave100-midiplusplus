"use strict";
const $ = (id) => document.getElementById(id);
let file = null, unit = null, demo = false, busy = false, stuck = false;
const say = (s) => { $("status").textContent = (demo ? "DEMO: " : "") + s; };
const NAMES = { chord: "our firmware", stock: "Audota's file as it is" };
const transports = new WeakMap();

function ready() {
  $("install").disabled = busy || stuck || !file || !unit || !$("agree").checked;
  $("install").textContent = "Install " + NAMES[$("what").value];
  for (const id of ["connect", "demo", "file", "what", "agree"]) $(id).disabled = busy || stuck;
}

// One page at a time talks to a unit. This does not stop another program, or another browser.
async function alone(work) {
  if (!navigator.locks) return work();
  return navigator.locks.request("ave100", { ifAvailable: true }, async (held) => {
    if (!held) throw new Ave100.Failure("this page is already at work in another tab");
    return work();
  });
}

async function pick() {
  if (!navigator.hid) throw new Error("this browser cannot talk to the unit: use Chrome or Edge on a computer");
  const found = await navigator.hid.requestDevice({ filters: [{ vendorId: 0x34db, productId: 0xf000 }] });
  if (!found.length) throw new Error("no unit in update mode was chosen");
  const device = Ave100.choose(found);
  if (!device) throw new Error("that is the unit's other channel: press Connect and choose the other Bootloader entry");
  if (!device.opened) await device.open();
  if (!transports.has(device)) transports.set(device, Ave100.hidTransport(device));
  return transports.get(device);
}

navigator.hid?.addEventListener("disconnect", (e) => {
  const t = transports.get(e.device);
  if (!t) return;
  t.unplugged();
  transports.delete(e.device);
  if (unit === t && !busy) { unit = null; say("The unit was unplugged or switched off."); ready(); }
});

async function connect(open, isDemo) {
  busy = true; unit = null; demo = isDemo; ready();
  try {
    const t = await open();
    const v = await alone(() => Ave100.connect(t));
    unit = t;
    say(`Unit found: ${v.name}, in update mode. Nothing has been changed.`);
  } catch (e) {
    say(`Not connected: ${e.message}. Nothing has been changed. To try again, power the unit into update mode again.`);
  }
  busy = false; ready();
}

function failed(e) {
  if (!e.erased) return `Not installed: ${e.message}. Nothing has been changed.`;
  const next = e.allWritten
    ? "Every block was answered, so the new firmware is probably complete; only the last message failed."
    : "The old firmware is probably gone.";
  return `The install failed: ${e.message}.\n${next}\n` +
    "1. Leave the unit powered and plugged in for 5 minutes: it may still be working.\n" +
    "2. Then switch it off and on without holding anything. If it lights and passes sound, " +
      (!e.allWritten && $("what").value !== "chord"
        ? "that is not proof it is complete: go on to step 3 and install again.\n"
        : $("what").value === "chord"
        ? "switch it off and on holding D + A. It should come up as a USB-MIDI port. If it stays a sound card, the " +
          "install was cut short: go on to step 3.\n"
        : "stop here.\n") +
    "3. If not, switch it off, hold Anti-Feedback + Recorder and switch it on. If both lights flash, reload this " +
    "page, choose Audota's file as it is, and install again. That has not been tried after a failed install.\n" +
    "4. If they do not flash, stop. Keep the unit as it is and write down the message above.";
}

// Either choice starts from the owner's own stock file; a changed choice reads it again and asks for consent again.
async function prepare() {
  file = null; $("agree").checked = false; ready();
  const chosen = $("file").files[0];
  if (!chosen) return;
  const bytes = new Uint8Array(await chosen.arrayBuffer());
  const what = $("what").value;
  try {
    if ((await Ave100.checkFile(bytes)) !== "stock") throw new Error("choose Audota's own file, unchanged");
    const made = what === "chord" ? await Ave100.chordFile(bytes) : bytes;
    if ($("what").value !== what || $("file").files[0] !== chosen) return;      // changed meanwhile
    file = made;
    say(what === "chord" ? "File checked and our changes added. The new file is longer than Audota's."
      : "File checked: Audota's V1.2.0, unchanged. Installing it goes back to the original firmware.");
  } catch (e) { if ($("what").value === what && $("file").files[0] === chosen) say(e.message); }
  ready();
}
$("file").onchange = prepare;
$("what").onchange = prepare;
$("agree").onchange = ready;
$("connect").onclick = () => connect(pick, false);
$("demo").onclick = () => connect(async () => simUnit(), true);
window.addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

$("install").onclick = async () => {
  const chosen = $("what").value, which = NAMES[chosen];
  $("result").textContent = "";
  $("panel").hidden = true;
  busy = true; ready();
  let lock = null;
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not offered: carry on */ }
  try {
    await alone(() => Ave100.install(unit, file, (what, n, of) => {
      $("bar").max = of;
      $("bar").value = n;
      say(what === "erasing" ? `Erasing for ${which}. This can take over a minute. Do not touch anything.`
        : what === "writing" ? `Writing ${n} of ${of}, ${which}. Do not touch anything.` : `Sent: ${which}.`);
      if (what !== "sent") return;
      $("panel").hidden = chosen === "stock";      // the panel needs our firmware
      $("result").textContent = (demo ? "DEMO: " : "") +
        "Everything was sent and answered. The unit should restart by itself.\n" +
        "Check that it lights as usual and passes sound. Then check that update mode still comes up." +
        (chosen === "chord" ? "\nIt starts as it was last set, a sound card the first time. Switch it on holding D + A to " +
            "change between sound card and USB-MIDI port. If D + A changes nothing, the added part was not written." +
            "\nTo undo it, reload this page and install Audota's file as it is." : "");
    }));
  } catch (e) {
    stuck = !!e.erased;                     // the loader may hold half a message: a reload and a power cycle first
    say(`Stopped. Installing ${which}.`);
    $("result").textContent = (demo ? "DEMO: " : "") + failed(e);
  }
  await lock?.release().catch(() => {});
  unit = null; busy = false; ready();
};
ready();
