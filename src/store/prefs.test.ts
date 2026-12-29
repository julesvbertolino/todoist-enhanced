import { describe, expect, it } from 'vitest';
import {
  defaultPreferences, hydratePreferences, mergeSynced, readSettingsComment, SETTINGS_COMMENT_MARKER,
  settingsCommentContent, settingsCommentMatches, syncedPreferences, viewPrefs, type Preferences,
} from './prefs';
import { defaultViewPrefs } from '@/domain/types';

function prefs(overrides: Partial<Preferences> = {}): Preferences {
  return { ...defaultPreferences('en'), ...overrides };
}

const boardProject = {
  ...defaultViewPrefs('project:site'),
  mode: 'board' as const,
};

describe('syncedPreferences', () => {
  it('leaves out what belongs to this window', () => {
    const synced = syncedPreferences(prefs({ sidebarCollapsed: true }));
    expect(synced).not.toHaveProperty('sidebarCollapsed');
  });

  it("shares a project's display and the other pages' too, so a sort survives signing out", () => {
    const tag = { ...defaultViewPrefs('label:work'), sort: 'alphabetical' as const };
    const synced = syncedPreferences(prefs({
      views: { 'project:site': boardProject, 'label:work': tag },
    }));
    expect(Object.keys(synced.views).sort()).toEqual(['label:work', 'project:site']);
    expect(synced.views['label:work']).toMatchObject({ sort: 'alphabetical' });
    expect(synced.views['label:work']).not.toHaveProperty('filters');
    const back = mergeSynced(prefs(), JSON.parse(JSON.stringify(synced)), 'en');
    expect(back.views['label:work'].sort).toBe('alphabetical');
    expect(synced.views['project:site']).toMatchObject({ mode: 'board' });
    expect(synced.views['project:site']).not.toHaveProperty('filters');
  });

  it('writes the same text whatever order the views were added in', () => {
    const a = { 'project:a': defaultViewPrefs('project:a'), 'project:b': defaultViewPrefs('project:b') };
    const b = { 'project:b': a['project:b'], 'project:a': a['project:a'] };
    expect(JSON.stringify(syncedPreferences(prefs({ views: a }))))
      .toBe(JSON.stringify(syncedPreferences(prefs({ views: b }))));
  });
});

describe('the settings comment', () => {
  it('reads back what it wrote, stamped', () => {
    const content = settingsCommentContent(prefs({ theme: 'dark' }), 1234);
    expect(content.startsWith(SETTINGS_COMMENT_MARKER)).toBe(true);
    expect(readSettingsComment(content)).toMatchObject({ theme: 'dark', savedAt: 1234 });
  });

  it("ignores a comment that is not the app's", () => {
    expect(readSettingsComment('Buy milk')).toBeNull();
    expect(readSettingsComment(`${SETTINGS_COMMENT_MARKER}\n\nnot json`)).toBeNull();
  });

  it('matches the same settings whatever the stamp', () => {
    const current = prefs({ theme: 'dark' });
    expect(settingsCommentMatches(settingsCommentContent(current, 1), current)).toBe(true);
    expect(settingsCommentMatches(settingsCommentContent(current, 1), prefs({ theme: 'light' })))
      .toBe(false);
  });
});

describe('settings removed in 2.48: density and task metadata (#716)', () => {
  /* An older version on another device still writes them. Dropping them here
     would make the two versions rewrite the comment in turn, for ever. */
  it('reads an account that saved them, and finds nothing to rewrite', () => {
    const stored = { ...syncedPreferences(prefs()), density: 'compact', taskChips: 'inherited' };
    const comment = `${SETTINGS_COMMENT_MARKER}\n\n${JSON.stringify({ ...stored, savedAt: 1 })}`;
    const merged = mergeSynced(prefs(), readSettingsComment(comment)!, 'en');
    expect(settingsCommentMatches(comment, merged)).toBe(true);
  });
});

