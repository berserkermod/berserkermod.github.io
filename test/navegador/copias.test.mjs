// Copias de seguridad, reseteo y fotos propias (auditoría dic 2026, A-9, A-10 y A-11): que reemplazar los datos sea todo o
// nada, aunque no entre o Chrome se cierre a la mitad, y que ninguna copia tape a otra sin preguntar.
import { APP, askReset, away, browser, crash, KEPT, makeDrive, makeEnv, PATIENCE, putKept, ready, seed, sleep, SNAP, suite, visible, license } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('copias de seguridad, resetear y fotos');

const read = (t, key) => t.eval(`JSON.parse(localStorage.getItem('${key}')||'null')`);
const press = (key, sel = 'button') => `(()=>{const l=[...document.querySelectorAll('${sel}')].filter(x=>x.getClientRects().length&&x.textContent.trim()===t('${key}'));if(l.length)l.pop().click();return l.length})()`;
const fill = (n, kg = '80', reps = '8') => `(()=>{const set=(i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))};[...document.querySelectorAll('#view-routines .rt-set-row')].slice(0,${n}).forEach(x=>{const [k,p]=x.querySelectorAll('input');set(k,'${kg}');set(p,'${reps}')})})()`;
const LIVE = `Object.values((state.routineSession||{}).exercises||{}).flat().filter(s=>s.kg!==''&&s.reps!=='').length`;
const sheet = async (t) => (await t.text('.fv-modal')).replace(/\u00a0/g, ' ');
// Todo lo que es del usuario, tal cual está guardado. Afuera queda lo que la app anota sola al abrir
const HOUSE = ['bm-sync', 'bm-schema-version', 'bm-flash-once', 'bm-coach-id', 'bm-coach-bound', 'bm-last-backup', 'bm-errors', 'bm-device-id', 'bm-health-prefs', 'bm-health-sync-queue', 'bm-xfer-done', 'bm-tip-me', 'bm-tip-rest'];
const DATA = `(()=>{const o={};for(const k of Object.keys(localStorage).sort())if(k.startsWith('bm-')&&!${JSON.stringify(HOUSE)}.includes(k))o[k]=localStorage.getItem(k).replace(/"savedAt":\\d+/,'');return o})()`;
const diff = (x, y) => Object.keys({ ...x, ...y }).filter((k) => x[k] !== y[k]);
// Importar como lo hace una persona: el archivo y el botón. go: false, solo lo elige
const choose = (t, json) => t.eval(`importBackupFile(new File([${JSON.stringify(typeof json === 'string' ? json : JSON.stringify(json))}],'copia.json'))`).then(() => t.until(`!!document.querySelector('.fv-modal')||document.getElementById('flash').classList.contains('show')`));

// ── Los datos de antes y los de la copia: cada uno tiene claves que el otro no ──
const COPY = `(()=>{const s=JSON.parse(localStorage.getItem('bm-sessions'));return {app:'BERSERKERMOD',schema:1,exportedAt:'2026-12-20T15:30:00.000Z',data:{
    'bm-user':JSON.stringify({...state.user,name:'De la copia'}),'bm-sessions':JSON.stringify([{...s[0],id:1700000000000,day:'DE LA COPIA'}]),'bm-cardio':JSON.stringify([{id:1700000000001,date:'2026-12-01',sport:'running',duration:30,distance:5}]),
    'bm-bodyweight':JSON.stringify([{date:'2026-12-01',kg:81}]),'bm-coma':'{"closed":true}','bm-lang':'es','bm-terms-ok':TERMS_VERSION,'bm-rest-sound':'0'}}})()`;
const MORE = `(()=>{const put=(k,v)=>localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v));put('bm-food',[{id:5,date:todayStr(),name:'Arroz',kcal:200}]);put('bm-water',[{date:todayStr(),ml:500}]);put('bm-measures',[{date:'2026-12-01',waist:80}]);put('bm-coma',{closed:true});put('bm-theme','dark')})()`;
async function phone(n = 2, opts = {}) {
    const { p, t } = await ready(b, { env: makeEnv(), ...opts }, n); await visible(t);
    await t.eval(MORE); await t.go();
    const copy = await t.eval(COPY);
    return { p, t, copy };
}
const EMPTY_KEPT = `await new Promise((ok)=>{const r=indexedDB.deleteDatabase('bm-drafts');r.onsuccess=r.onerror=r.onblocked=()=>ok()})`;

// ── El corte en cada paso ──
// La app muere después de n escrituras (cuentan las de localStorage y las de IndexedDB): las que siguen no llegan. No
// cuenta lo que la app anota sola unos segundos después de abrir: el módulo de salud, una marca de compra y un aviso ya vistos
// again: el segundo corte, al volver a abrir. Cuántas quedan va en una cookie, que sigue aunque la app se recargue sola
const DIE = (n, again) => `${again ? 'if(/quedan=/.test(document.cookie))' : ''}{let left=${n},all=0,over=false;const dead=()=>{if(!${!!again})return left--<=0;const x=/quedan=(-?\\d+)/.exec(document.cookie);if(over||!x)return over=true;document.cookie='quedan='+(x[1]-1)+';path=/';return over=x[1]<=0},cut=(P,f,mine)=>{const o=P[f];P[f]=function(k){if(mine(this,k)){sessionStorage.setItem('ops',++all);if(dead())throw new Error('cortado')}return o.apply(this,arguments)}};
    for(const f of ['setItem','removeItem','clear'])cut(Storage.prototype,f,(x,k)=>x===localStorage&&!/^bm-(health|mp-buy|tip)/.test(k));for(const f of ['put','delete','clear'])cut(IDBObjectStore.prototype,f,()=>true);if(window.__push)cut(__push,'unsubscribe',()=>true)}`;
