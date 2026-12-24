// Copias de seguridad, reseteo y fotos propias (auditoría dic 2026, A-9, A-10 y A-11): que reemplazar los datos sea todo o
// nada, aunque no entre o Chrome se cierre a la mitad, y que ninguna copia tape a otra sin preguntar.
import { APP, browser, crash, KEPT, makeEnv, putKept, ready, sleep, SNAP, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('copias de seguridad, resetear y fotos');

const read = (t, key) => t.eval(`JSON.parse(localStorage.getItem('${key}')||'null')`);
const press = (key, sel = 'button') => `(()=>{const l=[...document.querySelectorAll('${sel}')].filter(x=>x.getClientRects().length&&x.textContent.trim()===t('${key}'));if(l.length)l.pop().click();return l.length})()`;
const fill = (n, kg = '80', reps = '8') => `(()=>{const set=(i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))};[...document.querySelectorAll('#view-routines .rt-set-row')].slice(0,${n}).forEach(x=>{const [k,p]=x.querySelectorAll('input');set(k,'${kg}');set(p,'${reps}')})})()`;
const LIVE = `Object.values((state.routineSession||{}).exercises||{}).flat().filter(s=>s.kg!==''&&s.reps!=='').length`;
const sheet = (t) => t.text('.fv-modal');
// Todo lo que es del usuario, tal cual está guardado. Afuera queda lo que la app anota sola al abrir
const HOUSE = ['bm-sync', 'bm-schema-version', 'bm-flash-once', 'bm-coach-id', 'bm-coach-bound', 'bm-last-backup', 'bm-errors', 'bm-device-id', 'bm-health-prefs', 'bm-health-sync-queue', 'bm-xfer-done'];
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
const away = async (t) => { await t.cdp('Page.navigate', { url: APP.replace(/[^/]*$/, 'sw.js') }); await t.until(`location.pathname.endsWith('sw.js')`); };

// ── El corte en cada paso ──
// La app muere después de n escrituras (cuentan las de localStorage y las de IndexedDB): las que siguen no llegan
const DIE = (n) => `{let left=${n},all=0;const cut=(P,f,mine)=>{const o=P[f];P[f]=function(){if(mine(this)){sessionStorage.setItem('ops',++all);if(left--<=0)throw new Error('cortado')}return o.apply(this,arguments)}};
    for(const f of ['setItem','removeItem','clear'])cut(Storage.prototype,f,(x)=>x===localStorage);for(const f of ['put','delete','clear'])cut(IDBObjectStore.prototype,f,()=>true)}`;
// Anota cada escritura de localStorage, para poder armar cómo estaba el disco después de cada una
const LOG = `{for(const f of ['setItem','removeItem']){const o=Storage.prototype[f];Storage.prototype[f]=function(k,v){const r=o.apply(this,arguments);if(this===localStorage){const l=JSON.parse(sessionStorage.getItem('log')||'[]');l.push([k,f==='setItem'?String(v):null]);sessionStorage.setItem('log',JSON.stringify(l))}return r}}}`;
const applied = (snap, log) => { const o = JSON.parse(snap); log.forEach(([k, v]) => { if (v === null) delete o[k]; else o[k] = v; }); return JSON.stringify(o); };
const PATIENCE = Number(process.env.BM_ESPERA) || 12000;   // contra una versión sin el arreglo, espera menos: BM_ESPERA=2500
// Espera a que haya quedado como tiene que quedar, y que no cambie después. Devuelve '' o qué quedó distinto
const settled = async (t, want) => {
    let bad = ['sin abrir'];
    for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(40)) {
        const now = await Promise.race([t.eval(`document.readyState==='complete'&&typeof state!=='undefined'?${DATA}:null`).catch(() => null), sleep(1500)]);
        if (now && !(bad = diff(now, want)).length) break;
    }
    if (!bad.length) { await sleep(200); bad = diff(await t.eval(DATA).catch(() => ({})), want); }
    return bad.join();
};
// act: lo que se hace (una expresión) · from y to: cómo tiene que quedar. first: hasta qué paso queda lo de antes
async function everyStep(ok, { tabs, act, before, from, to, first = 1 }) {
    const [a, z] = tabs, both = tabs.length > 1, start = async () => { for (const t of tabs) await away(t); await a.eval(EMPTY_KEPT); await crash(tabs, before); };
    const run = (n) => a.eval(`sessionStorage.removeItem('ops');${DIE(n)};window.__run=1;setTimeout(async()=>{try{await ${act}}catch{}window.__run=2},0)`);
    await start(); await run(1e6); await a.until(`typeof __run==='undefined'&&document.readyState==='complete'`);
    const total = Number(await a.eval(`sessionStorage.getItem('ops')`)), bad = [];
    for (const t of tabs) { const x = await settled(t, to); if (x) bad.push('entero: ' + x); }
    ok(`sin cortes queda todo lo nuevo (${total} escrituras)`, !bad.length && total > 5, bad); bad.length = 0;
    for (let n = 0; n <= total; n++) {
        await start(); await run(n); await a.until(`typeof __run==='undefined'||__run===2`);
        const want = n <= first ? from : to;
        if (both) { await away(a); const x = await settled(z, want); if (x) bad.push(`paso ${n}, la otra: ${x}`); }
        await a.go(); const x = await settled(a, want); if (x) bad.push(`paso ${n}: ${x}`);
        if (both) { const y = await settled(z, want); if (y) bad.push(`paso ${n}, la otra después: ${y}`); }
    }
    ok('se cierre donde se cierre, queda todo lo de antes o todo lo nuevo', !bad.length, bad.slice(0, 6)); bad.length = 0;
    // El disco viene atrasado: IndexedDB tiene todo, y localStorage llegó hasta la escritura n
    await start(); await a.eval(`sessionStorage.removeItem('log');${LOG};window.__run=1;setTimeout(()=>{${act}},0)`); await a.until(`typeof __run==='undefined'&&document.readyState==='complete'`); await settled(a, to);
    const log = await a.eval(`JSON.parse(sessionStorage.getItem('log'))`);
    for (let n = 0; n < log.length; n++) { await crash(tabs, applied(before, log.slice(0, n))); for (const t of tabs) { const x = await settled(t, to); if (x) bad.push(`escritura ${n}: ${x}`); } }
    ok(`si el disco venía atrasado, queda todo lo nuevo (${log.length} casos)`, !bad.length && log.length > 5, bad.slice(0, 6));
}

