"""Tests of the installer against the simulated loader, in headless Chrome. No unit, nothing sent anywhere.

    python tests/installer.py [AVE_100.mr [updater-recording.pcap]]

With the maker's file: a whole install. With a USBPcap recording of the maker's updater too: the page must send the
same 64-byte reports (needs tshark).
"""
import base64
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parents[1] / "web" / "public" / "install"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" if sys.platform == "darwin" else r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TSHARK = r"C:\Program Files\Wireshark\tshark.exe"

CASES = r"""
const results = [];
const check = (name, ok, more = "") => results.push(`${ok ? "PASS" : "FAIL"} ${name} ${more}`);
const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
async function fails(name, promise, pattern, erased) {
  try { await promise; check(name, false, "(did not fail)"); }
  catch (e) { check(name, pattern.test(e.message) && !!e.erased === erased, e.message); }
}
(async () => {
  const A = Ave100;
  check("version request as the updater's", [...A.frame([0, 0])].join() === "170,85,2,0,0,0,18,151");
  await fails("another device", A.connect(simUnit({ name: "GE150" })), /not an AVE-100/, false);
  await fails("normal mode", A.connect(simUnit({ mode: "A" })), /not in update mode/, false);
  await fails("a wrong file", A.install(simUnit(), new Uint8Array(1000)), /not Audota/, false);
  await fails("an unknown loader", A.connect(simUnit({ version: "B1.1.0" })), /never seen/, false);
  const two = [512, 8192].map((n) => ({ collections: [{ outputReports: [{ items: [{ reportSize: 8, reportCount: n / 8 }] }] }] }));
  check("the 64-byte channel is chosen", A.choose([two[1], two[0]]) === two[0] && !A.choose([two[1]]));
  // the WebHID transport against a stand-in device
  let heard;
  const sent = [], device = { addEventListener: (_, f) => { heard = f; }, sendReport: async (id, r) => sent.push([id, r]) };
  const hid = A.hidTransport(device);
  await hid.send(new Uint8Array(64));
  const view = new DataView(Uint8Array.from([9, 9, 3, 1, 2, 3]).buffer, 2);
  setTimeout(() => heard({ data: view }), 100);
  const got = await hid.receive(1000);
  check("transport: report id 0, the view's own bytes", sent[0][0] === 0 && [...got].join() === "3,1,2,3");
  check("transport: a quiet unit gives nothing", (await hid.receive(100)) === null && hid.pending() === 0);
  setTimeout(() => hid.unplugged(), 100);
  await fails("transport: unplugged while waiting", hid.receive(80000), /unplugged/, false);
  await fails("transport: unplugged, then send", hid.send(new Uint8Array(64)), /unplugged/, false);
  if (MR) {
    const mr = bytes(MR);
    let u = simUnit();
    await A.connect(u);
    await A.install(u, mr);
    check("whole install", u.log.finished && u.log.image.length === A.BLOCK * A.BLOCKS &&
          u.log.image.every((v, i) => v === mr[A.HEADER + i]));
    if (THEIRS) {
      const hex = (r) => [...r.slice(0, 1 + r[0])].map((b) => b.toString(16).padStart(2, "0")).join("");
      const ours = u.log.reports.map(hex);
      const theirs = THEIRS.map((h) => hex(bytes(h)));
      const at = ours.findIndex((r, i) => r !== theirs[i]);
      check("same reports as the maker's updater", at < 0 && ours.length === theirs.length,
            `(ours ${ours.length}, theirs ${theirs.length}, first difference ${at})`);
    }
    const chord = await A.chordFile(mr);
    const top = new DataView(chord.buffer);
    check("our file: the expected one, 8 KB longer than stock, its header's lengths right",
          (await A.checkFile(chord)) === "chord" && chord.length === A.HEADER + A.BLOCK * A.CHORD_BLOCKS &&
          top.getUint32(0x8d, true) === chord.length && top.getUint32(0x91, true) === chord.length - A.HEADER,
          `(${chord.length} bytes)`);
    await fails("our changes only to the stock file", A.chordFile(chord), /own file only/, false);
    u = simUnit();
    await A.connect(u);
    await A.install(u, chord);
    check("MIDI-chord file installs, blocks 0 to 926 in order",
          u.log.finished && u.log.image.every((v, i) => v === chord[A.HEADER + i]) &&
          u.log.blocks.length === A.CHORD_BLOCKS && u.log.blocks.every((n, i) => n === i));
    u = simUnit({ silentAt: 926 });
    await A.connect(u);
    await fails("its last block unanswered", A.install(u, chord), /after 926 of 927 blocks: no answer/, true);
    check("its last block unanswered: no finish", !u.log.finished);
    const spoilt = chord.slice(); spoilt[chord.length - 100] ^= 1;
    await fails("a changed longer file is refused", A.install(simUnit(), spoilt), /not Audota/, false);
    await fails("a longer file that is not ours", A.install(simUnit(), new Uint8Array(chord.length)), /not Audota/, false);
    const block = (address, size = A.BLOCK) =>
      [4, address & 255, (address >>> 8) & 255, (address >>> 16) & 255, (address >>> 24) & 255, ...new Array(size).fill(0)];
    const refused = (p, n) => { try { A.inside(p, n); return false; } catch (e) { return /outside the image/.test(e.message); } };
    const n = A.CHORD_BLOCKS;
    check("first and last block pass", !refused(block(A.ADDRESS), n) && !refused(block(A.ADDRESS + n - 1), n));
    check("every other block number is refused",
          [A.ADDRESS - 1, A.ADDRESS + n, 0x200, 0x800000, 0x80007f, 0, 0xffffffff, A.ADDRESS + 0x800000]
            .every((a) => refused(block(a), n)));
    check("so are part blocks, too many blocks and no count",
          refused(block(A.ADDRESS, 511), n) && refused(block(A.ADDRESS, 513), n) &&
          refused(block(A.ADDRESS), 2000) && refused(block(A.ADDRESS), undefined));
    const spoiled = mr.slice(); spoiled[5000] ^= 1;
    u = simUnit();
    await fails("one byte changed is refused", A.install(u, spoiled), /not Audota/, false);
    check("and nothing was sent", u.log.reports.length === 0);
    for (const [name, fault, pattern, sent] of [
      ["no answer to start", { silentStart: true }, /after 0 of 911 blocks: no answer/, 0],
      ["a block unanswered", { silentAt: 10 }, /after 10 of 911 blocks: no answer/, 11],
      ["a block refused", { nakAt: 0 }, /after 0 of 911 blocks: the unit answered 5 0/, 1],
      ["a bad CRC", { badCrcAt: 910 }, /after 910 of 911 blocks: .*bad CRC/, 911],
      ["an answer twice", { twiceAt: 0 }, /after 1 of 911 blocks: .*not asked for/, 1],
      ["the last answer twice", { twiceAt: 910 }, /after 911 of 911 blocks: .*not asked for/, 911],
      ["sending stalls", { stallAt: 3 }, /after 3 of 911 blocks: sending stalled/, 3],
      ["the finish cannot be sent", { noFinish: true }, /after 911 of 911 blocks: the device went away/, 911]]) {
      u = simUnit(fault);
      await A.connect(u);
      await fails(name, A.install(u, mr), pattern, true);
      check(`${name}: no finish, nothing resent`, !u.log.finished && u.log.image.length === sent * A.BLOCK);
    }
  }
  if (!MR) results.push("SKIPPED every install case: give AVE_100.mr");
  document.getElementById("out").textContent = results.join("\n") + "\nDONE";
})().catch((e) => { document.getElementById("out").textContent = results.join("\n") + "\nFAIL " + e.stack + "\nDONE"; });
"""


