import base from '/Users/julesbertolino/Documents/Codex/2026-11-13/no/work/todoist-enhanced/node_modules/.perf/perf.vite.config.mjs';
import { mergeConfig } from 'vite';
// Counts renders of a few components: window.__renders[name]
const names = { 'TaskRow.tsx': ['TaskRowView'], 'Sidebar.tsx': ['Sidebar'], 'TaskGroup.tsx': ['TaskGroup'], 'WeekView.tsx': ['WeekBody'], 'SimpleListView.tsx': ['SimpleListBody'], 'TaskActions.tsx': ['TaskActions'], 'ProjectView.tsx': ['ProjectView'] };
const count = { name: 'count-renders', enforce: 'pre', transform(code, id) {
  const file = Object.keys(names).find((f) => id.endsWith('/' + f)); if (!file) return null;
  for (const n of names[file]) code = code.replace(new RegExp(`(function ${n}\\([^]*?\\)[^{]*\\{)`), `$1\n(window.__renders ??= {})['${n}'] = (window.__renders['${n}'] ?? 0) + 1;`);
  return code; } };
export default mergeConfig(base, { plugins: [count] });
