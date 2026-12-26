// Que los números queden como se escribieron (auditoría dic 2026: A-13, A-14, A-6, A-7 y A-12) y el nombre del plan (A-24).
import { browser, call, makeCoach, makeEnv, PATIENCE, ready, seed, sleep, suite, unfold } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('números');

const SESSIONS = `JSON.parse(localStorage.getItem('bm-sessions'))`;
const COMMA = `JSON.parse(localStorage.getItem('bm-coma')||'null')`;
const dayOf = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv');   // AAAA-MM-DD, hace n días
const session = (id, n, ex, extra = {}) => ({ id, date: dayOf(n), day: 'Día A', duration: 50, exercises: Object.entries(ex).map(([exercise, kgs]) => ({ exercise, sets: kgs.map((kg) => ({ kg, reps: 5 })) })), ...extra });
const put = (key, v) => `localStorage.setItem('${key}',${JSON.stringify(JSON.stringify(v))})`;
// Un teléfono en "español (Estados Unidos)" usa punto decimal: ahí 72,5 quedaba en 725 (hasta la 2-59)
const DOT = 'es-US';
const BAD = [
    session(4, 3, { Sentadilla: [725, 725, 725], 'Press Militar': [40, 40, 40] }),
    session(3, 6, { Sentadilla: [70, 70, 70], 'Elevaciones laterales': [75, 75, 75] }),
    session(2, 9, { Sentadilla: [70, 725, 70], 'Press Militar': [40, 40, 40] }),
    session(1, 12, { Sentadilla: [70, 70, 70], 'Elevaciones laterales': [7, 7, 7] })
];
// Contesta en la tarjeta o en la lista y deja quietos los 5 segundos de "Deshacer": la prueba no depende del reloj
const answer = (t, text) => t.eval(`(()=>{const b=[...document.querySelectorAll('.rup-sheet button, .comma-card button')].filter(x=>x.getClientRects().length&&x.textContent.includes(${JSON.stringify(text)})).pop();if(!b)return false;b.click();clearTimeout(_undoTimer);clearTimeout(_fixTimer);return true})()`);
const kgs = (ss, ex) => ss.map((s) => (s.exercises.find((e) => e.exercise === ex) || { sets: [] }).sets.map((x) => x.kg).join('/')).filter(Boolean).join(' · ');
const lift = (name, sets, reps) => ({ name, kind: 'strength', sets, reps }), treadmill = (min) => ({ name: 'Cinta', kind: 'cardio', duration_min: min, intensity: 'medium' });
// Lo que se ve en cada tarjeta de Rutinas: "Press de banca: 70x5 70x5 x" (en el cardio, minutos x km)
const cards = (t) => t.eval(`[...document.querySelectorAll('#view-routines .rt-ex-card')].map(c=>c.querySelector('p').textContent+': '+[...c.querySelectorAll('.rt-set-row')].map(r=>[...r.querySelectorAll('input')].map(i=>Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').get.call(i)).join('x')).join(' '))`);
const writeCard = (t, i, rows) => t.eval(`(()=>{const c=[...document.querySelectorAll('#view-routines .rt-ex-card')][${i}];${JSON.stringify(rows)}.forEach((v,r)=>[...c.querySelectorAll('.rt-set-row')[r].querySelectorAll('input')].forEach((e,k)=>{e.value=String(v[k]);e.dispatchEvent(new Event('input',{bubbles:true}))}))})()`);
// La hora de la página la maneja la prueba: minutos desde que empezó. Recargar la borra: se pone de nuevo.
const T0 = Date.now(), at = (t, min) => t.eval(`window.__now=${T0 + min * 6e4};Date.now=()=>window.__now`);
const tick = (t, i, r) => t.eval(`[...document.querySelectorAll('#view-routines .rt-ex-card')][${i}].querySelectorAll('.rt-set-check')[${r}].click();stopRestTimer()`);
const free = (t, kg, reps) => t.eval(`state.selEx='Press de banca';renderTrain();document.getElementById('inp-kg').value='${kg}';document.getElementById('inp-reps').value='${reps}';addSet();stopRestTimer()`);
const last = async (t) => { const x = (await t.eval(SESSIONS))[0]; return { min: x.duration, kcal: x.kcalEst || 0, sets: x.exercises.map((e) => e.sets.map((k) => k.kg + 'x' + k.reps).join(' ')).join(' | '), raw: JSON.stringify(x) }; };
const myPlan = (t, ...ex) => t.eval(put('bm-routines', [{ name: 'Mía', plan: [{ name: 'Día A', exercises: ex }] }]));
const openMine = (t) => t.eval(`switchTab('routines');(()=>{const s=document.querySelector('#view-routines select');if(s&&s.value!=='1'){s.value='1';s.dispatchEvent(new Event('change',{bubbles:true}))}})()`);
async function badPhone(sessions = BAD, opts = {}) {
    const { p, t } = await ready(b, { env: makeEnv(), locale: DOT, ...opts }, 0);
    await t.eval(put('bm-sessions', sessions)); await t.go();
    return { p, t };
}