PAGE = r"""
(async () => {
  const out = [], $$ = (id) => document.getElementById(id);
  const until = async (f) => { for (let i = 0; i < 2000 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); };
  const check = (name, ok) => out.push(`${ok ? "PASS" : "FAIL"} page: ${name} | ${$$("status").textContent}`);
  const done = () => $$("result").textContent;
  check("install starts disabled", $$("install").disabled);
  $$("demo").click(); await until(() => /^DEMO: Unit found/.test($$("status").textContent));
  check("demo unit connects", $$("install").disabled);
  if (MR) {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(MR), (c) => c.charCodeAt(0))], "AVE_100.mr"));
    $$("file").files = dt.files; $$("file").onchange();
    await until(() => /File checked/.test($$("status").textContent));
    check("still needs the box ticked", $$("install").disabled);
    $$("agree").checked = true; $$("agree").onchange();
    check("then it is offered", !$$("install").disabled);
    $$("install").click(); await until(done);
    check("demo install finishes", /^DEMO: Everything was sent/.test(done()) && $$("install").disabled);
    check("our firmware: whole bar, says how to use and undo", $$("bar").max === 927 && $$("bar").value === 927 &&
          /D \+ A/.test(done()) && /as it is/.test(done()));
    $$("demo").click(); await until(() => /Unit found/.test($$("status").textContent));
    $$("agree").checked = true; $$("what").value = "stock"; $$("what").onchange();
    check("changing what to install withdraws consent", !$$("agree").checked && $$("install").disabled);
    await until(() => /unchanged/.test($$("status").textContent));
    check("going back is named on the button", /Audota's file as it is/.test($$("install").textContent));
    $$("agree").checked = true; $$("agree").onchange(); $$("result").textContent = "";
    $$("install").click(); await until(done);
    check("going back finishes with the stock blocks", $$("bar").max === 911 && /^DEMO: Everything was sent/.test(done()) &&
          !/D \+ A/.test(done()));
    $$("what").value = "chord"; $$("what").onchange(); await until(() => /our changes added/.test($$("status").textContent));
    const make = simUnit;
    window.simUnit = () => make({ silentAt: 3 });
    $$("demo").click(); await until(() => /Unit found/.test($$("status").textContent));
    $$("agree").checked = true; $$("agree").onchange(); $$("result").textContent = "";
    $$("install").click(); await until(done);
    check("a failure shows the way back and locks the page", /as it is, and install again/.test(done()) &&
          ["file", "what", "connect", "demo", "install"].every((id) => $$(id).disabled));
    check("a failed install of ours says how to tell it was cut short",
          (stuck = false, $$("what").value = "chord", /holding D \+ A/.test(failed({ erased: true, message: "x" }))) &&
          /cut short/.test(failed({ erased: true, message: "x" })) &&
          /Anti-Feedback \+ Recorder/.test(failed({ erased: true, message: "x" })));
  }
  const pre = document.createElement("pre"); pre.id = "page"; pre.textContent = out.join("\n") + "\nEND";
  document.body.append(pre);
})();
"""


