import { lazy, Suspense, useEffect, useState } from 'react';
import { ConfirmProvider } from '@/components/overlays/Confirm';
import { PROJECT_LOG_EVENT, type ProjectLogTab } from './projectLogEvent';

const ProjectLog = lazy(() => import('./ProjectLog').then((m) => ({ default: m.ProjectLog })));

/** Listens for a project's log being asked for and shows it. Costs nothing until then. */
export function ProjectLogHost({ onOpen }: { onOpen: (id: string) => void }) {
  const [open, setOpen] = useState<{ projectId: string; tab?: ProjectLogTab } | null>(null);
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<{ projectId: string; tab?: ProjectLogTab }>).detail);
    window.addEventListener(PROJECT_LOG_EVENT, on);
    return () => window.removeEventListener(PROJECT_LOG_EVENT, on);
  }, []);
  if (!open) return null;
  /* Outside the shell, so it carries its own confirmation (deleting a comment asks). */
  return (
    <ConfirmProvider>
      <Suspense fallback={null}><ProjectLog projectId={open.projectId} tab={open.tab} onClose={() => setOpen(null)} onOpen={onOpen} /></Suspense>
    </ConfirmProvider>
  );
}
