// A Tempo · 02-dades.js — Connexió amb Firebase i sincronització, dades derivades, temporada, norma i canvis a les dades.
// Els fitxers de js/ són scripts clàssics que comparteixen l'àmbit global i es carreguen en ordre (vegeu index.html).
'use strict';

/* ================= Persistence (Firebase) ================= */
// Everyone signs in with Google; the account's groups are listed in staffIndex/<email>/agrupacions.
// Nobody gets in without an account: old links (#k=…) only show a message asking to sign in.
const LS_KEY = 'atempo:clau';       // l'enllaç antic desat al mòbil (només per esborrar-lo)
const LS_LINK = 'atempo:enllac';    // la fitxa d'accés de cada agrupació, per obrir l'app sense connexió
const LS_ME = 'atempo:jo';
const ROLE_NAME = { edit: 'Edició', read: 'Només lectura' };
let db = null, fs = null, auth = null, LINK = null;   // LINK = { choirId, role, email, memberId }: l'accés a l'agrupació oberta
const queue = new Map();   // path -> { data | null, timer }  (debounce window)
let inflight = 0;

const SECRET_RE = /^[A-Za-z0-9_-]{24,64}$/;
/** An old access link (in the address or saved on this device): forget it and say whether there was one. */
function dropOldLink() {
  let saved = null;
  try { saved = localStorage.getItem(LS_KEY); } catch {}
  const inUrl = /k=[A-Za-z0-9_-]{24,64}/.test(location.hash);
  forgetLink();
  if (inUrl) history.replaceState(null, '', location.pathname + location.search);
  return inUrl || !!(saved && SECRET_RE.test(saved));
}
function forgetLink() { try { localStorage.removeItem(LS_KEY); localStorage.removeItem(LS_LINK); } catch {} }
function newKey() {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const isDirty = path => queue.has(path);

/* ---------- Desar només el que ha canviat ---------- */
// A les produccions (amb totes les sessions a dins) i als Ajustos hi treballen diverses persones alhora. Si es desés el
// document sencer, el darrer que desa esborraria el que els altres hi han canviat mentrestant (o el que ha canviat mentre un
// mòbil era sense cobertura, quan en torna a tenir). Per això s'hi escriuen només els camps que han canviat respecte de la
// versió que aquest mòbil havia llegit (BASE), amb { merge: true }.
const MERGE_COLS = ['productions', 'config'];
const BASE = new Map();   // camí -> el document tal com es va llegir
const noteBase = (path, data) => { if (MERGE_COLS.includes(path.split('/')[0])) BASE.set(path, clone(data)); };
const isPlainObj = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const flatList = a => Array.isArray(a) && new Set(a).size === a.length && a.every(x => typeof x === 'string' || typeof x === 'number');
/** Els camps de next que no són com a base, per desar-los amb { merge: true }: el que ja no hi és s'esborra, dins dels mapes
 *  només hi va el que ha canviat, i a una llista de noms (com qui no fa una producció) només s'hi afegeix o se'n treu el que
 *  toca, perquè dos caps de corda puguin marcar alhora. FV: FieldValue (a les proves, un de fals). */
function changedFields(base, next, FV = firebase.firestore.FieldValue) {
  const out = {};
  for (const k of new Set([...Object.keys(base || {}), ...Object.keys(next || {})])) {
    const a = base?.[k], b = next?.[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (b === undefined) { out[k] = FV.delete(); continue; }
    if (isPlainObj(a) && isPlainObj(b)) { const sub = changedFields(a, b, FV); if (Object.keys(sub).length) out[k] = sub; continue; }
    if (flatList(a) && flatList(b)) {
      const add = b.filter(x => !a.includes(x)), del = a.filter(x => !b.includes(x));
      if (add.length && !del.length && JSON.stringify(b) === JSON.stringify([...a, ...add])) { out[k] = FV.arrayUnion(...add); continue; }
      if (del.length && !add.length) { out[k] = FV.arrayRemove(...del); continue; }
    }
    out[k] = b;
  }
  return out;
}

/** Write one document (data) or delete it (null). Local state must already be updated. */
function persist(col, id, data, delay = 350) {
  if (PREVIEW) { previewBlocked(); return; }
  const path = `${col}/${id}`;
  if (data === null) BASE.delete(path);
  if (data === null && EPOCH_ON_DELETE.includes(col)) bumpSoon(col);
  const q = queue.get(path) || {};
  clearTimeout(q.timer);
  q.data = data === null ? null : clone(data);
  q.timer = setTimeout(() => flush(path), delay);
  queue.set(path, q);
  updateSync();
}
function flush(path) {
  const q = queue.get(path);
  if (!q || !db) return;
  queue.delete(path);
  // A les col·leccions on hi treballen diversos alhora (MERGE_COLS), només els camps que han canviat.
  const base = q.data !== null && BASE.get(path);
  const patch = base ? changedFields(base, q.data) : null;
  if (patch && !Object.keys(patch).length) { updateSync(); return; }
  inflight++;
  updateSync();
  // Firestore applies the write to its local cache at once (works offline) and syncs when there is signal.
  const p = q.data === null ? db.doc(path).delete() : patch ? db.doc(path).set(stamped(path, patch), { merge: true }) : db.doc(path).set(stamped(path, q.data));
  p.then(() => { S.syncErr = false; })
   .catch(writeFailed)
   .finally(() => { inflight--; updateSync(); });
}
function flushAll() { for (const path of [...queue.keys()]) { clearTimeout(queue.get(path).timer); flush(path); } }
function writeFailed(e) {
  const code = e && e.code;
  if (code === 'permission-denied') { S.error = 'No tens permís per desar aquest canvi. Potser l’enllaç s’ha renovat: demana’n el nou.'; renderBanner(); }
  else if (code === 'resource-exhausted') toast('S’ha arribat al límit diari de la base de dades. Torna-ho a provar demà.');
  else toast('Un canvi no s’ha pogut desar. Torna-ho a provar.');
  S.syncErr = true; updateSync();
}
// També les còpies de les llistes privades que esperen (MIRROR, a 22b-tries, que es carrega després d'aquest fitxer).
const mirrorsPending = () => { try { return MIRROR.q.size; } catch { return 0; } };
const pendingWrites = () => queue.size + inflight + mirrorsPending();

function updateSync() {
  const el = $('#sync');
  let state = 'ok', text = 'Sincronitzat';
  if (S.mode === 'loading') { state = 'loading'; text = 'Connectant…'; }
  else if (S.mode !== 'shared') { state = 'local'; text = 'Sense agrupació'; }
  else if (!navigator.onLine) { state = 'local'; text = pendingWrites() ? 'Sense connexió · pendent' : 'Sense connexió'; }
  else if (pendingWrites()) { state = 'saving'; text = 'Desant…'; }
  else if (S.syncErr) { state = 'error'; text = 'Error en desar'; }
  else if (S.role && S.role !== 'edit') { state = 'ok'; text = ROLE_NAME[S.role]; }
  el.dataset.state = state;
  el.lastElementChild.textContent = text;
}
window.addEventListener('online', updateSync);
window.addEventListener('offline', updateSync);
window.addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });

