import type { ComponentChildren } from "preact";
import { Untested } from "jtx-panel-kit/app/Untested";
import type { Report } from "jtx-panel-kit/core/report";
import { CLAIMS } from "../claims.js";
import type { Model } from "../model.js";

declare const __BUILD__: string;
export const REPO = "jonnosan/ave100-midiplusplus", GH = `https://github.com/${REPO}`;
export const SOURCES = { firmware: `${GH}/tree/main/firmware`, page: GH, notes: "https://github.com/jonnosan/jtx-undocumented-midi-details/tree/main/ave-100" };
export const pageNow = `AVE-100 MIDI++ ${__BUILD__}`;
export const firmwareNow = (m: Model) => (m.linked ? `V1.2.0, our build ${m.build}${m.unit ? " (demo unit)" : ""}` : "no answer from a unit");
export const reportOf = (m: Model): Report => ({ repo: REPO, page: pageNow, firmware: firmwareNow(m) });
export const Out = ({ to, children }: { to: string; children: ComponentChildren }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;
export const Tag = ({ of }: { of: keyof typeof CLAIMS }) => <Untested of={CLAIMS[of]} />;
