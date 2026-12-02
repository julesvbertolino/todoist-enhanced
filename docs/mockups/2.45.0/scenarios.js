/* Each scenario starts from a snapshot of the real app (demo mode, origin/main 2.44.0)
   and changes only what its issue changes. Markup and classes are the app's own;
   the few proposed style additions live in proposed.css. */

const I = (name, cls) => {
  const svg = ICONS[name];
  return cls ? svg.replace('class="ic"', `class="ic ${cls}"`) : svg;
};
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const frag = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const el = (html) => frag(html).firstElementChild;

function loadSnap(name) {
  return new Promise((resolve) => {
    if (window.SNAPS && SNAPS[name]) return resolve(SNAPS[name]);
    const s = document.createElement('script');
    s.src = `snaps/${name}.js`;
    s.onload = () => resolve(SNAPS[name]);
    document.head.appendChild(s);
  });
}
async function fromSnap(name, selector) {
  const snap = await loadSnap(name);
  return frag(snap.html).querySelector(selector);
}

/* The tooltip of IconTooltips (#380), placed the way it places it. */
function tip(anchor, text) {
  const bubble = el(`<div class="icontip" role="tooltip"></div>`);
  bubble.textContent = text;
  document.body.appendChild(bubble);
  const a = anchor.getBoundingClientRect();
  const b = bubble.getBoundingClientRect();
  const left = Math.min(Math.max(8, a.left + a.width / 2 - b.width / 2), innerWidth - b.width - 8);
  const below = a.bottom + 6;
  const top = below + b.height + 8 > innerHeight ? a.top - b.height - 6 : below;
  bubble.style.left = `${Math.round(left)}px`;
  bubble.style.top = `${Math.round(top)}px`;
  return bubble;
}

/* Keeps a floating menu inside the window, as useMenuPlacement does:
   slid up when it would pass the bottom, scrolling inside itself when it cannot fit. */
function fitFloating(node, margin = 12) {
  const r = node.getBoundingClientRect();
  if (r.height + margin * 2 > innerHeight) {
    node.style.top = `${margin}px`;
    node.style.maxHeight = `${innerHeight - margin * 2}px`;
    node.style.overflowY = 'auto';
  } else if (r.bottom > innerHeight - margin) {
    node.style.top = `${innerHeight - margin - r.height}px`;
  }
}

/* ---------------------------------------------------------------- #582 */
function accountMenu(doc, { demo = true } = {}) {
  const menu = $('.side-top .menu', doc);
  menu.innerHTML = `
    <button>${I('settings')}Réglages</button>
    <button>${I('tasks')}Journal</button>
    <button>${I('trend')}Tableau de bord</button>
    <button>${I('check')}Revue</button>
    <hr>
    <button>${I('sparkles')}Nouveautés<small>2.45.0</small></button>
    <button>${I('bug')}<span class="account-feedback-copy"><span>Signaler un bug ou donner son avis</span></span></button>
    <button>${I('coffee')}Offrez-moi un café</button>
    <hr>
    <button class="danger">${I('logout')}${demo ? 'Quitter la démo' : 'Déconnecter'}</button>`;
  return menu;
}

