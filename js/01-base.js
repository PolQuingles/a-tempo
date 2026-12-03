// A Tempo · 01-base.js — Constants, tipus d'agrupació i paraules, utilitats, estat, memòria del mòbil, rols i classes (dades derivades).
// Els fitxers de js/ són scripts clàssics que comparteixen l'àmbit global i es carreguen en ordre (vegeu index.html).
'use strict';

/* ================= Constants ================= */
const STATUS = {
  P:   { label: 'Assisteix',               short: 'Present' },
  R:   { label: 'Retard',                  short: 'Retard' },
  FNJ: { label: 'Falta no justificada',    short: 'No just.' },
  FJ:  { label: 'Falta justificada',       short: 'Justif.' },
  NP:  { label: 'No fa aquesta producció', short: 'No fa' },
};
const ORDER = ['P', 'R', 'FNJ', 'FJ', 'NP'];
const PARTS = ['1', '2', '1 o 2'];
const WEEKDAYS = [ ['1','dl'], ['2','dt'], ['3','dc'], ['4','dj'], ['5','dv'], ['6','ds'], ['0','dg'] ];
const LS_UI = 'atempo:ui:v1';
const COLS = ['members', 'productions', 'attendance'];
const CLASS_COLS = ['classes', 'classReq', 'classPlan', 'classNotes', 'classPriv'];
const CLASS_MARKS = ['P', 'R', 'FJ', 'FNJ'];
// Fins on enrere es llegeixen els dies de classe.
// Els dies de classe que es tenen carregats: dos mesos enrere i els que vénen. Els mesos anteriors es baixen quan algú els obre (needClassMonth).
const CLASS_FROM = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
const CLASS_MONTHS = new Map();   // 'aaaa-mm' -> 'loading' | 'done' | 'error'

/* ================= Agrupacions: tipus, seccions i paraules ================= */
// L'app serveix per a cors, orquestres, bandes i altres agrupacions. El tipus decideix les paraules
// («cantaires i cordes», «músics i seccions»…), les seccions per defecte i els tipus de sessió.
// Les seccions de cada agrupació es desen a config/main.sections i es poden canviar a Ajustos.
const FOUNDER = 'nSN9kYDkzPik239jnsMsCSYW';   // la primera agrupació: conserva les adreces d'abans
const CONCERT = { show: 'concert', Show: 'Concert', el: 'el concert', del: 'del concert', els: 'els concerts', next: 'Proper concert', list: 'Llista de concert' };
const ACTUACIO = { show: 'actuació', Show: 'Actuació', el: 'l’actuació', del: 'de l’actuació', els: 'les actuacions', next: 'Propera actuació', list: 'Llista d’actuació' };
const MUSICS = { member: 'músic', members: 'músics', section: 'secció', sections: 'seccions', leader: 'cap de secció', leaders: 'caps de secció',
  part: 'part', parts: 'parts', play: 'tocar', plays: 'toca', balance: 'Plantilla per seccions' };
