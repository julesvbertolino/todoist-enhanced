export type ChangelogVisual =
  `illustration:${string}` |
  'status248' |
  'dateFilters248' | 'todoistIcons248' | 'excludeTags' | 'activityHistory' | 'iHaveTimeSurprise' | 'projectIconSync' | 'yearInReview' | 'textFormatting' | 'dateCalendar' | 'displayChanges' | 'completionUndo' | 'slashFormatting' | 'subtaskActions' | 'tableSection' | 'uncompletableMenu' | 'projectColours' | 'emptyProject' | 'dayNav' | 'pomodoro' | 'tableLayout' | 'focusedIcons' | 'darkAmoled' | 'threadOrder' | 'nlpShorthands' | 'taskComments' | 'boardDestination' | 'taskQuickActions' | 'iconSet' | 'workspacePage' | 'views' | 'mentions' | 'composerImage' | 'viewChoices' | 'table' | 'sidebarResize' | 'calendar' | 'assign' | 'subtasks' | 'sidebarFilters' | 'filterEditor' | 'favourites' | 'tags' | 'tagColours' | 'bulkTags' | 'sharing' | 'access' | 'assigneeFilter' | 'workspaces' | 'forecast' | 'skipRepeat' | 'search' | 'searchSections' | 'parser' | 'rejectParser' | 'duration' | 'estimates' | 'bulkEstimate' | 'estimateStorage' | 'estimateConversion' | 'metadata' | 'datePicker' | 'projectView' | 'board' | 'boardSection' | 'layouts' | 'sidebar' | 'projectNesting' | 'mobileBrowse' | 'today' | 'appearance' | 'dark' | 'accent' | 'setup' | 'notifications' | 'projectPicker' | 'projectMenu' | 'sectionMenu' | 'taskNavigation' | 'time' | 'quick' | 'dust' | 'dashboard' | 'period' | 'dashboardLayout' | 'review' | 'subtaskTotal' | 'nesting' | 'checklist' | 'conflicts' | 'paste' | 'upcomingGroups' | 'logbook' | 'bulk' | 'keyboard' | 'projectEmail' | 'signIn' | 'mac' | 'undo' | 'sync' | 'offline' | 'projectIcons' | 'completed' | 'matrix' | 'swipe' | 'load' | 'week' | 'density' | 'subtaskDetails' | 'projectMatrix';


/** Editorial illustrations for features that benefit from a concrete UI example.
 * Keys refer to the release and its impact-sorted entry, shared by both languages.
 * Add a preview deliberately, including an occasional design entry with a concrete UI change.
 */