def their_reports(capture):
    out = subprocess.run([TSHARK, "-r", capture, "-Y",
                          "(usbhid.data || usb.capdata) && usb.endpoint_address.direction == 0",
                          "-T", "fields", "-e", "usbhid.data", "-e", "usb.capdata"],
                         capture_output=True, text=True, check=True).stdout.split()
    return [base64.b64encode(bytes.fromhex(h)).decode() for h in out if len(h) == 128]


def main(args):
    mr = base64.b64encode(pathlib.Path(args[0]).read_bytes()).decode() if args else None
    theirs = their_reports(args[1]) if len(args) > 1 else None
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        t = pathlib.Path(tmp)
        for f in ("loader.js", "sim.js", "usbmidi-chord-patch.js"):
            shutil.copy(HERE / f, t / f)
        (t / "cases.js").write_text(f"const MR = {json.dumps(mr)}, THEIRS = {json.dumps(theirs)};\n{CASES}",
                                    encoding="utf-8")
        (t / "test.html").write_text(
            '<!doctype html><meta charset="utf-8"><pre id="out">did not run</pre>'
            '<script src="usbmidi-chord-patch.js"></script>'
            '<script src="loader.js"></script><script src="sim.js"></script>'
            '<script src="cases.js"></script>',
            encoding="utf-8")
        dom = subprocess.run([CHROME, "--headless", "--disable-gpu", f"--user-data-dir={t / 'profile'}",
                              "--virtual-time-budget=60000", "--dump-dom", (t / "test.html").as_uri()],
                             capture_output=True, text=True, encoding="utf-8", timeout=180).stdout
        for f in ("page.js",):
            shutil.copy(HERE / f, t / f)
        (t / "drive.js").write_text(f"const MR = {json.dumps(mr)};\n{PAGE}", encoding="utf-8")
        html = (HERE / "index.html").read_text(encoding="utf-8")
        html = re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>', "", html)     # file: has no 'self'
        (t / "page.html").write_text(html.replace("</body>", '<script src="drive.js"></script></body>'), encoding="utf-8")
        dom2 = subprocess.run([CHROME, "--headless", "--disable-gpu", f"--user-data-dir={t / 'profile2'}",
                               "--virtual-time-budget=60000", "--dump-dom", (t / "page.html").as_uri()],
                              capture_output=True, text=True, encoding="utf-8", timeout=180).stdout
    reports = []
    for text, name, end in ((dom, "out", "DONE"), (dom2, "page", "END")):
        found = re.search(rf'<pre id="{name}">(.*?)</pre>', text, re.S)
        reports.append(found[1] if found else f"FAIL {name}: did not run")
        print(reports[-1])
        if not reports[-1].endswith(end):
            reports.append("FAIL")
    if "FAIL" in "".join(reports):
        return 1
    return 0 if args else 2                                                   # 2: the installs were not tested


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
