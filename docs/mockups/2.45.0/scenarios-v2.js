/* Second round (feedback of 3 Dec 2026). Same rules: real snapshots, real classes,
   additions only in proposed.css. Overrides or adds to SCENARIOS from scenarios.js. */

function tipAbove(anchor, text) {
  const bubble = tip(anchor, text);
  const a = anchor.getBoundingClientRect();
  bubble.style.top = `${Math.round(a.top - bubble.getBoundingClientRect().height - 6)}px`;
  return bubble;
}

/* ---------------------------------------------------------------- #581 v2 */
const RULES2 = {
  every: { face: 'Aujourd’hui', raw: 'tous les 3 jours', short: 'Tous les 3 jours', tip: 'Se répète tous les 3 jours' },
  bang: { face: 'Aujourd’hui', raw: 'tous les! 3 jours', short: '3 jours après achèvement', tip: 'Se répète 3 jours après achèvement' },
  weekday: { face: 'Lun. 7 déc.', raw: 'tous les lundis et vendredis', short: 'Lundis et vendredis', tip: 'Se répète chaque lundi et vendredi' },
  raw: { face: 'tous les 3e jours ouvrés', raw: 'tous les 3e jours ouvrés sauf fériés', short: 'tous les 3e jours ouvrés sauf fériés', tip: 'tous les 3e jours ouvrés sauf fériés' },
};
function ruleTooltip2(doc, key) {
  ruleTooltip(doc, 'every'); // title, description and face from round 1
  $$('.icontip', doc).forEach((n) => n.remove());
  const rule = RULES2[key];
  const face = $('[data-prop="start"] .fselect-face', doc);
  $('.fselect-value', face).textContent = rule.face;
  face.setAttribute('aria-label', `Date de début : ${rule.tip}`);
  tipAbove(face, rule.tip);
}

/* ---------------------------------------------------------------- #579 v2 */
async function picker2(doc, { layout = 'stack', chosen = 3, time = null, rule = null, focusDay = null, small = false } = {}) {
  doc.documentElement.classList.add(`picker-${layout}`);
  // No "Retour": the picker is what the click opens.
  $$('.task-menu-back', doc).forEach((n) => n.remove());
  $$('.popover > button.opt', doc).filter((b) => b.textContent.trim() === 'Retour').forEach((b) => b.remove());
  const picker = $('.datepicker', doc);
  const options = $('.datepicker-options', picker);
  options.lastElementChild.remove();
  $$('.opt span', options).forEach((s) => {
    s.lastChild.textContent = s.lastChild.textContent
      .replace('À tout moment cette semaine', 'Dans la semaine')
      .replace('À tout moment ce mois-ci', 'Dans le mois');
  });
  const month = (await fromSnap('datepicker-month', '.datepicker-month')).cloneNode(true);
  $('.datepicker-back', month).remove();
  if (layout === 'columns') {
    const body = el('<div class="datepicker-body"></div>');
    options.before(body);
    body.append(options, month);
  } else {
    options.after(document.createElement('hr'), month);
  }
  const days = $$('.dateday', month);
  days.forEach((d) => {
    const n = Number(d.textContent);
    const inMonth = !d.classList.contains('outside');
    d.classList.toggle('chosen', inMonth && n === chosen);
    d.setAttribute('aria-pressed', String(inMonth && n === chosen));
    d.classList.toggle('past', !inMonth ? n > 20 : n < 3);
  });
  if (focusDay) days.find((d) => !d.classList.contains('outside') && Number(d.textContent) === focusDay)?.classList.add('mock-focus');
  if (time) {
    const row = $$('.pickerrow', picker).find((r) => r.textContent.includes('Heure'));
    row.classList.add('set');
    row.innerHTML = `<button type="button" class="opt pickerrow-open" aria-label="Heure : ${time}"><span>${I('clock', 'ic-sm')} Heure</span><small>${time}</small></button><button type="button" class="pickerrow-clear" aria-label="Retirer l’heure">${I('close', 'ic-sm')}</button>`;
  }
  if (rule) {
    $('.datepicker-field input', picker).setAttribute('value', rule.raw);
    repeatRow(picker, rule.short);
  }
  const pop = picker.closest('.popover');
  if (pop && layout === 'columns') {
    pop.style.width = '540px'; pop.style.maxWidth = 'none';
    pop.style.left = `${Math.min(parseFloat(pop.style.left) || 0, innerWidth - 556)}px`;
  }
  if (pop && pop.classList.contains('floating')) {
    if (small) {
      pop.style.maxHeight = `${innerHeight - 32}px`; pop.style.overflowY = 'auto';
      pop.style.top = '16px';
    } else fitFloating(pop, 16);
  }
  return picker;
}

