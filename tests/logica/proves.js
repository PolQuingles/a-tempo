// Proves de la lògica de l'app, sense navegador: percentatges, norma d'assistència, importador d'horaris, dates de les
// classes, arxiu de l'assistència, text amb format i pla d'assaig. Es carrega després de tots els fitxers de js/ (vegeu run.js).
'use strict';
const PROVES = [];
const prova = (name, fn) => PROVES.push({ name, fn });
function igual(a, b, what) {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) throw new Error(`${what || 'valor'}: ${x} en lloc de ${y}`);
}
function cert(v, what) { if (!v) throw new Error(what || 'no es compleix'); }
const prop = (a, b, what) => { if (Math.abs(a - b) > 1e-9) throw new Error(`${what || 'valor'}: ${a} en lloc de ${b}`); };
const D = n => addDays(TODAY, n);

/** Una agrupació de proves: 4 cordes i qui calgui, amb les produccions i les llistes que es passin. */
function escenari({ members = [], productions = [], attendance = {}, config = {} }) {
  S.config = { name: 'Proves', alertFNJ: 3, minAttendance: 80, demo: false, ...config };
  applyGroupConfig();
  S.role = 'edit';
  S.members = new Map(members.map(m => [m.id, { active: true, ...m }]));
  S.productions = new Map(productions.map(p => [p.id, { excluded: [], ...p }]));
  S.attendance = new Map(Object.entries(attendance));
  ARCH.docs = new Map(); ARCH.by = new Map();
}
const marks = (sid, sec, m) => ({ [`${sid}_${sec}`]: { sessionId: sid, section: sec, marks: Object.fromEntries(Object.entries(m).map(([k, s]) => [k, { s }])) } });

