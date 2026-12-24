/** What has been tried on a real AVE-100 through this page, from its public address. 24 Dec 2026, one unit: everything, including recovery from a cut-off install. The demo
 *  unit doesn't count, and neither do the test scripts that tried the firmware itself. */
export const TRIED: Record<string, boolean> = {
  connect: true, panel: true, sound: true, guide: true, chords: true, sync: true, channel: true, settings: true,
  install: true, back: true, recovery: true,
};
export function Tag({ of }: { of: string }) {
  if (!(of in TRIED)) throw new RangeError(of);
  return TRIED[of] ? null : <span class="tag" title="Nobody has tried this on a real AVE-100 through this page.">untested</span>;
}