/* ---------- Lectures: només el que ha canviat ---------- */
// El pla gratuït de Firebase dona 50.000 lectures al dia per a totes les agrupacions juntes, i cada document que
// arriba del servidor en compta una. La plantilla, les produccions, les llistes i les classes creixen tota la temporada
// i les llegeix tothom cada cop que obre l'app: a final de curs serien unes 500 lectures per obertura. Per això:
//  · cada canvi hi deixa `syncAt`, l'hora del servidor (stamped);
//  · el mòbil guarda el que ja té (la memòria de Firestore) i, en obrir l'app, només demana el que ha canviat des del
//    darrer canvi que ja coneix;
//  · qui esborra una fitxa o una producció canvia `config/main.syncEpoch`, i aleshores tothom torna a baixar aquella
//    col·lecció sencera. Un dia de classe esborrat queda com a `deleted: true` (el professorat no toca la configuració);
//    una llista d'una sessió esborrada no cal treure-la, perquè ja no es mostra enlloc;
//  · la primera vegada, un cop per setmana i si el mòbil no té res desat, es baixa tot sencer.
const DELTA = ['members', 'memberPriv', 'productions', 'attendance', 'classes', 'works', 'announcements', 'polls', 'trips', 'rsvp', 'pollVotes', 'scores'];
// En aquestes, esborrar un document fa que els altres mòbils les tornin a baixar senceres (vegeu bumpEpoch). Només
// n'esborra l'equip, que pot canviar la configuració. Les llistes (attendance) no cal: una d'esborrada ja no es mostra.
const EPOCH_ON_DELETE = ['announcements', 'polls', 'trips', 'rsvp', 'pollVotes', 'memberPriv'];
// Fins aquest dia tothom ho baixa tot, perquè els mòbils que encara tenen oberta l'app d'abans (sense syncAt) s'actualitzin.
const DELTA_FROM = '2026-09-28';
const FULL_EVERY = 7 * 864e5;
const LS_SYNC = 'atempo:sync';
const BIG = new Map();   // col -> { query, err, done }
const SYNC = { st: {}, unsub: {}, mode: {}, got: {}, mine: new Map(), started: false };
const deltaOn = () => { const f = lsGet('atempo:delta'); return f === '1' || (f !== '0' && TODAY >= (window.COR_DELTA_FROM || DELTA_FROM)); };
function syncLoad() { try { SYNC.st = JSON.parse(localStorage.getItem(`${LS_SYNC}:${GID}`) || '{}') || {}; } catch { SYNC.st = {}; } }
function syncSave() { try { localStorage.setItem(`${LS_SYNC}:${GID}`, JSON.stringify(SYNC.st)); } catch {} }
const epochOf = col => { const e = S.config.syncEpoch || {}; return `${e.all || ''}|${e[col] || ''}${col === 'attendance' ? `|${archCut()}` : ''}`; };
/** Les dades que es desen: a les col·leccions grans, amb l'hora del servidor. */
const stamped = (path, data) => {
  if (!DELTA.includes(path.split('/')[0])) return data;
  SYNC.mine.set(path, Date.now());
  return { ...data, syncAt: firebase.firestore.FieldValue.serverTimestamp() };
};
/** Algú ha esborrat fitxes o produccions: la resta de mòbils ho tornaran a baixar tot (aquest ja ho té al dia). */
function bumpEpoch(...cols) {
  const e = { ...(S.config.syncEpoch || {}) };
  for (const c of cols) e[c] = newKey().slice(0, 10);
  // Un arxiver (que no edita la resta de la configuració) només hi pot tocar syncEpoch: ho canvia sol (vegeu les regles).
  if (!canEdit()) { S.config = { ...S.config, syncEpoch: e }; if (!PREVIEW) db.doc('config/main').update({ syncEpoch: e }).catch(writeFailed); }
  else saveConfig({ syncEpoch: e });
  for (const c of cols) if (c !== 'all' && SYNC.st[c]) SYNC.st[c].epoch = epochOf(c);
  if (cols.includes('all')) for (const c of DELTA) if (SYNC.st[c]) SYNC.st[c].epoch = epochOf(c);
  syncSave();
}
/** Diverses supressions seguides (una enquesta i els seus vots): un sol canvi de configuració. */
const bumpWait = new Set();
function bumpSoon(col) {
  if (!canEdit() || bumpWait.has(col)) return;
  bumpWait.add(col);
  setTimeout(() => { const cols = [...bumpWait]; bumpWait.clear(); bumpEpoch(...cols); }, 400);
}
const syncMillis = d => { const t = d.get('syncAt'); return t && typeof t.toMillis === 'function' ? t.toMillis() : 0; };
/** Un document que arriba: es desa sense syncAt; els dies de classe esborrats o ja passats no hi entren. */
function take(col, map, d) {
  const path = `${col}/${d.id}`;
  if (isDirty(path)) { if (S[col].has(d.id)) map.set(d.id, S[col].get(d.id)); return; }
  const { syncAt, ...data } = d.data();
  if (col === 'classes' && (data.deleted || ((data.date || '') < CLASS_FROM && !CLASS_MONTHS.has((data.date || '').slice(0, 7))))) { map.delete(d.id); return; }
  noteBase(path, data);
  map.set(d.id, col === 'members' ? normPersonName(data) : data);
}
// El mateix document, encara que Firestore en torni els camps en un altre ordre.
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;
const sameData = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
/** Una col·lecció gran: sencera o només el que ha canviat (vegeu a dalt). */
function syncCol(col) {
  const def = BIG.get(col);
  if (SYNC.unsub[col]) SYNC.unsub[col]();
  const st = SYNC.st[col] = SYNC.st[col] || {};
  let un = null, stop = false, painted = false;
  // Els canvis propis tornen de la base de dades (primer des del mòbil i després des del servidor) iguals que ja són a la
  // pantalla: si no hi ha res de nou, no es torna a pintar. Si no, un toc mentre es passa llista es podria perdre.
  const finish = touched => { if (!touched && painted) return; painted = true; def.done(); };
  if (col === 'attendance') SYNC.cut = archCut();
  const full = !deltaOn() || !st.full || !st.max || Date.now() - st.full > FULL_EVERY || (st.epoch || '') !== epochOf(col);
  SYNC.mode[col] = full ? 'full' : 'delta';
  if (full) {
    const startedAt = Date.now(), epoch = epochOf(col);
    // includeMetadataChanges: si el que hi ha desat ja és igual que el servidor, només així se sap que la resposta ha arribat.
    un = def.query().onSnapshot({ includeMetadataChanges: true }, snap => {
      const next = new Map();
      for (const d of snap.docs) take(col, next, d);
      for (const [id, v] of S[col]) if (!next.has(id) && isDirty(`${col}/${id}`) && queue.get(`${col}/${id}`)?.data !== null) next.set(id, v);
      for (const id of S[col].keys()) if (!next.has(id)) BASE.delete(`${col}/${id}`);
      const touched = next.size !== S[col].size || snap.docChanges().some(ch => !sameData(S[col].get(ch.doc.id), next.get(ch.doc.id)));
      S[col] = next;
      if (!snap.metadata.fromCache) {
        if (SYNC.got[col] == null) SYNC.got[col] = snap.size;
        st.full = startedAt; st.epoch = epoch; st.n = snap.size;
        // Com a mínim 1: si encara cap document no porta syncAt, la pròxima vegada es demanen tots els que en portin.
        st.max = Math.max(st.max || 0, 1, ...snap.docs.map(syncMillis));
        syncSave();
      }
      finish(touched);
    }, def.err);
    return;
  }
  (async () => {
    let cached = null;
    try { cached = await def.query().get({ source: 'cache' }); } catch {}
    if (stop) return;
    // Res desat en aquest mòbil (o el navegador ho ha buidat): tot sencer. Si la col·lecció ja era buida, no cal.
    if (!cached || (cached.empty && st.n !== 0)) { st.full = 0; return syncCol(col); }
    const next = new Map();
    for (const d of cached.docs) take(col, next, d);
    S[col] = next;
    const since = firebase.firestore.Timestamp.fromMillis(st.max);
    un = db.collection(col).where('syncAt', '>', since).onSnapshot({ includeMetadataChanges: true }, snap => {
      let touched = false;
      for (const ch of snap.docChanges()) {
        // Ja no hi surt: o s'ha esborrat o l'ha desat una app antiga sense syncAt. Es mira quin dels dos. Si l'acabem de desar
        // nosaltres, és només l'instant en què l'hora del servidor encara no hi és: torna a sortir quan el servidor respon.
        if (ch.type === 'removed' && Date.now() - (SYNC.mine.get(`${col}/${ch.doc.id}`) || 0) < 120000) continue;
        if (ch.type === 'removed') { ch.doc.ref.get().then(d => { if (d.exists) take(col, S[col], d); else if (!isDirty(`${col}/${d.id}`)) { S[col].delete(d.id); BASE.delete(`${col}/${d.id}`); } scheduleRender(); }).catch(() => {}); continue; }
        const before = S[col].get(ch.doc.id);
        take(col, S[col], ch.doc);
        if (!sameData(before, S[col].get(ch.doc.id))) touched = true;
      }
      if (!snap.metadata.fromCache) {
        if (SYNC.got[col] == null) SYNC.got[col] = snap.size;
        st.max = Math.max(st.max || 0, ...snap.docs.map(syncMillis));
        syncSave();
      }
      finish(touched);
    }, () => { st.full = 0; syncCol(col); });
  })();
}
/** La configuració ha canviat: si algú ha esborrat res d'una col·lecció que es llegeix a trossos, es torna a baixar sencera. */
function checkEpochs() {
  let save = false;
  for (const col of BIG.keys()) {
    const st = SYNC.st[col];
    if (!st || (st.epoch || '') === epochOf(col)) continue;
    // Amb un trimestre nou arxivat, la consulta de les llistes canvia (només les posteriors): cal refer-la.
    if (SYNC.mode[col] === 'delta' || (col === 'attendance' && SYNC.cut !== archCut())) syncCol(col);
    else if (st.full) { st.epoch = epochOf(col); save = true; }
  }
  if (save) syncSave();
}

