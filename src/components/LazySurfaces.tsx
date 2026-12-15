import { lazy, Suspense, type ComponentProps } from 'react';
import type { CalendarSurface as CalendarSurfaceType } from './CalendarSurface';

/* The calendar is a chunk of its own: a page loads it only when it is shown
   that way, so the first screen stays light. */
const CalendarSurface = lazy(() => import('./CalendarSurface').then((module) => ({ default: module.CalendarSurface })));

/** Holds the place of the calendar while its chunk arrives: the same frame, empty. */
export function LazyCalendar(props: ComponentProps<typeof CalendarSurfaceType>) {
  return <Suspense fallback={<section className="calendar is-loading" aria-busy="true" />}><CalendarSurface {...props} /></Suspense>;
}