/* ---------- Percentatges ---------- */
prova('rate i punctuality: minuts fets sobre els minuts convocats (el «no fa» no compta)', () => {
  const c = emptyCounts(), s = { time: '19:00', end: '21:00' };
  for (const mk of [{ s: 'P' }, { s: 'P' }, { s: 'P' }, { s: 'R' }, { s: 'FJ' }, { s: 'FNJ' }, { s: 'NP' }, { s: 'NP' }]) countMark(c, s, mk);
  prop(rate(c), 4 / 6, 'un retard sense minuts compta sencer');
  prop(punctuality(c), 3 / 4, 'puntualitat');
  igual(rate(emptyCounts()), null, 'sense dades');
  igual(pct(2 / 3), '67%'); igual(pct(null), '—'); igual(pct(1), '100%');
});
prova('assistència en minuts: un retard compta pels minuts que s’hi ha estat, i cada sessió pel que dura', () => {
  igual(sessionMins({ time: '18:30', end: '21:30' }), 180, 'de l’inici al final');
  igual(sessionMins({ time: '18:30' }), 120, 'sense final, dues hores');
  igual(sessionMins({}), 120, 'sense hora');
  igual(sessionMins({ time: '21:00', end: '20:00' }), 120, 'un final abans de l’inici no val');
  const c = emptyCounts();
  countMark(c, { time: '19:00', end: '22:00' }, { s: 'R', min: 30 });   // 2 h 30′ de 3 h
  countMark(c, { time: '19:00', end: '21:00' }, { s: 'P' });            // 2 h de 2 h
  countMark(c, { time: '19:00', end: '20:00' }, { s: 'FNJ' });          // 0 d’1 h
  prop(rate(c), (150 + 120) / (180 + 120 + 60), 'minuts');
  igual(c.min, 30, 'minuts de retard');
  const d = emptyCounts();
  countMark(d, { time: '19:00', end: '20:00' }, { s: 'R', min: 400 });
  igual(rate(d), 0, 'un retard més llarg que la sessió no resta més del que dura');
  escenari({
    members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }],
    productions: [{ id: 'p', name: 'Tardor', start: D(-30), end: D(30), sessions: [
      { id: 's1', date: D(-10), type: 'Assaig', time: '19:00', end: '22:00' }, { id: 's2', date: D(-5), type: 'Assaig', time: '19:00', end: '22:00' },
      { id: 's3', date: D(3), type: 'Assaig', time: '19:00', end: '22:00' }] }],
    attendance: { ...marks('s1', 'S', { a: 'P' }), s2_S: { sessionId: 's2', section: 'S', marks: { a: { s: 'R', min: 90 } } } },
  });
  const r = ruleStatus('p', S.members.get('a'));
  prop(r.cur, 270 / 360, 'la norma també va en minuts');
  prop(r.best, 450 / 540, 'si ve al que queda');
  igual([r.att, r.abs, r.remaining], [2, 0, 1], 'i els assajos, en nombre');
});
prova('«Ha marxat abans»: es resten els minuts del final, com un retard', () => {
  const c = emptyCounts();
  countMark(c, { time: '19:00', end: '22:00' }, { s: 'P', early: 45 });           // 2 h 15′ de 3 h
  countMark(c, { time: '19:00', end: '22:00' }, { s: 'R', min: 30, early: 30 });  // 2 h de 3 h
  countMark(c, { time: '19:00', end: '20:00' }, { s: 'R', min: 40, early: 40 });  // no pot restar més del que dura
  prop(rate(c), (135 + 120 + 0) / (180 + 180 + 60), 'minuts');
  igual([c.left, c.leftMin, c.min], [3, 115, 70], 'quants cops i quants minuts ha marxat abans, a part dels retards');
  const d = emptyCounts();
  countMark(d, { time: '19:00', end: '20:00' }, { s: 'FNJ', early: 30 });
  igual([d.left, d.mDone], [0, 0], 'una falta no té «marxa abans»');
});
prova('tria de produccions: qui diu que no, no la fa; el mínim només es pot incomplir dient que no', () => {
  const ps = [['a', -40], ['b', 10], ['c', 40], ['d', 80], ['e', 120]].map(([id, off]) => ({ id, name: id.toUpperCase(), start: D(off), end: D(off + 7),
    sessions: [{ id: id + '1', date: D(off), type: 'Assaig' }, { id: id + '2', date: D(off + 7), type: 'Concert' }] }));
  escenari({ members: [{ id: 'm', name: 'Puig, Anna', section: 'S' }, { id: 'n', name: 'Vila, Pere', section: 'T' }], productions: ps });
  S.config.season = { name: 'T', from: D(-60), to: D(200) };
  S.prodChoice = new Map([['m', { memberId: 'm', prods: { c: 'no', d: 'no' } }]]);
  igual(isExcluded('c', 'm'), false, 'amb l’opció desactivada, les tries no compten');
  S.config.prodChoice = true;
  igual(isExcluded('c', 'm'), true, 'ha dit que no');
  igual(isExcluded('b', 'm'), false, 'no ha dit res: la fa');
  igual(isOut(allSessions('c')[0], S.members.get('m')), true, 'no hi està convocada');
  const s = choiceSummary('m');
  igual([s.total, s.yes, s.no, s.none], [5, 1, 2, 2], 'la que ja ha començat (A) compta que la fa');
  igual(s.ok, true, '3 de 5 = 60%');
  igual(choiceSummary('m', { c: 'no', d: 'no', e: 'no' }).ok, false, 'dient que no a una més, no hi arriba');
  igual(choiceSummary('m', { c: 'no', d: 'no', e: 'no' }).need, 3, 'en necessita 3');
  S.config.prodChoiceMin = 40;
  igual(choiceSummary('m', { c: 'no', d: 'no', e: 'no' }).ok, true, 'amb un mínim del 40%, sí');
  igual(choicesPending('m'), true, 'B i E encara per dir');
  igual(choicesPending('n'), true);
  S.prodChoice.set('n', { memberId: 'n', prods: { b: 'yes', c: 'yes', d: 'yes', e: 'no' } });
  igual(choicesPending('n'), false, 'ho ha dit tot (A ja ha començat)');
  S.productions.get('d').excluded = ['m'];
  igual(choiceSummary('m').total, 4, 'la que li ha tret l’equip no compta');
  delete S.config.prodChoice; delete S.config.prodChoiceMin; S.prodChoice = new Map();
});
prova('llistes privades: les còpies de cadascú només es tornen a escriure per a qui ha canviat', () => {
  const prev = { sessionId: 's', marks: { a: { s: 'P' }, b: { s: 'R', min: 10 }, c: { s: 'FJ', note: 'metge' } } };
  const next = { sessionId: 's', marks: { a: { s: 'P' }, b: { s: 'R', min: 15 }, d: { s: 'FNJ' } } };
  igual(mirrorDiff(prev, next).map(([m, mk]) => [m, mk && mk.s]), [['b', 'R'], ['c', null], ['d', 'FNJ']]);
  igual(mirrorDiff(null, { marks: { a: { s: 'P' } } }).length, 1, 'llista nova');
  igual(mirrorMark({ s: 'R', min: 5, note: '', auto: true }), { s: 'R', min: 5 }, 'només la marca, els minuts i la nota');
  S.config.attPrivate = true; S.role = 'read';
  igual(attHidden(), true, 'un cantaire no veu les llistes');
  S.role = 'edit';
  igual(attHidden(), false, 'qui passa llista, sí');
  delete S.config.attPrivate;
});
prova('arxiu de partitures: A repartir, Repartida i Retornada, per corda i per a tot el cor', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Vila, Clara', section: 'S' }, { id: 'c', name: 'Bosch, Marc', section: 'T' }, { id: 'd', name: 'Font, Pere', section: 'B' }],
    productions: [{ id: 'p', name: 'Tardor', sessions: [{ id: 's', date: D(5), type: 'Assaig' }], excluded: ['d'] }] });
  S.scores = new Map();
  const m = id => S.members.get(id);
  igual(scoreSummary('p', 'w', '').state, 'todo', 'al principi, a repartir');
  igual(scoreSummary('p', 'w', '').n, 3, 'qui no fa la producció no en té');
  setScore('p', 'w', m('a'), 'given'); setScore('p', 'w', m('b'), 'given');
  igual(scoreSummary('p', 'w', 'S').state, 'given', 'les sopranos ja la tenen');
  igual(scoreSummary('p', 'w', '').state, 'todo', 'el cor encara no: falta el tenor');
  igual(S.scores.get('p_w_S').section, 'S', 'un document per corda');
  setScore('p', 'w', m('c'), 'given');
  igual(scoreSummary('p', 'w', '').state, 'given');
  setScore('p', 'w', m('a'), 'returned');
  const x = scoreSummary('p', 'w', '');
  igual([x.state, x.given, x.returned], ['given', 3, 1], 'una de tornada: encara repartida');
  setScore('p', 'w', m('b'), 'returned'); setScore('p', 'w', m('c'), 'returned');
  igual(scoreSummary('p', 'w', '').state, 'returned', 'totes tornades');
  setScore('p', 'w', m('c'), '');
  igual(scoreOf('p', 'w', m('c')), '', 'es pot desfer');
  S.scores = new Map();
});
prova('arxiu de partitures: qui no fa la producció no hi surt, tret que tingui la partitura (llavors, amb el recordatori)', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' },
    { id: 'b', name: 'Vila, Clara', section: 'S', leaves: [{ from: D(-10), to: D(30) }] },        // de baixa tota la producció
    { id: 'c', name: 'Bosch, Marc', section: 'T' },                                               // «No fa» a mig camí
    { id: 'd', name: 'Font, Pere', section: 'B' },                                                // «No fa» des del principi
    { id: 'e', name: 'Mas, Laia', section: 'S', active: false },                                  // ja no és al cor
    { id: 'f', name: 'Roca, Neus', section: 'C', leaves: [{ from: D(-10), to: D(2) }] },          // de baixa uns dies i torna
    { id: 'g', name: 'Soler, Pau', section: 'T', leaves: [{ from: D(3) }] }],                     // de baixa fins al final
    productions: [{ id: 'p', name: 'Tardor', sessions: [{ id: 's1', date: D(-5), type: 'Assaig' }, { id: 's2', date: D(5), type: 'Assaig' }, { id: 's3', date: D(10), type: 'Assaig' }], excluded: ['c', 'd'] }] });
  S.scores = new Map();
  const m = id => S.members.get(id), why = prodOut('p');
  igual(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => why(m(id))), ['', 'baixa', 'prod', 'prod', 'cor', '', 'baixa'], 'per què no la fa cadascú');
  igual(scorePeople('p', '').map(x => x.id).sort(), ['a', 'f'], 'només qui la fa n’ha de tenir');
  igual(scoreSummary('p', 'w', '').n, 2, 'qui no l’ha rebuda i no la fa no compta');
  setScore('p', 'w', m('c'), 'given'); setScore('p', 'w', m('e'), 'given'); setScore('p', 'w', m('g'), 'given');
  const rows = scoreRows('p', '', ['w']);
  igual(rows.map(r => `${r.m.id}:${r.out}`).sort(), ['a:', 'c:prod', 'e:cor', 'f:', 'g:baixa'], 'qui la té, encara que ja no la faci, hi surt');
  igual(scoreRows('p', 'S', ['w']).map(r => r.m.id).sort(), ['a', 'e'], 'per corda: les sopranos (la que ja no és al cor hi és perquè la té)');
  const x = scoreSummary('p', 'w', '');
  igual([x.n, x.given, x.state], [5, 3, 'todo'], 'compten per recollir-les');
  cert(/però té la partitura: l’ha de retornar/.test(outNote('prod', 'given')), 'el recordatori diu que l’ha de retornar');
  cert(/^Ja no és/.test(outNote('cor', 'given')), 'qui ha deixat el cor');
  igual(outNote('', 'given'), '', 'qui la fa no té recordatori');
  setScore('p', 'w', m('c'), 'returned');
  cert(/ja l’ha retornada/.test(outNote('prod', 'returned')), 'un cop tornada, ho diu');
  igual(scoreRows('p', '', ['w']).some(r => r.m.id === 'c'), true, 'i encara hi surt (per si cal desfer-ho)');
  setScore('p', 'w', m('c'), '');
  igual(scoreRows('p', '', ['w']).some(r => r.m.id === 'c'), false, 'si mai l’ha tinguda, ja no hi surt');
  S.scores = new Map();
});
prova('reforços: només fan la seva producció; a les altres no surten enlloc', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'B' }, { id: 'r', name: 'Gómez, Mateu', section: 'B' }],
    productions: [{ id: 'p', name: 'Oratori', sessions: [{ id: 's1', date: D(-2), type: 'Assaig' }, { id: 's2', date: D(3), type: 'Assaig' }], guests: ['r'] },
      { id: 'q', name: 'Sant Esteve', sessions: [{ id: 's3', date: D(4), type: 'Assaig' }, { id: 'sx', date: D(6), type: 'Assaig', alsoIn: ['p'] }] }] });
  const m = id => S.members.get(id);
  igual([isExcluded('p', 'r'), isExcluded('q', 'r'), isExcluded('q', 'a')], [false, true, false], 'fa l’Oratori i no Sant Esteve');
  igual(isOut(sessionById('s3'), m('r')), true, 'a una sessió de l’altra producció és fora');
  igual(strayGuest(sessionById('s3'), m('r')), true, 'i ni tan sols surt a la llista');
  igual(strayGuest(sessionById('sx'), m('r')), false, 'a una sessió compartida amb la seva, sí');
  igual(strayGuest(sessionById('s1'), m('a')), false, 'qui és del cor sempre hi surt');
  igual(effMark(sessionById('s3'), m('r'))?.why, 'prod', 'compta com «No fa»');
  igual(guestProds('r').map(p => p.id), ['p']);
  saveProduction({ ...clone(S.productions.get('q')), guests: ['r'] });
  igual(isExcluded('q', 'r'), false, 'en desar una producció, es torna a mirar qui és reforç de què');
});
prova('codis d’arxiu: per ordre de codi, els R dels reforços al final, i el de la producció mana sobre el de sempre', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'B' }, { id: 'b', name: 'Vila, Joan', section: 'B' }, { id: 'c', name: 'Abad, Marc', section: 'B' }, { id: 'r', name: 'Gómez, Mateu', section: 'B' }, { id: 'z', name: 'Ros, Pau', section: 'B' }],
    productions: [{ id: 'p', name: 'Oratori', sessions: [{ id: 's1', date: D(3), type: 'Assaig' }], guests: ['r'] }] });
  S.kit = new Map();
  const m = id => S.members.get(id);
  setCode(m('a'), 'b10'); setCode(m('b'), 'B2'); setCode(m('c'), 'B1');
  igual(nextGuestCode('p'), 'R1', 'el primer reforç');
  setCode(m('r'), nextGuestCode('p'), 'p');
  igual([codeOf(m('a')), codeOf(m('r'), 'p'), codeOf(m('r')), codeOf(m('z'))], ['B10', 'R1', '', ''], 'en majúscules; el R només val a la producció');
  igual(nextGuestCode('p'), 'R2', 'el següent');
  igual(membersOf('B').sort(codeCmp('p')).map(x => x.id), ['c', 'b', 'a', 'r', 'z'], 'B1, B2, B10, R1 i qui no en té');
  setCode(m('b'), 'B7', 'p');
  igual([codeOf(m('b'), 'p'), codeOf(m('b'))], ['B7', 'B2'], 'un codi només per a una producció');
  setCode(m('b'), '', 'p');
  igual(codeOf(m('b'), 'p'), 'B2', 'en treure’l, torna el de sempre');
  igual(Object.keys(S.kit.get('B').prod.p), ['r'], 'i a la producció només hi queda el reforç');
  igual(S.kit.get('B').section, 'B', 'un document per corda');
  S.kit = new Map();
});
prova('carpeta i etiqueta: qui en té, qui no i qui falta mirar', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Vila, Clara', section: 'S' }, { id: 'c', name: 'Mas, Laia', section: 'S', active: false }, { id: 'r', name: 'Gómez, Mia', section: 'S' }],
    productions: [{ id: 'old', name: 'Passada', sessions: [{ id: 's0', date: D(-30), type: 'Assaig' }], guests: ['r'] }] });
  S.kit = new Map();
  const m = id => S.members.get(id);
  igual(kitPeople('S').map(x => x.id).sort(), ['a', 'b'], 'qui ja no és al cor, i el reforç d’una producció acabada, no');
  igual(kitStarted('S'), false, 'encara no es porta');
  setKit(m('a'), 'folder', 'yes'); setKit(m('a'), 'label', 'no'); setKit(m('b'), 'folder', 'yes');
  const x = kitSummary('S');
  igual([x.n, x.folder.yes, x.folder.no, x.label.yes, x.label.no, x.unk], [2, 2, 0, 0, 1, 1], 'el recompte');
  igual(kitStarted('S'), true, 'ja es porta');
  setKit(m('a'), 'folder', '');
  igual(kitOf(m('a'), 'folder'), '', 'es pot desfer');
  S.kit = new Map();
});
prova('arxiver: el rol porta la seva corda, també si la fitxa en canvia', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }] });
  const acc = { email: 'a@x.cat', roles: ['archive', 'singer'], role: 'archive', section: 'S', memberId: 'a' };
  igual(accountForMember(acc, { ...S.members.get('a'), section: 'C' }, S.members.get('a')).section, 'C', 'canvia de corda');
  igual(accountForMember({ ...acc, roles: ['leader', 'archive', 'singer'] }, { ...S.members.get('a'), leader: false }, { ...S.members.get('a'), leader: true }).section, 'S', 'si deixa de ser cap de corda, continua sent arxiver de la seva');
  igual(rolesOf(acc), ['archive', 'singer']);
  igual(roleLevel(acc), 'read', 'no passa llista');
});
prova('rols sumats: cadascú té les pestanyes i els permisos de tots els seus rols, sense triar-ne cap', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 't', name: 'Bosch, Marc', section: 'T', leader: true }] });
  S.classes = new Map();
  const as = (roles, extra = {}) => {
    S.me = { email: 'x@x.cat', roles, section: extra.section || '', memberId: extra.memberId || '' };
    S.memberId = extra.memberId || null; S.role = roleLevel(S.me);
    return { tabs: tabsForRole().join(','), more: moreTabs().join(','), gestio: gestioOn() ? gestioTabs().join(',') : '', areas: attAreas().join(',') };
  };
  igual(as(['singer'], { memberId: 'a' }), { tabs: 'avisos,llista,calendari,tauler', more: '', gestio: '', areas: 'me,all' }, 'cantaire: la seva i, per llegir, tot el cor');
  igual([attArea(), attTabKeys().join()], ['me', ''], 'i comença per la seva');
  applyRoute('assistencia');
  igual(attArea(), 'me', 'també amb l’enllaç a Assistència (no la porta a tot el cor)');
  ui.attArea = 'all';
  igual(attTabKeys().join(), 'llista,stats,risk', 'de tot el cor, la llista, les estadístiques i el risc (les absències no)');
  ui.attArea = null; S.config.attPrivate = true;
  igual(as(['singer'], { memberId: 'a' }).areas, 'me', 'amb les llistes privades, només la seva');
  delete S.config.attPrivate;
  igual(as(['leader', 'singer'], { section: 'T', memberId: 't' }), { tabs: 'avisos,llista,calendari,tauler', more: '', gestio: '', areas: 'me,sec,all' }, 'cap de corda que canta');
  igual(as(['leader'], { section: 'T' }), { tabs: 'avisos,llista', more: '', gestio: '', areas: 'sec' }, 'cap de corda que no canta');
  igual(as(['archive', 'singer'], { section: 'S', memberId: 'a' }).tabs, 'avisos,llista,calendari,tauler', 'arxiver que canta: l’arxiu és al Tauler');
  igual(as(['director']), { tabs: 'avisos,llista,calendari,tauler,gestio', more: '', gestio: 'personal,produccions,config', areas: 'all' }, 'direcció, amb tota la Gestió');
  igual(as(['gerencia']).gestio, 'personal,produccions,config', 'gerència, amb tota la Gestió');
  igual(as(['secretaria']), { tabs: 'avisos,tauler,gestio', more: '', gestio: 'personal', areas: '' }, 'secretaria');
  S.config.classesOn = true;
  S.classes = new Map([['c1', { id: 'c1', date: D(2), teacher: 'p@x.cat', slots: [{ id: 's1', time: '17:00', memberId: 't' }] }]]);
  igual(as(['admin', 'leader', 'singer'], { section: 'T', memberId: 't' }), { tabs: 'avisos,llista,calendari,tauler,classes', more: 'gestio', gestio: 'personal,produccions,config', areas: 'me,sec,all' },
    'administració que porta una corda i fa classes: cinc pestanyes, i Gestió al menú del compte');
  igual(as(['admin', 'gerencia']), { tabs: 'avisos,llista,calendari,tauler,gestio', more: 'classes', gestio: 'personal,produccions,config', areas: 'all' },
    'administració sense classes pròpies: les classes al menú del compte');
  igual(as(['voice']).tabs, 'avisos,calendari,classes', 'professor de cant');
  igual(clTabKeys(), ['classes', 'calendari', 'alumnes'], 'el professor, a la barra de Classes: les classes, el calendari i els alumnes');
  ui.tab = 'avisos';
  igual(clMode(), true, 'qui només dona classes té sempre la barra de Classes');
  as(['singer'], { section: 'T', memberId: 't' });
  igual(clTabKeys(), ['classes', 'calendari', 'espai'], 'qui fa classes: les classes, el calendari i l’espai personal');
  igual(clMode(), false, 'fora de Classes, la barra de sempre');
  ui.tab = 'classes'; ui.clTab = 'llista';
  igual([clMode(), clTabNow()], [true, 'classes'], 'a Classes, la seva barra (i la part d’abans, «llista», és Classes)');
  // Qui edita què: el tauler i les sessions no són del cap de corda.
  as(['leader', 'singer'], { section: 'T', memberId: 't' });
  igual([canEdit(), canBoard(), canProd(), canRepertoire(), absencesOn()], [true, false, false, false, true], 'el cap de corda passa llista i respon absències');
  as(['director']);
  igual([canBoard(), canProd(), absencesOn()], [true, true, true], 'la direcció porta el tauler, les sessions i les absències');
  as(['secretaria']);
  igual([canBoard(), canProd(), absencesOn()], [true, false, false], 'la secretaria porta el tauler');
  // La comissió de festes: cantaires que porten el tauler (menys el repertori) i escriuen a tothom, sense editar res més.
  igual(as(['festes', 'singer'], { memberId: 'a' }), { tabs: 'avisos,llista,calendari,tauler', more: '', gestio: '', areas: 'me,all' }, 'comissió de festes: les pestanyes d’un cantaire');
  const mail = S.email; S.email = 'x@x.cat';
  igual([S.role, canEdit(), canBoard(), readsBoard(), canRepertoire(), canScores('S'), canProd(), canPeople(), canWriteAll(), canWriteTo()], ['read', false, true, true, false, false, false, false, true, false],
    'la comissió de festes porta el tauler i en llegeix els vots, escriu a tothom (no en privat) i no toca el repertori ni res més');
  as(['secretaria']);
  igual(canWriteTo(), true, 'la secretaria sí que pot escriure en privat');
  S.email = mail;
  as(['festes', 'singer'], { memberId: 'a' });
  igual(rolesText(S.me), 'Comissió de festes · ' + V.Member, 'primer el rol de la comissió (és el que signa els missatges)');
  cert(/Porta el tauler amb l’equip/.test(rolesHint(['festes', 'singer'])) && !/mode lectura/.test(rolesHint(['festes', 'singer'])), 'la pista del rol diu el que fa');
  igual(as(['festes']).tabs, 'avisos,tauler', 'comissió de festes sense fitxa: el Tauler');
  S.me = null; S.memberId = null; S.role = 'edit'; S.config.classesOn = false; S.classes = new Map();
});
prova('la Nit de les Bandes: el programa, el nom com als cartells, el rècord i el calendari', () => {
  igual(parseProgram('21:00 Arribada i photocall\n21.30 - Sopar\n23 h Entrega de les bandes\n1 de cada 3 cantaires ballen\n\nFesta'),
    [{ t: '21:00', what: 'Arribada i photocall' }, { t: '21:30', what: 'Sopar' }, { t: '23:00', what: 'Entrega de les bandes' }, { t: '', what: '1 de cada 3 cantaires ballen' }, { t: '', what: 'Festa' }],
    'una hora només si ho sembla (21:00, 21.30, 23 h); la resta, sense hora');
  igual(programText({ program: parseProgram('21:00 Sopar\nFesta') }), '21:00 Sopar\nFesta', 'i es torna a escriure igual a l’editor');
  igual(galaTitle({ galaName: 'La Nit de les Bandes' }), 'La Nit <i>de les</i> Bandes');
  igual(galaTitle({ galaName: 'Gala dels Premis' }), 'Gala <i>dels</i> Premis');
  igual(galaTitle({ galaName: 'Els Òscars' }), 'Els Òscars', 'el primer mot no es posa mai en cursiva');
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Vila, Clara', section: 'S' }, { id: 'c', name: 'Bosch, Marc', section: 'T' }] });
  igual(bandesRecord({ results: { k1: ['a'], k2: ['b'] } }), null, 'sense ningú amb dues bandes, no hi ha rècord');
  igual(bandesRecord({ results: { k1: ['a'], k2: ['a+c'], k3: ['b'] } }), { n: 2, ids: ['a'] }, 'una banda de parella també compta');
  const ics = galaIcs({ id: 'q', galaName: 'La Nit de les Bandes', galaAt: '2026-12-26', galaTime: '22:30', galaPlace: 'Can Culleretes', galaDress: 'Gala', program: [{ t: '23:00', what: 'Bandes' }] });
  cert(ics.includes('DTSTART;TZID=Europe/Madrid:20261226T223000') && ics.includes('DTEND;TZID=Europe/Madrid:20261227T023000'), 'quatre hores, encara que passi de mitjanit: ' + ics);
  cert(ics.includes('LOCATION:Can Culleretes') && ics.includes('DESCRIPTION:Etiqueta: Gala\\n23:00 Bandes'), 'amb el lloc, l’etiqueta i el programa');
  cert(galaIcs({ id: 'q', galaAt: '2026-12-26' }).includes('DTSTART;VALUE=DATE:20261226'), 'sense hora, tot el dia');
});
prova('canvis d’hora de classe entre els dos dies de la setmana, i a unes quantes persones', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Vila, Clara', section: 'S' }, { id: 'c', name: 'Bosch, Marc', section: 'T' }] });
  const mon = (() => { let d = addDays(TODAY, 7); while (new Date(d + 'T12:00:00').getDay() !== 1) d = addDays(d, 1); return d; })();
  S.classes = new Map([
    ['dl', { id: 'dl', date: mon, teacher: 'p', slots: [{ id: 'x1', time: '17:00', memberId: 'a' }, { id: 'x2', time: '17:40', memberId: 'b' }] }],
    ['dc', { id: 'dc', date: addDays(mon, 2), teacher: 'p', slots: [{ id: 'y1', time: '18:00', memberId: 'c' }] }],
    ['al', { id: 'al', date: addDays(mon, 2), teacher: 'q', slots: [{ id: 'z1', time: '18:00', memberId: 'b' }] }],
    ['nx', { id: 'nx', date: addDays(mon, 7), teacher: 'p', slots: [{ id: 'w1', time: '18:00', memberId: 'b' }] }],
  ]);
  igual(weekClasses(S.classes.get('dl')).map(c => c.id), ['dl', 'dc'], 'el dilluns i el dimecres del mateix professor, no els d’un altre ni de la setmana següent');
  S.classReq = new Map([['r', { id: 'r', kind: 'swap', status: 'accepted', classId: 'dl', slotId: 'x1', memberId: 'a', withClassId: 'dc', withSlotId: 'y1', withMemberId: 'c' }]]);
  igual(classSlots(S.classes.get('dl')).find(x => x.id === 'x1').memberId, 'c', 'en Marc passa al dilluns');
  igual(classSlots(S.classes.get('dc')).find(x => x.id === 'y1').memberId, 'a', 'l’Anna passa al dimecres');
  igual(classSlots(S.classes.get('dl')).find(x => x.id === 'x2').memberId, 'b', 'la resta no es mou');
  S.classReq = new Map([['s', { id: 's', kind: 'swap', status: 'accepted', classId: 'dl', slotId: 'x1', memberId: 'a', withSlotId: 'x2', withMemberId: 'b' }]]);
  igual(classSlots(S.classes.get('dl')).map(x => x.memberId), ['b', 'a'], 'el mateix dia, com sempre');
  S.memberId = 'c'; S.classReq = new Map();
  const open = { id: 'o', kind: 'swap', status: 'pending', open: true, classId: 'dl', slotId: 'x1', memberId: 'a', to: ['c'], offers: { c: 'dc|y1' } };
  igual(mySwapSlot(open)?.x.id, 'y1', 'qui és a la llista hi posa la seva hora del dimecres');
  S.classReq = new Map([['o', open]]);
  igual(openSwaps().length, 1, 'li surt');
  S.memberId = 'b';
  igual(openSwaps().length, 0, 'a qui no és a la llista, no');
  S.memberId = null; S.classes = new Map(); S.classReq = new Map();
});
prova('temps d’assaig: un cap de setmana compta per les hores que s’hi assaja', () => {
  igual(sessionMins({ time: '09:15', end: '20:30', mins: 335 }), 335, 'mana sobre l’hora d’inici i de final');
  igual(sessionMins({ mins: 175 }), 175, 'també sense hores');
  igual(sessionMins({ time: '20:30', end: '22:30', mins: 0 }), 120, 'zero: com sempre');
  igual([parseMins('5:35'), parseMins('2h55'), parseMins('5,5'), parseMins('3'), parseMins('90 min'), parseMins('hola'), parseMins('0:00')], [335, 175, 330, 180, 90, 0, 0]);
  igual([fmtMins(335), fmtMinsLong(335), fmtMinsLong(120), fmtMinsLong(40)], ['5:35', '5 h 35 min', '2 h', '40 min']);
  const c = emptyCounts();
  countMark(c, { mins: 335 }, { s: 'P' }); countMark(c, { time: '20:30', end: '22:30' }, { s: 'FNJ' });
  prop(rate(c), 335 / 455, 'el dissabte pesa gairebé tres assajos');
});
prova('computeStats: compta per persona, per corda i per sessió, i salta les sessions sense llista', () => {
  escenari({
    members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Bosch, Marc', section: 'T' }, { id: 'c', name: 'Camps, Oriol', section: 'T' }],
    productions: [{ id: 'p', name: 'Tardor', start: D(-30), end: D(30), sessions: [
      { id: 's1', date: D(-10), type: 'Assaig' }, { id: 's2', date: D(-5), type: 'Assaig' }, { id: 's3', date: D(-2), type: 'Assaig', sections: ['T'] },
      { id: 's4', date: D(-1), type: 'Assaig' }, { id: 's5', date: D(3), type: 'Assaig' }] }],
    attendance: { ...marks('s1', 'S', { a: 'P' }), ...marks('s1', 'T', { b: 'P', c: 'FNJ' }), ...marks('s2', 'S', { a: 'R' }), ...marks('s2', 'T', { b: 'FJ', c: 'P' }), ...marks('s3', 'T', { b: 'P', c: 'P' }) },
  });
  const st = computeStats({ kind: 'prod', id: 'p', name: 'Tardor' });
  igual(st.sessions.length, 4, 'sessions passades');
  igual(st.counted.length, 3, 'sessions amb llista');
  igual({ P: st.tot.P, R: st.tot.R, FJ: st.tot.FJ, FNJ: st.tot.FNJ }, { P: 5, R: 1, FJ: 1, FNJ: 1 }, 'total');
  const row = id => st.rows.find(r => r.m.id === id);
  prop(rate(row('a')), 1, 'Anna'); prop(rate(row('b')), 2 / 3, 'Marc'); prop(rate(row('c')), 2 / 3, 'Oriol');
  igual(row('a').hist.length, 3, 'Anna no és convocada a s3');
  prop(rate(st.bySec.T), 4 / 6, 'tenors');
});
prova('computeStats per corda: només aquella corda', () => {
  const st = computeStats({ kind: 'prod', id: 'p', name: 'Tardor' }, 'S');
  igual(st.rows.map(r => r.m.id), ['a']);
  igual(st.tot.P + st.tot.R, 2);
});

