// Que un entrenamiento no se pierda ni se altere sin avisar (auditoría dic 2026: A-1, A-2, A-4, A-5)
// y que al coach le llegue el día completo, una sola vez y solo lo entrenado con su rutina.
import { browser, makeEnv, makeCoach, PATIENCE, ready, call, seed, sleep, suite, SYNC } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('que no se pierda un entreno');

const ROUTINES = `switchTab('routines')`;
// Escribe en las primeras n series de la pantalla, como si fuera con los dedos
const fill = (n, kg = '80', reps = '8') => `(()=>{const set=(i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))};const r=[...document.querySelectorAll('#view-routines .rt-set-row')].slice(0,${n});r.forEach(x=>{const [k,p]=x.querySelectorAll('input');${kg === null ? '' : `set(k,'${kg}');`}${reps === null ? '' : `set(p,'${reps}');`}});return r.length})()`;
const COUNT = `Object.values(state.routineSession.exercises||{}).flat().filter(s=>s.kg!==''&&s.reps!=='').length`;
const DRAFT = `(()=>{const d=JSON.parse(localStorage.getItem('bm-routine-draft')||'null');return d?Object.values(d.exercises).flat().filter(s=>s.kg!==''&&s.reps!=='').length:0})()`;
const ON_SCREEN = `[...document.querySelectorAll('#view-routines .rt-set-row')].filter(x=>[...x.querySelectorAll('input')].every(i=>i.value!=='')).length`;
const SAVED = `JSON.parse(localStorage.getItem('bm-sessions'))`;
const setsOf = (s) => s.exercises.reduce((n, e) => n + e.sets.length, 0);
const pickPlan = (i) => `(()=>{const s=document.querySelector('#view-routines select');s.value='${i}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`;
const TODAY = `todayStr()`;
const MERGE = 'Ya entrenaste hoy';
const day = (name, ex, kg = 0) => ({ name, exercises: ex.map((n) => ({ name: n, kind: 'strength', sets: 3, reps: '8', ...(kg ? { kg } : {}) })) });
const PLAN_A = [day('A1', ['Sentadilla', 'Press de banca']), day('A2', ['Peso muerto', 'Remo con barra'])];
const PLAN_B = [day('B1', ['Dominadas', 'Fondos']), day('B2', ['Hip thrust', 'Curl con barra']), day('B3', ['Prensa'])];
const posts = (p, token) => p.log.filter((x) => x === 'POST /api/shares/' + token + '/sessions').length;
const link = (token) => `(async()=>{const s=await apiGetShareByToken('${token}');linkCoachRoutine(Object.assign({share_token:'${token}'},s.routine),true,s)})()`;
// La cola del coach se vacía recién cuando el servidor confirmó el envío
const sent = (t) => t.until(`!document.body.innerText.includes('${MERGE}') && !coachOutbox().length`);
const coachDay = async (env, token) => ((await call(env, 'GET', '/api/shares/' + token)).body.sessions || []);

// Dos coaches y un alumno con las dos rutinas, además de la propia
async function twoCoaches() {
    const env = makeEnv();
    const [a, z] = await Promise.all([makeCoach(b, env, 'Ana', ['Prueba'], PLAN_A), makeCoach(b, env, 'Beto', ['Prueba'], PLAN_B)]);
    const { p, t } = await ready(b, { env });
    await t.eval(`await ${link(a.shares[0].token)}`); await t.eval(`await ${link(z.shares[0].token)}`);
    return { env, p, t, A: a.shares[0], B: z.shares[0], coachA: a };
}

