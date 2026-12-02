#!/bin/zsh
# build.sh <name>  -> builds minified and unminified measurement bundles
SP=/private/tmp/claude-501/-Users-julesbertolino-Library-Application-Support-Claude-scratch-workspaces-b8571756-bc7a-4fb2-91c7-ab26e6c3f892-6e34cb3d-5ce9-44ef-9115-df1621019981-scratch-2026-11-28-6186a4/b0b64b68-a161-43fe-bb58-7d84e3bbeb72/scratchpad
cd /Users/julesbertolino/Documents/Codex/2026-11-13/no/work/todoist-enhanced
PERF_OUT=$SP/perf/dist-$1 npx vite build --config node_modules/.perf/perf.vite.config.mjs > $SP/perf/build-$1.log 2>&1 || { tail -20 $SP/perf/build-$1.log; exit 1; }
PERF_NOMINIFY=1 PERF_OUT=$SP/perf/dist-$1-nomin npx vite build --config node_modules/.perf/perf.vite.config.mjs > $SP/perf/build-$1-nomin.log 2>&1
echo built $1