/* ---------- Norma d'assistència ---------- */
function normaBase(extra = {}) {
  escenari({
    members: [{ id: 'a', name: 'A', section: 'T' }, { id: 'b', name: 'B', section: 'T' }, { id: 'c', name: 'C', section: 'T', leaves: [{ from: D(-9), to: D(-8) }] },
      { id: 'd', name: 'D', section: 'T' }, { id: 'e', name: 'E', section: 'S' }],
    productions: [{ id: 'p', name: 'Tardor', start: D(-30), end: D(30), excluded: ['d'], sessions: [
      { id: 's1', date: D(-9), type: 'Assaig' }, { id: 's2', date: D(-6), type: 'Assaig' }, { id: 's3', date: D(-3), type: 'Assaig' },
      { id: 's4', date: D(2), type: 'Assaig' }, { id: 's5', date: D(5), type: 'Assaig' }, { id: 'c1', date: D(9), type: 'Concert' }] }],
    attendance: { ...marks('s1', 'T', { a: 'P', b: 'FNJ' }), ...marks('s2', 'T', { a: 'FNJ', b: 'FNJ', c: 'P' }), ...marks('s3', 'T', { a: 'P', b: 'P', c: 'P' }) },
    ...extra,
  });
}
prova('norma: a sota però encara hi pot arribar → risc', () => {
  normaBase();
  const r = ruleStatus('p', S.members.get('a'));
  igual({ att: r.att, abs: r.abs, remaining: r.remaining, status: r.status }, { att: 2, abs: 1, remaining: 2, status: 'risk' });
  prop(r.cur, 2 / 3); prop(r.best, 4 / 5);
});
prova('norma: ja no hi pot arribar → fora', () => {
  normaBase();
  const r = ruleStatus('p', S.members.get('b'));
  igual(r.status, 'out'); prop(r.best, 3 / 5);
});
prova('norma: una baixa temporal no compta com a falta', () => {
  normaBase();
  const r = ruleStatus('p', S.members.get('c'));
  igual({ att: r.att, abs: r.abs, status: r.status }, { att: 2, abs: 0, status: 'ok' });
});
prova('norma: qui no fa la producció, o no hi té cap llista, no en té', () => {
  normaBase();
  igual(ruleStatus('p', S.members.get('d')), null, 'no la fa');
  igual(ruleStatus('p', S.members.get('e')), null, 'sense llistes');
  igual(ruleStatus(null, S.members.get('a')), null, 'sense producció');
});
prova('norma: el concert no compta, i amb el mínim al 60% en risc ja està bé', () => {
  normaBase({ config: { minAttendance: 60 } });
  igual(ruleStatus('p', S.members.get('a')).status, 'ok');
  igual(ruleStatus('p', S.members.get('a')).remaining, 2, 'el concert no és un assaig que quedi');
});
prova('norma: una sessió compartida compta per a totes dues produccions', () => {
  escenari({
    members: [{ id: 'a', name: 'A', section: 'B' }],
    productions: [
      { id: 'p', name: 'P', sessions: [{ id: 's1', date: D(-4), type: 'Assaig', alsoIn: ['q'] }] },
      { id: 'q', name: 'Q', sessions: [{ id: 's2', date: D(-2), type: 'Assaig' }] }],
    attendance: { ...marks('s1', 'B', { a: 'FNJ' }), ...marks('s2', 'B', { a: 'P' }) },
  });
  igual(ruleStatus('q', S.members.get('a')).att + ruleStatus('q', S.members.get('a')).abs, 2, 'Q compta la compartida');
  igual(ruleStatus('p', S.members.get('a')).status, 'out', 'P només en té una');
});
prova('norma amb audició: qui ja no arriba a la norma però sí a l’audició, «aud»; per sota, fora', () => {
  normaBase({ config: { minAttendance: 80, minAudition: 60 } });
  igual(ruleStatus('p', S.members.get('b')).status, 'aud', 'com a màxim un 60%: amb audició');
  igual(ruleStatus('p', S.members.get('a')).status, 'risk', 'encara pot arribar al 80%');
  normaBase({ config: { minAttendance: 80, minAudition: 65 } });
  igual(ruleStatus('p', S.members.get('b')).status, 'out', 'no arriba ni a l’audició');
  normaBase({ config: { minAttendance: 80, minAudition: 80 } });
  igual([minAudition(), ruleStatus('p', S.members.get('b')).status], [null, 'out'], 'una audició que no és per sota de la norma no compta');
});
prova('les franges: vermell, taronja (audició) i verd, sense que l’arrodoniment canviï de franja', () => {
  escenari({ config: { minAttendance: 80, minAudition: 60 } });
  igual([0.3, 0.6, 0.79, 0.8, 1].map(attBand), ['lo', 'mid', 'mid', 'hi', 'hi']);
  igual([attPct(0.796), attPct(0.5996), attPct(0.8), attPct(0.6), attPct(null)], ['79%', '59%', '80%', '60%', '—']);
  escenari({ config: { minAttendance: 80 } });
  igual([0.3, 0.7, 0.8].map(attBand), ['lo', 'lo', 'hi'], 'sense audició, només dues franges');
});
prova('les absències ja avisades d’assajos que han de venir: compten a la vista d’ara i a la norma', () => {
  normaBase({ attendance: { ...marks('s1', 'T', { a: 'P', b: 'FNJ' }), ...marks('s2', 'T', { a: 'FNJ', b: 'FNJ', c: 'P' }), ...marks('s3', 'T', { a: 'P', b: 'P', c: 'P' }),
    s4_T: { sessionId: 's4', section: 'T', marks: { a: { s: 'FJ', note: 'Avisat: examen' }, c: { s: 'P' } } } } });
  const r = ruleStatus('p', S.members.get('a'));
  igual([r.att, r.abs, r.remaining, r.status], [2, 2, 1, 'out'], 'l’avís és una falta, no un assaig que queda');
  igual(r.ahead, 1, 'una de les faltes és d’un assaig que encara no s’ha fet');
  igual(rsCount(r), '2 de 3 assajos fets i 1 absència avisada', 'l’avís no passa per un assaig fet');
  prop(r.cur, 2 / 4); prop(r.best, 3 / 5);
  igual(ruleStatus('p', S.members.get('c')).remaining, 2, 'una marca del futur que no és una falta no compta');
  const row = (mode, id) => computeStats({ kind: 'prod', id: 'p' }, '', mode).rows.find(x => x.m.id === id);
  prop(rate(row('past', 'a')), 2 / 3, 'només les fetes (certificats)');
  prop(rate(row('now', 'a')), 2 / 4, 'ara: amb l’absència avisada');
  igual(row('now', 'a').FJ, 1);
  igual(computeStats({ kind: 'prod', id: 'p' }, '', 'now').counted.length, 3, 'sessió a sessió, només les fetes');
});
prova('les dues vistes: deu assajos iguals i, de moment, només el primer fet → 100% ara i 10% de tota la producció', () => {
  escenari({
    members: [{ id: 'a', name: 'A', section: 'S' }, { id: 'b', name: 'B', section: 'S', leaves: [{ from: D(5), to: D(6) }] }],
    productions: [{ id: 'p', name: 'P', sessions: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, date: D(i ? i * 3 : -1), type: 'Assaig', time: '19:00', end: '21:00' })) }],
    attendance: marks('s0', 'S', { a: 'P', b: 'P' }),
  });
  const st = mode => computeStats({ kind: 'prod', id: 'p' }, '', mode);
  const a = mode => st(mode).rows.find(x => x.m.id === 'a');
  prop(rate(a('now')), 1, 'ara');
  prop(rate(a('all')), 0.1, 'de tota la producció');
  igual([a('all').pend, a('all').mAll, a('all').mDone], [9, 1200, 120]);
  const b = st('all').rows.find(x => x.m.id === 'b');
  igual(b.pend, 8, 'la baixa no és un assaig que falti');
  igual(st('all').sessions.length, 10, 'totes les sessions');
  igual(st('now').sessions.length, 1, 'ara, només la feta');
});
prova('les produccions per triar: en curs, properes i, al final, les acabades', () => {
  escenari({ members: [], productions: [
    { id: 'vella', name: 'V', start: D(-90), end: D(-60), sessions: [] }, { id: 'recent', name: 'R', start: D(-30), end: D(-5), sessions: [] },
    { id: 'ara', name: 'A', start: D(-3), end: D(20), sessions: [] }, { id: 've', name: 'P', start: D(10), end: D(40), sessions: [] }], attendance: {} });
  igual(productionsByNow().map(p => p.id), ['ara', 've', 'recent', 'vella'], 'l’ordre per triar');
  igual(productionsSorted().map(p => p.id), ['vella', 'recent', 'ara', 've'], 'els colors segueixen per data d’inici');
});