const KINDS = {
  cor: {
    label: 'Cor', hint: 'Cor, coral o grup vocal',
    words: { member: 'cantaire', members: 'cantaires', section: 'corda', sections: 'cordes', leader: 'cap de corda', leaders: 'caps de corda',
      part: 'veu', parts: 'veus', play: 'cantar', plays: 'canta', balance: 'Equilibri de veus',
      group: 'cor', el: 'el cor', del: 'del cor', al: 'al cor', tot: 'tot el cor', aquest: 'aquest cor', sh: CONCERT },
    sections: [['S', 'Sopranos'], ['C', 'Contralts'], ['T', 'Tenors'], ['B', 'Baixos']],
    types: ['Assaig', 'Assaig parcial', 'Assaig pregeneral', 'Assaig general', 'Assaig amb orquestra', 'Concert', 'Cap de setmana de treball', 'Viatge / intercanvi', 'Altres'],
    shows: ['Concert'],
  },
  orquestra: {
    label: 'Orquestra', hint: 'Simfònica, de cambra, de joves…',
    words: { ...MUSICS, group: 'orquestra', el: 'l’orquestra', del: 'de l’orquestra', al: 'a l’orquestra', tot: 'tota l’orquestra', aquest: 'aquesta orquestra', sh: CONCERT },
    sections: [['V1', 'Violins primers'], ['V2', 'Violins segons'], ['Va', 'Violes'], ['Vc', 'Violoncels'], ['Cb', 'Contrabaixos'], ['Fu', 'Vent fusta'], ['Me', 'Vent metall'], ['Pc', 'Percussió i arpa']],
    types: ['Assaig', 'Assaig parcial', 'Assaig de corda', 'Assaig de vent', 'Assaig general', 'Assaig amb solistes', 'Assaig amb cor', 'Concert', 'Enregistrament', 'Gira', 'Altres'],
    shows: ['Concert', 'Enregistrament'],
  },
  banda: {
    label: 'Banda', hint: 'Banda de música, de cornetes i tambors…',
    words: { ...MUSICS, group: 'banda', el: 'la banda', del: 'de la banda', al: 'a la banda', tot: 'tota la banda', aquest: 'aquesta banda', sh: ACTUACIO },
    sections: [['Fl', 'Flautes i oboès'], ['Cl', 'Clarinets'], ['Sx', 'Saxòfons'], ['Tp', 'Trompetes'], ['Tr', 'Trompes'], ['Tb', 'Trombons'], ['Bt', 'Bombardins i tubes'], ['Pc', 'Percussió']],
    types: ['Assaig', 'Assaig parcial', 'Assaig general', 'Concert', 'Cercavila', 'Processó', 'Altres'],
    shows: ['Concert', 'Cercavila', 'Processó'],
  },
  cobla: {
    label: 'Cobla', hint: 'Cobla de sardanes',
    words: { ...MUSICS, group: 'cobla', el: 'la cobla', del: 'de la cobla', al: 'a la cobla', tot: 'tota la cobla', aquest: 'aquesta cobla', sh: ACTUACIO },
    sections: [['Fb', 'Flabiol i tibles'], ['Te', 'Tenores'], ['Tp', 'Trompetes'], ['Tb', 'Trombó i fiscorns'], ['Cb', 'Contrabaix']],
    types: ['Assaig', 'Audició', 'Concert', 'Ballada', 'Enregistrament', 'Altres'],
    shows: ['Audició', 'Concert', 'Ballada', 'Enregistrament'],
  },
  cambra: {
    label: 'Grup de cambra', hint: 'Quartet, ensemble, música antiga…',
    words: { ...MUSICS, group: 'grup', el: 'el grup', del: 'del grup', al: 'al grup', tot: 'tot el grup', aquest: 'aquest grup', sh: CONCERT },
    sections: [['V', 'Veus'], ['I', 'Instruments']],
    types: ['Assaig', 'Assaig general', 'Concert', 'Enregistrament', 'Altres'],
    shows: ['Concert', 'Enregistrament'],
  },
  altres: {
    label: 'Una altra agrupació', hint: 'Colla, esbart, grup de teatre…',
    words: { member: 'membre', members: 'membres', section: 'secció', sections: 'seccions', leader: 'responsable de secció', leaders: 'responsables de secció',
      part: 'part', parts: 'parts', play: 'participar', plays: 'participa', balance: 'Plantilla per seccions',
      group: 'grup', el: 'el grup', del: 'del grup', al: 'al grup', tot: 'tot el grup', aquest: 'aquest grup', sh: ACTUACIO },
    sections: [['A', 'Secció A'], ['B', 'Secció B']],
    types: ['Assaig', 'Assaig general', 'Actuació', 'Reunió', 'Altres'],
    shows: ['Actuació'],
  },
};
const kindOf = () => KINDS[S.config.kind] ? S.config.kind : 'cor';
const defaultSections = kind => (KINDS[kind] || KINDS.cor).sections.map(([id, name]) => ({ id, name, short: id }));
let SECTIONS = [], SEC_MAP = {}, TYPES = [], SHOWS = new Set(), RULE_SKIP = new Set(), V = {};
// Una secció que ja no existeix (fitxes antigues) es mostra amb el seu codi en lloc de trencar-se.
const SEC = new Proxy({}, { get: (_, id) => SEC_MAP[id] || { id: String(id), name: String(id), short: String(id) } });
const secShort = id => SEC[id].short;
const secPick = (x, pressed) => `<button type="button" class="pick" aria-pressed="${!!pressed}" data-sec="${esc(x.id)}"><span class="vl">${esc(x.short)}</span> ${esc(x.name)}</button>`;
const isShow = s => !!s && SHOWS.has(s.type);
/** Recompute sections, session types and words from the group's config. */
function applyGroupConfig() {
  const kind = kindOf(), k = KINDS[kind];
  const list = Array.isArray(S.config.sections) && S.config.sections.length ? S.config.sections : defaultSections(kind);
  SECTIONS = list.filter(x => x && x.id).map(x => ({ id: String(x.id), name: x.name || String(x.id), short: x.short || String(x.id) }));
  SEC_MAP = Object.fromEntries(SECTIONS.map(x => [x.id, x]));
  TYPES = Array.isArray(S.config.types) && S.config.types.length ? S.config.types : k.types;
  SHOWS = new Set(k.shows);
  RULE_SKIP = new Set([...k.shows, 'Altres', 'Reunió']);
  const w = k.words;
  V = { ...w, kind, Member: capz(w.member), Members: capz(w.members), Section: capz(w.section), Sections: capz(w.sections),
    Leader: capz(w.leader), Part: capz(w.part), Group: capz(w.group), Tot: capz(w.tot), Kind: k.label,
    Teacher: kind === 'cor' ? 'Professor de cant' : 'Professor', Teaching: kind === 'cor' ? 'Professorat de cant' : 'Professorat',
    classes: kind === 'cor' ? 'Classes de cant' : 'Classes' };
  if (SECTIONS.length && !SEC_MAP[ui.section]) ui.section = SECTIONS[0].id;
  if (ui.rollSec && !SEC_MAP[ui.rollSec]) ui.rollSec = null;
  if (ui.statsSec && !SEC_MAP[ui.statsSec]) ui.statsSec = '';
}