/* ---------------------------------------------------------------- #562 v2 : five ways */
function gaugeVariant(doc, variant, { est = 245, cap = 300, btn = $('.metrics .summary-time', doc) } = {}) {
  const pct = Math.round(est / cap * 100);
  const tone = pct > 100 ? 'over' : pct >= 95 ? 'warn' : 'neutral';
  const label = `${fmt(est)} estimées sur ${fmt(cap)} de capacité · ${pct} %`;
  btn.className = `metric summary-time ${tone}`;
  btn.setAttribute('aria-label', label);
  btn.removeAttribute('title');
  const colour = loadColour(pct);
  if (variant === 'bar') {
    btn.classList.add('has-loadbar');
    btn.innerHTML = `<span><b>${fmt(est)}</b> estimées</span>${bar(pct)}`;
  } else if (variant === 'ring') {
    const len = 44, ratio = Math.min(1, pct / 100);
    btn.innerHTML = `<svg class="ic ic-sm progressring loadring" viewBox="0 0 20 20" aria-hidden="true"><circle class="ring-track" cx="10" cy="10" r="7" fill="none" stroke-width="2.5"></circle><circle class="ring-arc" cx="10" cy="10" r="7" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${(ratio * len).toFixed(1)} ${len}" transform="rotate(-90 10 10)" style="stroke:${colour}"></circle></svg><span><b>${fmt(est)}</b> estimées</span>`;
    btn.classList.add('has-ring');
  } else if (variant === 'pill') {
    btn.innerHTML = `<span class="loadpill-fill" style="width:${Math.min(pct, 100)}%;background:${pct >= 95 ? 'var(--warn-soft)' : 'var(--hover)'}"></span><span><b>${fmt(est)}</b> estimées</span>`;
    btn.classList.add('as-loadpill');
  } else if (variant === 'segments') {
    const hours = Math.round(cap / 60), filled = est / 60;
    const segs = Array.from({ length: hours }, (_, i) => {
      const f = Math.max(0, Math.min(1, filled - i));
      return `<i><b style="width:${f * 100}%;background:${colour}"></b></i>`;
    }).join('');
    btn.innerHTML = `<span><b>${fmt(est)}</b> estimées</span><span class="loadsegs" aria-hidden="true">${segs}</span>`;
  } else if (variant === 'fraction') {
    btn.innerHTML = `<span><b>${fmt(est)}</b> sur ${fmt(cap)}</span>`;
  }
  return btn;
}
function boardGauges(doc, loads) {
  $$('.board .col .chead-title', doc).forEach((head, i) => {
    const l = loads[i];
    if (!l) return;
    const pct = Math.round(l.est / l.cap * 100);
    head.insertAdjacentHTML('beforeend', bar(pct));
    head.title = `${fmt(l.est)} sur ${fmt(l.cap)} · ${pct} %`;
  });
}

