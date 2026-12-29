// El alumno borra un entreno que su coach ya tenía: el coach deja de verlo, y lo que se cargó desde el link queda. Y al revés: nada se borra
// del lado del coach porque en el teléfono falte. La regla, con todos los casos, está en test/coach-dias.test.mjs; acá, en la app de verdad.
import { APP, askReset, browser, call, crash, oldWorker, PATIENCE, restoreCopy, seed, sleep, SNAP, suite, visible } from './banco.mjs';
import { A, awake, calm, cardio, DAY_A, erase, ERASED, ex, EXTRA, finish, fix, FIXED, isErase, isPost, listen, lostAnswer, meanwhile, ON, open, PLAN, said, settle, show, starter } from './dias.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('borrar un entreno que el coach ya tenía');
const start = starter(b), B = '[Día B] Curl 15/15', link = (l) => l.t.eval(`{const s=await apiGetShareByToken('${l.token}');linkCoachRoutine(Object.assign({share_token:'${l.token}'},s.routine),true,s)}`);
const seen = async (l, ago = 0) => show(await l.day(ago)), his = async (l) => JSON.stringify(await l.all()), dels = (l) => l.p.log.filter((x) => x.startsWith('DELETE')).length, looks = (l) => l.p.log.filter((x) => x === 'GET ' + l.path).length;
const waits = (l) => l.t.eval('coachBox().gone.filter(g=>!g.off).length'), copies = (l) => [...l.env.BMOD_KV._m.keys()].filter((k) => k.startsWith('deleted:')).length;
// Cierra y vuelve a abrir la app: lo que quedó pendiente sale solo
const reopen = async (l) => { await l.t.go(); await awake(l); }, gone = (l) => l.t.eval('coachBox().gone');
// Como si lo que tiene el coach de ese día se hubiera guardado hace más tiempo
const before = async (l, ago, ms) => { const d = await l.t.eval(ON(ago)), key = 'sessions:' + l.id, all = [l.env.BMOD_KV._m, ...[...l.env.NOTIFIER._dos.values()].map((x) => x.storage._m)].filter((m) => m.has(key)); for (const m of all) { const v = JSON.parse(m.get(key)), s = v.items.find((x) => x.date === d); s.at = new Date(Date.parse(s.at) - ms).toISOString(); m.set(key, JSON.stringify(v)); } };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