const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  go: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg>',
  clip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1l8.5-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.8-7.8"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>',
};

/* ================= Utils ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Un toc de vibració (Android), només després que la persona hagi tocat la pantalla: si no, el navegador ho bloqueja. */
const buzz = pattern => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(pattern); } catch {} };
const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const normText = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Filter an already-rendered list without re-rendering, so the search box keeps the focus. */
function filterList(input) {
  const q = normText(input.value).trim();
  const root = $(input.dataset.target) || document;
  let shown = 0;
  for (const li of $$('[data-find]', root)) { const hit = !q || li.dataset.find.includes(q); li.hidden = !hit; if (hit) shown++; }
  for (const g of $$('[data-group]', root)) g.hidden = !!q && !$$('[data-find]:not([hidden])', g).length;
  const empty = $('.find-empty', root);
  if (empty) empty.hidden = shown > 0;
}
const pad = n => String(n).padStart(2, '0');
/** Un nombre amb el nom en singular o plural: nPl(1, 'dia', 'dies') → «1 dia». */
const nPl = (n, sg, pl) => `${n} ${n === 1 ? sg : pl}`;
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = isoDate(new Date());
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtD = (s, o) => { try { return new Intl.DateTimeFormat('ca-ES', o).format(parseISO(s)); } catch { return s; } };
const capz = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const longDate = s => capz(fmtD(s, { weekday: 'long', day: 'numeric', month: 'long' }));
const shortDate = s => fmtD(s, { day: 'numeric', month: 'short' });
const ddmm = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '';
const timeRange = s => s.time ? (s.end ? `${s.time}–${s.end}` : s.time) : '';
const partTag = m => m.part ? `${secShort(m.section)}${m.part.replace(' o ', '/')}` : '';
const wdShort = s => fmtD(s, { weekday: 'short' });
const monthYear = s => capz(fmtD(s, { month: 'long', year: 'numeric' }));
const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
const kpiPct = v => v == null ? '—' : `${Math.round(v * 100)}<small>%</small>`;
/* ---------- Noms de persona ---------- */
// Els noms es mostren «Nom Cognoms» (Pol Quingles). Les fitxes es van crear «Cognoms, Nom» (Quingles, Pol): en carregar-les
// i en desar-les passen a «Nom Cognoms», i la forma amb coma es guarda a sortName per continuar ordenant per cognom.
const fullName = n => { const t = String(n || '').trim(); return t.includes(',') ? t.split(',').reverse().map(x => x.trim()).filter(Boolean).join(' ') : t; };
/** Per ordenar per cognom: la forma «Cognoms, Nom» (si no se sap, tot el que va després de la primera paraula). */
function nameSortKey(o) {
  if (o.sortName) return o.sortName;
  const t = String(o.name || '').trim();
  if (t.includes(',')) return t;
  const w = t.split(/\s+/);
  return w.length > 1 ? `${w.slice(1).join(' ')}, ${w[0]}` : t;
}
/** Una fitxa o un compte amb el nom «Cognoms, Nom» passa a «Nom Cognoms»; si se li ha canviat el nom, sortName ja no val. */
function normPersonName(o) {
  if (!o || typeof o.name !== 'string') return o;
  const t = o.name.trim();
  if (t.includes(',')) return { ...o, name: fullName(t), sortName: t.split(',').map(x => x.trim()).filter(Boolean).join(', ') };
  if (o.sortName && fullName(o.sortName) !== t) { const { sortName, ...rest } = o; return rest; }
  return o;
}
const byName = (a, b) => nameSortKey(a).localeCompare(nameSortKey(b), 'ca');

