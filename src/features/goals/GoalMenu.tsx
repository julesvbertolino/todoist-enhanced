/* What the entry bundle knows of goals: the line in the menus, and how to ask
   for the rest. Everything else loads when a goal is first opened or linked. */
import { lazy, Suspense } from 'react';
import { create } from 'zustand';
import { Icon } from '@/components/Icon';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import type { Item } from '@/domain/types';

const GoalPicker = lazy(() => import('./GoalPicker').then((module) => ({ default: module.GoalPicker })));
const GoalSelect = lazy(() => import('./GoalPicker').then((module) => ({ default: module.GoalSelect })));
const GoalField = lazy(() => import('./GoalPicker').then((module) => ({ default: module.GoalField })));

/** `picking`: the `kind:id` a goal is being chosen for. `starting`: the one a new goal opens with. */
export const useGoalRequest = create<{ picking: string | null; starting: string | null }>()(() => ({ picking: null, starting: null }));

/** Whether there is a goal to choose: people who use none see no field for it. */
const useHasGoals = () => useStore((s) => Object.values(s.snapshot.notes).some((note) => !note.item_id && note.content.startsWith('Enhanced for Todoist · goal ')));

export function GoalMenuItem({ source, onClose }: { source: string; onClose: () => void }) {
  const { t } = useT();
  const pick = () => { onClose(); useGoalRequest.setState({ picking: source }); };
  // The task menus keep their icon inside the label, the other menus beside it.
  return source.startsWith('t:')
    ? <button className="opt" onClick={pick}><span><Icon name="goal" size="sm" /> {t('goal.link')}</span></button>
    : <button className="opt" role="menuitem" onClick={pick}><Icon name="goal" size="sm" /><span>{t('goal.link')}</span></button>;
}

export function GoalPickerHost() {
  const picking = useGoalRequest((s) => s.picking);
  return picking && <Suspense fallback={null}><GoalPicker key={picking} source={picking} /></Suspense>;
}

/** The composer's and the project sheet's choice, kept by them until the thing exists. */
export function GoalChoice(props: { row?: boolean; value: string | null; place?: Pick<Item, 'project_id' | 'section_id'>; onChange: (id: string) => void }) {
  return useHasGoals() && <Suspense fallback={null}><GoalSelect {...props} /></Suspense>;
}
export function GoalProperty({ item }: { item: Item }) {
  return useHasGoals() && !item.parent_id && <Suspense fallback={null}><GoalField item={item} /></Suspense>;
}
export const attachToGoal = async (kind: 't' | 'p', id: string, goalId: string | null) => {
  const { attachTask, linkSource } = await import('@/store/goals');
  const item = useStore.getState().snapshot.items[id];
  await (kind === 'p' ? linkSource(`p:${id}`, goalId) : item ? attachTask(item, goalId) : undefined);
};