prova('quantes sessions són compartides: tant les pròpies com les d’una altra producció', () => {
  escenari({ members: [], productions: [
    { id: 'p', name: 'P', sessions: [{ id: 's1', date: D(1), alsoIn: ['q'] }, { id: 's2', date: D(2) }] },
    { id: 'q', name: 'Q', sessions: [{ id: 's3', date: D(3), alsoIn: ['p'] }] }], attendance: {} });
  igual(sharedTxt(allSessions('p')), '2 compartides', 'a P, la seva i la de Q');
  igual(sharedTxt(allSessions('q')), '2 compartides', 'a Q, també');
  igual(sharedTxt([sessionById('s2')]), '', 'cap');
  igual(sharedTxt([sessionById('s1')]), '1 compartida', 'en singular');
});

prova('minuts en xifres grans: hores i minuts, amb les unitats petites', () => {
  igual(minsKpi(678), '11<small>h</small> 18<small>min</small>');
  igual(minsKpi(45), '45<small>min</small>');
  igual(minsKpi(120), '2<small>h</small>');
});

prova('una sessió compartida es reparteix: un assaig de 2 h de dues produccions compta 1 h a cada una', () => {
  escenari({
    members: [{ id: 'a', name: 'A', section: 'B' }],
    productions: [
      { id: 'p', name: 'Oratori', sessions: [{ id: 's1', date: D(-4), type: 'Assaig', time: '19:00', end: '21:00', alsoIn: ['q', 'x'] },
        { id: 's3', date: D(3), type: 'Assaig', time: '19:00', end: '21:00', alsoIn: ['q'] }] },
      { id: 'q', name: 'Sant Esteve', sessions: [{ id: 's2', date: D(-2), type: 'Assaig', time: '19:00', end: '22:00' }] }],
    attendance: { s1_B: { sessionId: 's1', section: 'B', marks: { a: { s: 'R', min: 30 } } }, ...marks('s2', 'B', { a: 'P' }) },
  });
  const a = S.members.get('a');
  igual([sessionShare(sessionById('s1'), 'p'), sessionShare(sessionById('s1'), 'q'), sessionShare(sessionById('s1'), null), sessionShare(sessionById('s2'), 'q')], [2, 2, 1, 1],
    'entre les produccions que hi ha (no la que ja no existeix), i sencera fora d’una producció');
  const rp = computeStats({ kind: 'prod', id: 'p' }).rows.find(r => r.m.id === 'a');
  igual([rp.mAll, rp.mDone], [60, 45], 'l’Oratori: 1 h, i el retard de 30′ també es reparteix');
  const rq = computeStats({ kind: 'prod', id: 'q' }).rows.find(r => r.m.id === 'a');
  igual([rq.mAll, rq.mDone], [60 + 180, 45 + 180], 'Sant Esteve: la seva meitat i el seu assaig de 3 h');
  const rs = computeStats({ kind: 'range', from: D(-30), to: D(30) }).rows.find(r => r.m.id === 'a');
  igual([rs.mAll, rs.mDone], [120 + 180, 90 + 180], 'tota la temporada: cada assaig, sencer i un sol cop');
  const n = ruleStatus('p', a);
  prop(n.cur, 45 / 60, 'la norma, igual');
  prop(n.best, (45 + 60) / (60 + 60), 'i el que queda, també repartit');
});

