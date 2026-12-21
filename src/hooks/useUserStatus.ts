import { useEffect, useState } from 'react';
import { command } from '@/api/commands';
import { activeStatus, mergeStatus, statusReflects } from '@/domain/userStatus';
import { useStore } from '@/store/store';

/** A single timer per visible consumer, never a network request. */
export function useUserStatus() {
  const status = useStore((state) => state.snapshot.user?.status);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { setNow(Date.now()); }, [status]);
  useEffect(() => {
    const end = status?.active_until ? Date.parse(status.active_until) : NaN;
    if (!Number.isFinite(end) || end <= Date.now()) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(end - Date.now() + 10, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [status, now]);
  return activeStatus(status, now);
}

/** Status changes use the same durable, account-bound queue as other edits. */
export async function writeUserStatus(patch: Record<string, unknown> | null): Promise<boolean> {
  const state = useStore.getState();
  const userId = state.snapshot.user?.id;
  if (!userId) return false;
  await state.apply([command('user_update', { status: patch })], (snapshot) => {
    if (!snapshot.user || snapshot.user.id !== userId) return snapshot;
    return { ...snapshot, user: { ...snapshot.user, status: mergeStatus(snapshot.user.status, patch) } };
  });
  const current = useStore.getState().snapshot.user;
  return current?.id === userId && statusReflects(current.status, patch);
}

export function openStatusEditor(opener: HTMLElement | null) {
  window.dispatchEvent(new CustomEvent('enhanced:status', { detail: opener }));
}
