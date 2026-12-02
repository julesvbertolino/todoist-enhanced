import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HugeiconsIcon } from '@hugeicons/react';
import { writeFileSync } from 'node:fs';
import { PROJECT_ICONS, PROJECT_ICON_IDS } from '../../../src/domain/projectIconCatalog';

const shown = new Set(PROJECT_ICON_IDS);
const suggested = new Set(['check-square','list-todo','heart-pulse','stethoscope','dumbbell','bike','footprints','salad','brain','wallet','piggy-bank','banknote','landmark','graduation-cap','school','users','heart','baby','paw-print','house','sofa','wrench','hammer','car','plane','luggage','tent','leaf','sprout','sun','moon','music','gamepad','film','camera','book-open','sparkles','shield-check','scale','briefcase','rocket','trophy','handshake','calendar-heart','shopping-cart','utensils','coffee','smile','target','lightbulb']);
// Group ids that draw the exact same glyph (house/home, flower/flower-2, ...).
const groups = new Map<string, string[]>();
for (const [id, glyph] of Object.entries(PROJECT_ICONS)) {
  const key = JSON.stringify(glyph);
  groups.set(key, [...(groups.get(key) ?? []), id]);
}
const items = [...groups.values()].map((ids) => {
  const id = ids.find((x) => shown.has(x)) ?? ids[0];
  const svg = renderToStaticMarkup(createElement(HugeiconsIcon, { icon: PROJECT_ICONS[id], size: 28, strokeWidth: 1.5 }));
  return { id, aliases: ids.filter((x) => x !== id), shown: ids.some((x) => shown.has(x)), suggested: ids.some((x) => suggested.has(x)), svg };
}).sort((a, b) => a.id.localeCompare(b.id));

const tiles = items.map((i) => `<label class="tile${i.shown ? ' is-shown' : ''}${i.suggested ? ' is-sug' : ''}" data-id="${i.id}" data-shown="${i.shown}" data-sug="${i.suggested}" data-text="${[i.id, ...i.aliases].join(' ')}">
<input type="checkbox" value="${i.id}"><span class="ico">${i.svg}</span><span class="nm">${i.id}</span>${i.aliases.length ? `<span class="al">= ${i.aliases.join(', ')}</span>` : ''}${i.shown ? '<span class="badge">affichée</span>' : ''}</label>`).join('\n');

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Choisir les icônes de projet</title>
<style>
:root{--bg:#fafaf8;--card:#fff;--text:#1d1d1b;--muted:#6b6b66;--line:#e4e4de;--acc:#d9480f;--soft:#fdeee6}
@media(prefers-color-scheme:dark){:root{--bg:#161615;--card:#212120;--text:#f1f1ed;--muted:#a3a39b;--line:#34342f;--acc:#ff8a4c;--soft:#3a2a20}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.45 system-ui,sans-serif;padding:0 16px 120px}
header{max-width:1100px;margin:0 auto;padding:24px 0 8px}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 8px;color:var(--muted)}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);padding:10px 0;max-width:1100px;margin:0 auto;display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--line)}
input[type=search]{flex:1 1 200px;padding:8px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--text);font:inherit}
.chip{padding:6px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--text);font:inherit;cursor:pointer}.chip[aria-pressed=true]{background:var(--acc);color:#fff;border-color:var(--acc)}
.grid{max-width:1100px;margin:16px auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}
.tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 6px 10px;background:var(--card);border:1px solid var(--line);border-radius:12px;cursor:pointer;text-align:center;min-height:98px}
.tile input{position:absolute;top:8px;left:8px;accent-color:var(--acc);width:16px;height:16px}
.tile:has(input:checked){border-color:var(--acc);background:var(--soft)}
.ico svg{width:28px;height:28px}.nm{font-size:12px;word-break:break-word}.al{font-size:11px;color:var(--muted)}
.badge{position:absolute;top:6px;right:6px;font-size:10px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:0 6px}
.tile[hidden]{display:none}
.out{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.out textarea{flex:1 1 300px;height:54px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:12px ui-monospace,monospace;padding:6px}
.out button{padding:8px 16px;border:0;border-radius:999px;background:var(--acc);color:#fff;font:inherit;cursor:pointer}
</style></head><body>
<header><h1>Choisir les icônes de projet</h1>
<p>${items.length} icônes distinctes dans le catalogue (${Object.keys(PROJECT_ICONS).length} noms, certains en doublon). Seules ${PROJECT_ICON_IDS.length} sont proposées dans le sélecteur : les autres existent pour afficher d’anciens projets. Coche celles à <b>ajouter</b> au sélecteur ; l’étiquette « affichée » marque celles qui y sont déjà (coche-les pour dire « à retirer »).</p></header>
<div class="bar"><input type="search" id="q" placeholder="Rechercher (nom en anglais)…" aria-label="Rechercher">
<button class="chip" data-f="all" aria-pressed="true">Toutes</button><button class="chip" data-f="sug" aria-pressed="false">Suggérées (domaines de vie)</button><button class="chip" data-f="shown" aria-pressed="false">Déjà affichées</button><button class="chip" data-f="hidden" aria-pressed="false">Non affichées</button><span id="count" style="color:var(--muted)"></span></div>
<div class="grid" id="g">${tiles}</div>
<div class="out"><span><b id="n">0</b> choisie(s)</span><textarea id="o" readonly placeholder="Ta sélection apparaît ici : colle-la-moi dans le chat."></textarea><button id="cp">Copier</button></div>
<script>
const g=document.getElementById('g'),tiles=[...g.children];let f='all';
function apply(){const q=document.getElementById('q').value.trim().toLowerCase();let n=0;tiles.forEach(t=>{const ok=(!q||t.dataset.text.includes(q))&&(f==='all'||(f==='sug'&&t.dataset.sug==='true')||(f==='shown'&&t.dataset.shown==='true')||(f==='hidden'&&t.dataset.shown==='false'));t.hidden=!ok;if(ok)n++});document.getElementById('count').textContent=n+' affichée(s)'}
document.getElementById('q').oninput=apply;
document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{f=b.dataset.f;document.querySelectorAll('.chip').forEach(x=>x.setAttribute('aria-pressed',x===b));apply()});
g.onchange=()=>{const add=[],rem=[];tiles.forEach(t=>{if(t.querySelector('input').checked)(t.dataset.shown==='true'?rem:add).push(t.dataset.id)});document.getElementById('n').textContent=add.length+rem.length;document.getElementById('o').value='AJOUTER: '+add.join(', ')+'\\nRETIRER: '+rem.join(', ')};
document.getElementById('cp').onclick=()=>{const o=document.getElementById('o');o.select();navigator.clipboard&&navigator.clipboard.writeText(o.value)};
apply();
</script></body></html>`;
writeFileSync(new URL('./index.html', import.meta.url), html);
console.log(items.length, 'distinct,', Object.keys(PROJECT_ICONS).length, 'names,', PROJECT_ICON_IDS.length, 'shown');