prova('un assaig compartit amb ordre: qui arriba tard ho perd de la primera producció, i qui marxa abans, de l’última', () => {
  const parts = [{ p: 'p', to: '21:15' }, { p: 'q' }];
  escenari({
    members: [{ id: 'a', name: 'A', section: 'B' }, { id: 'b', name: 'B', section: 'B' }],
    productions: [
      { id: 'p', name: 'Oratori', sessions: [{ id: 's1', date: D(-4), type: 'Assaig', time: '20:00', end: '22:30', alsoIn: ['q'], parts },
        { id: 's3', date: D(3), type: 'Assaig', time: '20:00', end: '22:30', alsoIn: ['q'], parts: [{ p: 'p', to: '22:00' }, { p: 'q' }] }] },
      { id: 'q', name: 'Sant Esteve', sessions: [] }],
    attendance: { s1_B: { sessionId: 's1', section: 'B', marks: { a: { s: 'R', min: 30 }, b: { s: 'P', early: 20 } } } },
  });
  const s1 = sessionById('s1');
  igual(partsLine(s1), '20:00–21:15 Oratori · 21:15–22:30 Sant Esteve');
  const row = (pid, mid) => { const r = computeStats({ kind: 'prod', id: pid }).rows.find(x => x.m.id === mid); return [r.mAll, r.mDone]; };
  igual([row('p', 'a'), row('q', 'a')], [[75, 45], [75, 75]], 'el retard de 30′, tot de l’Oratori');
  igual([row('p', 'b'), row('q', 'b')], [[75, 75], [75, 55]], 'marxar 20′ abans, tot de Sant Esteve');
  const rs = computeStats({ kind: 'range', from: D(-30), to: D(30) }).rows.find(r => r.m.id === 'a');
  igual([rs.mAll, rs.mDone], [150, 120], 'a tota la temporada, sencer');
  igual([partMins(sessionById('s3'), 'p'), partMins(sessionById('s3'), 'q')], [120, 30], 'el que queda, pel tros de cadascuna');
  prop(ruleStatus('p', S.members.get('a')).best, (45 + 120) / (75 + 120), 'i la norma, també');
  // L'ordre al revés: Sant Esteve primer.
  S.productions.get('p').sessions[0].parts = [{ p: 'q', to: '21:15' }, { p: 'p' }];
  igual([row('p', 'a'), row('q', 'a')], [[75, 75], [75, 45]], 'al revés, el retard és de Sant Esteve');
  igual(partsLine(sessionById('s1')), '20:00–21:15 Sant Esteve · 21:15–22:30 Oratori');
  // Sense hora de canvi, o amb una que no hi cap: a parts iguals (però amb ordre).
  S.productions.get('p').sessions[0].parts = [{ p: 'p' }, { p: 'q' }];
  igual(row('p', 'a'), [75, 45], 'sense hora, la meitat');
  S.productions.get('p').sessions[0].parts = [{ p: 'p', to: '23:00' }, { p: 'q' }];
  igual(partsLine(sessionById('s1')), '20:00–21:15 Oratori · 21:15–22:30 Sant Esteve', 'una hora fora de l’assaig no val');
  // Unes parts que no lliguen amb les produccions de la sessió: com sempre, a parts iguals i sense ordre.
  S.productions.get('p').sessions[0].parts = [{ p: 'p' }];
  igual([sessionSlots(sessionById('s1')), row('p', 'a')], [null, [75, 60]], 'el retard, repartit');
});

prova('el resum d’un dia de classes diu quantes classes i quantes hores lliures, no «4 hores» d’un dia de dues', () => {
  S.classReq = new Map();
  const c = { id: 'c1', date: D(2), teacher: 'p', slots: [{ id: 'a', time: '17:00', mins: 30, memberId: 'x' }, { id: 'b', time: '17:30', mins: 30, name: 'Una alumna de fora' },
    { id: 'c', time: '18:00', mins: 30 }, { id: 'd', time: '18:30', mins: 30, memberId: 'y' }] };
  igual(classDaySpan(c), '3 classes i 1 hora lliure · 17:00–19:00');
  igual(classDaySpan({ ...c, slots: c.slots.slice(0, 1) }), '1 classe · 17:00–17:30');
  igual(classDaySpan({ ...c, slots: [c.slots[2]] }), '1 hora lliure · 18:00–18:30');
  igual(classDaySpan({ ...c, slots: [] }), '');
});

/* ---------- Importador d'horaris ---------- */
prova('parseTime: les maneres d’escriure una hora', () => {
  igual(['15:00', "15'00h", '15.00', '1500', '15h', '9', '9:05', ' 16 : 20 '].map(parseTime), [900, 900, 900, 900, 900, 540, 545, 980]);
  igual(['24:00', '12:60', 'hola', '', '7.5'].map(parseTime), [null, null, null, null, null]);
  igual(hhmm(980), '16:20');
});
const PLANTILLA = [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Bosch, Marc', section: 'T' }, { id: 'c', name: 'Ferrer, Laia', section: 'S' },
  { id: 'j', name: 'Cuesta, Joana', section: 'C' }, { id: 'q', name: 'Quingles, Pol', section: 'T' }, { id: 'r', name: 'Ramírez, Pol', section: 'T' }];
prova('parseSchedule: la graella del full de càlcul (un dia per columna)', () => {
  escenari({ members: PLANTILLA });
  const g = parseSchedule(['\tDilluns\t\t\tDimecres\t\t', 'Alumne\tInici\tFinal\tAlumne\tInici\tFinal', 'Anna Puig\t15:00\t15:40\tMarc Bosch\t16\'20h\t17\'00h', 'Laia Ferrer\t15.40\t16.20\t\t\t'].join('\n').replace(/^\t/, ''));
  igual(g.rows.map(r => [r.name, r.day, r.from, r.to, r.mins, r.sure, r.hits.map(m => m.id)]),
    [['Anna Puig', 1, 900, 940, 40, true, ['a']], ['Marc Bosch', 3, 980, 1020, 40, true, ['b']], ['Laia Ferrer', 1, 940, 980, 40, true, ['c']]]);
  igual(g.days, [1, 3]);
});
prova('parseSchedule: l’horari passat per WhatsApp, amb l’aula de cada dia', () => {
  escenari({ members: PLANTILLA });
  const g = parseSchedule(['Dilluns — Tarda Aula 2 Petit Palau', '15:00 – 15:40 Anna Puig', '15:40 – 16:20 Pol', '', 'Dimecres - Aula 11 · Espai Palau', '16:20 - 17:00 Joana Cuestas'].join('\n'));
  igual(g.rows.map(r => [r.name, r.day, r.from]), [['Anna Puig', 1, 900], ['Pol', 1, 940], ['Joana Cuestas', 3, 980]]);
  igual(g.places, { 1: 'Aula 2 Petit Palau', 3: 'Aula 11 · Espai Palau' });
  const pol = g.rows[1];
  igual([pol.sure, pol.hits.length], [false, 2], '«Pol» és ambigu');
  igual([g.rows[2].sure, g.rows[2].hits[0].id], [true, 'j'], '«Cuestas» és «Cuesta»');
});
prova('matchMember: sense coincidències no s’inventa ningú', () => {
  escenari({ members: PLANTILLA });
  igual(matchMember('Montse Meneses').hits, []);
  igual(matchMember('').hits, []);
});

