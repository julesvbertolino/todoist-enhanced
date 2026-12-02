# Handoff: release 2.44.0 (Undo a completed task, issue #375)

Branch `release/2.44.0`, cut from `origin/main` (2.43.0, `0f66af6`). Nothing committed or pushed yet.
Release content: #375 only. #370 is to be closed, #378 and #382 are for later releases.

## What changed
- `src/store/tasks.ts`: completing a task (`toggleTask`, `completeTasks`) now shows one toast "Task completed" / "N tasks completed" with Undo. It shares its step with Cmd+Z. A new completion replaces the previous toast, while every step stays on the Cmd+Z stack. Reopening a task by ticking it again stays silent.
- Undo waits until the completion has fully settled (Todoist's answer, then the sub-task reset), so it can never reopen a recurring task instead of restoring its date. Regression test included.
- Exact undo for recurring tasks: `item_update` with the original `due` (`date`, `string`, `lang`, `is_recurring`, `timezone`), and ticked subtasks that "Reset sub-tasks" unticked are re-completed. A recurring task that is really complete (last occurrence) is reopened with `item_uncomplete`.
- `src/App.tsx` + `src/styles/additions.css`: the toast's Undo button has class `toastundo`, in the accent colour (lightened on the dark toast, darkened in dark mode, about 6:1). It applies to every Undo toast, deletions included.
- Changelog: `CHANGELOG.md`, `CHANGELOG.fr.md`, picture `completionUndo` (`ChangelogPreview.tsx`, `changelog-preview.css`, `changelogVisuals.ts`, key `2.44.0:0`). Version bumped in `package.json`, `package-lock.json`, `src/app-info.ts`.
- Tests: `src/store/completionUndo.test.ts` (9 unit), `e2e/completion-undo-375.spec.ts` (5 e2e).

## To verify (what automated tests cannot cover)
1. Run `npm run dev`, open the demo ("Explore with demo data"), go to My week.
2. Tick a task: a dark toast "Task completed · Undo" appears, Undo in a light red. Click Undo: the task is back in place. Repeat with Cmd+Z: same result, and the toast disappears.
3. Tick 4 tasks quickly: only one toast at a time. Cmd+Z four times reopens them in reverse order.
4. Select 3 tasks (x), complete them (e): one toast "3 tasks completed", Undo reopens all three.
5. Phone width (390 px): the toast sits above the tab bar and the add button, Undo is tappable. Check swipe-to-complete too.
6. Dark mode (Settings > Appearance): the Undo button is readable on the light toast.
7. Open What's new for 2.44.0: the entry has a picture (list with one ticked task and the toast).
8. **Real account, recurring task (cannot be tested in the demo):** complete a daily or weekly recurring task, click Undo, and check in Todoist's own app that the task is back on its original date with the same rule and its subtasks ticked as before. Todoist's history will still count the completion, which is expected.

## Automated checks
```bash
npx tsc -b
npx vitest run
PLAYWRIGHT_DEV=1 npx playwright test e2e/completion-undo-375.spec.ts
npm run build && npm run check:bundle
```

## Known limits
- The completion still counts in Todoist's stats after an undo (Todoist has no way to roll that back).
- Undo toast styling also changed for deletions (consistent look, not requested explicitly in #375).
- Full e2e run (dev mode): 664 passed, 4 skipped, 6 failed. 4 were load-related flakes and passed on rerun. 2 fail the same way on a clean `origin/main` (not caused by this release): `fixes-1.14.spec.ts:201` (⌘↓ at the end of a section) and `performance-regressions.spec.ts:63` (Escape while the editor loads).