describe('mergeSynced', () => {
  it('takes the account settings and keeps what belongs to this device', () => {
    const local = prefs({ sidebarCollapsed: true, theme: 'light' });
    const merged = mergeSynced(local, { theme: 'dark', savedAt: 1 }, 'en');
    expect(merged.theme).toBe('dark');
    expect(merged.sidebarCollapsed).toBe(true);
  });

  it("lays a project's shared display over this device's filters", () => {
    const mine = defaultViewPrefs('project:site');
    const local = prefs({ views: { 'project:site': mine, week: defaultViewPrefs('week') } });
    const merged = mergeSynced(local, {
      views: {
        'project:site': {
          mode: 'board', group: mine.group, sort: mine.sort, showSubtasks: false, showCompleted: true,
        },
      },
    }, 'en');
    expect(merged.views['project:site'].mode).toBe('board');
    expect(merged.views['project:site'].filters.showSubtasks).toBe(false);
    expect(merged.views['project:site'].filters.showCompleted).toBe(true);
    expect(merged.views.week).toEqual(local.views.week);
  });
});

describe('a layout that no longer exists', () => {
  it('reads a stored Timeline as the list, locally and from the account', () => {
    const stored = { ...defaultViewPrefs('project:site'), mode: 'timeline' } as unknown as ReturnType<typeof defaultViewPrefs>;
    expect(viewPrefs(prefs({ views: { 'project:site': stored } }), 'project:site').mode).toBe('list');
    const merged = mergeSynced(prefs(), {
      views: { 'project:site': { mode: 'timeline', group: 'none', sort: stored.sort, showSubtasks: true, showCompleted: false } as never },
    }, 'en');
    expect(viewPrefs(merged, 'project:site').mode).toBe('list');
  });
});

describe('the completion sound (#282)', () => {
  it('starts on none, and keeps a chosen sound', () => {
    expect(defaultPreferences('en').completionSoundChoice).toBe('none');
    expect(hydratePreferences({}, 'en').completionSoundChoice).toBe('none');
    expect(hydratePreferences({ completionSoundChoice: 'glass' }, 'en').completionSoundChoice).toBe('glass');
  });

  it('ignores a sound that no longer exists', () => {
    expect(hydratePreferences({ completionSoundChoice: 'tuba' }, 'en').completionSoundChoice).toBe('none');
  });
});

describe('the Gathering dust settings (#161)', () => {
  it('start on, at three months', () => {
    expect(defaultPreferences('en')).toMatchObject({ showDustGroup: true, dustAfterMonths: 3 });
  });

  it('travel with the account', () => {
    const synced = syncedPreferences(prefs({ showDustGroup: false, dustAfterMonths: 6 }));
    expect(synced).toMatchObject({ showDustGroup: false, dustAfterMonths: 6 });
    const merged = mergeSynced(prefs(), synced, 'en');
    expect(merged).toMatchObject({ showDustGroup: false, dustAfterMonths: 6 });
  });

  it.each([1, 2, 3, 6, 12])('accept %i months', (months) => {
    expect(hydratePreferences({ dustAfterMonths: months }, 'en').dustAfterMonths).toBe(months);
  });

  it.each([0, 4, 24, -3, 2.5, '3', null, 'soon'])('reject %j and read the default', (value) => {
    expect(hydratePreferences({ dustAfterMonths: value }, 'en').dustAfterMonths).toBe(3);
  });

  it('read an older settings comment, which has neither, as the defaults', () => {
    const content = settingsCommentContent(prefs());
    const stored = JSON.parse(content.slice(SETTINGS_COMMENT_MARKER.length).trim());
    delete stored.showDustGroup;
    delete stored.dustAfterMonths;
    const merged = mergeSynced(prefs(), stored, 'en');
    expect(merged).toMatchObject({ showDustGroup: true, dustAfterMonths: 3 });
  });

  it('turn the group off only when told to', () => {
    expect(hydratePreferences({ showDustGroup: false }, 'en').showDustGroup).toBe(false);
    expect(hydratePreferences({ showDustGroup: 'no' }, 'en').showDustGroup).toBe(true);
  });
});