/* ---------------------------------------------------------------- #563 v2 */
function endTooltip(doc, { est, cap, end, unestimated }) {
  const btn = $('.metrics .summary-time', doc);
  const pct = Math.round(est / cap * 100);
  btn.className = `metric summary-time ${pct > 100 ? 'over' : pct >= 95 ? 'warn' : 'neutral'}`;
  btn.innerHTML = `<span><b>${fmt(est)}</b> estimées</span>`;
  const text = `Fin estimée à ${end}${unestimated ? ` · ${unestimated} à estimer` : ''}`;
  btn.setAttribute('aria-label', `${fmt(est)} estimées · ${pct} % de votre capacité · ${text}`);
  btn.removeAttribute('title');
  if (unestimated) { btn.disabled = false; }
  tip(btn, text);
  $$('.icontip', doc).forEach((t) => { t.style.whiteSpace = 'nowrap'; t.style.maxWidth = 'none'; });
}
/* Same gauge at several loads, side by side, to compare. */
/* Ring styles: [size px, stroke width, track]. */
const RING_STYLES = { a: [16, 2.5, 'var(--border)'], b: [16, 3.5, 'var(--border)'], c: [18, 4, 'var(--hover)'] };
function styleRings(doc, key) {
  const [size, width, track] = RING_STYLES[key];
  $$('.loadring', doc).forEach((svg) => {
    svg.style.width = svg.style.height = `${size}px`;
    $$('circle', svg).forEach((c) => c.setAttribute('stroke-width', width));
    $('.ring-track', svg).style.stroke = track;
  });
}
/* Six ring designs at icon size (20 px, like the clock of "J'ai du temps"). */
function ringSvg(design, pct) {
  const c = loadColour(pct), r = 7.5, L = 2 * Math.PI * r, k = Math.min(1, pct / 100);
  const over = Math.max(0, Math.min(1, (pct - 100) / 100));
  const arc = (len, extra = '') => `<circle cx="10" cy="10" r="${r}" fill="none" stroke-dasharray="${len.toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 10 10)" ${extra}/>`;
  const svg = (inner) => `<svg class="ic loadring" viewBox="0 0 20 20" style="width:20px;height:20px;flex:none" aria-hidden="true">${inner}</svg>`;
  if (design === 1) // plain ring, regular stroke like the icon set
    return svg(`<circle cx="10" cy="10" r="${r}" fill="none" stroke="var(--border-strong)" style="stroke-width:2px"/>${arc(k * L, `stroke="${c}" style="stroke-width:2px" stroke-linecap="round"`)}`);
  if (design === 2) // thick donut, track tinted with the load colour
    return svg(`<circle cx="10" cy="10" r="${r}" fill="none" stroke="color-mix(in srgb, ${c} 22%, transparent)" style="stroke-width:3.5px"/>${arc(k * L, `stroke="${c}" style="stroke-width:3.5px"`)}`);
  if (design === 3) // pie: filled wedge inside a thin outline
    { const a = k * 2 * Math.PI, x = 10 + 6 * Math.sin(a), y = 10 - 6 * Math.cos(a), big = k > .5 ? 1 : 0;
      const wedge = k >= 1 ? `<circle cx="10" cy="10" r="6" fill="${c}"/>` : k > 0 ? `<path d="M10 10 L10 4 A6 6 0 ${big} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z" fill="${c}"/>` : '';
      return svg(`<circle cx="10" cy="10" r="8.25" fill="none" stroke="${c}" style="stroke-width:1.5px"/>${wedge}`); }
  if (design === 4) // five segments, one per hour of capacity
    { const seg = L / 5, gap = 3; let out = '';
      for (let i = 0; i < 5; i++) { const f = Math.max(0, Math.min(1, k * 5 - i));
        out += `<circle cx="10" cy="10" r="${r}" fill="none" stroke="var(--border-strong)" style="stroke-width:2.5px" stroke-dasharray="0 ${(i * seg + gap / 2).toFixed(2)} ${(seg - gap).toFixed(2)} ${L}" transform="rotate(-90 10 10)"/>`;
        if (f) out += `<circle cx="10" cy="10" r="${r}" fill="none" stroke="${c}" style="stroke-width:2.5px" stroke-dasharray="0 ${(i * seg + gap / 2).toFixed(2)} ${((seg - gap) * f).toFixed(2)} ${L}" transform="rotate(-90 10 10)"/>`; }
      return svg(out); }
  if (design === 5) // ring that laps: past 100 % a second, darker arc goes over the first
    return svg(`<circle cx="10" cy="10" r="${r}" fill="none" stroke="var(--border-strong)" style="stroke-width:2.5px"/>${arc(k * L, `stroke="${pct > 100 ? 'var(--warn)' : c}" style="stroke-width:2.5px" stroke-linecap="round"`)}${over ? arc(over * L, `stroke="var(--late-dark)" style="stroke-width:2.5px" stroke-linecap="round"`) : ''}`);
  // 6: ring with a dot at the tip, like a clock hand reaching the end of the day
  { const a = k * 2 * Math.PI, x = 10 + r * Math.sin(a), y = 10 - r * Math.cos(a);
    return svg(`<g transform="translate(10 10) scale(.82) translate(-10 -10)"><circle cx="10" cy="10" r="${r}" fill="none" stroke="var(--border-strong)" style="stroke-width:1.8px"/>${arc(k * L, `stroke="${c}" style="stroke-width:1.8px"`)}<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.6" fill="${c}"/></g>`); }
}
function ringDesign(doc, design, size = 20, stroke = null) {
  $$('.summary-time.has-ring', doc).forEach((btn) => {
    const pct = Number((btn.getAttribute('aria-label').match(/(\d+) %/) || [])[1]);
    let html = ringSvg(design, pct).replace('width:20px;height:20px', `width:${size}px;height:${size}px`);
    if (stroke) html = html.replace(/stroke-width:[\d.]+px/g, `stroke-width:${stroke}px`);
    btn.querySelector('svg').outerHTML = html;
  });
}
function compareGauges(doc, variant) {
  const orig = $('.metrics .summary-time', doc);
  const strip = el('<div class="gauge-compare" style="display:flex;flex-direction:column;gap:12px;padding:16px 0 8px"></div>');
  [[60, '20 %'], [150, '50 %'], [230, '77 %'], [290, '97 %'], [360, '120 %']].forEach(([est, cap]) => {
    const row = el(`<div style="display:flex;align-items:center;gap:16px"><span style="width:44px;color:var(--muted);font-size:12px;text-align:right">${cap}</span></div>`);
    const b = orig.cloneNode(true);
    row.append(b);
    gaugeVariant(doc, variant, { est, cap: 300, btn: b });
    strip.append(row);
  });
  orig.closest('.metrics').after(strip);
  gaugeVariant(doc, variant);
}