/* ================= State ================= */
const S = {
  mode: 'loading',          // loading | setup | nokey | nostaff | pick | create | suspended | badlink | shared
  ready: false,
  error: null,
  role: null,               // edit | read
  uid: null,
  config: { name: '', alertFNJ: 3, minAttendance: 80, demo: false },
  members: new Map(),
  memberPriv: new Map(), // amb les llistes privades: el que la resta no ha de veure de cada fitxa (vegeu MEMBER_PRIV)
  productions: new Map(),
  attendance: new Map(),
  absences: new Map(),
  staff: new Map(),       // email -> { email, name, roles: [admin|director|gerencia|secretaria|leader|voice|singer], section?, memberId? } (es llegeix quan cal: ensureStaff)
  staffReady: false,
  subs: new Map(),        // <sessionId>_<corda> -> substitute for that roll call
  rsvp: new Map(),        // <sessionId>_<memberId> -> { answer: yes|no, note }
  announcements: new Map(),
  polls: new Map(),
  pollVotes: new Map(),   // <pollId>_<memberId> -> { choices, note }
  classes: new Map(),     // <id> -> one day of singing lessons, with its slots
  classReq: new Map(),    // <id> -> a lateness/absence notice or a swap request
  classPlan: new Map(),   // <teacher email> -> their fixed weekly timetable
  classNotes: new Map(),  // <classId>_<slotId> -> what was worked on (teacher and that singer only)
  classPriv: new Map(),   // <classId>_<slotId> -> la nota privada del professor: l'alumne no la veu
  students: new Map(),    // <memberId> -> la fitxa de cant (objectius i repertori): la meva i, al professorat, la dels seus alumnes
  classLog: new Map(),    // <id> -> una entrada del quadern de cant (students/<membre>/log): les meves i les de les fitxes obertes
  works: new Map(),      // <id> -> una obra del repertori: partitures, àudios, durada, solistes i petits grups
  messages: new Map(),    // <id> -> un missatge dins l'app, a tothom o a unes cordes (21-missatges)
  memberDocs: null,       // secretaria: documents i quotes de cada persona (es llegeixen quan cal)
  trips: new Map(),       // <id> -> una sortida o gira: dates, transport i habitacions
  tripSignups: new Map(), // <tripId>_<memberId> -> qui hi va, amb quin transport i a quina habitació
  threads: new Map(),     // <id> -> una conversa privada entre algú de la plantilla i l'equip (25-converses)
  joinReq: null,          // <correu> -> qui ha obert l'enllaç del cor i espera accés (només l'administració; 12c-entrar)
  me: null,               // la fitxa d'accés de qui ha entrat (staff/<correu>)
  memberId: null,         // la seva fitxa de la plantilla, si en té
  profiles: null,         // qui porta les persones: les fitxes que omple cadascú (es llegeixen quan cal: llistes i sortides)
  health: null,           // secretaria i gerència: les al·lèrgies i intoleràncies de cadascú (health/<membre>)
  push: new Map(),        // staff: one doc per device that has notifications on (read when «Qui ha entrat» opens)
  pushOn: false,          // this device
  pushPrefs: null,
  pushCordes: null,
  email: '',              // signed-in Google account
  userName: '',
  groups: [],             // [{ id, name, kind, status }] the groups this account belongs to
  group: null,            // directory record of the active group: { id, name, kind, status, fileQuotaMB, stats }
  platform: null,         // true when this account runs the platform (plataforma/equip)
  pro: false,             // Usuari Pro (plataforma/pro, or the platform team): may create groups and change or delete the ones they run
};
const ui = {
  tab: 'avisos', section: '', sessionId: null, rollSec: null,
  calProd: 'all', calPast: false, calView: 'month',
  statsScope: 'prod', statsProd: null, statsSec: '', statsSort: 'pct', statsMode: 'now',
  manage: 'personal', people: 'singer', pmFilter: 'all', absFilter: 'pending',
  clWho: null, clMonth: null, clDay: null, clProfOpen: false, qlTab: 'diari', qlFilter: 'tot', rollDay: null,
  attArea: null, clTab: null,   // Assistència: la meva, la de la corda o la de tot el cor; Classes del professorat: llista o alumnes
};
/* ---------- Memòria del mòbil, per agrupació ---------- */
// Cada agrupació guarda a part la pestanya oberta, els avisos vistos, etc.
let GID = null;
const lsKey = base => GID ? `${base}:${GID}` : base;
function lsGet(base) {
  try { return localStorage.getItem(lsKey(base)); } catch { return null; }
}
function lsSet(base, v) { try { v == null ? localStorage.removeItem(lsKey(base)) : localStorage.setItem(lsKey(base), v); } catch {} }
function loadUI() {
  try { Object.assign(ui, JSON.parse(lsGet(LS_UI) || '{}')); } catch {}
  if (ui.statsScope === 'term') ui.statsScope = 'season';   // els trimestres ja no hi són
  ui.sessionId = null;
  ui.clWho = null;   // el calendari de Classes comença pel professor/a de la meva classe (vegeu classCalWho)
}
function saveUI() {
  lsSet(LS_UI, JSON.stringify({ tab: ui.tab, section: ui.section, calProd: ui.calProd, calView: ui.calView, statsScope: ui.statsScope, statsSec: ui.statsSec, statsSort: ui.statsSort, statsMode: ui.statsMode, manage: ui.manage, people: ui.people, pmFilter: ui.pmFilter, board: ui.board, att: ui.att, attArea: ui.attArea, clTab: ui.clTab }));
}
// Rols de les persones de l'agrupació. Una persona pot tenir-ne més d'un (p. ex. cap de corda i cantaire).
// Administració ho pot fer tot; direcció, caps i equip passen llista i editen; cantaires i músics només llegeixen.
const ROLE_KEYS = ['admin', 'director', 'gerencia', 'secretaria', 'leader', 'archive', 'festes', 'voice', 'singer'];
// Els rols de l'equip es diuen per la funció (Direcció, Arxiu…), no per qui la fa.
const roleLabel = r => ({ admin: 'Administració', director: 'Direcció', gerencia: 'Gerència', secretaria: 'Secretaria', leader: V.Leader, archive: 'Arxiu', festes: 'Comissió de festes', singer: V.Member, voice: V.Teaching }[r] || r);
const EDIT_ROLES = new Set(['admin', 'director', 'gerencia', 'secretaria', 'leader']);
/** The roles of a person record, in ROLE_KEYS order: the list, or the single role of older records. */
const rolesOf = p => {
  const list = !p ? [] : Array.isArray(p.roles) && p.roles.length ? p.roles : p.role ? [p.role] : [];
  return ROLE_KEYS.filter(k => list.includes(k));
};
const hasRole = (p, r) => rolesOf(p).includes(r);
const rolesText = p => rolesOf(p).map(roleLabel).join(' · ') || 'Sense rol';
const roleLevel = p => rolesOf(p).some(r => EDIT_ROLES.has(r)) ? 'edit' : 'read';
/** What a set of roles lets that person do, in one or two sentences. */
const rolesHint = roles => !roles.length ? 'Tria almenys un rol.' : [
  roles.includes('admin') ? 'Ho pot fer tot: persones, identitat i dades de l’agrupació.'
    : roles.some(r => ['director', 'gerencia'].includes(r)) ? `Porta les produccions, les sessions, els Ajustos i el tauler, i veu l’assistència de tot ${V.el}${roles.includes('director') ? ' (la direcció també en respon les absències)' : ''}.`
    : roles.includes('secretaria') ? 'Porta les persones (fitxes, altes i baixes, documents i quotes) i el tauler.'
    : roles.includes('leader') ? `Passa llista de la seva ${V.section} i en respon les absències.`
    : roles.includes('festes') ? ''
    : 'Veu tota l’app en mode lectura, sense poder-hi canviar res.',
  roles.some(r => ['secretaria', 'gerencia'].includes(r)) && !roles.includes('admin') ? 'Veu les al·lèrgies, per organitzar els àpats.' : '',
  roles.includes('singer') ? `Té el seu espai: avisa de les seves absències i veu la seva assistència.` : '',
  roles.includes('leader') ? `Porta una ${V.section}.` : '',
  roles.includes('festes') && !roles.some(r => BOARD_ROLES.includes(r)) ? `Porta el tauler amb l’equip (anuncis, enquestes, les bandes, documents i sortides; el repertori, no), en veu les respostes i els resultats i pot escriure missatges a tothom o a les ${V.sections} que triï. La resta, només la veu.` : '',
  roles.includes('archive') ? `Porta el repertori (obres, solos, partitures, àudios i materials), reparteix les partitures en paper (les de la seva ${V.section} i, si cal, les de les altres), les recull en acabar cada producció i pot escriure missatges a la seva ${V.section}.` : '',
  roles.includes('gerencia') || roles.includes('secretaria') ? 'Forma part de l’equip de l’agrupació.' : '',
  roles.includes('voice') ? `Porta les ${V.classes.toLowerCase()}: en fa el calendari i rep les absències i els canvis dels ${V.members}.` : '',
].filter(Boolean).join(' ');
// «Mira l'app com…»: l'administració veu l'app tal com la veu una persona concreta, amb tots els seus rols. Només canvia el
// que es veu en aquest mòbil: no es desa res (vegeu previewBlocked). PREVIEW = { roles, memberId, section, email, name, label }.
let PREVIEW = null;
/** Qui soc a efectes de la pantalla: la fitxa de qui ha entrat o, a la vista prèvia, la de qui s'està mirant. Cadascú veu
 *  l'app amb tots els seus rols alhora: les pestanyes i el que pot fer són la suma dels de cada rol (vegeu 03b-rols). */