await Promise.all([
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
        await t.eval(`switchTab('routines')`); await t.eval(fill(4)); await t.eval('finishRoutineSession()'); await sleep(200); await t.eval(`closeShareModal();switchTab('routines')`); await t.eval(fill(2, '50', '5')); await sleep(200);
        await crash(t, before); await t.until(`state.user&&state.user.name==='De la copia'&&state.sessions.length===2&&${LIVE}===2`); const ss = await read(t, 'bm-sessions');
        ok('vuelve la copia restaurada, con el entreno que terminó y el que estaba haciendo', (await read(t, 'bm-user')).name === 'De la copia' && ss.length === 2 && ss[1].day === 'DE LA COPIA' && await t.eval(LIVE) === 2, [ss.length, await t.eval(LIVE)]);
        // Corregirlo el mismo día también llega a la red del entreno terminado
        await t.eval('state.sessions[0].exercises[0].sets[0].kg=91;saveSessions()'); await sleep(200); await crash(t, before); await t.until(`state.user&&state.user.name==='De la copia'&&state.sessions.length===2`);
        ok('corregido después de restaurar, vuelve corregido', (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg === 91, (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg);
        // Un día después ya no hace falta
        const DAY = 864e5, l = (await t.eval(KEPT)).filter((r) => r.id === 'swap'); ok('la red de la restauración no guarda lo de antes', l.length === 1 && !l[0].old, l.map((r) => Object.keys(r)));
        await t.eval(putKept(l.map((r) => ({ ...r, done: r.done - DAY - 6e4 })))); await t.go(); await sleep(300); ok('y se borra al abrir un día después', !(await t.eval(KEPT)).some((r) => r.id === 'swap'));
        ok('con los datos igual', (await read(t, 'bm-sessions')).length === 2 && await t.eval(LIVE) === 2);
        // Una restauración que nunca empezó, y después se siguió usando la app: no puede hacerse sola más tarde
        await t.eval(putKept([{ id: 'swap', ep: Date.now() + 1000, put: { 'bm-user': '{"name":"Tarde"}' }, stay: [], old: {} }])); await t.go(); await sleep(300);
        ok('una que no llegó a empezar no se hace sola después', (await read(t, 'bm-user')).name === 'De la copia' && (await read(t, 'bm-sessions')).length === 2 && await t.until(`/no se llegó a restaurar/.test((document.querySelector('.fv-modal')||{}).innerText||'')`), await sheet(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Los datos que llegan de Safari: también todo o nada', async (ok) => {
        const { p, t, copy } = await phone(); await t.eval('localStorage.clear()'); await t.eval(EMPTY_KEPT); await t.go(); void p;
        const put = { ...copy.data }; await t.until('!state.user');
        await everyStep(ok, { tabs: [t], act: `applyTransfer(${JSON.stringify(copy)},'code')`, before: await t.eval(SNAP), from: await t.eval(DATA), to: put, first: 0 });
    })
]);

await b.close();
end();