/* ---------------------------------------------------------------- #568 v2 */
const INBOX_TASK = { title: 'Déplacer mes tâches de Notion vers Todoist', desc: 'Exporter les bases, puis tout importer d’un coup.' };

// Entry points
function entryIcon(doc) {
  $('.pactions', doc).prepend(el(`<button class="iconbtn mock-hover-btn" aria-label="Trier une par une">${I('stack')}</button>`));
  tip($('.pactions .iconbtn', doc), 'Trier une par une');
}
function entryPill(doc) {
  const metrics = $('.metrics', doc);
  metrics.append(el(`<span class="sep">·</span>`), el(`<span class="timepill"><button class="timepill-main" title="Trier les tâches une par une">${I('stack', 'ic-sm')}Trier</button></span>`));
}
function entryMenu(doc) {
  const menu = $('.popover.projectmenu', doc);
  menu.prepend(el(`<button class="opt" role="menuitem">${I('stack', 'ic-sm')}<span>Trier une par une</span></button>`));
  menu.querySelector('.opt').style.background = 'var(--hover)';
}
function entryRow(doc) {
  // Under the metrics, where "Ajouter une tâche" lives at the bottom: one quiet line, only from 3 tasks.
  const mode = $('.mode', doc) || $('.metrics', doc).nextElementSibling;
  mode.before(el(`<button class="addline triage-addline">${I('stack', 'ic-sm')}Trier les 4 tâches une par une<kbd class="propkey" aria-hidden="true">⇧T</kbd></button>`));
}