const ME = () => PREVIEW ? { email: PREVIEW.email || '', name: PREVIEW.name || '', roles: PREVIEW.roles, section: PREVIEW.section || '', memberId: PREVIEW.memberId || '' } : S.me;
const myEmail = () => PREVIEW ? PREVIEW.email || '' : S.email || '';
const iHave = r => hasRole(ME(), r);
const canEdit = () => S.role === 'edit' && (!PREVIEW || PREVIEW.roles.some(r => EDIT_ROLES.has(r)));
/** L'equip del tauler, que també porta el repertori (amb els arxivers): com boardEdit a les regles. */
const BOARD_ROLES = ['admin', 'director', 'gerencia', 'secretaria'];
const canBoardTeam = () => S.role === 'edit' && BOARD_ROLES.some(iHave);
/** Qui porta el tauler (anuncis, enquestes i bandes, documents i sortides) i en veu les respostes: l'equip i la comissió de
 *  festes, que són cantaires i no editen res més (com boardPost a les regles). */
const canBoard = () => canBoardTeam() || iHave('festes');
/** Qui porta les produccions i les seves sessions (Gestió › Produccions i el calendari): l'administració, la direcció i la gerència. */
const PROD_ROLES = ['admin', 'director', 'gerencia'];
const canProd = () => S.role === 'edit' && PROD_ROLES.some(iHave);
/** Qui porta les persones (Gestió › Personal): les fitxes de la plantilla, els comptes, els telèfons i les fitxes personals. */
const PEOPLE_ROLES = ['admin', 'director', 'gerencia', 'secretaria'];
const canPeople = () => S.role === 'edit' && PEOPLE_ROLES.some(iHave);
/** Les al·lèrgies i intoleràncies (dades de salut, a health/<membre>): només les veuen la secretaria i la gerència. */
const HEALTH_ROLES = ['secretaria', 'gerencia'];
/** Qui llegeix l'assistència de tot el cor (vegeu attAll a les regles). Un cap de corda que no té cap d'aquests rols només
 *  llegeix la de la seva corda: llavors torna la corda; si no, ''. És el compte qui decideix què es llegeix. */