export const CHANGELOG_VISUALS = {
  '2.49.0:0': 'illustration:2.49.0-0', // Goals, each at its own pace.
  '2.49.0:1': 'illustration:2.49.0-1', // Focus: the task on its pile, the timer beside it.
  '2.49.0:2': 'illustration:2.49.0-2', // A section with its description.
  '2.49.0:3': 'illustration:2.19.0-0', // Saved project views.
  '2.48.0:0': 'illustration:2.48.0-3', // The language list, open in Settings.
  '2.48.0:1': 'status248',
  '2.48.0:2': 'illustration:2.48.0-0',
  '2.48.0:3': 'illustration:2.48.0-1',
  '2.48.0:4': 'illustration:2.48.0-4',
  '2.48.0:5': 'illustration:2.48.0-6',
  '2.48.0:6': 'illustration:2.48.0-5', // An archived project restored from the workspace.
  '2.48.0:7': 'illustration:2.48.0-7', // The account controls with search.
  '2.48.0:8': 'illustration:2.48.0-2',
  '2.47.0:0': 'illustration:2.47.0-0', // Include or exclude tags in Display.
  '2.47.0:1': 'illustration:2.47.0-1', // A task with its history.
  '2.47.0:2': 'illustration:2.47.0-2', // Surprise me picks one task.
  '2.47.0:3': 'illustration:2.47.0-3', // The same project icons in Enhanced and in Todoist.

  '2.47.0:8': 'illustration:2.47.0-8', // The ··· menu offers the same choices as the right-click.
  '2.46.0:0': 'illustration:2.46.0-0', // The share image of the yearly recap.
  '2.46.0:1': 'illustration:2.46.0-1',
  '2.46.0:2': 'illustration:2.46.0-2',
  '2.45.0:0': 'displayChanges',
  '2.44.0:0': 'illustration:2.44.0-0', // The "Task completed" message and its Undo.
  '2.41.0:0': 'illustration:2.41.0-0',
  '2.39.0:1': 'subtaskActions', // The subtask menu in the open task.
  '2.37.0:0': 'illustration:2.37.0-0', // The line between two sections of a table.
  '2.36.0:0': 'illustration:2.36.0-0', // Close-up of the task menu action.
  '2.34.0:0': 'illustration:2.34.0-0', // A grid of the new rounded icons.
  '2.33.0:0': 'illustration:2.33.0-0',
  '2.31.0:0': 'illustration:2.31.0-0', // Today moves to the days around it.
  '2.30.0:0': 'illustration:2.30.0-0', // A project, a tag or a filter seen as a Matrix.
  '2.28.0:1': 'illustration:2.28.0-1', // Each subtask shows its details under its name.
  '2.27.0:0': 'illustration:2.27.0-0', // The 25 min pill, ready, running and paused.
  '2.25.0:0': 'illustration:2.25.0-0', // A table with its columns moved, resized and wrapped.
  '2.22.0:1': 'focusedIcons',
  '2.21.0:0': 'illustration:2.21.0-0',
  '2.21.0:2': 'illustration:2.21.0-2',
  '2.21.0:4': 'illustration:2.21.0-4',
  '2.20.0:0': 'illustration:2.20.0-0',
  '2.20.0:2': 'illustration:2.20.0-2',
  '2.20.0:1': 'illustration:2.20.0-1',
  '2.19.0:0': 'illustration:2.19.0-0', // Create views for your projects.
  '2.18.0:0': 'illustration:2.18.0-0', // Mention someone in a comment.
  '2.16.0:0': 'illustration:2.16.0-0',
  '2.16.0:1': 'illustration:2.16.0-1',
  '2.11.0:0': 'illustration:2.11.0-0', // Table view for your lists.
  '2.11.0:1': 'illustration:2.11.0-1', // Resize your sidebar.
  '2.11.0:2': 'illustration:2.11.0-2', // Paste images from the composer.
  '2.11.0:3': 'illustration:2.11.0-3', // Clearer view choices.
  '2.10.0:0': 'illustration:2.10.0-0', // Calendar view for your lists.
  '2.9.0:0': 'illustration:2.9.0-0', // Assign a task from the composer.
  '2.9.0:1': 'illustration:2.9.0-1', // Write subtasks the way you write tasks.
  '2.9.0:2': 'illustration:2.9.0-2', // Share window refinements.
  '2.8.0:0': 'illustration:2.8.0-0', // See future repeats in Upcoming.
  '2.8.0:1': 'illustration:2.8.0-1', // See every search result.
  '2.8.0:2': 'illustration:2.8.0-2', // Rename a tag from its page.
  '2.8.0:3': 'illustration:2.8.0-3', // Type a time as you add a task.
  '2.8.0:4': 'illustration:2.8.0-4', // Write durations in words.
  '2.7.0:0': 'illustration:2.7.0-0', // Tasks assigned to other people are hidde
  '2.7.0:1': 'illustration:2.7.0-1', // Assign a task to someone.
  '2.5.0:0': 'illustration:2.5.0-0', // Choose who can access a project.
  '2.5.0:1': 'illustration:2.5.0-1', // The Mac app, one click away.
  '2.4.0:0': 'illustration:2.4.0-0', // Star a filter or a tag from its card.
  '2.3.0:0': 'illustration:2.3.0-0', // Set a time, a duration and a repeat from
  '2.2.0:0': 'illustration:2.2.0-0', // Your Todoist filters are in the app.
  '2.2.0:1': 'illustration:2.2.0-1', // Create, edit and organise filters.
  '2.2.0:2': 'illustration:2.2.0-2', // Change a tag's colour.
  '2.0.0:0': 'illustration:2.0.0-0', // Choose how the app sits in the window.
  '2.0.0:1': 'illustration:2.0.0-1', // Arrange the sidebar.
  '2.0.0:2': 'illustration:2.0.0-2', // Choose what a task shows, and in what or
  '2.0.0:3': 'illustration:2.0.0-3', // A setup for everyone, and a tour to foll
  '2.0.0:4': 'illustration:2.0.0-4', // Notifications from Todoist.
  '2.0.0:5': 'illustration:2.0.0-5', // Share a project and assign tasks.
  '2.0.0:6': 'illustration:2.0.0-6', // A default view for each project.
  '2.0.0:7': 'illustration:2.0.0-7', // Create a project without leaving the new
  '1.22.0:0': 'sectionMenu', // A menu on every section.
  '1.22.0:1': 'subtaskTotal', // A parent's duration adds up its subtasks
  '1.21.0:0': 'checklist', // Checklists in a task's description.
  '1.21.0:1': 'dashboardLayout', // Rearrange the dashboard's cards.
  '1.21.0:2': 'metadata', // Choose how task chips are coloured.
  '1.21.0:3': 'nesting', // Drag a subtask above or below its siblin
  '1.20.0:0': 'estimateStorage', // Choose where estimates live.
  '1.20.0:1': 'estimateConversion', // Convert your estimates with a preview.
  '1.20.0:3': 'bulkEstimate', // Estimate several tasks together.
  '1.19.0:0': 'time', // "I have time" finds what fits.
  '1.19.0:1': 'dust', // A "Gathering dust" group in Someday.
  '1.19.0:2': 'quick', // Quick tasks lead every list.
  '1.18.0:0': 'paste', // Paste a list to create several tasks.
  '1.16.0:4': 'datePicker', // The same date picker everywhere.
  '1.15.0:2': 'upcomingGroups', // Group Upcoming by day, week or month.
  '1.15.0:4': 'logbook', // Open a finished task from the Logbook.
  '1.15.0:5': 'taskNavigation', // Go to the previous or next task without 
  '1.14.0:0': 'keyboard', // Shortcuts act on a whole selection.
  '1.13.0:0': 'signIn', // Sign in with one "Continue with Todoist"
  '1.13.0:1': 'undo', // Undoing a deletion brings back the very 
  '1.11.0:1': 'projectIcons', // Give each project its own icon, from alm
  '1.11.0:2': 'workspaces', // Narrow a page to "My projects" or one wo
  '1.11.0:3': 'completed', // Show a project's completed tasks from Di
  '1.9.0:0': 'matrix', // An Eisenhower Matrix view.
  '1.9.0:1': 'searchSections', // Search can find sections.
  '1.7.0:0': 'keyboard', // Do everything from the keyboard.
  '1.7.0:4': 'swipe', // Swipe a task aside on a phone.
  '1.6.0:0': 'nesting', // Drag a task a little to the right over a
  '1.6.0:4': 'projectPicker', // Choose a project and its section in one 
  '1.5.0:0': 'rejectParser', // Refuse a guessed repeat with one click.
  '1.3.0:0': 'bulk', // Change more than the date of several tas
  '1.2.0:0': 'dark', // A dark theme.
  '1.2.0:1': 'accent', // Choose the accent colour from nine, or p
  '1.2.0:3': 'setup', // A first-run screen asks about theme, col
  '1.1.1:0': 'today', // Today as a page of its own, next to My w
  '1.1.1:3': 'bulk', // Select several tasks with ⌘-click and ac
  '1.1.1:4': 'projectNesting', // Drag a project into another in the sideb
  '1.1.0:0': 'review', // A daily and weekly review, one question 
  '1.1.0:4': 'density', // Choose how roomy lists are.
  '1.1.0:5': 'mobileBrowse', // Browse, a fifth destination on the phone
  '1.1.0:7': 'estimates', // Fill in a page's missing estimates in on
  '1.0.0:0': 'period', // Step through Insights periods with arrow
  '0.6.0:0': 'parser', // Dates are read from the task name as you
  '0.5.0:0': 'dashboard', // Insights charts.
  '0.1.0:0': 'week', // My week as your home.
} as const satisfies Record<string, ChangelogVisual>;
export function changelogVisual(version: string, entry: number): ChangelogVisual | null {
  return CHANGELOG_VISUALS[`${version}:${entry}` as keyof typeof CHANGELOG_VISUALS] ?? null;
}