/* ---------- Dates de les classes ---------- */
prova('classDates: dilluns i dimecres d’un trimestre, sense el 12 d’octubre', () => {
  const d = classDates('2026-09-21', '2026-12-16', [1, 3], '12/10');
  igual(d.length, 25);
  igual([d[0], d[1], d[d.length - 1]], ['2026-09-21', '2026-09-23', '2026-12-16']);
  cert(!d.includes('2026-10-12'), 'el 12/10 és festa');
});
prova('classDates: els dies de festa de l’any següent (sense any) també se salten', () => {
  const d = classDates('2026-12-01', '2027-01-31', [3], '23/12, 6/1');
  igual(d, ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-30', '2027-01-13', '2027-01-20', '2027-01-27']);
});
prova('classDates: altres formats de data i períodes buits', () => {
  igual(classDates('2026-10-01', '2026-10-31', [1], '12-10-2026 19.10.26'), ['2026-10-05', '2026-10-26']);
  igual(classDates('2026-10-31', '2026-10-01', [1], ''), []);
  igual(classDates('2026-10-01', '2026-10-31', [], ''), []);
});

/* ---------- Arxiu de l'assistència ---------- */
prova('archSegment: trossos fixos i seguits de l’any', () => {
  igual(archSegment('2026-10-05'), { id: '2026-08-01_2026-12-31', from: '2026-08-01', to: '2026-12-31' });
  igual(archSegment('2027-02-10').id, '2027-01-01_2027-03-31');
  igual(archSegment('2027-07-31').id, '2027-04-01_2027-07-31');
  igual(nextSegment(archSegment('2026-12-31')).id, '2027-01-01_2027-03-31');
});
prova('archivable: només quan fa dues setmanes que el tros s’ha acabat, i per ordre', () => {
  const dates = ['2026-09-09', '2026-11-20', '2027-02-02'];
  igual(archivable(dates, '', '2027-01-10').map(g => g.id), [], 'encara no');
  igual(archivable(dates, '', '2027-01-20').map(g => g.id), ['2026-08-01_2026-12-31']);
  igual(archivable(dates, '2026-12-31', '2027-04-20').map(g => g.id), ['2027-01-01_2027-03-31']);
  igual(archivable(dates, '', '2027-04-20').map(g => g.id), ['2026-08-01_2026-12-31', '2027-01-01_2027-03-31']);
  igual(archivable([], '', '2027-04-20'), []);
});
prova('archiveDocs i attDoc: l’arxiu guarda les llistes del tros, i la llista viva té preferència', () => {
  escenari({ members: [{ id: 'a', name: 'A', section: 'S' }], productions: [{ id: 'p', name: 'P', sessions: [{ id: 's1', date: '2026-10-01' }, { id: 's2', date: '2027-01-15' }] }] });
  const docs = new Map([['s1_S', { sessionId: 's1', section: 'S', marks: { a: { s: 'P' } } }], ['s2_S', { sessionId: 's2', section: 'S', marks: { a: { s: 'FJ' } } }]]);
  const out = archiveDocs(archSegment('2026-10-01'), docs, d => sessionById(d.sessionId)?.date);
  igual(Object.keys(out), ['s1_S']);
  igual(out.s1_S.date, '2026-10-01', 'porta la data');
  ARCH.docs = new Map([['s1_S', out.s1_S]]);
  igual(attDoc('s1', 'S').marks.a.s, 'P', 'des de l’arxiu');
  S.attendance.set('s1_S', { sessionId: 's1', section: 'S', marks: { a: { s: 'R' } } });
  igual(attDoc('s1', 'S').marks.a.s, 'R', 'la viva guanya');
  igual([...allAttendance().keys()].sort(), ['s1_S']);
});

/* ---------- Text amb format i pla d'assaig ---------- */
prova('richText: paràgrafs, llistes, títols, negreta i enllaços, sempre escapat', () => {
  const h = richText('RESUM ASSAJOS\nDilluns vam fer:\n* Nº 2 Banish sorrow\n- Nº 4 **When monarchs unite**\n\nMés a https://exemple.cat/x <script>');
  igual(h, '<h4>RESUM ASSAJOS</h4><p>Dilluns vam fer:</p><ul><li>Nº 2 Banish sorrow</li><li>Nº 4 <b>When monarchs unite</b></li></ul><p>Més a <a href="https://exemple.cat/x" target="_blank" rel="noopener">https://exemple.cat/x</a> &lt;script&gt;</p>');
  igual(richText(''), '');
  igual(cutText('una frase bastant llarga per tallar', 20), 'una frase bastant…');
});
prova('planForMe: cadascú veu el seu parcial, la pausa i el tutti', () => {
  escenari({});
  const items = [{ kind: 'head', title: 'Parcial', who: 'S,C' }, { kind: '', title: 'Nº 16', who: '' }, { kind: 'head', title: 'Parcial', who: 'T,B' }, { kind: '', title: 'Nº 20' },
    { kind: 'break', time: '21:30' }, { kind: 'head', title: 'Tutti', who: '' }, { kind: '', title: 'Nº 14' }, { kind: '', title: 'Solo', who: 'Solistes' }, { kind: '', title: 'Només S', who: 'S' }];
  igual(planForMe(items, 'T').map(it => it.title || it.kind), ['Parcial', 'Nº 20', 'break', 'Tutti', 'Nº 14', 'Solo']);
  igual(planForMe(items, 'S').map(it => it.title || it.kind), ['Parcial', 'Nº 16', 'break', 'Tutti', 'Nº 14', 'Solo', 'Només S']);
  igual(planForMe(items, '').length, items.length, 'l’equip ho veu tot');
});

prova('fitxers: els àudios del WhatsApp («.m4a.mp4») són àudio, amb un títol net', () => {
  const f = (name, type) => ({ name, type });
  igual(fileKind(f('CHORUS ACT 1 Nº2 Banish sorrow .m4a.mp4', 'video/mp4')), 'Àudio');
  igual(fileKind(f('assaig.mp4', 'video/mp4')), 'Vídeo');
  igual(fileKind(f('Calendari CJ 26-27 cantaires.pdf', 'application/pdf')), 'PDF');
  igual(fileKind(f('nota.opus', '')), 'Àudio');
  igual(titleFromFile('CHORUS ACT 1 Nº2 Banish sorrow .m4a.mp4'), 'CHORUS ACT 1 Nº2 Banish sorrow');
  igual(titleFromFile('Pla de treball L\'Auditori - 2a Mahler OBC i OC.pdf'), 'Pla de treball L\'Auditori - 2a Mahler OBC i OC');
  igual(titleFromFile('Partitura_v2.0.pdf'), 'Partitura v2.0');
  igual(matKindOf(f('x.m4a.mp4', 'video/mp4')), 'audio');
  igual(matKindOf(f('x.docx', '')), 'altres');
});

/* ---------- Persones: cada persona un sol cop ---------- */
prova('rosterMatch: el mateix nom en qualsevol ordre, i només si és una sola persona', () => {
  escenari({ members: [{ id: 'a', name: 'Puig Ferrer, Anna', section: 'S' }, { id: 'b', name: 'García, Núria', section: 'S' },
    { id: 'c', name: 'Puig, Pau', section: 'T' }, { id: 'd', name: 'Roca i Vidal, Pau', section: 'B' }] });
  S.staff = new Map();
  igual(rosterMatch('Anna Puig')?.id, 'a');
  igual(rosterMatch('nuria garcia')?.id, 'b', 'sense accents ni majúscules');
  igual(rosterMatch('Pau Roca')?.id, 'd', 'sense el «i» ni el segon cognom');
  igual(rosterMatch('Pau Puig')?.id, 'c');
  igual(rosterMatch('Puig'), null, 'un sol mot no n’hi ha prou');
  igual(rosterMatch('Marta Soler'), null, 'no s’inventa ningú');
  S.staff = new Map([['nuria@x.cat', { email: 'nuria@x.cat', roles: ['singer'], memberId: 'b' }]]);
  igual(rosterMatch('Núria García'), null, 'qui ja té compte no es torna a vincular');
  igual(rosterMatch('Núria García', { email: 'nuria@x.cat' })?.id, 'b', 'llevat que sigui el seu mateix compte');
  igual(rosterMatch('Núria García', { free: false })?.id, 'b');
  S.staff = new Map();
});
prova('peopleLine: el nom i el correu en qualsevol format, també les columnes d’un full de càlcul', () => {
  escenari({ members: [] });
  igual(peopleLine('Puig, Anna — anna@exemple.com'), { name: 'Puig, Anna', mail: 'anna@exemple.com', sec: '' });
  igual(peopleLine('Mata, Martina <Martina@Exemple.com>'), { name: 'Mata, Martina', mail: 'martina@exemple.com', sec: '' });
  igual(peopleLine('anna@exemple.com.'), { name: '', mail: 'anna@exemple.com', sec: '' }, 'sense el punt final');
  igual(peopleLine('Soler, Marta'), { name: 'Soler, Marta', mail: '', sec: '' });
  igual(peopleLine('Puig Ferrer\tAnna\tSoprano\t600 123 123\tanna@exemple.com'), { name: 'Puig Ferrer, Anna', mail: 'anna@exemple.com', sec: 'S' }, 'columnes');
  igual(peopleLine('   '), null);
});
prova('peoplePlan: qui ja és a la plantilla s’hi vincula, qui no hi és té fitxa nova i qui ja té accés hi suma el rol', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'e', name: 'Mas, Elisa', section: 'S', leader: true }] });
  S.staff = new Map([['dir@x.cat', { email: 'dir@x.cat', name: 'Director', roles: ['director'] }]]);
  const p = peoplePlan(['Anna Puig — anna@x.cat', 'Nova, Persona\tnova@x.cat', 'Sense Correu', 'dir@x.cat', 'Elisa Mas elisa@x.cat', 'anna@x.cat'].join('\n'), 'singer', 'C', true);
  igual(p.map(r => [r.member?.id || '', !!r.newMember, !!r.adds, r.skip || '']),
    [['a', false, true, ''], ['', true, true, ''], ['', true, false, ''], ['', true, true, ''], ['e', false, true, ''], ['', false, false, 'Repetida a la llista']]);
  igual([p[1].sec, p[2].sec], ['C', 'C'], 'les fitxes noves van a la corda triada');
  igual([p[3].name, p[3].roles], ['Director', ['director', 'singer']], 'qui ja tenia accés conserva el nom i el rol');
  igual(peoplePlan('nou@x.cat', 'singer', 'S', true)[0].skip, 'Falta el nom', 'una fitxa nova necessita el nom');
  igual(p[4].roles, ['leader', 'singer'], 'qui la fitxa diu que és cap de corda en té el permís');
  const d = peoplePlan('Director, Nou\tnou@x.cat\nSense Correu', 'director', 'S', true);
  igual(d.map(r => [!!r.newMember, r.skip || '']), [[false, ''], [false, 'Falta el correu']], 'la direcció no va a la plantilla i necessita correu');
  const n = peoplePlan('Anna Puig — anna@x.cat\nNou Cantaire', 'singer', 'T', false);
  igual(n.map(r => [r.mail, !!r.newMember, !!r.mailIgnored]), [['', false, true], ['', true, false]], 'sense ser administració, només noms');
  S.staff = new Map();
});
prova('accountForMember i leadsOwn: la marca de cap de corda i el permís del compte van junts', () => {
  S.staff = new Map();
  const acc = { email: 'x@x.cat', name: 'Puig, Anna', roles: ['singer'], role: 'singer', memberId: 'a' };
  const m = { id: 'a', name: 'Puig, Anna', section: 'S', leader: true };
  const up = accountForMember(acc, m, { ...m, leader: false });
  igual([up.roles, up.role, up.section], [['leader', 'singer'], 'leader', 'S'], 'en fer-la cap de corda, té el permís');
  const down = accountForMember(up, { ...m, leader: false }, m);
  igual([down.roles, 'section' in down], [['singer'], false], 'i en treure-li, el perd');
  igual(accountForMember(acc, { ...m, leader: false }, { ...m, leader: false }), null, 'si no canvia res, no es desa res');
  igual(accountForMember(up, { ...m, section: 'C' }, m).section, 'C', 'si canvia de corda, porta la nova');
  igual(accountForMember(acc, { ...m, leader: false, name: 'Puig Ferrer, Anna' }, { ...m, leader: false }).name, 'Puig Ferrer, Anna', 'el nom segueix la fitxa');
  igual([leadsOwn(m, up), leadsOwn(m, acc), leadsOwn(m, null)], [true, false, true], 'amb compte mana el permís; sense, la fitxa');
});

/* ---------- Desar només el que canvia ---------- */
prova('changedFields: a les produccions i als Ajustos només es desa el que ha canviat', () => {
  const FV = { delete: () => '«esborra»', arrayUnion: (...x) => ({ afegeix: x }), arrayRemove: (...x) => ({ treu: x }) };
  const base = { id: 'p1', name: 'Dido', excluded: ['a', 'b'], roll: { S: 'x', T: 'y' }, sessions: [{ id: 's1', date: '2026-10-01' }], poster: 'p' };
  igual(changedFields(base, clone(base), FV), {}, 'sense canvis, res');
  igual(changedFields(base, { ...base, excluded: ['a', 'b', 'c'] }, FV), { excluded: { afegeix: ['c'] } }, 'algú més no la fa: només s’hi afegeix');
  igual(changedFields(base, { ...base, excluded: ['b'] }, FV), { excluded: { treu: ['a'] } }, 'algú la torna a fer: només se’n treu');
  igual(changedFields(base, { ...base, excluded: ['c', 'a'] }, FV), { excluded: ['c', 'a'] }, 'si s’afegeix i es treu alhora, la llista sencera');
  igual(changedFields(base, { ...base, roll: { S: 'x', T: 'z' } }, FV), { roll: { T: 'z' } }, 'dins d’un mapa, només el que canvia');
  igual(changedFields(base, { ...base, roll: { S: 'x' } }, FV), { roll: { T: '«esborra»' } }, 'i el que se’n treu s’esborra');
  const { poster, ...sense } = base;
  igual(changedFields(base, sense, FV), { poster: '«esborra»' }, 'un camp que ja no hi és');
  igual(changedFields(base, { ...base, sessions: [{ id: 's1', date: '2026-10-02' }] }, FV), { sessions: [{ id: 's1', date: '2026-10-02' }] }, 'les sessions, senceres');
  igual(changedFields({ a: 1 }, { a: 1, b: { c: 2 } }, FV), { b: { c: 2 } }, 'un mapa nou, sencer');
});

