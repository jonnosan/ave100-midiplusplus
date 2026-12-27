"""Goes through the built page as a visitor would, in Chrome, on the demo unit: npm run build, then

    uv run --no-project --with playwright python tests/browser.py [AVE_100.mr] [--shots FOLDER]
"""
import functools
import http.server
import pathlib
import sys
import threading
import time

from playwright.sync_api import Error, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
args = sys.argv[1:]
SHOTS = pathlib.Path(args.pop(args.index("--shots") + 1)) if "--shots" in args else None
args = [a for a in args if a != "--shots"]
MR = args[0] if args else None
fails = []


def check(ok, what):
    print("ok  " if ok else "FAIL", what, flush=True)
    if not ok:
        fails.append(what)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def walk(page, url, size):
    def until(js, what, s=30):
        end = time.time() + s
        while time.time() < end:
            try:
                if page.evaluate(js):
                    return check(True, f"{size} {what}")
            except Error:  # on its way to another address
                pass
            page.wait_for_timeout(50)
        check(False, f"{size} {what}")

    def says(sel, words, what=None, s=30):
        until(f"(document.querySelector({sel!r})?.innerText ?? '').includes({words!r})", what or f"{sel} says {words!r}", s)

    def tab(name):
        page.click(f"#tab-{name}")
        page.wait_for_timeout(120)
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{size} {name}: nothing sticks out sideways")
        check(page.locator("footer a[href*='issues/new']").is_visible() and page.locator("footer a[href$='/tree/main/firmware']").is_visible(), f"{size} {name}: report a bug, the firmware's source")

    def shot(name):
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=SHOTS / f"{size}-{name}.png", full_page=True)

    page.goto(url)
    check(page.locator("#card-demo").is_visible() and page.locator("#card-mine").is_visible() and page.locator("#card-stock").is_visible(), f"{size} three ways in")
    shot("0-start")
    for name in ("play", "guide"):
        tab(name)
        check(page.locator("#play-demo").is_visible(), f"{size} {name} without a unit leads to one")
    # the demo unit
    tab("start")
    page.click("#demo")
    says("#status", "our build 5", "the demo unit answers")
    until("document.querySelectorAll('.panel .control').length > 10", "the panel is drawn")
    page.wait_for_timeout(400)
    shot("1-play")
    was = page.locator("#s-reverb").input_value()
    page.evaluate("Math.random = () => 0.9")  # its new place is by chance: not where it is already
    page.click("#byhand")
    until(f"document.querySelector('#s-reverb').value !== {was!r}", "a knob turned on the unit is seen")
    page.locator("#s-tune").focus()
    page.keyboard.press("Home")
    says(".reading", "Auto-Tune off", "a slider moves the unit's knob")
    page.locator(".panel [aria-label^='HARMONY' i]").first.focus()
    page.keyboard.press("End")
    until("document.querySelector('#s-harmony').value >= 4050", "and so does the drawn one")
    page.select_option("#channel", "3")
    page.click("#savechannel")
    says("#status", "channel 3", "the channel is saved in the unit")
    with page.expect_download() as d:
        page.click("#save")
    saved = pathlib.Path(d.value.path()).read_bytes()
    page.locator("#s-harmony").focus()
    page.keyboard.press("Home")
    page.wait_for_timeout(300)
    page.set_input_files("#load", {"name": "x.json", "mimeType": "application/json", "buffer": saved})
    until("document.querySelector('#s-harmony').value >= 4050", "a settings file puts it back")
    says("#message", "Sent.", "and says when all of it has gone")
    tab("guide")
    check(page.locator("#strip .mini").evaluate("e => e.inert"), f"{size} on another tab a small panel follows, and can't be pressed")
    page.click("#guide-on")
    says("#view", "Guide is on")
    page.keyboard.down("KeyD")
    until("document.querySelector('.keys [aria-pressed=true]')", "a computer key plays")
    shot("2-guide")
    page.keyboard.up("KeyD")
    until("!document.querySelector('.keys [aria-pressed=true]')", "and lets go")
    page.click("#show-panel")
    check(page.locator("aside .panel").count() == 1 and page.locator("#strip").count() == 0, f"{size} and leads to the whole one")
    tab("log")
    log = page.locator(".log").inner_text()
    check("unknown" not in log.lower() and len(log) > 200, f"{size} the log has every message in words")
    shot("3-log")
    # the firmware steps
    tab("firmware")
    page.click("#fw-demo")
    shut = lambda: page.locator("#next").is_disabled()  # noqa: E731

    def to_find(again=False):
        page.click("#next")
        check(shut(), f"{size} not before the risks are read")
        page.check("#risk")
        page.click("#next")
        page.check("#own")
        page.click("#next")
        check(again or shut(), f"{size} nor without the file")
        page.click("#fw-file")
        says("#step", "The files are ready")
        page.click("#next")
        check(shut(), f"{size} nor before the unit is found")

    def send():
        page.click("#fw-find")
        says("#fw-found", "in update mode")
        page.click("#next")
        page.click("#send")

    shot("4-choose")
    to_find()
    page.check("#fw-accident")
    send()
    says("#fw-failed", "It stopped after 400 of 927 blocks", "a pulled cable is said, with what to do")
    shot("5-broken")
    page.click("#fw-again")
    send()
    says("#send-state", "Clearing", "clearing is said first")
    tab("help")
    says("#busy-flash", "Don't touch", "on another tab in the middle of it: said there too")
    tab("firmware")
    check(page.locator("#back").is_disabled() and page.locator("#fw-demo").is_disabled(), f"{size} nothing leads away from it")
    says("#send-state", "confirmed every block", "done again, it is finished", 60)
    page.click("#next")
    shot("6-check")
    page.click("#fw-connect")
    says("#status", "our build 5", "and it can be connected to")
    tab("firmware")
    page.click(".steps > li:first-child .head")
    page.check("#way-off")
    to_find(again=True)  # the files are still there
    send()
    says("#send-state", "confirmed every block", "and back again", 60)
    page.click("#next")
    says("#fw-back", "sound card only", "what it does then")
    if MR:
        page.get_by_role("button", name="My AVE-100").click()
        page.click("#next"), page.check("#risk"), page.click("#next"), page.check("#own"), page.click("#next")
        page.set_input_files("#maker", {"name": "AVE_100.mr", "mimeType": "application/octet-stream", "buffer": b"no"})
        says("#fw-said", "not Audota's", "a wrong file is refused")
        page.set_input_files("#maker", MR)
        says("#fw-said", "the right file", "Audota's file is taken, and ours made from it")
        page.click("#next")
        page.evaluate("navigator.hid.requestDevice = async () => []")
        page.click("#fw-find")
        says("#fw-said", "No unit was chosen", "no unit there: said")
        check(page.locator("#status").inner_text() == "Not connected", f"{size} looking for a real unit lets the demo unit go")
        page.click("#hdr-demo")
        tab("firmware")
    tab("help")
    check(page.locator("table.claims").is_visible(), f"{size} Help says what was tried")
    shot("7-help")
    # Back goes to the tab before; the old installer's address leads here
    page.go_back()
    until("document.querySelector('#tab-firmware').ariaSelected === 'true'", "Back goes to the tab before")
    page.locator("#tab-firmware").focus()
    page.keyboard.press("ArrowRight")
    until("document.activeElement.id === 'tab-log'", "arrow keys move between the tabs")
    page.click("#disconnect")
    says("#status", "Not connected")
    page.goto(f"{url}install/")
    until("location.hash === '#firmware' && document.querySelector('#fw-demo')", "the old installer's address leads to the steps")
    page.goto("about:blank")
    page.goto(f"{url}#install")
    until("document.querySelector('#fw-demo')", "and so does its old tab's")