await Promise.all([
    group('A-1: mirar otro día o plan no borra el entreno en curso', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() });
        await t.eval(ROUTINES); await t.eval(fill(6));
        ok('hay 6 series anotadas', await t.eval(COUNT) === 6 && await t.eval(DRAFT) === 6);
        const first = await t.eval('state.activeRoutineIdx');
        await t.tap('Siguiente ▶'); await sleep(100);
        ok('al mirar el día siguiente siguen las 6 series y el borrador', await t.eval(COUNT) === 6 && await t.eval(DRAFT) === 6, [await t.eval(COUNT), await t.eval(DRAFT)]);
        ok('ese día se puede mirar, con sus ejercicios', await t.eval(`state.user.routinePlan[(${first}+1)%4].exercises.every(e=>document.getElementById('view-routines').innerText.includes(e.name))`));
        ok('y ofrece volver al que está en curso', (await t.text('#view-routines')).includes('EN CURSO'));
        await t.tap('◀ Anterior'); await sleep(100);
        ok('al volver, las 6 series están en pantalla', await t.eval(ON_SCREEN) === 6, await t.eval(ON_SCREEN));
        await t.tap('Siguiente ▶'); await t.tap('Siguiente ▶'); await t.tap('SEGUIR ENTRENANDO'); await sleep(150);
        ok('"Seguir entrenando" lleva al día en curso', await t.eval(ON_SCREEN) === 6 && await t.eval('state.activeRoutineIdx % 4') === first % 4);
        await t.tap('Siguiente ▶'); await t.eval(`switchTab('home')`); await sleep(100); await t.tap('SEGUIR ENTRENANDO'); await sleep(150);
        ok('desde Inicio también', await t.eval(ON_SCREEN) === 6, await t.eval(ON_SCREEN));
        // Otro plan, y uno nuevo importado a mitad del entreno
        await t.eval(`saveImportedRoutine({name:'Importada',days:[{name:'Día X',exercises:[{name:'Prensa',sets:3,reps:'10'}]}]})`); await sleep(100);
        ok('importar una rutina a mitad del entreno no lo borra', await t.eval(COUNT) === 6 && await t.eval(DRAFT) === 6, [await t.eval(COUNT), await t.eval(DRAFT)]);
        await t.eval(pickPlan(0)); await t.eval(pickPlan(1)); await t.eval(pickPlan(0)); await sleep(100);
        ok('cambiar de plan en el selector tampoco', await t.eval(COUNT) === 6 && await t.eval(DRAFT) === 6, [await t.eval(COUNT), await t.eval(DRAFT)]);
        // Recargar mirando otro plan: vuelve al que está en curso
        await t.eval(pickPlan(1)); await t.go(); await t.eval(ROUTINES); await sleep(100);
        ok('si se cierra mirando otro plan, al abrir vuelve al entreno en curso', await t.eval(ON_SCREEN) === 6, await t.eval(ON_SCREEN));
        await t.eval(`state.lang='en';saveLang()`); await t.go(); await t.eval(ROUTINES); await sleep(100);
        ok('cambiar de idioma a mitad del entreno no lo borra', await t.eval(ON_SCREEN) === 6 && await t.eval(DRAFT) === 6, await t.eval(ON_SCREEN));
        // Descartar es a propósito y tiene deshacer
        await t.tap('Next ▶'); const n0 = (await t.eval(SAVED)).length;
        await t.eval(`[...document.querySelectorAll('#view-routines .btn-danger')].pop().click()`); await sleep(100);
        ok('descartar desde la tarjeta libera el día', await t.eval(COUNT) === 0 && await t.eval(`document.querySelectorAll('#view-routines .rt-set-row').length`) > 0);
        await t.eval(`document.querySelector('#undo-bar button').click()`); await sleep(100);
        ok('y "Deshacer" lo trae de vuelta', await t.eval(COUNT) === 6 && await t.eval(DRAFT) === 6 && (await t.eval(SAVED)).length === n0);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-1: se termina desde la tarjeta mirando otro plan', async (ok) => {
        const { env, p, t, A, B, coachA } = await twoCoaches();
        await t.eval(ROUTINES); await t.eval(pickPlan(1)); await sleep(100);
        ok('arranca en el día 1 de Ana', (await t.text('#view-routines .rt-day-banner')).includes('A1'));
        await t.eval(fill(6, '100', '5'));
        await t.eval(pickPlan(2)); await sleep(100);
        ok('mirando la rutina de Beto', (await t.text('#view-routines .rt-day-banner')).includes('B1'));
        // Mientras tanto Ana cambia la rutina: no se pisa lo que se está entrenando
        await coachA.t.eval(`await api('PUT','/api/routines/${A.id}',{plan:${JSON.stringify([day('A1', ['Zancadas']), PLAN_A[1]])}})`);
        await t.eval(SYNC);
        ok('un cambio del coach no pisa la rutina en curso aunque se mire otra', await t.eval(`state.customRoutines[0].plan[0].exercises[0].name`) === 'Sentadilla', await t.eval(`state.customRoutines[0].plan[0].exercises[0].name`));
        p.log.length = 0;
        await t.tap('Guardar sesión'); await sent(t);
        const s = (await t.eval(SAVED))[0];
        ok('se guarda con su día y sus series', s.day === 'A1' && setsOf(s) === 6, s.day);
        const [da, db] = [await coachDay(env, A.token), await coachDay(env, B.token)];
        ok('le llega a Ana', da.length === 1 && da[0].day_name === 'A1' && da[0].exercises.length === 2, da);
        ok('a Beto no le llega nada', db.length === 0 && posts(p, B.token) === 0, db);
        ok('con un solo envío', posts(p, A.token) === 1, p.log);
        await t.eval(`closeShareModal();${ROUTINES}`); await sleep(100);
        ok('queda en el día siguiente de Ana', (await t.text('#view-routines .rt-day-banner')).includes('A2'), await t.text('#view-routines .rt-day-banner'));
        await t.eval(pickPlan(2)); await sleep(100);
        ok('y Beto sigue en su día 1', (await t.text('#view-routines .rt-day-banner')).includes('B1'), await t.text('#view-routines .rt-day-banner'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-1: la baja de otro coach no mueve el entreno en curso', async (ok) => {
        const { env, t, A, B, coachA } = await twoCoaches();
        await t.eval(ROUTINES); await t.eval(pickPlan(2)); await sleep(80); await t.eval(fill(6, '20', '9'));
        await coachA.t.eval(`await api('DELETE','/api/routines/${A.id}')`);
        await t.eval(SYNC); await t.eval(ROUTINES); await sleep(100);
        ok('sigue en pantalla el entreno de Beto', await t.eval(ON_SCREEN) === 6 && (await t.text('#view-routines .rt-day-banner')).includes('B1'), await t.text('#view-routines .rt-day-banner'));
        await t.eval('finishRoutineSession()'); await sent(t);
        ok('y le llega a Beto', (await coachDay(env, B.token)).length === 1);
    }),

    group('A-2: se guarda apenas termina, y se une después si lo elige', async (ok) => {
        const { env, p, t, A } = await twoCoaches();
        const other = `state.sessions.unshift({id:1,date:${TODAY},day:'Libre',duration:20,exercises:[{exercise:'Sentadilla',sets:[{kg:30,reps:10}]}]});saveSessions()`;
        await t.eval(other); const n0 = (await t.eval(SAVED)).length;
        await t.eval(ROUTINES); await t.eval(pickPlan(1)); await t.eval(fill(6, '100', '5'));
        p.log.length = 0; await t.eval('finishRoutineSession()'); await sleep(150);
        ok('aparece la pregunta', (await t.text()).includes(MERGE));
        await t.go(); await sent(t);
        const all = await t.eval(SAVED);
        ok('si la app se cierra con la pregunta abierta, el entreno está', all.length === n0 + 1 && all[0].day === 'A1' && setsOf(all[0]) === 6, all.length);
        ok('no queda además como borrador', await t.eval(DRAFT) === 0);
        const da = await coachDay(env, A.token);
        ok('y al coach le llega igual', da.length === 1 && da[0].day_name === 'A1', da);
        ok('sin la sesión Libre, que no es de su rutina', !!da[0] && da[0].exercises.every((e) => e.sets.every((x) => x.kg === 100)), da);
    }),

    group('A-2: sumar o guardar aparte no duplica nada', async (ok) => {
        const { env, p, t, A } = await twoCoaches();
        await t.eval(`window.__n={push:0,flash:[]};{const _p=pushTrainedToday;pushTrainedToday=function(){__n.push++;return _p()};const _f=flash;flash=function(m){__n.flash.push(m);return _f.apply(this,arguments)}}`);
        await t.eval(`state.sessions.unshift({id:1,date:${TODAY},day:'Libre',duration:20,exercises:[{exercise:'Sentadilla',sets:[{kg:30,reps:10}]}]});saveSessions()`);
        const n0 = (await t.eval(SAVED)).length;
        await t.eval(ROUTINES); await t.eval(pickPlan(1)); await t.eval(fill(6, '100', '5'));
        await t.eval(`state.routineSession.cardio={'Cinta':{min:'20',km:'3',sport:'run'}};saveRoutineDraft()`);
        p.log.length = 0; await t.eval('finishRoutineSession()'); await sleep(150);
        await t.tap('Sumar'); await sent(t);
        const all = await t.eval(SAVED);
        ok('sumar deja una sola sesión, con todo', all.length === n0 && all[0].id === 1 && setsOf(all[0]) === 7, [all.length, n0, setsOf(all[0])]);
        ok('un solo envío al coach, con la sesión unida', posts(p, A.token) === 1 && (await coachDay(env, A.token))[0].exercises.find((e) => e.name === 'Sentadilla').sets.length === 4, p.log);
        ok('el cardio queda una sola vez', await t.eval(`JSON.parse(localStorage.getItem('bm-cardio')).length`) === 1);
        ok('un solo aviso de "entrené hoy"', await t.eval('__n.push') === 1, await t.eval('__n.push'));
        ok('nada pendiente de envío', await t.eval(`JSON.parse(localStorage.getItem('bm-coach-outbox')||'[]').length`) === 0);
        // Libre, guardada aparte
        await t.eval(`closeShareModal();__n.flash=[];__n.push=0;switchTab('train');state.selEx='Sentadilla';renderTrain();$('inp-kg').value='140';$('inp-reps').value='3';addSet();finishSession()`); await sleep(100);
        ok('en Libre también se guarda antes de preguntar', (await t.eval(SAVED)).length === n0 + 1 && await t.eval(`!localStorage.getItem('bm-train-draft')`));
        await t.tap('aparte'); await sleep(300);
        const all2 = await t.eval(SAVED);
        ok('aparte: dos sesiones, sin repetir', all2.length === n0 + 1 && setsOf(all2[0]) === 1 && setsOf(all2[1]) === 7, all2.length);
        ok('el récord se avisa una vez', (await t.eval('__n.flash')).filter((m) => m.includes('140')).length === 1, await t.eval('__n.flash'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Al coach le llega el día completo', async (ok) => {
        const { env, p, t, A } = await twoCoaches();
        const train = async (kg) => { await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');${ROUTINES}`); await t.eval(fill(6, kg, '5')); await t.eval('finishRoutineSession()'); await sleep(150); await t.tap('aparte'); await sent(t); };
        await t.eval(ROUTINES); await t.eval(pickPlan(1)); await train('100'); await train('60');
        let d = await coachDay(env, A.token);
        ok('dos días de su rutina el mismo día, guardados aparte: ve los dos', d.length === 1 && d[0].exercises.length === 4 && d[0].day_name === 'A1 + A2', d);
        ok('un envío por entreno', posts(p, A.token) === 2, posts(p, A.token));
        // Con la rutina propia, ese mismo día: no se le manda
        await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');${ROUTINES}`); await t.eval(pickPlan(0)); await t.eval(fill(4, '33', '9'));
        await t.eval(`state.routineSession.cardio={'Bici':{min:'30',km:'',sport:'bike'}};finishRoutineSession()`); await sleep(150); await t.tap('aparte'); await t.eval('await flushCoachOutbox()');
        ok('lo entrenado con otra rutina no se le envía', posts(p, A.token) === 2);
        // Y después solo el cardio de la rutina de Ana: no puede borrar las pesas de la mañana
        await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');${ROUTINES}`); await t.eval(pickPlan(1));
        await t.eval(`state.routineSession.cardio={'Remo':{min:'15',km:'2',sport:'row'}};finishRoutineSession()`); await sent(t);
        d = await coachDay(env, A.token);
        ok('un cardio posterior se suma sin borrar las pesas', d.length === 1 && d[0].exercises.length === 5 && d[0].exercises.some((e) => e.kind === 'cardio' && e.name === 'Remo'), d);
        ok('y no incluye las pesas ni el cardio de la otra rutina', !!d[0] && !d[0].exercises.some((e) => e.name === 'Bici' || (e.sets || []).some((x) => x.kg === 33)), d);
    }),

    group('Sin señal, el envío al coach queda en cola y sale una vez', async (ok) => {
        const { env, p, t, A } = await twoCoaches();
        await t.eval(ROUTINES); await t.eval(pickPlan(1)); await t.eval(fill(6, '100', '5'));
        p.net.on = false; await t.eval('finishRoutineSession()'); await t.eval('await flushCoachOutbox()'); await t.until('!_coachSyncing');
        ok('queda en cola', await t.eval(`JSON.parse(localStorage.getItem('bm-coach-outbox')||'[]').length`) === 1);
        p.net.on = true; p.log.length = 0; await t.eval(SYNC);
        ok('sale al volver la señal, una vez', (await coachDay(env, A.token)).length === 1 && posts(p, A.token) === 1 && await t.eval(`JSON.parse(localStorage.getItem('bm-coach-outbox')||'[]').length`) === 0);
        // Una sesión que se termina mientras se está reenviando la cola no se pierde
        await t.eval(`saveCoachOutbox([{token:'${A.token}',payload:{date:localDateStr(new Date(Date.now()-3*864e5)),day_name:'A1',exercises:[]}}]);window.__q=flushCoachOutbox();saveCoachOutbox(coachOutbox().concat({token:'zzz',payload:{date:todayStr(),day_name:'x',exercises:[]}}));await __q`);
        ok('lo que entra a la cola durante el reenvío no se borra', await t.eval(`coachOutbox().some(x=>x.token==='zzz')`));
    }),

    group('A-4 y A-5: series sin kilos', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() });
        await t.eval(ROUTINES); await t.eval(fill(4, null, '8')); await t.eval(fill(2, '80', '8'));
        const n0 = (await t.eval(SAVED)).length;
        await t.tap('FINALIZAR'); await sleep(150);
        ok('avisa cuántas series quedaron a medio anotar', (await t.text('.bm-confirm')).includes('2'), await t.text('.bm-confirm'));
        ok('y todavía no guarda ni pierde nada', (await t.eval(SAVED)).length === n0 && await t.eval(COUNT) === 2);
        await t.tap('Completarlas'); await sleep(200);
        ok('"Completarlas" lleva a la primera', await t.eval(`(()=>{const r=[...document.querySelectorAll('#view-routines .rt-set-row')];return document.activeElement===r[2].querySelector('input')})()`));
        await t.eval(`(()=>{const i=document.activeElement;i.value='0';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
        await t.tap('FINALIZAR'); await sleep(150); await t.tap('Terminar sin'); await sleep(250);
        const s = (await t.eval(SAVED))[0];
        ok('0 kg cuenta como anotado; lo demás se deja afuera solo con su OK', (await t.eval(SAVED)).length === n0 + 1 && setsOf(s) === 3, setsOf(s));
        // Todas sin kilos
        await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');${ROUTINES}`); await t.eval(fill(3, null, '8')); await t.eval('finishRoutineSession()'); await sleep(200);
        ok('si ninguna tiene kilos, pide completarlas y no pierde las reps', (await t.eval(SAVED)).length === n0 + 1 && await t.eval(`Object.values(state.routineSession.exercises).flat().filter(s=>s.reps==='8').length`) === 3);
        await t.eval(`document.querySelectorAll('.bm-confirm').forEach(x=>x.remove())`);
        // Libre
        await t.eval(`switchTab('train');state.selEx='Dominadas';renderTrain();$('inp-kg').value='0';$('inp-reps').value='10';addSet()`);
        ok('Libre: 0 kg × 10 se agrega', await t.eval(`(state.sessionSets[0]||{sets:[]}).sets.length`) === 1);
        await t.eval(`window.__f='';{const _f=flash;flash=function(m){__f=m;return _f.apply(this,arguments)}};$('inp-kg').value='';$('inp-reps').value='10';addSet()`);
        ok('Libre: sin kilos avisa', await t.eval(`(state.sessionSets[0]||{sets:[]}).sets.length`) === 1 && (await t.eval('__f')).includes('0 kg'), await t.eval('__f'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),
]);

// ── El envío al coach, con el reenvío forzado en cada momento ──
// Al abrir la app y al entrar a Rutinas se reenvía lo que quedó en cola. Acá eso lo dispara la prueba
// (__resend), y cada envío espera antes de llegar al servidor hasta que la prueba lo suelta: nada
// depende de la velocidad de la computadora.
const CONTROL = `{
    const send = fetch, later = setTimeout, say = flash;
    window.__on = 0; window.__done = 0; window.__limits = []; window.__said = 0;
    fetch = function (u, o) {
        if (!(o && o.method === 'POST' && String(u).endsWith('/sessions'))) return send.apply(this, arguments);
        __on++;
        return send.apply(this, arguments).finally(() => { __on--; __done++; });
    };
    setTimeout = function (f, ms, ...a) { if (ms === 20000) { __limits.push(f); return 0; } return later(f, ms === 2200 ? 0 : ms, ...a); };
    flash = function (m) { if (m === t('coach_sent')) __said++; return say.apply(this, arguments); };
    window.__sync = syncCoachRoutines; syncCoachRoutines = async () => { };
    window.__resend = () => { (async () => { while (_coachSyncing) await new Promise((r) => later(r, 5)); __sync(false); })(); return 0; };
}`;
const NEXT = `document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');${ROUTINES}`;
const AGO = (n) => `localDateStr(new Date(Date.now()-${n}*864e5))`;
async function controlled() {
    const env = makeEnv(), waiting = [], gate = { on: true, answer: null };
    const { shares: [{ token }] } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN_A);
    const onApi = (req) => (gate.on && req.method === 'POST' && req.url.endsWith('/sessions') ? new Promise((go) => waiting.push(() => go(gate.answer))) : null);
    const { p, t } = await ready(b, { env, onApi });
    await t.eval(`await ${link(token)}`); await t.eval(CONTROL); await t.eval(ROUTINES); await t.eval(pickPlan(1));
    // Espera a que lo que está saliendo llegue al servidor, suelta uno y espera la respuesta. Con dos a
    // la vez, el nuevo llega primero y el viejo último: es el peor caso.
    const free = async () => {
        for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) {
            const [on, done] = await t.eval('[__on,__done]');
            if (on && waiting.length === on) { waiting.pop()(); return t.until('__done>' + done); }
        }
        return false;
    };
    // Suelta todo hasta que no queda nada por salir
    const drain = async () => {
        for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) {
            if (await t.eval('!__on&&!coachOutbox().length')) return true;
            if (await t.eval('__on')) await free();
        }
        return false;
    };
    return { env, p, t, token, gate, waiting, free, drain };
}
await Promise.all([
    group('Reenvío mientras se está enviando', async (ok) => {
        const { env, p, t, token, drain } = await controlled();
        await t.eval(fill(6, '100', '5')); await t.eval('finishRoutineSession()'); await t.eval('__resend()'); await t.until('__on>0');
        ok('no se manda dos veces', await t.eval('__on') === 1, await t.eval('__on'));
        ok('la cola termina vacía', await drain());
        const d = await coachDay(env, token);
        ok('al coach le llega el día completo, con un solo envío', d.length === 1 && d[0].day_name === 'A1' && d[0].exercises.length === 2 && posts(p, token) === 1, [d, posts(p, token)]);
    }),

    group('Reenvío con la pregunta "Ya entrenaste hoy" abierta', async (ok) => {
        const { env, p, t, token, free, drain } = await controlled();
        await t.eval(`state.sessions.unshift({id:1,date:${TODAY},day:'Libre',duration:20,exercises:[{exercise:'Sentadilla',sets:[{kg:30,reps:10}]}]});saveSessions()`);
        await t.eval(fill(6, '100', '5')); await t.eval('finishRoutineSession()'); await t.eval('__resend()');
        ok('ese día no se envía hasta que elija', (await t.text()).includes(MERGE) && await t.eval('__on+__done') === 0, await t.eval('__on+__done'));
        await t.tap('Sumar'); await t.eval('__resend()');
        ok('la cola termina vacía', await drain());
        let d = await coachDay(env, token);
        ok('al coach le queda el día completo, con lo sumado', d.length === 1 && d[0].exercises.find((e) => e.name === 'Sentadilla').sets.length === 4, d);
        ok('con un solo envío', posts(p, token) === 1, posts(p, token));
        // Espera solo ese día: lo que quedó de otro sale igual
        await t.eval(NEXT); await t.eval(fill(6, '60', '5')); await t.eval('finishRoutineSession()');
        await t.eval(`saveCoachOutbox(coachOutbox().concat({token:'${token}',payload:{date:${AGO(3)},day_name:'Otro día',exercises:[]}}));__resend()`); await free();
        await t.until('coachOutbox().length===1');   // la app lo saca de la cola recién después de leer la respuesta
        d = await coachDay(env, token);
        ok('lo de otro día no espera la respuesta', d.length === 2 && d[1].day_name === 'Otro día' && d[0].exercises.length === 2 && await t.eval('coachOutbox().length') === 1, [d, await t.eval('coachOutbox().length')]);
        await t.tap('aparte');
        ok('y al elegir sale el día completo', await drain() && (d = await coachDay(env, token))[0].exercises.length === 4 && posts(p, token) === 3, [d, posts(p, token)]);
    }),

    group('El primer envío demorado no pisa al segundo', async (ok) => {
        const { env, p, t, token, drain } = await controlled();
        await t.eval(fill(6, '100', '5')); await t.eval('finishRoutineSession()'); await t.until('__on>0');
        await t.eval(NEXT); await t.eval(fill(6, '60', '5')); await t.eval('finishRoutineSession()'); await t.tap('aparte'); await t.eval('__resend()');
        ok('mientras sale el primero, el segundo espera', await t.eval('[__on,coachOutbox().length].join()') === '1,1', await t.eval('[__on,coachOutbox().length]'));
        ok('la cola termina vacía', await drain());
        const d = await coachDay(env, token);
        ok('al coach le queda el día completo', d.length === 1 && d[0].day_name === 'A1 + A2' && d[0].exercises.length === 4, d);
        ok('un envío por entreno', posts(p, token) === 2, posts(p, token));
    }),

    group('Un envío colgado se corta a los 20 segundos y no traba a los demás', async (ok) => {
        const { env, t, token, gate, waiting } = await controlled();
        await t.eval(`saveCoachOutbox([3,2].map(n=>({token:'${token}',payload:{date:localDateStr(new Date(Date.now()-n*864e5)),day_name:'Hace '+n,exercises:[]}})));__resend()`);
        for (const end = Date.now() + PATIENCE; !waiting.length && Date.now() < end;) await sleep(20);
        ok('el envío tiene un límite de 20 segundos', await t.eval('__limits.length') === 1);
        gate.on = false; await t.eval(`(__limits.shift()||(()=>{}))()`); await t.until('coachOutbox().length===1');
        const names = async () => (await coachDay(env, token)).map((x) => x.day_name).join();
        ok('al cortarse sale el que sigue', await names() === 'Hace 2', await names());
        ok('y el cortado queda en cola', await t.eval('coachOutbox().map(x=>x.payload.day_name).join()') === 'Hace 3', await t.eval('coachOutbox().map(x=>x.payload.day_name)'));
        await t.eval('__resend()');
        ok('sale en el reenvío siguiente', await t.until('!coachOutbox().length') && await names() === 'Hace 2,Hace 3', await names());
    }),

    group('"Enviado a tu coach" sale solo si se envió', async (ok) => {
        const { env, p, t, token, gate, drain } = await controlled();
        const train = async (kg) => { await t.eval(NEXT); await t.eval(fill(6, kg, '5')); await t.eval('finishRoutineSession()'); await t.tap('aparte'); };
        // Después de cada envío: lo que haya para avisar ya se avisó
        const said = async () => { await t.until('!__on'); await t.eval('await flushCoachOutbox();await new Promise(r=>setTimeout(r,50))'); return t.eval('__said'); };
        p.net.on = false; await train('100');
        ok('sin señal no avisa, y queda en cola', await said() === 0 && await t.eval('coachOutbox().length') === 1, await t.eval('[__said,coachOutbox().length]'));
        p.net.on = true; gate.answer = { status: 403, body: { error: 'Tu acceso a esta rutina terminó', closed: true } }; await train('90');
        ok('si el acceso terminó sale de la cola, pero no avisa', await drain() && await said() === 0 && (await coachDay(env, token)).length === 0, await t.eval('__said'));
        // Otro reenvío que esperaba su turno manda también lo recién terminado
        gate.answer = null; await t.eval(`saveCoachOutbox([{token:'${token}',payload:{date:${AGO(3)},day_name:'Otro día',exercises:[]}}]);__resend();flushCoachOutbox();0`); await train('80');
        ok('si se envió, avisa una vez', await drain() && await said() === 1 && (await coachDay(env, token)).length === 2, await t.eval('__said'));
        // La cola descarta lo que lleva más de 14 días sin poder salir: esto recién se termina
        await t.eval(NEXT); await t.eval(fill(6, '70', '5')); await t.eval(`state.routineSession.date=${AGO(20)};finishRoutineSession()`);
        ok('un entreno de hace 20 días terminado hoy también le llega', await drain() && await said() === 2 && (await coachDay(env, token)).length === 3, (await coachDay(env, token)).map((x) => x.date));
        // Con el almacenamiento lleno la cola no se puede guardar
        await t.eval(`{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k){if(k==='bm-coach-outbox')throw new DOMException('lleno','QuotaExceededError');return set.apply(this,arguments)}}`);
        await t.eval(NEXT); await t.eval(fill(6, '65', '5')); await t.eval(`state.routineSession.date=${AGO(5)};finishRoutineSession()`);
        await t.until('__on===1'); await drain();
        ok('con el almacenamiento lleno sale igual', await said() === 3 && (await coachDay(env, token)).length === 4, (await coachDay(env, token)).map((x) => x.date));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),
]);

// Volver atrás: el borrador que escribe esta versión lo entiende la anterior (planIdx y routineIdx)
await group('El borrador se puede leer con la versión anterior', async (ok) => {
    const { t } = await ready(b, { env: makeEnv() }, 0);
    await t.eval(seed(3)); await t.go(); await t.eval(ROUTINES); await t.eval(fill(2));
    const d = await t.eval(`JSON.parse(localStorage.getItem('bm-routine-draft'))`);
    ok('trae plan y día por número', d.planIdx === 0 && d.routineIdx === d.dayIdx && !!d.date, d.planIdx);
    // y al revés: un borrador de la versión anterior (sin planKey) se retoma
    await t.eval(`(()=>{const d=JSON.parse(localStorage.getItem('bm-routine-draft'));delete d.planKey;d.routineIdx=d.dayIdx+4;window.onbeforeunload=null;localStorage.setItem('bm-routine-draft',JSON.stringify(d))})()`);
    await t.go(); await t.eval(ROUTINES); await sleep(100);
    ok('y uno de la versión anterior se retoma', await t.eval(ON_SCREEN) === 2, await t.eval(ON_SCREEN));
});

await b.close();
end();