const ALL_ATT_ROLES = ['admin', 'director', 'gerencia'];
const attScopeSec = () => S.role === 'edit' && !!S.me && !rolesOf(S.me).some(r => ALL_ATT_ROLES.includes(r)) && hasRole(S.me, 'leader') ? S.me.section || '-' : '';
/* Què pot llegir el compte segons les regles (firestore.rules). Per a les dades que es carreguen mana el compte, no la vista
 * prèvia: si l'administració mira l'app com una altra persona, continua llegint el que li toca a ella. */
const acctHas = (...rs) => S.role === 'edit' && !!S.me && rs.some(r => hasRole(S.me, r));
const readsAllAtt = () => acctHas(...ALL_ATT_ROLES);
/** Passa llista i respon les absències de totes les cordes (attWriteAll): l'administració i la direcció. */
const writesAllAtt = () => acctHas('admin', 'director');
const readsPeople = () => acctHas(...PEOPLE_ROLES);
const readsHealth = () => acctHas(...HEALTH_ROLES);
const readsBoard = () => acctHas(...BOARD_ROLES) || (!!S.me && hasRole(S.me, 'festes'));
const seesHealth = () => S.role === 'edit' && HEALTH_ROLES.some(iHave) && readsHealth();
const isAdmin = () => S.role === 'edit' && !PREVIEW && hasRole(S.me, 'admin');
/** Name, type, sections and look of the group, and deleting it: only a Pro user who runs it. */
const canManageGroup = () => isAdmin() && S.pro;
/* ---------- Classes de cant ---------- */
const classesOn = () => !!S.config.classesOn;
/** Fa el calendari de classes i respon els avisos: el professorat i l'administració. */
const teachesClasses = () => iHave('voice') || iHave('admin');
const classDays = who => [...S.classes.values()].filter(c => !who || (c.teacher || '') === who)
  .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.id || '').localeCompare(b.id || ''));