// Shared footer: progress, skip, delete, next
function triageBar({ index, total, mobile = false }) {
  return `<div class="triage-bar">
    <span class="triage-progress"><span class="karmabar" style="width:${mobile ? 64 : 120}px"><i style="width:${(index - 1) / total * 100}%"></i></span><span class="reviewcount">${index} sur ${total}</span></span>
    <span class="triage-bar-actions">
      <button class="btn quiet" aria-label="Supprimer">${I('trash', 'ic-sm')}${mobile ? '' : `Supprimer${kbd('⌫')}`}</button>
      <button class="btn quiet">Passer${mobile ? '' : kbd('→')}</button>
      <button class="btn primary">Suivant${mobile ? '' : kbd('↵')}</button>
    </span>
  </div>`;
}

// C1: the task panel the user already knows, with the triage bar under it
function triagePanel(doc, { index = 1, total = 12 } = {}) {
  const name = $('.namefield', doc);
  $('.namemirror span', name).textContent = INBOX_TASK.title;
  $('textarea', name).value = INBOX_TASK.title;
  $('.descview .md', doc).innerHTML = `<p>${INBOX_TASK.desc}</p>`;
  $('.detail-top .crumb', doc).innerHTML = `<span class="crumbhere" style="display:inline-flex;align-items:center;gap:6px">${I('stack', 'ic-sm')}Trier la boîte de réception</span>`;
  // Project: the Inbox, as it is now
  const project = $('[data-prop="project"] .fselect-value', doc);
  if (project) project.textContent = 'Boîte de réception';
  const start = $('[data-prop="start"] .fselect-face', doc);
  start.classList.add('empty');
  start.innerHTML = `${I('calendar', 'ic-sm')}<span class="fselect-value">Choisir une date</span>${I('caret', 'ic-sm')}`;
  // the quick "when" choices, right under the date field
  start.closest('.prop').insertAdjacentHTML('beforeend', `<div class="triage-when">${quietGroup(['Aujourd’hui', 'Semaine', 'Mois', 'Un jour'])}</div>`);
  $('.detail-top', doc).parentElement.insertAdjacentHTML('beforeend', triageBar({ index, total }));
  $$('.overlay', doc).forEach((o) => o.classList.add('triage-overlay'));
}

// C2: the composer card, decisions as its chips, quick choices under each open chip
function triageComposer(doc, { index = 1, total = 12, stack = false, mobile = false } = {}) {
  const box = $('.composerbox', doc);
  const name = $('.namefield', box);
  $('.namemirror span', name).textContent = INBOX_TASK.title;
  $('textarea', name).value = INBOX_TASK.title;
  const chips = $('.composer-chips', box);
  chips.innerHTML = `
    <span class="fselect inchips"><button type="button" class="fselect-face chipface"><span class="hash" style="--marker:#ff9933;--marker-ink-l:#c87019;--marker-ink-d:#ff9933">${I('user', 'ic-sm')}</span><span class="fselect-value">Perso</span></button></span>
    <span class="datefield inchips"><button type="button" class="fselect-face chipface tinted tone-week">${I('week', 'ic-sm')}<span class="fselect-value">Dans la semaine</span></button></span>
    <span class="fselect inchips"><button type="button" class="fselect-face chipface">${I('clock', 'ic-sm')}<span class="fselect-value">1 h 30</span></button></span>
    <span class="fselect inchips"><button type="button" class="fselect-face chipface unset">${I('flag', 'ic-sm')}<span class="fselect-value">Priorité</span></button></span>`;
  $('.composer-subs', box)?.remove();
  $('.composer-actions', box).outerHTML = triageBar({ index, total, mobile });
  $('.composer-fields', box).insertAdjacentHTML('beforeend', `<p class="triage-keys">${['P projet', 'T date', 'E estimation', 'Y priorité'].map((k) => `<span>${kbd(k[0])}${k.slice(2)}</span>`).join('')}</p>`);
  $$('.cm-cursorLayer', box).forEach((n) => n.remove());
  if (stack) {
    const wrap = el('<div class="triage-stack"></div>');
    box.before(wrap);
    wrap.append(el('<div class="composerbox triage-behind b2"></div>'), el('<div class="composerbox triage-behind b1"></div>'), box);
    box.classList.add('triage-front');
  }
}

