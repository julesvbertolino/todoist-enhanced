/** Shared ordering for the palette and the complete results page. */
export const foldSearch = (text: string): string =>
  text.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function searchRank(query: string, name: string, ...others: string[]): number {
  return rankFolded(foldSearch(query), name, ...others);
}

export function rankFolded(q: string, name: string, ...others: string[]): number {
  if (!q) return -1;
  const text = foldSearch(name);
  if (text === q) return 0;
  if (text.startsWith(q)) return 1;
  if (text.includes(q)) {
    if (text.split(/[\s/_-]+/).some((word) => word.startsWith(q))) return 2;
    return 3;
  }
  return others.some((other) => other && foldSearch(other).includes(q)) ? 4 : -1;
}
/** Case- and accent-insensitive text used by picker filters. */
export const searchText = (value: string): string =>
  value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const matchesSearch = (value: string, query: string): boolean =>
  searchText(value).includes(searchText(query.trim()));
