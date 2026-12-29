import { describe, expect, it } from 'vitest';
import { annualWrapped, lastQuarter, periodBounds, quarterComparisonStart, recapToAnnounce } from './wrapped';
import type { CompletedItem, Snapshot } from './types';

const both = { yearlyRecap: true, seenYearlyRecap: null, quarterlyRecap: true, seenQuarterlyRecap: null };
const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe('quarterly recap (#638)', () => {
  it('announces the quarter that ended during the first week of the next one', () => {
    expect(recapToAnnounce(at('2027-04-02'), both)).toEqual({ year: 2027, quarter: 1 });
    expect(recapToAnnounce(at('2027-04-08'), both)).toBeNull();
    expect(recapToAnnounce(at('2027-05-02'), both)).toBeNull();
    expect(recapToAnnounce(at('2027-04-02'), { ...both, quarterlyRecap: false })).toBeNull();
    expect(recapToAnnounce(at('2027-04-02'), { ...both, seenQuarterlyRecap: '2027-Q1' })).toBeNull();
  });

  it('lets an unseen year win in January, then announces the last quarter', () => {
    expect(recapToAnnounce(at('2027-01-02'), both)).toEqual({ year: 2026, quarter: null });
    expect(recapToAnnounce(at('2027-01-01'), { ...both, seenYearlyRecap: 2026 })).toEqual({ year: 2026, quarter: 4 });
    expect(recapToAnnounce(at('2027-01-08'), { ...both, seenYearlyRecap: 2026 })).toBeNull();
    // In December there is no quarter to fall back to.
    expect(recapToAnnounce(at('2026-12-10'), { ...both, seenYearlyRecap: 2026 })).toBeNull();
    expect(recapToAnnounce(at('2027-01-02'), { ...both, yearlyRecap: false })).toEqual({ year: 2026, quarter: 4 });
  });

  it('cuts quarters at local midnight', () => {
    expect(lastQuarter(new Date(2027, 2, 31, 23, 59))).toEqual({ year: 2026, quarter: 4 });
    expect(lastQuarter(new Date(2027, 3, 1, 0, 0))).toEqual({ year: 2027, quarter: 1 });
    expect(periodBounds({ year: 2027, quarter: 2 })).toEqual([new Date(2027, 3, 1), new Date(2027, 6, 1)]);
  });

  it('counts only the quarter asked for', () => {
    const done = (id: string, iso: string) => ({ id, content: id, project_id: 'p', completed_at: `${iso}T12:00:00Z` }) as CompletedItem;
    const snapshot = { projects: {}, items: {}, sections: {}, labels: {} } as unknown as Snapshot;
    const recap = annualWrapped([done('a', '2027-03-20'), done('b', '2027-04-20'), done('c', '2027-07-20')], snapshot, 2027, undefined, undefined, null, 2);
    expect(recap.completed.map((task) => task.id)).toEqual(['b']);
    expect(recap.daysInYear).toBe(91);
  });

  it('compares only with a quarter the account had four weeks of', () => {
    expect(quarterComparisonStart({ year: 2027, quarter: 2 }, null)).toEqual(new Date(2027, 0, 1));
    expect(quarterComparisonStart({ year: 2027, quarter: 2 }, new Date(2027, 2, 20))).toBeNull();
  });
});
