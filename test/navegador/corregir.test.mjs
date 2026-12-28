// Lo que el alumno entrena en la app y desde el link el mismo día, lo que corrige y lo que borra: qué ve su coach. La regla, con todos
// los casos, está en test/coach-dias.test.mjs; acá, en la app de verdad.
import { browser, call, crash, KEPT, makeCoach, makeStudent, openLink, PATIENCE, sleep, SNAP, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('lo que ve el coach');
const day = (name, ...ex) => ({ name, exercises: ex.map(([n, sets]) => ({ name: n, kind: 'strength', sets, reps: '8', kg: 50 })) });
const PLAN = [day('Día A', ['Press', 3], ['Remo', 2]), day('Día B', ['Curl', 2])];
const S = (...l) => l.map((x) => (Array.isArray(x) ? { kg: x[0], reps: x[1] } : { kg: x, reps: 8 })), ex = (name, ...l) => ({ name, sets: S(...l) });
const show = (s) => (!s ? '(nada)' : `[${s.day_name}] ` + (s.exercises || []).map((e) => e.name + ' ' + (e.sets ? e.sets.map((x) => x.kg + (x.reps === 8 ? '' : 'x' + x.reps)).join('/') : e.min + ' min')).join(' · ') + (s.rpe ? ` · esfuerzo ${s.rpe}` : '') + (s.note ? ` · nota "${s.note}"` : ''));
const A = '[Día A] Press 60/60/60 · Remo 50/50', EXTRA = ' · esfuerzo 8 · nota "cansado"';

// Termina en la app el día i de la rutina del coach con esos pesos (uno por serie, en orden). more: lo que se toca después ("aparte")
const finish = async (l, i, kgs, more = 'aparte') => {
    await l.t.eval(`document.querySelectorAll('[id$=modal],.fv-modal').forEach(x=>x.style.display='none');state.activeRoutineIdx=${i};state.routineDayPicked=true;state.routineSession={};switchTab('routines');renderRoutines()`);
    await l.t.eval(`${JSON.stringify(kgs)}.forEach((kg,n)=>{const [a,z]=[...document.querySelectorAll('#view-routines .rt-set-row')][n].querySelectorAll('input');[[a,kg],[z,'8']].forEach(([e,v])=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))})});finishRoutineSession()`);
    await l.t.tap(more);
};
const DAY_A = [60, 60, 60, 50, 50];
// Todo lo que había en la cola salió, o se intentó: nada depende de cuánto tarda
const settle = (l) => l.t.eval(`await (async()=>{while(_coachSyncing)await new Promise(r=>setTimeout(r,20));await flushCoachOutbox()})()`);
const start = async (plan = PLAN) => { const l = await makeStudent(b, plan); await settle(l); return l; };
const history = (l) => l.t.eval(`localStorage.getItem('bm-sessions')+localStorage.getItem('bm-cardio')`);
const calm = async (l, ok) => ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
// Contesta en lugar del servidor. Llegó y se cortó la respuesta: el servidor lo guarda, y desde ahí no hay señal
const isPost = (r) => r.method === 'POST' && r.url.endsWith('/sessions');
const lostAnswer = (l) => { let lost = false; return async (r, u) => { if (isPost(r)) { await call(l.env, 'POST', u.pathname, JSON.parse(r.postData)); lost = true; } return lost ? 'cut' : null; }; };

await Promise.all([
    group('Un entreno común le llega igual que siempre', async (ok) => {
        const l = await start(); await finish(l, 0, DAY_A); await settle(l); const T = await l.t.eval('todayStr()');
        ok('va el día, tal cual', l.bodies.length === 1 && l.bodies[0] === JSON.stringify({ date: T, day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)] }), l.bodies);
        await finish(l, 1, [15, 15]); await settle(l);
        ok('el segundo entreno del día: un envío, con los dos', l.bodies.length === 2 && l.bodies[1] === JSON.stringify({ date: T, day_name: 'Día A + Día B', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50), ex('Curl', 15, 15)] }), l.bodies);
        await settle(l); ok('y no queda nada pendiente ni recordado', l.sent() === 2 && await l.queue() === 0 && await l.t.eval(`localStorage.getItem('bm-coach-was')`) === null);
        await calm(l, ok);
    }),

    group('El mismo día en el link y en la app', async (ok) => {
        const l = await start(); await l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' });
        await finish(l, 0, [62.5, 62.5, 65, 50, 50]); await settle(l); let d = show(await l.day());
        ok('el mismo entreno en los dos: valen los pesos de la app, y quedan el esfuerzo y la nota', d === '[Día A] Press 62.5/62.5/65 · Remo 50/50' + EXTRA, d);
        const m = await start(); await m.post({ day_name: 'Día B', exercises: [ex('Curl', 15, 15), ex('Press', 60, 60, 60)], note: 'desde el link' });
        await finish(m, 0, DAY_A); await settle(m); d = show(await m.day());
        ok('uno en cada lado: van los dos, aunque repitan un ejercicio', d === '[Día B + Día A] Curl 15/15 · Press 60/60/60/60/60/60 · Remo 50/50 · nota "desde el link"', d);
        await settle(m); ok('y no se repite', show(await m.day()) === d && m.sent() === 1, m.sent()); await calm(l, ok); await calm(m, ok);
    }),

    group('Si no se puede mirar qué tiene el coach, espera en la cola', async (ok) => {
        const l = await start(), his = { day_name: 'Día B', exercises: [ex('Curl', 15, 15)] }; await l.post(his); l.p.net.api = false; await finish(l, 0, DAY_A); await settle(l); const saved = await history(l);
        const waits = async () => [await l.queue(), l.sent(), show(await l.day())].join(' '), WAITS = '1 0 [Día B] Curl 15/15'; ok('sin señal', await waits() === WAITS, await waits());
        l.say.api = () => 'cut'; l.p.net.api = true;
        for (const [why, api] of [['con error del servidor', { status: 500, body: {} }], ['con demasiados pedidos', { status: 429, body: { error: 'x' } }], ['si la respuesta no se entiende', { status: 200, body: { ok: true } }]]) { l.say.api = (r, u) => (u.pathname === l.path ? api : null); await settle(l); ok(why, await waits() === WAITS, await waits()); }
        l.say.api = null; await settle(l); const d = show(await l.day());
        ok('cuando se puede, sale una vez y con todo', d === '[Día B + Día A] Curl 15/15 · Press 60/60/60 · Remo 50/50' && l.sent() === 1 && await l.queue() === 0, [d, l.sent()]);
        ok('el historial no cambió', await history(l) === saved); await calm(l, ok);
    }),

    group('Le llegó, pero no volvió la respuesta', async (ok) => {
        const l = await start(); l.say.api = lostAnswer(l); await finish(l, 0, DAY_A); await settle(l); ok('el coach lo tiene y el teléfono no lo sabe', show(await l.day()) === A && await l.queue() === 1, show(await l.day()));
        await finish(l, 1, [15, 15]); await settle(l); l.say.api = null; await settle(l); let d = show(await l.day()); ok('termina otro entreno: no se repite nada', d === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15' && await l.queue() === 0, d);
        // Llegó, y mientras tanto desde el link se agregó algo
        const m = await start(); m.say.api = lostAnswer(m); await finish(m, 0, DAY_A); await settle(m); await m.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, [40, 15]), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' });
        m.say.api = null; const n = m.sent(); await settle(m); d = show(await m.day()); ok('lo que se agregó desde el link queda, sin mandar de nuevo', d === '[Día A] Press 60/60/60/40x15 · Remo 50/50' + EXTRA && m.sent() === n && await m.queue() === 0, [d, m.sent() - n]);
        await calm(l, ok); await calm(m, ok);
    }),

    group('La app se cierra mientras sale un envío', async (ok) => {
        for (const arrived of [true, false]) {
            const l = await start(); await visible(l.t); await finish(l, 0, DAY_A); await settle(l); let on = 0;
            // El segundo entreno queda saliendo: el servidor lo recibe o no, pero la app no se entera
            l.say.api = async (r, u) => { if (!isPost(r)) return null; if (arrived) await call(l.env, 'POST', u.pathname, JSON.parse(r.postData)); on++; return new Promise(() => { }); };
            await finish(l, 1, [15, 15]); for (const till = Date.now() + PATIENCE; !on && Date.now() < till;) await sleep(20);
            const snap = await l.t.eval(SNAP); await crash(l.t, snap, () => { l.say.api = null; }); await l.t.until('state.sessions.length===2'); await settle(l); const d = show(await l.day());
            ok((arrived ? 'le había llegado' : 'no le había llegado') + ': al abrir queda bien, sin repetir', d === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15' && await l.queue() === 0, d); await calm(l, ok);
        }
    }),

    group('Dos entrenos sin señal, y un corte justo después del segundo', async (ok) => {
        const l = await start(); await visible(l.t); l.p.net.api = false; await finish(l, 0, DAY_A); await settle(l); const snap = await l.t.eval(SNAP);
        await finish(l, 1, [15, 15]); await settle(l); for (const till = Date.now() + PATIENCE; Date.now() < till && (await l.t.eval(KEPT)).filter((r) => r.done).length < 2;) await sleep(20);
        await crash(l.t, snap, () => { l.p.net.api = true; }); await l.t.until('state.sessions.length===2'); await l.t.until('!coachOutbox().length'); await settle(l); const d = show(await l.day());
        ok('el coach ve los dos', d === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15', d); await calm(l, ok);
    }),

    group('Un día que ya no entra en los últimos 30', async (ok) => {
        const l = await start(); for (let n = 0; n < 30; n++) await l.post({ day_name: 'Día B' }, n); const before = JSON.stringify(await l.all());
        l.p.log.length = 0; await l.t.eval(`queueCoachSession('${l.token}',{date:perfAddDays(todayStr(),-40),day_name:'Día A',exercises:[{name:'Press',sets:[{kg:60,reps:8}]}]})`); await settle(l);
        ok('no se manda, y sale de la cola', l.sent() === 0 && await l.queue() === 0 && JSON.stringify(await l.all()) === before, [l.p.log, await l.queue()]); await calm(l, ok);
    }),

    group('Cuánto espera en la cola', async (ok) => {
        const l = await start(); l.p.net.api = false; const put = (ago, at) => l.t.eval(`saveCoachOutbox([{token:'${l.token}',payload:{date:perfAddDays(todayStr(),-${ago}),day_name:'Día A',exercises:[{name:'Press',sets:[{kg:60,reps:8}]}]}${at === undefined ? '' : `,at:Date.now()-${at}*864e5`}}]);await flushCoachOutbox();coachOutbox().length`);
        ok('un entreno viejo recién corregido espera: cuentan los días desde que entró', await put(40, 1) === 1 && await put(40, 13) === 1); ok('a los 14 días sin poder salir, se va', await put(40, 15) === 0);
        ok('uno de una versión anterior se cuenta desde el entreno, como antes', await put(13) === 1 && await put(15) === 0); await calm(l, ok);
    }),

    group('Los días vacíos se recuerdan aparte de la cola', async (ok) => {
        const l = await start(), P = (n, kg) => `{date:perfAddDays(todayStr(),-${n}),day_name:'Día A',exercises:${kg ? `[{name:'Press',sets:[{kg:${kg},reps:8}]}]` : '[]'}}`, was = () => l.t.eval(`JSON.parse(localStorage.getItem('bm-coach-was')||'[]').map(x=>x.token+' '+x.was.exercises[0].sets[0].kg).join()`);
        l.p.net.api = false; await l.t.eval(`queueCoachSession('${l.token}',${P(1, 65)},${P(1, 60)});queueCoachSession('${l.token}',${P(1)},${P(1, 65)})`);
        ok('con un envío pendiente: sale de la cola, y queda lo que tiene el coach', await l.queue() === 0 && await was() === l.token + ' 60', [await l.queue(), await was()]);
        await l.t.eval(`moveCoachToken('${l.token}','linknuevo01')`); ok('si el coach cambia el link, van con el nuevo', await was() === 'linknuevo01 60', await was()); await l.t.eval(`moveCoachToken('linknuevo01','${l.token}')`);
        const copy = await l.copy(); ok('no van en la copia de seguridad', !('bm-coach-was' in copy.data)); ok('sí pasan de Safari a la app: es el mismo teléfono', 'bm-coach-was' in await l.t.eval('xferSnapshot().data'));
        // Sin lugar: los envíos primero
        const full = `(()=>{let s='';const add=(n)=>{try{localStorage.setItem('relleno',s+'x'.repeat(n));s+='x'.repeat(n);return true}catch{return false}};for(let n=4e6;n>=1;n=Math.floor(n/2))add(n);while(add(1));localStorage.setItem('relleno',s.slice(20))})()`;
        await l.t.eval(full); await l.t.eval(`queueCoachSession('${l.token}',${P(2, 70)})`); ok('sin lugar para los dos: se guarda el envío, y lo recordado sigue en memoria', await l.t.eval(`JSON.parse(localStorage.getItem('bm-coach-outbox')).length+' '+localStorage.getItem('bm-coach-was')+' '+coachBox().gone.length`) === '1 null 1', await l.t.eval(`localStorage.getItem('bm-coach-outbox')+' '+localStorage.getItem('bm-coach-was')`));
        await l.t.eval(`localStorage.removeItem('relleno');saveCoachBox(coachBox())`); ok('cuando hay lugar, vuelve al teléfono', await was() === l.token + ' 60', await was());
        await l.t.eval(`queueCoachSession('${l.token}',${P(3, 75)},${P(3, 70)})`); const mine = await l.copy(); await l.restore(mine); const box = await l.t.eval('coachBox()');
        ok('al restaurar una copia se borran, y lo pendiente queda sin el "antes"', box.gone.length === 0 && box.out.length === 2 && box.out.every((x) => x.old && !('was' in x) && !('at' in x)), box); await calm(l, ok);
    })
]);
end();