/** Un document que arriba d'una consulta normal (no de les grans): el que s'està desant en aquest mòbil té preferència. */
/** Els comptes de l'equip només canvien el nom de lloc (no s'ordenen per cognom); les fitxes guarden també sortName. */
const personNameOnly = (col, o) => col === 'staff' ? (o && typeof o.name === 'string' ? { ...o, name: fullName(o.name) } : o) : normPersonName(o);
function takeSnap(col, snap) {
  const next = new Map();
  for (const d of snap.docs) {
    const path = `${col}/${d.id}`;
    if (isDirty(path)) { if (S[col].has(d.id)) next.set(d.id, S[col].get(d.id)); }
    else next.set(d.id, col === 'members' || col === 'staff' ? personNameOnly(col, d.data()) : d.data());
  }
  for (const [id, v] of S[col]) if (!next.has(id) && isDirty(`${col}/${id}`) && queue.get(`${col}/${id}`)?.data !== null) next.set(id, v);
  S[col] = next;
}
// Si una consulta es denega, l'app i les regles no diuen el mateix: es continua sense aquelles dades i queda apuntat al registre
// d'errors (sense cap nom), perquè la vigilància ho vegi.
const noteDenied = (col, e) => { if (e && e.code === 'permission-denied') noteFailure('promesa', `Sense permís per llegir ${col}`, 'subscribe'); };
function subscribe() {
  const staff = S.role === 'edit';
  // Les classes de cant (els avisos, l'horari fix i les notes) les porten el professorat i l'administració.
  const teachCl = hasRole(S.me, 'voice') || hasRole(S.me, 'admin');
  // El personal (qui té accés i amb quins rols) només es llegeix quan s'obre Gestió: vegeu ensureStaff.
  const wanted = ['members', 'productions', 'attendance', 'config', 'absences', 'subs', 'rsvp', 'announcements', 'polls', 'pollVotes', 'classes', 'classReq', 'classNotes', 'works', 'trips', 'tripSignups', 'scores'];
  if (teachCl) wanted.push('classPlan');
  const loaded = new Set();
  const markLoaded = k => { loaded.add(k); if (loaded.size >= wanted.length && !S.ready) { S.ready = true; render(); afterReady(); } };
  const onCol = col => snap => {
    takeSnap(col, snap);
    markLoaded(col);
    if (S.ready) scheduleRender();
  };
  // De tothom (si el compte les pot llegir totes, vegeu les regles) o només les seves.
  const mine = (col, all = staff) => all ? db.collection(col) : db.collection(col).where('memberId', '==', S.memberId || '-');
  // Les col·leccions grans (vegeu syncCol): la plantilla, les produccions, les llistes, les classes de cant, el repertori,
  // el tauler (anuncis, enquestes i sortides) i, per a l'equip, les respostes a convocatòries i enquestes de tothom.
  // De les classes, només les dues últimes setmanes i el que ve: un curs sencer serien massa lectures. De les llistes,
  // només les dels trimestres que encara no s'han arxivat (vegeu l'arxiu de l'assistència).
  const big = (col, query, err) => BIG.set(col, { query, err: err || (() => markLoaded(col)), done: () => { markLoaded(col); if (S.ready) scheduleRender(); } });
  big('members', () => db.collection('members'), e => { markLoaded('members'); onDbError(e); });
  // La part privada de les fitxes (vegeu MEMBER_PRIV): qui porta les persones la llegeix sencera i la barreja amb la plantilla.
  const memDone = BIG.get('members').done;
  BIG.get('members').done = () => { mergePriv(); memDone(); };
  if (readsPeople()) BIG.set('memberPriv', { query: () => db.collection('memberPriv'), err: e => noteDenied('memberPriv', e), done: () => { mergePriv(); if (S.ready) scheduleRender(); } });
  big('productions', () => db.collection('productions'), e => { markLoaded('productions'); onDbError(e); });
  big('classes', () => db.collection('classes').where('date', '>=', CLASS_FROM));
  big('works', () => db.collection('works'));
  big('scores', () => db.collection('scores'));   // l'arxiu de partitures (18b-arxiu)
  // Els codis d'arxiu i les carpetes i etiquetes (18c): quatre documents, només per a l'equip i els arxivers.
  if (staff || hasRole(S.me, 'archive')) db.collection('kit').onSnapshot(snap => { takeSnap('kit', snap); if (S.ready) scheduleRender(); }, () => {});
  big('attendance', () => archCut() ? db.collection('attendance').where('date', '>', archCut()) : db.collection('attendance'), e => { markLoaded('attendance'); onDbError(e); });
  // Amb les llistes privades, qui no passa llista només en llegeix la seva còpia (vegeu 22b-tries).
  const attDone = BIG.get('attendance').done;
  BIG.get('attendance').done = () => { attDone(); mirrorPending(); };
  // Un cap de corda (sense cap altre rol de l'equip) respon les absències de la seva corda. Les llistes, si són obertes, les
  // llegeix totes com tothom (per a les estadístiques de tot el cor); si són privades, només les de la seva corda (vegeu a sota).
  const onlySec = attScopeSec();
  for (const col of ['announcements', 'polls', 'trips']) big(col, () => db.collection(col));
  // Les respostes a les convocatòries de tothom, l'equip; els vots de tothom, només qui porta el tauler (vegeu les regles).
  for (const [col, all] of [['rsvp', staff], ['pollVotes', readsBoard()]]) {
    if (all) big(col, () => db.collection(col));
    else mine(col, false).onSnapshot(onCol(col), e => { markLoaded(col); noteDenied(col, e); });
  }
  // L'horari fix de cada professor/a només el fan servir el professorat i l'administració.
  if (teachCl) db.collection('classPlan').onSnapshot(onCol('classPlan'), () => markLoaded('classPlan'));
  // Les notes de classe són privades: l'administració les veu totes; cada professor, les de les seves classes, i cada
  // persona, les seves.
  if (hasRole(S.me, 'admin')) db.collection('classNotes').where('date', '>=', CLASS_FROM).onSnapshot(onCol('classNotes'), e => { markLoaded('classNotes'); noteDenied('classNotes', e); });
  else if (hasRole(S.me, 'voice')) {
    let asTeacher = new Map(), asStudent = new Map();
    const mergeNotes = () => { S.classNotes = new Map([...asStudent, ...asTeacher]); markLoaded('classNotes'); if (S.ready) scheduleRender(); };
    db.collection('classNotes').where('teacher', '==', S.email || '-').onSnapshot(snap => { asTeacher = new Map(snap.docs.map(d => [d.id, d.data()])); mergeNotes(); },
      e => { markLoaded('classNotes'); noteDenied('classNotes', e); });
    if (S.memberId) db.collection('classNotes').where('memberId', '==', S.memberId).onSnapshot(snap => { asStudent = new Map(snap.docs.map(d => [d.id, d.data()])); mergeNotes(); }, () => {});
  }
  else db.collection('classNotes').where('memberId', '==', S.memberId || '-').onSnapshot(onCol('classNotes'), () => markLoaded('classNotes'));
  // Les notes privades: només el professorat, cadascú les seves; l'administració, les recents.
  if (teachCl) (hasRole(S.me, 'admin') ? db.collection('classPriv').where('date', '>=', CLASS_FROM) : db.collection('classPriv').where('teacher', '==', S.email || '-')).onSnapshot(onCol('classPriv'), () => {});
  // La fitxa de cant (vegeu 09d-classes-quadern): la meva i el meu quadern; al professorat, les fitxes dels seus alumnes
  // (una per alumne, per saber què treballa i si hi ha afegit res). El quadern d'un altre es llegeix quan se n'obre la fitxa.
  {
    let asStudent = new Map(), asTeacher = new Map();
    const mergeStu = () => { S.students = new Map([...asTeacher, ...asStudent]); if (S.ready) scheduleRender(); };
    if (S.memberId) {
      db.doc(`students/${S.memberId}`).onSnapshot(d => { asStudent = d.exists ? new Map([[S.memberId, d.data()]]) : new Map(); mergeStu(); }, () => {});
      db.collection(`students/${S.memberId}/log`).onSnapshot(snap => {
        for (const [id, x] of S.classLog) if (x.memberId === S.memberId) S.classLog.delete(id);
        for (const d of snap.docs) S.classLog.set(d.id, d.data());
        if (S.ready) scheduleRender();
      }, () => {});
    }
    if (teachCl) (hasRole(S.me, 'admin') ? db.collection('students') : db.collection('students').where('teachers', 'array-contains', S.email || '-'))
      .onSnapshot(snap => { asTeacher = new Map(snap.docs.map(d => [d.id, d.data()])); mergeStu(); }, e => noteDenied('students', e));
  }
  // Tots els avisos de les classes, el professorat i l'administració; la resta, els seus i els canvis oberts.
  if (teachCl) db.collection('classReq').onSnapshot(onCol('classReq'), e => { markLoaded('classReq'); noteDenied('classReq', e); });
  else {
    const mid = S.memberId || '-';
    let fromMe = new Map(), toMe = new Map(), openOnes = new Map();
    const mergeReq = () => { S.classReq = new Map([...openOnes, ...fromMe, ...toMe]); markLoaded('classReq'); if (S.ready) scheduleRender(); };
    const grab = (q, set) => q.onSnapshot(snap => { set(new Map(snap.docs.map(d => [d.id, d.data()]))); mergeReq(); }, () => markLoaded('classReq'));
    grab(db.collection('classReq').where('memberId', '==', mid), m => { fromMe = m; });
    grab(db.collection('classReq').where('withMemberId', '==', mid), m => { toMe = m; });
    // Els canvis d'hora oberts són una crida a qui pugui: els veu tothom de l'agrupació.
    grab(db.collection('classReq').where('open', '==', true), m => { openOnes = m; });
  }
  mine('tripSignups', readsBoard()).onSnapshot(onCol('tripSignups'), e => { markLoaded('tripSignups'); noteDenied('tripSignups', e); });
  // Les absències: de tot el cor (qui veu l'assistència de tothom), de la corda (el cap de corda) o les seves. Els substituts,
  // tothom de l'equip.
  const absQuery = readsAllAtt() ? db.collection('absences') : onlySec ? db.collection('absences').where('section', '==', onlySec) : mine('absences', false);
  absQuery.onSnapshot(onCol('absences'), e => { markLoaded('absences'); noteDenied('absences', e); });
  mine('subs').onSnapshot(snap => { onCol('subs')(snap); syncSubLists(); }, e => { markLoaded('subs'); if (staff) onDbError(e); });
  db.doc('config/main').onSnapshot(snap => {
    if (!isDirty('config/main')) { S.config = { name: '', alertFNJ: 3, minAttendance: 80, demo: false, ...(snap.exists ? snap.data() : {}) }; if (snap.exists) noteBase('config/main', S.config); }
    applyGroupConfig();
    // Si les llistes passen a ser privades (o deixen de ser-ho), qui no les passa torna a començar: llegeix unes altres dades.
    // Amb les llistes privades, qui no les llegeix de tot el cor ni de la seva corda només en llegeix la seva còpia.
    const priv = !readsAllAtt() && !attScopeSec() && attPrivate();
    // El cap de corda, amb les llistes privades, només pot llegir les de la seva corda (attSec a les regles).
    const lead = !!attScopeSec() && attPrivate();
    if (SYNC.started && (priv !== SYNC.priv || lead !== SYNC.lead)) { location.reload(); return; }
    if (!priv && !lead) watchArchive();
    watchChoices();
    watchWardrobe();
    if (!readsPeople()) watchMyPriv();
    // Les col·leccions grans comencen quan ja se sap si algú n'ha esborrat res (syncEpoch).
    if (!SYNC.started) {
      SYNC.started = true; SYNC.priv = priv; SYNC.lead = lead; syncLoad();
      if (priv) { BIG.delete('attendance'); watchMyMarks(() => { markLoaded('attendance'); if (S.ready) scheduleRender(); }); }
      // Les de la seva corda, d'una consulta (no s'esborren en arxivar-les), sense l'arxiu ni la lectura per canvis.
      if (lead) {
        BIG.delete('attendance');
        db.collection('attendance').where('section', '==', onlySec).onSnapshot(snap => { takeSnap('attendance', snap); markLoaded('attendance'); mirrorPending(); if (S.ready) scheduleRender(); },
          e => { markLoaded('attendance'); onDbError(e); });
      }
      for (const col of BIG.keys()) syncCol(col);
    }
    else checkEpochs();
    markLoaded('config');
    if (S.ready) scheduleRender();
  }, onDbError);
}
/** El personal de l'agrupació (qui té accés i amb quins rols): només quan cal, perquè cada fitxa és una lectura.
 *  Ho demanen Gestió, les classes (professorat amb compte) i les eines que miren qui ja té l'app. */
