// A Tempo · 11-fitxes.js — Fitxes (finestres): sessions, resum, fitxa del concert, persones, produccions i avisos d'absència.
// Els fitxers de js/ són scripts clàssics que comparteixen l'àmbit global i es carreguen en ordre (vegeu index.html).
'use strict';

/* ================= Sheets ================= */
let sheetClose = null;
/** Una finestra oberta des del menú del compte porta una fletxa per tornar-hi. Algunes es preparen abans d'obrir-se
 *  (les classes al calendari), per això el senyal dura uns segons i el gasta la primera finestra que s'obre. */
const SHEET_BACK = { at: 0 };
/** Al mòbil, la finestra es tanca arrossegant-la cap avall. Des de la capçalera sempre; des del contingut només si ja és a dalt
 *  de tot i no és un formulari (que ningú no perdi el que escriu per un gest). */
function sheetDrag(back) {
  const sh = back.querySelector('.sheet'), body = back.querySelector('.sheet-b');
  const form = !!body.querySelector('input:not([type=checkbox]):not([type=radio]), textarea, select');
  let y0 = null, x0 = 0, t0 = 0, dy = 0, on = false;
  sh.addEventListener('touchstart', e => {
    y0 = null;
    if (sheetLock || e.touches.length !== 1 || window.matchMedia('(min-width:700px)').matches) return;
    if (body.contains(e.target) && (form || body.scrollTop > 0)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = Date.now(); dy = 0; on = false;
  }, { passive: true });
  sh.addEventListener('touchmove', e => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (!on) {
      if (dy < 0 || Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { y0 = null; return; }
      if (dy < 8) return;
      on = true; sh.style.animation = 'none'; sh.style.transition = 'none';
    }
    e.preventDefault();
    sh.style.transform = `translateY(${Math.max(0, dy)}px)`;
  }, { passive: false });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!on) return;
    on = false;
    sh.style.transition = 'transform .24s cubic-bezier(.2,.8,.2,1)';
    if (dy > 120 || dy / (Date.now() - t0) > .7) { sh.style.transform = 'translateY(100%)'; setTimeout(closeSheet, 200); }
    else sh.style.transform = '';
  };
  sh.addEventListener('touchend', end);
  sh.addEventListener('touchcancel', end);
}
// Mentre hi ha una gravació en marxa, una finestra no es tanca sense voler: un toc fora o arrossegar-la no la perden.
let sheetLock = null;
function openSheet({ title, body, foot = '', onMount = null, wide = false }) {
  const fromMenu = Date.now() - SHEET_BACK.at < 4000;
  SHEET_BACK.at = 0;
  closeSheet(true);
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-back" data-sheet-back>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}" ${wide ? 'data-wide' : ''}>
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-h">${fromMenu ? `<button class="icon-btn sheet-up" data-act="account" aria-label="Torna a El teu compte">${ICON.left}</button>` : ''}<h2 class="h2">${esc(title)}</h2><button class="icon-btn" data-act="sheet-close" aria-label="Tanca">${ICON.close}</button></div>
      <div class="sheet-b">${body}</div>
      ${foot ? `<div class="sheet-f">${foot}</div>` : ''}
    </div></div>`;
  const back = root.firstElementChild;
  const prevFocus = document.activeElement;
  back.addEventListener('click', e => { if (e.target === back) closeSheet(); });
  // Amb el teclat, la tabulació es queda dins de la finestra (de l'últim botó torna al primer), com a qualsevol diàleg.
  const onKey = e => {
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const f = [...back.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter(x => x.getClientRects().length);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1], at = document.activeElement;
    if (!back.contains(at)) { e.preventDefault(); a.focus(); }
    else if (e.shiftKey && at === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && at === z) { e.preventDefault(); a.focus(); }
  };
  document.addEventListener('keydown', onKey);
  sheetDrag(back);
  document.body.style.overflow = 'hidden';
  sheetClose = () => { sheetLock = null; document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; root.innerHTML = ''; prevFocus?.focus?.({ preventScroll: true }); };
  const first = back.querySelector('.sheet-b input:not([type=checkbox]):not([type=file]), .sheet-b textarea');
  if (onMount) onMount(back.querySelector('.sheet'));
  if (first && window.matchMedia('(hover:hover)').matches) first.focus();
  else back.querySelector('[data-act="sheet-close"]').focus({ preventScroll: true });
  if (typeof routeSheetOpened === 'function') routeSheetOpened();
}
function closeSheet(force) { if (sheetLock && force !== true) { sheetLock(); return; } if (sheetClose) { const f = sheetClose; sheetClose = null; f(); if (typeof routeSheetClosed === 'function') routeSheetClosed(); } }

function confirmSheet(title, text, ok = 'Confirma', danger = true) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; closeSheet(); resolve(v); };
    openSheet({
      title, body: `<p class="u-m-0">${text}</p>`,
      foot: `<button class="btn" id="cf-no">Cancel·la</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cf-yes">${esc(ok)}</button>`,
      onMount: el => {
        el.querySelector('#cf-no').onclick = () => finish(false);
        el.querySelector('#cf-yes').onclick = () => finish(true);
        const prev = sheetClose;
        sheetClose = () => { prev(); if (!done) { done = true; resolve(false); } };
      },
    });
  });
}

let toastTimer = null;
function toast(msg, action) {
  // A la vista prèvia, just després d'avisar que no s'ha desat res, no surt el «Desat» de la finestra.
  if (PREVIEW && PREVIEW.blockedAt && Date.now() - PREVIEW.blockedAt < 1500 && !msg.startsWith('Vista prèvia')) return;
  const root = $('#toast-root');
  clearTimeout(toastTimer);
  root.innerHTML = `<div class="toast" role="status"><span>${esc(msg)}</span>${action ? `<button id="toast-act">${esc(action.label)}</button>` : ''}</div>`;
  if (action) $('#toast-act').onclick = () => { root.innerHTML = ''; action.run(); };
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, action ? 6000 : 2600);
}

/** Es fa ara i es pot desfer durant uns segons, en lloc de demanar confirmació. commit: el que ja no es pot desfer (esborrar
 *  els fitxers pujats) es fa quan passa l'estona sense tocar «Desfés», o en tancar l'app. */
const PENDING_COMMITS = new Set();
function undoable(msg, undo, commit) {
  let settled = false;
  const run = () => { if (settled) return; settled = true; PENDING_COMMITS.delete(run); commit?.(); };
  if (commit) PENDING_COMMITS.add(run);
  setTimeout(run, 6500);
  toast(msg, { label: 'Desfés', run: () => { if (settled) return; settled = true; PENDING_COMMITS.delete(run); undo(); render(); toast('Desfet'); } });
}
window.addEventListener('pagehide', () => { for (const f of [...PENDING_COMMITS]) f(); });