describe('estimate storage preference', () => {
  it('defaults to not asked, rejects unknown values and syncs a confirmed choice', () => {
    expect(defaultPreferences('en').estimateStorage).toBeNull();
    expect(hydratePreferences({ estimateStorage: 'unknown' }, 'en').estimateStorage).toBeNull();
    expect(syncedPreferences(prefs({ estimateStorage: 'duration' })).estimateStorage).toBe('duration');
    expect(mergeSynced(prefs(), syncedPreferences(prefs({ estimateStorage: 'tag' })), 'en').estimateStorage).toBe('tag');
  });
  it('does not mark old synced settings as a confirmed choice', () => {
    const { estimateStorage: _unused, ...legacy } = syncedPreferences(prefs());
    expect(mergeSynced(prefs({ estimateStorage: 'duration' }), legacy, 'en').estimateStorage).toBeNull();
  });
});

describe('the v2 look settings', () => {
  const comment = (stored: object) => `${SETTINGS_COMMENT_MARKER}\n\n${JSON.stringify(stored)}`;

  it('gives a v1 comment, which has neither, the defaults', () => {
    const { layout: _l, background: _b, ...v1 } = syncedPreferences(prefs());
    const stored = readSettingsComment(comment(v1));
    const merged = mergeSynced(prefs(), stored!, 'en');
    expect(merged.layout).toBe('page-float');
    expect(merged.background).toBe('neutral');
  });

  it('reads back what it wrote', () => {
    const wrote = prefs({ layout: 'sidebar-float', background: 'colored', accent: 'graphite' });
    const stored = readSettingsComment(settingsCommentContent(wrote));
    const merged = mergeSynced(prefs(), stored!, 'en');
    expect(merged).toMatchObject({ layout: 'sidebar-float', background: 'colored', accent: 'graphite' });
  });

  it('ignores a value it does not know instead of keeping it', () => {
    const hydrated = hydratePreferences({ layout: 'overlay', background: 'rainbow', accent: 'mauve' }, 'en');
    expect(hydrated).toMatchObject({ layout: 'page-float', background: 'neutral', accent: 'red' });
  });

  it('opens a task in a window unless the account says otherwise', () => {
    const { taskOpen: _t, ...v1 } = syncedPreferences(prefs());
    const merged = mergeSynced(prefs(), readSettingsComment(comment(v1))!, 'en');
    expect(merged.taskOpen).toBe('window');
    expect(hydratePreferences({ taskOpen: 'drawer' }, 'en').taskOpen).toBe('window');

    const wrote = prefs({ taskOpen: 'panel' });
    const back = mergeSynced(prefs(), readSettingsComment(settingsCommentContent(wrote))!, 'en');
    expect(back.taskOpen).toBe('panel');
  });

  it('keeps every accent id a 1.x account may have stored', () => {
    for (const accent of ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink', 'custom']) {
      expect(hydratePreferences({ accent }, 'en').accent).toBe(accent);
    }
  });

  it('carries keys it has not heard of through a merge, so an older build does not wipe them', () => {
    const stored = readSettingsComment(comment({ ...syncedPreferences(prefs()), later: 'kept' }));
    const merged = mergeSynced(prefs(), stored!, 'en') as unknown as Record<string, unknown>;
    expect(merged.later).toBe('kept');
  });
});

describe('the Pomodoro setting', () => {
  it('is on for every account that never chose', () => {
    expect(hydratePreferences({ homepage: 'week' }, 'en').pomodoroEnabled).toBe(true);
  });

  it('survives a round trip through the settings comment once turned off', () => {
    const off = hydratePreferences({ pomodoroEnabled: false }, 'en');
    expect(off.pomodoroEnabled).toBe(false);
    const stored = readSettingsComment(settingsCommentContent(prefs(off)));
    expect(mergeSynced(prefs(), stored!, 'en').pomodoroEnabled).toBe(false);
  });
});