let staffWatch = null;
function ensureStaff() {
  // Les fitxes de l'equip (correus i rols) només les llegeix qui porta les persones (vegeu les regles).
  if (staffWatch || !db || !readsPeople()) return;
  staffWatch = db.collection('staff').onSnapshot(snap => {
    takeSnap('staff', snap);
    S.staffReady = true;
    noteTeamRoles();
    if (S.ready) scheduleRender();
  }, () => { S.staffReady = true; });
}
function onDbError(e) {
  const code = e && e.code;
  S.error = code === 'permission-denied'
    ? (S.me ? 'Ja no tens accés a aquesta agrupació. Torna a entrar o parla amb l’administració.' : 'Aquest enllaç ja no dona accés a l’agrupació. Demana l’enllaç nou.')
    : 'S’ha perdut la connexió amb les dades. Recarrega la pàgina.';
  if (!S.ready) { S.ready = true; }
  render();
}

/* ================= Derived data ================= */
function membersOf(sec, includeInactive = false) {
  return [...S.members.values()]
    .filter(m => (!sec || m.section === sec) && (includeInactive || m.active !== false))
    .sort((a, b) => (b.leader ? 1 : 0) - (a.leader ? 1 : 0) || byName(a, b));
}
/** Pastel hue per production: chosen in its sheet, or assigned by season order. */
const PROD_HUES = [265, 200, 150, 30, 330, 55, 180, 10, 95, 230];
function prodHue(p) {
  if (!p) return PROD_HUES[0];
  if (p.hue != null && p.hue !== '') return +p.hue;
  const i = productionsSorted().findIndex(x => x.id === p.id);
  return PROD_HUES[(i < 0 ? 0 : i) % PROD_HUES.length];
}
function productionsSorted() {
  return [...S.productions.values()].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}