/** El dia de classe de l'altra persona d'un canvi d'hora: el mateix o, si canvien entre dies, l'altre. */
const swapWithClass = r => r.withClassId || r.classId;
/** Els llocs del dia, amb els canvis d'hora acceptats ja aplicats. Un canvi entre dos dies (el dilluns amb el dimecres)
 *  posa cadascú a l'hora de l'altre, cada dia al seu document. */
function classSlots(c) {
  const slots = (c.slots || []).map(x => ({ ...x }));
  const by = new Map(slots.map(x => [x.id, x]));
  for (const r of S.classReq.values()) {
    if (r.kind !== 'swap' || r.status !== 'accepted') continue;
    const wc = swapWithClass(r);
    if (r.classId !== c.id && wc !== c.id) continue;
    if (wc === r.classId) {
      const a = by.get(r.slotId), b = by.get(r.withSlotId);
      if (a && b) { const t = a.memberId; a.memberId = b.memberId; b.memberId = t; a.swapped = b.swapped = true; }
    } else if (r.classId === c.id) { const a = by.get(r.slotId); if (a && r.withMemberId) { a.memberId = r.withMemberId; a.swapped = true; } }
    else { const b = by.get(r.withSlotId); if (b) { b.memberId = r.memberId; b.swapped = true; } }
  }
  return slots;
}
/** Els dies de classe d'aquella setmana amb el mateix professor (p. ex. el dilluns i el dimecres) que encara han de venir:
 *  entre ells es pot canviar l'hora. */
