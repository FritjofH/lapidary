export type KeyAction =
  | 'start' | 'keep' | 'merge' | 'combine' | 'odds' | 'remove' | 'next' | 'foe' | 'act' | 'left' | 'right' | 'up' | 'down'
  | 'ping' | 'raid' | 'turnLeft' | 'turnRight' | 'zoomIn' | 'zoomOut' | 'home' | 'book' | 'wish' | 'downgrade' | 'repair' | 'swap' | 'slate' | 'meter' | 'waveInfo' | 'help' | 'pause' | 'speed' | 'mute' | 'back';

/** One place for every key: the game reads `codes`, the settings page shows `label` and `text`. */
export const KEYS: { action: KeyAction; codes: string[]; char?: string; label: string; text: string }[] = [
  { action: 'left', codes: ['ArrowLeft'], label: '←', text: 'Move the board cursor' },
  { action: 'right', codes: ['ArrowRight'], label: '→', text: 'Move the board cursor' },
  { action: 'up', codes: ['ArrowUp'], label: '↑', text: 'Move the board cursor' },
  { action: 'down', codes: ['ArrowDown'], label: '↓', text: 'Move the board cursor' },
  { action: 'act', codes: ['Enter', 'NumpadEnter'], label: 'Enter', text: 'Place or select at the cursor' },
  { action: 'keep', codes: ['KeyK'], label: 'K', text: 'Keep the selected gem' },
  { action: 'merge', codes: ['KeyG'], label: 'G', text: 'Merge identical gems' },
  { action: 'combine', codes: ['KeyC'], label: 'C', text: 'Make a special tower' },
  { action: 'start', codes: ['Space'], label: 'Space', text: 'Start the wave' },
  { action: 'odds', codes: ['KeyU'], label: 'U', text: 'Upgrade the odds' },
  { action: 'remove', codes: ['Delete', 'Backspace'], label: 'Del', text: 'Remove the selected stone, or take back the last new gem' },
  { action: 'next', codes: ['KeyN'], label: 'N', text: 'Select the next tower' },
  { action: 'foe', codes: ['KeyJ'], label: 'J', text: 'Select the next creature' },
  { action: 'speed', codes: ['KeyF'], label: 'F', text: 'Change speed' },
  { action: 'pause', codes: ['KeyP'], label: 'P', text: 'Pause' },
  { action: 'wish', codes: ['KeyI'], label: 'I', text: 'Wish for a gem' },
  { action: 'downgrade', codes: ['KeyX'], label: 'X', text: 'Downgrade the selected new gem' },
  { action: 'slate', codes: ['KeyL'], label: 'L', text: 'Lay a slate, or move the selected one' },
  { action: 'swap', codes: ['KeyR'], label: 'R', text: 'Swap the selected tower with another' },
  { action: 'repair', codes: ['KeyV'], label: 'V', text: 'Repair the vault' },
  { action: 'meter', codes: ['KeyT'], label: 'T', text: 'Show or hide the damage meter' },
  { action: 'waveInfo', codes: ['KeyO'], label: 'O', text: 'Show or hide what the wave is like' },
  { action: 'book', codes: ['KeyB'], label: 'B', text: 'Recipe book' },
  { action: 'help', codes: ['KeyH', 'F1'], label: 'H', text: 'How to play' },
  { action: 'ping', codes: ['KeyY'], label: 'Y', text: 'Point something out to your team' },
  { action: 'raid', codes: ['KeyZ'], label: 'Z', text: 'Choose an attack in a race' },
  { action: 'turnLeft', codes: ['KeyQ'], label: 'Q', text: 'Turn the camera' },
  { action: 'turnRight', codes: ['KeyE'], label: 'E', text: 'Turn the camera' },
  { action: 'zoomIn', codes: [], char: '+', label: '+', text: 'Zoom' },
  { action: 'zoomOut', codes: [], char: '-', label: '−', text: 'Zoom' },
  { action: 'home', codes: ['Home', 'Digit0'], label: '0', text: 'Reset the camera' },
  { action: 'mute', codes: ['KeyM'], label: 'M', text: 'Mute' },
  { action: 'back', codes: ['Escape'], label: 'Esc', text: 'Deselect, or open the menu' },
];

const BY_CODE = new Map(KEYS.flatMap((k) => k.codes.map((code) => [code, k.action] as const)));
/** Signs sit on different physical keys per layout, so they are matched by character. */
const BY_CHAR = new Map(KEYS.flatMap((k) => (k.char ? [[k.char, k.action] as const] : [])));
export const actionFor = (code: string, char: string): KeyAction | null => BY_CHAR.get(char) ?? BY_CODE.get(code) ?? null;

const REPEATING = new Set<KeyAction>(['left', 'right', 'up', 'down', 'turnLeft', 'turnRight', 'zoomIn', 'zoomOut']);
export const repeats = (action: KeyAction) => REPEATING.has(action);

/** Held to move the camera. */
export const PAN_CODES: Record<string, readonly [number, number]> = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };

/** Rows for the settings page: keys that do the same thing share one. */
export function keyRows(): { keys: string[]; text: string }[] {
  const rows = new Map<string, string[]>();
  for (const k of KEYS) rows.set(k.text, [...(rows.get(k.text) ?? []), k.label]);
  return [
    { keys: ['Click'], text: 'Place a gem, or select a tower or creature' }, { keys: ['Drag'], text: 'Move the camera' },
    { keys: ['Right-drag'], text: 'Turn the camera' }, { keys: ['Wheel'], text: 'Zoom' },
    { keys: ['1–5'], text: 'Select a new gem' }, ...[...rows].map(([text, keys]) => ({ keys, text })), { keys: ['W', 'A', 'S', 'D'], text: 'Move the camera' },
  ];
}