/* ---------------------------------------------------------------- #581 */
const RULES = {
  every: { face: 'Aujourd’hui', raw: 'tous les 3 jours', sentence: 'Se répète tous les 3 jours, à compter de la date prévue' },
  bang: { face: 'Aujourd’hui', raw: 'tous les! 3 jours', sentence: 'Se répète tous les 3 jours, à compter du jour où elle est terminée' },
  weekday: { face: 'Lun. 7 déc.', raw: 'tous les lundis et vendredis', sentence: 'Se répète chaque lundi et vendredi' },
  monthly: { face: 'Mar. 15 déc.', raw: 'every 15th', sentence: 'Se répète le 15 de chaque mois' },
  raw: { face: 'tous les 3e jours ouvrés sauf fériés', raw: 'tous les 3e jours ouvrés sauf fériés', sentence: null },
};
function ruleTooltip(doc, key) {
  const rule = RULES[key];
  const name = $('.namefield', doc);
  $('.namemirror span', name).textContent = 'Arroser les plantes';
  $('textarea', name).value = 'Arroser les plantes';
  $('.descview .md', doc).innerHTML = '<p>Le ficus et les deux pothos du salon.</p>';
  $$('.detail-top *', doc).forEach((n) => { if (n.children.length === 0 && n.textContent === 'Revue du jour') n.textContent = 'Arroser les plantes'; });
  const face = $('[data-prop="start"] .fselect-face', doc);
  $('.fselect-value', face).textContent = rule.face;
  const said = rule.sentence ?? rule.raw;
  face.setAttribute('aria-label', `Date de début : ${said}`);
  face.removeAttribute('title');
  face.style.background = 'var(--hover)';
  tip(face, said);
}
function repeatRow(rowsRoot, text) {
  const row = $$('.pickerrow', rowsRoot).find((r) => r.textContent.includes('Répéter'));
  row.classList.add('set');
  row.innerHTML = `<button type="button" class="opt pickerrow-open" aria-haspopup="dialog" aria-label="Répéter : ${text}"><span>${I('repeat', 'ic-sm')} Répéter</span><small title="${text}">${text}</small></button><button type="button" class="pickerrow-clear" aria-label="Ne plus répéter" title="Ne plus répéter">${I('close', 'ic-sm')}</button>`;
}

/* ---------------------------------------------------------------- #579 */
async function pickerWithMonth(doc, { chosen = 3, disabledBefore = 0, focusDay = null, time = null, height = null } = {}) {
  const picker = $('.datepicker', doc);
  const options = $('.datepicker-options', picker);
  options.lastElementChild.remove(); // "Choisir une date" disappears
  const month = (await fromSnap('datepicker-month', '.datepicker-month')).cloneNode(true);
  $('.datepicker-back', month).remove(); // and so does "Retour aux raccourcis"
  options.after(document.createElement('hr'), month);
  const days = $$('.dateday', month);
  days.forEach((d) => {
    const n = Number(d.textContent);
    const inMonth = !d.classList.contains('outside');
    d.classList.toggle('chosen', inMonth && n === chosen);
    d.setAttribute('aria-pressed', String(inMonth && n === chosen));
    if (disabledBefore && (!inMonth ? n > 20 : n < disabledBefore)) d.disabled = true;
  });
  if (time) {
    const row = $$('.pickerrow', picker).find((r) => r.textContent.includes('Heure'));
    row.classList.add('set');
    row.innerHTML = `<button type="button" class="opt pickerrow-open" aria-haspopup="dialog" aria-label="Heure : ${time}"><span>${I('clock', 'ic-sm')} Heure</span><small>${time}</small></button><button type="button" class="pickerrow-clear" aria-label="Retirer l’heure" title="Retirer l’heure">${I('close', 'ic-sm')}</button>`;
  }
  const floating = picker.closest('.popover');
  if (floating && floating.classList.contains('floating')) fitFloating(floating);
  if (focusDay) days.find((d) => !d.classList.contains('outside') && Number(d.textContent) === focusDay)?.focus();
  return picker;
}

/* ---------------------------------------------------------------- #577 */
function todayButton(doc, variant) {
  const row = $('.task-date-shortcuts', doc);
  const glyph = variant === 'B'
    ? `<span class="today-glyph">${I('calendar')}<b>3</b></span>`
    : I('calendar');
  row.prepend(el(`<button type="button" data-tooltip="Aujourd’hui" aria-label="Aujourd’hui">${glyph}</button>`));
  const pick = row.lastElementChild;
  if (variant === 'A') {
    pick.innerHTML = I('more');
    pick.dataset.tooltip = 'Choisir une date';
  }
  return row;
}