function weekClasses(c) {
  if (!c) return [];
  const dow = (new Date(c.date + 'T12:00:00').getDay() + 6) % 7, mon = addDays(c.date, -dow), sun = addDays(mon, 6);
  return classDays(c.teacher || '-').filter(x => x.date >= mon && x.date <= sun && x.date >= TODAY && classLive(x));
}
/** La meva hora per agafar un canvi obert: la que l'altre m'ofereix o, si no, la meva d'aquella setmana (primer el mateix dia). */
function mySwapSlot(r) {
  const c = S.classes.get(r.classId);
  const offer = r.offers && myId() ? r.offers[myId()] : '';
  if (offer) { const [cid, sid] = offer.split('|'); const oc = S.classes.get(cid), ox = oc && classSlots(oc).find(x => x.id === sid && x.memberId === myId()); if (ox) return { c: oc, x: ox }; }
  for (const k of [c, ...weekClasses(c).filter(x => x.id !== c?.id)]) {
    const x = k && mySlot(k);
    if (x && !(k.id === r.classId && x.id === r.slotId)) return { c: k, x };
  }
  return null;
}
const mySlot = c => { const id = myId(); return id ? classSlots(c).find(x => x.memberId === id) : null; };
const classNoteFor = (classId, slotId) => S.classNotes.get(`${classId}_${slotId}`);
const classLive = c => c && !c.cancelled;
/** Canvis d'hora oberts que puc agafar: d'un altre, pendents, i aquell dia hi tinc hora. */
const openSwaps = () => {
  const id = myId();
  if (!id) return [];
  return [...S.classReq.values()].filter(r => r.kind === 'swap' && r.open && r.status === 'pending' && r.memberId !== id
    && (!r.to || r.to.includes(id))
    && classLive(S.classes.get(r.classId)) && S.classes.get(r.classId)?.date >= TODAY
    && !!mySwapSlot(r));
};
/** Assajos o concerts que es trepitgen amb una hora de classe. */
function classClash(c, x) {
  const m = S.members.get(x.memberId || '');
  if (!m || !x.time) return null;
  const from = parseTime(x.time), to = from + (+x.mins || 30);
  return allSessions().find(s => s.date === c.date && s.time && convoked(s, m.section)
    && parseTime(s.time) < to && (parseTime(s.end) || parseTime(s.time) + 120) > from) || null;
}
/** La meva propera classe: el primer dia que ve on tinc hora. */
function nextClass() {
  if (!classesOn() || !myId()) return null;
  for (const c of classDays()) {
    if (c.date < TODAY || !classLive(c)) continue;
    const x = mySlot(c);
    if (x) return { c, slot: x };
  }
  return null;
}
/** De qui és una hora de classe un cop aplicats els canvis d'hora. */
const slotMember = x => x.markFor || x.memberId || '';
const inClasses = () => !!myId() && classDays().some(c => (c.slots || []).some(x => x.memberId === myId()));
/** Els avisos que toquen una hora concreta: els de retard o absència segueixen la persona
 *  (si s'ha fet un canvi, van amb ella a l'hora nova); els canvis d'hora, les dues hores. */
const slotReqs = (c, slot) => [...S.classReq.values()]
  .filter(r => !['cancelled', 'rejected'].includes(r.status)
    && (r.kind === 'swap' ? (r.classId === c.id && r.slotId === slot.id) || (swapWithClass(r) === c.id && r.withSlotId === slot.id)
      : r.classId === c.id && r.memberId === slot.memberId))
  .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
/** Encara té sentit respondre-hi: el dia hi és, no s'ha anul·lat i no ha passat. Les peticions velles deixen de sortir. */
const reqOpen = r => [r.classId, swapWithClass(r)].every(id => { const c = S.classes.get(id); return classLive(c) && c.date >= TODAY; });
/** Aquest dia de classe és meu: el professor que el fa, o l'administració. La resta del professorat no en veu les marques ni els avisos. */
const ownsClass = c => teachesClasses() && (isAdmin() || (!!c && c.teacher === myEmail()));
const reqsToAnswer = () => { const id = myId(); return id ? [...S.classReq.values()].filter(r => r.kind === 'swap' && r.status === 'pending' && r.withMemberId === id && reqOpen(r)) : []; };
const reqsForTeacher = () => [...S.classReq.values()].filter(r => r.status === 'pending' && r.kind !== 'swap' && reqOpen(r) && ownsClass(S.classes.get(r.classId)));
/** The member this account really is (from the account record or a personal link), if any. */
const myId = () => { const id = PREVIEW ? PREVIEW.memberId : S.memberId; return id && S.members.has(id) ? id : null; };
const subKey = (sid, sec) => `${sid}_${sec}`;
const subFor = (sid, sec) => S.subs.get(subKey(sid, sec));
/** Member allowed to take today's roll for this session and section. */
const isMySub = (sid, sec) => { const x = subFor(sid, sec); return !!x && !!myId() && x.memberId === myId() && x.until > Date.now(); };
/** Qui passa llista d'una corda (vegeu attSecW a les regles): l'administració i la direcció, de totes; el cap de corda, de la seva. */
const canWriteAtt = sec => S.role === 'edit' && (['admin', 'director'].some(iHave) || (iHave('leader') && ME()?.section === sec));
const canMark = (s, sec) => canWriteAtt(sec) || (!!s && isMySub(s.id, sec));
const mySubs = () => { const id = myId(); return id ? [...S.subs.values()].filter(x => x.memberId === id && x.until > Date.now()) : []; };