describe('the sidebar settings', () => {
  it('give a v1 account the full sidebar it always had', () => {
    const hydrated = hydratePreferences({ homepage: 'week' }, 'en');
    expect(hydrated.sidebarSearch).toBe(true);
    expect(hydrated.sidebarCounts).toBe(true);
    expect(hydrated.sidebarNav.main.map((e) => e.id)).toEqual(['inbox', 'today', 'week', 'month', 'upcoming', 'someday']);
    expect(hydrated.sidebarNav.other.map((e) => e.id)).toContain('logbook');
  });

  it('survive a round trip through the settings comment', () => {
    const nav = hydratePreferences({
      sidebarNav: {
        main: ['week', 'inbox', 'today', 'upcoming', 'someday'].map((id) => ({ id, on: true })),
        other: [{ id: 'review', on: false }],
      },
      sidebarSearch: false, sidebarCounts: false,
    }, 'en');
    const stored = readSettingsComment(settingsCommentContent(prefs(nav)));
    const merged = mergeSynced(prefs(), stored!, 'en');
    expect(merged.sidebarSearch).toBe(false);
    expect(merged.sidebarCounts).toBe(false);
    expect(merged.sidebarNav.main[0].id).toBe('week');
    expect(merged.sidebarNav.other.find((e) => e.id === 'review')?.on).toBe(false);
  });

  it('read a damaged list as the default instead of throwing', () => {
    expect(hydratePreferences({ sidebarNav: 42 }, 'en').sidebarNav).toEqual(prefs().sidebarNav);
  });
});

describe('what a task row shows', () => {
  it('is everything, in the default order, for an account that never set it', () => {
    const hydrated = hydratePreferences({}, 'en');
    expect(Object.values(hydrated.taskFields).every(Boolean)).toBe(true);
    expect(hydrated.detailOrder).toEqual(['estimate', 'date', 'deadline', 'labels', 'project', 'comments']);
  });

  it('travels with the account, and a damaged value is the default', () => {
    const set = hydratePreferences({ taskFields: { description: false }, detailOrder: ['project', 'x'] }, 'en');
    const stored = readSettingsComment(settingsCommentContent(prefs(set)));
    const merged = mergeSynced(prefs(), stored!, 'en');
    expect(merged.taskFields.description).toBe(false);
    expect(merged.detailOrder[0]).toBe('project');
    expect(hydratePreferences({ taskFields: 'x', detailOrder: 3 }, 'en').detailOrder).toHaveLength(6);
  });

  it('reads a comment from before the 2.0 setup as not yet set up, and keeps a stored answer', () => {
    const { setupDone: _s, ...v1 } = syncedPreferences(prefs());
    expect(mergeSynced(prefs({ setupDone: true }), v1 as never, 'en').setupDone).toBe(true);
    expect(hydratePreferences({ setupDone: 'yes' }, 'en').setupDone).toBe(false);
    expect(hydratePreferences({ setupDone: true }, 'en').setupDone).toBe(true);
  });

  it('reads a missing or malformed group order as Todoist\'s own', () => {
    expect(hydratePreferences({}, 'en').workspaceOrder).toEqual([]);
    expect(hydratePreferences({ workspaceOrder: 'w1' }, 'en').workspaceOrder).toEqual([]);
    expect(hydratePreferences({ workspaceOrder: ['w1', 3, 'personal'] }, 'en').workspaceOrder).toEqual(['w1', 'personal']);
  });
});