// Anota cada escritura de localStorage (en window.name, que sigue al recargar), para armar cómo estaba el disco después de cada una
const LOG = `{const l=[];for(const f of ['setItem','removeItem']){const o=Storage.prototype[f];Storage.prototype[f]=function(k,v){const r=o.apply(this,arguments);if(this===localStorage){l.push([k,f==='setItem'?String(v):null]);window.name=JSON.stringify(l)}return r}}}`;
const applied = (snap, log) => { const o = JSON.parse(snap); log.forEach(([k, v]) => { if (v === null) delete o[k]; else o[k] = v; }); return JSON.stringify(o); };
const NONE = { set: '0', get: `''`, '': '', from: '', to: '' };   // lo que se mira además de localStorage: cómo se prepara, cómo se lee, y qué tiene que dar antes y después
const look = (t, rest) => t.eval(`document.readyState==='complete'&&typeof state!=='undefined'?[${DATA},${rest.get}]:null`);
// Espera a que haya quedado como tiene que quedar, y que no cambie después. Devuelve '' o qué quedó distinto
const settled = async (t, want, rest = NONE, side = '') => {
    let bad = ['sin abrir'], same = 0; const from = Date.now();   // dos veces seguidas: entre una recarga y otra puede coincidir de casualidad
    for (const end = from + PATIENCE; Date.now() < end; await sleep(bad.length ? 40 : 200)) {
        const now = await Promise.race([look(t, rest).catch(() => null), sleep(1500)]);
        if (!now) { same = 0; continue; }
        bad = diff(now[0], want).concat(now[1] === rest[side] ? [] : now[1]);
        if (bad.length) same = 0; else if (++same > 1) break;
    }
    if (Date.now() - from > 12000) console.log(`    (tardó ${Math.round((Date.now() - from) / 1000)} s en quedar)`);
    return bad.join();
};
// Espera a que IndexedDB tenga lo que hace falta: la app lo escribe apenas pasa, pero no en el acto
const inKept = async (t, fn) => { for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if (fn(await t.eval(KEPT))) return; };
const finished = (l, sets) => l.some((r) => r.done && r.s && r.s.exercises.reduce((n, e) => n + e.sets.length, 0) === sets), going = async (t) => { const now = await t.eval(`localStorage.getItem('bm-routine-draft')`); return (l) => l.some((r) => r.text === now); };
// Con la app ya cerrada: ¿había empezado a reemplazar? Sí, si llegó a ponerse la marca (o, sin ningún perfil, el registro).
// Entonces tiene que quedar todo lo nuevo; si no, todo lo de antes
const began = (t) => t.eval(`await (async()=>{const m=JSON.parse(localStorage.getItem('bm-sync')||'{}');return !!(m.swap||m.ep)||!localStorage.getItem('bm-user')&&(${KEPT}).some((r)=>r.id==='swap')})()`);
// act: lo que se hace (una expresión) · from y to: cómo tiene que quedar · bare: si IndexedDB no contesta a tiempo, sigue sin
// el registro (los datos que llegan de Safari)
async function everyStep(ok, { tabs, act, before, from, to, rest = NONE, bare }) {
    const [a, z] = tabs, both = tabs.length > 1, start = async () => { for (const t of tabs) await away(t); await a.eval(EMPTY_KEPT); await a.eval(rest.set); await crash(tabs, before); };
    // Empieza con la app cargada. Si justo se estaba abriendo de nuevo no hay quién lo haga: se dice, y se prepara otra vez
    const begin = async (code) => {
        for (let i = 0; i < 5; i++) {
            if (await a.eval(`typeof state!=='undefined'&&(()=>{${code};return true})()`)) return;
            console.log('    (la app no estaba cargada: ' + await a.eval(`[location.pathname,document.readyState,(performance.getEntriesByType('navigation')[0]||{}).type,Math.round(performance.now())].join(' ')`) + ')'); await start();
        }
        throw new Error('la app no terminó de abrir');
    };
    const run = (n) => begin(`sessionStorage.removeItem('ops');${DIE(n)};window.__run=1;setTimeout(async()=>{try{await ${act}}catch{}window.__run=2},0)`);
    // Un corte en la escritura n. Con la PC muy cargada IndexedDB puede no contestar a tiempo: restaurar no empieza, y lo que
    // llega de Safari sigue sin el registro. Esa vez no sirve: se dice, y se prepara otra vez
    const cutAt = async (n, must) => {
        for (let i = 0; i < 5; i++) {
            await start(); await run(n); await a.until(`typeof __run==='undefined'||__run===2`); await away(a);
            if ((!must || await began(a)) && !(bare && await a.eval(`/"swap"/.test(localStorage.getItem('bm-sync'))&&!(${KEPT}).some((r)=>r.id==='swap')`))) return;
            console.log('    (IndexedDB no contestó a tiempo)');
        }
    };
    // Si IndexedDB no contesta a tiempo, un reseteo termina al volver a abrir: esa vez no sirve para contar
    let total = 0; const bad = [];
    for (let i = 0; i < 5 && total < 6; i++) {
        await start(); await run(1e6); await a.until(`typeof __run==='undefined'&&document.readyState==='complete'`);
        total = Number(await a.eval(`/"left"/.test(localStorage.getItem('bm-sync'))?0:sessionStorage.getItem('ops')`));
    }
    for (const t of tabs) { const x = await settled(t, to, rest, 'to'); if (x) bad.push('entero: ' + x); }
    ok(`sin cortes queda todo lo nuevo (${total} escrituras)`, !bad.length && total > 5, bad); bad.length = 0;
    const ends = { from: 0, to: 0 };
    for (let n = 0; n <= total && bad.length < 6; n++) {
        await cutAt(n);
        const side = await began(a) ? 'to' : 'from', want = side === 'to' ? to : from; ends[side]++;
        if (both) { const x = await settled(z, want, rest, side); if (x) bad.push(`paso ${n}, la otra: ${x}`); }
        await a.go(); const x = await settled(a, want, rest, side); if (x) bad.push(`paso ${n}: ${x}`);
        if (both) { const y = await settled(z, want, rest, side); if (y) bad.push(`paso ${n}, la otra después: ${y}`); }
    }
    ok(`se cierre donde se cierre, queda todo lo de antes (${ends.from}) o todo lo nuevo (${ends.to})`, !bad.length && ends.from > 0 && ends.to > 5, bad.length ? bad.slice(0, 6) : ends); bad.length = 0;
    // Quedó a la mitad y, al abrir, se vuelve a cortar mientras lo termina: en cada escritura, hasta que ya no corta
    if (!both) {
        const CUT = `/quedan=-/.test(document.cookie)`, n = Math.ceil(total / 2); let cuts = 0;
        // Hasta que se corta o, si ya no corta, hasta un segundo después de que quedó todo lo nuevo
        const over = async () => {
            let since = 0;
            for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(40)) {
                const [cut, now] = await Promise.race([Promise.all([a.eval(CUT), look(a, rest)]).catch(() => []), sleep(1500).then(() => [])]);
                if (cut) return;
                since = now && !diff(now[0], to).length && now[1] === rest.to ? since || Date.now() : 0; if (since && Date.now() - since > 1000) return;
            }
        };
        await a.cdp('Page.addScriptToEvaluateOnNewDocument', { source: DIE(0, true) });
        for (let m = 0; m < 99 && bad.length < 6; m++) {
            await cutAt(n, true); await cookie(a, 'quedan', m); await a.cdp('Page.navigate', { url: APP }); await over();
            await away(a); const cut = await a.eval(CUT); await a.eval(`document.cookie='quedan=;max-age=0;path=/'`); if (!cut) break;
            cuts++; await a.go(); const x = await settled(a, to, rest, 'to'); if (x) bad.push(`paso ${n} y ${m}: ${x}`);
        }
        ok(`si se corta de nuevo mientras lo termina, también (${cuts} casos)`, !bad.length && cuts > 5, bad.slice(0, 6)); bad.length = 0;
    }
    // El disco viene atrasado: IndexedDB tiene todo, y localStorage llegó hasta la escritura n
    for (let i = 0; i < 5; i++) {
        await start(); await begin(`window.name='[]';${LOG};window.__run=1;setTimeout(async()=>{if(await ${act})window.__run=3},0)`); await a.until(`typeof __run==='undefined'&&document.readyState==='complete'||window.__run===3`);
        if (await a.eval(`typeof __run==='undefined'`)) break; console.log('    (IndexedDB no contestó a tiempo)');
    }
    await settled(a, to, rest, 'to');
    const log = await a.eval(`JSON.parse(window.name)`);
    for (let n = 0; n < log.length && bad.length < 6; n++) { await crash(tabs, applied(before, log.slice(0, n))); for (const t of tabs) { const x = await settled(t, to, rest, 'to'); if (x) bad.push(`escritura ${n}: ${x}`); } }
    ok(`si el disco venía atrasado, queda todo lo nuevo (${log.length} casos)`, !bad.length && log.length > 5, bad.slice(0, 6));
}

// ── Resetear ──
// Lo que hace el botón después de confirmar, en cada versión
const RESET = `(typeof wipeAll==='function'?wipeAll():(localStorage.clear(),newLife().then(()=>location.reload())))`;
const DB = (fn) => `await (async()=>{const db=await new Promise((ok)=>{const r=indexedDB.open('bm-progress',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'});r.onsuccess=()=>ok(r.result)}),tx=db.transaction('photos','readwrite'),st=tx.objectStore('photos');${fn};await new Promise((ok)=>{tx.oncomplete=ok});db.close();return n})()`;
const PHOTOS = DB(`let n;st.getAllKeys().onsuccess=(e)=>{n=e.target.result.length}`), putPhotos = (n, from = 1) => DB(`const n=0;${from === 1 ? 'st.clear();' : ''}for(let i=${from};i<${from + n};i++)st.put({id:Date.now()-i*6048e5,date:new Date(Date.now()-i*6048e5).toLocaleDateString('sv'),blob:new Blob(['foto '+i],{type:'image/jpeg'})})`);
// Los avisos de este teléfono: un navegador sin ventana no los tiene. Prendidos o no, queda en una cookie. traba: ni las
// fotos ni los avisos se dejan borrar
const PUSH = `{const has=(x)=>document.cookie.includes(x+'=1');window.__push={unsubscribe:async()=>{if(has('traba'))return false;document.cookie='avisos=0;path=/';return true}};
    if(navigator.serviceWorker)navigator.serviceWorker.getRegistration=async()=>({pushManager:{getSubscription:async()=>has('avisos')?{endpoint:'https://push.prueba/abc',unsubscribe:()=>__push.unsubscribe()}:null}});
    const o=IDBObjectStore.prototype.delete;IDBObjectStore.prototype.delete=function(){if(this.name==='photos'&&has('traba'))throw new Error('no deja');return o.apply(this,arguments)}}`;
const cookie = (t, k, v) => t.eval(`document.cookie='${k}=${v};path=/'`), REST = { set: `(document.cookie='avisos=1;path=/',${putPhotos(3)})`, get: `(${PHOTOS})+' fotos, avisos '+/avisos=(.)/.exec(document.cookie)[1]`, from: '3 fotos, avisos 1', to: '0 fotos, avisos 0' };
// Un teléfono con 3 fotos y los avisos prendidos
async function used(n = 3) {
    const posts = [], env = makeEnv(), { p, t } = await ready(b, { env, onApi: (q, u) => { if (u.pathname === '/api/push/unsubscribe') posts.push(q.postData); } }, n); await visible(t);
    await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PUSH }); await t.eval(MORE); await t.eval(REST.set); await cookie(t, 'traba', 0); await t.go();
    return { p, t, posts };
}