/** Per triar-ne una: primer les que estan en curs, després les que vénen i, al final, les acabades (la més recent primer).
 *  productionsSorted es queda per data d'inici: d'aquell ordre en surt el color de cada producció. */
function productionsByNow() {
  const phase = p => p.end && p.end < TODAY ? 2 : p.start > TODAY ? 1 : 0;
  return productionsSorted().sort((a, b) => phase(a) - phase(b) || (phase(a) === 2 ? (b.end || '').localeCompare(a.end || '') : 0));
}
/** «1 compartida», «4 compartides» o res: quantes d'aquestes sessions són també d'una altra producció. */
function sharedTxt(ss) {
  const n = ss.filter(s => sessionProds(s).length > 1).length;
  return !n ? '' : n === 1 ? '1 compartida' : `${n} compartides`;
}
/** A session lives in one production and can also count for others (alsoIn). */
function withProd(s, p) { return { ...s, prodId: p.id, alsoIn: (s.alsoIn || []).filter(id => id !== p.id && S.productions.has(id)) }; }
function allSessions(prodId) {
  const out = [];
  for (const p of S.productions.values()) {
    for (const raw of (p.sessions || [])) {
      const s = withProd(raw, p);
      if (!prodId || prodId === 'all' || p.id === prodId || s.alsoIn.includes(prodId)) out.push(s);
    }
  }
  return out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}
function sessionById(id) {
  for (const p of S.productions.values()) {
    const s = (p.sessions || []).find(x => x.id === id);
    if (s) return withProd(s, p);
  }
  return null;
}
const sessionProds = s => [s.prodId, ...(s.alsoIn || [])];
/** El nom curt, si en té: per a les llistes, on el nom sencer ompliria la fila. */
const prodShort = p => p?.short || p?.name || '';
/** Els colors d'una sessió, per a style: el de la producció i, si és compartida, també el de la segona en l'ordre de l'assaig
 *  (--ph2); les marques i els punts surten partits per la meitat amb tots dos (vegeu --pfill a l'app.css). */
function sessionHues(s) {
  const hs = sessionProds(s).map(id => S.productions.get(id)).filter(Boolean).map(prodHue);
  return `--ph:${hs.length ? hs[0] : prodHue(null)}${hs.length > 1 && hs[1] !== hs[0] ? `;--ph2:${hs[1]}` : ''}`;
}
const prodNames = s => sessionProds(s).map(id => prodShort(S.productions.get(id))).filter(Boolean).join(' + ');
const attKey = (sid, sec) => `${sid}_${sec}`;
/** La llista d'una sessió i secció: la viva o, si és d'un trimestre arxivat, la de l'arxiu. */
const attDoc = (sid, sec) => S.attendance.get(attKey(sid, sec)) || ARCH.docs.get(attKey(sid, sec));
/** Totes les llistes, les arxivades i les vives (per a les còpies i per mirar tota la història d'algú). */
const allAttendance = () => new Map([...ARCH.docs, ...S.attendance]);
// Els reforços (production.guests): gent de fora del cor que només canta en una producció. Fora de les seves produccions és
// com si no les fes: no surten a les llistes ni a les estadístiques de les altres. Es fa servir molt: es calcula un cop i es
// torna a calcular quan canvien les produccions (una altra llista, o se'n desa una) i, per si de cas, a la tasca següent.
let GUESTS = null;
function guestIds() {
  if (!GUESTS || GUESTS.of !== S.productions) {
    GUESTS = { of: S.productions, ids: new Set([...S.productions.values()].flatMap(p => p.guests || [])) };
    Promise.resolve().then(() => { GUESTS = null; });
  }
  return GUESTS.ids;
}
const isGuest = mid => guestIds().has(mid);
const guestOf = (pid, mid) => !!pid && (S.productions.get(pid)?.guests || []).includes(mid);
const guestProds = mid => productionsSorted().filter(p => (p.guests || []).includes(mid));
/** Un reforç en una sessió que no és de cap de les seves produccions: no hi ha de sortir enlloc, ni com a «No fa». */
const strayGuest = (s, m) => isGuest(m.id) && !sessionProds(s).some(p => guestOf(p, m.id));
// Fora d'una producció: l'hi ha tret l'equip o, si cadascú tria les seves produccions, ha dit que no la farà (22b-tries);
// o és un reforç d'una altra producció.
const isExcluded = (prodId, mid) => !!(S.productions.get(prodId)?.excluded || []).includes(mid) || choseNo(mid, prodId) || (isGuest(mid) && !guestOf(prodId, mid));
const convoked = (s, sec) => !s.sections || !s.sections.length || s.sections.includes(sec);
// Les baixes temporals: les de la fitxa (amb el motiu, que només veuen l'equip i la persona) o, si no es poden llegir, les
// dates soles (away), que es desen a la part pública de la fitxa perquè els arxivers i qui no és de l'equip sàpiguen qui hi és.
const leavesOf = m => m.leaves || m.away || [];
const onLeave = (m, date) => leavesOf(m).find(l => l.from && l.from <= date && (!l.to || l.to >= date));
/** Out of the roll for this session: on leave, or not doing any of its productions. */
const isOut = (s, m) => !!onLeave(m, s.date) || sessionProds(s).every(p => isExcluded(p, m.id));
/** Effective mark. ctxProd: when computing one production's stats, members outside it count as «No fa». */
function effMark(session, member, ctxProd) {
  if (ctxProd && isExcluded(ctxProd, member.id)) return { s: 'NP', auto: true, why: 'prod' };
  const m = attDoc(session.id, member.section)?.marks?.[member.id];
  if (m && m.s) return m;
  const lv = onLeave(member, session.date);
  if (lv) return { s: 'NP', auto: true, why: 'leave', leave: lv };
  if (sessionProds(session).every(p => isExcluded(p, member.id))) return { s: 'NP', auto: true, why: 'prod' };
  return null;
}
const hasData = (s, sec) => { const d = attDoc(s.id, sec); return !!(d && d.marks && Object.keys(d.marks).length); };
/** Quantes persones de la corda s'han marcat, d'entre les que hi han de ser: qui és de baixa o no fa la producció no hi
 * compta (si no, una corda amb molta gent fora de la producció sortiria mig marcada abans de passar llista). */