// C3: the review step, labels fixed (round 1, corrected)
// C4: the list stays, the row being sorted opens in place
function triageInline(doc) {
  const task = $$('.taskwrap', doc).find((t) => t.textContent.includes('Déplacer mes tâches'));
  task.classList.add('triage-current');
  task.insertAdjacentHTML('beforeend', `<div class="triage-inline">
    <div class="reviewactions">${quietGroup(['Aujourd’hui', 'Dans la semaine', 'Dans le mois', 'Un jour'], 1)}</div>
    <div class="composer-chips"><span class="fselect inchips"><button type="button" class="fselect-face chipface"><span class="hash">#</span><span class="fselect-value">Boîte de réception</span>${I('caret', 'ic-sm')}</button></span><span class="fselect inchips"><button type="button" class="fselect-face chipface">${I('clock', 'ic-sm')}<span class="fselect-value">1 h 30</span></button></span><span class="fselect inchips"><button type="button" class="fselect-face chipface unset">${I('flag', 'ic-sm')}<span class="fselect-value">Priorité</span></button></span></div>
    ${triageBar({ index: 2, total: 4 })}
  </div>`);
  $$('.taskwrap', doc).forEach((t) => { if (t !== task) t.classList.add('triage-dim'); });
}

// End
function inboxEmpty(doc, { toastText = null } = {}) {
  const page = $('.screen.active .page', doc);
  $$('.mode, .viewtabs, .project-tabs', page).forEach((n) => n.remove());
  $$('.addline', page).forEach((n) => n.remove());
  const m = $('.metrics', page); if (m) m.remove();
  page.insertAdjacentHTML('beforeend', `<div class="project-empty">
    <svg class="project-empty-art" viewBox="0 0 136 96" fill="none" aria-hidden="true"><rect x="14" y="14" width="96" height="68" rx="14" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5"></rect><rect x="28" y="32" width="14" height="14" rx="4.5" stroke="var(--border-strong)" stroke-width="1.5"></rect><rect x="50" y="35" width="44" height="8" rx="4" fill="var(--border)"></rect><rect x="28" y="56" width="14" height="14" rx="4.5" stroke="var(--border-strong)" stroke-width="1.5"></rect><rect x="50" y="59" width="30" height="8" rx="4" fill="var(--border)"></rect><circle cx="110" cy="20" r="14" fill="var(--accent)"></circle><path d="M110 14v12M104 20h12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"></path></svg>
    <h2>Votre boîte de réception est vide</h2>
    <p>${toastText ? 'Tout est rangé. La suite se passe dans votre semaine.' : 'Ajoutez une tâche pour ne rien oublier.'}</p>
    ${toastText ? `<button class="project-empty-cta" type="button">${I('week', 'ic-sm')}Voir ma semaine</button>` : ''}
  </div>`);
  $$('.navitem .count', doc).forEach((c) => { if (c.closest('.navitem').textContent.includes('Boîte de réception')) c.remove(); });
  if (toastText) toast(doc, toastText);
}

