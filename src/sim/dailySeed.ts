/** FNV-1a: every date gives a seed of its own, the same one for everybody. */
export const dailySeed = (date: string) => [...`lapidary ${date}`].reduce((hash, c) => Math.imul(hash ^ c.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5);