/* ---------- Bandes ---------- */
prova('parseBandes: una categoria per línia, les de parella, les d’una corda i el text enganxat d’un PDF', () => {
  escenari({});
  const txt = ['BANDES INDIVIDUALS', '- Cor Jove: les que millor representen el cor.', '- "Soprano": la millor soprano.',
    '- Contralt: la millor contralt (no ens enganyarem,', 'la majoria són mezzos).', '- Jove Promesa: arriba i ho peta.', 'Apunten maneres!!',
    'Sense descripció', 'Tres de cop [3]: una prova', '', 'BANDES DE PARELLA', '- Parella de l’any: la del Hola.', 'Solta [individual, T]: una de tenors'].join('\n');
  const c = parseBandes(txt, { win: 2 });
  igual(c.map(x => x.name), ['Cor Jove', '"Soprano"', 'Contralt', 'Jove Promesa', 'Sense descripció', 'Tres de cop', 'Parella de l’any', 'Solta'], 'noms');
  igual(c.map(x => [x.pair, x.sec, x.win]), [[false, '', 2], [false, 'S', 1], [false, 'C', 1], [false, '', 2], [false, '', 2], [false, '', 3], [true, '', 1], [false, 'T', 1]], 'tipus, corda i bandes');
  igual(c[2].desc, 'la millor contralt (no ens enganyarem, la majoria són mezzos).', 'la descripció continua a la línia de sota');
  igual(c[3].desc, 'arriba i ho peta. Apunten maneres!!', 'una frase curta després d’una descripció acabada també hi va');
  igual(parseBandes(bandesText({ cats: c, win: 2 }), { win: 2, old: c }), c, 'el text de les categories es torna a llegir igual, amb els mateixos ids');
  igual(parseBandes('A\nB\nC').map(x => x.name), ['A', 'B', 'C'], 'una llista de noms sols');
});
prova('bandesTally: el recompte, els vots que no valen, l’empat i el desempat', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Ferrer, Laia', section: 'S' }, { id: 'c', name: 'Mas, Júlia', section: 'C' },
    { id: 'd', name: 'Bosch, Marc', section: 'T' }, { id: 'e', name: 'Font, Pere', section: 'B' }] });
  const p = { id: 'q', kind: 'bandes', picks: 2, sections: [], out: ['e'], cats: [{ id: 'k1', name: 'Cor', pair: false, sec: '', win: 2 },
    { id: 'k2', name: 'Soprano', pair: false, sec: 'S', win: 1 }, { id: 'k3', name: 'Parella', pair: true, sec: '', win: 1 }] };
  const v = (m, picks, at) => ({ pollId: 'q', memberId: m, picks, at });
  const votes = [
    v('a', { k1: ['b', 'c', 'd'], k2: ['b'], k3: ['c', 'd'] }, '2026-11-02T10:00:00Z'),   // la tercera persona ja no compta
    v('b', { k1: ['b', 'c'], k2: ['a'], k3: ['d', 'c'] }, '2026-11-02T11:00:00Z'),        // no es pot votar: només compta la c
    v('c', { k1: ['d', 'd'], k2: ['c'], k3: ['a'] }, '2026-11-04T09:00:00Z'),             // repetida; no és soprano; parella d'una
    v('d', { k1: ['e', 'a'], k2: ['b'] }, '2026-11-04T19:00:00Z'),                        // la e no hi participa
    v('e', { k1: ['a'] }), { pollId: 'altra', memberId: 'a', picks: { k1: ['d'] } }];
  const people = bandesPeople(p);
  igual(people.map(m => m.id).sort(), ['a', 'b', 'c', 'd'], 'qui hi participa');
  let t = bandesTally(p, votes, people);
  igual([t.voters, t.expected, t.filled], [4, 4, 9 / 4], 'participació i categories per papereta');
  igual(t.days, { '2026-11-02': 2, '2026-11-04': 2 }, 'paperetes per dia');
  const [k1, k2, k3] = t.cats;
  igual(k1.rows, [{ key: 'c', n: 2 }, { key: 'a', n: 1 }, { key: 'b', n: 1 }, { key: 'd', n: 1 }], 'recompte (els empatats, per nom)');
  igual([k1.winners, k1.tied, k1.open], [['c'], ['a', 'b', 'd'], 1], 'dues bandes: una de clara i un empat a tres per l’altra');
  igual([k2.rows, k2.winners, k2.ballots, k2.blank], [[{ key: 'b', n: 2 }, { key: 'a', n: 1 }], ['b'], 3, 1], 'la de sopranos');
  igual([k3.rows, k3.winners], [[{ key: 'c+d', n: 2 }], ['c+d']], 'la parella, en qualsevol ordre');
  igual(t.people.find(x => x.id === 'c'), { id: 'c', nominations: 2, votes: 4, wins: ['k1', 'k3'] }, 'qui ha rebut vots on');
  t = bandesTally({ ...p, ties: { k1: ['b'] } }, votes, people);
  igual([t.cats[0].winners, t.cats[0].open, !!t.cats[0].decided], [['c', 'b'], 0, true], 'el desempat de l’equip');
  t = bandesTally({ ...p, ties: { k1: ['a', 'b'] } }, votes, people);
  igual(t.cats[0].open, 1, 'un desempat que no tria just les que falten no val');
  t = bandesTally({ ...p, choice: { k1: ['d', 'b'], k2: ['a'], k3: ['x'] } }, votes, people);
  igual([t.cats[0].winners, t.cats[0].open, !!t.cats[0].byHand, t.cats[0].auto.open], [['b', 'd'], 0, true, 1], 'l’equip tria qui se l’emporta: passa davant dels vots i de l’empat');
  igual([t.cats[1].winners, t.cats[1].auto.winners], [['a'], ['b']], 'la segona més votada, i qui guanyaria pels vots');
  igual([t.cats[2].winners, !!t.cats[2].byHand], [['c+d'], false], 'algú sense vots no val: manen els vots');
  igual(t.people.find(x => x.id === 'a').wins, ['k2'], 'les bandes de cadascú compten qui se l’emporta');
  igual(bandesTally({ ...p, choice: { k2: ['a', 'b'] } }, votes, people).cats[1].winners, ['b'], 'més noms que bandes no val');
  igual(bandesBallot(p, { k1: ['b', 'c', 'd'], k2: ['c'], k3: ['a'] }, 'a'), { k1: ['b', 'c'] }, 'el que s’envia d’una papereta');
  igual(bandesWinners({ win: 2 }, [{ key: 'x', n: 3 }], null).winners, ['x'], 'menys gent votada que bandes');
});

prova('addDays: per dies del calendari, també quan canvia l’hora', () => {
  igual([addDays('2026-10-24', 2), addDays('2026-10-25', 1), addDays('2026-10-26', -2), addDays('2026-03-28', 2), addDays('2026-12-31', 1)],
    ['2026-10-26', '2026-10-26', '2026-10-24', '2026-03-30', '2027-01-01'], 'el dia de 25 hores i el de 23');
});
prova('La Nit de les Bandes: els finalistes, el dia que es revelen i en quin moment és', () => {
  const rows = ns => ns.map((n, i) => ({ key: `p${i}`, n }));
  igual(bandesFinalists(rows([9, 7, 5, 4, 3, 2, 1])), ['p0', 'p1', 'p2', 'p3', 'p4'], 'els cinc més votats');
  igual(bandesFinalists(rows([9, 7, 5, 4, 3, 3, 3, 1])), ['p0', 'p1', 'p2', 'p3'], 'empatats al cinquè lloc: només els quatre primers');
  igual(bandesFinalists(rows([8, 8, 7, 6, 6, 6, 5])), ['p0', 'p1', 'p2'], 'empatats del quart al sisè: només els de davant');
  igual(bandesFinalists(rows([5, 4, 1, 1, 1, 1, 1, 1, 1, 1])), ['p0', 'p1'], 'un empat massa gran: només els de davant');
  igual(bandesFinalists(rows([3, 2])), ['p0', 'p1'], 'menys gent votada que finalistes');
  igual(bandesFinalists(rows([4, 3, 2, 1, 1, 1])), ['p0', 'p1', 'p2'], 'qui té un sol vot no pot ser finalista');
  const cats = Array.from({ length: 26 }, (_, i) => ({ id: `c${i}`, name: `C${i}` }));
  const w = nomSchedule({ cats, closesAt: '2026-11-30', galaAt: '2026-12-26' });
  igual([w[0], w[1], w[25], new Set(w).size], ['2026-12-01', '2026-12-02', '2026-12-26', 26], '26 categories de l’1 al 26 de desembre: una cada dia');
  const w2 = nomSchedule({ cats, closesAt: '2026-12-01', galaAt: '2026-12-26' });
  igual([w2[0], w2[1], w2[25], new Set(w2).size], ['2026-12-02', '2026-12-02', '2026-12-26', 25], 'si en falten dies, algun dia en surten dues');
  igual(new Set(nomSchedule({ cats, nomFrom: '2026-12-03', nomEvery: 'all', galaAt: '2026-12-26' })).size, 1, 'totes alhora');
  const r = nomReveal({ cats: cats.slice(0, 3), nomFrom: '2026-12-01', galaAt: '2026-12-03', nominees: { c0: ['a'], c1: ['b'], c2: ['c'] } }, '2026-12-02');
  igual([r.shown.map(x => x.cat.id), r.next.map(x => x.cat.id)], [['c0', 'c1'], ['c2']], 'el que ja es pot veure i el que falta');
  const p = { cats, closesAt: '2026-11-30', galaAt: '2026-12-26' };
  igual(['2026-11-30', '2026-12-05', '2026-12-26', '2026-12-27'].map(d => bandesPhase(p, d)), ['vote', 'closed', 'gala', 'after'], 'les fases sense finalistes');
  igual([bandesPhase({ ...p, nominees: {} }, '2026-12-05'), bandesPhase({ ...p, results: {} }, '2026-12-27'), bandesPhase({ ...p, draft: true }, '2026-11-01')], ['nom', 'done', 'draft'], 'amb finalistes, amb palmarès i en esborrany');
});

prova('Bandes: un diploma per persona i banda, i quanta gent ha votat per cordes', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Ferrer, Laia', section: 'S' }, { id: 'c', name: 'Mas, Júlia', section: 'C' }, { id: 'd', name: 'Bosch, Marc', section: 'T' }] });
  const p = { id: 'q', cats: [{ id: 'k1', name: 'Cor' }, { id: 'k2', name: 'Parella', pair: true }], sections: [], out: ['d'] };
  const w = { k1: ['a', 'b'], k2: ['a+c'] };
  igual(diplomaList(p, w).map(x => [x.cat.id, x.id, x.with]), [['k1', 'a', []], ['k1', 'b', []], ['k2', 'a', ['c']], ['k2', 'c', ['a']]], 'les de parella, un per a cadascú');
  igual(diplomaList(p, w, 'a').map(x => x.cat.id), ['k1', 'k2'], 'els d’una sola persona');
  const s = turnoutSum(p, { S: 5, C: 1, T: 1 });
  igual([s.n, s.total, s.per.map(x => `${x.sec} ${x.n}/${x.total}`)], [3, 3, ['S 2/2', 'C 1/1']], 'mai més dels que hi ha a la corda (ni de qui no hi participa)');
  igual(turnoutSum(p, null), null, 'sense recompte, res');
});

prova('Bandes: l’app compta igual que el servidor (el mateix cas que tests/logica/test_bandes.py)', () => {
  escenari({ members: [{ id: 'a', name: 'Puig, Anna', section: 'S' }, { id: 'b', name: 'Ferrer, Laia', section: 'S' }, { id: 'c', name: 'Mas, Júlia', section: 'C' }, { id: 'd', name: 'Bosch, Marc', section: 'T' }, { id: 'e', name: 'Font, Pere', section: 'T', active: false }] });
  const p = { id: 'q', cats: [{ id: 'k1', name: 'Riure' }, { id: 'k2', name: 'Parella', pair: true }, { id: 'k3', name: 'Ningú' }, { id: 'k4', name: 'Sopranos', sec: 'S' }], sections: [], picks: 2, out: ['d'] };
  const votes = [
    { pollId: 'q', memberId: 'a', picks: { k1: ['b', 'c', 'c'], k2: ['b', 'c'], k4: ['c', 'b'] } },
    { pollId: 'q', memberId: 'b', picks: { k1: ['b', 'c', 'a'], k2: ['c'] } },
    { pollId: 'q', memberId: 'c', picks: { k1: ['a', 'x'], k2: ['c', 'b'] } },
    { pollId: 'q', memberId: 'd', picks: { k1: ['a'] } },
    { pollId: 'z', memberId: 'a', picks: { k1: ['b'] } },
  ];
  const t = bandesTally(p, votes, bandesPeople(p));
  igual(Object.fromEntries(t.cats.filter(x => x.rows.length).map(x => [x.cat.id, { n: x.rows.map(r => r.n), b: x.ballots }])),
    { k1: { n: [2, 2, 1], b: 3 }, k2: { n: [1], b: 1 }, k4: { n: [1], b: 1 } }, 'els mateixos números per categoria');
  igual(Object.fromEntries(t.people.map(e => [e.id, e.nominations]).sort()), { a: 1, b: 3, c: 2 }, 'i les mateixes categories per persona');
});