def silent(context, url):
    """A unit that is a sound card: its port is there and nothing answers. And a second tab."""
    context.add_init_script("""(() => { const port = (id, type) => ({ id, name: 'AVE-100', type, state: 'connected', addEventListener() {}, removeEventListener() {}, open: async () => {}, close: async () => {}, send() {} });
      const access = { inputs: new Map([['i', port('i', 'input')]]), outputs: new Map([['o', port('o', 'output')]]), addEventListener() {}, removeEventListener() {} };
      Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access }); })()""")
    a, b = context.new_page(), context.new_page()
    for p in (a, b):
        p.goto(url)
        p.click("#mine")
    a.wait_for_selector("#trouble")
    check("hold D + A" in a.locator("#trouble").inner_text(), "a unit that doesn't answer: what to try, the sound card first")
    b.wait_for_selector("#unit-elsewhere")
    check(b.locator("#take-over").is_visible(), "a second tab says so, and can take the unit over")
    b.click("#take-over")
    b.wait_for_selector("#trouble")
    a.wait_for_selector("#play-demo, #demo")
    check("taken" in a.locator("#message").inner_text(), "and the first one says that it has gone")


def writing(context, url):
    """Another tab is sending firmware to a real unit: this one doesn't connect, and says nothing that ends in the power being cut."""
    other, page = context.new_page(), context.new_page()
    other.goto(url)
    other.evaluate("void navigator.locks.request('ave100:send', () => new Promise(() => {}))")
    page.goto(url)
    page.wait_for_selector("#other-tab")
    check(page.locator("#hdr-mine").is_disabled() and page.locator("#mine").is_disabled(), "while another tab writes, nothing here connects")
    page.click("#tab-firmware")
    check(page.locator("#wait").count() == 1 and page.locator("#fw-demo").count() == 0, "and the steps wait, those for practising too")
    other.close()
    page.wait_for_selector("#fw-demo", timeout=5000)
    check(page.locator("#other-tab").count() == 0 and page.locator("#hdr-mine").is_enabled(), "they come back when it has ended")


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT / "dist"))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url, errors = f"http://127.0.0.1:{server.server_port}/", []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome")
        for w, h in ((1280, 800), (390, 780)):
            page = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True).new_page()
            page.on("console", lambda m: m.type == "error" and errors.append(m.text))
            page.on("pageerror", lambda e: errors.append(str(e)))
            walk(page, url, w)
        silent(browser.new_context(), url)
        writing(browser.new_context(), url)
        browser.close()
    check(not errors, f"no errors in the console {errors[:4]}")
    print("browser: FAILED" if fails else "browser: ok")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
