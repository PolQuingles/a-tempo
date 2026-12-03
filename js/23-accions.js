// A Tempo · 23-accions.js — Accions de la interfície i escolta d'esdeveniments (clics, formularis).
// Els fitxers de js/ són scripts clàssics que comparteixen l'àmbit global i es carreguen en ordre (vegeu index.html).
'use strict';

/* ================= Events ================= */
const SUB_OK = new Set(['mark', 'min', 'early', 'early-open', 'mark-rest']);
const ADMIN_ONLY = new Set(['retention', 'join-link', 'join-reqs', 'join-approve', 'join-reject', 'ward-cfg-add', 'ward-cfg-del', 'ward-cfg-save', 'people-tools', 'staff-new', 'staff-edit', 'staff-bulk', 'staff-link', 'preview-on', 'who-in', 'mail-check', 'wipe-all', 'share-app', 'onboard-hide', 'cl-seats', 'legacy-clean']);
// La identitat de l'agrupació i esborrar-la: només un Usuari Pro que l'administri.
const PRO_ONLY = new Set(['brand-color', 'logo-remove', 'kind-set', 'group-delete', 'sections-save', 'sections-undo']);
// El calendari de les classes: només el professorat de cant i l'administració.
const CLASS_ONLY = new Set(['cl-new', 'cl-edit', 'cl-review', 'cl-paste', 'cl-plan', 'cl-note', 'cl-rec-new', 'cl-mark', 'cl-stats', 'cl-cancel-day', 'cl-move', 'cl-clashes', 'cl-clash-ok', 'cl-link']);
const EDIT_ONLY = new Set(['prod-roll', 'mark', 'min', 'early', 'early-open', 'mark-rest', 'session-new', 'sub-set', 'ann-new', 'ann-edit', 'poll-new', 'poll-edit', 'poll-results', 'poll-remind', 'bandes-new', 'bandes-edit', 'bandes-publish', 'bandes-results', 'bandes-nominate', 'bandes-insta', 'bandes-gala', 'bandes-props-open', 'bandes-props-close', 'bandes-prop-take', 'bandes-prop-drop', 'rsvp-remind', 'doc-new', 'doc-edit', 'share-app', 'staff-bulk', 'preview-on', 'who-in', 'mail-check', 'concert-list', 'concert-toggle', 'session-edit', 'member-edit', 'member-new', 'member-bulk', 'prod-new', 'prod-edit',
  'wipe-demo', 'wipe-all', 'load-demo', 'export-json', 'abs-accept', 'abs-reject', 'abs-delete', 'manage',
  'roster-export', 'docs-copy-noimg',
  'choices-overview', 'plan-edit', 'seating-edit', 'participants', 'certificate', 'season-report', 'trip-new', 'trip-edit', 'trip-admin', 'trip-remind']);
