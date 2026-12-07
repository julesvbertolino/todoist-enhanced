/** The text colour that reads on `accent`: white, or dark on a light accent such as amber. */
export function inkOn(accent: string): '#fff' | '#202020' {
  const hex = accent.trim().replace('#', '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return '#fff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b) > .45 ? '#202020' : '#fff';
}

/** The accent in use right now, read from the page. */
export const currentAccent = (): string => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d1453b';