await Promise.all([
    group('Borra un entreno: su coach deja de verlo', async (ok) => {
        const l = await start(); await listen(l); for (const ago of [1, 2, 4, 5]) await finish(l, 0, DAY_A, { ago }); await finish(l, 2, [], { ago: 3, min: 20 }); await settle(l); const n = l.sent();
        await erase(l, { ago: 1 }); await settle(l); ok('no lo ve más, y no se manda nada', await seen(l, 1) === '(nada)' && l.sent() === n && dels(l) === 1, [await seen(l, 1), l.sent() - n, dels(l)]);
        await l.t.until(`__said.includes(${JSON.stringify(ERASED)})`); ok('la app lo dice una vez, y no que se corrigió', await said(l, ERASED) === 1 && await said(l, FIXED) === 0);
        ok('el servidor guarda la copia, y acá no queda nada pendiente', copies(l) === 1 && !(await gone(l)).length && await l.queue() === 0, [copies(l), await gone(l)]);
        await settle(l); await reopen(l); ok('no se pide de nuevo', dels(l) === 1 && await seen(l, 1) === '(nada)', dels(l)); await listen(l);
        await fix(l, [], { ago: 2, del: [0, 0, 0, 0, 0] }); await settle(l); ok('le borra todas las series y guarda: igual', await seen(l, 2) === '(nada)' && dels(l) === 2, await seen(l, 2));
        await cardio(l, 3); await settle(l); ok('un día de solo cardio, también', await seen(l, 3) === '(nada)' && dels(l) === 3, await seen(l, 3));
        ok('lo demás queda como estaba', await seen(l, 4) === A && await seen(l, 5) === A, [await seen(l, 4), await seen(l, 5)]);
        await finish(l, 1, [15, 15], { ago: 1 }); await settle(l); ok('entrena de nuevo ese día: ve lo nuevo', await seen(l, 1) === B, await seen(l, 1)); await calm(l, ok);
    }),

    group('Un día que además tenía algo del link', async (ok) => {
        const l = await start(); await listen(l); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); const more = { rpe: 8, note: 'cansado' };
        await l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, [40, 15]), ex('Remo', 50, 50)], ...more }, 1); await l.post({ day_name: 'Día A + Día B', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50), ex('Curl', 15, 15)] }, 2); await l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)], ...more }, 3);
        await erase(l, { ago: 1 }); await settle(l); ok('queda lo que sumó desde el link', await seen(l, 1) === '[Día A] Press 40x15' + EXTRA && dels(l) === 0, await seen(l, 1));
        await l.t.until(`__said.includes(${JSON.stringify(FIXED)})`); ok('y la app dice que le llegó corregido', await said(l, ERASED) === 0);
        await erase(l, { ago: 2 }); await settle(l); ok('otro entreno cargado en el link: queda ese', await seen(l, 2) === B, await seen(l, 2));
        await erase(l, { ago: 3 }); await settle(l); ok('el esfuerzo y la nota, también', await seen(l, 3) === '[Día A] ' + EXTRA, await seen(l, 3)); const n = l.sent(); await settle(l); await reopen(l); ok('y no se manda más nada', l.sent() === n && dels(l) === 0, [l.sent() - n, dels(l)]);
        // Lo cargó en el link y después también en la app, igual: al coach le quedó lo del link
        await l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)] }, 4); await before(l, 4, 6e5); await finish(l, 0, DAY_A, { ago: 4 }); await settle(l); await erase(l, { ago: 4 }); await settle(l);
        ok('lo mismo cargado antes desde el link no se borra', await seen(l, 4) === A && dels(l) === 0, await seen(l, 4)); await calm(l, ok);
    }),

    group('Sin señal, y la señal que se corta', async (ok) => {
        const l = await start(); for (const ago of [1, 2, 3, 4]) await finish(l, 0, DAY_A, { ago }); await settle(l); l.p.net.api = false; await listen(l);
        await erase(l, { ago: 1 }); await settle(l); ok('sin señal: queda pendiente', await seen(l, 1) === A && await waits(l) === 1); l.p.net.api = true; await reopen(l); ok('al abrir con señal, no lo ve más', await seen(l, 1) === '(nada)' && dels(l) === 1 && await waits(l) === 0, await seen(l, 1));
        await erase(l, { ago: 2 }); l.say.api = null; await settle(l); l.p.net.api = false; await erase(l, { ago: 3 }); await finish(l, 1, [15, 15], { ago: 3 }); await settle(l); l.p.net.api = true; await settle(l); ok('borra y entrena de nuevo sin señal: ve solo lo nuevo', await seen(l, 3) === B && dels(l) === 2, [await seen(l, 3), dels(l)]);
        // El pedido llega y la respuesta no
        l.say.api = lostAnswer(l, isErase); await erase(l, { ago: 4 }); await settle(l); ok('se corta la respuesta: queda pendiente', await seen(l, 4) === '(nada)' && await waits(l) === 1, [await seen(l, 4), await waits(l)]);
        l.say.api = null; await reopen(l); ok('al abrir, se entera y no pide nada', await waits(l) === 0 && dels(l) === 3 && copies(l) === 3, [await waits(l), dels(l), copies(l)]); await calm(l, ok);
    }),

    group('La app se cierra justo en el medio', async (ok) => {
        for (const arrived of [true, false]) {
            const l = await start(); await visible(l.t); await finish(l, 0, DAY_A, { ago: 1 }); await finish(l, 0, DAY_A, { ago: 2 }); await settle(l); let on = 0;
            l.say.api = async (r, u) => { if (!isErase(r)) return null; if (arrived) await call(l.env, 'DELETE', u.pathname + u.search); on++; return new Promise(() => { }); };
            await erase(l, { ago: 1 }); for (const till = Date.now() + PATIENCE; !on && Date.now() < till;) await sleep(20);
            const snap = await l.t.eval(SNAP); await crash(l.t, snap, () => { l.say.api = null; }); await awake(l);
            ok((arrived ? 'le había llegado' : 'no le había llegado') + ': al abrir queda borrado ese, y solo ese', await seen(l, 1) === '(nada)' && await seen(l, 2) === A && await waits(l) === 0 && await l.t.eval('state.sessions.length') === 1, [await seen(l, 1), await seen(l, 2), await waits(l)]); await calm(l, ok);
        }
    }),

    group('El link guarda justo mientras se borra', async (ok) => {
        const l = await start(), more = (k) => l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, ...Array.from({ length: k }, (_, i) => [40 + i, 15])), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' }, 1); await finish(l, 0, DAY_A, { ago: 1 }); await settle(l);
        l.say.api = meanwhile(1, () => more(1), isErase); await erase(l, { ago: 1 }); await settle(l); ok('no se borra: se saca lo de la app y queda lo del link', await seen(l, 1) === '[Día A] Press 40x15' + EXTRA && copies(l) === 0 && await waits(l) === 0, [await seen(l, 1), copies(l)]);
        // Tres veces seguidas: no alcanza, y queda para la próxima
        const m = await start(), add = (k) => m.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, ...Array.from({ length: k }, (_, i) => [40 + i, 15])), ex('Remo', 50, 50)] }, 1); await finish(m, 0, DAY_A, { ago: 1 }); await settle(m); let k = 0;
        m.say.api = async (r) => { if ((isErase(r) || isPost(r)) && k < 3) await add(++k); return null; }; await erase(m, { ago: 1 }); await m.t.eval('await _coachTurn'); ok('cambia tres veces seguidas: espera, y el coach tiene todo', await seen(m, 1) === '[Día A] Press 60/60/60/40x15/41x15/42x15 · Remo 50/50' && await waits(m) === 1 && k === 3, [await seen(m, 1), await waits(m), k]);
        await settle(m); ok('y a la próxima sale lo de la app', await seen(m, 1) === '[Día A] Press 40x15/41x15/42x15' && await waits(m) === 0, await seen(m, 1)); await calm(l, ok); await calm(m, ok);
    }),

    group('El servidor anterior no sabe borrar un día', async (ok) => {
        const l = await start(); await listen(l); await finish(l, 0, DAY_A, { ago: 1 }); await settle(l); const was = await his(l), n = l.sent(); l.say.api = oldWorker(l); await erase(l, { ago: 1 }); await settle(l); await settle(l);
        ok('no se manda nada, y el coach lo sigue viendo', await his(l) === was && l.sent() === n && dels(l) === 0 && await waits(l) === 1, [await seen(l, 1), l.sent() - n, dels(l)]); const k = looks(l); await settle(l); await settle(l); ok('y no se pregunta de nuevo hasta volver a abrir la app', looks(l) === k, looks(l) - k);
        await sleep(2400); ok('sin avisos', await said(l, ERASED) + await said(l, FIXED) === 0); l.say.api = null; await reopen(l); ok('con el de ahora, al abrir deja de verlo', await seen(l, 1) === '(nada)' && await waits(l) === 0, await seen(l, 1)); await calm(l, ok);
    }),

    group('Cuando no se le puede mandar nada', async (ok) => {
        const l = await start(); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); const n = l.p.log.length;
        await l.t.eval(`localStorage.removeItem('bm-terms-ok')`); await erase(l, { ago: 1 }); await settle(l); ok('sin aceptar los términos: espera, sin preguntar nada', await waits(l) === 1 && l.p.log.length === n && await seen(l, 1) === A, l.p.log.slice(n));
        await l.t.eval(`localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); await settle(l); ok('al aceptarlos, sale', await seen(l, 1) === '(nada)', await seen(l, 1));
        for (const [why, api] of [['con error del servidor', { status: 500, body: {} }], ['con demasiados pedidos', { status: 429, body: { error: 'x' } }], ['si el coach cambió el link', { status: 410, body: { moved: true } }], ['si terminó el acceso', { status: 200, body: { closed: true } }]]) { l.say.api = (r, u) => (u.pathname.startsWith(l.path) ? api : null); if (await waits(l) === 0) await erase(l, { ago: 2 }); await settle(l); ok(why + ', espera', await waits(l) === 1 && await seen(l, 2) === A, [await waits(l), await seen(l, 2)]); }
        l.say.api = null; await settle(l); ok('cuando se puede, sale', await seen(l, 2) === '(nada)' && await waits(l) === 0, await seen(l, 2));
        l.say.api = (r, u) => (u.pathname.startsWith(l.path) ? { status: 404, body: {} } : null); await erase(l, { ago: 3 }); await settle(l); ok('si el coach lo dio de baja, no se recuerda más', (await gone(l)).length === 0, await gone(l)); await calm(l, ok);
    }),

    group('Un día que ya no está entre los últimos 30', async (ok) => {
        const l = await start(), one = async (n) => (await call(l.env, 'GET', l.path + '/sessions/' + await l.t.eval(ON(n)))).body; for (const ago of [31, 45, 46]) await finish(l, 0, DAY_A, { ago }); await settle(l); const both = (await one(46)).session; await l.post({ day_name: both.day_name, exercises: both.exercises.concat(ex('Curl', 15)) }, 46); for (let n = 43; n >= 0; n--) if (n !== 31) await l.post({ day_name: 'Día B', exercises: [ex('Curl', 15)] }, n);
        await erase(l, { ago: 31 }); await settle(l); ok('el 32: se lo mira suelto, y deja de verlo', (await one(31)).session === null && dels(l) === 1, await one(31)); const old = JSON.stringify(await one(45)); ok('del 45 el servidor guarda solo el total', !!(await one(45)).total);
        await erase(l, { ago: 45 }); await settle(l); await settle(l); ok('y como es el de lo que se borró, deja de verlo', (await one(45)).session === null && !(await one(45)).total && dels(l) === 2 && await waits(l) === 0, [old, await one(45)]);
        const more = JSON.stringify(await one(46)); await erase(l, { ago: 46 }); await settle(l); await settle(l); ok('uno así con algo más del link: no se puede saber qué, y no se toca', JSON.stringify(await one(46)) === more && !!(await one(46)).total && dels(l) === 2 && await waits(l) === 0, await one(46)); await calm(l, ok);
    }),

    // ── Lo que no se borra nunca: un día que falta, sin que el alumno lo haya borrado ──
    group('Resetear App, y el navegador que limpia los datos solo', async (ok) => {
        const back = async (l) => { await l.t.eval(seed(0)); await l.t.go(); await link(l); await reopen(l); await reopen(l); };
        for (const [what, wipe] of [
            ['Resetear App', async (l) => { await askReset(l.t); await l.t.until('!state.user'); }],
            ['el navegador borra todo', async (l) => { await l.t.eval(`localStorage.clear();for(const d of await indexedDB.databases())indexedDB.deleteDatabase(d.name)`); await l.t.go(); }]
        ]) {
            const l = await start(); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); l.p.net.api = false; await erase(l, { ago: 2 }); await settle(l); const was = await his(l), pending = await waits(l);
            l.p.net.api = true; await wipe(l); await back(l); ok(what + ': el coach ve lo mismo, también lo que se había borrado sin señal', pending === 1 && await his(l) === was && dels(l) === 0 && await l.t.eval('state.sessions.length') === 0, [pending, dels(l), await seen(l, 1)]); await calm(l, ok);
        }
        // Se pierde solo el historial, y queda lo que faltaba mandar
        const l = await start(); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); l.p.net.api = false; await erase(l, { ago: 2 }); await finish(l, 1, [15, 15], { ago: 4 }); await settle(l); await l.t.eval(`localStorage.removeItem('bm-sessions')`);
        l.p.net.api = true; await reopen(l); ok('se pierde el historial y queda la cola: se borra solo el que él borró', await l.t.eval('state.sessions.length') === 0 && await seen(l, 1) === A && await seen(l, 3) === A && await seen(l, 2) === '(nada)' && await seen(l, 4) === B && dels(l) === 1, [await seen(l, 1), await seen(l, 2), await seen(l, 3), await seen(l, 4)]); await calm(l, ok);
    }),

    group('Una copia restaurada, vieja o nueva', async (ok) => {
        const l = await start(); await finish(l, 0, DAY_A, { ago: 3 }); await settle(l); const old = await l.copy(); await finish(l, 0, DAY_A, { ago: 2 }); await finish(l, 0, DAY_A, { ago: 1 }); await settle(l); const fresh = await l.copy(), was = await his(l);
        await l.restore(old); await reopen(l); ok('una vieja, sin los dos últimos: el coach ve los tres', await l.t.eval('state.sessions.length') === 1 && await his(l) === was && dels(l) === 0, [await his(l), dels(l)]);
        await l.restore(fresh); await reopen(l); ok('una nueva: igual', await l.t.eval('state.sessions.length') === 3 && await his(l) === was && dels(l) === 0);
        l.p.net.api = false; await erase(l, { ago: 2 }); await settle(l); l.p.net.api = true; await l.restore(old); await reopen(l); ok('borró uno sin señal y restaura la vieja: el coach lo sigue viendo', await his(l) === was && dels(l) === 0, dels(l));
        await l.restore(fresh); await reopen(l); await erase(l, { ago: 2 }); await settle(l); const two = await his(l); await l.restore(fresh); await reopen(l); ok('borró uno y restaura una que lo tenía: vuelve al teléfono, y al coach no se le toca nada más', await l.t.eval('state.sessions.length') === 3 && await his(l) === two && dels(l) === 1 && await seen(l, 2) === '(nada)', [await seen(l, 2), dels(l)]);
        await fix(l, [[0, 65]], { ago: 2 }); await settle(l); ok('   y si lo corrige, el coach lo ve otra vez', await seen(l, 2) === '[Día A] Press 65/60/60 · Remo 50/50', await seen(l, 2)); await calm(l, ok);
    }),

    group('Un teléfono nuevo, y un alumno con dos', async (ok) => {
        const l = await start(); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); const was = await his(l), p = await b.phone({ env: l.env }), t = await p.tab(), z = { ...l, p, t }; await t.go(); await t.eval(seed(0)); await t.go(); await link(z); await reopen(z); await reopen(z);
        ok('en un teléfono nuevo no hay nada, y el coach ve lo mismo', await t.eval('state.sessions.length') === 0 && await his(l) === was && dels(z) === 0, dels(z));
        await finish(z, 1, [15, 15], { ago: 1 }); await finish(z, 1, [15, 15], { ago: 4 }); await settle(z); ok('entrena también en ese', await seen(l, 1) === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15' && await seen(l, 4) === B, await seen(l, 1));
        await erase(z, { ago: 1, name: 'Día B' }); await erase(z, { ago: 4, name: 'Día B' }); await settle(z); ok('borra ahí los dos: el coach deja de ver esos, y queda lo del otro teléfono', await his(l) !== was && await seen(l, 1) === A && await seen(l, 4) === '(nada)' && await seen(l, 2) === A && await seen(l, 3) === A, [await seen(l, 1), await seen(l, 4)]);
        await erase(l, { ago: 3 }); await settle(l); await reopen(z); ok('y en el primero, igual: se va solo el que borró', await seen(l, 3) === '(nada)' && await seen(l, 1) === A && await seen(l, 2) === A && dels(z) === 1 && dels(l) === 1, [dels(z), dels(l)]);
        // Los dos con lo mismo: el nuevo se armó con una copia del primero, y ahí borra uno
        await restoreCopy(z.t, await l.copy()); await awake(z); await erase(z, { ago: 2 }); await settle(z); await reopen(l); ok('con una copia del primero: el que borra en el segundo no lo ve más, aunque siga en el primero', await seen(l, 2) === '(nada)' && await seen(l, 1) === A && await l.t.eval('state.sessions.length') === 2, [await seen(l, 1), await seen(l, 2)]); await calm(l, ok); await calm(z, ok);
    }),

    group('El pase de Safari a la app', async (ok) => {
        const l = await start(PLAN, { ua: IPHONE }); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l); l.p.net.api = false; await erase(l, { ago: 2 }); await settle(l); l.p.net.api = true; const was = await his(l); l.say.api = (r, u) => (u.pathname.startsWith(l.path) ? 'cut' : null);
        const x = await l.t.eval(`await (async()=>{const x=await createTransfer();return {id:x.id,key:x.key}})()`), p = await b.phone({ env: l.env, ua: IPHONE }), t = await p.tab(), z = { ...l, p, t }; await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'standalone',{get:()=>true})` });
        ok('hasta ahí el coach ve los tres', await his(l) === was); await t.go(APP + '?xfer=' + x.id + '#xk=' + x.key); await t.until(`!location.search&&document.readyState==='complete'&&!!state.user`); await awake(z);
        ok('la app trae los dos que quedaban, y el que había borrado el coach no lo ve más', await t.eval('state.sessions.length') === 2 && await seen(l, 2) === '(nada)' && await seen(l, 1) === A && await seen(l, 3) === A && dels(z) === 1, [await seen(l, 1), await seen(l, 2), await seen(l, 3), dels(z)]);
        await finish(z, 1, [15, 15], { ago: 2 }); await settle(z); l.say.api = null; await reopen(l); ok('y al abrir Safari otra vez, no saca lo que se cargó después en la app', await seen(l, 1) === A && await seen(l, 3) === A && (await seen(l, 2)).includes('Curl 15/15'), [await seen(l, 2), await gone(l)]); await calm(z, ok); await calm(l, ok);
    }),

    group('Dos copias abiertas', async (ok) => {
        const l = await start(), z = { ...l, t: await l.p.tab() }; await z.t.go(); await awake(z); for (const ago of [1, 2, 3, 4]) await finish(l, 0, DAY_A, { ago }); await settle(l); await z.t.until('state.sessions.length===4||(pullAll(),false)'); const n = () => dels(l), was = await his(l); await settle(z); ok('la otra copia ve lo mismo, y no pide nada', await his(l) === was && n() === 0);
        await erase(l, { ago: 1 }); await settle(l); await settle(z); ok('una borra: se pide una sola vez', await seen(l, 1) === '(nada)' && n() === 1 && await seen(l, 2) === A, [await seen(l, 1), n()]);
        await z.t.until('state.sessions.length===3||(pullAll(),false)'); await Promise.all([erase(l, { ago: 2 }), erase(z, { ago: 3 })]); await settle(l); await settle(z); await settle(l); ok('borran a la vez, cada una el suyo: se van esos dos, y el otro queda', await seen(l, 2) === '(nada)' && await seen(l, 3) === '(nada)' && await seen(l, 4) === A && n() === 3, [await seen(l, 2), await seen(l, 3), await seen(l, 4), n()]);
        // Una lo borra mientras la otra lo está corrigiendo: vuelve con lo corregido, como siempre
        await z.t.until('state.sessions.length===1||(pullAll(),false)'); l.p.net.api = false; await open(z, { ago: 4 }); await erase(l, { ago: 4 }); await z.t.until('!state.sessions.length||(pullAll(),false)');
        await z.t.eval(`{const i=[...document.querySelectorAll('#view-stats input')][0];i.value='65';i.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('btn_save')).click()}`); l.p.net.api = true; await settle(z); await settle(l); await settle(z);
        ok('una lo borra y la otra lo guarda corregido: el coach ve lo que quedó en el teléfono', await seen(l, 4) === '[Día A] Press 65/60/60 · Remo 50/50' && await z.t.eval('state.sessions.length') === 1, [await seen(l, 4), await z.t.eval('state.sessions.length')]); await calm(l, ok); await calm(z, ok);
    })
]);
end();