// El repertori: l'equip i els arxivers (canRepertoire, a 18-repertori).
const REP_ONLY = new Set(['work-new', 'work-edit', 'work-link', 'mat-new', 'mat-edit']);
// El tauler, qui el porta (canBoard); les sessions, qui porta les produccions (canProd). Vegeu 01-base.
const BOARD_ONLY = new Set(['ann-new', 'ann-edit', 'poll-new', 'poll-edit', 'poll-remind', 'bandes-new', 'bandes-edit', 'bandes-publish', 'bandes-results', 'bandes-nominate', 'bandes-gala', 'bandes-props-open', 'bandes-props-close', 'bandes-prop-take', 'bandes-prop-drop', 'doc-new', 'doc-edit', 'trip-new', 'trip-edit', 'trip-admin', 'trip-remind']);
const PROD_ONLY = new Set(['session-new', 'session-edit', 'plan-edit', 'seating-edit', 'participants']);
// Les fitxes de la plantilla: qui porta les persones (canPeople, com peopleEdit a les regles).
const PEOPLE_ONLY = new Set(['member-edit', 'member-new', 'member-bulk', 'roster-export']);
const actions = {
  'tab': el => { if (el.dataset.tab === 'gestio' && ui.tab !== 'gestio') ui.gestioFrom = ui.tab; ui.tab = el.dataset.tab; if (ui.tab === 'tauler') ui.board = boardStart(); if (ui.tab === 'classes') ui.clTab = 'classes'; if (ui.tab === 'calendari') ui.calView = 'month'; ui.rollSec = null; ui._calScrolled = false; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  'reload': () => location.reload(),
  'my-cal': () => sheetMyCalendar(),
  'google-in': () => signInGoogle(),
  'cl-new': el => sheetClassDay(null, { teacher: el.dataset.k || '', date: el.dataset.date || '' }),
  'cl-paste': el => sheetClassPaste(el.dataset.k || ''),
  'cl-plan': el => sheetClassPlan(el.dataset.k || planWho()),
  // El calendari de la pantalla de Classes passa a ser el d'aquest professor/a (des del selector o des del professorat plegat).
  'cl-who': el => {
    const from = el.closest('.cl-prof');
    ui.clWho = el.dataset.k; ui.clMonth = null; ui.clDay = null;
    // Des del professorat (a Classes), el seu calendari, a la pestanya Calendari si n'hi ha.
    if (from && clTabKeys().length) { ui.clTab = 'calendari'; saveUI(); render(); window.scrollTo({ top: 0 }); return; }
    saveUI(); render(); if (from) document.querySelector('#cl-cal')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  'cl-roll-day': el => { ui.tab = 'classes'; ui.clTab = 'calendari'; ui.clWho = myTeacherKey(); ui.clDay = el.dataset.date; ui.clMonth = el.dataset.date.slice(0, 7); ui.clView = 'month'; saveUI(); render(); window.scrollTo({ top: 0 }); },
  // Les estadístiques i el risc de tot el cor (des d'Inici, la targeta de la producció).
  'att-open': el => { ui.tab = 'llista'; ui.attArea = 'all'; ui.att = el.dataset.k; ui.rollSec = null; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  'att-abs': () => { ui.tab = 'llista'; ui.attArea = absArea(); ui.att = 'abs'; ui.rollSec = null; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  // Assistència: la meva, la de la corda o la de tot el cor (vegeu attAreas).
  'att-area': el => { ui.attArea = el.dataset.k; ui.att = attTabKeys()[0] || 'llista'; ui.rollSec = null; if (el.dataset.k === 'all') ui.statsSec = ''; saveUI(); render(); window.scrollTo({ top: 0 }); },
  // Classes del professorat: l'assistència de cada dia, els alumnes o totes les classes.
  // La barra de Classes (vegeu clTabKeys).
  // Un dia per passar-hi llista, a Classes (buit: torna a avui).
  'cl-roll-open': el => { ui.tab = 'classes'; ui.clTab = 'classes'; ui.rollDay = el.dataset.date || null; closeSheet(); render(); window.scrollTo({ top: 0 }); },
  'cl-tab': el => { ui.tab = 'classes'; ui.clTab = el.dataset.k; ui.rollDay = null; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  // Una de les meves properes classes: aquell dia al calendari del seu professor/a.
  'cl-go-day': el => { ui.tab = 'classes'; ui.clTab = 'calendari'; ui.clWho = el.dataset.k; ui.clView = 'month'; ui.clDay = el.dataset.date; ui.clMonth = el.dataset.date.slice(0, 7); saveUI(); render(); (document.querySelector('.cl-dayhead') || document.body).scrollIntoView({ block: 'start' }); },
  'privacy': () => sheetPrivacy(),
  'my-data': () => exportMyData(),
  'retention': () => sheetRetention(),
  'cl-month': el => { const [y, m] = ui.clMonth.split('-').map(Number); const d = new Date(y, m - 1 + (+el.dataset.dir), 1); ui.clMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; render(); },
  'cl-day': el => { ui.clDay = el.dataset.date; render(); },
  // Des de la setmana, un dia obre el mes en aquell dia (amb les hores i l'assistència).
  'cl-day-open': el => { ui.clDay = el.dataset.date; ui.clMonth = el.dataset.date.slice(0, 7); ui.clView = 'month'; render(); document.querySelector('.cl-dayhead')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
  'cl-seats': () => sheetTeacherSeats(),
  'cl-note': el => sheetClassNote(el.dataset.c, el.dataset.s),
  // «Grava», a la llista: la finestra de la nota, amb l'enregistrament a dalt, i comença a gravar (si el mòbil pot; si no, es tria un fitxer).
  'cl-rec-new': el => { sheetClassNote(el.dataset.c, el.dataset.s, true); document.querySelector('.sheet #cn-rec-go')?.click(); },
  'cl-move': el => sheetClassMove(el.dataset.c, el.dataset.s, el.dataset.k === 'clash' ? sheetClassClashes : null),
  'cl-clashes': () => sheetClassClashes(),
  'cl-clash-ok': el => acceptClash(el.dataset.c, el.dataset.s, el.dataset.k),
  'cl-link': el => sheetLinkName(el.dataset.k, el.dataset.n),
  'cl-mark': el => markClass(el.dataset.c, el.dataset.s, el.dataset.v),
  'cl-stats': () => sheetClassStats(false),
  'cl-open-take': el => takeOpenSwap(el.dataset.r),
  'cl-free': el => askFreeSlot(el.dataset.c, el.dataset.s),
  'cl-cancel-day': el => cancelClassDay(el.dataset.c),
  'cl-ics': () => sheetClassIcs(),
  'cl-mystats': () => sheetClassStats(true),
  'cl-edit': el => sheetClassDay(el.dataset.c),
  'cl-notice': el => sheetClassNotice(el.dataset.c, el.dataset.s, el.dataset.k),
  'cl-swap': el => sheetClassSwap(el.dataset.c, el.dataset.s),
  'cl-avisa': el => sheetClassAct(el.dataset.c, el.dataset.s),
  'cl-answer': el => answerClassReq(el.dataset.r, el.dataset.v),
  'cl-review': el => answerClassReq(el.dataset.r, el.dataset.v),
  'cl-cancel': el => answerClassReq(el.dataset.r, 'cancelled'),
  'mail-in': () => mailStart('signin'),
  'mail-step': el => { MAIL = { ...(MAIL || {}), step: el.dataset.step, email: $('#ml-email')?.value.trim() || MAIL?.email || '', msg: '', ok: '' }; render(); },
  'mail-cancel': () => { MAIL = null; render(); },
  'mail-verified': () => mailVerified(),
  'mail-resend': () => mailResend(),
  'mail-out': async () => { try { await auth.signOut(); } catch {} MAIL = null; location.replace(location.pathname + location.search); },
  'sign-out': () => signOut(),
  'help': () => sheetHelp(),
  'qhelp': el => toggleHelp(el),
  // Una persona: el nom, el correu i què fa, amb la seva fitxa de la plantilla si canta (vegeu 12-persones.js).
  'staff-new': el => sheetPerson(null, { roles: el && el.dataset.role ? [el.dataset.role] : [], memberId: el?.dataset.mid || '', section: el?.dataset.sec || '' }),
  'staff-bulk': () => sheetPeopleBulk(ui.people === 'singer' ? ui.section : ''),
  'staff-link': el => linkAccount(el.dataset.email, el.dataset.mid),
  'preview-on': () => sheetPreview(),
  'push-setup': () => sheetPush(),
  'file-open': el => {
    const item = el.dataset.src === 'doc' ? (S.config.documents || []).find(x => x.id === el.dataset.id)
      : el.dataset.src === 'work' ? (S.works.get(el.dataset.pid)?.materials || []).find(x => x.id === el.dataset.id)
      : (S.productions.get(el.dataset.pid)?.materials || []).find(x => x.id === el.dataset.id);
    if (item?.file) sheetOpenFile(item.file, item.title);
  },
  'doc-new': () => sheetDocument(null),
  'doc-edit': el => sheetDocument(el.dataset.id),
  'theme': el => setTheme(el.dataset.k),
  'account': () => sheetAccount(),
  // Missatges (21).
  'write': () => sheetWrite(),
  'msg-new': el => sheetMessage(el.dataset.pid ? scoreReminder(el.dataset.pid) : el.dataset.prod ? { prod: el.dataset.prod } : {}),
  'thread-to': el => sheetThreadTo(el.dataset.mid || ''),
  'msg-list': () => sheetMessages(),
  'msg-del': el => deleteMessage(el.dataset.id),
  // Secretaria (22).
  'roster-export': () => exportRoster(),
  'member-docs': el => { if (canDocsWrite()) sheetMemberDocs(el.dataset.mid); },
  'fee-edit': el => { if (!canDocsWrite() || !feesOn()) return; if (!S.memberDocs) { ensureSecData().then(() => sheetFee(el.dataset.mid)); return; } sheetFee(el.dataset.mid); },
  'fee-paid': el => { if (canDocsWrite() && feesOn()) markFeePaid(el.dataset.mid); },
  'docs-copy-noimg': () => copyText(`No poden sortir a fotos ni vídeos:\n${membersOf(null).filter(m => docState(m.id, 'imatge').v === 'no').map(m => `· ${fullName(m.name)} (${SEC[m.section].name})`).join('\n')}`, 'Llista copiada'),
  // Repertori, pla d'assaig i concerts (18 i 19).
  'work-new': () => sheetWorkEdit(null, ui.matProd),
  'work-edit': el => sheetWorkEdit(el.dataset.id),
  'work-open': el => sheetWork(el.dataset.id),
  'work-link': () => sheetLinkWork(ui.matProd),
  'offline-save-all': () => offlineSaveAll(),
  'offline-clear': () => offlineClear(),
  'plan-edit': el => sheetPlan(el.dataset.sid),
  'seating-edit': el => sheetSeating(el.dataset.sid),
  'participants': el => sheetParticipants(el.dataset.sid),
  'certificate': el => sheetCertificate(el.dataset.mid),
  'season-report': () => sheetSeasonReport(),
  // Sortides (20).
  'trip-new': () => sheetTrip(null),
  'trip-edit': el => sheetTrip(el.dataset.id),
  'trip-admin': el => sheetTripAdmin(el.dataset.id),
  'trip-yes': el => sheetTripSignup(el.dataset.id),
  'trip-no': el => tripAnswer(el.dataset.id, 'no'),
  'board-trips': () => { ui.tab = 'tauler'; ui.board = 'sortides'; render(); window.scrollTo({ top: 0 }); },
  // Classes: fitxa de l'alumne, enregistraments, setmana i imprimir.
  'cl-student': el => sheetStudent(el.dataset.m, el.dataset.k || ''),
  // El quadern de cant (09d): des de la fitxa, en acabar s'hi torna; des de la pantalla, s'hi queda.
  'ql-new': el => sheetLogNew(el.dataset.m, el.dataset.k || 'note', '', el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'ql-edit': el => sheetLogNew(el.dataset.m, '', el.dataset.id, el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'ql-reply': el => sheetLogReply(el.dataset.m, el.dataset.id, el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'ql-play': el => playInline(el),
  'ql-tab': el => { ui.qlTab = el.dataset.k; render(); },
  'ql-filter': el => { ui.qlFilter = el.dataset.k; render(); },
  'stu-report': el => sheetStudentReport(el.dataset.m, el.dataset.k === 'espai' ? null : backToStudent(el.dataset.m)),
  'rep-new': el => sheetRepItem(el.dataset.m, '', el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'rep-edit': el => sheetRepItem(el.dataset.m, el.dataset.id, el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'goals-edit': el => sheetGoals(el.dataset.m, el.dataset.k === 'myGoals' ? 'myGoals' : 'goals', el.closest('.sheet') ? backToStudent(el.dataset.m) : null),
  'cl-news': () => { ui.tab = 'classes'; ui.clTab = 'alumnes'; ui.clWho = null; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  'cl-rec': el => openRecording(el.dataset.id),
  'cl-view': el => { ui.clView = el.dataset.k; render(); },
  'cl-week': el => { const d = new Date((ui.clDay || TODAY) + 'T12:00:00'); d.setDate(d.getDate() + 7 * +el.dataset.dir); ui.clDay = isoDate(d); ui.clMonth = ui.clDay.slice(0, 7); render(); },
  'cl-print-week': el => printClassWeek(el.dataset.k),
  'cl-print-plan': el => printClassPlan(el.dataset.k),
  'install-hide': () => { lsSet(LS_INSTALL, String(Date.now())); render(); toast('Les pots activar des de les teves inicials'); },
  // Cerca, mida del text i cartells.
  'search': () => sheetSearch(),
  'search-go': el => { closeSheet(); ui.tab = el.dataset.tab; if (el.dataset.board) ui.board = el.dataset.board; if (el.dataset.prod) { ui.calProd = el.dataset.prod; ui.calView = 'list'; } saveUI(); render(); window.scrollTo({ top: 0 }); },
  'search-link': el => { if (/^https?:\/\//.test(el.dataset.url || '')) window.open(el.dataset.url, '_blank', 'noopener'); },
  'text-size': el => setTextSize(el.dataset.k),
  'poster': el => sheetPoster(el.dataset.pid),
  'install-how': () => sheetInstall(),
  'install-go': async () => { const p = installPrompt; if (!p) return; installPrompt = null; try { await p.prompt(); await p.userChoice; } catch {} render(); },
  'acct-open': el => { const f = ACCT_SHEETS[el.dataset.k]; if (f) { SHEET_BACK.at = Date.now(); f(); } },
  'concert-list': el => { closeSheet(); sheetConcertList(el.dataset.pid); },
  'concert-toggle': el => sheetConcertDecide(el.dataset.pid, el.dataset.mid),
  'risk-copy': () => copyText(window.__riskText ? window.__riskText() : '', 'Resum copiat'),
  'who-in': async () => { await loadPushDevices(); sheetWhoIn(); },
  'mail-check': () => sheetMailCheck(),
  'preview-off': () => stopPreview(),
  'legacy-clean': () => sheetLegacyClean(),
  'threads': () => sheetThreads(),
  'week': () => sheetWeek(),
  'thread': el => sheetThread(el.dataset.id),
  'thread-new': () => sheetThreadNew(),
  'reply': el => replyTo(el.dataset.ref),
  'ann-read': el => sheetAnnouncementRead(el.dataset.id),
  'ann-file': el => { const f = (S.announcements.get(el.dataset.id)?.files || []).find(x => x.id === el.dataset.f); if (f && f.file) sheetOpenFile(f.file, f.title); },
  'share-app': () => sheetShareApp(),
  'staff-edit': el => sheetPerson(el.dataset.email),
  'sub-set': el => sheetSub(el.dataset.sid, el.dataset.sec),
  'rsvp-list': el => sheetRsvpList(el.dataset.sid),
  'rsvp-yes': el => rsvpAnswer(el.dataset.sid, 'yes'),
  'rsvp-no': el => sheetRsvpNo(el.dataset.sid),
  'rsvp-bus': el => rsvpTransport(el.dataset.sid, el.dataset.k),
  'plan-all': el => { const s = sessionById(el.dataset.sid), box = el.closest('.plan'); if (s && box) box.outerHTML = planHtml(s); },
  'rsvp-task': el => rsvpTask(el.dataset.sid, el.dataset.k),
  'trip-remind': el => remindTrip(el.dataset.id),
  'cal-subscribe': () => sheetCalendar(),
  'risk-write': el => sheetRiskWrite(el.dataset.pid),
  // Cap de corda en funcions, per producció (04b-en-funcions).
  'prod-roll': el => sheetProdRoll(el.dataset.pid),
  // El vestidor (20b-vestidor).
  'ward-open': () => { if (ui.tab !== 'vestidor') ui.wardFrom = ui.tab === 'gestio' ? ui.gestioFrom || 'avisos' : ui.tab; ui.tab = 'vestidor'; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  'ward-ask': el => sheetWardAsk(el.dataset.id),
  'ward-cancel': el => wardCancel(el.dataset.id),
  'ward-item': el => sheetWardItem(el.dataset.id),
  'ward-new': el => sheetWardNew(el.dataset.mid),
  'ward-filter': el => { ui.wardFilter = el.dataset.k; render(); },
  'ward-copy': () => { if (wardStaff()) copyText(wardOrderText(), 'Comanda copiada'); },
  'ward-ordered': () => { if (wardStaff()) wardMarkOrdered(); },
  'ward-export': () => { if (wardStaff()) wardExport(); },
  'ward-cfg-add': () => { const items = wardCfgRead(); items.push({ id: `peca${Date.now().toString(36)}`, name: 'Peça nova', sizes: [] }); wardCfgSave(items); },
  'ward-cfg-del': el => wardCfgSave(wardCfgRead(+el.dataset.i)),
  'ward-cfg-save': () => wardCfgSave(wardCfgRead()),
  'board': el => { ui.board = el.dataset.k; saveUI(); render(); },
  'board-polls': () => { ui.tab = 'tauler'; ui.board = 'enquestes'; render(); window.scrollTo({ top: 0 }); },
  'board-news': () => { ui.tab = 'tauler'; ui.board = 'anuncis'; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  // Des d'Inici: directe a la llista d'aquella sessió i, si soc cap, a la meva secció.
  'home-roll': el => {
    const s = sessionById(el.dataset.sid); if (!s) return;
    // La llista de la corda que porta (des de la corda), la de qualsevol (des de tot el cor) o, si n'és substitut, la seva.
    const sec = el.dataset.sec || '', as = attAreas();
    ui.attArea = sec && sec === leadSec() ? 'sec' : as.includes('all') ? 'all' : as.includes('sec') && !sec ? 'sec' : 'me';
    ui.tab = 'llista'; ui.att = 'llista'; ui.sessionId = s.id;
    ui.rollSec = sec && convoked(s, sec) ? (ui.section = sec) : null;
    closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 });
  },
  'cal-class': el => { ui.tab = 'classes'; ui.clTab = 'calendari'; ui.clWho = el.dataset.k || null; ui.clView = 'month'; ui.clMonth = (el.dataset.date || TODAY).slice(0, 7); ui.clDay = el.dataset.date || null; closeSheet(); saveUI(); render(); (document.querySelector('.cl-dayhead') || document.body).scrollIntoView({ block: 'start' }); },
  'ann-new': () => sheetAnnouncement(null),
  'ann-edit': el => sheetAnnouncement(el.dataset.id),
  'mat-new': () => sheetMaterial(ui.matProd, null),
  'mat-edit': el => sheetMaterial(el.dataset.pid, el.dataset.id),
  'mat-prod': el => { ui.matProd = el.dataset.id; render(); },
  'mat-mine': () => { ui.matMine = ui.matMine === false; render(); },
  'poll-new': () => sheetPoll(null),
  'poll-edit': el => isBandes(S.polls.get(el.dataset.id)) ? sheetBandes(el.dataset.id) : sheetPoll(el.dataset.id),
  'poll-results': el => sheetPollResults(el.dataset.id),
  'poll-remind': el => remindPoll(el.dataset.id),
  'poll-vote': el => votePoll(el.dataset.id),
  'bandes-new': () => sheetBandes(null),
  'bandes-edit': el => sheetBandes(el.dataset.id),
  'bandes-publish': el => bandesPublish(el.dataset.id),
  'bandes-results': el => sheetBandesResults(el.dataset.id),
  'bandes-vote': el => sheetBallot(el.dataset.id),
  'bandes-mine': el => sheetMyBallot(el.dataset.id),
  'bandes-nominate': el => bandesNominate(el.dataset.id),
  'bandes-gala': el => bandesGala(el.dataset.id),
  'bandes-envelope': el => bandesEnvelope(el),
  'bandes-ig-save': el => bandesIgSave(el),
  'bandes-ics': el => bandesIcs(el.dataset.id),
  'bandes-insta': el => { const p = S.polls.get(el.dataset.id); if (p) bandesInsta(p); },
  'bandes-props-open': el => bandesPropsOpen(el.dataset.id),
  'bandes-props-close': el => bandesPropsClose(el.dataset.id),
  'bandes-propose': el => bandesPropose(el.dataset.id),
  'bandes-like': el => bandesLike(el.dataset.id),
  'bandes-prop-del': el => bandesPropDel(el.dataset.id),
  'bandes-prop-take': el => bandesPropTake(el.dataset.id),
  'bandes-prop-drop': el => { BN_PROPS.map.delete(el.dataset.id); db.doc(`catProps/${el.dataset.id}`).delete().catch(() => {}); render(); },
  'bandes-my-diploma': el => { const p = S.polls.get(el.dataset.id); if (p?.results) printDiplomas(p, p.results, myId()); },
  // La pàgina de les bandes (08c-nit-bandes), com el vestidor: en tornar-hi, a la pestanya d'on s'hi ha anat.
  'bandes-open': () => { if (ui.tab !== 'bandes') ui.bandesFrom = ui.tab === 'gestio' ? ui.gestioFrom || 'avisos' : ui.tab; ui.tab = 'bandes'; closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 }); },
  'rsvp-remind': el => remindRsvp(el.dataset.sid),
  'my-att': () => sheetMyAttendance(),
  'brand-color': el => setBrandColor(el.dataset.color),
  'logo-remove': () => { const b = { ...(S.config.brand || {}) }; delete b.logo; saveConfig({ brand: b }); render(); },
  'absence-new': el => sheetAbsence(el.dataset.sid),
  'who-am-i': () => sheetWhoAmI(),
  'abs-filter': el => { ui.absFilter = el.dataset.k; render(); },
  'abs-accept': el => { const a = S.absences.get(el.dataset.aid); if (!a) return; acceptAbsence(a); toast(a.kind === 'absent' ? 'Absència acceptada: faltes justificades' : 'Absència acceptada'); render(); },
  'abs-reject': el => { const a = S.absences.get(el.dataset.aid); if (!a) return; saveAbsence({ ...a, status: 'rejected', reviewedAt: new Date().toISOString() }); toast('Absència rebutjada'); render(); },
  'abs-delete': el => { const a = S.absences.get(el.dataset.aid); if (!a) return; const b = clone(a); S.absences.delete(a.id); persist('absences', a.id, null, 10); render(); undoable('Absència esborrada (les faltes ja marcades es mantenen)', () => saveAbsence(b)); },
  'abs-cancel': el => { const a = S.absences.get(el.dataset.aid); if (!a) return; const b = clone(a); S.absences.delete(a.id); persist('absences', a.id, null, 10); render(); undoable(`Avís retirat: el teu ${V.leader} ja no el veu`, () => saveAbsence(b)); },
  'stats-scope': el => { ui.statsScope = el.dataset.k; saveUI(); render(); },
  'att': el => { ui.att = el.dataset.k; ui.rollSec = null; saveUI(); render(); window.scrollTo({ top: 0 }); },
  'load-demo': () => loadDemo(),
  'groups': () => sheetGroups(),
  'group-go': el => switchGroup(el.dataset.gid),
  'group-create': () => {
    const u = auth && auth.currentUser;
    if (!u || u.isAnonymous) { try { localStorage.setItem(LS_INTENT, 'create'); } catch {} signInGoogle(); return; }
    startCreate();
  },
  'platform': () => sheetPlatform(),
  'platform-claim': () => claimPlatform(),
  'cr-kind': el => {
    if (!CREATE || Date.now() < CREATE.readyAt) return;
    if (CREATE.kind !== el.dataset.k) { CREATE.kind = el.dataset.k; CREATE.sections = defaultSections(el.dataset.k); }
    render();
  },
  'cr-next': () => createStep(1),
  'cr-back': () => createStep(-1),
  'cr-cancel': () => cancelCreate(),
  'cr-go': () => createGroup(),
  'sec-add': el => { const list = secList(el.dataset.p); if (!list) return; list.push({ id: '', name: '', short: '' }); redrawSections(el.dataset.p, true); },
  'sec-up': el => { const list = secList(el.dataset.p), i = +el.dataset.i; if (!list || i < 1) return; [list[i - 1], list[i]] = [list[i], list[i - 1]]; redrawSections(el.dataset.p); },
  'sec-del': el => { const list = secList(el.dataset.p); if (!list) return; list.splice(+el.dataset.i, 1); redrawSections(el.dataset.p); },
  'kind-set': el => setKind(el.dataset.k),
  'group-delete': () => sheetDeleteGroup(),
  'sections-save': () => saveSections(),
  'sections-undo': () => { CFG_SECTIONS = null; CFG_DIRTY = false; render(); },
  'onboard-hide': () => { saveConfig({ onboarded: true }); render(); },
  'sync-info': () => openSheet({
    title: 'Estat de les dades',
    body: S.mode === 'shared'
      ? `<p class="u-mt-0">${canEdit() ? 'Les llistes es desen automàticament i es comparteixen en temps real amb la resta de l’equip.' : 'Tens accés de <b>només lectura</b>: veus les llistes, el calendari i les estadístiques al moment, però no pots canviar res. Al teu espai sí que pots avisar d’absències i confirmar convocatòries.'}</p>
         <p class="u-mt-0">Si et quedes sense cobertura, pots continuar passant llista: els canvis s’envien sols quan torni la connexió.</p>
         <p class="muted u-mb-0">${!navigator.onLine ? 'Ara mateix no hi ha connexió.' : pendingWrites() ? `Desant ${pendingWrites()} canvis…` : 'Tots els canvis estan desats.'}</p>`
      : `<p class="u-m-0">Encara no hi ha cap cor connectat en aquest dispositiu.</p>`,
    foot: S.mode === 'shared' && canEdit() ? '<button class="btn btn-primary" data-act="manage" data-k="config">Ajustos</button>' : '',
  }),
  'open-sec': el => { ui.rollSec = ui.section = el.dataset.sec; saveUI(); render(); window.scrollTo({ top: 0 }); },
  'close-sec': () => { ui.rollSec = null; render(); window.scrollTo({ top: 0 }); },
  'sess-step': el => {
    const list = allSessions(); const i = list.findIndex(s => s.id === ui.sessionId);
    const n = list[i + +el.dataset.dir]; if (n) { ui.sessionId = n.id; render(); }
  },
  'sess-pick': () => sheetSessionPicker(),
  'pick-session': el => { ui.sessionId = el.dataset.sid; closeSheet(); render(); },
  'pick-today': () => { ui.sessionId = defaultSession(allSessions())?.id; closeSheet(); render(); },
  'open-session': el => {
    const s = sessionById(el.dataset.sid); if (!s) return;
    if (attHidden()) { sheetSessionInfo(s.id); return; }   // llistes privades: la fitxa de la sessió, no la llista
    ui.sessionId = s.id; ui.tab = 'llista';
    if (!el.dataset.keep) ui.rollSec = null;
    else if (!convoked(s, ui.section)) ui.rollSec = ui.section = (s.sections && s.sections[0]) || ui.section;
    closeSheet(); saveUI(); render(); window.scrollTo({ top: 0 });
  },
  'mark': el => {
    const row = el.closest('.row'); const mid = row.dataset.mid;
    const cur = sessionById(ui.sessionId); const m = S.members.get(mid);
    const s = el.dataset.s;
    const current = attDoc(cur.id, m.section)?.marks?.[mid];
    const wasDone = rollDone(cur, m.section);
    if (current && current.s === s) setMark(cur, m, null);
    else if (s === 'R' && !current?.min && lateNow(cur)) setMark(cur, m, { s, min: lateNow(cur) });
    else setMark(cur, m, { s });
    buzz(8);
    // «No fa»: deixa de fer la producció sencera (vegeu dropFromProduction); si es desmarca aquí mateix, la torna a fer.
    if (s === 'NP' && current?.s !== 'NP' && dropFromProduction(cur, m)) return;
    if (s === 'NP' && current?.s === 'NP' && backToProduction(cur, m)) return;
    refreshRow(mid);
    if (!wasDone && rollDone(cur, m.section)) celebrateRoll(cur, m.section);
  },
  'min': el => {
    const mid = el.closest('.row').dataset.mid;
    const cur = sessionById(ui.sessionId); const m = S.members.get(mid);
    const wasDone = rollDone(cur, m.section);
    setMark(cur, m, { s: 'R', min: +el.dataset.min });
    refreshRow(mid);
    if (!wasDone && rollDone(cur, m.section)) celebrateRoll(cur, m.section);
  },
  'early-open': el => {
    const mid = el.closest('.row').dataset.mid;
    EARLY_OPEN = mid; refreshRow(mid);
    document.getElementById(`early-${mid}`)?.focus();
  },
  'early': el => {
    const mid = el.closest('.row').dataset.mid;
    const cur = sessionById(ui.sessionId); const m = S.members.get(mid);
    const s = attDoc(cur.id, m.section)?.marks?.[mid]?.s;
    if (s !== 'P' && s !== 'R') return;
    setMark(cur, m, { s, early: +el.dataset.min || undefined });
    refreshRow(mid);
  },
  'mark-rest': () => {
    const cur = sessionById(ui.sessionId);
    const pending = membersOf(ui.section).filter(m => !isOut(cur, m) && !effMark(cur, m));
    if (!pending.length) return;
    const key = attKey(cur.id, ui.section);
    const before = attDoc(cur.id, ui.section) ? clone(attDoc(cur.id, ui.section)) : null;
    const doc = clone(before || { sessionId: cur.id, section: ui.section, marks: {} });
    for (const m of pending) doc.marks[m.id] = { s: 'P' };
    doc.date = cur.date; doc.updatedAt = new Date().toISOString();
    saveAttendance(key, doc);
    render();
    celebrateRoll(cur, ui.section, true);
    toast(`${nPl(pending.length, 'marcat com a present', 'marcats com a presents')} · llista completa`, { label: 'Desfés', run: () => {
      if (before) saveAttendance(key, before);
      else { const d = clone(attDoc(cur.id, ui.section)); for (const m of pending) delete d.marks[m.id]; saveAttendance(key, d); }
      render();
    } });
  },
  'summary': el => sheetSummary(el.dataset.scope),
  'cal-prod': el => { ui.calProd = el.dataset.id; saveUI(); render(); },
  'cal-past': () => { ui.calPast = !ui.calPast; ui._calScrolled = false; render(); },
  'cal-view': el => { ui.calView = el.dataset.k; saveUI(); render(); },
  'cal-month': el => {
    const [y, m] = (ui.calMonth || TODAY.slice(0, 7)).split('-').map(Number);
    const d = new Date(y, m - 1 + +el.dataset.dir, 1);
    ui.calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; ui.calDay = null; render();
  },
  'cal-day': el => { ui.calDay = el.dataset.date; render(); },
  'cal-today': () => { ui.calMonth = TODAY.slice(0, 7); ui.calDay = TODAY; render(); },
  'session-new': el => sheetSession(null, null, el.dataset.date),
  'session-info': el => sheetSessionInfo(el.dataset.sid),
  'session-edit': el => sheetSession(el.dataset.sid),
  'stats-prod': el => { ui.statsProd = el.dataset.id; ui.statsScope = 'prod'; render(); },
  'stats-sec': el => { ui.statsSec = el.dataset.sec; saveUI(); render(); },
  'stats-sort': el => { ui.statsSort = el.dataset.k; saveUI(); render(); },
  'stats-mode': el => { ui.statsMode = el.dataset.k; saveUI(); render(); },
  // L'arxiu de partitures (18b-arxiu): l'equip i els arxivers.
  'archive': el => { closeSheet(); sheetArchive(el.dataset.pid); },
  'arx-kit': el => { closeSheet(); sheetKit(el.dataset.sec || ''); },
  'arx-codes': el => { closeSheet(); sheetCodes(el.dataset.sec || '', el.dataset.pid || ''); },
  'score-work': el => { closeSheet(); sheetScoreWork(el.dataset.pid, el.dataset.id, el.dataset.sec || ''); },
  'member-stats': el => { if (attHidden() && el.dataset.mid !== myMemberId()) { toast('Les llistes d’assistència són privades'); return; } sheetMemberStats(el.dataset.mid, el.dataset.pid); },
  // Tria de produccions (22b-tries).
  'choice-open': el => sheetProdChoice(el.dataset.mid || myMemberId()),
  'choices-overview': () => sheetChoicesOverview(),
  'export-csv': () => exportCSV(),
  'stats-report': () => printStatsReport(),
  'export-json': () => exportJSON(),
  'manage': el => {
    const enter = ui.tab !== 'gestio';
    if (enter) ui.gestioFrom = ui.tab;
    ui.manage = el.dataset.k; ui.tab = 'gestio'; closeSheet(); saveUI(); render();
    if (enter) window.scrollTo({ top: 0 });
  },
  'cfg-block': el => {
    ui.cfgOpen = ui.cfgOpen || {};
    const open = !cfgOpen(el.dataset.k);
    ui.cfgOpen[el.dataset.k] = open;
    el.setAttribute('aria-expanded', open);
    const panel = el.nextElementSibling;
    if (panel && panel.classList.contains('cfg-p')) panel.hidden = !open;
  },
  'people-role': el => { ui.people = el.dataset.k; saveUI(); render(); },
  'people-tools': () => sheetPeopleTools(),
  'roll-compact': () => { lsSet(LS_COMPACT, rollCompact() ? '0' : '1'); render(); },
  'pm-filter': el => { ui.pmFilter = el.dataset.k; saveUI(); render(); },
  'member-edit': el => sheetMember(el.dataset.mid),
  'member-bulk': el => sheetPeopleBulk(el.dataset.sec || ui.section),
  // A la plantilla: l'administració hi afegeix la persona amb el correu i tot; la resta de l'equip, els noms.
  'member-new': el => isAdmin() ? sheetPerson(null, { roles: ['singer'], section: el.dataset.sec || ui.section }) : sheetPeopleBulk(el.dataset.sec || ui.section),
  'prod-new': () => sheetProduction(null),
  'prod-edit': el => sheetProduction(el.dataset.pid),
  'wipe-demo': () => wipeAll(true),
  'wipe-all': () => wipeAll(false),
  'sheet-close': () => closeSheet(),
  // Entrar amb l'enllaç del cor (12c-entrar): qui l'obre, i l'administració.
  'jn-other': () => { JOIN.other = true; render(); },
  'jn-list': () => { JOIN.other = false; render(); },
  'jn-send': () => sendJoin(),
  'jn-again': () => joinAgain(),
  'join-link': () => sheetJoinLink(false),
  'join-reqs': () => sheetJoinReqs(),
  'join-approve': el => approveJoin(el.dataset.email, el),
  'join-reject': el => rejectJoin(el.dataset.email),
};
// El professorat plegat de Classes es queda obert (o tancat) quan la pantalla es torna a pintar.
document.addEventListener('toggle', e => { if (e.target.matches?.('details.cl-prof')) ui.clProfOpen = e.target.open; }, true);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  const fn = actions[act];
  if (!fn) return;
  e.preventDefault();
  const subAllowed = SUB_OK.has(act) && canMark(sessionById(ui.sessionId), ui.rollSec || ui.section);
  // La comissió de festes no edita res més, però porta el tauler (BOARD_ONLY) i en mira qui ha respost.
  const festesOk = (BOARD_ONLY.has(act) || act === 'poll-results') && canBoard();
  if (EDIT_ONLY.has(act) && !canEdit() && !subAllowed && !festesOk) { toast('Amb aquest enllaç no pots fer aquesta acció'); return; }
  if (REP_ONLY.has(act) && !canRepertoire()) { toast(`Només l’equip i els arxivers poden canviar el repertori`); return; }
  if (BOARD_ONLY.has(act) && !canBoard()) { toast('Només la direcció, la gerència, la secretaria, la comissió de festes i l’administració porten el tauler'); return; }
  if (PROD_ONLY.has(act) && !canProd()) { toast('Només la direcció, la gerència i l’administració porten les sessions'); return; }
  if (PEOPLE_ONLY.has(act) && !canPeople()) { toast('Només l’administració, la direcció, la gerència i la secretaria porten les fitxes'); return; }
  if (ADMIN_ONLY.has(act) && !isAdmin()) { toast('Només l’administració de l’agrupació pot fer-ho'); return; }
  if (PRO_ONLY.has(act) && !canManageGroup()) { toast('Només un Usuari Pro que administri l’agrupació pot canviar-ho'); return; }
  if (CLASS_ONLY.has(act) && !teachesClasses()) { toast(`Només el ${V.Teacher.toLowerCase()} pot fer-ho`); return; }
  fn(el, e);
});

let bindTimer = null;
document.addEventListener('input', e => {
  const el = e.target.closest('[data-bind]');
  if (!el) return;
  const kind = el.dataset.bind;
  if (kind === 'find') { filterList(el); return; }
  if (kind === 'cr' && CREATE) { CREATE[el.dataset.f] = el.value; return; }
  if (kind === 'cr-sec' || kind === 'cfg-sec') { const list = secList(kind.slice(0, -4)); if (list && list[+el.dataset.i]) list[+el.dataset.i][el.dataset.f] = el.value; if (kind === 'cfg-sec') markSectionsDirty(); return; }
  if (kind === 'early') {
    const mid = el.closest('.row').dataset.mid;
    const cur = sessionById(ui.sessionId); const m = S.members.get(mid);
    const s = attDoc(cur.id, m.section)?.marks?.[mid]?.s;
    if (s !== 'P' && s !== 'R') return;
    const v = Math.max(0, Math.min(sessionMins(cur), parseInt(el.value, 10) || 0));
    EARLY_OPEN = mid;
    setMark(cur, m, { s, early: v || undefined });
    el.closest('.row').querySelectorAll('[data-act="early"]').forEach(c => c.setAttribute('aria-pressed', String(!!v && +c.dataset.min === v)));
    return;
  }
  if (kind === 'min' || kind === 'note') {
    const mid = el.closest('.row').dataset.mid;
    const cur = sessionById(ui.sessionId); const m = S.members.get(mid);
    if (kind === 'min') {
      const v = Math.max(0, Math.min(240, parseInt(el.value, 10) || 0));
      setMark(cur, m, { s: 'R', min: v || undefined });
      const row = el.closest('.row');
      row.querySelectorAll('.min-chip').forEach(c => c.setAttribute('aria-pressed', +c.dataset.min === v));
      const st = row.querySelector('.state'); st.textContent = v ? `Retard ${v}′` : 'Indica els minuts'; st.classList.toggle('warn', !v);
    } else {
      const s = attDoc(cur.id, m.section)?.marks?.[mid]?.s;
      setMark(cur, m, { s, note: el.value.trim() || undefined });
    }
  } else if (kind === 'cfg-period') {
    clearTimeout(bindTimer);
    bindTimer = setTimeout(() => {
      const v = id => $('#' + id)?.value;
      const { season } = seasonCfg();
      saveConfig({ season: { name: v('cfg-sname') || season.name, from: v('cfg-sfrom') || season.from, to: v('cfg-sto') || season.to } });
    }, 600);
  } else if (kind === 'cfg-min') {
    clearTimeout(bindTimer);
    bindTimer = setTimeout(() => { const v = parseInt(el.value, 10); if (v > 0 && v <= 100) saveConfig({ minAttendance: v }); }, 500);
  } else if (kind === 'cfg-aud') {
    // L'audició: en blanc, sense; si no és per sota de la norma, no compta (vegeu minAudition).
    clearTimeout(bindTimer);
    bindTimer = setTimeout(() => { const v = parseInt(el.value, 10); if (!el.value.trim()) saveConfig({ minAudition: 0 }); else if (v > 0 && v <= 100) saveConfig({ minAudition: v }); }, 500);
  } else if (kind === 'cfg-name' || kind === 'cfg-alert' || kind === 'cfg-short') {
    clearTimeout(bindTimer);
    bindTimer = setTimeout(() => {
      if (kind === 'cfg-name') { if (!canManageGroup() || !el.value.trim()) return; saveConfig({ name: el.value.trim() }); paintBrandName(); syncDirectory(true); }
      else if (kind === 'cfg-short') { if (canManageGroup()) saveConfig({ shortName: el.value.trim().slice(0, 16) }); }
      else { const v = parseInt(el.value, 10); if (v > 0) saveConfig({ alertFNJ: v }); }
    }, 500);
  }
});
document.addEventListener('change', e => {
  const pick = e.target.closest('select[data-pick]');
  if (pick && actions[pick.dataset.pick]) { const v = pick.value; actions[pick.dataset.pick]({ dataset: { id: v, i: v, sec: v, k: v } }); return; }
  const logo = e.target.closest('[data-bind="logo"]');
  if (logo && logo.files && logo.files[0]) { if (canManageGroup()) uploadLogo(logo.files[0]); logo.value = ''; }
  const color = e.target.closest('[data-bind="brand-color"]');
  if (color && canManageGroup()) setBrandColor(color.value);
  const el = e.target.closest('[data-bind="import"]');
  if (el && el.files && el.files[0]) { importJSON(el.files[0]); el.value = ''; }
  const docSw = e.target.closest('[data-bind="cfg-doc"]');
  if (docSw && isAdmin()) {
    const on = new Set(docItems().map(([k]) => k));
    if (docSw.checked) on.add(docSw.dataset.k); else on.delete(docSw.dataset.k);
    saveConfig({ askDocs: DOC_ITEMS.map(([k]) => k).filter(k => on.has(k)) });
    if (!on.size && ui.pmFilter === 'docs') ui.pmFilter = 'all';
    toast(!on.size ? 'Documents desactivats' : docSw.checked ? 'Ara es demana' : 'Ja no es demana'); render();
  }
  if (e.target.closest('[data-bind="cfg-ward"]') && isAdmin()) {
    saveConfig({ wardrobe: { items: wardItems(), ...(S.config.wardrobe || {}), on: e.target.checked } });
    toast(e.target.checked ? 'Vestidor activat' : 'Vestidor desactivat'); watchWardrobe(); render();
  }
  if (e.target.closest('[data-bind="cfg-fees"]') && isAdmin()) { saveConfig({ feesOn: e.target.checked }); if (!e.target.checked && ui.pmFilter === 'fees') ui.pmFilter = 'all'; toast(e.target.checked ? 'Quota activada' : 'Quota desactivada'); render(); }
  if (e.target.closest('[data-bind="cfg-classes"]') && isAdmin()) { saveConfig({ classesOn: e.target.checked }); toast(e.target.checked ? `${V.classes} activades` : `${V.classes} desactivades`); render(); }
  const priv = e.target.closest('[data-bind="cfg-private"]');
  if (priv && isAdmin()) setAttPrivate(priv.checked);
  if (e.target.closest('[data-bind="cfg-choice"]') && isAdmin()) { saveConfig({ prodChoice: e.target.checked }); watchChoices(); toast(e.target.checked ? 'Ara cadascú tria les produccions que fa' : 'Tria de produccions desactivada'); render(); }
  const chMin = e.target.closest('[data-bind="cfg-choice-min"]');
  if (chMin && isAdmin()) { const v = parseInt(chMin.value, 10); if (v >= 0 && v <= 100) { saveConfig({ prodChoiceMin: v }); toast('Mínim desat'); render(); } }
  if (e.target.closest('[data-bind="cfg-ics"]') && isAdmin()) { saveConfig({ icsOn: e.target.checked }); toast(e.target.checked ? 'Calendari subscrit activat: funcionarà d’aquí a unes hores' : 'Calendari subscrit desactivat'); render(); }
  if (e.target.closest('[data-bind="min"], [data-bind="early"]')) refreshRow(e.target.closest('.row').dataset.mid);
  const fa = e.target.closest('[data-bind="fee-amount"]');
  if (fa && canDocsWrite()) { saveConfig({ feeAmount: Math.max(0, +fa.value || 0) }); toast('Quota desada'); render(); }
  const vm = e.target.closest('[data-bind="cfg-vmin"]');
  if (vm && canEdit()) { const v = Math.max(0, parseInt(vm.value, 10) || 0); saveConfig({ voiceMin: { ...voiceMin(), [vm.dataset.sec]: v } }); toast('Mínim desat'); }
});
// Cerca des del teclat (ordinador): «/» o Cmd/Ctrl+K.
document.addEventListener('keydown', e => {
  if (S.mode !== 'shared' || !S.ready || sheetClose) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); sheetSearch(); }
});