/* ---------- Sheet: session picker ---------- */
function sheetSessionPicker() {
  const list = allSessions();
  let body = '';
  for (const p of productionsSorted()) {
    const ss = list.filter(s => s.prodId === p.id);
    if (!ss.length) continue;
    body += `<div class="eyebrow prod-tone u-m-14-0-4" style="--ph:${prodHue(p)}"><i class="pdot"></i>${esc(p.name)}</div><ul class="picklist">${ss.map(s => {
      const prs = SECTIONS.filter(x => convoked(s, x.id)).map(x => progress(s, x.id));
      const done = prs.reduce((a, b) => a + b.done, 0), tot = prs.reduce((a, b) => a + b.total, 0);
      return `<li><button data-act="pick-session" data-sid="${s.id}" aria-current="${s.id === ui.sessionId}" id="pick-${s.id}">
        <span><span class="d">${longDate(s.date)}</span>${s.date === TODAY ? ' <span class="badge">Avui</span>' : ''}<br><span class="m">${esc(s.type || 'Assaig')}${s.time ? ' · ' + esc(timeRange(s)) : ''}${s.place ? ' · ' + esc(s.place) : ''}</span></span>
        <span class="mono m">${done ? `${done}/${tot}` : ''}</span></button></li>`;
    }).join('')}</ul>`;
  }
  openSheet({
    title: 'Tria la sessió', body,
    foot: `<button class="btn btn-ghost" data-act="pick-today">Ves a avui</button><span class="spacer"></span>${canProd() ? '<button class="btn btn-primary" data-act="session-new">+ Nova sessió</button>' : ''}`,
    onMount: el => { const c = el.querySelector('[aria-current="true"]'); if (c) setTimeout(() => c.scrollIntoView({ block: 'center' }), 30); },
  });
}

/* ---------- Sheet: summary ---------- */
function summaryText(session, secs) {
  const prod = S.productions.get(session.prodId);
  const lines = [`${prodNames(session)} — ${session.type || 'Assaig'} ${ddmm(session.date)}${session.time ? ' ' + timeRange(session) : ''}`];
  for (const sec of secs) {
    if (!convoked(session, sec)) continue;
    const ms = membersOf(sec);
    const groups = { P: [], R: [], FNJ: [], FJ: [], NP: [], none: [] };
    for (const m of ms) { const mk = effMark(session, m); groups[mk ? mk.s : 'none'].push({ m, mk }); }
    lines.push('', `${SEC[sec].name.toUpperCase()} · ${groups.P.length + groups.R.length}/${ms.length - groups.NP.length} hi són`);
    if (groups.R.length) lines.push(`Retards: ${groups.R.map(({ m, mk }) => `${m.name}${mk.min ? ` (${mk.min}′)` : ''}`).join(', ')}`);
    if (groups.FNJ.length) lines.push(`Faltes no justificades: ${groups.FNJ.map(({ m, mk }) => m.name + (mk.note ? ` (${mk.note})` : '')).join(', ')}`);
    if (groups.FJ.length) lines.push(`Faltes justificades: ${groups.FJ.map(({ m, mk }) => m.name + (mk.note ? ` (${mk.note})` : '')).join(', ')}`);
    if (groups.none.length) lines.push(`Sense marcar: ${groups.none.map(({ m }) => m.name).join(', ')}`);
    if (!groups.R.length && !groups.FNJ.length && !groups.FJ.length && !groups.none.length) lines.push('Tothom present i puntual.');
  }
  return lines.join('\n');
}
function sheetSummary(initial) {
  const cur = sessionById(ui.sessionId);
  if (!cur) return;
  let scope = initial === 'all' ? 'all' : 'sec';
  const text = () => summaryText(cur, scope === 'sec' ? [ui.section] : SECTIONS.map(x => x.id));
  openSheet({
    title: 'Resum de la llista',
    body: `<div class="pickers u-mb-10">
        <button class="pick" aria-pressed="${scope === 'sec'}" data-scope="sec">${SEC[ui.section].name}</button>
        <button class="pick" aria-pressed="${scope === 'all'}" data-scope="all">${capz(V.tot)}</button></div>
      <textarea class="summary-pre" id="summary-text" readonly aria-label="El resum, per copiar">${esc(text())}</textarea>
      <p class="muted u-fs-t-13 u-m-8-0-0">Copia’l i envia’l al grup de WhatsApp o a la direcció.</p>`,
    foot: `<button class="btn btn-primary" id="copy-summary">Copia el resum</button>`,
    onMount: el => {
      el.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => {
        scope = b.dataset.scope;
        el.querySelectorAll('[data-scope]').forEach(x => x.setAttribute('aria-pressed', x === b));
        el.querySelector('#summary-text').value = text();
      });
      el.querySelector('#copy-summary').onclick = async () => {
        const ta = el.querySelector('#summary-text');
        try { await navigator.clipboard.writeText(ta.value); toast('Resum copiat'); }
        catch { ta.focus(); ta.select(); try { document.execCommand('copy') ? toast('Resum copiat') : toast('Selecciona el text i copia’l'); } catch { toast('Selecciona el text i copia’l'); } }
      };
    },
  });
}