describe('saved views of a project (#333)', () => {
  const filtered = () => {
    const view = defaultViewPrefs('project:site~a1');
    view.filters.priorities = [1, 2];
    return view;
  };

  it('shares the names and order of the views, and not which one is open here', () => {
    const synced = syncedPreferences(prefs({
      projectViews: { site: { tabs: [{ id: 'main', name: 'All' }, { id: 'a1', name: 'Focus' }] } },
      activeViews: { site: 'a1' },
    }));
    expect(synced.projectViews.site.tabs).toHaveLength(2);
    expect(synced).not.toHaveProperty('activeViews');
  });

  it("shares a saved view's filters, which the project's first view keeps on the device", () => {
    const synced = syncedPreferences(prefs({ views: { 'project:site~a1': filtered(), 'project:site': defaultViewPrefs('project:site') } }));
    expect(synced.views['project:site~a1'].filters?.priorities).toEqual([1, 2]);
    expect(synced.views['project:site']).not.toHaveProperty('filters');
  });

  it('brings them to another device, and keeps that device\'s open view', () => {
    const local = prefs({ activeViews: { site: 'main' } });
    const merged = mergeSynced(local, {
      projectViews: { site: { tabs: [{ id: 'main', name: 'All' }, { id: 'a1', name: 'Focus' }] } },
      views: { 'project:site~a1': { mode: 'board', group: 'step', sort: 'priority', showSubtasks: true, showCompleted: false, filters: filtered().filters } },
    }, 'en');
    expect(merged.projectViews.site.tabs.map((tab) => tab.name)).toEqual(['All', 'Focus']);
    expect(merged.views['project:site~a1']).toMatchObject({ mode: 'board', group: 'step' });
    expect(merged.views['project:site~a1'].filters.priorities).toEqual([1, 2]);
    expect(merged.activeViews).toEqual({ site: 'main' });
  });

  it('reads settings from before saved views existed', () => {
    const hydrated = hydratePreferences({ theme: 'dark' }, 'en');
    expect(hydrated.projectViews).toEqual({});
    expect(hydrated.activeViews).toEqual({});
  });
});


describe('matrix horizon migration', () => {
  it('preserves earlier enabled matrix settings and gives new users the week', () => {
    expect(defaultPreferences('en').eisenhowerHorizon).toBe('week');
    expect(hydratePreferences({ eisenhowerEnabled: true, eisenhowerShowFuture: false }, 'en').eisenhowerHorizon).toBe('today');
    expect(hydratePreferences({ eisenhowerEnabled: true, eisenhowerShowFuture: true }, 'en').eisenhowerHorizon).toBe('all');
    expect(mergeSynced(defaultPreferences('en'), { eisenhowerEnabled: true, eisenhowerShowFuture: true }, 'en').eisenhowerHorizon).toBe('all');
    expect(mergeSynced(defaultPreferences('en'), { eisenhowerEnabled: true, eisenhowerShowFuture: false }, 'en').eisenhowerHorizon).toBe('today');
  });
});

describe('the Full width switch (#403)', () => {
  it('is one setting for every page', () => {
    const on = prefs({ listFullWidth: true });
    expect(viewPrefs(on, 'today').fullWidth).toBe(true);
    expect(viewPrefs(on, 'label:work').fullWidth).toBe(true);
    expect(viewPrefs(prefs(), 'today').fullWidth).toBeFalsy();
  });

  it('keeps a page that had it on, from before it was global', () => {
    const stored = { views: { today: { ...viewPrefs(prefs(), 'today'), fullWidth: true } } };
    expect(hydratePreferences(stored, 'en').listFullWidth).toBe(true);
    expect(hydratePreferences({}, 'en').listFullWidth).toBe(false);
    expect(hydratePreferences({ listFullWidth: false, ...stored }, 'en').listFullWidth).toBe(false);
  });
});


describe('survey invitation preferences', () => {
  it('syncs the dismissed state and counted days across devices', () => {
    const original = prefs({ surveyDismissed: true, surveyVisitDays: ['2026-11-24', '2026-11-25', '2026-11-26'] });
    const restored = mergeSynced(prefs(), readSettingsComment(settingsCommentContent(original, 1))!, 'en');
    expect(restored.surveyDismissed).toBe(true);
    expect(restored.surveyVisitDays).toEqual(['2026-11-24', '2026-11-25', '2026-11-26']);
  });
  it('defaults to a hidden invitation for an account without survey history', () => {
    const original = defaultPreferences('en');
    expect(original.surveyDismissed).toBe(false);
    expect(original.surveyVisitDays).toEqual([]);
  });
});

