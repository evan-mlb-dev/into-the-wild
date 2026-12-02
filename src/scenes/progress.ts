import { REGION_ORDER, type RegionId } from '../engine';

/**
 * Progress kept between runs and sessions (browser storage): the regions unlocked so far.
 * Kanto is always open; beating a region's legendary unlocks the next one.
 */
const KEY = 'into-the-wild:progress';

interface Progress {
  readonly unlocked: readonly RegionId[];
}

function load(): Progress {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const data = raw ? (JSON.parse(raw) as Partial<Progress>) : {};
    const unlocked = (data.unlocked ?? []).filter((r): r is RegionId => REGION_ORDER.includes(r as RegionId));
    return { unlocked: unlocked.includes('kanto') ? unlocked : ['kanto', ...unlocked] };
  } catch {
    return { unlocked: ['kanto'] };
  }
}

export const unlockedRegions = (): readonly RegionId[] => REGION_ORDER.filter((r) => load().unlocked.includes(r));

export function unlockRegion(region: RegionId): void {
  const unlocked = load().unlocked;
  if (unlocked.includes(region)) return;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ unlocked: [...unlocked, region] }));
  } catch {
    // Storage unavailable (private mode...): the unlock lasts for this session only.
  }
}
