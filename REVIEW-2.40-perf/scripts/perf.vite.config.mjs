/* eslint-disable */
import base from '/Users/julesbertolino/Documents/Codex/2026-11-13/no/work/todoist-enhanced/vite.config.ts';
import { mergeConfig } from 'vite';
const expose = { name: 'expose-store', enforce: 'pre', transform(code, id) { return id.endsWith('/src/main.tsx') ? code.replace('if (import.meta.env.DEV)', 'if (true)') : null; } };
export default mergeConfig(base, { plugins: [expose], build: { outDir: process.env.PERF_OUT, emptyOutDir: true, minify: process.env.PERF_NOMINIFY ? false : 'esbuild' } });