function progress(session, sec) {
  let done = 0, total = 0;
  for (const m of membersOf(sec)) {
    if (isOut(session, m)) continue;
    total++;
    if (effMark(session, m)) done++;
  }
  return { done, total };
}
const nowHHMM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** La sessió ja ha començat (un dia passat, o avui a partir de l'hora d'inici). */
const hasBegun = s => s.date < TODAY || (s.date === TODAY && (s.time || '00:00') <= nowHHMM());
function defaultSession(list) {
  if (!list.length) return null;
  const todays = list.filter(s => s.date === TODAY);
  if (todays.length) {
    const d = new Date(), soon = `${pad(d.getHours() + 1)}:${pad(d.getMinutes())}`;
    return todays.filter(s => (s.time || '00:00') <= soon).pop() || todays[0];
  }
  const past = list.filter(s => s.date < TODAY);
  return past.length ? past[past.length - 1] : list[0];
}
/** Past sessions (or today's, once finished) where this section still has people without a mark. */
function pendingSessions(sec) {
  const hhmm = nowHHMM();
  return allSessions().filter(s => convoked(s, sec)
    && (s.date < TODAY || (s.date === TODAY && (s.end || s.time || '23:59') <= hhmm))
    && (() => { const pr = progress(s, sec); return pr.done < pr.total; })());
}
/** Minutes late if someone arrives right now (only for today's session, once started). */
/** «Marxa ara»: els minuts que falten per acabar la sessió (només mentre dura i si té hora de final). */
function earlyNow(session) {
  if (!session || session.date !== TODAY || !session.end) return 0;
  const [h, m] = session.end.split(':').map(Number);
  const end = new Date(); end.setHours(h, m, 0, 0);
  const mins = Math.ceil((end.getTime() - Date.now()) / 60000);
  return mins > 0 && mins <= sessionMins(session) ? mins : 0;
}
function lateNow(session) {
  if (!session || session.date !== TODAY || !session.time) return 0;
  const [h, m] = session.time.split(':').map(Number);
  const start = new Date(); start.setHours(h, m, 0, 0);
  const mins = Math.floor((Date.now() - start.getTime()) / 60000);
  return mins > 0 && mins <= 240 ? mins : 0;
}
/** La producció que s'assaja ara: de les que estan dins de les seves dates, la del pròxim assaig. Una que ja ha fet l'última
 *  sessió no hi compta, encara que la data de final sigui més tard (el Dido acabava el 25/10 i l'últim assaig va ser el 17/10). */
function runningProduction(ps) {
  const live = ps.filter(p => p.start <= TODAY && (p.end || '9999') >= TODAY);
  const next = p => allSessions(p.id).find(s => s.date >= TODAY)?.date || '9999';
  return live.filter(p => next(p) < '9999').sort((a, b) => next(a).localeCompare(next(b)))[0] || live[0] || null;
}
function currentProductionId() {
  const ps = productionsSorted();
  const now = runningProduction(ps);
  if (now) return now.id;
  const withData = ps.filter(p => allSessions(p.id).some(s => SECTIONS.some(x => hasData(s, x.id))));
  return (withData.pop() || ps[0])?.id || null;
}
/** La producció d'una persona: la que fa ara; si no, la propera que farà; si no, l'última que ha fet. Una producció que
 * ha dit que no fa (o de la qual l'han tret) no hi compta, encara que sigui la del cor. */
function myProductionId(me) {
  const ps = productionsSorted().filter(p => !isExcluded(p.id, me.id) && allSessions(p.id).length);
  const now = runningProduction(ps);
  if (now) return now.id;
  const next = ps.find(p => (p.start || '') > TODAY);
  if (next) return next.id;
  return ps.at(-1)?.id || null;   // no en fa cap: no hi ha res a ensenyar
}
/** Les produccions que una persona fa ara mateix (començades i amb sessions per endavant), de la que té l'assaig més aviat a la
 *  que el té més tard; si no en fa cap ara, la de myProductionId. */
function myRunningProductionIds(me) {
  const next = p => allSessions(p.id).find(s => s.date >= TODAY)?.date || '';
  const live = productionsSorted().filter(p => !isExcluded(p.id, me.id) && p.start <= TODAY && (p.end || '9999') >= TODAY && next(p))
    .sort((a, b) => next(a).localeCompare(next(b)));
  if (live.length) return live.map(p => p.id);
  const one = myProductionId(me);
  return one ? [one] : [];
}
// mAll = minuts de les sessions on se l'esperava; mDone = minuts que hi ha estat (un retard hi resta els minuts que ha fet tard,
// i marxar abans d'hora, els que s'ha perdut del final). left = quantes vegades ha marxat abans, i leftMin, quants minuts.
// pend = sessions que encara s'han de fer (només a la vista de tota la producció: compten a mAll, però no a mDone).
const emptyCounts = () => ({ P: 0, R: 0, FJ: 0, FNJ: 0, NP: 0, min: 0, left: 0, leftMin: 0, mAll: 0, mDone: 0, pend: 0 });
const clockMins = t => /^\d{1,2}:\d{2}$/.test(t || '') ? +t.slice(0, -3) * 60 + +t.slice(-2) : null;
/** Minuts que compta una sessió: el temps d'assaig, si s'ha posat (un cap de setmana amb pauses i àpats); si no, de l'hora
 *  d'inici a la de final; i si no en té, dues hores (com al calendari). */
function sessionMins(s) {
  if (+s.mins > 0) return Math.round(+s.mins);
  const a = clockMins(s.time), b = clockMins(s.end);
  return a != null && b != null && b > a ? b - a : 120;
}
/** Entre quantes produccions es reparteix una sessió, mirant-la des d'una (pid): una sessió compartida (alsoIn) sense ordre
 *  compta a parts iguals per a cadascuna (un assaig de 2 h de l'Oratori i de Sant Esteve, 1 h a cada una). Sense producció
 *  (tota la temporada, una llista), la sessió sencera. Amb l'ordre triat, vegeu sessionSlots. */
function sessionShare(s, pid) {
  if (!pid) return 1;
  const ps = new Set(sessionProds(s).filter(id => S.productions.has(id)));
  return ps.has(pid) ? ps.size : 1;
}
/** Un assaig compartit amb l'ordre triat (parts: [{p, to}], vegeu sheetSession): la primera estona d'una producció fins a
 *  l'hora del canvi (to), i després la següent. Torna el tros de cadascuna, en ordre: {p, a, b} en minuts que compten (del
 *  minut a al b) i fa/fb en fracció de la sessió. Una hora de canvi que falta, o que no cap entre l'inici, els altres canvis
 *  i el final, es reparteix a parts iguals amb les del costat; sense hores, tot a parts iguals. null si la sessió no té
 *  ordre (o les parts no lliguen amb les seves produccions): llavors compta a parts iguals i sense ordre (sessionShare).
 *  Els avisos al mòbil en fan el mateix (.github/scripts/norma.py › slots). */