describe('compact account settings (#695)', () => {
  it('resets shared choices, retaining device filters, widths and the selected tab', () => {
    const local = prefs({
      locale: 'fr', theme: 'dark', sidebarCollapsed: true, activeViews: { site: 'x' },
      projectViews: { site: { tabs: [{ id: 'main', name: 'Travail' }] } },
      views: {
        'project:site': { ...boardProject, filters: { ...boardProject.filters, labels: ['mine'] }, tableWidths: { title: 140 } },
        'project:site~x': { ...boardProject, filters: { ...boardProject.filters, labels: ['old'] } },
      },
    });
    const text = settingsCommentContent(prefs(), 1);
    expect(readSettingsComment(text)).toEqual({ savedAt: 1, v: 2 });
    const next = mergeSynced(local, readSettingsComment(text)!, 'fr');
    expect(next).toMatchObject({ locale: 'en', theme: 'system', sidebarCollapsed: true, activeViews: { site: 'x' } });
    expect(next.projectViews).toEqual({});
    expect(next.views['project:site']).toMatchObject({ mode: 'list', filters: { labels: ['mine'] }, tableWidths: { title: 140 } });
    expect(next.views['project:site~x']).toEqual(defaultViewPrefs('project:site~x'));
    expect(settingsCommentMatches(text, next)).toBe(true);
    expect(mergeSynced(local, { savedAt: 1 }, 'fr').theme).toBe('dark');
  });

  it('preserves renamed single tabs and writes the same text irrespective of insertion order', () => {
    const main = { tabs: [{ id: 'main', name: 'Vue principale' }] };
    const custom = { tabs: [{ id: 'main', name: 'Lancement' }] };
    const other = { tabs: [{ id: 'x', name: 'Vue principale' }] };
    const first = settingsCommentContent(prefs({ locale: 'fr', projectViews: { main, custom, other } }), 1);
    expect(readSettingsComment(first)?.projectViews).toEqual({ custom, other });
    expect(first).toBe(settingsCommentContent(prefs({ locale: 'fr', projectViews: { other, custom, main } }), 1));
  });

  it('round-trips both formats at under 40% of the full size', () => {
    const heavy = prefs({ theme: 'dark', quickThreshold: 10 });
    for (let i = 0; i < 60; i++) {
      const id = 'p' + i;
      const key = 'project:' + id;
      heavy.views[key] = defaultViewPrefs(key);
      const tabs = [{ id: 'main', name: 'Main view' }];
      if (i < 10) for (const name of ['Focus', 'Waiting']) {
        tabs.push({ id: name.toLowerCase(), name });
        const saved = defaultViewPrefs(key + '~' + name.toLowerCase());
        saved.filters.labels = [name];
        heavy.views[key + '~' + name.toLowerCase()] = saved;
      }
      heavy.projectViews[id] = { tabs };
    }
    for (let i = 0; i < 18; i++) {
      const key = (i % 2 ? 'label:' : 'filter:') + i;
      heavy.views[key] = defaultViewPrefs(key);
    }
    const legacy = SETTINGS_COMMENT_MARKER + '\n\n' + JSON.stringify({ ...syncedPreferences(heavy), savedAt: 1 });
    const compact = settingsCommentContent(heavy, 1);
    expect(compact.length).toBeLessThanOrEqual(legacy.length * 0.4);
    expect(readSettingsComment(compact)?.views?.['project:p0~focus']).toEqual({ filters: { labels: ['Focus'] } });
    const mixed = legacy.replace('{', '{"v":2,');
    for (const text of [legacy, compact, mixed]) {
      const merged = mergeSynced(prefs(), readSettingsComment(text)!, 'en');
      expect(merged.views['project:p0~focus']).toEqual(heavy.views['project:p0~focus']);
      expect(settingsCommentMatches(text, merged)).toBe(true);
      expect(settingsCommentContent(merged, 1)).toBe(compact);
    }
  });
});
