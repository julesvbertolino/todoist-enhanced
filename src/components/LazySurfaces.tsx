import { lazy, Suspense, type ComponentProps } from 'react';
import type { CalendarSurface as CalendarSurfaceType } from './CalendarSurface';
import type { TimelineSurfaceProps } from './TimelineSurface';

/* The calendar and the timeline are chunks of their own: a page loads them
   only when it is shown that way, so the first screen stays light. */
const TimelineSurface = lazy(() => import('./TimelineSurface'));
const CalendarSurface = lazy(() => import('./CalendarSurface').then((module) => ({ default: module.CalendarSurface })));

/** Holds the place of a surface while its chunk arrives: the same frame, empty. */
const Waiting = ({ kind }: { kind: string }) => <section className={`calendar ${kind}`} aria-busy="true" />;

export function LazyTimeline(props: TimelineSurfaceProps) {
  return <Suspense fallback={<Waiting kind="timeline" />}><TimelineSurface {...props} /></Suspense>;
}

export function LazyCalendar(props: ComponentProps<typeof CalendarSurfaceType>) {
  return <Suspense fallback={<Waiting kind="is-loading" />}><CalendarSurface {...props} /></Suspense>;
}