Object.assign(window.SCENARIOS, {
  '581-every': { snap: 'task-detail', apply: (d) => ruleTooltip2(d, 'every') },
  '581-bang': { snap: 'task-detail', apply: (d) => ruleTooltip2(d, 'bang') },
  '581-weekday': { snap: 'task-detail', apply: (d) => ruleTooltip2(d, 'weekday') },
  '581-raw': { snap: 'task-detail', apply: (d) => ruleTooltip2(d, 'raw') },
  '581-picker': { snap: 'datepicker-choices', apply: (d) => picker2(d, { rule: RULES2.bang }) },
  '581-mobile': { snap: 'mobile-datepicker', apply: (d) => picker2(d, { rule: RULES2.bang }) },

  '579-stack': { snap: 'datepicker-choices', apply: (d) => picker2(d) },
  '579-stack-focus': { snap: 'datepicker-choices', apply: (d) => picker2(d, { chosen: 8, time: '14:00', focusDay: 10 }) },
  '579-columns': { snap: 'datepicker-choices', apply: (d) => picker2(d, { layout: 'columns' }) },
  '579-columns-time': { snap: 'datepicker-choices', apply: (d) => picker2(d, { layout: 'columns', chosen: 8, time: '14:00' }) },
  '579-small': { snap: 'datepicker-choices', apply: (d) => picker2(d, { small: true, layout: 'columns' }) },
  '579-mobile': { snap: 'mobile-datepicker', apply: (d) => picker2(d) },

  '562-cmp-bar': { snap: 'today', apply: (d) => compareGauges(d, 'bar') },
  '562-ring-final': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 2, 14, 2.6); } },
  '562-ring-1b': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 1, 16); } },
  '562-ring-2b': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 2, 16, 2.8); } },
  '562-ring-2c': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 2, 16, 3.2); } },
  '562-ring-3b': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 3, 15); } },
  '562-ring-1': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 1); } },
  '562-ring-2': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 2); } },
  '562-ring-3': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 3); } },
  '562-ring-4': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 4); } },
  '562-ring-5': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 5); } },
  '562-ring-6': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); ringDesign(d, 6); } },
  '562-cmp-ring': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); styleRings(d, 'a'); } },
  '562-ring-b': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); styleRings(d, 'b'); } },
  '562-ring-c': { snap: 'today', apply: (d) => { compareGauges(d, 'ring'); styleRings(d, 'c'); } },
  '562-cmp-pill': { snap: 'today', apply: (d) => compareGauges(d, 'pill') },
  '562-v1': { snap: 'today', apply: (d) => gaugeVariant(d, 'bar') },
  '562-v2': { snap: 'today', apply: (d) => gaugeVariant(d, 'ring') },
  '562-v3': { snap: 'today', apply: (d) => gaugeVariant(d, 'pill') },
  '562-v4': { snap: 'today', apply: (d) => gaugeVariant(d, 'segments') },
  '562-v5': { snap: 'today', apply: (d) => gaugeVariant(d, 'fraction') },
  '562-v2-over': { snap: 'today', apply: (d) => gaugeVariant(d, 'ring', { est: 360, cap: 300 }) },
  '562-v3-over': { snap: 'today', apply: (d) => gaugeVariant(d, 'pill', { est: 290, cap: 300 }) },
  '562-board': {
    snap: 'board',
    apply: (d) => boardGauges(d, [null, null, { est: 149, cap: 300 }, { est: 345, cap: 360 }, { est: 200, cap: 150 }]),
  },

  '563-hover': { snap: 'today', apply: (d) => endTooltip(d, { est: 270, cap: 360, end: '19:00', unestimated: 2 }) },
  '563-hover-all': { snap: 'today', apply: (d) => endTooltip(d, { est: 149, cap: 300, end: '11:31', unestimated: 0 }) },

  '568-e1': { snap: 'inbox', apply: entryIcon },
  '568-e2': { snap: 'inbox', apply: entryPill },
  '568-e3': { snap: 'inbox-menu', apply: entryMenu },
  '568-e4': { snap: 'inbox', apply: entryRow },
  '568-c1': { snap: 'task-detail', apply: (d) => triagePanel(d) },
  '568-c2': { snap: 'composer', apply: (d) => triageComposer(d) },
  '568-c3': { snap: 'review', apply: (d) => mountTriage(d, triagePage({ total: 12, done: 0, body: triageCard({ task: TRIAGE[0], index: 1, total: 12, decided: true }) })) },
  '568-c4': { snap: 'inbox', apply: triageInline },
  '568-end-a': { snap: 'inbox', apply: (d) => inboxEmpty(d, { toastText: '12 tâches triées' }) },
  '568-end-b': {
    snap: 'review',
    apply: (d) => mountTriage(d, triagePage({ total: 12, done: 12, body: `
      <section class="reviewstep"><h2>Boîte de réception vide</h2>
        <div class="reviewbody"><div class="reviewclear"><span class="reviewclear-mark" aria-hidden="true">${I('check')}</span>
          <strong>12 tâches triées.</strong><span>9 rangées, 2 supprimées, 1 passée.</span></div></div>
      </section>
      <div class="reviewfoot"><span></span><span class="reviewcount"></span><button class="btn primary">${I('week', 'ic-sm')}Voir ma semaine</button></div>` })),
  },
});
