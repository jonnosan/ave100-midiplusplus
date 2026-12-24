/** What has been tried on a real AVE-100 through this page, from its public address. Nothing yet: the page is new. The demo
 *  unit doesn't count, and neither do the test scripts that tried the firmware itself. */
export const TRIED: Record<string, boolean> = {
  connect: false, panel: false, sound: false, guide: false, chords: false, sync: false, channel: false, settings: false,
  install: false, back: false, recovery: false,
};
export function Tag({ of }: { of: string }) {
  if (!(of in TRIED)) throw new RangeError(of);
  return TRIED[of] ? null : <span class="tag" title="Nobody has tried this on a real AVE-100 through this page.">untested</span>;
}
