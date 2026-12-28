/** A fixed "random" number from 0 to 1 for looks only, so the scene is the same every time. */
export const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
