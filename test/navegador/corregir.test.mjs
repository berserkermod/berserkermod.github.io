// Lo que el alumno entrena en la app y desde el link el mismo día, lo que corrige y lo que borra: qué ve su coach. La regla, con todos
// los casos, está en test/coach-dias.test.mjs; acá, en la app de verdad.
import { browser, call, crash, KEPT, makeCoach, makeStudent, oldWorker, openLink, PATIENCE, sleep, SNAP, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('lo que ve el coach');
const day = (name, ...ex) => ({ name, exercises: ex.map(([n, sets]) => ({ name: n, kind: 'strength', sets, reps: '8', kg: 50 })) });
const PLAN = [day('Día A', ['Press', 3], ['Remo', 2]), day('Día B', ['Curl', 2]), { name: 'Día C', exercises: [...day('', ['Curl', 2]).exercises, { name: 'Cinta', kind: 'cardio', duration_min: 20 }] }, day('Largo', ['Press', 14])];
const S = (...l) => l.map((x) => (Array.isArray(x) ? { kg: x[0], reps: x[1] } : { kg: x, reps: 8 })), ex = (name, ...l) => ({ name, sets: S(...l) });
const show = (s) => (!s ? '(nada)' : `[${s.day_name}] ` + (s.exercises || []).map((e) => e.name + ' ' + (e.sets ? e.sets.map((x) => x.kg + (x.reps === 8 ? '' : 'x' + x.reps)).join('/') : e.min + ' min')).join(' · ') + (s.rpe ? ` · esfuerzo ${s.rpe}` : '') + (s.note ? ` · nota "${s.note}"` : ''));
const A = '[Día A] Press 60/60/60 · Remo 50/50', EXTRA = ' · esfuerzo 8 · nota "cansado"';

// Termina en la app el día i de la rutina del coach con esos pesos (uno por serie, en orden; [kg, reps]; null: no la hizo). o: { ago: hace cuántos
// días, min: minutos de cinta, plan: cuál de sus rutinas, more: lo que se toca si ya había otro entreno ("aparte") }
const CLOSE = `document.querySelectorAll('[id$=modal],.fv-modal').forEach(x=>x.style.display='none')`, ON = (ago) => `perfAddDays(todayStr(),-${ago || 0})`, type = `const type=(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))}`;
const finish = async (l, i, kgs, o = {}) => {
    await l.t.eval(`${CLOSE};${o.plan === undefined ? '' : `state.activeRoutinePlanIdx=planIdxOfCustom(${o.plan});`}state.activeRoutineIdx=${i};state.routineDayPicked=true;state.routineSession={};switchTab('routines');renderRoutines()`);
    await l.t.eval(`{${type};${JSON.stringify(kgs)}.forEach((kg,n)=>{if(kg===null)return;const [a,z]=[...document.querySelectorAll('#view-routines .rt-set-row')][n].querySelectorAll('input');const [w,r]=[].concat(kg,8);type(a,w);type(z,r)});const rs=state.routineSession;rs.date=${ON(o.ago)};${o.min ? `rs.cardio={Cinta:{min:'${o.min}',km:'',sport:'running'}};` : ''}finishRoutineSession()}`);
    await l.t.tap(o.more || 'aparte');
};
// En Historial: abre un entreno, escribe (write: [número de campo, valor]), borra series (del: cuál ✖, una por una) y guarda; o lo elimina
const open = (l, { ago, name = 'Día A' }) => l.t.eval(`${CLOSE};state.histLimit=99;state.histExpanded=state.sessions.find(x=>x.date===${ON(ago)}&&x.day==='${name}').id;switchTab('stats');renderStats();{const f=[...document.querySelectorAll('#view-stats .fold-btn')].find(x=>x.textContent.includes(t('stats_hist')));if(f.getAttribute('aria-expanded')!=='true')f.click();[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('stats_edit_btn')).click()}`);
const fix = async (l, write, o = {}) => {
    await open(l, o); await l.t.eval(`{${type};${JSON.stringify(write)}.forEach(([n,v])=>type([...document.querySelectorAll('#view-stats input')][n],v));${JSON.stringify(o.del || [])}.forEach(n=>[...document.querySelectorAll('#view-stats button')].filter(x=>x.textContent==='✖')[n].click())}`);
    await l.t.eval(`[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('btn_save')).click()`);
};
const erase = async (l, o = {}) => { await open(l, o); await l.t.eval(`[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('stats_del_btn')).click()`); await l.t.eval(`document.querySelector('.bm-confirm .btn-danger').click()`); await l.t.until('!state.editSessId'); };
// Una serie hecha en Libre, y sumada (o no) a lo de ese día
const free = async (l, name, kg, reps, o = {}) => { await l.t.eval(`${CLOSE};switchTab('train');state.sessionDate=${ON(o.ago)};state.selEx='${name}';renderTrain();$('inp-kg').value='${kg}';$('inp-reps').value='${reps}';addSet();stopRestTimer();state.sessionDate=${ON(o.ago)};finishSession()`); await l.t.tap(o.more || 'Sumar'); };
// El cardio de la rutina: minutos, a qué fecha pasa, o borrarlo
const cardio = async (l, ago, min, to) => { await l.t.eval(`${CLOSE};openCardioSheet(state.cardioSessions.find(x=>x.date===${ON(ago)}),'edit');{${type};const [m,d]=[...document.querySelectorAll('.fv-modal')].pop().querySelectorAll('input');${min ? `type(m,${min});` : ''}${to === undefined ? '' : `type(d,${ON(to)});`}}`); await l.t.tap(min || to !== undefined ? 'Guardar' : 'Borrar'); if (!min && to === undefined) { await l.t.eval(`document.querySelector('.bm-confirm .btn-danger').click()`); await sleep(50); } };
// Lo que dice la app en pantalla
const listen = (l) => l.t.eval(`window.__said=[];{const f=flash;flash=(m,c)=>{__said.push(m);f(m,c)}};0`), said = (l, msg) => l.t.eval(`__said.filter(x=>x===${JSON.stringify(msg)}).length`), FIXED = 'Tu coach ya ve el entreno corregido';
const DAY_A = [60, 60, 60, 50, 50];
// Todo lo que había en la cola salió, o se intentó: nada depende de cuánto tarda
const settle = (l) => l.t.eval(`await (async()=>{while(_coachSyncing)await new Promise(r=>setTimeout(r,20));await flushCoachOutbox()})()`);
const start = async (plan = PLAN) => { const l = await makeStudent(b, plan); await settle(l); return l; };
const history = (l) => l.t.eval(`localStorage.getItem('bm-sessions')+localStorage.getItem('bm-cardio')`);
const calm = async (l, ok) => ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
// Contesta en lugar del servidor. Llegó y se cortó la respuesta: el servidor lo guarda, y desde ahí no hay señal
const isPost = (r) => r.method === 'POST' && r.url.endsWith('/sessions');
// Lo que se mandó, sin la versión que se había mirado (base_at)
const bare = (b) => { const { base_at, ...d } = JSON.parse(b); return JSON.stringify(d); }, seenAt = (b) => JSON.parse(b).base_at;
// Las primeras n veces, algo pasa del otro lado justo antes de que llegue lo que se manda
const meanwhile = (n, fn) => async (r) => { if (isPost(r) && n > 0) { n--; await fn(n); } return null; };
const lostAnswer = (l) => { let lost = false; return async (r, u) => { if (isPost(r)) { await call(l.env, 'POST', u.pathname, JSON.parse(r.postData)); lost = true; } return lost ? 'cut' : null; }; };

await Promise.all([
    group('Un entreno común le llega igual que siempre', async (ok) => {
        const l = await start(); await finish(l, 0, DAY_A); await settle(l); const T = await l.t.eval('todayStr()');
        ok('va el día, tal cual, y que no había nada', l.bodies.length === 1 && bare(l.bodies[0]) === JSON.stringify({ date: T, day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)] }) && seenAt(l.bodies[0]) === null, l.bodies);
        const { at } = await l.day(); await finish(l, 1, [15, 15]); await settle(l);
        ok('el segundo entreno del día: un envío, con los dos, y la versión que vio', l.bodies.length === 2 && seenAt(l.bodies[1]) === at && bare(l.bodies[1]) === JSON.stringify({ date: T, day_name: 'Día A + Día B', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50), ex('Curl', 15, 15)] }), l.bodies);
        await settle(l); ok('y no queda nada pendiente ni recordado', l.sent() === 2 && await l.queue() === 0 && await l.t.eval(`localStorage.getItem('bm-coach-was')`) === null);
        await calm(l, ok);
    }),

    group('Más de 200 segundos o repeticiones: el servidor no guarda esas series, y el día le llega igual', async (ok) => {
        const l = await start([...PLAN, day('Planchas', ['Plancha', 2])]); await listen(l); await finish(l, 4, [[0, 240], [0, 240]]); await settle(l); await l.t.until(`__said.includes(t('coach_sent'))`);
        ok('un día solo de planchas de 240: lo ve, sin detalle, y la app avisa que se envió', show(await l.day()) === '[Planchas] ' && l.sent() === 1 && l.bodies[0].includes('"reps":240'), l.bodies);
        await fix(l, [[1, 120], [3, 120]], { name: 'Planchas' }); await settle(l); ok('corregido a 120: ve las series', show(await l.day()) === '[Planchas] Plancha 0x120/0x120', show(await l.day()));
        await fix(l, [[1, 240], [3, 240]], { name: 'Planchas' }); await settle(l); await erase(l, { name: 'Planchas' }); await settle(l); await finish(l, 0, DAY_A); await settle(l);
        ok('lo borra y hace otro día: ve solo el nuevo', show(await l.day()) === A, show(await l.day())); await calm(l, ok);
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

    group('Un día que ya no está entre los últimos 30 entrenos', async (ok) => {
        const l = await start(), one = async (n) => (await call(l.env, 'GET', l.path + '/sessions/' + await l.t.eval(ON(n)))).body, sum = async (n) => String((await one(n)).total), volume = (...kgs) => [kgs.reduce((a, b) => a + b * 8, 0), kgs.length].join(); await listen(l);
        for (const ago of [31, 44, 45, 46]) await finish(l, 0, ago === 46 ? [725, 60, 60, 50, 50] : DAY_A, { ago }); await settle(l); await l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, [40, 15]), ex('Remo', 50, 50)] }, 45);
        for (let n = 43; n >= 0; n--) if (n !== 31) await l.post({ day_name: 'Día B', exercises: [ex('Curl', 15)] }, n); let n = l.sent();
        ok('de los más viejos queda solo el total', await sum(44) === volume(60, 60, 60, 50, 50) && !(await one(44)).session.exercises && (await one(31)).session.exercises.length === 2, await one(44));
        await fix(l, [[0, 65]], { ago: 31 }); await settle(l); ok('corrige el 32: le llega', show((await one(31)).session) === '[Día A] Press 65/60/60 · Remo 50/50' && l.sent() === n + 1 && await l.queue() === 0, await one(31));
        await l.t.until(`__said.includes(${JSON.stringify(FIXED)})`); ok('y la app avisa, como siempre', await said(l, FIXED) === 1);
        await fix(l, [[0, 65]], { ago: 44 }); await settle(l); ok('corrige el 45: le llega el volumen nuevo', await sum(44) === volume(65, 60, 60, 50, 50) && await l.queue() === 0, await one(44));
        const before = await sum(45); n = l.sent(); await fix(l, [[0, 65]], { ago: 45 }); await settle(l); ok('con algo del link que ya no se puede ver: no se manda, y sale de la cola', await sum(45) === before && l.sent() === n && await l.queue() === 0, [await one(45), l.sent() - n]);
        // Un peso con la coma perdida, en "Revisá estos pesos"
        const D = await l.t.eval(ON(46)), was = await l.t.eval(`JSON.stringify(state.sessions.filter(s=>s.date==='${D}').map(s=>({coachRef:s.coachRef,exercises:s.exercises})))`);
        await l.t.eval(`{const c=commaState();c.days={'${D}':{unit:'kg',list:${was}}};state.sessions.find(s=>s.date==='${D}').exercises[0].sets[0].kg=72.5;save(['bm-coma',c],'bm-sessions')};await sendFixedDays()`); const c = await l.t.eval('commaState()');
        ok('el peso con la coma perdida, también: no hay que contarle nada', await sum(46) === volume(72.5, 60, 60, 50, 50) && !c.days && !c.tell, [await one(46), c]);
        l.say.api = oldWorker(l); n = l.sent(); const all = JSON.stringify(await l.all()); await fix(l, [[0, 70]], { ago: 44 }); await settle(l); ok('con el servidor anterior: no se manda, y sale de la cola', l.sent() === n && await l.queue() === 0 && JSON.stringify(await l.all()) === all, [l.sent() - n, await l.queue()]); await calm(l, ok);
    }),

    group('El link y la app guardan a la vez', async (ok) => {
        const l = await start(), more = (k) => l.post({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60, ...Array.from({ length: k }, (_, i) => [40 + i, 15])), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' }), ALL = '[Día A] Press 65/60/60/40x15 · Remo 50/50' + EXTRA;
        await finish(l, 0, DAY_A); await settle(l); l.say.api = meanwhile(1, () => more(1)); await fix(l, [[0, 65]]); await settle(l); let d = show(await l.day()), n = l.sent();
        ok('guarda el link justo antes de que llegue la corrección: quedan las dos cosas', d === ALL && n === 3 && await l.queue() === 0, [d, n]); await settle(l); ok('y no se manda de nuevo', l.sent() === n);
        // Tres veces seguidas: queda en la cola, como si no hubiera salido
        const raw = () => l.t.eval(`localStorage.getItem('bm-coach-outbox')`); l.say.api = meanwhile(3, (i) => l.post({ day_name: 'Día A', exercises: [ex('Press', 65, 60, 60, [40, 15], ...Array.from({ length: 3 - i }, (_, j) => [30 + j, 15])), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' })); await fix(l, [[2, 70]]); await l.t.eval('await _coachTurn'); d = show(await l.day());
        ok('cambia tres veces seguidas: queda en la cola, sin tocar lo del coach', d === '[Día A] Press 65/60/60/40x15/30x15/31x15/32x15 · Remo 50/50' + EXTRA && await l.queue() === 1 && !(await raw()).includes('"tried"'), [d, await raw()]);
        await settle(l); d = show(await l.day()); ok('y sale a la próxima, sin perder nada', d === '[Día A] Press 65/70/60/40x15/30x15/31x15/32x15 · Remo 50/50' + EXTRA && await l.queue() === 0, d);
        // Al revés: el link tiene la hoja abierta y la app manda justo antes
        const m = await start(); await finish(m, 0, DAY_A); await settle(m); const say = {}, k = await openLink(b, m.env, m.token, { onApi: (r, u) => say.api && say.api(r, u) }); await k.open(0); await k.addSet(0); await k.write(0, [[60, 8], [60, 8], [60, 8], [40, 15]]);
        say.api = meanwhile(1, async () => { await fix(m, [[0, 65]]); await settle(m); }); await k.save(); d = show(await m.day()); ok('la app corrige justo antes de que llegue lo del link: también', d === '[Día A] Press 65/60/60/40x15 · Remo 50/50', d);
        ok('y el link muestra cómo quedó', await k.t.eval(`state.alumnoSessions[0].exercises[0].sets.map(s=>s.kg).join()`) === '65,60,60,40');
        await k.open(0); await k.addSet(0); await k.write(0, [[65, 8], [60, 8], [60, 8], [40, 15], [35, 15]]); let kg = 66; say.api = meanwhile(3, async () => { await fix(m, [[0, ++kg]]); await settle(m); }); await k.t.tap('Guardar'); await k.t.until(`![...document.querySelectorAll('.fv-modal button')].some(x=>x.disabled&&x.className.includes('btn-full'))`);
        ok('tres veces seguidas: avisa, y la hoja queda abierta con lo escrito', await k.t.eval(`document.getElementById('flash').textContent`) === '⚠️ ' + await k.t.eval(`t('api_log_fail')`) && (await k.cards()).startsWith('Press: 65x8 60x8 60x8 40x15 35x15'), await k.cards());
        await k.save(); d = show(await m.day()); ok('y al guardar de nuevo entra todo', d === '[Día A] Press 69/60/60/40x15/35x15 · Remo 50/50', d);
        // El servidor anterior no mira la versión: todo sigue como hasta ahora
        l.say.api = oldWorker(l); await fix(l, [[4, 75]]); await settle(l); d = show(await l.day()); ok('con el servidor anterior, la corrección le llega igual', d === '[Día A] Press 65/70/75/40x15/30x15/31x15/32x15 · Remo 50/50' + EXTRA && await l.queue() === 0, d);
        await calm(l, ok); await calm(m, ok); await calm(k, ok);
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
    }),

    // ── Corregir, borrar y sumar (A-45) ──
    ...[['sin nada en el link', '', ''], ['con algo en el link', '/40x15', EXTRA]].map(([how, X, E]) => group('Lo que cambia le llega, ' + how, async (ok) => {
        const l = await start(), mine = [ex('Press', 60, 60, 60, ...(X ? [[40, 15]] : [])), ex('Remo', 50, 50)], B = ex('Curl', 15, 15), more = { rpe: 8, note: 'cansado' };
        const CASES = [
            ['corrige una serie', (ago) => fix(l, [[0, 65]], { ago }), `[Día A] Press 65/60/60${X} · Remo 50/50${E}`],
            ['borra una serie', (ago) => fix(l, [], { ago, del: [0] }), `[Día A] Press 60/60${X} · Remo 50/50${E}`],
            ['borra un ejercicio', (ago) => fix(l, [], { ago, del: [0, 0, 0] }), `[Día A] ${X ? 'Press 40x15 · ' : ''}Remo 50/50${E}`],
            ['suma algo de Libre', (ago) => free(l, 'Dominadas', 20, 10, { ago }), `[Día A] Press 60/60/60${X} · Remo 50/50 · Dominadas 20x10${E}`],
            ['deja aparte algo de Libre', (ago) => free(l, 'Dominadas', 20, 10, { ago, more: 'aparte' }), `[Día A] Press 60/60/60${X} · Remo 50/50${E}`],
            ['borra uno de dos entrenos', (ago) => erase(l, { ago, name: 'Día B' }), `[Día A] Press 60/60/60${X} · Remo 50/50${E}`]
        ];
        for (let n = 0; n < CASES.length; n++) await finish(l, 0, DAY_A, { ago: n + 1 });
        await finish(l, 1, [15, 15], { ago: CASES.length }); await settle(l);
        if (X) for (let n = 0; n < CASES.length; n++) await l.post(n < CASES.length - 1 ? { day_name: 'Día A', exercises: mine, ...more } : { day_name: 'Día A + Día B', exercises: [...mine, B], ...more }, n + 1);
        for (const [n, [what, go, want]] of CASES.entries()) { await go(n + 1); await settle(l); const d = show(await l.day(n + 1)); ok(what, d === want, d); }
        const n = l.sent(); await settle(l); ok('y nada queda pendiente ni sale de nuevo', l.sent() === n && await l.queue() === 0, [l.sent() - n, await l.queue()]); await calm(l, ok);
    })),

    group('Un día que se borra y se vuelve a cargar', async (ok) => {
        const l = await start(), WRONG = [600, 60, 60, 50, 50], TWO = [60, 60, null, 50, 50], seen = async (ago) => show(await l.day(ago)); await listen(l);
        for (const ago of [1, 2, 3, 4]) await finish(l, 0, WRONG, { ago }); await settle(l); let n = l.sent();
        await l.post({ day_name: 'Día A', exercises: [ex('Press', 600, 60, 60, [40, 15]), ex('Remo', 50, 50)], rpe: 8, note: 'cansado' }, 3);
        for (const ago of [1, 2, 3]) await erase(l, { ago }); await fix(l, [], { ago: 4, del: [0, 0, 0, 0, 0] }); await settle(l);
        ok('no se manda nada, y el coach lo sigue viendo', l.sent() === n && await l.queue() === 0 && await seen(1) === '[Día A] Press 600/60/60 · Remo 50/50' && await seen(4) === await seen(1), [l.sent() - n, await seen(1)]);
        ok('el teléfono recuerda los cuatro días', (await l.t.eval('coachBox().gone')).map((x) => x.was.exercises[0].sets[0].kg).join() === '600,600,600,600');
        await finish(l, 0, TWO, { ago: 1 }); await settle(l); ok('lo carga bien: queda como en el teléfono', await seen(1) === '[Día A] Press 60/60 · Remo 50/50', await seen(1));
        await finish(l, 1, [15, 15], { ago: 2 }); await settle(l); ok('hace otro día de la rutina: queda solo ese', await seen(2) === '[Día B] Curl 15/15', await seen(2));
        await finish(l, 0, TWO, { ago: 3 }); await settle(l); ok('lo que había cargado en el link no se pierde', await seen(3) === '[Día A] Press 60/60/40x15 · Remo 50/50' + EXTRA, await seen(3));
        await finish(l, 0, TWO, { ago: 4 }); await settle(l); ok('después de borrarle la última serie, igual', await seen(4) === '[Día A] Press 60/60 · Remo 50/50', await seen(4));
        await sleep(2400); ok('sin avisos de que se corrigió', await said(l, FIXED) === 0 && (await l.t.eval('coachBox().gone')).length === 0); await calm(l, ok);
    }),

    group('Sin señal: corregir, borrar y volver a cargar', async (ok) => {
        const l = await start(), seen = async (ago) => show(await l.day(ago)); await finish(l, 0, DAY_A, { ago: 1 }); await finish(l, 0, DAY_A, { ago: 4 }); await settle(l); let n = l.sent(); l.p.net.api = false;
        await fix(l, [[0, 65]], { ago: 1 }); await settle(l); await fix(l, [[2, 70]], { ago: 1, del: [2] }); await settle(l);            // dos correcciones del mismo día
        await finish(l, 0, DAY_A, { ago: 2 }); await settle(l); await erase(l, { ago: 2 }); await settle(l);                              // entrena y lo borra
        await finish(l, 0, [600, 60, 60, 50, 50], { ago: 3 }); await erase(l, { ago: 3 }); await finish(l, 1, [15, 15], { ago: 3 }); await settle(l);   // y otro que rehace
        await erase(l, { ago: 4 }); await finish(l, 1, [15, 15], { ago: 4 }); await settle(l); ok('todo espera', l.sent() === n && await l.queue() === 3, [l.sent() - n, await l.queue()]);
        l.p.net.api = true; await settle(l); ok('las dos correcciones salen juntas, con el resultado final', await seen(1) === '[Día A] Press 65/70 · Remo 50/50', await seen(1));
        ok('el que borró antes de que saliera no le llega', await seen(2) === '(nada)', await seen(2)); ok('el que rehízo le llega como quedó', await seen(3) === '[Día B] Curl 15/15', await seen(3));
        ok('borrado lo que ya tenía y hecho otro: solo el nuevo', await seen(4) === '[Día B] Curl 15/15', await seen(4)); ok('un envío por día', l.sent() - n === 3 && await l.queue() === 0, l.sent() - n); await calm(l, ok);
    }),

    group('Se corta la respuesta de una corrección', async (ok) => {
        const l = await start(), seen = async (ago) => show(await l.day(ago)); for (const ago of [1, 2, 3]) await finish(l, 0, DAY_A, { ago }); await settle(l);
        const cut = async (fn) => { l.say.api = lostAnswer(l); await fn(); await settle(l); }, back = async () => { l.say.api = null; await settle(l); };
        await cut(() => fix(l, [[0, 65]], { ago: 1 })); await fix(l, [[2, 70]], { ago: 1 }); await settle(l); await back(); ok('corrige dos veces: queda la última, sin repetir', await seen(1) === '[Día A] Press 65/70/60 · Remo 50/50', await seen(1));
        await cut(() => fix(l, [], { ago: 2, del: [0] })); await fix(l, [], { ago: 2, del: [0] }); await settle(l); await back(); ok('borra dos series, de a una', await seen(2) === '[Día A] Press 60 · Remo 50/50', await seen(2));
        await cut(() => fix(l, [[0, 65]], { ago: 3 })); await erase(l, { ago: 3 }); await settle(l); await back(); await finish(l, 0, [70, 70, null, 50, 50], { ago: 3 }); await settle(l);
        ok('corrige, borra el día y lo carga de nuevo', await seen(3) === '[Día A] Press 70/70 · Remo 50/50', await seen(3)); await calm(l, ok);
    }),

    group('El cardio de la rutina', async (ok) => {
        const l = await start(), seen = async (ago) => show(await l.day(ago)); await listen(l); await finish(l, 2, [15, 15], { ago: 1, min: 20 }); await finish(l, 2, [], { ago: 3, min: 20 }); await settle(l);
        ok('le llegó', await seen(1) === '[Día C] Curl 15/15 · Cinta 20 min' && await seen(3) === '[Día C] Cinta 20 min', [await seen(1), await seen(3)]);
        await cardio(l, 1, 25); await settle(l); ok('corrige los minutos', await seen(1) === '[Día C] Curl 15/15 · Cinta 25 min', await seen(1));
        await cardio(l, 1, 0, 2); await settle(l); ok('le cambia la fecha: sale de un día y entra en el otro', await seen(1) === '[Día C] Curl 15/15' && await seen(2) === '[Día C] Cinta 25 min', [await seen(1), await seen(2)]);
        await cardio(l, 2, 0, 1); await settle(l); ok('y lo vuelve a poner', await seen(1) === '[Día C] Curl 15/15 · Cinta 25 min', await seen(1)); ok('el día que quedó sin nada se recuerda', (await l.t.eval('coachBox().gone')).length === 1);
        await cardio(l, 1); await settle(l); ok('lo borra', await seen(1) === '[Día C] Curl 15/15', await seen(1));
        const n = l.sent(); await l.t.eval(`state.cardioSessions.unshift({id:5,date:todayStr(),sport:'running',duration:600,calories:9,met:9,level:1,customName:'Cinta',fromRoutine:true});saveCardio()`); await cardio(l, 0, 30); await settle(l);
        ok('uno de una versión anterior, que no dice de qué rutina es, no se manda', l.sent() === n && await seen(0) === '(nada)', await seen(0)); await calm(l, ok);
    }),

    group('Dos coaches', async (ok) => {
        const l = await start(), { shares: [s2] } = await makeCoach(b, l.env, 'Beto', ['Prueba'], [day('Piernas', ['Sentadilla', 2]), day('Hombros', ['Vuelos', 2])]); await l.t.eval(`{const s=await apiGetShareByToken('${s2.token}');linkCoachRoutine(Object.assign({share_token:'${s2.token}'},s.routine),true,s)}`); await settle(l);
        const his = async () => show(((await call(l.env, 'GET', '/api/shares/' + s2.token)).body.sessions || [])[0]), posts = () => l.p.log.filter((x) => x.startsWith('POST') && x.includes(s2.token)).length, at = async (token) => l.t.eval(`state.customRoutines.findIndex(r=>r.coach&&r.coach.token==='${token}')`);
        await finish(l, 0, DAY_A, { plan: await at(l.token) }); await finish(l, 0, [100, 100], { plan: await at(s2.token) }); await settle(l); ok('cada uno ve lo suyo', show(await l.day()) === A && await his() === '[Piernas] Sentadilla 100/100', [show(await l.day()), await his()]);
        let [n, m] = [l.sent(), posts()]; await fix(l, [[0, 65]]); await settle(l); ok('corrige lo de uno: al otro no le sale nada', show(await l.day()) === '[Día A] Press 65/60/60 · Remo 50/50' && l.sent() === n + 1 && posts() === m, [show(await l.day()), l.sent() - n, posts() - m]);
        [n, m] = [l.sent(), posts()]; await fix(l, [[2, 110]], { name: 'Piernas' }); await settle(l); ok('y al revés', await his() === '[Piernas] Sentadilla 100/110' && l.sent() === n && posts() === m + 1, [await his(), l.sent() - n, posts() - m]); await calm(l, ok);
    }),

    group('Libras, más de 12 series y la coma', async (ok) => {
        const l = await start(), seen = async (ago) => show(await l.day(ago)); await finish(l, 0, [62.5, 60, 60, 50, 50], { ago: 1 }); await finish(l, 3, Array(14).fill(80), { ago: 2 }); await settle(l);
        await fix(l, [[26, 85]], { ago: 2, name: 'Largo' }); await settle(l); ok('corrige la serie 14', await seen(2) === `[Largo] Press ${Array(12).fill(80).join('/')} · Press 80/85`, await seen(2));
        await fix(l, [], { ago: 2, name: 'Largo', del: [0, 0, 0] }); await settle(l); ok('borra tres: quedan 11 en una sola entrada', await seen(2) === `[Largo] Press ${Array(10).fill(80).join('/')}/85`, await seen(2));
        await l.t.eval(`setTrainingUnit('lbs')`); let n = l.sent(); await settle(l); ok('pasar a libras no manda nada', l.sent() === n);
        await fix(l, [[3, 9]], { ago: 1 }); await settle(l); ok('en libras, corrige unas reps: los kilos de las demás no cambian', await seen(1) === '[Día A] Press 62.5/60x9/60 · Remo 50/50', await seen(1));
        await fix(l, [[0, 135]], { ago: 1 }); await settle(l); ok('y un peso en libras le llega en kilos', await seen(1) === '[Día A] Press 61.2/60x9/60 · Remo 50/50', await seen(1)); await l.t.eval(`setTrainingUnit('kg')`);
        // Falta mandarle los pesos corregidos en "Revisá estos pesos" y además se corrige otra cosa de ese día
        await finish(l, 0, [725, 60, 60, 50, 50], { ago: 5 }); await settle(l); l.p.net.api = false; const D = await l.t.eval(ON(5)), was = await l.t.eval(`JSON.stringify(state.sessions.filter(s=>s.date==='${D}').map(s=>({coachRef:s.coachRef,exercises:s.exercises})))`);
        await l.t.eval(`{const c=commaState();c.days={'${D}':{unit:'kg',list:${was}}};state.sessions.find(s=>s.date==='${D}').exercises[0].sets[0].kg=72.5;save(['bm-coma',c],'bm-sessions')}`); await fix(l, [[3, 9]], { ago: 5 }); await settle(l);
        l.p.net.api = true; await settle(l); await l.t.eval('await sendFixedDays()'); const c = await l.t.eval('commaState()'); ok('con la coma sin mandar: le llega todo corregido, y no hay que contarle nada', await seen(5) === '[Día A] Press 72.5/60x9/60 · Remo 50/50' && !c.days && !c.tell, [await seen(5), c]); await calm(l, ok);
    }),

    group('Convive con una versión anterior y con otra copia abierta', async (ok) => {
        const l = await start(); await finish(l, 0, DAY_A); await settle(l); await l.post({ day_name: 'Día B', exercises: [ex('Curl', 15, 15)], note: 'desde el link' });
        await fix(l, [[0, 65]]); await settle(l); let d = show(await l.day()); ok('un link sin actualizar pisó el día: la próxima corrección repone lo de la app', d === '[Día B + Día A] Curl 15/15 · Press 65/60/60 · Remo 50/50 · nota "desde el link"', d);
        // La otra corrige cuando ya ve lo de esta: una persona no lo hace en el mismo instante
        const z = { ...l, t: await l.p.tab() }; await z.t.go(); await settle(z); await fix(l, [[2, 70]]); await settle(l); await z.t.until(`(pullAll(),state.sessions[0].exercises[0].sets[1].kg===70&&!coachOutbox().length)`); await fix(z, [[4, 75]]); await settle(z); d = show(await l.day());
        ok('dos copias corrigen el mismo entreno: van las dos correcciones', d === '[Día B + Día A] Curl 15/15 · Press 65/70/75 · Remo 50/50 · nota "desde el link"' && await l.queue() === 0, d); await calm(l, ok); await calm(z, ok);
    }),

    // Las dos copias escriben la cola entera, y puede quedar lo de la otra: acá se la pisa a mano, sin señal para que no salga antes
    group('Lo que una copia deja para mandar no lo pisa la otra', async (ok) => {
        const l = await start(), z = { ...l, t: await l.p.tab() }, day = async (n = 0) => show(await l.day(n)), box = (l) => l.t.eval(`localStorage.getItem('bm-coach-outbox')`); await z.t.go(); await finish(l, 0, DAY_A); await settle(l); await settle(z);
        const over = async (text) => { await settle(z); await l.t.eval(`localStorage.setItem('bm-coach-outbox',${JSON.stringify(text)})`); await z.t.until(`localStorage.getItem('bm-coach-outbox')===${JSON.stringify(text)}`); l.p.net.api = true; await settle(z); };
        l.p.net.api = false; await fix(z, [[4, 75]]); await over('[]'); let d = await day(), n = l.sent(); ok('corrigió un peso: le llega', d === '[Día A] Press 60/60/75 · Remo 50/50' && await l.queue() === 0, d);
        await settle(z); await settle(l); ok('y no se manda otra vez', l.sent() === n, l.sent() - n);
        l.p.net.api = false; await fix(l, [[0, 65]]); await settle(l); const older = await box(l); await z.t.until('state.sessions[0].exercises[0].sets[0].kg===65||(pullAll(),false)'); await fix(z, [[2, 70]]); await over(older); d = await day();
        ok('queda la corrección anterior de la otra copia: van las dos', d === '[Día A] Press 65/70/75 · Remo 50/50' && await l.queue() === 0, d);
        l.p.net.api = false; await finish(z, 1, [15, 15], { ago: 1 }); await over('[]'); d = await day(1); ok('un entreno recién terminado: le llega', d === '[Día B] Curl 15/15', d);
        // La otra copia lo mandó por esta: no se repite, y lo que vino después desde el link queda
        n = l.sent(); await l.t.eval(`navigator.locks.request('bm-coach',()=>new Promise(r=>{window.__free=r}));0`); await l.t.until(`!!window.__free`); await fix(z, [[0, 66]]); await l.t.until(`coachOutbox().length===1`); await l.t.eval('await sendCoachOutbox()');
        const his = await l.day(); await l.post({ day_name: his.day_name, exercises: his.exercises, note: 'desde el link' }); await l.t.eval('__free()'); await settle(z); d = await day();
        ok('si ya la mandó la otra, no se manda de nuevo', d === '[Día A] Press 66/70/75 · Remo 50/50 · nota "desde el link"' && l.sent() === n + 1 && await l.queue() === 0, [d, l.sent() - n]);
        await calm(l, ok); await calm(z, ok);
    }),

    group('Un corte justo después de sumar o corregir', async (ok) => {
        const wait = async (l, fn) => { for (const till = Date.now() + PATIENCE; Date.now() < till && !fn((await l.t.eval(KEPT)).filter((r) => r.done));) await sleep(20); };
        const l = await start(); await visible(l.t); await finish(l, 0, DAY_A); await settle(l); let snap = await l.t.eval(SNAP); l.p.net.api = false; await free(l, 'Dominadas', 20, 10); await settle(l);
        await wait(l, (r) => r.some((x) => x.coach && x.s && x.s.exercises.some((e) => e.exercise === 'Dominadas'))); await crash(l.t, snap, () => { l.p.net.api = true; }); await l.t.until(`state.sessions.length===1&&state.sessions[0].exercises.length===3`); await l.t.until('!coachOutbox().length'); await settle(l);
        let d = show(await l.day()); ok('sumó algo de Libre: vuelve, y le llega', d === '[Día A] Press 60/60/60 · Remo 50/50 · Dominadas 20x10', d); await calm(l, ok);
        const m = await start(); await visible(m.t); snap = await m.t.eval(SNAP); await finish(m, 0, DAY_A); await settle(m); m.p.net.api = false; await fix(m, [[0, 65]]); await settle(m);
        await wait(m, (r) => r.some((x) => x.coach && x.s && x.s.exercises[0].sets[0].kg === 65)); await crash(m.t, snap, () => { m.p.net.api = true; }); await m.t.until('state.sessions.length===1'); await m.t.until('!coachOutbox().length'); await settle(m);
        d = show(await m.day()); ok('corrigió uno recién terminado: vuelve corregido, y le llega', d === '[Día A] Press 65/60/60 · Remo 50/50', d); await calm(m, ok);
    }),

    group('Los avisos', async (ok) => {
        const l = await start(), SENT = 'Entrenamiento enviado a tu coach'; await listen(l); await finish(l, 0, DAY_A); await l.t.until(`__said.includes(${JSON.stringify(SENT)})`); await l.t.eval('__said.length=0'); await fix(l, [[0, 65]]); await l.t.until(`__said.includes(${JSON.stringify(FIXED)})`); ok('al corregir', true);
        await free(l, 'Dominadas', 20, 10); await l.t.until(`__said.includes(${JSON.stringify(SENT)})`); ok('al sumar algo de Libre, el de siempre', await said(l, FIXED) === 1);
        await fix(l, []); await settle(l); l.p.net.api = false; await fix(l, [[0, 70]]); await settle(l); await sleep(2400); ok('sin cambios o sin señal, ninguno', await said(l, FIXED) === 1 && await said(l, SENT) === 1, await l.t.eval('__said'));
        l.p.net.api = true; await settle(l); for (const [lang, msg] of [['en', 'Your coach can now see the corrected workout'], ['pt', 'Seu coach já vê o treino corrigido']]) { await l.t.eval(`localStorage.setItem('bm-lang','${lang}')`); await l.t.go(); await settle(l); await listen(l); await fix(l, [[0, lang === 'en' ? 71 : 72]]); await l.t.until(`__said.includes(${JSON.stringify(msg)})`); ok('en ' + lang, await said(l, msg) === 1); }
        await calm(l, ok);
    }),

    // ── El link, abierto desde antes de que la app mandara algo ──
    group('El link vuelve a leer el día antes de guardar', async (ok) => {
        const l = await start(), open = async () => openLink(b, l.env, l.token), day = async () => show(await l.day()), wipe = async () => { await erase(l); await settle(l); await l.t.eval('saveCoachBox({out:[],gone:[]})'); await call(l.env, 'POST', l.path + '/sessions', { date: await l.t.eval('todayStr()') }); };
        let k = await open(); await finish(l, 0, DAY_A); await settle(l); await k.open(1); await k.write(0, [[15, 8], [15, 8]]); await k.save(); let d = await day();
        ok('Día A en la app y Día B en el link: quedan los dos', d === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15', d);
        const marks = await k.t.eval(`[...document.querySelectorAll('.alumno-day-block')].slice(0,2).map(x=>x.querySelector('button').className.includes('btn-secondary')).join()`); ok('y el link muestra los dos como hechos', marks === 'true,true', marks); await calm(k, ok);
        await fix(l, [[0, 65]]); await settle(l); await k.open(0); await k.addSet(0); await k.write(0, [[60, 8], [60, 8], [60, 8], [40, 15]]); await k.t.eval(`document.querySelector('.fv-modal textarea').value='cansado';[...document.querySelectorAll('.fv-modal button')].find(x=>x.textContent===t('al_rpe_8')).click()`); await k.save(); d = await day();
        ok('la app corrigió un peso y el link agrega una serie: van las dos cosas', d === '[Día A + Día B] Press 65/60/60/40x15 · Remo 50/50 · Curl 15/15' + EXTRA, d);
        await fix(l, [[2, 70]]); await settle(l); d = await day(); ok('y la app sigue corrigiendo sin perder lo del link', d === '[Día A + Día B] Press 65/70/60/40x15 · Remo 50/50 · Curl 15/15' + EXTRA, d);
        // El mismo entreno en los dos, con el link abierto desde antes
        await wipe(); k = await open(); await finish(l, 0, [62.5, 62.5, 65, 50, 50]); await settle(l); await k.open(0); await k.write(0, [[60, 8], [60, 8], [60, 8]]); await k.write(1, [[50, 8], [50, 8]]); await k.t.eval(`document.querySelector('.fv-modal textarea').value='cansado'`); await k.save(); d = await day();
        ok('el mismo entreno en los dos: valen los pesos de la app, y queda la nota', d === '[Día A] Press 62.5/62.5/65 · Remo 50/50 · nota "cansado"', d);
        await wipe(); k = await open(); await finish(l, 0, DAY_A); await settle(l); await k.open(0); await k.save('Solo marcar'); d = await day(); ok('"Solo marcar que entrené" no borra lo de la app', d === A, d); await calm(k, ok); await calm(l, ok);
    }),

    group('El link: sin señal, respuestas que no vuelven y sin cambios', async (ok) => {
        const l = await start(), say = {}, bodies = [], k = await openLink(b, l.env, l.token, { onApi: (r, u) => { if (isPost(r)) bodies.push(r.postData); return say.api && say.api(r, u); } }), day = async () => show(await l.day()), T = await l.t.eval('todayStr()');
        const tries = async () => { await k.t.tap('Guardar'); await k.t.until(`![...document.querySelectorAll('.fv-modal button')].some(x=>x.disabled&&x.className.includes('btn-full'))`); return k.t.eval(`(document.querySelector('.fv-modal')?'abierta':'cerrada')+' · '+document.getElementById('flash').textContent`); }, sheet = () => k.cards(), W = 'Press: 61x8 60x8 60x8 | Remo: 50x8 50x8';
        await k.open(0); await k.write(0, [[61, 8], [60, 8], [60, 8]]); await k.write(1, [[50, 8], [50, 8]]);
        for (const [why, api, msg] of [['sin señal', () => 'cut', 'api_offline'], ['con error del servidor', () => ({ status: 500, body: {} }), 'api_log_fail'], ['si la respuesta no se entiende', (r) => (isPost(r) ? null : { status: 200, body: { ok: true } }), 'api_log_fail']]) { say.api = api; const s = await tries(); ok(why + ': avisa, y la hoja queda abierta con lo escrito', s === 'abierta · ⚠️ ' + await k.t.eval(`t('${msg}')`) && await sheet() === W && await day() === '(nada)', [s, await sheet(), await day()]); }
        ok('si no se puede mirar, no se manda', bodies.length === 0, bodies);
        // Le llegó, pero no volvió la respuesta: agrega una serie y guarda de nuevo
        say.api = lostAnswer(l); await tries(); say.api = null; ok('se corta la respuesta: la hoja sigue abierta', await sheet() === W && await day() === '[Día A] Press 61/60/60 · Remo 50/50', await day());
        ok('el primer registro sale igual que antes', bare(bodies[0]) === JSON.stringify({ date: T, day_name: 'Día A', exercises: [ex('Press', 61, 60, 60), ex('Remo', 50, 50)] }).replace(/"kg":(\d+),"reps":(\d+)/g, '"kg":"$1","reps":"$2"'), bodies[0]);
        await k.addSet(0); await k.write(0, [[61, 8], [60, 8], [60, 8], [40, 15]]); await k.save(); let d = await day(); ok('y al guardar de nuevo no se repite nada', d === '[Día A] Press 61/60/60/40x15 · Remo 50/50', d);
        const n = bodies.length; await k.open(0); await k.save(); ok('guardar sin cambios: se cierra y no manda nada', bodies.length === n && await day() === d, bodies.length - n);
        // La hoja quedó abierta desde ayer
        await k.t.eval(`window.__t=todayStr;todayStr=()=>perfAddDays(__t(),-1)`); await k.open(1); await k.write(0, [[15, 8], [15, 8]]); await k.t.eval('todayStr=__t;0'); await k.save(); d = await day(); ok('abierta desde ayer: va a hoy, junto con lo de hoy', d === '[Día A + Día B] Press 61/60/60/40x15 · Remo 50/50 · Curl 15/15' && !await l.day(1), d);
        await calm(k, ok);
    })
]);
end();