await Promise.all([
    group('Peso del primer ingreso: de 25 a 350 kg, también en libras', async (ok) => {
        const p = await b.phone({ env: makeEnv() }), t = await p.tab(); await t.go();
        await t.eval(`Object.assign(onbData,{name:'Prueba',age:'30',height:'178',sex:'M',country:'Argentina'});onbStep=2;renderOnboarding()`);
        const see = async () => ({ next: !(await t.eval(`document.getElementById('onb-next-btn').disabled`)), kg: Number(await t.eval('onbData.weight')), msg: ((await t.text('#onboarding')).match(/(Revisá el peso|Check your weight)[^.]*\./) || [''])[0] });
        // Escribe el peso como con los dedos, y sale del campo
        const weigh = async (v) => {
            await t.eval(`(()=>{const i=[...document.querySelectorAll('.onb-field')].find(f=>/Peso|Weight/.test(f.innerText)).querySelector('input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
            return see();
        };
        let r = await weigh('72,5');
        ok('72,5 kg deja seguir, sin avisos', r.next && r.kg === 72.5 && !r.msg, r);
        r = await weigh('725');
        ok('725 kg no deja seguir y dice por qué', !r.next && r.msg === 'Revisá el peso: tiene que estar entre 25 y 350 kg.', r);
        await t.eval(`document.getElementById('onb-next-btn').click()`);
        ok('sigue en la misma pantalla', await t.eval('onbStep') === 2);
        await t.eval(`document.querySelectorAll('.onb-sex')[1].click()`); r = await see();
        ok('y al elegir otra cosa el aviso no se pierde', !r.next && !!r.msg && r.kg === 725, r);
        const edge = []; for (const v of ['24,9', '25', '350', '350,5']) edge.push((await weigh(v)).next);
        ok('los límites son 25 y 350', edge.join() === 'false,true,true,false', edge);
        await t.eval(`state.lang='en';await loadLang('en');onbData.weight='';onbData.imperial=true;renderOnboarding()`);
        r = await weigh('1598');
        ok('en libras también: 1598 lb (725 kg) no deja seguir', !r.next && r.msg === 'Check your weight: it should be between 56 and 771 lb.', r);
        r = await weigh('160');
        ok('160 lb sí', r.next && r.kg === 72.57 && !r.msg, r);
        const lb = []; for (const v of ['55', '56', '771', '772']) lb.push((await weigh(v)).next);
        ok('los límites en libras son los mismos', lb.join() === 'false,true,true,false', lb);
        await weigh('160'); await t.eval(`document.getElementById('onb-next-btn').click()`);
        ok('con un peso posible pasa a la pantalla siguiente', await t.eval('onbStep') === 3);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Abrir la versión nueva sin tocar nada no cambia ningún dato', async (ok) => {
        const { t } = await ready(b, { env: makeEnv(), locale: DOT }, 0);
        await t.eval(put('bm-sessions', BAD));
        await t.eval(put('bm-cardio', [{ id: 9, date: dayOf(2), sport: 'run', duration: 1800, distance: 5.2, kcal: 300 }]));
        await t.eval(put('bm-routines', [{ name: 'Mía', plan: [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 3, reps: '5', kg: 725 }] }] }]));
        await t.eval(`switchTab('routines')`);
        await t.eval(`(()=>{const [k,r]=document.querySelectorAll('#view-routines .rt-set-row input');for(const [i,v] of [[k,'62,5'],[r,'8']]){i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))}})()`);
        const all = `(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=localStorage.getItem(k)}return o})()`;
        const before = await t.eval(all);
        await t.go(); await sleep(1200);   // los pedidos del arranque salen a los 800 ms
        const after = await t.eval(all);
        const changed = Object.keys({ ...before, ...after }).filter((k) => before[k] !== after[k]);
        ok('todo lo guardado queda igual, letra por letra', changed.length === 0, changed.map((k) => [k, before[k], after[k]]));
        ok('con un entreno a medio hacer incluido', !!before['bm-routine-draft'] && before['bm-routine-draft'].includes('62.5'));
        ok('y la tarjeta está para contestar', (await t.text('#view-home')).includes('REVISÁ ESTOS PESOS'));
        for (const tab of ['routines', 'train', 'cardio', 'stats', 'profile', 'home']) { await t.eval(`switchTab('${tab}')`); await sleep(60); }
        const seen = await t.eval(all);
        ok('recorrer las pestañas tampoco toca los entrenos', seen['bm-sessions'] === before['bm-sessions'] && seen['bm-coma'] === undefined, seen['bm-coma']);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('"Revisá estos pesos": mientras no contesta, no los usa', async (ok) => {
        const { t } = await badPhone();
        const card = await t.text('#view-home .comma-card');
        ok('la tarjeta dice cuántos y da un ejemplo', card.includes('anotar 2 pesos') && card.includes('en Sentadilla: 725 kg en lugar de 72,5 kg'), card);
        const next = `suggestNextLoad({name:'Sentadilla',sets:3,reps:'5'},null)`;
        ok('el peso sugerido sale de los que están bien', (await t.eval(next) || {}).kg <= 75, await t.eval(next));
        ok('"la última vez" también', await t.eval(`getLastWeightFor('Sentadilla').kg`) === 70, await t.eval(`getLastWeightFor('Sentadilla')`));
        ok('el 1RM también', (await t.eval('getMax1RM()')).kg < 100, await t.eval('getMax1RM()'));
        await t.eval(`switchTab('stats');${unfold('stats', 0)}`); const st = await t.text('#view-stats');
        ok('en los récords no aparece 725 ni un 1RM imposible', /RÉCORDS.*Sentadilla.*HISTORIAL/i.test(st) && !/RÉCORDS.*(725|8\d\d ?kg).*HISTORIAL/i.test(st), st.slice(0, 700));
        // Un récord de verdad se festeja; uno por una coma perdida, no
        const prs = (kg) => t.eval(`(()=>{const s={id:0,date:todayStr(),day:'x',exercises:[{exercise:'Sentadilla',sets:[{kg:${kg},reps:5}]}]};state.sessions.unshift(s);saveSessions();const r=checkPRs(s);state.sessions.shift();saveSessions();return r})()`);
        ok('levantar 77,5 es un récord', (await prs(77.5)).join() === 'Sentadilla 77,5kg', await prs(77.5));
        ok('725 no', (await prs(725)).length === 0, await prs(725));
        ok('nada cambió', kgs(await t.eval(SESSIONS), 'Sentadilla') === '725/725/725 · 70/70/70 · 70/725/70 · 70/70/70');
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corregir, confirmar, cerrar para siempre y deshacer', async (ok) => {
        const { t } = await badPhone();
        const undo = async () => { await t.eval(`document.querySelector('#undo-bar button').click()`); await sleep(60); };
        const sheet = () => t.text('.rup-sheet');
        const same = JSON.stringify(BAD);
        await t.tap('Revisar'); await sleep(80);
        const s0 = await sheet();
        ok('una fila por ejercicio y peso, con las fechas', (s0.match(/Era \d/g) || []).length === 2 && s0.includes('Era 72,5') && s0.includes('Está bien 725') && s0.includes('Era 7,5') && s0.includes('Está bien 75'), s0);
        ok('el atrás de Android la cierra sin cambiar nada', await t.eval('handleBack()') === true && !(await sheet()) && JSON.stringify(await t.eval(SESSIONS)) === same && await t.eval(COMMA) === null);
        await t.tap('Revisar'); await sleep(80);
        await answer(t, 'Era 72,5'); await sleep(80);
        ok('"Era 72,5" corrige todas las series con ese peso', kgs(await t.eval(SESSIONS), 'Sentadilla') === '72.5/72.5/72.5 · 70/70/70 · 70/72.5/70 · 70/70/70', kgs(await t.eval(SESSIONS), 'Sentadilla'));
        ok('y la fila se va', !(await sheet()).includes('725') && (await sheet()).includes('Era 7,5'), await sheet());
        await undo();
        ok('deshacer deja todo como estaba, letra por letra', JSON.stringify(await t.eval(SESSIONS)) === same && (await sheet()).includes('Era 72,5'));
        await answer(t, 'Está bien 75'); await sleep(80);
        ok('"Está bien" no cambia nada y no se vuelve a preguntar', JSON.stringify(await t.eval(SESSIONS)) === same && !(await sheet()).includes('Era 7,5 '), await sheet());
        await t.go();
        ok('tampoco al volver a abrir', (await t.text('#view-home .comma-card')).includes('REVISÁ ESTE PESO'), await t.text('#view-home .comma-card'));
        ok('y ese peso ya cuenta como récord', await t.eval(`trustedSessions()[1].exercises.length`) === 2);
        await answer(t, 'Está todo bien'); await sleep(80);
        ok('"Está todo bien" saca la tarjeta', !(await t.text('#view-home')).includes('REVISÁ'));
        await undo();
        ok('con deshacer', (await t.text('#view-home')).includes('REVISÁ ESTE PESO'));
        await answer(t, 'Está todo bien'); await t.go(); await sleep(80);
        ok('y no vuelve nunca más', !(await t.text('#view-home')).includes('REVISÁ') && JSON.stringify(await t.eval(SESSIONS)) === same);
        ok('los pesos confirmados se usan', await t.eval(`getLastWeightFor('Sentadilla').kg`) === 725);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Con la app pasada a libras, compara y corrige el valor original', async (ok) => {
        const { t } = await badPhone();
        await t.eval(`setTrainingUnit('lbs');renderHome()`);
        ok('la serie está convertida', (await t.eval(SESSIONS))[0].exercises[0].sets[0].kg === 1598.5);
        ok('la tarjeta habla del peso que se escribió', (await t.text('#view-home .comma-card')).includes('725 kg en lugar de 72,5 kg'), await t.text('#view-home .comma-card'));
        await t.tap('Revisar'); await sleep(80);
        ok('la lista muestra los dos', (await t.text('.rup-sheet')).includes('725 kg (1598,5 lb)'), await t.text('.rup-sheet'));
        await answer(t, 'Era 72,5'); await sleep(80);
        const s = (await t.eval(SESSIONS))[0].exercises[0].sets[0];
        ok('corrige las libras y el original', s.kg === 160 && s.orig === 72.5 && s.origUnit === 'kg', s);
        await t.eval(`setTrainingUnit('kg')`);
        ok('al volver a kg el error no vuelve', kgs(await t.eval(SESSIONS), 'Sentadilla') === '72.5/72.5/72.5 · 70/70/70 · 70/72.5/70 · 70/70/70', kgs(await t.eval(SESSIONS), 'Sentadilla'));
    }),

    group('Cuándo pregunta: solo lo viejo, solo donde pasaba, y otra vez si vuelve una copia vieja', async (ok) => {
        const { t } = await badPhone(BAD, { locale: 'es-AR' });
        const asks = async () => (await t.text('#view-home')).includes('REVISÁ');
        ok('en un teléfono con coma decimal no pregunta', !(await asks()));
        // Copia hecha con una versión anterior: no trae la marca
        const restore = async (data) => {
            t.eval(`window.__antes=1;applyBackup(parseBackup(${JSON.stringify({ app: 'BERSERKERMOD', schema: 1, data })}))`).catch(() => { });   // la app se recarga sola: esa consulta puede no volver
            await t.until(`!window.__antes&&document.readyState==='complete'&&typeof state!=='undefined'&&!!state.user`); await sleep(100);
        };
        const user = await t.eval(`localStorage.getItem('bm-user')`), old = { 'bm-user': user, 'bm-sessions': JSON.stringify(BAD), 'bm-lang': 'es' };
        await restore(old);
        ok('al restaurar una copia vieja, sí', await asks());
        await answer(t, 'Está todo bien'); await sleep(80);
        const copy = await t.eval(`buildBackup().data`);
        await restore(old);
        ok('y vuelve cada vez que se restaura esa copia', await asks());
        await restore(copy);
        ok('una copia hecha después de contestar recuerda la respuesta', !(await asks()));
        // Lo que se anota con la versión nueva ya no puede tener el error
        const { t: u } = await badPhone(BAD.slice(1));
        const save = (id, kg, n) => u.eval(`await new Promise(r=>saveWorkoutSession({id:${id},date:'${dayOf(n)}',day:'Libre',duration:9,exercises:[{exercise:'Curl con mancuernas',sets:[{kg:${kg},reps:8}]}]},()=>r(1)))`);
        await save(100, 10, 1); await save(101, 105, 0);
        const rows = await u.eval(`commaRows().map(r=>r.exercise+' '+r.kg)`);
        ok('un entreno nuevo no se pregunta, y los viejos siguen pendientes', !rows.some((r) => r.startsWith('Curl')) && rows.includes('Sentadilla 725'), rows);
        const { t: c } = await badPhone([session(1, 5, { Sentadilla: [70, 70, 70] })]);
        await c.eval(`await new Promise(r=>saveWorkoutSession({id:100,date:todayStr(),day:'Libre',duration:9,exercises:[{exercise:'Sentadilla',sets:[{kg:72.5,reps:8}]}]},()=>r(1)))`);
        ok('sin nada para preguntar, no vuelve a mirar', (await c.eval(COMMA) || {}).closed === true, await c.eval(COMMA));
    }),

    group('Coach: reenvía solo el día que se sabe que es todo suyo', async (ok) => {
        const env = makeEnv(), plan = [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 3, reps: '5' }, { name: 'Press Militar', kind: 'strength', sets: 3, reps: '5' }] }];
        const ana = await makeCoach(b, env, 'Ana', ['Prueba'], plan), A = ana.shares[0];
        // Dos entrenos el mismo día (uno Libre) y sin saber de qué coach eran: así los guardaba la app hasta la 2-61
        const libre = session(6, 9, { 'Curl con barra': [30, 30, 30] }, { day: 'Libre' });
        const { p, t } = await badPhone([BAD[0], BAD[1], libre, BAD[2], BAD[3]], { env });
        await t.eval(`{const s=await apiGetShareByToken('${A.token}');linkCoachRoutine(Object.assign({share_token:'${A.token}'},s.routine),true,s)}`);
        const had = (s, extra = {}) => call(env, 'POST', '/api/shares/' + A.token + '/sessions', { date: s.date, day_name: s.day, exercises: s.exercises.map((e) => ({ name: e.exercise, sets: e.sets })).concat(extra.cardio || []), ...extra });
        const theirs = async () => ((await call(env, 'GET', '/api/shares/' + A.token)).body.sessions || []);
        const bike = { name: 'Bici', kind: 'cardio', min: 12, km: 4.5 };
        await had(BAD[0], { cardio: [bike], rpe: 8, note: 'Me costó la última' }); await had(BAD[2]);   // el de hace 6 días nunca le llegó
        const before = await theirs(), d3 = BAD[0].date, d9 = BAD[2].date;
        const posts = () => p.log.filter((x) => x === 'POST /api/shares/' + A.token + '/sessions').length;
        await t.eval(`switchTab('home')`); await t.tap('Revisar'); await sleep(80); p.log.length = 0;
        await answer(t, 'Era 72,5'); await sleep(80); await t.eval('await sendFixedDays()');
        ok('mientras se puede deshacer no le manda nada', posts() === 0, p.log);
        await t.eval(`document.querySelector('#undo-bar button').click()`); await sleep(60); await t.eval('await sendFixedDays()');
        ok('si se deshace, tampoco', posts() === 0 && JSON.stringify(await theirs()) === JSON.stringify(before), p.log);
        await answer(t, 'Era 72,5'); await sleep(80); await t.eval(`document.getElementById('undo-bar').remove()`);
        p.net.on = false; await t.eval('await sendFixedDays()');
        ok('sin señal queda pendiente', Object.keys((await t.eval(COMMA)).days).length === 2, await t.eval(COMMA));
        p.net.on = true; await t.eval('await sendFixedDays()');
        const after = await theirs(), rec = after.find((s) => s.date === d3);
        ok('al volver la señal le llega el día corregido, una sola vez', posts() === 1 && rec.exercises[0].sets.map((x) => x.kg).join() === '72.5,72.5,72.5', [posts(), rec]);
        const { at: a1, ...r1 } = before.find((s) => s.date === d3), { at: a2, ...r2 } = rec;
        r1.exercises[0].sets.forEach((x) => { x.kg = 72.5; });
        ok('con todo lo demás igual: ejercicios, cardio, esfuerzo y nota', !!a1 && !!a2 && JSON.stringify(r1) === JSON.stringify(r2) && r2.rpe === 8 && r2.note === 'Me costó la última' && r2.exercises.some((e) => e.kind === 'cardio' && e.km === 4.5), [r1, r2]);
        ok('el día con otro entreno no se toca: no se sabe de quién es todo', JSON.stringify(after.find((s) => s.date === d9)) === JSON.stringify(before.find((s) => s.date === d9)));
        ok('no aparece ni desaparece ningún día', after.map((s) => s.date).join() === before.map((s) => s.date).join(), after.map((s) => s.date));
        await t.eval(`document.querySelector('.rup-overlay').click();switchTab('home')`); await sleep(80);
        const home = await t.text('#view-home'), nice = (d) => t.eval(`shortDate('${d}')`);
        ok('y se le pide al alumno que se lo cuente, con esa fecha', home.includes('AVISALE A TU COACH') && home.includes('pesos del ' + await nice(d9) + ', pero Ana'), home.slice(0, 600));
        await t.tap('Listo', '.comma-card button'); await t.go();
        ok('"Listo" saca ese aviso', !(await t.text('#view-home')).includes('AVISALE') && !(await t.eval(COMMA)).days);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Coach: con el entreno ya identificado, y con un envío viejo en la cola', async (ok) => {
        const env = makeEnv(), plan = [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 3, reps: '5' }] }];
        const ana = await makeCoach(b, env, 'Ana', ['Prueba'], plan), A = ana.shares[0];
        // La app sugirió 727,5 a partir de 725 y el alumno lo aceptó en la 2-62, que ya guarda de qué coach es
        const mine = session(7, 1, { Sentadilla: [727.5, 727.5, 727.5] }, { coachRef: A.id }), free = session(8, 1, { 'Curl con barra': [30, 30, 30] }, { day: 'Libre' });
        const { p, t } = await badPhone([free, mine, ...BAD], { env });
        await t.eval(`{const s=await apiGetShareByToken('${A.token}');linkCoachRoutine(Object.assign({share_token:'${A.token}'},s.routine),true,s)}`);
        const day = (s) => ({ date: s.date, day_name: s.day, exercises: s.exercises.map((e) => ({ name: e.exercise, sets: e.sets })) });
        await call(env, 'POST', '/api/shares/' + A.token + '/sessions', day(mine));
        // El de hace 3 días quedó sin señal, en la cola, con el peso mal
        await t.eval(put('bm-coach-outbox', [{ token: A.token, payload: day(BAD[0]) }]));
        p.net.on = false; await t.eval(`switchTab('home')`); await t.tap('Revisar'); await sleep(80);
        for (let i = 0; i < 4; i++) { await answer(t, 'Era 72,5'); await sleep(60); }
        await t.eval(`document.getElementById('undo-bar').remove()`); p.net.on = true;
        // La cola se frena un momento: el corregido tiene que reemplazar al que esperaba
        await t.eval(`{const _f=flushCoachOutbox;let n=0;flushCoachOutbox=function(){return n++?_f():Promise.resolve()}}`);
        await t.eval('await sendFixedDays()');
        const got = (await call(env, 'GET', '/api/shares/' + A.token)).body.sessions, kg = (d) => ((got.find((s) => s.date === d) || { exercises: [{ sets: [] }] }).exercises[0].sets.map((x) => x.kg)).join();
        ok('el identificado se corrige aunque ese día haya algo Libre', kg(mine.date) === '72.5,72.5,72.5', kg(mine.date));
        ok('el que esperaba en la cola sale ya corregido', kg(BAD[0].date) === '72.5,72.5,72.5', kg(BAD[0].date));
        ok('lo Libre no se le manda', got.every((s) => s.exercises.every((e) => e.name !== 'Curl con barra')), got);
        ok('sin nada pendiente ni avisos', !(await t.eval(COMMA)).days && !(await t.eval(COMMA)).tell && await t.eval('coachOutbox().length') === 0, await t.eval(COMMA));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Coach: un día corregido con más de 12 series de un ejercicio', async (ok) => {
        // Dos días iguales: uno lo mandó la app partido en dos entradas; el otro es de antes de la 2-66 y el servidor lo cortó en 12
        const env = makeEnv(), plan = [{ name: 'Día A', exercises: [lift('Sentadilla', 7, '5'), lift('Sentadilla', 7, '5')] }], long = Array(14).fill(70).fill(725, 0, 3);
        const ana = await makeCoach(b, env, 'Ana', ['Prueba'], plan), A = ana.shares[0], split = session(4, 3, { Sentadilla: long }), whole = session(2, 9, { Sentadilla: long });
        const { t } = await badPhone([split, BAD[1], whole, BAD[3]], { env });
        await t.eval(`{const s=await apiGetShareByToken('${A.token}');linkCoachRoutine(Object.assign({share_token:'${A.token}'},s.routine),true,s)}`);
        const had = (s, parts) => call(env, 'POST', '/api/shares/' + A.token + '/sessions', { date: s.date, day_name: s.day, exercises: parts.map((sets) => ({ name: 'Sentadilla', sets })) }), sets = split.exercises[0].sets;
        await had(split, [sets.slice(0, 12), sets.slice(12)]); await had(whole, [sets]);
        const theirs = async (d) => { const x = ((await call(env, 'GET', '/api/shares/' + A.token)).body.sessions || []).find((s) => s.date === d); return x.exercises.map((e) => e.sets.length + ': ' + e.sets.slice(0, 4).map((k) => k.kg).join('/')).join(' | '); };
        await t.eval(`switchTab('home')`); await t.tap('Revisar'); await sleep(80);
        for (let i = 0; i < 6; i++) { await answer(t, 'Era 72,5'); await sleep(60); }
        await t.eval(`document.getElementById('undo-bar').remove()`); await t.eval('await sendFixedDays()');
        ok('el que se mandó partido llega corregido y entero', await theirs(split.date) === '12: 72.5/72.5/72.5/70 | 2: 70/70', await theirs(split.date));
        ok('el que estaba cortado, también', await theirs(whole.date) === '12: 72.5/72.5/72.5/70 | 2: 70/70', await theirs(whole.date));
        ok('sin nada pendiente ni avisos', !(await t.eval(COMMA)).days && !(await t.eval(COMMA)).tell, await t.eval(COMMA));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('En Libre, el peso que quedó escrito cambia con la unidad', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }, 0), now = () => t.eval(`switchTab('train');$('inp-kg').value+' | '+state.sessionSets[0].sets.map(s=>s.kg+s.unit).join(' ')`), add = () => t.eval(`addSet();stopRestTimer()`);
        await t.eval(`switchTab('train')`); await free(t, 100, 5);
        await t.eval(`switchTab('profile');setTrainingUnit('lbs')`); let x = await now();
        ok('de 100 kg pasa a 220,5 lb, como la serie anotada', x === '220.5 | 220.5lbs', x);
        await add(); x = await now();
        ok('y al agregar otra anota lo mismo', x === '220.5 | 220.5lbs 220.5lbs', x);
        await t.eval(`switchTab('profile');setTrainingUnit('kg')`); x = await now();
        ok('de vuelta en kilos, 100', x === '100 | 100kg 100kg', x);
        await t.eval(`$('inp-kg').value='';$('inp-kg').dispatchEvent(new Event('input',{bubbles:true}));setTrainingUnit('lbs')`); x = await now();
        ok('un campo vacío sigue vacío', x.startsWith(' | '), x);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Primer ingreso: si se reabre antes de terminarlo, sigue en el idioma del teléfono', async (ok) => {
        for (const [locale, lang] of [['en-US', 'en'], ['pt-BR', 'pt'], ['es-AR', 'es']]) {
            const p = await b.phone({ env: makeEnv(), locale }), t = await p.tab(), open = async () => { await t.go(); return t.eval('state.lang'); };
            await t.cdp('Emulation.setUserAgentOverride', { userAgent: await t.eval('navigator.userAgent'), acceptLanguage: locale });
            const seen = [await open(), await open()];
            // Lo que la app guarda sola a los 12 segundos de abrir (el módulo de salud), sin esperarlos
            await t.eval(`await loadAppScript(BM_FILES.health);await HealthData.init();await HealthSyncService.syncHealthData({background:true}).catch(()=>{})`);
            const own = await t.eval(`localStorage.getItem('bm-health-prefs')!==null`); seen.push(await open());
            ok(locale, own && seen.join() === [lang, lang, lang].join(), [own, ...seen]);
            if (lang !== 'en') continue;
            await t.eval(seed(1)); await t.eval(`localStorage.removeItem('bm-lang')`);
            ok('una app ya usada, de cuando no se guardaba el idioma, sigue en castellano', await open() === 'es', await t.eval('state.lang'));
            // Y si se instala: los datos llegan de Safari a la app recién abierta, que arrancó en el idioma del teléfono
            const data = await t.eval('Object.assign({},localStorage)'), z = await (await b.phone({ env: makeEnv(), locale })).tab();
            await z.cdp('Emulation.setUserAgentOverride', { userAgent: await z.eval('navigator.userAgent'), acceptLanguage: locale }); await z.go(); const first = await z.eval('state.lang');
            await z.eval(`setTimeout(()=>applyTransfer({app:'BERSERKERMOD',data:${JSON.stringify(data)}},'x'),0)`); await z.until(`!!(state.user&&document.readyState==='complete')`);
            ok('también al traer sus datos a la app instalada', first === 'en' && await z.eval('state.lang') === 'es', [first, await z.eval('state.lang')]);
        }
    }),

    group('"15.000" en el cobro y en las calorías son quince mil', async (ok) => {
        const env = makeEnv(), { p, t, shares: [{ id }] } = await makeCoach(b, env, 'Ana', ['Prueba'], [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 3, reps: '5', kg: 60 }] }]);
        // Escribe de a una tecla, como en el teléfono: el campo se limpia mientras se escribe
        const type = (sel, text) => t.eval(`(()=>{const i=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length),V=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');V.set.call(i,'');for(const ch of ${JSON.stringify(text)}){V.set.call(i,V.get.call(i)+ch);i.dispatchEvent(new Event('input',{bubbles:true}))}return V.get.call(i)})()`);
        const sheet = () => t.text('.rup-sheet'), AMOUNT = '.rup-sheet input', routine = () => t.eval(`(await apiGetRoutine('${id}')).routine`);
        const closed = () => t.until(`!document.querySelector('.rup-overlay')`);
        await t.eval(`switchTab('routines');await openStudentDetail('${id}')`);
        const save = async (text) => { await t.eval(`window.__saved=0;openBillingSheet(null,async body=>{await api('PUT','/api/routines/${id}',body);window.__saved=1})`); await type(AMOUNT, text); const seen = await sheet(); await t.tap('Guardar', '.rup-sheet button'); await t.until('window.__saved'); return { seen, amount: ((await routine()).billing || {}).amount }; };
        const got = {}; for (const x of ['15.000', '15000', '15.000,50', '7.500']) got[x] = await save(x);
        ok('cobro: "15.000", "15000", "15.000,50" y "7.500"', got['15.000'].amount === 15000 && got['15000'].amount === 15000 && got['15.000,50'].amount === 15000.5 && got['7.500'].amount === 7500, got);
        ok('y antes de guardar muestra cómo quedó leído', got['15.000'].seen.includes('Se va a guardar $15.000 ') && got['15.000,50'].seen.includes('$15.000,50 ') && got['7.500'].seen.includes('$7.500 '), got);
        await save('15.000,50'); await t.eval(`await openStudentDetail('${id}')`); await t.eval(`[...document.querySelectorAll('#view-routines .card')].find(c=>c.querySelector('a[href*="wa.me"]')&&c.textContent.includes('💵')).querySelectorAll('button')[1].click()`); await sleep(60);
        ok('al editar aparece el mismo importe', (await sheet()).includes('$15.000,50 '), await sheet());
        p.log.length = 0; await t.tap('Guardar', '.rup-sheet button');
        for (const end = Date.now() + PATIENCE; Date.now() < end && !p.log.includes('GET /api/routines/' + id);) await sleep(30);   // vuelve a pedir la ficha recién cuando guardó
        ok('y guardar sin tocarlo no lo cambia', p.log[0] === 'PUT /api/routines/' + id && (await routine()).billing.amount === 15000.5, (await routine()).billing);
        // Meta de calorías que pone el coach
        await t.eval(`openTargetsSheet({id:'${id}'},[])`); await type('.rup-sheet input', '1.800');
        ok('meta del alumno: "1.800" se lee 1800', (await sheet()).includes('Se va a guardar 1.800 kcal'), await sheet());
        await t.tap('Guardar', '.rup-sheet button'); await closed();   // la hoja se cierra cuando el servidor contesta
        ok('y se guarda', ((await routine()).targets || {}).kcal === 1800, (await routine()).targets);
        // Comida a mano y edición de un alimento
        await t.eval(`document.getElementById('food-add-modal-v2').classList.add('show');setFoodTab('manual');document.getElementById('manual-food-name').value='Locro'`);
        await type('#manual-food-kcal', '1.250'); await type('#manual-food-protein', '7,5');
        await t.eval(`[...document.querySelectorAll('#food-tab-content button')].pop().click()`); await sleep(60);
        const food = await t.eval(`(({kcal,protein})=>({kcal,protein}))(state.customFoods[0]||{})`);
        ok('comida a mano: "1.250" son 1250 kcal, y los gramos siguen igual ("7,5")', food.kcal === 1250 && food.protein === 7.5, food);
        await t.eval(`document.querySelectorAll('.show').forEach(x=>x.classList.remove('show'));openFoodEditor({name:'Locro',kcal:52.125,protein:3},{onSave:f=>{window.__f=f}})`);
        ok('al editar un alimento con más decimales no lo multiplica', await t.eval(`document.querySelector('.fv-modal .food-manual-field input').value`) === '52.13');
        await type('.fv-modal .food-manual-field input', '1.250'); await t.eval(`[...document.querySelectorAll('.fv-modal button')].find(x=>x.textContent.includes('Guardar')).click()`);
        ok('y "1.250" son 1250 kcal', (await t.eval(`window.__f||{}`)).kcal === 1250, await t.eval(`window.__f||{}`));
        // En inglés, la coma es la de miles
        await t.eval(`state.lang='en';await loadLang('en');openBillingSheet(null,async()=>{})`); await type(AMOUNT, '1,250.75');
        ok('en inglés, "1,250.75"', (await sheet()).includes('$1,250.75 '), await sheet());
        // Los pesos no cambian: 72.500 sigue siendo 72,5
        await t.eval(`document.querySelector('.rup-overlay').remove();const i=h('input',{type:'number',inputmode:'decimal',id:'peso-x'});document.body.appendChild(i)`); await type('#peso-x', '72.500');
        ok('un peso se lee como siempre: "72.500" es 72,5', parseFloat(await t.eval(`document.getElementById('peso-x').value`)) === 72.5);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Ejercicio repetido en el día: cada tarjeta con sus series', async (ok) => {
        const env = makeEnv(), plan = [{ name: 'Día A', exercises: [treadmill(10), lift('Press de banca', 3, '5'), lift('Remo con barra', 2, '8'), lift('Press de banca', 2, '12'), treadmill(20)] }, { name: 'Día B', exercises: [lift('Sentadilla', 3, '5')] }];
        const ana = await makeCoach(b, env, 'Ana', ['Prueba'], plan), A = ana.shares[0];
        const { t } = await ready(b, { env }, 0);
        await t.eval(`{const s=await apiGetShareByToken('${A.token}');linkCoachRoutine(Object.assign({share_token:'${A.token}'},s.routine),true,s)}`);
        await t.eval(`switchTab('routines')`); await t.eval(`(()=>{const s=document.querySelector('#view-routines select');if(s&&s.value!=='1'){s.value='1';s.dispatchEvent(new Event('change',{bubbles:true}))}})()`);
        ok('la segunda tarjeta tiene sus propias series', (await cards(t)).join(' | ') === 'Cinta: x | Press de banca: x x x | Remo con barra: x x | Press de banca: x x | Cinta: x', await cards(t));
        const linked = () => t.eval(`document.querySelector('#view-routines .rt-ss-link').click();[...document.querySelectorAll('#view-routines .rt-ex-card')].map(c=>c.classList.contains('rt-ss')?1:0).join('')`);
        ok('unir la primera en superserie no une también la segunda', await linked() === '01100' && await linked() === '00000');
        await writeCard(t, 1, [[70, 5], [70, 5], [70, 5]]);
        ok('lo que se anota en la primera no aparece en la segunda', (await cards(t))[3] === 'Press de banca: x x', await cards(t));
        ok('ni como ejemplo', !(await t.eval(`[...document.querySelectorAll('#view-routines .rt-ex-card')][3].querySelector('input').placeholder`)).includes('70'));
        await writeCard(t, 3, [[50, 12], [50, 12]]); await writeCard(t, 0, [[10, 1.2]]); await writeCard(t, 4, [[20, 2.5]]);
        const full = 'Cinta: 10x1,2 | Press de banca: 70x5 70x5 70x5 | Remo con barra: x x | Press de banca: 50x12 50x12 | Cinta: 20x2,5';
        const shown = async () => (await cards(t)).join(' | ');
        ok('y la segunda no pisa la primera, tampoco en el cardio', await shown() === full, await shown());
        await t.go(); await t.eval(`switchTab('routines')`);
        ok('al recargar sigue todo en su tarjeta', await shown() === full, await shown());
        const flat = await t.eval(`JSON.parse(localStorage.getItem('bm-routine-draft')).exercises['Press de banca'].map(s=>s.kg+'x'+s.reps).join(' ')`);
        ok('el borrador guarda una sola lista, como la lee la versión anterior', flat === '70x5 70x5 70x5 50x12 50x12', flat);
        await t.eval(`finishRoutineSession()`); await t.until('!coachOutbox().length');
        const saved = (await t.eval(SESSIONS))[0];
        ok('en el historial va una sola vez, con todas las series en orden', saved.exercises.length === 1 && saved.exercises[0].exercise === 'Press de banca' && saved.exercises[0].sets.map((x) => x.kg + 'x' + x.reps).join(' ') === flat, saved);
        const cardio = await t.eval(`state.cardioSessions.map(c=>c.customName+' '+c.duration/60).sort().join(' | ')`);
        ok('y los dos cardios, cada uno con lo suyo', cardio === 'Cinta 10 | Cinta 20', cardio);
        const coach = (await call(env, 'GET', '/api/shares/' + A.token)).body.sessions;
        const seen = coach[0].exercises.map((e) => e.name + ' ' + (e.kind === 'cardio' ? e.min : e.sets.map((x) => x.kg + 'x' + x.reps).join(' '))).join(' | ');
        ok('al coach le llega igual', coach.length === 1 && seen === 'Press de banca ' + flat + ' | Cinta 10 | Cinta 20', seen);
        // La vez siguiente: cada tarjeta mira sus propias series
        await t.eval(`(()=>{const l=${SESSIONS};l[0].date='${dayOf(4)}';l[0].id-=4*864e5;localStorage.setItem('bm-sessions',JSON.stringify(l))})()`);
        await t.go(); await t.eval(`switchTab('routines');state.activeRoutineIdx=0;state.routineDayPicked=true;renderRoutines()`);
        const sugs = await t.eval(`[1,3].map(i=>{const e=[...document.querySelectorAll('#view-routines .rt-ex-card')][i].querySelector('.rt-sug');return e?e.textContent:''})`);
        ok('la próxima vez cada una sugiere según lo suyo', sugs[0].includes('72,5') && sugs[1].includes('52,5'), sugs);
        await t.eval(`[...document.querySelectorAll('#view-routines .rt-ex-card')][3].querySelector('.rt-set-check').click()`);
        ok('y el ✓ de la segunda carga su peso, no el de la primera', (await cards(t))[3] === 'Press de banca: 52,5x12 x' && (await cards(t))[1] === 'Press de banca: x x x', await cards(t));
        // Con una serie salteada en la primera, las demás no se corren de tarjeta
        await writeCard(t, 1, [[72.5, 5], ['', ''], [72.5, 5]]); await writeCard(t, 3, [[52.5, 12], [52.5, 12]]);
        await t.eval(`stopRestTimer();finishRoutineSession()`); await t.until('!coachOutbox().length');
        const two = await t.eval(`[0,1].map(k=>getPrevSets('Press de banca',null,cardHistory('Press de banca',k)).map(s=>s.kg+'x'+s.reps).join(' '))`);
        ok('una serie salteada no corre las demás de tarjeta', two.join(' | ') === '72.5x5 72.5x5 | 52.5x12 52.5x12', two);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Un entreno a medio hacer de la versión anterior, con un ejercicio repetido', async (ok) => {
        // Hasta la 2-63 las dos tarjetas compartían una lista, con el largo de la última
        const old = async (n1, n2, sets) => {
            const { t } = await ready(b, { env: makeEnv() }, 0);
            await t.eval(put('bm-routines', [{ name: 'Mía', plan: [{ name: 'Día A', exercises: [treadmill(10), lift('Press de banca', n1, '5'), lift('Press de banca', n2, '12'), treadmill(20)] }] }]));
            await t.eval(`(()=>{const x=${JSON.stringify({ dayIdx: 0, plan: 'Mía', planKey: 'custom', planIdx: 1, dayName: 'Día A', exercises: { Cinta: [], 'Press de banca': sets.map(([kg, reps]) => ({ kg: String(kg), reps: String(reps) })) }, cardio: { Cinta: { min: '10', km: '', done: true, sport: 'running', level: 1 } }, routineIdx: 0 })};x.date=todayStr();localStorage.setItem('bm-routine-draft',JSON.stringify(x))})()`);
            const raw = `localStorage.getItem('bm-routine-draft')`, before = await t.eval(raw);
            await t.go(); await t.eval(`switchTab('routines')`);
            const now = await cards(t), same = await t.eval(raw) === before;
            await t.eval(`finishRoutineSession()`); await sleep(50);
            return { now: now.join(' | '), same, saved: (await t.eval(SESSIONS))[0].exercises.map((e) => e.exercise + ' ' + e.sets.map((x) => x.kg + 'x' + x.reps).join(' ')).join(' | '), errors: t.errors };
        };
        const [x, y] = await Promise.all([old(4, 3, [[70, 5], [70, 5], ['', '']]), old(2, 4, [[70, 5], [70, 5], [50, 12], [50, 12]])]);
        ok('lo anotado queda en la primera y la segunda está para completar', x.now === 'Cinta: 10x | Press de banca: 70x5 70x5 x x | Press de banca: x x x | Cinta: x', x.now);
        ok('si había más series de las que entran en la primera, siguen en la segunda', y.now === 'Cinta: 10x | Press de banca: 70x5 70x5 | Press de banca: 50x12 50x12 x x | Cinta: x', y.now);
        ok('abrirlo no cambia lo guardado', x.same && y.same);
        ok('y al terminar no falta ninguna serie', x.saved === 'Press de banca 70x5 70x5' && y.saved === 'Press de banca 70x5 70x5 50x12 50x12', [x.saved, y.saved]);
        ok('sin errores en la página', !x.errors.length && !y.errors.length, [x.errors, y.errors]);
    }),

    group('Duración en Rutina: hasta la última serie anotada, aunque se finalice horas después', async (ok) => {
        const phone = async () => { const { t } = await ready(b, { env: makeEnv() }, 0); await myPlan(t, lift('Press de banca', 3, '5'), lift('Remo con barra', 2, '8')); await t.go(); await openMine(t); return t; };
        const late = async () => {   // 50 minutos de entreno; se cierra la app y se termina 13 horas después
            const t = await phone(); await at(t, 0); await writeCard(t, 0, [[70, 5]]); await tick(t, 0, 0);
            await at(t, 20); await writeCard(t, 0, [[70, 5], [70, 5]]); await tick(t, 0, 1);
            await at(t, 50); await writeCard(t, 1, [[60, 8]]);   // la última la escribe y no toca el ✓
            await t.go(); await at(t, 13 * 60); await openMine(t); await writeCard(t, 1, [['', 8]]); await writeCard(t, 1, [[62.5, 8]]);   // y corrige un número
            await t.eval(`finishRoutineSession()`); return { ...await last(t), e: t.errors };
        };
        const long = async () => { const t = await phone(); await at(t, 0); await writeCard(t, 0, [[70, 5]]); await tick(t, 0, 0); await at(t, 300); await writeCard(t, 0, [[70, 5], [70, 5]]); await tick(t, 0, 1); await at(t, 301); await t.eval(`finishRoutineSession()`); return last(t); };
        const once = async () => { const t = await phone(); await at(t, 0); await writeCard(t, 0, [[70, 5], [70, 5], [70, 5]]); for (const i of [0, 1, 2]) await tick(t, 0, i); await at(t, 9); await t.eval(`finishRoutineSession()`); return last(t); };
        const [a, z, o] = await Promise.all([late(), long(), once()]);
        ok('50 minutos, no 13 horas', a.min === 50, a);
        ok('las calorías también son de 50 minutos', a.kcal === 250, a.kcal);
        ok('con todo lo anotado', a.sets === '70x5 70x5 | 62.5x8', a.sets);
        ok('la hora de cada serie no queda en el historial', !a.raw.includes('"at"'), a.raw);
        ok('si pasaron más de 4 horas no se sabe cuánto entrenó: sin calorías', z.min === 240 && z.kcal === 0, z);
        ok('y si cargó todo junto, tampoco', o.min === 60 && o.kcal === 0, o);
        ok('sin errores en la página', !a.e.length, a.e);
    }),

    group('Duración en Libre, y en un entreno a medio hacer de la versión anterior', async (ok) => {
        const phone = async () => (await ready(b, { env: makeEnv() }, 0)).t;
        const late = async () => {
            const t = await phone(); await t.eval(`switchTab('train')`); await at(t, 0); await free(t, 70, 5); await at(t, 50); await free(t, 72.5, 5);
            await at(t, 90); await free(t, 99, 9); await t.eval(`[...document.querySelectorAll('#view-train .set-del')].pop().click()`);   // una de más, que borra
            await t.go(); await at(t, 13 * 60); await t.until(`document.body.innerText.includes('Guardar sesión')`); await t.tap('Guardar sesión'); await t.until(`${SESSIONS}.length===1`); return { ...await last(t), e: t.errors };
        };
        const old = async (key, draft, finish) => {
            const t = await phone(); await t.eval(`(()=>{const d=${JSON.stringify(draft)};d.date=d.sessionDate=todayStr();localStorage.setItem('${key}',JSON.stringify(d))})()`);
            await t.go(); await at(t, 0); await t.eval(finish); await sleep(50); return { ...await last(t), text: await t.text(), e: t.errors };
        };
        const start = T0 - 13 * 36e5, sets = [{ kg: '70', reps: '5' }, { kg: '70', reps: '5' }];
        const [a, x, y] = await Promise.all([late(),
            old('bm-routine-draft', { dayIdx: 0, plan: '', planKey: 'rec', dayName: 'Día A', startedAt: start, exercises: { 'Press de banca': sets.map((s) => ({ ...s, done: true })) } }, `finishRoutineSession()`),
            old('bm-train-draft', { sessionStart: start, selDay: 'Push', sessionSets: [{ exercise: 'Press de banca', sets: sets.map(() => ({ kg: 70, unit: 'kg', reps: 5 })) }] }, `finishSession()`)]);
        ok('Libre: 50 minutos y sus calorías, aunque termine 13 horas después', a.min === 50 && a.kcal === 250, a);
        ok('una serie borrada no estira la duración', a.sets === '70x5 72.5x5', a.sets);
        ok('la hora de cada serie no queda en el historial', !a.raw.includes('"at"'), a.raw);
        ok('Rutina de la versión anterior: no se sabe cuándo terminó, sin calorías', x.min === 60 && x.kcal === 0 && x.sets === '70x5 70x5', x);
        ok('Libre de la versión anterior: igual, y no dice "0min"', !y.min && y.kcal === 0 && y.sets === '70x5 70x5' && !/\b0 ?min/.test(y.text), y);
        ok('sin errores en la página', !a.e.length && !x.e.length && !y.e.length, [a.e, x.e, y.e]);
    }),

    group('Editar una sesión: en la unidad de la app y sin guardar campos vacíos', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }, 0), two = session(7, 3, { 'Press de banca': [60, 62.5, 40, 40], Fondos: [0] }); two.exercises[0].parts = [2, 2];
        await t.eval(put('bm-sessions', [two])); await t.go(); await t.eval(`setTrainingUnit('lbs');switchTab('stats');${unfold('stats', 1)}`);
        const raw = `localStorage.getItem('bm-sessions')`, before = await t.eval(raw), edit = () => t.tap('Editar', '#view-stats button'), save = () => t.tap('Guardar', '#view-stats button');
        const set = (i, v) => t.eval(`(()=>{const e=[...document.querySelectorAll('#view-stats .card input')][${i}];e.value='${v}';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
        await edit(); const units = await t.eval(`[...document.querySelectorAll('#view-stats .card span')].map(x=>x.textContent).filter(x=>/^(kg|lbs)$/.test(x)).join(' ')`);
        ok('con la app en libras dice lbs', units === 'lbs lbs lbs lbs lbs', units);
        await set(0, ''); await save(); await sleep(50);
        ok('con un peso vacío no guarda', await t.eval(raw) === before);
        ok('lo pide, en libras, y lleva a ese campo', (await t.text()).includes('Anotá lbs y reps') && await t.eval(`document.activeElement===document.querySelector('#view-stats .card input')`), await t.eval(`document.activeElement.outerHTML.slice(0,200)`));
        await set(0, '135'); await set(3, ''); await save(); await sleep(50);
        ok('con las reps vacías, tampoco', await t.eval(raw) === before);
        await set(3, '6'); await t.eval(`[...document.querySelectorAll('#view-stats .card button')].filter(x=>x.textContent==='✖')[2].click()`); await save(); await sleep(50);
        const now = (await t.eval(SESSIONS))[0].exercises;
        ok('completo, guarda lo que se escribió y el 0 de los ejercicios con tu peso', now[0].sets.map((x) => x.kg + 'x' + x.reps).join(' ') === '135x5 138x6 88x5' && now[1].sets[0].kg === 0, now);
        ok('borrar una serie de un ejercicio repetido no corre las de la otra tarjeta', (now[0].parts || []).join() === '2,1', now[0].parts);
        await t.eval(`setTrainingUnit('kg')`); const kg = (await t.eval(SESSIONS))[0].exercises[0].sets.map((x) => x.kg).join(' ');
        ok('y al volver a kilos no reaparece el peso viejo', kg === '61.25 62.5 40', kg);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('El nombre del plan entra completo a 360 px, en los tres idiomas', async (ok) => {
        // El renglón entre "Anterior" y "Siguiente": si se corta, cuántos renglones usa y si parte alguna palabra
        const name = (t) => t.eval(`(()=>{const c=[...document.querySelectorAll('#view-routines .card')].find(x=>x.children.length===3&&x.querySelectorAll('button').length===2&&x.querySelector('span.label')),e=c.querySelector('span.label'),r=document.createRange(),tx=e.firstChild;let from=0;const words=tx.data.split(' ').map(w=>{r.setStart(tx,from);r.setEnd(tx,from+=w.length);from++;return new Set([...r.getClientRects()].map(q=>Math.round(q.top))).size});r.selectNodeContents(e);return{text:e.textContent,cut:e.scrollWidth>e.clientWidth||e.scrollHeight>e.clientHeight+1,lines:new Set([...r.getClientRects()].map(q=>Math.round(q.top))).size,whole:words.every(n=>n===1),high:Math.round(c.getBoundingClientRect().height),page:document.documentElement.scrollWidth}})()`);
        const long = 'Fuerza e hipertrofia de cuatro días para la temporada de verano 2027 con foco en espalda';
        await Promise.all(['es', 'en', 'pt'].map(async (lang) => {
            const { t } = await ready(b, { env: makeEnv(), width: 360, lang }, 1, lang); await t.eval(`switchTab('routines')`);
            const x = await name(t);
            ok(lang + ': entra completo, en uno o dos renglones y sin partir palabras', !x.cut && x.lines <= 2 && x.whole && x.page <= 360, x);
            if (lang !== 'es') return;
            await t.eval(put('bm-routines', [{ name: long, plan: [{ name: 'Día A', exercises: [lift('Remo con barra', 3, '8')] }] }])); await t.go(); await openMine(t);
            const y = await name(t);
            ok('uno propio muy largo ocupa dos renglones y no agranda la tarjeta', y.text === long && y.high <= x.high + 1 && y.page <= 360, [x.high, y]);
            ok('sin errores en la página', t.errors.length === 0, t.errors);
        }));
    })
]);

await b.close();
end();