/* ---------------------------------------------------------------- #562 */
/* Fill colour from the load: neutral up to 70 %, blending to amber at 95 %, red past 100 %. */
function loadColour(pct) {
  if (pct > 100) return 'var(--late-dark)';
  if (pct >= 95) return 'var(--warn)';
  if (pct <= 70) return 'var(--faint)';
  const k = Math.round((pct - 70) / 25 * 100);
  return `color-mix(in srgb, var(--warn) ${k}%, var(--faint))`;
}
function bar(pct) {
  return `<span class="karmabar loadbar" aria-hidden="true"><i style="width:${Math.min(pct, 100)}%;background:${loadColour(pct)}"></i></span>`;
}
const fmt = (min) => { const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h${m ? ' ' + String(m).padStart(2, '0') : ''}` : `${m} min`; };
function headerGauge(doc, { est, cap, showTip = false }) {
  const btn = $('.metrics .summary-time', doc);
  const pct = Math.round(est / cap * 100);
  btn.className = `metric summary-time ${pct > 100 ? 'over' : pct >= 95 ? 'warn' : 'neutral'} has-loadbar`;
  const label = `${fmt(est)} estimées sur ${fmt(cap)} de capacité · ${pct} %`;
  btn.setAttribute('aria-label', label);
  btn.removeAttribute('title');
  btn.innerHTML = `<span><b>${fmt(est)}</b> estimées</span>${bar(pct)}`;
  if (showTip) tip(btn, label);
  return btn;
}
function calendarGauges(doc, loads) {
  const heads = $$('.calendar-day-head > div', doc).slice(1);
  heads.forEach((head, i) => {
    const l = loads[i];
    if (!l) return;
    const pct = Math.round(l.est / l.cap * 100);
    head.insertAdjacentHTML('beforeend', bar(pct));
    head.title = `${fmt(l.est)} sur ${fmt(l.cap)} · ${pct} %`;
    head.setAttribute('aria-label', `${head.textContent.trim()}, ${fmt(l.est)} sur ${fmt(l.cap)}, ${pct} %`);
  });
}
function resetCalendarScroll(doc, hour = 7) {
  const scroll = $('.calendar-scroll', doc);
  if (scroll) scroll.scrollTop = hour * 60;
  doc.scrollingElement.scrollTop = 0;
  $$('.screen, .workspace, .page', doc).forEach((n) => { n.scrollTop = 0; });
}

/* ---------------------------------------------------------------- #563 */
function setMetrics(doc, { count, est, cap, end, variant, tone = 'neutral', timed = 0 }) {
  const metrics = $('.metrics', doc);
  const pct = Math.round(est / cap * 100);
  const timedNote = timed ? ` · ${timed} tâches à heure fixe comptées dans leur créneau` : '';
  const base = `${fmt(est)} estimées · ${pct} % de votre capacité`;
  const btn = $('.summary-time', metrics);
  $('b', metrics).textContent = count;
  btn.innerHTML = `<span><b>${fmt(est)}</b> estimées</span>`;
  btn.className = `metric summary-time ${pct > 100 ? 'over' : pct >= 95 ? 'warn' : 'neutral'}`;
  if (variant === 'tooltip') {
    const label = `${base} · fin prévue vers ${end}${timedNote}`;
    btn.setAttribute('aria-label', label); btn.removeAttribute('title');
    tip(btn, `Fin prévue vers ${end}${timedNote}`);
  } else if (variant === 'inline' || variant === 'status') {
    btn.setAttribute('aria-label', base); btn.title = base;
    const metric = el(`<span class="metric summary-time ${variant === 'status' ? tone : 'neutral'}" title="Heure actuelle + temps estimé restant${timedNote}">fin vers <b>${end}</b></span>`);
    if (variant === 'status' && tone !== 'neutral') metric.innerHTML = `${I('clock', 'ic-sm')}&nbsp;fin vers <b>${end}</b>`;
    btn.after(el(`<span class="sep">·</span>`), metric);
    if (variant === 'status' && tone !== 'neutral') tip(metric, `Après votre fin de journée (18 h 00)${timedNote}`);
  } else if (variant === 'gauge') {
    headerGauge(doc, { est, cap });
    const label = `${fmt(est)} estimées sur ${fmt(cap)} · ${pct} % · fin prévue vers ${end}`;
    tip($('.summary-time', metrics), label);
  }
}

/* ---------------------------------------------------------------- #568 */
const TRIAGE = [
  { title: 'Déplacer mes tâches de Notion vers Todoist', desc: 'Exporter les bases, puis tout importer d’un coup.', est: '1 h 30', sub: 0 },
  { title: 'Préparer le dossier pour le prêt immobilier', desc: 'Rassembler les trois derniers bulletins de salaire, les relevés de compte des six derniers mois, l’avis d’imposition 2025 et l’attestation de l’employeur. Vérifier avec la banque si le compromis signé suffit ou s’il faut aussi le diagnostic énergétique, et demander à Lili de scanner ses propres justificatifs avant vendredi.', est: null, sub: 3, comments: 2 },
];
function kbd(k) { return `<kbd class="propkey" aria-hidden="true">${k}</kbd>`; }
function quietGroup(labels, pressed = -1) {
  return labels.map((l, i) => `<button class="btn quiet" aria-pressed="${i === pressed}">${l}</button>`).join('');
}
function triageCard({ task, index, total, decided = false, mobile = false }) {
  const projectFace = decided
    ? `<span class="hash" style="--marker:#ff9933;--marker-ink-l:#c87019;--marker-ink-d:#ff9933;--marker-soft:rgba(255,153,51,.12)">${I('user', 'ic-sm')}</span><span class="fselect-value">Perso / Administratif</span>`
    : `<span class="hash" style="--marker:#808080;--marker-ink-l:#808080;--marker-ink-d:#808080;--marker-soft:rgba(128,128,128,.12)">#</span><span class="fselect-value">Boîte de réception</span>`;
  const when = mobile ? ['Aujourd’hui', 'Semaine', 'Mois', 'Un jour'] : ['Aujourd’hui', 'Cette semaine', 'Ce mois-ci', 'Un jour'];
  const row = (label, key, body) => `<div class="reviewrow"><span class="reviewname as-text"><span class="review-title-line"><span class="ttitle">${label}${mobile ? '' : kbd(key)}</span></span></span><span class="reviewactions">${body}</span></div>`;
  const meta = [
    task.est ? `<span>${I('clock', 'ic-sm')}${task.est}</span>` : '',
    task.sub ? `<span>${I('subtask', 'ic-sm')}${task.sub} sous-tâches</span>` : '',
    task.comments ? `<span>${I('comment', 'ic-sm')}${task.comments}</span>` : '',
    `<span>${I('inbox', 'ic-sm')}Ajoutée il y a 4 jours</span>`,
  ].join('');
  return `
  <section class="reviewstep" aria-label="Tâche ${index} sur ${total}">
    <h2>${task.title}</h2>
    <p class="reviewask triage-desc">${task.desc}</p>
    <p class="meta triage-meta">${meta}</p>
    <div class="reviewbody">
      <div class="reviewlist triage-decisions">
        ${row('Projet', 'P', `<span class="fselect"><button type="button" class="fselect-face" aria-haspopup="listbox" aria-label="Projet">${projectFace}${I('caret', 'ic-sm')}</button></span>`)}
        ${row('Quand', 'T', quietGroup(when, decided ? 1 : -1))}
        ${row('Estimation', 'E', quietGroup(['5 min', '15 min', '30 min', '1 h', '2 h'], decided ? 3 : (task.est ? 4 : -1)))}
        ${row('Priorité', 'Y', `<div class="priopills" role="radiogroup" aria-label="Priorité">${[1, 2, 3, 4].map((p) => `<button type="button" role="radio" aria-checked="${decided ? p === 2 : p === 4}" class="priopill p${p}">${I('flag', 'ic-sm')}P${p}</button>`).join('')}</div>`)}
      </div>
    </div>
  </section>
  <div class="reviewfoot">
    <button class="btn quiet">${I('trash', 'ic-sm')}Supprimer${mobile ? '' : ' ' + kbd('⌫')}</button>
    <span class="reviewcount">${index} sur ${total}</span>
    <span style="display:inline-flex;gap:8px">
      <button class="btn quiet">Passer${mobile ? '' : ' ' + kbd('→')}</button>
      <button class="btn primary"${decided ? '' : ' disabled'}>Suivant${mobile ? '' : ' ' + kbd('↵')}${I('arrow-right', 'ic-sm')}</button>
    </span>
  </div>`;
}
function triagePage({ body, total, done }) {
  return `
  <div class="page review triage">
    <div class="reviewhead">
      <h1 class="ptitle">Trier la boîte de réception</h1>
      <div class="review-controls"><button class="btn quiet">${I('close', 'ic-sm')}Quitter${kbd('Échap')}</button></div>
    </div>
    <span class="karmabar" style="margin:0 0 18px" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Tâches triées"><i style="width:${done / total * 100}%"></i></span>
    ${body}
  </div>`;
}
function mountTriage(doc, html, { title = 'Trier' } = {}) {
  const screen = $('.screen.active', doc);
  screen.dataset.route = 'triage';
  screen.innerHTML = html;
  $$('.navitem', doc).forEach((n) => n.classList.toggle('active', n.textContent.includes('Boîte de réception')));
  const mobileTitle = $('.mobile-top strong', doc);
  if (mobileTitle) mobileTitle.textContent = title;
}
function toast(doc, message) {
  let host = $('.toasts', doc);
  if (!host) { host = el('<div class="toasts"></div>'); doc.body.appendChild(host); }
  host.innerHTML = `<div class="toastlane" role="status"><div class="toast"><span>${message}</span><button class="toastundo">Annuler</button><button class="toastclose" aria-label="Fermer">${I('close', 'ic-sm')}</button></div></div>`;
}

