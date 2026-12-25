import { useEffect, useReducer, useState } from "preact/hooks";
import { hex } from "../../../kit/core/log.js";
import { type Model, VERSION } from "../model.js";
import { reportUrl } from "../report.js";

export const firmwareNow = (m: Model) => (m.linked ? `V1.2.0, our build ${m.build}${m.unit ? " (demo unit)" : ""}` : "no answer");
/** Opens a new issue with what is connected now in it. */
export const BugReport = ({ m }: { m: Model }) => <a class="report" href={reportUrl(`AVE-100 MIDI++, ${VERSION}`, firmwareNow(m))} target="_blank" rel="noopener">Report a bug</a>;

const clock = (t: number) => new Date(t).toTimeString().slice(0, 8) + "." + String(t % 1000).padStart(3, "0");
export function LogView({ m }: { m: Model }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const [polls, setPolls] = useState(m.log.all);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const off = m.log.subscribe(() => again(0));
    const t = setInterval(() => again(0), 500);
    return () => (off(), clearInterval(t));
  }, [m]);
  const all = m.log.entries.filter((e) => polls || !e.poll).slice(-150);
  const copy = async () => {
    const head = `AVE-100 MIDI++, ${VERSION}\nfirmware: ${firmwareNow(m)}\n${navigator.userAgent}\n\n`;
    const text = head + all.map((e) => `${clock(e.time)} ${e.dir === "out" ? "to unit  " : "from unit"} ${hex(e)}  ${e.text}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied");
    } catch {
      setCopied("The browser did not allow copying");
    }
    setTimeout(() => setCopied(""), 2500);
  };
  return (
    <>
      <h2>What goes over the cable</h2>
      <div class="row">
        <label class="check"><input id="polls" type="checkbox" checked={polls} onChange={(e) => setPolls((m.log.all = e.currentTarget.checked))} /> Show the regular reading too</label>
        <button onClick={() => m.log.clear()}>Clear</button>
        <button onClick={() => void copy()}>Copy</button>
        <BugReport m={m} />
        <span class="muted" role="status">{copied}</span>
      </div>
      <p class="muted">Regular reading of lights and positions: <b>{m.log.pollCount.toLocaleString("en")}</b> messages{polls ? ", listed from now on" : ", counted but not listed"}.</p>
      {all.length === 0 ? <p>Nothing yet. Connect a unit, turn a knob, and look here again.</p> : (
        <ol class="log">
          {[...all].reverse().map((e) => (
            <li key={e.n} class={e.dir}>
              <time>{clock(e.time)}</time><b>{e.dir === "out" ? "→" : "←"}</b><span>{e.text}</span><code>{hex(e, 26)}</code>
            </li>
          ))}
        </ol>
      )}
      <p class="muted">→ to the unit, ← from the unit, newest first. Of a message over 80 bytes the start and the size are kept. The oldest lines go when the log is full.</p>
    </>
  );
}