function sessionSlots(s) {
  if (!s || !Array.isArray(s.parts)) return null;
  const ps = new Set(sessionProds(s).filter(id => S.productions.has(id)));
  const live = s.parts.filter(x => x && S.productions.has(x.p));
  if (ps.size < 2 || live.length !== ps.size || new Set(live.map(x => x.p)).size !== ps.size || !live.every(x => ps.has(x.p))) return null;
  const T = sessionMins(s), n = live.length, a0 = clockMins(s.time), z = clockMins(s.end);
  const f = [0];
  if (a0 != null && z != null && z > a0) {
    const cut = live.slice(0, -1).map(x => clockMins(x.to));
    let prev = a0;
    const ok = cut.map(c => { const v = c != null && c > prev && c < z; if (v) prev = c; return v; });
    for (let i = 0; i < n - 1; i++) {
      if (ok[i]) { f.push((cut[i] - a0) / (z - a0)); continue; }
      let j = i;
      while (j < n - 1 && !ok[j]) j++;
      const lo = f[f.length - 1], hi = j < n - 1 ? (cut[j] - a0) / (z - a0) : 1;
      for (let k = i; k < j; k++) f.push(lo + (hi - lo) * (k - i + 1) / (j - i + 1));
      i = j - 1;
    }
  } else for (let i = 1; i < n; i++) f.push(i / n);
  f.push(1);
  return live.map((x, i) => ({ p: x.p, a: T * f[i], b: T * f[i + 1], fa: f[i], fb: f[i + 1] }));
}
const slotOf = (s, pid) => pid ? sessionSlots(s)?.find(x => x.p === pid) || null : null;
/** Minuts d'una sessió que compten per a la producció pid: el seu tros (sessionSlots) o la seva part igual (sessionShare). */
const partMins = (s, pid) => { const sl = slotOf(s, pid); return sl ? sl.b - sl.a : sessionMins(s) / sessionShare(s, pid); };
/** «20:00–21:15 Oratori · 21:15–22:30 Sant Esteve»: com es reparteix un assaig compartit amb ordre (o res). */
function partsLine(s) {
  const sl = sessionSlots(s);
  if (!sl) return '';
  const a0 = clockMins(s.time), z = clockMins(s.end), clock = !(+s.mins > 0) && a0 != null && z != null && z > a0;
  const hm = v => { const t = Math.round(v); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  return sl.map(x => `${clock ? `${hm(a0 + (z - a0) * x.fa)}–${hm(a0 + (z - a0) * x.fb)}` : minsText(x.b - x.a)} ${prodShort(S.productions.get(x.p))}`).join(' · ');
}
/** Minuts que compten d'una marca: els que dura la sessió i els que hi ha estat (sense el retard ni el que ha marxat abans),
 *  per a la producció pid (vegeu sessionShare). Amb l'ordre triat (sessionSlots), el retard es resta de la primera estona i
 *  marxar abans, de l'última: qui arriba tard a un assaig d'Oratori i Sant Esteve, ho perd de l'Oratori. «No fa» no hi compta. */
function markMins(s, mk, pid) {
  if (!mk || mk.s === 'NP') return null;
  const all = sessionMins(s), on = mk.s === 'P' || mk.s === 'R', late = mk.s === 'R' ? +mk.min || 0 : 0, early = +mk.early || 0;
  const sl = slotOf(s, pid);
  if (sl) return { all: sl.b - sl.a, done: on ? Math.max(0, Math.min(sl.b, all - early) - Math.max(sl.a, late)) : 0 };
  const n = sessionShare(s, pid);
  return { all: all / n, done: on ? (all - Math.min(all, late + early)) / n : 0 };
}
/** Suma una marca als comptadors (amb els minuts per a la producció pid, si n'hi ha). */
function countMark(c, s, mk, pid) {
  c[mk.s]++;
  if (mk.s === 'R') c.min += +mk.min || 0;
  if ((mk.s === 'P' || mk.s === 'R') && +mk.early > 0) { c.left++; c.leftMin += +mk.early; }
  const mm = markMins(s, mk, pid);
  if (mm) { c.mAll += mm.all; c.mDone += mm.done; }
}
// L'assistència es compta en minuts: un retard de 30′ en un assaig de 3 h compta com 2 h 30′ de les 3 h.
const rate = c => c.mAll ? c.mDone / c.mAll : null;
/** Minuts en hores i minuts: «18 h 30 min», «2 h», «45 min». */
/** El mateix per a les xifres grans, amb les unitats petites (vegeu .kpi-v). */
const minsKpi = n => minsText(n).replace(/ (h|min)\b/g, '<small>$1</small>');
const minsText = n => { const t = Math.max(0, Math.round(+n || 0)), h = Math.floor(t / 60), m = t % 60; return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`; };
const punctuality = c => { const d = c.P + c.R; return d ? c.P / d : null; };

/* ---------- Season ---------- */
function seasonCfg() {
  const d = new Date(), y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  const season = { name: `Temporada ${y}-${String(y + 1).slice(2)}`, from: `${y}-09-01`, to: `${y + 1}-07-31`, ...(S.config.season || {}) };
  return { season };
}
/** El període de les estadístiques: una producció o tota la temporada. */
function currentScope() {
  const { season } = seasonCfg();
  if (ui.statsScope !== 'prod') return { kind: 'range', from: season.from, to: season.to, name: season.name };
  if (!ui.statsProd || !S.productions.has(ui.statsProd)) ui.statsProd = currentProductionId();
  const p = S.productions.get(ui.statsProd);
  return p ? { kind: 'prod', id: p.id, name: p.name } : null;
}

/** Les estadístiques d'un període (una producció o unes dates), per persona, per corda i per sessió. mode:
 *  · 'past': només les sessions fetes (un dia passat, o d'avui amb llista). És el que val per als certificats.
 *  · 'now': les fetes i, de les que han de venir, les absències ja avisades (com va ara cadascú: qui ha avisat que faltarà
 *    a tres assajos ja ho veu al seu percentatge).
 *  · 'all': sobre totes les sessions del període: les que falten compten com a no fetes (pend). Si hi ha deu assajos
 *    iguals i se n'ha fet un, qui hi ha anat té un 10%; a la vista 'now', un 100%.
 *  counted (sessió a sessió) només porta les sessions fetes. */
function computeStats(scope, secFilter, mode = 'past') {
  const base = scope.kind === 'prod' ? allSessions(scope.id) : allSessions().filter(s => s.date >= scope.from && s.date <= scope.to);
  const used = new Set();
  const ctx = scope.kind === 'prod' ? scope.id : null;
  const members = [...S.members.values()].filter(m => !secFilter || m.section === secFilter);
  const per = new Map(members.map(m => [m.id, { m, ...emptyCounts(), hist: [], notes: [] }]));
  const tot = emptyCounts();
  const bySec = Object.fromEntries(SECTIONS.map(s => [s.id, emptyCounts()]));
  const bySession = [];
  for (const s of base) {
    const c = emptyCounts();
    let any = false;
    for (const m of members) {
      if (!convoked(s, m.section)) continue;
      const rec = per.get(m.id);
      const done = hasData(s, m.section);
      if (s.date < TODAY || (s.date === TODAY && done)) {
        const mk = done ? effMark(s, m, ctx) : null;
        rec.hist.push({ s, mk });
        used.add(s.id);
        if (!mk) continue;
        any = true;
        for (const x of [c, tot, rec, bySec[m.section]]) countMark(x, s, mk, ctx);
        if (mk.note) rec.notes.push({ s, mk });
        continue;
      }
      // Encara no s'ha fet (o avui, sense llista).
      if (s.date === TODAY) { rec.hist.push({ s, mk: null }); used.add(s.id); }
      if (mode === 'past') continue;
      const mk = effMark(s, m, ctx);
      if (mk && (mk.s === 'FJ' || mk.s === 'FNJ')) {
        if (s.date > TODAY) rec.hist.push({ s, mk, ahead: true });
        used.add(s.id);
        for (const x of [tot, rec, bySec[m.section]]) countMark(x, s, mk, ctx);
        if (mk.note) rec.notes.push({ s, mk });
      } else if (!mk && mode === 'all') {
        used.add(s.id);
        const all = markMins(s, { s: 'FJ' }, ctx).all;
        for (const x of [tot, rec, bySec[m.section]]) { x.pend++; x.mAll += all; }
      }
    }
    if (any) bySession.push({ s, c });
  }
  const rows = [...per.values()].filter(r => r.m.active !== false || (r.P + r.R + r.FJ + r.FNJ + r.NP) > 0);
  const sessions = base.filter(s => s.date <= TODAY || used.has(s.id));
  return { sessions, all: base, counted: bySession, tot, bySec, rows, mode };
}

/* ---------- Norma: assistència mínima per fer el concert ---------- */
// RULE_SKIP (concerts, actuacions i «Altres») depèn del tipus d'agrupació: vegeu applyGroupConfig.
const minAttendance = () => Math.min(100, Math.max(1, +S.config.minAttendance || 80));
/** L'audició: qui no arriba a la norma però sí a aquest percentatge pot fer el concert si la passa (Ajustos › Norma).
 *  null si no n'hi ha (no s'ha posat, o no és per sota de la norma). */
const minAudition = () => { const v = +S.config.minAudition; return v > 0 && v < minAttendance() ? v : null; };
/** La franja d'un percentatge (fracció) respecte de la norma: 'hi' (hi arriba, verd), 'mid' (només amb audició, taronja) o
 *  'lo' (vermell). Es compara com a ruleStatus, sense arrodonir. */
function attBand(v) {
  if (v == null) return '';
  if (v >= minAttendance() / 100) return 'hi';
  const a = minAudition();
  return a && v >= a / 100 ? 'mid' : 'lo';
}
/** El percentatge d'assistència, sense que l'arrodoniment el faci saltar de franja: un 79,6% amb la norma del 80% és «79%». */
function attPct(v) {
  if (v == null) return '—';
  let n = Math.round(v * 100);
  const b = attBand(v), a = minAudition();
  if (b !== 'hi' && n >= minAttendance()) n = minAttendance() - 1;
  if (b === 'lo' && a && n >= a) n = a - 1;
  return n + '%';
}
/** El mateix per a les xifres grans (vegeu .kpi-v). */
const attPctBig = v => attPct(v).replace('%', '<small>%</small>');
/** El percentatge pintat amb el color de la seva franja. */
const attPctHtml = (v, cls = '') => v == null ? '—' : `<span class="band b-${attBand(v)}${cls ? ' ' + cls : ''}">${attPct(v)}</span>`;
/** status: ok | risk (ara és a sota, però encara hi pot arribar) | aud (ja no hi arriba, però sí al mínim de l'audició: vegeu
 *  minAudition) | out (ja no hi pot arribar) | null (sense dades o no la fa).
 *  Es compta en minuts, com les estadístiques: att/abs/remaining són assajos, i attM/absM/remM, els minuts (d'una sessió
 *  compartida, només la part d'aquesta producció: vegeu partMins). Les absències ja avisades d'assajos que han de venir hi
 *  compten com a faltes, no com a assajos que queden; ahead diu quantes n'hi ha (no són assajos fets: vegeu rsCount). */
function ruleStatus(prodId, member) {
  if (!prodId || isExcluded(prodId, member.id)) return null;
  const min = minAttendance() / 100;
  let att = 0, abs = 0, ahead = 0, remaining = 0, attM = 0, absM = 0, remM = 0;
  for (const s of allSessions(prodId)) {
    if (RULE_SKIP.has(s.type) || !convoked(s, member.section)) continue;
    let marked = s.date <= TODAY && hasData(s, member.section) ? effMark(s, member, prodId) : null;
    if (!marked && s.date > TODAY) { const f = effMark(s, member, prodId); if (f && (f.s === 'FJ' || f.s === 'FNJ')) { marked = f; ahead++; } }
    if (!marked) { if (s.date >= TODAY && !onLeave(member, s.date)) { remaining++; remM += partMins(s, prodId); } continue; }
    const mm = markMins(s, marked, prodId);
    if (!mm) continue;
    if (marked.s === 'P' || marked.s === 'R') att++; else abs++;
    attM += mm.done; absM += mm.all - mm.done;
  }
  if (!(att + abs)) return null;
  const done = attM + absM;
  const cur = attM / done, best = (attM + remM) / (done + remM);
  const aud = minAudition() / 100 || null;
  return { cur, best, att, abs, ahead, remaining, attM, absM, remM, status: best < min ? (aud != null && best >= aud ? 'aud' : 'out') : cur < min ? 'risk' : 'ok' };
}

/** «9 de 10 assajos fets i 1 absència avisada»: d'on surt el percentatge de ruleStatus, sense fer passar les absències avisades
 *  d'assajos que encara han de venir per assajos fets. */
function rsCount(rs) {
  const done = rs.att + rs.abs - (rs.ahead || 0);
  return `${rs.att} de ${done} ${done === 1 ? 'assaig fet' : 'assajos fets'}${rs.ahead ? ` i ${rs.ahead === 1 ? '1 absència avisada' : `${rs.ahead} absències avisades`}` : ''}`;
}

/* ---------- Absence notices ---------- */
const absencesFor = (sid, mid) => [...S.absences.values()].filter(a => a.memberId === mid && (a.sessionIds || []).includes(sid) && a.status !== 'rejected');
const pendingAbsences = () => [...S.absences.values()].filter(a => a.status === 'pending');

/* ================= Mutations ================= */
function setMark(session, member, patch) {
  const key = attKey(session.id, member.section);
  const doc = clone(attDoc(session.id, member.section) || { sessionId: session.id, section: member.section, marks: {} });
  doc.date = session.date;   // per poder llegir només les llistes dels trimestres que no s'han arxivat
  doc.marks = doc.marks || {};
  if (patch === null) delete doc.marks[member.id];
  else doc.marks[member.id] = { ...(doc.marks[member.id] || {}), ...patch };
  const m = doc.marks[member.id];
  if (m) {
    if (m.s !== 'R') delete m.min;
    if (m.s !== 'P' && m.s !== 'R') delete m.early;   // «Ha marxat abans»: només qui hi era
    if (m.s !== 'FJ' && m.s !== 'FNJ') delete m.note;
    for (const k of Object.keys(m)) if (m[k] === undefined || m[k] === '') delete m[k];
  }
  doc.updatedAt = new Date().toISOString();
  saveAttendance(key, doc);
}
/** Desa una llista. Si és d'un trimestre arxivat, també la corregeix a l'arxiu (que és d'on la llegeix tothom). */
function saveAttendance(key, doc) {
  // Llistes privades: les còpies de cadascú les escriu l'equip; si la passa un substitut, ho farà l'equip després.
  if (attPrivate() && !canEdit()) doc.unmirrored = true;
  else mirrorSaved(attDoc(doc.sessionId, doc.section), doc);
  S.attendance.set(key, doc);
  persist('attendance', key, doc);
  const arch = !PREVIEW && doc.date && doc.date <= archCut() ? archiveOf(doc.date) : null;
  if (!arch) return;
  ARCH.docs.set(key, doc);
  const path = new firebase.firestore.FieldPath('docs', key);
  db.doc(`attArchive/${arch.id}`).update(path, doc).catch(writeFailed);
}
function saveProduction(p) {
  S.productions.set(p.id, p); GUESTS = null; persist('productions', p.id, p, 50);
  // Si té caps de corda en funcions, les sessions noves (o canviades de dia) també en tenen (vegeu 04b-en-funcions).
  if (p.roll && Object.keys(p.roll).length) setTimeout(() => syncRollSubs(p.id), 0);
}
function saveConfig(patch) { S.config = { ...S.config, ...patch }; persist('config', 'main', S.config, 200); }

async function removeMany(paths, label) {
  for (const [col, id] of paths) { S[col].delete(id); persist(col, id, null, 20); }
  if (S.mode === 'shared') {
    toast(label || 'Esborrant…');
    await sleep(50);
  }
}

function saveAbsence(a) { S.absences.set(a.id, a); persist('absences', a.id, a, 30); }
/** Accepting a «no vindré» notice marks those sessions as justified (unless already marked by hand). */
function acceptAbsence(a) {
  const m = S.members.get(a.memberId);
  if (m && a.kind === 'absent') {
    for (const sid of a.sessionIds || []) {
      const s = sessionById(sid);
      const cur = s && attDoc(sid, m.section)?.marks?.[m.id];
      if (s && !cur) setMark(s, m, { s: 'FJ', note: `Avisat: ${a.reason || 'sense motiu'}`.slice(0, 120) });
    }
  }
  saveAbsence({ ...a, status: 'accepted', reviewedAt: new Date().toISOString() });
}