// ── Google Drive ──
const CUR = 'berserkermod-backup.json', PREV = 'berserkermod-backup-anterior.json';
// El teléfono de alguien, conectado a esa cuenta de Google y con n entrenos propios. from: desde qué número
async function linked(drive, name, n, from) {
    const { t } = await ready(b, { env: makeEnv(), drive }, n); await visible(t); await own(t, name, n, from); return t;
}
async function own(t, name, n, from) {
    await t.eval(`localStorage.setItem('bm-user',JSON.stringify({...JSON.parse(localStorage.getItem('bm-user')),name:'${name}'}));localStorage.setItem('bm-sessions',JSON.stringify(JSON.parse(localStorage.getItem('bm-sessions')).slice(0,${n}).map((s,i)=>({...s,id:${from}+i}))))`);
    await t.go(); await t.eval(`Drive.token='de prueba';Drive.exp=Date.now()+36e5;switchTab('profile')`);
}
const toast = (t) => t.eval(`document.getElementById('flash').textContent`);
// Guarda en Drive y espera a que termine: '' si guardó sin preguntar, o lo que dice la ventana
async function toDrive(t, fn = press('dr_save', '#view-profile button')) {
    await t.eval(`document.querySelectorAll('.fv-modal').forEach(x=>x.remove());document.getElementById('flash').textContent=''`);
    return after(t, fn);
}
const after = async (t, fn) => { await t.eval(`document.getElementById('flash').textContent='';${fn}`); await t.until(`!document.querySelector('.fv-busy')&&(!!document.querySelector('.fv-modal')||document.getElementById('flash').textContent!=='')`); await sleep(50); return sheet(t); };
const who = (o) => o && JSON.parse(o.data['bm-user']).name, many = (o) => o && JSON.parse(o.data['bm-sessions']).length;

// ── Fotos y medidas propias ──
const MEASURED = `localStorage.setItem('bm-measures',JSON.stringify([{date:'2025-10-01',waist:90,arm:35},{date:'2025-11-01',waist:88.5},{date:'2025-12-01',waist:86,arm:36}]))`;
// Guarda lo que la app baja, en vez de bajarlo. FILE(i): [nombre, texto]
const CATCH = `window.__files=[];{const o=URL.createObjectURL,all={};URL.createObjectURL=(x)=>{const u=o.call(URL,x);all[u]=x;return u};HTMLAnchorElement.prototype.click=function(){__files.push([this.download,all[this.href]])}}`;
const FILE = `await (async()=>{const x=__files.pop();return x?[x[0],await x[1].text()]:null})()`;
const THUMBS = `document.querySelectorAll('#view-stats .pg-th').length`, stats = (t) => t.eval(`switchTab('home');switchTab('stats')`);
const upsell = async (t) => { const x = await t.eval(`document.getElementById('upgrade-modal').classList.contains('show')`); await t.eval('closeUpgradeModal()'); return x; };