/* ================================================================== */
window.SCENARIOS = {
  /* #582 */
  '582-demo': { snap: 'account-menu', title: 'Menu du compte — démo', apply: (d) => accountMenu(d) },
  '582-connected': { snap: 'account-menu', title: 'Menu du compte — compte connecté', apply: (d) => accountMenu(d, { demo: false }) },
  '582-focus': { snap: 'account-menu', title: 'Menu du compte — clavier', apply: (d) => { const m = accountMenu(d); m.querySelectorAll('button')[1].focus(); } },
  '582-mobile': { snap: 'mobile-account-menu', title: 'Menu du compte — téléphone', apply: (d) => accountMenu(d) },

  /* #581 */
  '581-every': { snap: 'task-detail', apply: (d) => ruleTooltip(d, 'every') },
  '581-bang': { snap: 'task-detail', apply: (d) => ruleTooltip(d, 'bang') },
  '581-weekday': { snap: 'task-detail', apply: (d) => ruleTooltip(d, 'weekday') },
  '581-raw': { snap: 'task-detail', apply: (d) => ruleTooltip(d, 'raw') },
  '581-picker': { snap: 'datepicker-choices', apply: (d) => repeatRow(d, 'Tous les 3 jours, après achèvement') },
  '581-mobile': { snap: 'mobile-datepicker', apply: (d) => repeatRow(d, 'Tous les 3 jours, après achèvement') },

  /* #579 */
  '579-default': { snap: 'datepicker-choices', apply: (d) => pickerWithMonth(d) },
  '579-focus': { snap: 'datepicker-choices', apply: (d) => pickerWithMonth(d, { focusDay: 10 }) },
  '579-time': { snap: 'datepicker-choices', apply: (d) => pickerWithMonth(d, { chosen: 8, time: '14:00' }) },
  '579-bounded': { snap: 'datepicker-choices', apply: (d) => pickerWithMonth(d, { disabledBefore: 3 }) },
  '579-small': { snap: 'datepicker-choices', apply: (d) => pickerWithMonth(d) },
  '579-mobile': { snap: 'mobile-datepicker', apply: (d) => pickerWithMonth(d) },

  /* #577 */
  '577-a': { snap: 'row-menu', apply: (d) => todayButton(d, 'A') },
  '577-a-focus': { snap: 'row-menu', apply: (d) => todayButton(d, 'A').firstElementChild.classList.add('mock-hover') },
  '577-b': { snap: 'row-menu', apply: (d) => todayButton(d, 'B').firstElementChild.classList.add('mock-hover') },
  '577-mobile': { snap: 'mobile-row-menu', apply: (d) => todayButton(d, 'A') },

  /* #562 */
  '562-50': { snap: 'today', apply: (d) => headerGauge(d, { est: 149, cap: 300 }) },
  '562-80': { snap: 'today', apply: (d) => headerGauge(d, { est: 245, cap: 300, showTip: true }) },
  '562-97': { snap: 'today', apply: (d) => headerGauge(d, { est: 290, cap: 300 }) },
  '562-120': { snap: 'today', apply: (d) => headerGauge(d, { est: 360, cap: 300 }) },
  '562-calendar': {
    snap: 'calendar',
    apply: (d) => {
      calendarGauges(d, [{ est: 60, cap: 360 }, { est: 150, cap: 360 }, { est: 240, cap: 360 }, { est: 149, cap: 300 }, { est: 345, cap: 360 }, { est: 200, cap: 150 }, { est: 90, cap: 150 }]);
      resetCalendarScroll(d);
    },
  },
  '562-mobile': { snap: 'mobile-today', apply: (d) => headerGauge(d, { est: 290, cap: 300 }) },
  '562-mobile-cal': {
    snap: 'mobile-calendar',
    apply: (d) => {
      calendarGauges(d, [{ est: 149, cap: 300 }, { est: 345, cap: 360 }, { est: 200, cap: 150 }]);
      resetCalendarScroll(d);
    },
  },

  /* #563 */
  '563-tooltip': { snap: 'today', apply: (d) => setMetrics(d, { count: 7, est: 270, cap: 360, end: '19 h 00', variant: 'tooltip', timed: 1 }) },
  '563-inline': { snap: 'today', apply: (d) => setMetrics(d, { count: 7, est: 150, cap: 360, end: '17 h 00', variant: 'inline' }) },
  '563-status-ok': { snap: 'today', apply: (d) => setMetrics(d, { count: 7, est: 150, cap: 360, end: '17 h 00', variant: 'status' }) },
  '563-status-late': { snap: 'today', apply: (d) => setMetrics(d, { count: 9, est: 270, cap: 360, end: '19 h 00', variant: 'status', tone: 'warn' }) },
  '563-gauge': { snap: 'today', apply: (d) => setMetrics(d, { count: 7, est: 270, cap: 360, end: '19 h 00', variant: 'gauge' }) },
  '563-mobile': { snap: 'mobile-today', apply: (d) => setMetrics(d, { count: 9, est: 270, cap: 360, end: '19 h 00', variant: 'status', tone: 'warn' }) },

  /* #568 */
  '568-entry': {
    snap: 'inbox',
    apply: (d) => {
      const actions = $('.pactions', d);
      actions.prepend(el(`<button class="btn">${I('stack')}<span class="tb-label">Trier une par une</span></button>`));
    },
  },
  '568-card': { snap: 'review', apply: (d) => mountTriage(d, triagePage({ total: 12, done: 0, body: triageCard({ task: TRIAGE[0], index: 1, total: 12 }) })) },
  '568-decided': { snap: 'review', apply: (d) => mountTriage(d, triagePage({ total: 12, done: 0, body: triageCard({ task: TRIAGE[0], index: 1, total: 12, decided: true }) })) },
  '568-long': {
    snap: 'review',
    apply: (d) => {
      mountTriage(d, triagePage({ total: 12, done: 4, body: triageCard({ task: TRIAGE[1], index: 5, total: 12 }) }));
      toast(d, 'Tâche supprimée');
    },
  },
  '568-end': {
    snap: 'review',
    apply: (d) => mountTriage(d, triagePage({ total: 12, done: 12, body: `
      <section class="reviewstep"><h2>Boîte de réception vide</h2>
        <div class="reviewbody"><div class="reviewclear"><span class="reviewclear-mark" aria-hidden="true">${I('check')}</span>
          <strong>12 tâches triées.</strong><span>9 rangées, 2 supprimées, 1 passée : elle reste dans la boîte.</span></div></div>
      </section>
      <div class="reviewfoot"><span></span><span class="reviewcount"></span><button class="btn primary">Retour à la boîte de réception</button></div>` })),
  },
  '568-mobile': { snap: 'mobile-review', apply: (d) => mountTriage(d, triagePage({ total: 12, done: 0, body: triageCard({ task: TRIAGE[0], index: 1, total: 12, decided: true, mobile: true }) })) },
};