/* ---------- Sheet: session edit ---------- */
/* ---------- Fitxa del concert (o de l'actuació) ---------- */
// info.steps = [{ time, what, where }]: l'horari del dia (recollida de material, trobada, autocar, prova de so, concert, tornada).
// s.bus = la convocatòria pregunta si van amb l'autocar o pel seu compte (rsvp.transport = bus | own).
// s.tasks = [{ id, label, need }]: feines per a voluntaris (carregar material…); qui s'hi apunta queda a rsvp.tasks.
const INFO_FIELDS = [['call', 'Convocatòria'], ['dress', 'Vestuari'], ['meet', 'Punt de trobada'], ['bring', 'Cal portar'], ['extra', 'Altres indicacions']];
const infoSteps = s => ((s && s.info && s.info.steps) || []).filter(x => x.time || x.what);
const hasInfo = s => !!(s && s.info && (INFO_FIELDS.some(([k]) => s.info[k]) || infoSteps(s).length));
function infoSummary(s) {
  const i = s.info || {};
  return [i.call && `Convocatòria ${i.call}`, infoSteps(s).length && 'horari del dia', i.dress && 'vestuari', i.meet && 'punt de trobada', i.bring && 'què cal portar'].filter(Boolean).join(' · ');
}
/* ---------- El lloc, amb el mapa ---------- */
// Un lloc que no és l'habitual (la sala d'assaig on es fa gairebé tot) s'obre al mapa del mòbil en tocar-lo.
function usualPlace() {
  const n = new Map();
  for (const s of allSessions()) { const k = normText(s.place || ''); if (k) n.set(k, (n.get(k) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
const mapUrl = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p)}`;
const placeLink = p => !p ? '' : normText(p) === usualPlace() ? esc(p) : `<a class="map-link" href="${mapUrl(p)}" target="_blank" rel="noopener">${esc(p)}</a>`;
function fitxaHtml(s) {
  const rows = [['Quan', `${longDate(s.date)}${s.time ? ` · ${timeRange(s)}` : ''}`], ...(s.mins ? [['Assaig', `${fmtMinsLong(s.mins)} en total`]] : []), ...(s.place ? [['On', s.place]] : []),
    ...INFO_FIELDS.filter(([k]) => s.info?.[k]).map(([k, l]) => [l, s.info[k]])];
  const steps = infoSteps(s);
  return `<dl class="fitxa">${rows.map(([l, v]) => `<div class="${l === 'Convocatòria' ? 'key' : ''}"><dt>${l}</dt><dd>${l === 'On' ? placeLink(v) : linkify(v)}</dd></div>`).join('')}</dl>
    ${steps.length ? `<div class="section-title u-mt-14"><h2 class="h2">Horari del dia</h2></div><ol class="steps">${steps.map(x => `<li><span class="mono">${esc(x.time || '')}</span><span><b>${esc(x.what || '')}</b>${x.where ? `<small>${esc(x.where)}</small>` : ''}</span></li>`).join('')}</ol>` : ''}`;
}
/** El temps d'assaig: 335 → «5:35» (per escriure'l) i «5 h 35 min» (per llegir-lo). */
const fmtMins = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
const fmtMinsLong = n => [Math.floor(n / 60) ? `${Math.floor(n / 60)} h` : '', n % 60 ? `${n % 60} min` : ''].filter(Boolean).join(' ');
/** «5:35», «5.5», «5,5» o «335 min» → minuts (0 si no s'entén o no té sentit). */
function parseMins(t) {
  const x = String(t || '').trim().toLowerCase().replace(/\s+/g, '');
  let m = x.match(/^(\d{1,2})[:h](\d{1,2})?(min)?$/);
  if (m) return Math.min(24 * 60, +m[1] * 60 + (+m[2] || 0)) || 0;
  m = x.match(/^(\d{1,4})min$/);
  if (m) return Math.min(24 * 60, +m[1]) || 0;
  m = x.match(/^(\d{1,2}(?:[.,]\d+)?)h?$/);
  return m ? Math.min(24 * 60, Math.round(parseFloat(m[1].replace(',', '.')) * 60)) || 0 : 0;
}
const stepsText = s => infoSteps(s).map(x => `${x.time || ''} ${x.what || ''}${x.where ? ` (${x.where})` : ''}`.trim()).join('\n');
/** De quina corda és qui mira el pla: veu primer el que li toca (l'equip ho veu tot). */
const planSec = s => { const me = S.members.get(myMemberId()); return me && !canEdit() && convoked(s, me.section) ? me.section : ''; };
function sheetSessionInfo(sid) {
  const s = sessionById(sid);
  if (!s) return;
  const prod = S.productions.get(s.prodId);
  // Qui hi és convocat pot avisar des d'aquí que no hi anirà o que arribarà tard (les files d'Inici obren aquesta fitxa).
  const me = S.members.get(myMemberId());
  const canWarn = me && s.date >= TODAY && convoked(s, me.section) && !isOut(s, me) && !s.rsvp;
  const mineAb = canWarn ? myAbsence(s, me) : undefined;
  const absenceAct = canWarn
    ? mineAb ? `<span class="st-pill st-${mineAb.status}">${mineAb.kind === 'late' ? 'Has avisat que arribaràs tard' : 'Has avisat que no hi vas'}</span>`
      : `<button class="btn btn-primary" data-act="absence-new" data-sid="${esc(s.id)}">Avisa d’una absència o retard</button>` : '';
  const text = [`${s.type || 'Assaig'} · ${prodNames(s)}`, `${longDate(s.date)}${s.time ? ` · ${timeRange(s)}` : ''}`, partsLine(s), s.place ? `Lloc: ${s.place}` : '',
    ...INFO_FIELDS.filter(([k]) => s.info?.[k]).map(([k, l]) => `${l}: ${s.info[k]}`), infoSteps(s).length ? `Horari:\n${stepsText(s)}` : '', s.note || ''].filter(Boolean).join('\n');
  openSheet({
    title: s.type || 'Sessió',
    body: `${prod && prod.poster && isShow(s) ? `<button class="poster-banner" data-act="poster" data-pid="${esc(prod.id)}" aria-label="Cartell de ${esc(prod.name)}"><img src="${esc(prod.poster)}" alt=""></button>` : ''}<div class="prod-band prod-tone" style="${sessionHues(s)}"><h2 class="h2"><i class="pdot"></i>${esc(prodNames(s))}</h2><span class="eyebrow">${esc(s.type || 'Assaig')}</span></div>
      ${partsLine(s) ? `<p class="fitxa-parts"><span class="mono">${esc(partsLine(s))}</span></p>` : ''}
      ${fitxaHtml(s)}
      ${s.note ? `<p class="fitxa-note">${esc(s.note)}</p>` : ''}
      ${planOf(s) || canProd() ? `<div class="section-title u-mt-16"><h2 class="h2">${isShow(s) ? 'Programa' : s.date < TODAY ? 'Què s’hi va treballar' : 'Pla d’assaig'}</h2>${canProd() ? `<button class="btn btn-sm" data-act="plan-edit" data-sid="${s.id}">${planOf(s) ? 'Edita’l' : 'Fes-lo'}</button>` : ''}</div>
        ${planHtml(s, false, planSec(s)) || `<p class="muted u-fs-t-13 u-m-0">${isShow(s) ? 'Encara no hi ha programa: quines obres es cantaran i en quin ordre.' : 'Encara no hi ha pla: quines obres i quins compassos s’assajaran.'}</p>`}` : ''}
      ${tasksBlock(s)}
      ${isShow(s) ? balanceBlock(s) + seatingBlock(s) : ''}`,
    foot: `${canProd() ? `<button class="btn" data-act="session-edit" data-sid="${s.id}">Edita</button>` : ''}${canProd() && isShow(s) ? `<button class="btn" data-act="participants" data-sid="${s.id}">Llista de participants</button>` : ''}<span class="spacer"></span>${absenceAct ? `<button class="btn" id="fx-copy">Copia per al grup</button>${absenceAct}` : '<button class="btn btn-primary" id="fx-copy">Copia per al grup</button>'}`,
    onMount: el => {
      el.querySelector('#fx-copy').onclick = () => copyText(text + (planOf(s) ? `\n\nPla d’assaig:\n${planText(s)}` : ''), 'Fitxa copiada');
    },
  });
}
function fitxaChip(s) {
  if (hasInfo(s)) return `<button class="fitxa-chip" data-act="session-info" data-sid="${s.id}">${ICON.info}<span><b>${isShow(s) ? `Fitxa ${V.sh.del}` : 'Fitxa de la sessió'}</b><small>${esc(infoSummary(s))}</small></span></button>`;
  if (canProd() && isShow(s)) return `<button class="fitxa-chip is-empty" data-act="session-edit" data-sid="${s.id}">${ICON.info}<span><b>Afegeix la fitxa ${V.sh.del}</b><small>Convocatòria, vestuari, punt de trobada…</small></span></button>`;
  return '';
}
/** Com es diu una sessió en un desplegable: «15/11 dg · Assaig · Oratori». */
const sessionLabel = s => [`${ddmm(s.date)} ${wdShort(s.date)}`, s.type || 'Assaig', prodShort(S.productions.get(s.prodId) || {})].filter(Boolean).join(' · ');
function sheetSession(sid, presetProd, presetDate) {
  const existing = sid ? sessionById(sid) : null;
  const prods = productionsByNow();
  if (!prods.length) { toast('Primer crea una producció'); ui.tab = 'gestio'; ui.manage = 'produccions'; closeSheet(); render(); return; }
  const firstProd = presetProd || (ui.calProd !== 'all' ? ui.calProd : currentProductionId());
  const cur = existing || { id: uid('s'), date: presetDate || TODAY, time: '20:30', end: '22:30', type: 'Assaig', place: S.productions.get(firstProd)?.place || '', note: '', sections: [], prodId: firstProd };
  // Per copiar la fitxa d'una altra sessió (les més recents, primer).
  const infoFrom = allSessions().filter(x => x.id !== cur.id && hasInfo(x)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const secs = new Set(cur.sections && cur.sections.length ? cur.sections : SECTIONS.map(x => x.id));
  // Les produccions de la sessió, en l'ordre de l'assaig (un assaig compartit: la primera estona d'una i l'última d'una altra,
  // amb l'hora del canvi). La primera és on es desa la sessió; les altres, alsoIn; i l'ordre, parts (vegeu sessionSlots).
  const parts = sessionSlots(cur) ? clone(cur.parts).filter(x => S.productions.has(x.p)) : sessionProds(cur).filter(id => S.productions.has(id)).map(p => ({ p }));
  if (!parts.length) parts.push({ p: prods[0].id });
  openSheet({
    title: existing ? 'Edita la sessió' : 'Nova sessió',
    body: `<div class="kv">
      <div class="field"><span>Producció</span><div class="se-parts" id="se-parts"></div>
        <button type="button" class="btn btn-sm u-w-max-content" id="se-part-add">+ Una altra producció en aquest assaig</button>
        <small id="se-parts-h"></small></div>
      <div class="row2"><label class="field"><span>Data</span><input class="inp" id="se-date" type="date" value="${cur.date}"></label>
      <label class="field"><span>Tipus</span><select class="inp" id="se-type">${[...new Set([...TYPES, cur.type].filter(Boolean))].map(t => `<option ${t === cur.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
      <div class="row2"><label class="field"><span>Hora d’inici</span><input class="inp" id="se-time" type="time" value="${esc(cur.time || '')}"></label>
      <label class="field"><span>Hora de final</span><input class="inp" id="se-end" type="time" value="${esc(cur.end || '')}"></label></div>
      <label class="field"><span>Temps d’assaig (opcional)</span><input class="inp u-maxw-170" id="se-mins" type="text" inputmode="decimal" value="${cur.mins ? esc(fmtMins(cur.mins)) : ''}" placeholder="p. ex. 5:35">
        <small>Per a un cap de setmana o una jornada amb pauses i àpats: les hores que s’assaja de debò, en hores i minuts. És el que compta a l’assistència. En blanc, de l’hora d’inici a la de final.</small></label>
      <label class="field"><span>Lloc</span><input class="inp" id="se-place" type="text" maxlength="60" value="${esc(cur.place || '')}" placeholder="Sala d’assaig"></label>
      <div class="field"><span>${V.Sections} convocades</span><div class="pickers" id="se-secs">${SECTIONS.map(x => secPick(x, secs.has(x.id))).join('')}</div></div>
      <div class="toggle-row"><span><b>Demana confirmació</b><br><span class="muted u-fs-t-13">Els ${V.members} convocats responen si hi seran</span></span><label class="switch"><input type="checkbox" id="se-rsvp" ${cur.rsvp ? 'checked' : ''}><span></span></label></div>
      <div id="se-rsvp-more" ${cur.rsvp ? '' : 'hidden'} class="u-d-grid u-gap-12">
        <label class="field"><span>Respondre abans del (opcional)</span><input class="inp" id="se-rsvpby" type="date" value="${esc(cur.rsvpBy || '')}"></label>
        <div class="toggle-row"><span><b>Hi ha autocar</b><br><span class="muted u-fs-t-13">Qui diu que hi serà, diu també si va amb l’autocar o pel seu compte</span></span><label class="switch"><input type="checkbox" id="se-bus" ${cur.bus ? 'checked' : ''}><span></span></label></div>
        <div class="field"><span>Feines per a voluntaris (opcional)</span><div id="se-tasks" class="u-d-grid u-gap-6"></div><button type="button" class="btn btn-sm u-w-max-content u-mt-6" id="se-task-add">+ Feina</button>
          <small>P. ex. «Carregar i descarregar el material» · 4 persones. Qui confirma s’hi pot apuntar.</small></div>
      </div>
      <label class="field"><span>Nota</span><input class="inp" id="se-note" type="text" maxlength="80" value="${esc(cur.note || '')}" placeholder="p. ex. Portar partitures del Gloria"></label>
      <details class="fitxa-edit" id="se-fitxa" ${isShow(cur) || hasInfo(cur) ? 'open' : ''}>
        <summary><span><b>Fitxa ${V.sh.del}</b><br><span class="muted u-fs-t-13">Convocatòria, vestuari, punt de trobada… La veuen tots els convocats.</span></span>${ICON.chev}</summary>
        <div class="kv u-mt-12">
          ${infoFrom.length ? `<label class="field"><span>Copia la fitxa d’una altra sessió</span><select class="inp" id="se-copy"><option value="">Tria’n una…</option>${infoFrom.map(x => `<option value="${esc(x.id)}">${esc(sessionLabel(x))}</option>`).join('')}</select><small>Omple els camps de sota. Fins que no desis, no canvia res.</small></label>` : ''}
          <label class="field"><span>Hora de convocatòria</span><input class="inp u-maxw-170" id="se-call" type="time" value="${esc(cur.info?.call || '')}"><small>A quina hora han de ser-hi els ${V.members}.</small></label>
          <label class="field"><span>Vestuari</span><input class="inp" id="se-dress" type="text" maxlength="100" value="${esc(cur.info?.dress || '')}" placeholder="p. ex. Uniforme negre i fulard lila"></label>
          <label class="field"><span>Punt de trobada</span><input class="inp" id="se-meet" type="text" maxlength="100" value="${esc(cur.info?.meet || '')}" placeholder="p. ex. Entrada d’artistes, c. Sant Pere Més Alt"></label>
          <label class="field"><span>Cal portar</span><input class="inp" id="se-bring" type="text" maxlength="120" value="${esc(cur.info?.bring || '')}" placeholder="p. ex. Carpeta negra, partitures i aigua"></label>
          <div class="field"><span>Horari del dia (opcional)</span><div id="se-steps" class="u-d-grid u-gap-8"></div><button type="button" class="btn btn-sm u-w-max-content u-mt-6" id="se-step-add">+ Pas</button>
            <small>Cada pas amb l’hora, què es fa i on: recollida de material, trobada, sortida de l’autocar, prova de so, concert, tornada…</small></div>
          <label class="field"><span>Altres indicacions</span><textarea class="inp u-minh-70" id="se-extra" maxlength="800" placeholder="p. ex. Porteu el DNI per a l’acreditació. Qui vingui en cotxe, aparqueu al pàrquing de la T1.">${esc(cur.info?.extra || '')}</textarea></label>
        </div>
      </details>
    </div>`,
    foot: `${existing ? '<button class="btn btn-danger-ghost" id="se-del">Esborra</button>' : ''}<span class="spacer"></span><button class="btn" data-act="sheet-close">Cancel·la</button><button class="btn btn-primary" id="se-save">Desa</button>`,
    onMount: el => {
      el.querySelectorAll('#se-secs .pick').forEach(b => b.onclick = () => {
        const on = b.getAttribute('aria-pressed') !== 'true';
        if (!on && el.querySelectorAll('#se-secs .pick[aria-pressed="true"]').length === 1) return;
        b.setAttribute('aria-pressed', on);
      });
      // Les produccions de l'assaig, en ordre: cadascuna amb l'hora en què es passa a la següent.
      const readParts = () => {
        el.querySelectorAll('#se-parts [data-part]').forEach(x => { if (parts[+x.dataset.part]) parts[+x.dataset.part].p = x.value; });
        el.querySelectorAll('#se-parts [data-cut]').forEach(x => { const p = parts[+x.dataset.cut]; if (p) p.to = x.value; });
        parts.forEach((x, i) => { if (!x.to || i === parts.length - 1) delete x.to; });
      };
      // L'esborrany, per veure com queda repartit: «20:00–21:15 Oratori · 21:15–22:30 Sant Esteve».
      const draft = () => ({ time: el.querySelector('#se-time').value, end: el.querySelector('#se-end').value, mins: parseMins(el.querySelector('#se-mins').value.trim()) || 0,
        prodId: parts[0].p, alsoIn: parts.slice(1).map(x => x.p), parts });
      const hintParts = () => {
        readParts();
        const h = el.querySelector('#se-parts-h');
        h.hidden = parts.length < 2;
        if (parts.length < 2) return;
        const line = partsLine(draft());
        h.innerHTML = `${line ? `<b>${esc(line)}</b><br>` : ''}Qui arriba tard ho perd de la primera; qui marxa abans, de l’última. A les estadístiques i a la norma, cada producció hi compta pel seu tros; a tota la temporada, l’assaig sencer.${parts.slice(0, -1).some(x => !x.to) ? ' Sense hora de canvi, a parts iguals.' : ''}`;
      };
      const hhmm = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      const half = i => {
        // L'hora del canvi que es proposa: la meitat del tros que queda (arrodonida a 5 minuts).
        const a = clockMins(i ? parts[i - 1].to : '') ?? clockMins(el.querySelector('#se-time').value), z = clockMins(el.querySelector('#se-end').value);
        return a == null || z == null || z - a < 10 ? '' : hhmm(Math.round((a + (z - a) / 2) / 5) * 5);
      };
      const nm = id => esc(S.productions.get(id)?.name || '');
      const paintParts = () => {
        const n = parts.length, used = new Set(parts.map(x => x.p));
        el.querySelector('#se-parts').innerHTML = parts.map((x, i) => `<div class="se-part">
          <div class="se-part-r"><select class="inp" id="${i ? `se-prod-${i}` : 'se-prod'}" data-part="${i}" aria-label="${n > 1 ? `Producció de ${!i ? 'la primera estona' : i === n - 1 ? 'l’última estona' : 'l’estona següent'}` : 'Producció'}">${prods.map(p => `<option value="${p.id}" ${p.id === x.p ? 'selected' : used.has(p.id) ? 'disabled' : ''}>${esc(p.name)}</option>`).join('')}</select>
          ${n > 1 ? `<button type="button" class="icon-btn" data-rm-part="${i}" aria-label="Treu ${nm(x.p)} de l’assaig">${ICON.close}</button>` : ''}</div>
          ${i < n - 1 ? `<div class="se-cut"><label><span>Canvi a les</span><input class="inp" type="time" data-cut="${i}" value="${esc(x.to || '')}"></label><button type="button" class="btn btn-sm" data-swap="${i}" aria-label="Canvia l’ordre: ${nm(parts[i + 1].p)} primer i ${nm(x.p)} després">⇅ Canvia l’ordre</button></div>` : ''}
        </div>`).join('');
        el.querySelector('#se-part-add').hidden = n >= prods.length;
        el.querySelectorAll('#se-parts [data-part]').forEach(x => x.onchange = () => {
          // En una sessió nova, si es canvia la primera producció, també el lloc habitual.
          if (!existing && x.dataset.part === '0') { const place = el.querySelector('#se-place'), was = S.productions.get(parts[0].p)?.place || ''; if (!place.value.trim() || place.value.trim() === was) place.value = S.productions.get(x.value)?.place || ''; }
          readParts(); paintParts();
        });
        el.querySelectorAll('[data-rm-part]').forEach(b => b.onclick = () => { readParts(); parts.splice(+b.dataset.rmPart, 1); delete parts[parts.length - 1].to; paintParts(); });
        el.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => { readParts(); const i = +b.dataset.swap, p = parts[i].p; parts[i].p = parts[i + 1].p; parts[i + 1].p = p; paintParts(); });
        hintParts();
      };
      el.querySelector('#se-part-add').onclick = () => {
        readParts();
        const free = prods.find(p => !parts.some(x => x.p === p.id));
        if (!free) return;
        const to = half(parts.length - 1);
        if (to) parts[parts.length - 1].to = to;
        parts.push({ p: free.id });
        paintParts();
        el.querySelector(`#se-prod-${parts.length - 1}`)?.focus();
      };
      el.querySelector('#se-parts').addEventListener('input', hintParts);
      for (const k of ['#se-time', '#se-end', '#se-mins']) el.querySelector(k).addEventListener('input', hintParts);
      paintParts();
      el.querySelector('#se-rsvp').onchange = e => { el.querySelector('#se-rsvp-more').hidden = !e.target.checked; };
      const steps = clone(cur.info?.steps || []), tasks = clone(cur.tasks || []);
      const readRows = () => {
        el.querySelectorAll('#se-steps [data-i]').forEach(r => { const x = steps[+r.dataset.i]; if (x) { x.time = r.querySelector('[data-f="time"]').value; x.what = r.querySelector('[data-f="what"]').value.trim(); x.where = r.querySelector('[data-f="where"]').value.trim(); } });
        el.querySelectorAll('#se-tasks [data-i]').forEach(r => { const x = tasks[+r.dataset.i]; if (x) { x.label = r.querySelector('[data-f="label"]').value.trim(); x.need = +r.querySelector('[data-f="need"]').value || 0; } });
      };
      const paintRows = () => {
        el.querySelector('#se-steps').innerHTML = steps.map((x, i) => `<div class="step-row" data-i="${i}"><input class="inp" data-f="time" type="time" value="${esc(x.time || '')}" aria-label="Hora">
          <input class="inp" data-f="what" maxlength="80" value="${esc(x.what || '')}" placeholder="Què (p. ex. Sortida de l’autocar)"><button type="button" class="icon-btn" data-rm-step="${i}" aria-label="Treu-lo">${ICON.close}</button>
          <input class="inp" data-f="where" maxlength="80" value="${esc(x.where || '')}" placeholder="On (opcional)"></div>`).join('');
        el.querySelector('#se-tasks').innerHTML = tasks.map((x, i) => `<div class="sec-row u-d-flex u-gap-6 u-ai-center" data-i="${i}"><input class="inp u-flex-1 u-minw-0" data-f="label" maxlength="80" value="${esc(x.label || '')}" placeholder="Feina">
          <input class="inp u-w-74" data-f="need" type="number" min="1" max="99" inputmode="numeric" value="${esc(String(x.need || ''))}" aria-label="Quantes persones"><button type="button" class="icon-btn" data-rm-task="${i}" aria-label="Treu-la">${ICON.close}</button></div>`).join('');
        el.querySelectorAll('[data-rm-step]').forEach(b => b.onclick = () => { readRows(); steps.splice(+b.dataset.rmStep, 1); paintRows(); });
        el.querySelectorAll('[data-rm-task]').forEach(b => b.onclick = () => { readRows(); tasks.splice(+b.dataset.rmTask, 1); paintRows(); });
      };
      paintRows();
      el.querySelector('#se-copy')?.addEventListener('change', e => {
        const from = sessionById(e.target.value);
        if (!from) return;
        for (const [k] of INFO_FIELDS) el.querySelector(`#se-${k}`).value = from.info?.[k] || '';
        steps.splice(0, steps.length, ...clone(from.info?.steps || []));
        paintRows();
        toast('Fitxa copiada. Revisa-la i desa.');
      });
      el.querySelector('#se-step-add').onclick = () => { readRows(); steps.push({ time: '', what: '', where: '' }); paintRows(); };
      el.querySelector('#se-task-add').onclick = () => { readRows(); tasks.push({ id: uid('tk'), label: '', need: 2 }); paintRows(); };
      el.querySelector('#se-type').onchange = e => { if (SHOWS.has(e.target.value)) el.querySelector('#se-fitxa').open = true; };
      el.querySelector('#se-save').onclick = () => {
        const date = el.querySelector('#se-date').value;
        if (!date) { toast('Indica la data de la sessió'); return; }
        const chosen = $$('#se-secs .pick[aria-pressed="true"]', el).map(b => b.dataset.sec);
        const next = {
          id: cur.id, date, time: el.querySelector('#se-time').value, end: el.querySelector('#se-end').value, type: el.querySelector('#se-type').value,
          place: el.querySelector('#se-place').value.trim(), note: el.querySelector('#se-note').value.trim(),
        };
        if (chosen.length && chosen.length < SECTIONS.length) next.sections = chosen;
        const mn = el.querySelector('#se-mins').value.trim();
        if (mn) { const v = parseMins(mn); if (!v) { toast('Escriu el temps d’assaig com a 5:35 (hores i minuts)'); return; } next.mins = v; }
        for (const k of ['plan', 'seating']) if (existing && existing[k]) next[k] = existing[k];
        readParts();
        const prodId = parts[0].p;
        if (parts.length > 1) {
          // Les hores de canvi: entre l'inici i el final, i cadascuna després de l'anterior.
          const a = clockMins(next.time), z = clockMins(next.end);
          let prev = a;
          for (const x of parts.slice(0, -1)) {
            if (!x.to) continue;
            const c = clockMins(x.to);
            if (a == null || z == null || z <= a) { toast('Per posar l’hora del canvi, cal l’hora d’inici i la de final'); return; }
            if (c <= prev || c >= z) { toast(`El canvi de les ${x.to} ha de ser entre ${prev === a ? 'l’inici' : 'l’anterior canvi'} i el final`); return; }
            prev = c;
          }
          next.alsoIn = parts.slice(1).map(x => x.p);
          next.parts = parts.map(x => x.to ? { p: x.p, to: x.to } : { p: x.p });
        }
        readRows();
        if (el.querySelector('#se-rsvp').checked) {
          next.rsvp = true; const by = el.querySelector('#se-rsvpby').value; if (by) next.rsvpBy = by;
          if (el.querySelector('#se-bus').checked) next.bus = true;
          const ts = tasks.filter(x => x.label);
          if (ts.length) next.tasks = ts;
        }
        const info = Object.fromEntries(INFO_FIELDS.map(([k]) => [k, el.querySelector(`#se-${k}`).value.trim()]).filter(([, v]) => v));
        const st = steps.filter(x => x.time || x.what).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
        if (st.length) info.steps = st;
        if (Object.keys(info).length) next.info = info;
        if (existing && existing.prodId !== prodId) {
          const old = clone(S.productions.get(existing.prodId));
          old.sessions = (old.sessions || []).filter(s => s.id !== cur.id);
          saveProduction(old);
        }
        const p = clone(S.productions.get(prodId));
        p.sessions = (p.sessions || []).filter(s => s.id !== cur.id).concat(next).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
        saveProduction(p);
        closeSheet();
        toast(existing ? 'Sessió desada' : 'Sessió creada');
        render();
      };
      const del = el.querySelector('#se-del');
      if (del) del.onclick = async () => {
        const marked = SECTIONS.some(x => hasData(existing, x.id));
        if (marked && !await confirmSheet('Esborrar la sessió?', `${longDate(existing.date)} ja té llista passada; també se n’esborrarà l’assistència.`, 'Esborra la sessió')) return;
        const before = clone(S.productions.get(existing.prodId));
        const p = clone(S.productions.get(existing.prodId));
        p.sessions = (p.sessions || []).filter(s => s.id !== existing.id);
        saveProduction(p);
        removeMany(SECTIONS.map(x => ['attendance', attKey(existing.id, x.id)]).filter(([, k]) => S.attendance.has(k)));
        if (ui.sessionId === existing.id) ui.sessionId = null;
        closeSheet();
        if (marked) toast('Sessió esborrada');
        else undoable('Sessió esborrada', () => saveProduction(before));
        render();
      };
    },
  });
}