await Promise.all([
    group('Fotos y medidas: sin Premium se ven, se bajan y se borran todas las propias', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }, 2); await visible(t); await stats(t);
        ok('sin ninguna, la invitación de siempre', await t.until(`${THUMBS}===0&&!document.querySelector('.ms-cell')&&document.getElementById('view-stats').innerText.includes(t('pg_teaser'))`));
        await t.eval(putPhotos(23)); await t.eval(MEASURED); await t.eval(CATCH); await stats(t); await t.until(`${THUMBS}===9`);
        ok('con fotos de antes, se ven sin Premium', await t.eval(`!isPremium()&&${THUMBS}===9`), await t.eval(THUMBS));
        await t.tap('Ver todas (23)').catch(() => { }); await t.until(`${THUMBS}===23`); ok('y se llega a todas', await t.eval(THUMBS) === 23, await t.eval(THUMBS));
        await t.eval(`(document.querySelectorAll('#view-stats .pg-th')[4]||{click(){}}).click()`); await t.eval(press('pg_dl')); let f = await t.eval(FILE);
        ok('se baja la que se abrió', !!f && /^progreso-\d{4}-\d\d-\d\d\.jpg$/.test(f[0]) && f[1] === 'foto 5', f);
        // La más vieja: hay que elegirla en "Después"
        await t.eval(`(document.querySelectorAll('.pg-pick')[1]||document.body).querySelector('button').click()`); await t.eval(press('pg_delete')); await t.until(`!!document.querySelector('.bm-confirm')`); const day = await t.eval(`localDateStr(new Date(Date.now()-23*6048e5)).split('-').reverse().join('/')`), asked = await t.text('.bm-confirm');
        await t.eval(`(document.querySelector('.bm-confirm .btn-danger')||{click(){}}).click()`); await t.until(`${THUMBS}===22`); ok('se borra la que se eligió, después de decir cuál, y siguen todas a la vista', asked.includes(day) && await t.eval(THUMBS) === 22 && await t.eval(PHOTOS) === 22, [asked, day, await t.eval(THUMBS)]);
        await t.tap('Descargar todas (22)').catch(() => { }); await t.until('__files.length>0'); f = await t.eval(FILE);
        ok('se bajan todas juntas', !!f && /^berserkermod-fotos-.*\.zip$/.test(f[0]) && f[1].startsWith('PK') && [1, 2, 22].every((i) => f[1].includes('foto ' + i)) && !f[1].includes('foto 23') && f[1].split('progreso-').length === 45, f && [f[0], f[1].length]);
        await upsell(t); await t.eval(`[...document.querySelectorAll('#view-stats button')].filter(x=>x.textContent.trim()===t('pg_add')).forEach(x=>x.click())`); ok('agregar una pide Premium', await upsell(t) && await t.eval(`!document.querySelector('body>input[type=file]')`));
        // Medidas
        ok('las medidas se ven, sin campos para escribir', await t.eval(`[...document.querySelectorAll('#view-stats .ms-cell')].map(x=>x.innerText.replace(/\\s+/g,' ')).join('|')`) === 'CINTURA 86 -4 cm|BRAZO 36 +1 cm' && await t.eval(`!document.querySelector('.ms-inp')`), await t.eval(`[...document.querySelectorAll('#view-stats .ms-cell')].map(x=>x.innerText).join('|')`));
        await t.eval(press('ms_save')); ok('agregar medidas también pide Premium', await upsell(t) && (await read(t, 'bm-measures')).length === 3);
        await t.tap('Ver todas (3)').catch(() => { }); const rows = () => t.eval(`[...document.querySelectorAll('.ms-row')].map(x=>x.innerText.replace(/\\s+/g,' ')).join('|')`);
        ok('y se llega a todas', await rows() === '01/12/2025 Cintura 86 · Brazo 36 ✕|01/11/2025 Cintura 88,5 ✕|01/10/2025 Cintura 90 · Brazo 35 ✕', await rows());
        await t.eval(press('ms_dl')); f = await t.eval(FILE); ok('se bajan en una planilla', !!f && /medidas.*\.csv$/.test(f[0]) && f[1].replace('\uFEFF', '') === 'Fecha;Cintura (cm);Cadera (cm);Pecho (cm);Brazo (cm);Muslo (cm)\r\n2025-10-01;90;;;35;\r\n2025-11-01;88,5;;;;\r\n2025-12-01;86;;;36;', f);
        await t.eval(`(document.querySelectorAll('.ms-row button')[1]||{click(){}}).click()`); const left = (await read(t, 'bm-measures')).map((x) => x.date); await t.eval(press('undo_btn'));
        ok('se borra una fecha, y "Deshacer" la trae', left.join() === '2025-10-01,2025-12-01' && (await read(t, 'bm-measures')).map((x) => x.date + x.waist).join() === '2025-10-0190,2025-11-0188.5,2025-12-0186', [left, await read(t, 'bm-measures')]);
        await t.eval(`state.sessions=[];saveSessions()`); await stats(t); await t.until(`${THUMBS}===9`); ok('aunque no quede ningún entreno en el historial', await t.eval(`${THUMBS}===9&&document.querySelectorAll('.ms-cell').length===2`), await t.eval(THUMBS));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Fotos y medidas: con Premium sigue igual, y al terminarse no se pierde nada', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }, 2); await visible(t); await license(t, { product: 'premium', trial: true, exp: Date.now() + 864e5 }); await stats(t); await t.eval(CATCH);
        // Elegir una foto como lo hace una persona. fails: el teléfono la acepta y a último momento no la guarda
        const add = async (fails) => {
            await t.eval(`document.getElementById('flash').textContent='';${fails ? `window.__put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){const q=__put.apply(this,arguments);q.addEventListener('success',()=>this.transaction.abort());return q};` : ''}
                await (async()=>{const c=document.createElement('canvas');c.width=30;c.height=40;c.getContext('2d').fillRect(0,0,30,40);const blob=await new Promise(r=>c.toBlob(r,'image/png')),o=HTMLInputElement.prototype.click;
                    HTMLInputElement.prototype.click=function(){const d=new DataTransfer();d.items.add(new File([blob],'f.png',{type:'image/png'}));this.files=d.files;this.dispatchEvent(new Event('change'))};
                    [...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('pg_add')).click();HTMLInputElement.prototype.click=o})()`);
            await t.until(`document.getElementById('flash').textContent!==''`); await sleep(100); if (fails) await t.eval('IDBObjectStore.prototype.put=__put'); return toast(t);
        };
        ok('se agrega una foto', /Foto guardada/.test(await add()) && await t.eval(PHOTOS) === 1);
        const said = await add(true); ok('si a último momento no entró, no dice que sí', !/Foto guardada/.test(said) && await t.eval(PHOTOS) === 1, [said, await t.eval(PHOTOS)]);
        await t.eval(`(()=>{const i=document.querySelector('.ms-inp');i.value='85,5';i.dispatchEvent(new Event('input'))})()`); await t.eval(press('ms_save')); ok('y medidas', (await read(t, 'bm-measures') || []).map((x) => x.waist).join() === '85.5', await read(t, 'bm-measures'));
        await license(t, { product: 'premium', trial: true, exp: Date.now() - 1000 }); await stats(t); await t.until(`${THUMBS}===1`);
        ok('cuando se termina, siguen a la vista', await t.eval(`!isPremium()&&${THUMBS}===1&&document.querySelector('.ms-val').textContent==='85,5'`), await t.eval(THUMBS));
        await t.eval(`(document.querySelector('.pg-th')||{click(){}}).click()`); await t.eval(press('pg_delete')); await t.until(`!!document.querySelector('.bm-confirm')`); await t.eval(`(document.querySelector('.bm-confirm .btn-danger')||{click(){}}).click()`);
        ok('y al borrar la última vuelve la invitación', await t.until(`document.getElementById('view-stats').innerText.includes(t('pg_teaser'))`) && await t.eval(PHOTOS) === 0);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Drive: dos personas con la misma cuenta', async (ok) => {
        const d = makeDrive(), ana = await linked(d, 'Ana', 3, 100), beto = await linked(d, 'Beto', 3, 200);
        ok('la primera vez guarda sin preguntar', await toDrive(ana) === '' && who(d.get(CUR)) === 'Ana' && !d.get(PREV), d.log);
        ok('y de nuevo tampoco pregunta: la de antes queda como anterior', await toDrive(ana) === '' && who(d.get(PREV)) === 'Ana', d.log);
        let n = d.log.length, text = await toDrive(beto);
        ok('con la misma cantidad pero de otra persona, pregunta antes de guardar', /¿Reemplazar la copia de Drive\?/.test(text) && d.log.length === n, [text, d.log.slice(n)]);
        ok('dice de quién es cada una, de cuándo y cuánto tiene', /actual en Drive: 👤 Ana · \d+\/\d+\/\d+.* · Entrenos: 3 .*En este teléfono: 👤 Beto · \d+\/\d+\/\d+.* · Entrenos: 3 /s.test(text) && /no están en este teléfono: 3\./.test(text), text);
        ok('la anterior no se nombra: lo suyo está en la actual', !/anterior se pierde/.test(text), text);
        await beto.eval(press('btn_cancel')); ok('"Cancelar" no guarda nada', d.log.length === n && who(d.get(CUR)) === 'Ana');
        await toDrive(beto); text = await after(beto, press('dr_more_save')); ok('"Guardar igual" guarda, y la de Ana queda como anterior', text === '' && who(d.get(CUR)) === 'Beto' && who(d.get(PREV)) === 'Ana', [text, d.log.slice(n)]);
        text = await toDrive(beto); ok('la próxima no pregunta, guarda y no pisa la de Ana: lo dice', /La copia anterior no se tocó.*: 3\..*👤 Ana/s.test(text) && who(d.get(CUR)) === 'Beto' && who(d.get(PREV)) === 'Ana', [text, who(d.get(PREV))]);
        await beto.eval(press('pg_close')); text = await toDrive(ana); ok('a Ana también le pregunta. Su copia anterior no se pierde: la tiene en el teléfono', /👤 Beto.*👤 Ana/s.test(text) && !/anterior se pierde/.test(text), text);
        const caro = await linked(d, 'Caro', 5, 300); text = await toDrive(caro);
        ok('si además se pierde la anterior, lo dice', /👤 Beto.*👤 Caro.*Copia anterior: 👤 Ana.*La copia anterior se pierde.*: 3\./s.test(text), text);
        text = await after(caro, press('dr_more_save')); ok('y si acepta, quedan la de Caro y la de Beto', text === '' && who(d.get(CUR)) === 'Caro' && who(d.get(PREV)) === 'Beto', [text, who(d.get(PREV))]);
        await toDrive(caro); text = await after(caro, press('dr_prev_swap')); ok('la anterior se puede reemplazar, si lo pide', text === '' && who(d.get(CUR)) === 'Caro' && who(d.get(PREV)) === 'Caro', [text, who(d.get(PREV))]);
        ok('sin errores en las páginas', ![ana, beto, caro].some((t) => t.errors.length), [ana, beto, caro].map((t) => t.errors));
    }),

    group('Drive: contar no alcanza, y lo borrado acá no cuenta', async (ok) => {
        const d = makeDrive(), t = await linked(d, 'Ana', 5, 100); await t.eval(`localStorage.setItem('bm-cardio',JSON.stringify([{id:900,date:'2026-12-01',sport:'running',duration:30,calories:300},{id:901,date:'2026-12-02',sport:'running',duration:30,calories:300}]))`); await t.go();
        await t.eval(`Drive.token='x';Drive.exp=Date.now()+36e5;switchTab('profile')`); await toDrive(t);
        await t.eval(`state.sessions=state.sessions.filter(s=>s.id!==101);saveSessions();state.cardioSessions=state.cardioSessions.filter(s=>s.id!==900);saveCardio()`);
        ok('un entreno y un cardio borrados acá: guarda sin preguntar', await toDrive(t) === '' && many(d.get(CUR)) === 4, [await sheet(t), many(d.get(CUR))]);
        // Tres meses después: la marca de lo borrado sigue, y la copia de entonces también
        await t.eval(`(()=>{const m=JSON.parse(localStorage.getItem('bm-sync'));for(const k in m.gone)for(const x in m.gone[k])m.gone[k][x]-=90;localStorage.setItem('bm-sync',JSON.stringify(m))})();state.sessions=state.sessions.filter(s=>s.id!==102);saveSessions()`);
        ok('tampoco tres meses después', await toDrive(t) === '' && many(d.get(CUR)) === 3 && many(d.get(PREV)) === 4, [await sheet(t), many(d.get(PREV))]);
        const old = d.get(CUR); await t.eval(`localStorage.setItem('bm-sessions',JSON.stringify(JSON.parse(localStorage.getItem('bm-sessions')).filter(s=>s.id!==103).concat([1,2,3,4,5].map(i=>({...JSON.parse(localStorage.getItem('bm-sessions'))[0],id:500+i})))))`); await t.go();
        await t.eval(`Drive.token='x';Drive.exp=Date.now()+36e5;switchTab('profile')`); let text = await toDrive(t);
        ok('con más entrenos que la copia, pero sin uno que nadie borró, pregunta', /no están en este teléfono: 1\./.test(text) && JSON.stringify(d.get(CUR)) === JSON.stringify(old), text);
        // Mientras contesta, desde otro teléfono guardan otra
        const more = JSON.parse(JSON.stringify(old)), ss = JSON.parse(more.data['bm-sessions']); more.data['bm-sessions'] = JSON.stringify(ss.concat([{ ...ss[0], id: 700 }, { ...ss[0], id: 701 }])); d.put(CUR, more); const n = d.log.length;
        text = await after(t, press('dr_more_save')); ok('si la copia cambió mientras contestaba, pregunta de nuevo', /no están en este teléfono: 3\./.test(text) && d.log.length === n, text);
        text = await after(t, press('dr_more_restore')); ok('"Restaurar la copia de Drive" lleva a la pregunta de siempre', /Restaurar backup.*Entrenos: 5 .*reemplazan todos los datos/s.test(text), text); await t.eval(press('btn_cancel'));
        // Una copia que esta versión no entiende
        d.put(CUR, { ...more, schema: 99 }); text = await toDrive(t); ok('una de una versión más nueva: pregunta y lo dice', /versión más nueva/.test(text), text);
        await after(t, press('dr_more_save')); ok('y al reemplazarla queda entera como anterior', (d.get(PREV) || {}).schema === 99 && many(d.get(CUR)) === 7, [d.get(PREV) && d.get(PREV).schema, many(d.get(CUR))]);
        d.put(PREV, old); d.put(CUR, '{"app":"BERSERKERMOD","da'); text = await toDrive(t); ok('si el archivo está cortado, la anterior no se toca', text === '' && many(d.get(CUR)) === 7 && JSON.stringify(d.get(PREV)) === JSON.stringify(old), [text, await toast(t)]);
        // Sin conexión a mitad de camino
        const cur = d.files[CUR].text; d.fail = (q) => q.startsWith('PATCH'); await toDrive(t); ok('si no se pudo guardar, no dice que sí, y la copia sigue', /No se pudo conectar/.test(await toast(t)) && d.files[CUR].text === cur, await toast(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Drive: se puede restaurar la actual o la anterior', async (ok) => {
        const d = makeDrive(), t = await linked(d, 'Ana', 3, 100), from = () => after(t, press('dr_restore', '#view-profile button'));
        await from(); ok('sin copias, lo dice', /Todavía no hay ninguna copia/.test(await toast(t)), await toast(t));
        await toDrive(t); let text = await from(); ok('con una sola, va directo', /Restaurar backup.*👤 Ana.*Entrenos: 3 /s.test(text), text); await t.eval(press('btn_cancel'));
        await t.eval(`state.sessions=state.sessions.concat({...state.sessions[0],id:50});saveSessions();state.user.name='Ana María';saveUser()`); await toDrive(t);
        text = await from(); ok('con dos, muestra las dos', /actual en Drive: 👤 Ana María · .*Entrenos: 4 .*Copia anterior: 👤 Ana · .*Entrenos: 3 /s.test(text), text);
        await t.eval(press('btn_cancel')); ok('"Cancelar" no cambia nada', (await read(t, 'bm-sessions')).length === 4 && !(await sheet(t)));
        await from(); text = await after(t, press('dr_pick_prev')); ok('al elegir la anterior, pregunta por esa', /Restaurar backup.*👤 Ana · .*Entrenos: 3 /s.test(text), text);
        await t.eval(press('imp_confirm')); ok('y es la que restaura', await t.until(`state.user&&state.user.name==='Ana'&&state.sessions.length===3`));
        await t.until(`document.readyState==='complete'`); await sleep(300); await t.eval(`Drive.token='x';Drive.exp=Date.now()+36e5;switchTab('profile')`); await from(); await after(t, press('dr_pick_cur')); await t.eval(press('imp_confirm')); ok('la actual también', await t.until(`state.user&&state.user.name==='Ana María'&&state.sessions.length===4`));
        await sleep(300); await t.eval(`Drive.token='x';Drive.exp=Date.now()+36e5;switchTab('profile')`); d.put(CUR, 'esto no es una copia'); text = await from(); ok('si la actual está dañada, lo dice y se puede usar la anterior', /no es un backup válido.*Copia anterior: 👤 Ana · /s.test(text) && /Restaurar backup.*👤 Ana · /s.test(await after(t, press('dr_pick_prev'))), text);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: la pregunta enumera lo que se pierde y ofrece una copia', async (ok) => {
        const { t } = await used(); await t.eval(`switchTab('routines')`); await t.eval(fill(3)); await license(t, { product: 'premium', code: 'BMOD-ABCD-1234' }, `switchTab('profile')`);
        const before = await t.eval(DATA), rest = await t.eval(REST.get), told = async () => { await askReset(t, false); return sheet(t); }, shut = () => t.eval(press('btn_cancel'));
        let text = await told();
        ok('dice cuántos entrenos, cardio, comidas y fotos', /Entrenos: 3 · Cardio: 0 · Comidas: 1 · Fotos: 3/.test(text), text);
        ok('que las fotos no van en la copia', /fotos no entran en la copia/i.test(text), text); ok('que hay un entreno en curso', /entreno en curso/.test(text), text);
        ok('que se va el Premium, con el código para volver a activarlo', /Premium/.test(text) && text.includes('BMOD-ABCD-1234'), text);
        ok('y qué no se borra: la copia de Drive y lo que ya tiene el coach', /No se borran tu copia de Google Drive.*tu coach/s.test(text), text);
        await t.eval(`window.__copy=null;URL.createObjectURL=(x)=>{__copy=x;return 'blob:prueba'}`); await t.tap('Descargar una copia'); await t.until('!!__copy');
        const j = await t.eval(`__copy?JSON.parse(await __copy.text()):null`); ok('la copia lleva todo, con el entreno en curso como terminado, y el código', !!j && JSON.parse(j.data['bm-sessions']).length === 4 && !!j.data['bm-food'] && j.license.code === 'BMOD-ABCD-1234', j && Object.keys(j.data));
        await shut(); ok('"Cancelar" no cambia nada', diff(before, await t.eval(DATA)).length === 0 && await t.eval(REST.get) === rest && !(await sheet(t)), diff(before, await t.eval(DATA)));
        await license(t, { product: 'premium', trial: true, exp: Date.now() + 864e5 }); text = await told(); ok('con la prueba gratis, que se termina', /Se termina tu prueba gratis de Premium/.test(text) && !/código/.test(text), text); await shut();
        await license(t, { product: 'premium_play', exp: Date.now() + 864e5 }); text = await told(); ok('con una suscripción de Google Play, que sigue activa y vuelve sola', /suscripción de Google Play sigue activa y vuelve sola al abrir la app.*Restaurar compra/.test(text), text); await shut();
        await license(t, { product: 'coach', code: 'BMOD-ABCD-1234' }, `localStorage.setItem('bm-coach-bound',getCoachId())`); text = await told(); ok('si es coach, que el panel vuelve con su código', /panel vuelve cuando actives de nuevo tu código/.test(text) && /desactiva el Coach/.test(text), text); await shut();
        await license(t, { product: 'coach', trial: true, exp: Date.now() + 864e5 }, `localStorage.removeItem('bm-coach-bound')`); text = await told(); ok('y con la prueba de Coach, que solo vuelve con la copia', /panel solo vuelve si restaurás la copia/.test(text), text); await shut();
        await t.eval(`putLicense(null,[],0);localStorage.setItem('bm-coach-outbox',JSON.stringify([{token:'x',payload:{date:'2026-01-01'}}]))`); text = await told(); ok('sin Premium no lo nombra; y avisa si algo no le llegó al coach', !/👑|alumnos/.test(text) && /todavía no le llegaron a tu coach/.test(text), text); await shut();
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: borra también las fotos, lo de IndexedDB y los avisos', async (ok) => {
        const { t, posts } = await used(); await t.eval(`switchTab('routines')`); await t.eval(fill(2)); await t.eval('finishRoutineSession()'); await t.eval(`closeShareModal();switchTab('routines')`); await t.eval(fill(2)); await t.eval(`sessionStorage.setItem('bm-xfer-live','x');localStorage.setItem('otra','x')`); const live = await going(t); await inKept(t, (l) => finished(l, 2) && live(l));
        const old = await t.eval(SNAP); await askReset(t); const x = await settled(t, {}, REST, 'to'); ok('no queda ningún dato, ni fotos, ni avisos', x === '', x);
        ok('el servidor se entera de que no hay que avisar más', posts.length === 1 && posts[0].includes('push.prueba/abc'), posts);
        const k = await t.eval(KEPT); ok('ni en IndexedDB ni en la pestaña', k.every((r) => r.id === 'swap' && !r.old && !Object.keys(r.put).length) && await t.eval(`sessionStorage.length===0&&localStorage.getItem('otra')===null`), k);
        ok('y la app abre como nueva, sin avisar nada', await t.eval(`document.getElementById('onboarding').style.display!=='none'`) && !(await sheet(t)), await sheet(t));
        await crash(t, old); const y = await settled(t, {}, REST, 'to'); ok('si el disco venía atrasado, tampoco vuelve nada', y === '', y);
        // Otra persona empieza de cero y saca una foto. Aunque se corte, esa foto no se toca
        await t.eval(seed(1)); await t.eval(putPhotos(1, 0)); await t.go(); await sleep(300); ok('lo que se anota después queda', (await read(t, 'bm-sessions')).length === 1 && await t.eval(PHOTOS) === 1);
        await crash(t, old); await t.until(`!state.user`); await sleep(300); ok('y una foto nueva no se borra nunca sola', await t.eval(PHOTOS) === 1 && await read(t, 'bm-user') === null, await t.eval(PHOTOS));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: si algo no se pudo borrar, lo dice', async (ok) => {
        const { t } = await used(); await cookie(t, 'traba', 1); await askReset(t); await t.until(`!state.user&&/menos tus fotos/.test((document.querySelector('.fv-modal')||{}).innerText||'')`);
        const text = await sheet(t); ok('las fotos y los avisos', /menos tus fotos de progreso/.test(text) && /no se pudieron cancelar los avisos/.test(text), text); ok('y el resto se borró', diff(await t.eval(DATA), {}).length === 0, diff(await t.eval(DATA), {}));
        await cookie(t, 'traba', 0); await t.go(); const x = await settled(t, {}, REST, 'to'); ok('al abrir de nuevo se completa, sin decir nada', x === '' && !(await sheet(t)), [x, await sheet(t)]);
        // Con otro perfil ya no se borra nada solo
        await t.eval(REST.set); await t.eval(seed(1)); await cookie(t, 'traba', 1); await t.go(); await askReset(t); await t.until(`!state.user&&!!document.querySelector('.fv-modal')`); await t.eval(seed(2)); await cookie(t, 'traba', 0); await t.go(); await sleep(400);
        ok('si ya hay otro perfil, no se borra nada solo', await t.eval(PHOTOS) === 3 && (await read(t, 'bm-sessions')).length === 2, await t.eval(PHOTOS));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: un corte en cada paso', async (ok) => {
        const { t } = await used(); await t.eval(`switchTab('routines')`); await t.eval(fill(3)); await sleep(100);
        await everyStep(ok, { tabs: [t], act: RESET, before: await t.eval(SNAP), from: await t.eval(DATA), to: {}, rest: REST });
    }),

    group('Resetear: se cortó, se terminó al abrir, y el disco venía atrasado', async (ok) => {
        const { t } = await used(), before = await t.eval(SNAP);
        // Se corta con todo borrado, sin llegar a anotar que terminó, ni a las fotos y los avisos: eso se hace al abrir
        await t.eval(`swapDone=wipeRest=()=>Promise.reject(new Error('cortado'));window.__run=1;setTimeout(()=>{wipeAll().catch(()=>{}).then(()=>{window.__run=2})},0)`); await t.until(`typeof __run==='undefined'||__run===2`);
        ok('faltaban las fotos y los avisos', await t.eval(REST.get) === REST.from, await t.eval(REST.get));
        await t.go(); let x = await settled(t, {}, REST, 'to'); ok('al abrir se termina', x === '', x);
        await t.until(`(${KEPT.replace(/^await /, 'await ')}).every((r)=>r.done)`); await crash(t, before); x = await settled(t, {}, REST, 'to');
        ok('y si vuelve lo de antes, se borra otra vez: no queda sin las fotos', x === '', x);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: un corte en cada paso, con la app abierta en dos lados', async (ok) => {
        const { p, t } = await used(), z = await p.tab(); await visible(z); await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PUSH }); await z.go();
        await everyStep(ok, { tabs: [t, z], act: RESET, before: await t.eval(SNAP), from: await t.eval(DATA), to: {}, rest: REST });
    }),

    group('Restaurar: una copia que no sirve no toca nada, y se dice por qué', async (ok) => {
        const { t, copy } = await phone(), before = await t.eval(DATA), d = copy.data, ss = JSON.parse(d['bm-sessions']);
        const but = (k, v) => ({ ...copy, data: { ...d, [k]: v } });
        const cases = [
            ['un archivo que no es JSON', 'hola', /no es un backup/], ['el JSON de otra cosa', { a: 1 }, /no es un backup/], ['la copia cortada', JSON.stringify(copy).slice(0, -40), /no es un backup/],
            ['los entrenos no son una lista', but('bm-sessions', '{"0":{}}'), /dañada/], ['los entrenos cortados', but('bm-sessions', d['bm-sessions'].slice(0, -9)), /dañada/],
            ['un entreno sin su lista de ejercicios', but('bm-sessions', JSON.stringify([{ ...ss[0], exercises: 'x' }])), /dañada/], ['un ejercicio sin sus series', but('bm-sessions', JSON.stringify([{ ...ss[0], exercises: [{ exercise: 'Remo' }] }])), /dañada/],
            ['un entreno vacío', but('bm-sessions', '[null]'), /dañada/], ['el cardio no es una lista', but('bm-cardio', '"x"'), /dañada/], ['el perfil es una lista', but('bm-user', '[]'), /dañada/],
            ['las medidas no son una lista', but('bm-measures', '{}'), /dañada/], ['una lista sin pasar a texto', but('bm-food', [1]), /dañada/], ['la de antes de mayo, con los entrenos mal', { user: { name: 'x' }, sessions: { a: 1 } }, /dañada/],
            ['una versión más nueva', { ...copy, schema: 2 }, /más nueva/]];
        const bad = [];
        for (const [what, json, why] of cases) {
            await choose(t, json); const text = await sheet(t);
            if (!why.test(text)) bad.push(what + ': no dice por qué'); if (await t.eval(`[...document.querySelectorAll('.fv-modal button')].some(x=>x.textContent===t('imp_confirm'))`)) bad.push(what + ': ofrece restaurarla');
            await t.eval(press('pg_close')); await sleep(30); if (await t.eval(`!!document.querySelector('.fv-modal')`)) bad.push(what + ': no se cierra');
        }
        ok(`las ${cases.length} se rechazan y dicen el motivo`, !bad.length, bad);
        ok('y no cambia ni un dato', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        ok('llamada directamente (sin pantalla) también las rechaza', /dañada/.test(await t.eval(`await applyBackup(parseBackup(${JSON.stringify(cases[3][1])}))`)) && diff(before, await t.eval(DATA)).length === 0);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: pregunta, avisa del entreno en curso y ofrece una copia de lo de ahora', async (ok) => {
        const { t, copy } = await phone(); await t.eval(`switchTab('routines')`); await t.eval(fill(3)); const before = await t.eval(DATA), n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(`window.__copy=null;URL.createObjectURL=(x)=>{__copy=x;return 'blob:prueba'}`);
        await choose(t, { ...copy, license: { code: 'BMOD-ABCD-1234' } }); const text = await sheet(t);
        ok('dice de quién es, de cuándo y cuánto tiene', text.includes('De la copia') && /20\/12\/26/.test(text) && /Entrenos: 1 · Cardio: 1 · Comidas: 0/.test(text), text);
        ok('avisa que hay un entreno en curso', /entreno en curso/.test(text), text);
        await t.tap('Descargar una copia de lo de ahora'); await t.until('!!__copy');
        const now = await t.eval(`__copy?JSON.parse(await __copy.text()):null`), ss = now ? JSON.parse(now.data['bm-sessions']) : [];
        ok('la copia que baja lo tiene como terminado, y todo lo demás', ss.length === n0 + 1 && ss[0].exercises[0].sets.length === 3 && JSON.parse(now.data['bm-user']).name === 'Prueba' && !!now.data['bm-food'], ss.length);
        ok('y la ventana dice que se bajó', /Backup descargado/.test(await sheet(t)), await sheet(t));
        ok('bajarla no cambia nada', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        await t.eval(press('btn_cancel')); ok('"Cancelar" tampoco', !(await sheet(t)) && diff(before, await t.eval(DATA)).length === 0);
        await choose(t, copy); await t.eval(press('imp_confirm')); const { 'bm-user': u } = copy.data;
        ok('al restaurar queda lo de la copia, y nada en curso', await settled(t, copy.data) === '' && (await read(t, 'bm-user')).name === JSON.parse(u).name && await t.eval(LIVE) === 0, [await settled(t, copy.data), await t.eval(LIVE)]);
        await t.go(); ok('al abrir de nuevo, igual', await settled(t, copy.data) === '' && await t.eval(LIVE) === 0, await settled(t, copy.data));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: con un cardio en curso también avisa, y las copias viejas entran', async (ok) => {
        const { t, copy } = await phone(); await t.eval(`switchTab('cardio');state.cardioSport='running';startCardioTimer()`).catch(() => { }); await t.eval(`localStorage.setItem('bm-cardio-run',JSON.stringify({sid:7,sport:'running',level:1,running:true,start:Date.now()-6e5,timer:0,savedAt:Date.now()}))`); await t.go();
        await choose(t, copy); ok('avisa que hay un cardio en curso', /cardio en curso/.test(await sheet(t)), await sheet(t));
        await t.eval(press('imp_confirm')); ok('y al restaurar no sigue', await settled(t, copy.data) === '', await settled(t, copy.data));
        // La de antes de mayo: { user, sessions, cardio }
        const user = JSON.parse(copy.data['bm-user']), sessions = JSON.parse(copy.data['bm-sessions']);
        await choose(t, { user: { ...user, name: 'Vieja' }, sessions, cardio: [] }); await t.eval(press('imp_confirm')); await t.until(`state.user&&state.user.name==='Vieja'`);
        ok('la de antes de mayo entra, y se vuelven a mirar los pesos sin coma', (await read(t, 'bm-sessions')).length === 1 && (await read(t, 'bm-user')).name === 'Vieja' && (await read(t, 'bm-coma') || {}).dot === true && await read(t, 'bm-bodyweight') === null, await read(t, 'bm-coma'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: si no entra, no cambia nada y lo dice', async (ok) => {
        const { t, copy } = await phone(), FULL = (leave) => `(()=>{let s='';const add=(n)=>{try{localStorage.setItem('relleno',s+'x'.repeat(n));s+='x'.repeat(n);return true}catch{return false}};for(let n=4e6;n>=1;n=Math.floor(n/2))add(n);while(add(1));if(${leave})localStorage.setItem('relleno',s.slice(${leave}))})()`;
        await t.eval(FULL(2000)); const before = await t.eval(DATA), s = JSON.parse(copy.data['bm-sessions'])[0];
        const big = { ...copy, data: { ...copy.data, 'bm-sessions': JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ ...s, id: s.id + i }))) } };
        await choose(t, big); await t.eval(press('imp_confirm')); await t.until(`/no entra/.test((document.querySelector('.fv-modal')||{}).innerText||'')`);
        ok('dice que no entra y que siguen los datos de antes', /no entra/.test(await sheet(t)) && /siguen los datos de antes/.test(await sheet(t)), await sheet(t));
        ok('y es verdad: no cambió ninguno', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        await t.eval(press('pg_close')); await t.go(); ok('tampoco al abrir de nuevo', diff(before, await t.eval(DATA)).length === 0 && !(await sheet(t)), await sheet(t));
        ok('ni queda nada esperando', !(await t.eval(KEPT)).some((r) => r.id === 'swap'), (await t.eval(KEPT)).map((r) => r.id));
        // Sin lugar ni para una letra, una que sí entra se restaura igual
        await t.eval(`localStorage.removeItem('bm-sync')`); await t.eval(FULL(0)); await choose(t, copy); await t.eval(press('imp_confirm'));
        ok('con el teléfono lleno, una copia que entra se restaura', await settled(t, copy.data) === '', await settled(t, copy.data));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: un corte en cada paso', async (ok) => {
        const { t, copy } = await phone(); await t.eval(`switchTab('routines')`); await t.eval(fill(3)); await sleep(100);
        await everyStep(ok, { tabs: [t], act: `applyBackup(parseBackup(${JSON.stringify(copy)}))`, before: await t.eval(SNAP), from: await t.eval(DATA), to: copy.data });
    }),

    group('Restaurar: un corte en cada paso, con la app abierta en dos lados', async (ok) => {
        const { p, t, copy } = await phone(), z = await p.tab(); await visible(z); await z.go();
        await everyStep(ok, { tabs: [t, z], act: `applyBackup(parseBackup(${JSON.stringify(copy)}))`, before: await t.eval(SNAP), from: await t.eval(DATA), to: copy.data });
    }),

    group('Restaurar: otra copia se abre justo en ese momento', async (ok) => {
        const { p, t, copy } = await phone(), z = await p.tab(); await visible(z);
        await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const o=IDBObjectStore.prototype.getAll;IDBObjectStore.prototype.getAll=function(){const r=o.apply(this,arguments);r.addEventListener('success',()=>{window.__read=1});return r}}` });
        // Se frena con lo nuevo y lo de antes ya en IndexedDB, antes de la primera escritura. Cuando sigue, se corta a la mitad
        await t.eval(`(()=>{const o=soon;let n=0;soon=async(p,ms)=>{const r=await o(p,ms);if(++n===2)await new Promise((ok)=>{window.__on=ok});return r}})()`);
        await t.eval(`${DIE(6)};window.__run=1;setTimeout(async()=>{try{await applyBackup(parseBackup(${JSON.stringify(copy)}))}catch{}window.__run=2},0)`);
        await t.until('!!window.__on'); await z.go(); await z.until('window.__read===1'); await sleep(900);
        ok('la otra no dice que no se restauró', !(await sheet(z)), await sheet(z));
        ok('ni borra lo que hace falta para terminar', (await z.eval(KEPT)).some((r) => r.id === 'swap' && !r.done), (await z.eval(KEPT)).map((r) => r.id));
        await t.eval('__on()'); await t.until(`typeof __run==='undefined'||__run===2`); await t.go(); const x = [await settled(t, copy.data), await settled(z, copy.data)];
        ok('y si esta se corta a la mitad, queda todo lo de la copia', !x.join(''), x);
        ok('sin errores en la otra', z.errors.length === 0, z.errors);
    }),

    group('Restaurar: se cortó, y la que se está abriendo todavía no ve lo que llegó a escribir', async (ok) => {
        const { p, t, copy } = await phone(), z = await p.tab(), old = await t.eval(SNAP); await visible(z);
        await t.eval(`${DIE(6)};window.__run=1;setTimeout(async()=>{try{await applyBackup(parseBackup(${JSON.stringify(copy)}))}catch{}window.__run=2},0)`); await t.until(`typeof __run==='undefined'||__run===2`); await away(t);
        // Lo que escribe una copia tarda un instante en verse en otra: esta abre con lo de antes, y se entera después de leer IndexedDB
        await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if(!sessionStorage.getItem('__late')){sessionStorage.setItem('__late',1);const old=${old},o=Storage.prototype.getItem,g=IDBObjectStore.prototype.get;let late=true;
            Storage.prototype.getItem=function(k){return late&&this===localStorage?(k in old?old[k]:null):o.apply(this,arguments)};
            IDBObjectStore.prototype.get=function(k){const r=g.apply(this,arguments);if(k==='swap')r.addEventListener('success',()=>setTimeout(()=>{late=false;dispatchEvent(new StorageEvent('storage',{key:'bm-sync'}))},300));return r}}` });
        await z.go(); let x = await settled(z, copy.data); ok('no borra lo que hace falta: lo termina', x === '', x);
        await t.go(); x = await settled(t, copy.data); ok('y al volver a abrir la que se cortó, también está todo', x === '', x);
        ok('sin errores en la otra', z.errors.length === 0, z.errors);
    }),

    group('Restaurar: IndexedDB dejó de contestar justo al abrir', async (ok) => {
        const { t, copy } = await phone(); await t.eval(putKept([{ id: 'swap', ep: 0, done: Date.now(), put: {}, stay: [] }]));
        // La segunda lectura no termina nunca. Los topes de la app, más cortos para no esperarlos
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if(!sessionStorage.getItem('__mute')){sessionStorage.setItem('__mute',1);const o=IDBDatabase.prototype.transaction,s=window.setTimeout;let n=0;window.setTimeout=(f,ms,...x)=>s(f,ms>=8000?ms/40:ms,...x);
            IDBDatabase.prototype.transaction=function(l,mode){const x=o.apply(this,arguments);if(x.db.name==='bm-drafts'&&mode==='readonly'&&++n===2){window.__mute=1;Object.defineProperty(x,'oncomplete',{set(){}})}return x}}` });
        await t.go(); ok('se abrió con la lectura trabada', await t.until('window.__mute===1'));
        await t.eval(`setTimeout(()=>{applyBackup(parseBackup(${JSON.stringify(copy)}))},0)`); const x = await settled(t, copy.data); ok('igual se puede restaurar', x === '', x);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: si IndexedDB no contesta, no empieza', async (ok) => {
        const { t, copy } = await phone(), was = await t.eval(DATA), act = `applyBackup(parseBackup(${JSON.stringify(copy)}))`;
        // abrir: no abre nunca · escribir: escribe y no contesta (en las dos, los topes de la app más cortos) · no: no hay, como
        // en algunas ventanas privadas
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const o=IDBFactory.prototype.open,x=IDBDatabase.prototype.transaction,s=window.setTimeout,is=(m)=>document.cookie.includes('guarda='+m);if(is('abrir')||is('escribir'))window.setTimeout=(f,ms,...a)=>s(f,ms>=2000&&ms<=30000?ms/40:ms,...a);
            IDBFactory.prototype.open=function(n){if(n==='bm-drafts'&&is('abrir'))return {};if(n==='bm-drafts'&&is('no'))throw new Error('no hay');return o.apply(this,arguments)};
            IDBDatabase.prototype.transaction=function(l,mode){const r=x.apply(this,arguments);if(this.name==='bm-drafts'&&mode==='readwrite'&&is('escribir'))Object.defineProperty(r,'oncomplete',{set(){}});return r}}` });
        for (const mode of ['abrir', 'escribir']) {
            await cookie(t, 'guarda', mode); await t.go(); const said = await t.eval(`await ${act}||''`), now = await t.eval(DATA);
            ok(`si no contesta al ${mode}, queda todo lo de antes, y lo dice`, said === await t.eval(`t('imp_fail')`) && !diff(was, now).length, [said, diff(was, now)]);
        }
        const left = await t.until(`!(${KEPT}).some((r)=>r.id==='swap')`); await cookie(t, 'guarda', ''); await t.go(); await sleep(1000);
        ok('y al abrir de nuevo no queda nada pendiente', left && !diff(was, await t.eval(DATA)).length && !(await sheet(t)), await sheet(t));
        await cookie(t, 'guarda', 'no'); await t.go(); await t.eval(`setTimeout(()=>{${act}},0)`); const x = await settled(t, copy.data); ok('donde no existe, se restaura igual', x === '', x);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Restaurar: la que lo hacía se cerró a la mitad y Chrome no le da el turno a la otra', async (ok) => {
        const { p, t, copy } = await phone(), z = await p.tab(); await visible(z);
        // A veces (medido en Chrome 159) la que espera en la fila no recibe el turno nunca, aunque ya no lo tenga nadie. Acá, siempre
        await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const o=LockManager.prototype.request;LockManager.prototype.request=function(n,x){return x&&x.ifAvailable?o.apply(this,arguments):this.query().then((q)=>q.held.some((l)=>l.name===n)?new Promise(()=>{}):o.apply(this,arguments))}}` }); await z.go();
        // Se corta a la mitad de las escrituras, y sigue con el turno hasta que se cierra
        await t.eval(`(()=>{const o=swapTurn;swapTurn=(fn)=>o(async(l)=>{await fn(l);return new Promise(()=>{})})})();${DIE(6)};setTimeout(()=>{applyBackup(parseBackup(${JSON.stringify(copy)}))},0)`);
        ok('la otra espera', await z.until('_swapping'));
        await away(t); let x = await settled(z, copy.data); ok('cuando se cierra, la otra lo termina', x === '', x);
        await t.go(); x = await settled(t, copy.data); ok('y al volver a abrir, también está todo', x === '', x);
        ok('sin errores en la otra', z.errors.length === 0, z.errors);
    }),

    group('Restaurar: un corte en cada paso de una que no entra', async (ok) => {
        // Un dato de la copia que este teléfono no acepta, tampoco al abrir de nuevo
        const { t, copy } = await phone(), before = await t.eval(SNAP), from = await t.eval(DATA), big = { ...copy, data: { ...copy.data, 'bm-routines': '[{"name":"NO ENTRA"}]' } };
        const NO = `{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&String(v).includes('NO ENTRA'))throw new DOMException('lleno','QuotaExceededError');return o.apply(this,arguments)}}`;
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: NO });
        const start = async () => { await away(t); await t.eval(EMPTY_KEPT); await crash(t, before); };
        const run = (n) => t.eval(`sessionStorage.removeItem('ops');${DIE(n)};window.__run=1;setTimeout(async()=>{try{window.__no=await applyBackup(parseBackup(${JSON.stringify(big)}))}catch{}window.__run=2},0)`);
        await start(); await run(1e6); await t.until('window.__run===2'); const total = Number(await t.eval(`sessionStorage.getItem('ops')`)), bad = [];
        ok(`sin cortes, queda lo de antes (${total} escrituras)`, await settled(t, from) === '' && total > 10, await settled(t, from));
        for (let n = 0; n <= total; n++) { await start(); await run(n); await t.until('window.__run===2'); await t.go(); const x = await settled(t, from); if (x) bad.push(`paso ${n}: ${x}`); }
        ok('se cierre donde se cierre, queda todo lo de antes', !bad.length, bad.slice(0, 6));
        await start(); await run(4); await t.until('window.__run===2'); await t.go(); ok('y si se cerró a la mitad, al abrir dice qué pasó', await t.until(`/no entra/.test((document.querySelector('.fv-modal')||{}).innerText||'')`), await sheet(t));
    }),

    group('Restaurar: lo que se hizo después no se pierde aunque el disco venga atrasado', async (ok) => {
        const { t, copy } = await phone(), before = await t.eval(SNAP), act = `applyBackup(parseBackup(${JSON.stringify(copy)}))`;
        await t.eval(`window.__run=1;setTimeout(()=>{${act}},0)`); await t.until(`typeof __run==='undefined'`); await settled(t, copy.data);
        await t.eval(`switchTab('routines')`); await t.eval(fill(4)); await t.eval('finishRoutineSession()'); await t.eval(`closeShareModal();switchTab('routines')`); await t.eval(fill(2, '50', '5')); const live = await going(t); await inKept(t, (l) => finished(l, 4) && live(l));
        await crash(t, before); await t.until(`state.user&&state.user.name==='De la copia'&&state.sessions.length===2&&${LIVE}===2`); const ss = await read(t, 'bm-sessions');
        ok('vuelve la copia restaurada, con el entreno que terminó y el que estaba haciendo', (await read(t, 'bm-user')).name === 'De la copia' && ss.length === 2 && ss[1].day === 'DE LA COPIA' && await t.eval(LIVE) === 2, [ss.length, await t.eval(LIVE)]);
        // Corregirlo el mismo día también llega a la red del entreno terminado
        await t.eval('state.sessions[0].exercises[0].sets[0].kg=91;saveSessions()'); await inKept(t, (l) => l.some((r) => r.done && r.s && r.s.exercises[0].sets[0].kg === 91)); await crash(t, before); await t.until(`state.user&&state.user.name==='De la copia'&&state.sessions.length===2`);
        ok('corregido después de restaurar, vuelve corregido', (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg === 91, (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg);
        // Un día después ya no hace falta
        const DAY = 864e5, l = (await t.eval(KEPT)).filter((r) => r.id === 'swap'); ok('la red de la restauración no guarda lo de antes', l.length === 1 && !l[0].old, l.map((r) => Object.keys(r)));
        await t.eval(putKept(l.map((r) => ({ ...r, done: r.done - DAY - 6e4 })))); await t.go(); ok('y se borra al abrir un día después', await t.until(`!(${KEPT}).some((r)=>r.id==='swap')`));
        ok('con los datos igual', (await read(t, 'bm-sessions')).length === 2 && await t.eval(LIVE) === 2);
        // Una restauración que nunca empezó, y después se siguió usando la app: no puede hacerse sola más tarde
        await t.eval(putKept([{ id: 'swap', ep: Date.now() + 1000, put: { 'bm-user': '{"name":"Tarde"}' }, stay: [], old: {} }])); await t.go(); await sleep(300);
        ok('una que no llegó a empezar no se hace sola después', (await read(t, 'bm-user')).name === 'De la copia' && (await read(t, 'bm-sessions')).length === 2 && await t.until(`/no se llegó a restaurar/.test((document.querySelector('.fv-modal')||{}).innerText||'')`), await sheet(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Los datos que llegan de Safari: también todo o nada', async (ok) => {
        const { p, t, copy } = await phone(); await t.eval('localStorage.clear()'); await t.eval(EMPTY_KEPT); await t.go(); void p;
        const put = { ...copy.data }; await t.until('!state.user');
        await everyStep(ok, { bare: true, tabs: [t], act: `applyTransfer(${JSON.stringify(copy)},'code')`, before: await t.eval(SNAP), from: await t.eval(DATA), to: put });
    })
]);

await b.close();
end();