prova('Bandes: el pastís dels resultats muts (sense noms) i quan es veu', () => {
  const p = { id: 'q', cats: [{ id: 'k1', name: 'Riure' }], sections: [] };
  const svg = tallyDonut([3, 2, 2, 1], [3]);
  igual([(svg.match(/<path/g) || []).length, (svg.match(/class="off"/g) || []).length, /fill:var\(--pie1\)/.test(svg), /%</.test(svg), /43%</.test(tallyDonut([3, 2, 2, 1]))], [3, 2, true, false, true], 'un formatget per persona amb el percentatge (sense qui té un sol vot), el primer lila fort, i amb el palmarès els altres s’apaguen');
  const many = tallyDonut(Array(15).fill(2));
  igual([(many.match(/<path/g) || []).length, (many.match(/color-mix/g) || []).length], [15, 8], 'tothom hi té el seu tros: després dels set colors, verds cada vegada més suaus');
  igual(pieColors(9).slice(7), ['color-mix(in oklab, var(--pie-g0), var(--pie-g1) 0%)', 'color-mix(in oklab, var(--pie-g0), var(--pie-g1) 100%)'], 'els verds van del més viu al més suau');
  igual((tallyDonut([4, 1, 1]).match(/<circle/g) || []).length, 1, 'tots els vots que compten, per a una persona: un cercle sencer');
  igual(tallyDonut([1, 1, 1]), '', 'si ningú no té prou vots, no hi ha pastís');
  igual(nomVotes({ nomN: { k1: [3, 2, 1, 1] } }), { k1: [3, 2] }, 'els vots desats en publicar els finalistes, sense els d’un sol vot');
  igual(nightColors(9).slice(6).map(c => c.toUpperCase()), ['#FDE58A', '#8DC35E', '#E2EED6'], 'a la imatge per a Instagram, el mateix degradat');
  igual(tallyOn({ ...p, closesAt: '2000-01-01' }) && !tallyOn({ ...p, closesAt: '2999-01-01' }), true, 'només quan s’ha tancat la votació');
  igual(bandesVotes({ id: 'q', ballotsGone: '2027-01-27' }), [], 'amb les paperetes esborrades, no en compta cap (encara que el mòbil en tingui)');
});

prova('classes: un horari nou no trenca el que ja hi ha', () => {
  const prev = { slots: [{ id: 'a', time: '17:00', memberId: 'm1', mark: 'P', markFor: 'm1' }, { id: 'b', time: '17:40', memberId: 'm2' }, { id: 'c', time: '18:20', memberId: '' }] };
  const slots = [{ id: 'n1', time: '17:00', memberId: 'm1' }, { id: 'n2', time: '18:00', memberId: 'm2' }, { id: 'n3', time: '18:20', memberId: '' }, { id: 'n4', time: '19:00', memberId: 'm3' }];
  igual(keepSlotIds(slots, prev).map(x => x.id), ['a', 'b', 'c', 'n4'], 'les hores conserven l’id');
  igual(slots[0].mark, 'P', 'la marca es manté');
  cert(slots.every(x => !('linked' in x)), 'no queda res temporal');
  cert(keptDay({ date: D(3), cancelled: true }) && keptDay({ date: D(3), edited: true }) && keptDay({ date: D(-1) }), 'anul·lats, canviats a mà i passats no es toquen');
  cert(!keptDay({ date: D(3) }) && !keptDay(undefined), 'la resta sí');
});
prova('classes: què s’avisa quan canvia un dia', () => {
  const day = (date, slots, place = '') => ({ id: 'd', date, place, slots });
  const was = day(D(2), [{ id: 'a', time: '17:00', memberId: 'm1' }, { id: 'b', time: '17:40', memberId: 'm2' }]);
  igual(classChanges(was, was), [], 'sense canvis, res');
  const ch = classChanges(was, day(D(2), [{ id: 'a', time: '18:00', memberId: 'm1' }, { id: 'c', time: '18:40', memberId: 'm3' }]));
  igual(ch.map(x => x.m), ['m1', 'm2', 'm3'], 'qui s’ha d’assabentar');
  cert(/passa a/.test(ch[0].b) && /Ja no tens/.test(ch[1].b) && /classe nova/.test(ch[2].b), 'el text de cadascú');
  igual(classChanges(was, null).length, 2, 'un dia esborrat avisa tothom');
  cert(/serà a Aula 3/.test(classChanges(was, { ...was, place: 'Aula 3' })[0].b), 'un canvi d’aula');
  igual(classChanges({ ...was, cancelled: true }, was), [], 'un dia anul·lat ja s’ha avisat a part');
  const past = day(D(-2), was.slots);
  igual(classChanges(past, { ...past, slots: [] }), [], 'el passat no avisa');
});
prova('classes: les peticions velles deixen de sortir', () => {
  const keep = new Map(S.classes);
  S.classes.set('fut', { id: 'fut', date: D(1) }); S.classes.set('pas', { id: 'pas', date: D(-1) }); S.classes.set('off', { id: 'off', date: D(1), cancelled: true });
  cert(reqOpen({ classId: 'fut' }), 'una classe que ve');
  cert(!reqOpen({ classId: 'pas' }) && !reqOpen({ classId: 'off' }) && !reqOpen({ classId: 'no-hi-es' }), 'passada, anul·lada o sense dia');
  cert(!reqOpen({ classId: 'fut', withClassId: 'pas' }), 'un canvi amb un dia que ja ha passat');
  S.classes = keep;
});

prova('classes: on es pot moure una classe', () => {
  const keep = new Map(S.classes);
  const a = { id: 'a', time: '17:00', mins: 40, memberId: 'm1' }, b = { id: 'b', time: '17:40', mins: 40, memberId: 'm2' }, f = { id: 'f', time: '18:20', mins: 40, memberId: '' };
  const c = { id: 'c1', date: D(2), teacher: 'p', slots: [a, b, f] };
  S.classes = new Map([['c1', c], ['c2', { id: 'c2', date: D(3), teacher: 'p', cancelled: true, slots: [] }], ['c3', { id: 'c3', date: D(4), teacher: 'p', slots: [{ id: 'z', time: '10:00', mins: 40, memberId: 'm1' }] }]]);
  cert(/ja hi ha/.test(moveCheck(c, a, D(2), '17:40', 40).error), 'una hora ocupada');
  igual(moveCheck(c, a, D(2), '18:20', 40).fill.id, 'f', 'una hora lliure s’ocupa');
  cert(/anul·lat/.test(moveCheck(c, a, D(3), '10:00', 40).error), 'un dia anul·lat');
  cert(/ja hi té classe/.test(moveCheck(c, a, D(4), '12:00', 40).error), 'si aquell dia ja hi té classe');
  cert(/venir/.test(moveCheck(c, a, D(-1), '12:00', 40).error), 'el passat no');
  const nou = moveCheck(c, a, D(6), '12:00', 40);
  cert(!nou.error && !nou.target, 'un dia sense classes');
  cert(canMoveSlot(c, a) && !canMoveSlot(c, { ...a, mark: 'P' }) && !canMoveSlot(c, { ...a, swapped: true }) && !canMoveSlot({ ...c, date: D(-1) }, a), 'què es pot moure');
  S.classes = keep;
});
prova('classes: els noms sense fitxa surten un sol cop', () => {
  const keep = new Map(S.classes);
  S.classes = new Map([['c1', { id: 'c1', date: D(1), teacher: 'p', slots: [{ id: 'a', time: '17:00', name: 'Ona Nova', memberId: '' }] }], ['c2', { id: 'c2', date: D(8), teacher: 'p', slots: [{ id: 'b', time: '17:00', name: 'ona  nova', memberId: '' }, { id: 'c', time: '18:00', memberId: 'm1' }] }]]);
  const out = classUnlinked('p');
  igual(out.length, 1, 'una sola persona'); igual(out[0].n, 2, 'dues classes');
  S.classes = keep;
});
prova('classes: el quadern avisa el seu professorat i ho ordena tot per dates', () => {
  const keep = { students: S.students, log: S.classLog, notes: S.classNotes, email: S.email };
  S.email = 'p@x.cat';
  const at = '2026-11-10T10:00:00.000Z';
  S.students = new Map([['m1', { memberId: 'm1', teachers: ['p@x.cat'], fresh: { at, kind: 'q', by: 'a@x.cat' } }],
    ['m2', { memberId: 'm2', teachers: ['altre@x.cat'], fresh: { at, kind: 'rec', by: 'b@x.cat' } }],
    ['m3', { memberId: 'm3', teachers: ['p@x.cat'], fresh: { at, kind: 'rec', by: 'c@x.cat' }, seen: { [seenKey('p@x.cat')]: '2026-11-10T11:00:00.000Z' } }]]);
  igual(stuNews('m1')?.kind, 'q', 'el seu alumne té una pregunta nova');
  igual(stuNews('m2'), null, 'el d’un altre professor no li surt');
  igual(stuNews('m3'), null, 'el que ja ha vist, tampoc');
  igual(freshText(stuNews('m1')), 'Té una pregunta per a la classe', 'i diu què és');
  S.classNotes = new Map([['c1_a', { id: 'c1_a', classId: 'c1', slotId: 'a', memberId: 'm1', teacher: 'p@x.cat', date: '2026-11-03', text: 'Vocalitzacions' }]]);
  S.classLog = new Map([['l1', { id: 'l1', memberId: 'm1', kind: 'note', text: 'He practicat', date: '2026-11-05', by: 'a@x.cat', at }],
    ['l2', { id: 'l2', memberId: 'm9', kind: 'note', text: 'D’un altre', date: '2026-11-06', by: 'z@x.cat', at }]]);
  const e = quadernEntries('m1');
  igual(e.map(x => x.id), ['l1', 'c1_a'], 'només les seves, de la més nova a la més vella');
  cert(e[1].mineNote && e[1].src === 'class', 'la nota de classe és del professor que la mira');
  S.students = keep.students; S.classLog = keep.log; S.classNotes = keep.notes; S.email = keep.email;
});

prova('textos: el singular i el plural', () => {
  igual([nPl(1, 'dia', 'dies'), nPl(0, 'dia', 'dies'), nPl(3, 'persona', 'persones')], ['1 dia', '0 dies', '3 persones'], '1 dia, 0 dies, 3 persones');
});
/** Executa totes les proves: { ok, fail, lines }. */
function runProves() {
  const lines = [];
  let ok = 0, fail = 0;
  for (const p of PROVES) {
    try { p.fn(); ok++; lines.push(`✓ ${p.name}`); }
    catch (e) { fail++; lines.push(`✗ ${p.name}\n    ${e && e.message}`); }
  }
  lines.push(`${ok} proves bé, ${fail} malament`);
  return { ok, fail, lines };
}