/* ---------- Sheet: member ---------- */
// La fitxa de la plantilla. L'administració hi dona accés a l'app posant-hi el correu (vegeu 12-persones.js): no cal
// tornar a afegir la persona. «Cap de corda» és alhora la marca de la llista i el permís del seu compte per passar llista.
function sheetMember(mid, sec) {
  const existing = mid ? S.members.get(mid) : null;
  if (isAdmin()) ensureStaff();
  const m = existing ? clone(existing) : { id: uid('m'), name: '', section: SEC_MAP[sec] ? sec : ui.section, leader: false, active: true, phone: '', notes: '', joined: TODAY };
  const acc0 = existing ? accountFor(m.id) : null;
  // Si el compte en té el permís, és cap de corda encara que la fitxa no ho digués (dades d'abans).
  const leadNow = existing ? leadsOwn(m, acc0) || !!m.leader : false;
  const leadLocked = !!acc0 && !isAdmin();
  const leadHint = () => acc0 ? `Passa llista de la seva ${V.section} i en rep les absències.${leadLocked ? ' Ho canvia l’administració.' : ''}`
    : isAdmin() ? `Passa llista de la seva ${V.section}. Des del mòbil, quan tingui accés: posa-li el correu aquí sota.`
    : `Surt a la llista com a ${V.leader}. Per passar-la des del mòbil, l’administració li ha de donar accés.`;
  openSheet({
    title: existing ? V.Member : `Nou ${V.member}`,
    body: `<div class="kv">
      <label class="field"><span>Nom i cognoms</span><input class="inp" id="me-name" type="text" maxlength="60" value="${esc(m.name)}" autocomplete="off"></label>
      <div class="field"><span>${V.Section}</span><div class="pickers" id="me-sec">${SECTIONS.map(x => secPick(x, m.section === x.id)).join('')}</div></div>
      <div class="field"><span>${V.Part} dins la ${V.section}</span><div class="pickers" id="me-part"><button type="button" class="pick" data-part="" aria-pressed="${!m.part}">Sense</button>${PARTS.map(v => `<button type="button" class="pick" data-part="${v}" aria-pressed="${m.part === v}">${v}</button>`).join('')}</div></div>
      <div class="toggle-row"><span><b>${V.Leader}</b><br><span class="muted u-fs-t-13">${leadHint()}</span></span><label class="switch"><input type="checkbox" id="me-leader" ${leadNow ? 'checked' : ''} ${leadLocked ? 'disabled' : ''}><span></span></label></div>
      ${isAdmin() ? memberAccessHtml(acc0) : ''}
      <fieldset class="fieldset"><legend>Baixes temporals</legend>
        <div id="me-leaves" class="u-d-grid u-gap-6"></div>
        <div class="row3"><label class="field"><span>Des del</span><input class="inp" id="lv-from" type="date"></label><label class="field"><span>Fins al</span><input class="inp" id="lv-to" type="date"></label></div>
        <label class="field"><span>Motiu</span><input class="inp" id="lv-note" type="text" maxlength="60" placeholder="p. ex. Erasmus, lesió…"></label>
        <button type="button" class="btn btn-sm u-w-max-content" id="lv-add">Afegeix la baixa</button>
        <small class="muted">Durant la baixa surt en gris («No fa») i no compta a les estadístiques ni a la norma.</small>
      </fieldset>
      <label class="field"><span>Data d’alta</span><input class="inp u-maxw-190" id="me-joined" type="date" value="${esc(m.joined || '')}"><small>${m.joined ? `Antiguitat: ${esc(seniority(m) || '')}` : 'Quan va entrar: serveix per a l’antiguitat.'}</small></label>
      <div class="toggle-row"><span><b>Actiu</b><br><span class="muted u-fs-t-13">Desactiva’l si deixa ${V.el}; conserva l’historial</span></span><label class="switch"><input type="checkbox" id="me-active" ${m.active !== false ? 'checked' : ''}><span></span></label></div>
      <div class="row2" id="me-move" hidden><label class="field"><span id="me-move-l">Data de la baixa</span><input class="inp" id="me-move-date" type="date" value="${TODAY}"></label>
        <label class="field"><span>Motiu (opcional)</span><input class="inp" id="me-move-note" maxlength="80" placeholder="p. ex. Estudis a fora, trasllat…"></label></div>
      ${(m.history || []).length ? `<div class="field"><span>Historial</span><ul class="mini-list u-maxh-none">${m.history.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(h => `<li><span><span class="hist-k ${h.kind}">${HIST_WORD[h.kind] || h.kind}</span> ${esc(ddmm(h.date))}/${h.date.slice(2, 4)}${h.note ? ` · ${esc(h.note)}` : ''}</span></li>`).join('')}</ul></div>` : ''}
      ${existing && canDocs() && (docsOn() || feesOn()) ? `<div class="toggle-row"><span><b>${docsOn() && feesOn() ? 'Documents i quota' : docsOn() ? 'Documents' : 'Quota'}</b><br><span class="muted u-fs-t-13">${esc([...docItems().map(([, l]) => l), ...(feesOn() ? ['quota'] : [])].join(', '))}</span></span><span class="u-d-flex u-gap-6">${docsOn() ? `<button type="button" class="btn btn-sm" data-act="member-docs" data-mid="${m.id}">Documents</button>` : ''}${feesOn() ? `<button type="button" class="btn btn-sm" data-act="fee-edit" data-mid="${m.id}">Quota</button>` : ''}</span></div>` : ''}
      <label class="field"><span>Telèfon</span><input class="inp" id="me-phone" type="tel" maxlength="20" value="${esc(m.phone || '')}"></label>
      <label class="field"><span>Notes</span><input class="inp" id="me-notes" type="text" maxlength="120" value="${esc(m.notes || '')}"></label>
      ${existing ? `<div class="field"><span>La seva fitxa</span><div id="me-profile"><span class="muted u-fs-t-13">Carregant…</span></div></div>` : ''}
    </div>`,
    foot: `${existing ? '<button class="btn btn-danger-ghost" id="me-del">Esborra</button>' : ''}<span class="spacer"></span><button class="btn" data-act="sheet-close">Cancel·la</button><button class="btn btn-primary" id="me-save">Desa</button>`,
    onMount: el => {
      el.querySelectorAll('#me-sec .pick').forEach(b => b.onclick = () => { el.querySelectorAll('#me-sec .pick').forEach(x => x.setAttribute('aria-pressed', x === b)); });
      el.querySelectorAll('#me-part .pick').forEach(b => b.onclick = () => { el.querySelectorAll('#me-part .pick').forEach(x => x.setAttribute('aria-pressed', x === b)); });
      if (existing) profileBox(el, existing.id);
      const wasActive = !existing || existing.active !== false;
      el.querySelector('#me-active').addEventListener('change', e => {
        const moving = !!existing && e.target.checked !== wasActive;
        el.querySelector('#me-move').hidden = !moving;
        el.querySelector('#me-move-l').textContent = e.target.checked ? 'Data en què torna' : 'Data de la baixa';
      });
      m.leaves = [...(m.leaves || [])];
      const drawLeaves = () => {
        el.querySelector('#me-leaves').innerHTML = m.leaves.length ? m.leaves.map((l, i) => `<div class="leave-row"><span><span class="mono">${ddmm(l.from)}/${l.from.slice(2, 4)} – ${l.to ? `${ddmm(l.to)}/${l.to.slice(2, 4)}` : 'sense data'}</span>${l.note ? ` · ${esc(l.note)}` : ''}</span><button type="button" class="icon-btn" data-lv="${i}" aria-label="Treu la baixa">${ICON.close}</button></div>`).join('') : '<span class="muted u-fs-t-13">Cap baixa.</span>';
        el.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { m.leaves.splice(+b.dataset.lv, 1); drawLeaves(); });
      };
      drawLeaves();
      el.querySelector('#lv-add').onclick = () => {
        const from = el.querySelector('#lv-from').value, to = el.querySelector('#lv-to').value;
        if (!from || (to && to < from)) { toast('Indica una data d’inici (i un final posterior)'); return; }
        m.leaves.push({ from, to, note: el.querySelector('#lv-note').value.trim() });
        m.leaves.sort((a, b) => a.from.localeCompare(b.from));
        ['#lv-from', '#lv-to', '#lv-note'].forEach(q => { el.querySelector(q).value = ''; });
        drawLeaves();
      };
      const mailBox = el.querySelector('#me-email');
      mailBox?.addEventListener('input', () => {
        const mail = mailBox.value.trim().toLowerCase(), other = mail ? S.staff.get(mail) : null;
        el.querySelector('#me-email-hint').textContent = !mail ? MEMBER_MAIL_HINT : !EMAIL_RE.test(mail) ? 'Aquest correu no està complet.'
          : mailWarning(mail) || (other?.memberId && other.memberId !== m.id ? `Aquest correu ja és de ${other.name || other.email}.` : other ? `Aquest correu ja té accés (${rolesText(other)}): es vincularà a aquesta fitxa.` : 'En desar, podràs enviar-li la invitació.');
      });
      el.querySelector('#me-save').onclick = async e => {
        const btn = e.currentTarget;   // després d'esperar, l'esdeveniment ja no el porta
        if (isAdmin() && staffLoading()) return;
        const name = el.querySelector('#me-name').value.trim();
        if (!name) { toast('Escriu el nom i els cognoms'); return; }
        const mail = (mailBox?.value || '').trim().toLowerCase(), holder = mail ? S.staff.get(mail) || null : null;
        if (mail && !EMAIL_RE.test(mail)) { toast('Revisa el correu: no està complet'); return; }
        if (holder?.memberId && holder.memberId !== m.id) { toast(`Aquest correu ja és de ${holder.name || holder.email}`); return; }
        const section = el.querySelector('#me-sec .pick[aria-pressed="true"]').dataset.sec;
        if (existing && existing.section !== section && [...allAttendance().values()].some(d => d.section === existing.section && d.marks?.[m.id])) {
          toast(`Canvi de ${V.section} desat. Les llistes antigues queden a la ${V.section} anterior.`);
        }
        const next = { ...m, name, section, leader: el.querySelector('#me-leader').checked, active: el.querySelector('#me-active').checked, phone: el.querySelector('#me-phone').value.trim(), notes: el.querySelector('#me-notes').value.trim(), part: el.querySelector('#me-part .pick[aria-pressed="true"]').dataset.part };
        // Altes i baixes: la data d'alta, i cada baixa o tornada queda a l'historial amb la data i el motiu.
        next.joined = el.querySelector('#me-joined').value || '';
        if (!next.joined) delete next.joined;
        const hist = [...(m.history || [])];
        if (!existing) hist.push({ date: next.joined || TODAY, kind: 'alta', note: '' });
        else if (next.active !== wasActive) hist.push({ date: el.querySelector('#me-move-date').value || TODAY, kind: next.active ? 'retorn' : 'baixa', note: el.querySelector('#me-move-note').value.trim() });
        if (hist.length) next.history = hist;
        saveMember(next);
        // El compte segueix la fitxa (cap de corda, corda, nom); i si s'hi ha posat el correu, ara en té un.
        let acc = /** @type {any} */ (null);
        if (isAdmin()) {
          const cur = accountFor(next.id);
          if (cur) acc = accountForMember(cur, next, existing);
          else if (mail) {
            const roles = ROLE_KEYS.filter(k => k === 'singer' || (k === 'leader' && next.leader) || hasRole(holder, k));
            acc = { ...(holder || {}), email: mail, name: holder?.name || next.name, role: roles[0], roles, memberId: next.id, addedAt: holder?.addedAt || new Date().toISOString() };
            if (next.leader) acc.section = next.section;
          }
        }
        if (acc) {
          btn.disabled = true;
          try { await writeAccount(acc); }
          catch { btn.disabled = false; toast('La fitxa s’ha desat, però l’accés no. Comprova la connexió i torna-ho a provar.'); render(); return; }
        }
        render();
        if (acc && mail && !acc.lastSeen) { sheetInvite(acc, true); return; }
        closeSheet();
      };
      const del = el.querySelector('#me-del');
      if (del) del.onclick = async () => {
        const ok = await confirmSheet(`Esborrar la fitxa?`, `S’esborrarà <b>${esc(existing.name)}</b> i deixarà de sortir a les estadístiques. Si només és una baixa, desactiva’l.`, 'Esborra');
        if (!ok) return;
        S.members.delete(existing.id); persist('members', existing.id, null, 20);
        if (S.memberPriv.has(existing.id)) { S.memberPriv.delete(existing.id); persist('memberPriv', existing.id, null, 20); }
        // Les seves al·lèrgies (qui les pot esborrar, vegeu les regles) i la clau del seu calendari, si en tenia.
        if (!PREVIEW && acctHas('admin', 'secretaria', 'gerencia')) db.doc(`health/${existing.id}`).delete().catch(() => {});
        if (!PREVIEW && isAdmin()) db.doc(`calKeys/${existing.id}`).delete().catch(() => {});
        bumpEpoch('members');
        toast('Fitxa esborrada');
        render();
      };
    },
  });
}
/* ---------- Sheet: member stats ---------- */
// La vista detallada de l'assistència d'una persona: l'única de l'app. S'hi arriba des de les estadístiques i el risc (amb el
// període que s'hi mira), des de la cerca i la secretaria, i des d'Assistència › Jo (cada producció i tota la temporada, amb
// «Vista detallada»). pid: una producció, «season» (tota la temporada) o res (el de les estadístiques).
/** Sessió a sessió, de la més recent a la més antiga: el dia, què era, com hi va anar (el retard, si va marxar abans), els
 *  minuts que hi compten (d'un assaig compartit, només el tros de la producció pid) i el motiu (el de la llista o, si no n'hi
 *  ha, el de l'avís d'absència, si es pot llegir). Cada fila obre la sessió. */
