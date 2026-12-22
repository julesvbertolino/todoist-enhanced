import { translate, type Locale } from '@/i18n';
/** Kept out of the dialog's chunk: the project menu only needs to be able to ask for it. */
export const PROJECT_LOG_EVENT = 'enhanced:project-log';
export type ProjectLogTab = 'comments' | 'activity';
export function openProjectLog(projectId: string, tab: ProjectLogTab = 'activity'): void {
  window.dispatchEvent(new CustomEvent(PROJECT_LOG_EVENT, { detail: { projectId, tab } }));
}

/** The labels the entry chunk needs; every other word of the log is in the lazy chunk. */
export const menuLabel = (locale: Locale) => ({
  activity: translate(locale, 'log.activity'), comments: translate(locale, 'log.comments'), title: translate(locale, 'log.activity'),
});

/** The task panel's "…" menu asks its Comments / Activity switch to show the activity. */
export const TASK_ACTIVITY_EVENT = 'enhanced:task-activity';
export const showTaskActivity = (taskId: string): void => { window.dispatchEvent(new CustomEvent(TASK_ACTIVITY_EVENT, { detail: taskId })); };
