import { describe, expect, it } from 'vitest';
import english from '../../CHANGELOG.md?raw';
import french from '../../CHANGELOG.fr.md?raw';
import { parseChangelog } from './changelog';
import { CHANGELOG_VISUALS, changelogVisual } from './changelogVisuals';

describe('changelog entry length', () => {
  it('keeps every entry to 350 characters, title included', () => {
    for (const [language, source] of [['en', english], ['fr', french]] as const) {
      for (const release of parseChangelog(source)) {
        for (const change of release.changes) expect(change.text.length, `${language} ${release.version} ${change.text.slice(0, 40)}`).toBeLessThanOrEqual(350);
      }
    }
  });
});

describe('editorial changelog illustrations', () => {
  it('keeps the existing 2.48 visuals on their own entries in both languages', () => {
    for (const [source, statusText, dateText, iconText] of [[english, 'Define your status', 'Filter your tasks by date', 'See which icons sync'], [french, 'Définissez votre statut', 'Filtrez vos tâches par date', 'Repérez les icônes synchronisées']] as const) {
      const release = parseChangelog(source).find((item) => item.version === '2.48.0')!;
      expect(changelogVisual(release.version, 0)).toBe('illustration:2.48.0-3');
      expect(release.changes[1].text).toContain(statusText);
      expect(changelogVisual(release.version, 1)).toBe('status248');
      expect(changelogVisual(release.version, 2)).toBe('illustration:2.48.0-0');
      expect(release.changes[3].text).toContain(dateText);
      expect(changelogVisual(release.version, 3)).toBe('illustration:2.48.0-1');
      expect(changelogVisual(release.version, 5)).toBe('illustration:2.48.0-6');
      expect(release.changes[5].text).toContain(source === english ? 'Fold the columns' : 'Repliez les colonnes');
      expect(changelogVisual(release.version, 6)).toBe('illustration:2.48.0-5');
      expect(release.changes[6].text).toContain(source === english ? 'Find and restore archived projects' : 'Retrouvez et restaurez les projets archivés');
      expect(release.changes[7].text).toContain(source === english ? 'A new look for your sidebar' : 'Un nouveau look pour votre barre latérale');
      expect(changelogVisual(release.version, 7)).toBe('illustration:2.48.0-7');
      expect(release.changes[8].text).toContain(iconText);
      expect(changelogVisual(release.version, 8)).toBe('illustration:2.48.0-2');
    }
  });
  it('keeps illustrated entries aligned with both source histories', () => {
    const en = parseChangelog(english), fr = parseChangelog(french);
    for (const key of Object.keys(CHANGELOG_VISUALS)) {
      const [version, index] = key.split(':');
      const source = en.find((release) => release.version === version)?.changes[Number(index)];
      expect(source, key).toBeDefined();
      expect(source?.kind, key).not.toBe('fix');
      const translated = fr.find((release) => release.version === version);
      if (translated) expect(translated.changes[Number(index)]?.kind, key).toBe(source?.kind);
    }
  });
  it('illustrates the sidebar filters and keeps unrelated corrections text-only', () => {
    expect(changelogVisual('2.2.0', 0)).toBe('illustration:2.2.0-0');
    expect(changelogVisual('2.2.0', 1)).toBe('illustration:2.2.0-1');
    expect(changelogVisual('2.9.0', 6)).toBeNull();
    expect(changelogVisual('2.9.0', 3)).toBeNull();
    expect(changelogVisual('2.6.0', 0)).toBeNull();
    expect(changelogVisual('99.0.0', 0)).toBeNull();
    expect(changelogVisual('2.0.0', 6)).toBe('illustration:2.0.0-6');
  });
});