function sessionDetail(m, hist, pid) {
  if (!hist.length) return '';
  const why = mk => mk.why === 'leave' ? 'De baixa' : mk.why === 'prod' ? 'No fa la producció' : '';
  const rows = [...hist].reverse().map(({ s, mk, ahead }) => {
    const mm = markMins(s, mk, pid);
    const what = mk ? [mk.s === 'R' && +mk.min ? `Retard de ${minsText(+mk.min)}` : STATUS[mk.s].label, +mk.early ? `ha marxat ${minsText(+mk.early)} abans` : '', mk.auto ? why(mk) : '', ahead ? 'avisada, encara no s’ha fet' : ''].filter(Boolean).join(' · ') : 'Sense llista';
    const note = mk?.note || (mk && mk.s !== 'P' ? absencesFor(s.id, m.id).find(a => a.reason)?.reason : '') || '';
    const shared = sessionProds(s).filter(id => S.productions.has(id)).length > 1;
    const sub = [s.type || 'Assaig', s.time ? timeRange(s) : '', shared ? (partsLine(s) || prodNames(s)) : ''].filter(Boolean).join(' · ');
    return `<li><button class="sd-row" data-act="open-session" data-sid="${esc(s.id)}">
      <i class="sd-k${mk ? ` s-${mk.s}` : ''}" aria-hidden="true"></i>
      <span class="sd-d"><b>${esc(capz(wdShort(s.date)))} ${esc(ddmm(s.date))}</b><small>${esc(sub)}</small></span>
      <span class="sd-m"><b>${esc(what)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span>
      ${mm && mm.all ? `<span class="sd-t mono">${esc(minsText(mm.done))}<small>de ${esc(minsText(mm.all))}</small></span>` : ''}
    </button></li>`;
  });
  return `<ul class="sd-list">${rows.join('')}</ul>`;
}
function sheetMemberStats(mid, pid) {
  const m = S.members.get(mid);
  if (!m) return;
  const { season } = seasonCfg(), prod = S.productions.get(pid);
  const scope = prod ? { kind: 'prod', id: prod.id, name: prod.name } : pid === 'season' ? { kind: 'range', from: season.from, to: season.to, name: season.name } : currentScope();
  const st = computeStats(scope, m.section, 'now');
  const rs = scope.kind === 'prod' ? ruleStatus(scope.id, m) : null;
  const r = st.rows.find(x => x.m.id === mid) || { ...emptyCounts(), hist: [], notes: [] };
  const rAll = computeStats(scope, m.section, 'all').rows.find(x => x.m.id === mid) || emptyCounts();
  const counted = r.P + r.R + r.FJ + r.FNJ;
  const hist = sessionDetail(m, r.hist, scope.kind === 'prod' ? scope.id : null);
  openSheet({
    title: m.name,
    body: `<div class="eyebrow u-mb-10">${SEC[m.section].name} · ${esc(scope.name)}</div>
      ${rs ? `<div class="notice rs-note rs-${rs.status}">
        <b>${rs.status === 'ok' ? `Compleix la norma del ${minAttendance()}%` : rs.status === 'risk' ? 'En risc de no poder fer el concert' : rs.status === 'aud' ? 'Només pot fer el concert si passa una audició' : 'No pot fer el concert'}</b>
        <span>Assistència als assajos: ${attPct(rs.cur)} (${rsCount(rs)})${rs.remaining ? ` · queden ${rs.remaining} assajos, màxim possible ${attPct(rs.best)}` : ''}.</span></div>` : ''}
      ${leaveText(m) ? `<p class="muted u-m-0-0-10 u-fs-t-13">${leaveText(m)}</p>` : ''}
      <div class="kpis u-gtc-repeat-2-1fr">
        <div class="kpi"><div class="kpi-v${counted ? ` band b-${attBand(rate(r))}` : ''}">${counted ? attPctBig(rate(r)) : '—'}</div><div class="kpi-l">Fins ara</div></div>
        <div class="kpi"><div class="kpi-v">${rAll.mAll ? kpiPct(rate(rAll)) : '—'}</div><div class="kpi-l">${scope.kind === 'prod' ? 'De tota la producció' : 'De tota la temporada'}${rAll.pend ? ` · falten ${rAll.pend === 1 ? '1 sessió' : `${rAll.pend} sessions`}` : ''}</div></div>
        <div class="kpi"><div class="kpi-v">${minsKpi(r.min)}</div><div class="kpi-l">${r.R === 1 ? '1 retard' : `${r.R} retards`}</div></div>
        <div class="kpi ${r.FNJ ? 'alert' : ''}"><div class="kpi-v">${r.FNJ}</div><div class="kpi-l">Faltes no justificades</div></div>
        <div class="kpi"><div class="kpi-v">${r.FJ}</div><div class="kpi-l">Faltes justificades</div></div>
        <div class="kpi"><div class="kpi-v">${minsKpi(r.mDone)}</div><div class="kpi-l">d’assaig fet, de ${esc(minsText(rAll.mAll))}</div></div>
      </div>
      <div class="section-title u-mt-20"><h3 class="eyebrow">Sessió a sessió</h3></div>
      ${hist || '<p class="muted">Encara no hi ha sessions passades.</p>'}
      ${m.phone ? `<p class="u-mt-18"><a class="btn btn-sm" href="tel:${esc(m.phone.replace(/\s/g, ''))}">Truca ${esc(m.phone)}</a></p>` : ''}
      ${canTrack(m) ? '<div id="ms-track"></div>' : ''}`,
    foot: canEdit() || canWriteTo() ? `<span class="spacer"></span>${canWriteTo() && writableMembers().some(x => x.id === m.id) ? `<button class="btn" data-act="thread-to" data-mid="${m.id}">Escriu-li</button>` : ''}${canEdit() ? `<button class="btn" data-act="certificate" data-mid="${m.id}">Certificat d’assistència</button>` : ''}` : '',
    onMount: el => trackBox(el, m),
  });
}

