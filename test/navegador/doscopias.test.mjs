// La app abierta en dos lados a la vez (auditoría dic 2026, A-3 y A-25): dos pestañas, o la app instalada y Chrome.
// Lo que se anota en una no puede pisar, borrar ni duplicar lo de la otra.
import { askReset, away, browser, call, crash, KEPT, makeCoach, makeEnv, PATIENCE, ready, sleep, SNAP, suite, unfold } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('la app abierta en dos lados');

const read = (t, key) => t.eval(`JSON.parse(localStorage.getItem('${key}')||'null')`);
const put = (key, v) => `localStorage.setItem('${key}',${JSON.stringify(JSON.stringify(v))})`;
// Todo lo guardado, menos lo que el módulo de salud anota solo a los 12 segundos de abrir
const DATA = `JSON.stringify(Object.keys(localStorage).filter(k=>/^bm-(?!health-)/.test(k)).sort().map(k=>[k,localStorage.getItem(k)]))`;
// La misma app en dos pestañas del mismo teléfono, las dos abiertas con los mismos datos. Con deaf, la segunda
// no se entera de lo que guarda la primera hasta que se la vuelve a mirar, como cuando el teléfono la congela.
async function two(deaf) {
    const { p, t: a } = await ready(b, { env: makeEnv() }, 4), z = await p.tab();
    if (deaf) await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const add=window.addEventListener;window.addEventListener=function(e){if(e!=='storage')add.apply(this,arguments)}}` });
    await z.go();
    for (const t of [a, z]) await t.eval(KEPT);   // al abrir leen IndexedDB: que no les llegue después lo que anote la otra
    return { p, a, z };
}
// Lo que escribe una pestaña tarda un instante en verse en la otra: se espera a que tengan lo mismo. Se miran las dos cada
// vez: la app también guarda cosas sola, y puede ser justo en el medio
const same = async (from, to) => {
    let x, y;
    for (const until = Date.now() + PATIENCE; Date.now() < until; await sleep(20)) if ((x = await from.eval(DATA)) === (y = await to.eval(DATA))) return true;
    const [m, n] = [x, y].map((s) => new Map(JSON.parse(s)));
    console.log(`    (no pasó en ${PATIENCE / 1000} s: lo mismo en las dos. Distinto: ${[...new Set([...m.keys(), ...n.keys()])].filter((k) => m.get(k) !== n.get(k))})`);
    return false;
};
// Las pestañas del banco están siempre ocultas: volver a una es decirle que ahora se ve, como hace el teléfono
const SEEN = (v) => `Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'${v}'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>${v !== 'visible'}});document.dispatchEvent(new Event('visibilitychange'))`;
const look = async (to, from) => { await same(from, to); await from.eval(SEEN('hidden')); await to.eval(SEEN('visible')); };

const ROUTINES = `switchTab('routines')`;
// Escribe en la serie n de la pantalla (la primera es 1), como si fuera con los dedos
const row = (n, kg, reps) => `(()=>{const set=(i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))};const [k,p]=document.querySelectorAll('#view-routines .rt-set-row')[${n - 1}].querySelectorAll('input');set(k,'${kg}');set(p,'${reps}')})()`;
const ROWS = `[...document.querySelectorAll('#view-routines .rt-set-row')].map(x=>[...x.querySelectorAll('input')].map(i=>i.value).join('x')).map((v,i)=>v==='x'?'':(i+1)+':'+v).filter(Boolean).join(' ')`;
const DRAFT = `(()=>{const d=JSON.parse(localStorage.getItem('bm-routine-draft')||'null');return d?Object.values(d.exercises).flat().filter(s=>s.kg!==''&&s.reps!=='').length:0})()`;
const setsOf = (s) => s.exercises.reduce((n, e) => n + e.sets.length, 0);
const free = (kg, reps, ex = 'Sentadilla') => `switchTab('train');state.selEx='${ex}';renderTrain();$('inp-kg').value='${kg}';$('inp-reps').value='${reps}';addSet();stopRestTimer()`;
const press = (key) => `(()=>{const l=[...document.querySelectorAll('button')].filter(x=>x.getClientRects().length&&x.textContent.trim()===t('${key}'));if(l.length)l.pop().click();return l.length})()`;
const APART = press('session_merge_no');   // "Ya entrenaste hoy": dejarlos separados
const eat = (name, grams = 100) => `openPortionModal({name:'${name}',kcal_100g:130,protein_100g:2.7,carbs_100g:28,fat_100g:0.3});$('portion-grams').value='${grams}';confirmPortionAdd()`;
const UNDO = `document.querySelector('#undo-bar button').click()`;
const exNames = (l) => l.map((s) => s.exercises.map((e) => e.exercise).join('+')).join(' / ');

await Promise.all([
    group('A-3: lo que se agrega en cada una queda', async (ok) => {
        const { a, z } = await two(), n0 = (await read(a, 'bm-sessions')).length;
        await a.eval(free(100, 5)); await a.eval('finishSession()'); await a.eval(eat('Arroz')); await a.eval('addWater(250)');
        await look(z, a);
        await z.eval(free(60, 8, 'Press de banca')); await z.eval('finishSession()'); await z.eval(APART); await z.eval(eat('Pollo')); await z.eval('addWater(500)');
        const ss = await read(z, 'bm-sessions');
        ok('están los dos entrenos, el último primero, y los de antes', ss.length === n0 + 2 && exNames(ss.slice(0, 2)) === 'Press de banca / Sentadilla', [ss.length, exNames(ss.slice(0, 2))]);
        ok('las dos comidas', (await read(z, 'bm-food')).map((x) => x.name.split(' ')[0]).sort().join() === 'Arroz,Pollo', (await read(z, 'bm-food')).map((x) => x.name));
        ok('y el agua de los dos lados', (await read(z, 'bm-water')).reduce((n, w) => n + w.ml, 0) === 750, await read(z, 'bm-water'));
        await look(a, z);
        ok('al volver a la primera, muestra todo', await a.eval('state.sessions.length') === n0 + 2 && await a.eval('state.foodLog.length') === 2 && await a.eval('todayWaterMl()') === 750, [await a.eval('state.sessions.length'), await a.eval('state.foodLog.length')]);
        const d = await a.eval(DATA);
        await look(z, a); await look(a, z); await look(z, a);
        ok('ir y volver sin tocar nada no reescribe nada', await z.eval(DATA) === d && await a.eval(DATA) === d);
        // Si las dos están a la vista (pantalla partida), sin tocar nada también se entera
        await z.eval(eat('Banana'));
        ok('y si está a la vista se actualiza sola', await a.until('state.foodLog.length===3'));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: lo que se borra en una no vuelve desde la otra', async (ok) => {
        const { a, z } = await two(); await a.eval(eat('Arroz')); await a.eval(eat('Pollo')); await look(z, a);
        const all = await read(a, 'bm-sessions'), id = all[1].id;
        await a.eval(`state.sessions=state.sessions.filter(s=>s.id!==${id});saveSessions()`); await same(a, z);
        await z.eval(free(100, 5)); await z.eval('finishSession()');
        let ss = await read(z, 'bm-sessions');
        ok('un entreno borrado no reaparece al guardar otro en la segunda', ss.length === all.length && !ss.some((s) => s.id === id), ss.map((s) => s.id));
        await look(a, z);
        ok('y el nuevo se ve en la primera', await a.eval('state.sessions.length') === all.length && await a.eval(`state.sessions[0].exercises[0].exercise`) === 'Sentadilla');
        // Una comida, con Deshacer
        const DEL = `(()=>{switchTab('home');const i=state.foodLog.findIndex(x=>x.name.startsWith('Arroz')),[g]=state.foodLog.splice(i,1);saveFoodLog();undoBar('x',()=>{state.foodLog.splice(i,0,g);saveFoodLog()})})()`;
        const foods = async (t) => (await read(t, 'bm-food')).map((x) => x.name.split(' ')[0]).sort().join();
        await a.eval(DEL); await same(a, z); await z.eval(eat('Banana'));
        ok('una comida borrada tampoco', await foods(z) === 'Banana,Pollo', await foods(z));
        await look(a, z); await a.eval(UNDO); await same(a, z); await z.eval(eat('Leche'));
        ok('y si se deshace, vuelve en las dos', await foods(z) === 'Arroz,Banana,Leche,Pollo' && await z.eval('state.foodLog.length') === 4, await foods(z));
        // Al revés: lo borra la segunda y guarda la primera
        await look(z, a); await z.eval(`state.sessions=state.sessions.filter(s=>s.id!==${all[2].id});saveSessions()`); await same(z, a);
        await a.eval(`state.sessions[0].duration=33;saveSessions()`);
        ss = await read(a, 'bm-sessions');
        ok('ni al revés', !ss.some((s) => s.id === all[2].id) && ss[0].duration === 33, ss.map((s) => s.id));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: si las dos cambian lo mismo queda lo último, y nada más se pierde', async (ok) => {
        const { a, z } = await two(), first = async (t) => (await read(t, 'bm-sessions'))[0].exercises[0].sets;
        const edit = (n) => `state.histExpanded=state.sessions[${n}].id;switchTab('stats');renderStats();${unfold('stats', 1)};${press('stats_edit_btn')}`;
        const type = (n, v) => `(()=>{const i=document.querySelectorAll('#view-stats input')[${n}];i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}))})()`;
        const sets0 = await first(a);
        await a.eval(edit(0)); await z.eval(edit(0));
        await a.eval(type(0, '111')); await a.eval(press('btn_save')); await same(a, z);
        await z.eval(type(3, '15')); await z.eval(press('btn_save'));
        let s = await first(z);
        ok('las dos corrigen el mismo entreno: quedan las dos correcciones', s[0].kg === 111 && s[1].reps === 15 && s.length === sets0.length, s);
        await a.eval(edit(0)); await a.eval(type(0, '120')); await a.eval(press('btn_save')); await same(a, z);
        await z.eval(edit(0)); await z.eval(type(0, '130')); await z.eval(press('btn_save'));
        s = await first(z);
        ok('las dos corrigen la misma serie: queda la última', s[0].kg === 130 && s[1].reps === 15, s);
        // Perfil: cada una cambia otra cosa
        await look(a, z);
        await a.eval(`state.user.weight=84.5;saveUser()`); await same(a, z);
        await z.eval(`state.user.name='Otro nombre';saveUser()`);
        let u = await read(z, 'bm-user');
        ok('el perfil junta lo que cambió cada una', u.weight === 84.5 && u.name === 'Otro nombre' && u.routinePlan.length === 4, [u.weight, u.name]);
        await same(z, a); await a.eval(`state.user.name='El último';saveUser()`);
        ok('y con el mismo dato queda el último', (await read(a, 'bm-user')).name === 'El último' && (await read(a, 'bm-user')).weight === 84.5);
        // Con un entreno abierto para corregir, la otra le suma ejercicios
        await a.eval(free(100, 5)); await a.eval('finishSession()'); await look(z, a); await z.eval(edit(0)); await same(z, a);
        await a.eval(free(40, 10, 'Remo con barra')); await a.eval('finishSession()'); await a.eval(press('session_merge_yes')); await same(a, z);
        await z.eval(type(0, '105')); await z.eval(press('btn_save'));
        const top = (await read(z, 'bm-sessions'))[0];
        ok('corregir un entreno al que la otra le sumó ejercicios no los borra', exNames([top]) === 'Sentadilla+Remo con barra' && top.exercises[0].sets[0].kg === 105, top.exercises);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: mirar en una no borra lo que está en curso en la otra', async (ok) => {
        const { a, z } = await two(true);
        await a.eval(ROUTINES); await a.eval(row(1, 80, 8)); await a.eval(row(2, 82.5, 7)); await same(a, z);
        await z.eval(ROUTINES);
        ok('abrir Rutinas no toca el entreno en curso', await z.eval(DRAFT) === 2, await z.eval(DRAFT));
        await z.eval(`state.activeRoutineIdx++;renderRoutines()`); await z.eval(`saveImportedRoutine({name:'Importada',days:[{name:'Día X',exercises:[{name:'Prensa',sets:3,reps:'10'}]}]})`);
        ok('mirar otro día o importar una rutina tampoco', await z.eval(DRAFT) === 2, await z.eval(DRAFT));
        await look(z, a);
        ok('al volver a la segunda, muestra el entreno en curso', await z.eval(ROWS) === '1:80x8 2:82.5x7', await z.eval(ROWS));
        await look(a, z);
        ok('y en la primera sigue en pantalla', await a.eval(ROWS) === '1:80x8 2:82.5x7' && await a.eval('state.customRoutines.length') === 1, await a.eval(ROWS));
        // Cardio: el cronómetro corre en una, la otra elige un deporte
        const pick = (sport) => `switchTab('cardio');${unfold('cardio', 0)};[...document.querySelectorAll('.sport-card')][SPORTS.findIndex(x=>x.id==='${sport}')].click()`;
        await a.eval(pick('running')); await a.eval('startCardio()'); await same(a, z);
        await z.eval(pick('cycling'));
        const run = await read(z, 'bm-cardio-run');
        ok('elegir un deporte no borra el cronómetro de la otra', !!run && run.running === true && run.sport === 'running', run);
        await look(z, a); ok('y se ve corriendo', await z.eval('state.cardioRunning&&state.cardioSport') === 'running', await z.eval('state.cardioSport'));
        await z.eval('pauseCardio()'); await look(a, z);
        ok('pausarlo en una lo pausa en la otra', await a.eval('state.cardioRunning') === false && await a.eval('!state.cardioInterval') === true);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: el mismo entreno anotado desde las dos', async (ok) => {
        const { a, z } = await two(), n0 = (await read(a, 'bm-sessions')).length;
        await a.eval(ROUTINES); await z.eval(ROUTINES);
        await a.eval(row(1, 80, 8)); await a.eval(row(2, 80, 7)); await look(z, a);
        ok('la segunda ve lo anotado', await z.eval(ROWS) === '1:80x8 2:80x7', await z.eval(ROWS));
        await z.eval(row(3, 60, 10)); await same(z, a); await a.eval(row(4, 65, 9));   // la primera, sin haberse enterado todavía
        ok('anotar en una no pisa lo de la otra', await a.eval(DRAFT) === 4, await a.eval(DRAFT));
        await look(z, a);
        ok('las dos muestran las cuatro', await z.eval(ROWS) === '1:80x8 2:80x7 3:60x10 4:65x9', await z.eval(ROWS));
        await z.eval(row(1, '', '')); await look(a, z);
        ok('lo que se borra en una se borra en la otra', await a.eval(ROWS) === '2:80x7 3:60x10 4:65x9' && await a.eval(DRAFT) === 3, await a.eval(ROWS));
        const d = await a.eval(DATA); await look(z, a); await look(a, z);
        ok('y sin tocar nada no se reescriben', await a.eval(DATA) === d);
        await look(z, a); await z.eval('finishRoutineSession()'); await same(z, a);
        await a.eval('finishRoutineSession()');
        let ss = await read(a, 'bm-sessions');
        ok('terminar en las dos lo guarda una sola vez, completo', ss.length === n0 + 1 && setsOf(ss[0]) === 3, [ss.length, setsOf(ss[0])]);
        await look(a, z);
        ok('y en ninguna queda en curso', await a.eval('routineHasData(state.routineSession)') === false && await a.eval(ROWS) === '' && await a.eval(DRAFT) === 0, await a.eval(ROWS));
        await a.eval(row(1, 50, 5)); await look(z, a);
        ok('el que sigue es uno nuevo y se ve en las dos', await z.eval(ROWS) === '1:50x5' && (await read(z, 'bm-sessions')).length === n0 + 1, await z.eval(ROWS));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: descartar en una, y deshacer', async (ok) => {
        const { a, z } = await two(), DISCARD = `state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`;
        await a.eval(ROUTINES); await z.eval(ROUTINES);
        await a.eval(row(1, 80, 8)); await a.eval(row(2, 80, 7)); await look(z, a);
        await z.eval(DISCARD); await look(a, z);
        ok('lo descartado en una se va de la otra', await a.eval(ROWS) === '' && await a.eval(DRAFT) === 0, await a.eval(ROWS));
        await look(z, a); await z.eval(UNDO); await look(a, z);
        ok('con "Deshacer" vuelve en las dos', await a.eval('Object.values(state.routineSession.exercises).flat().filter(s=>s.kg).length') === 2 && await a.eval(DRAFT) === 2, await a.eval(DRAFT));
        await look(z, a); await z.eval(DISCARD); await same(z, a); await a.eval('saveRoutineDraft()');
        ok('y si se descarta, guardar en la otra no lo trae', await a.eval(DRAFT) === 0, await a.eval(DRAFT));
        await a.go(); ok('tampoco al volver a abrirla', await a.eval('routineHasData(state.routineSession)') === false);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: Libre desde las dos', async (ok) => {
        const { a, z } = await two(), n0 = (await read(a, 'bm-sessions')).length, LIST = `state.sessionSets.map(e=>e.exercise+':'+e.sets.map(s=>s.kg).join()).join(' ')`;
        await a.eval(free(100, 5)); await same(a, z); await z.eval(free(105, 5)); await same(z, a); await a.eval(free(60, 8, 'Press de banca'));
        await look(z, a);
        ok('quedan las series de las dos, en orden', await z.eval(LIST) === 'Sentadilla:100,105 Press de banca:60', await z.eval(LIST));
        await z.eval(`document.querySelector('#view-train .set-del').click()`); await look(a, z);
        ok('la que se borra en una se va de la otra', await a.eval(LIST) === 'Sentadilla:105 Press de banca:60' && await a.eval(`document.querySelectorAll('#view-train .set-card').length`) === 2, await a.eval(LIST));
        await a.eval('finishSession()'); await same(a, z); await z.eval('finishSession()');
        const ss = await read(z, 'bm-sessions');
        ok('terminar en las dos lo guarda una sola vez', ss.length === n0 + 1 && setsOf(ss[0]) === 2, [ss.length, setsOf(ss[0])]);
        await look(z, a);
        ok('y no queda nada en curso', await z.eval('state.sessionSets.length') === 0 && await read(z, 'bm-train-draft') === null, await z.eval(LIST));
        // Descartar desde "Sesión sin guardar", al abrir, y deshacer
        await z.eval(free(70, 5)); await a.go(); await a.until(`document.body.innerText.includes(t('draft_title'))`);
        await a.eval(press('draft_discard')); await look(z, a);
        ok('descartar al abrir también vale para la otra', await z.eval('state.sessionSets.length') === 0, await z.eval(LIST));
        await look(a, z); await a.eval(UNDO); await look(z, a);
        ok('y se puede deshacer', await z.eval(LIST) === 'Sentadilla:70' && (await read(z, 'bm-train-draft')).sessionSets.length === 1, await z.eval(LIST));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: pasar a libras en una', async (ok) => {
        const { a, z } = await two(true), kg0 = (await read(a, 'bm-sessions'))[0].exercises[0].sets[0].kg, lb = (kg) => Math.round(kg / 0.45359237 * 10) / 10;
        await z.eval(ROUTINES); await z.eval(row(1, 60, 5)); await look(a, z);
        await z.eval(`state.trainVals={Sentadilla:{kg:'100',reps:'5'}}`);   // lo último que se escribió en Libre
        await a.eval(`setTrainingUnit('lbs')`); await same(a, z);
        await z.eval(row(2, 62.5, 5));   // la segunda todavía muestra kg
        await look(z, a);
        const kgs = await z.eval(`Object.values(state.routineSession.exercises).flat().filter(s=>s.kg).map(s=>Number(s.kg))`);
        ok('la otra pasa a libras con lo que tenía a medio anotar', await z.eval('state.unit') === 'lbs' && kgs.length === 2 && Math.abs(kgs[0] - lb(60)) < 0.2 && Math.abs(kgs[1] - lb(62.5)) < 0.2, [await z.eval('state.unit'), kgs]);
        ok('y el peso escrito en Libre', await z.eval('state.trainVals.Sentadilla.kg') === '220.5', await z.eval('state.trainVals'));
        await z.eval('finishRoutineSession()');
        const ss = await read(z, 'bm-sessions'), old = ss[1].exercises[0].sets[0];
        ok('y al guardar no mezcla kilos con libras', Math.abs(old.kg - lb(kg0)) < 0.2 && old.orig === kg0 && Math.abs(ss[0].exercises[0].sets[0].kg - lb(60)) < 0.2, [old, ss[0].exercises[0].sets[0]]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: resetear o restaurar una copia en una', async (ok) => {
        const { a, z } = await two();
        const old = await a.eval(`(()=>{const k={'bm-user':JSON.stringify(Object.assign({},state.user,{name:'De la copia'})),'bm-sessions':JSON.stringify(state.sessions.slice(0,1)),'bm-coach-id':localStorage.getItem('bm-coach-id')};return JSON.stringify({keys:k,schema:SCHEMA_VERSION})})()`);
        await a.eval(`setTimeout(()=>applyBackup(${old}),0)`); await a.until(`state.user&&state.user.name==='De la copia'`); await same(a, z);
        await z.eval(`addWater(250);state.user&&saveUser();saveSessions()`).catch(() => { });
        ok('lo que había en la otra no pisa la copia restaurada', (await read(a, 'bm-user')).name === 'De la copia' && (await read(a, 'bm-sessions')).length === 1, [(await read(a, 'bm-user')).name, (await read(a, 'bm-sessions')).length]);
        ok('y la otra pasa a mostrar la restaurada', await z.until(`state.user&&state.user.name==='De la copia'&&state.sessions.length===1`));
        // Un entreno borrado antes vuelve si estaba en la copia
        const s1 = await read(a, 'bm-sessions');
        await a.eval(`state.sessions=[];saveSessions()`); await a.eval(`setTimeout(()=>applyBackup(${old}),0)`); await a.until(`state.sessions.length===1`);
        await z.until(`state.sessions.length===1`); await z.eval(`saveSessions()`);
        ok('restaurar una copia trae también lo que se había borrado', (await read(z, 'bm-sessions')).length === 1 && s1.length === 1);
        await askReset(a);
        await a.until(`!state.user&&!localStorage.getItem('bm-user')`); await same(a, z);
        await z.eval(`state.user&&saveUser();saveSessions()`).catch(() => { });
        ok('después de resetear, los datos no vuelven desde la otra', await a.eval(`localStorage.getItem('bm-user')`) === null && !(await read(a, 'bm-sessions') || []).length, await a.eval(`Object.keys(localStorage)`));
        ok('y las dos quedan en el primer ingreso', await z.until(`!state.user&&$('onboarding').style.display!=='none'`));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    // La otra copia puede leer entre una escritura y la siguiente: acá cada una tarda, para que siempre pase
    group('A-3: la otra lee justo en el medio de un guardado', async (ok) => {
        const SLOW = `{const p=Storage.prototype;for(const f of ['setItem','removeItem']){const o=p[f];p[f]=function(){o.apply(this,arguments);for(const e=Date.now()+200;Date.now()<e;);}}}`;
        const { a, z } = await two(), foods = async (t) => (await read(t, 'bm-food')).map((x) => x.name.split(' ')[0]).sort().join();
        await a.eval(eat('Arroz')); await a.eval(eat('Pollo')); await a.eval(ROUTINES); await a.eval(row(1, 60, 8)); await a.eval(row(2, 60, 7)); await look(z, a);
        const copy = await a.eval(`JSON.stringify({keys:{'bm-user':JSON.stringify(state.user),'bm-sessions':JSON.stringify(state.sessions.slice(0,1)),'bm-coach-id':localStorage.getItem('bm-coach-id')},schema:SCHEMA_VERSION})`);
        await a.eval(SLOW);
        await a.eval(`(()=>{const i=state.foodLog.findIndex(x=>x.name.startsWith('Arroz')),[g]=state.foodLog.splice(i,1);saveFoodLog();undoBar('x',()=>{state.foodLog.splice(i,0,g);saveFoodLog()})})()`);
        await look(z, a);
        ok('no repone lo que se está borrando', await foods(z) === 'Pollo' && await z.eval('state.foodLog.length') === 1, await foods(z));
        await a.eval(UNDO); await look(z, a); await z.eval(eat('Leche'));
        ok('ni borra lo que se está recuperando', await foods(z) === 'Arroz,Leche,Pollo', await foods(z));
        await a.eval(`setTrainingUnit('lbs')`); await look(z, a);
        const wrong = `(l)=>l.flatMap(s=>s.exercises).flatMap(e=>e.sets).filter(s=>s.origUnit!=='kg'||Math.abs(s.kg-convertLoad(s.orig,'kg','lbs'))>0.01).length`;
        ok('no mezcla kilos con libras', await z.eval('state.unit') === 'lbs' && await z.eval(`(${wrong})(state.sessions)`) === 0 && await z.eval(`(${wrong})(JSON.parse(localStorage.getItem('bm-sessions')))`) === 0, [await z.eval('state.unit'), await z.eval(`(${wrong})(state.sessions)`)]);
        ok('tampoco en lo que está en curso', await z.eval(`Object.values(state.routineSession.exercises).flat().filter(s=>s.kg).map(s=>s.kg).join()`) === '132.5,132.5', await z.eval(`Object.values(state.routineSession.exercises).flat().filter(s=>s.kg).map(s=>s.kg).join()`));
        await a.eval(`state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`); await look(z, a);
        ok('no repone el entreno que se está descartando', await z.eval(DRAFT) === 0 && await z.eval('routineHasData(state.routineSession)') === false, await z.eval(DRAFT));
        await a.eval(`setTimeout(()=>applyBackup(${copy}),0)`); await a.until('state.sessions.length===1&&!state.foodLog.length');
        ok('ni suma lo que había a la copia que se está restaurando', await z.until('state.sessions.length===1&&!state.foodLog.length') && (await read(a, 'bm-sessions')).length === 1 && !(await read(a, 'bm-food') || []).length, [(await read(a, 'bm-sessions')).length, await read(a, 'bm-food')]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    // Y si le parece que en el teléfono falta algo, no lo repone en el acto: su escritura taparía la que está en camino
    group('A-3: una copia que nadie toca no escribe encima de la otra', async (ok) => {
        const SLOW = (before, after) => `{const p=Storage.prototype,wait=(ms)=>{for(const e=Date.now()+ms;Date.now()<e;);};for(const f of ['setItem','removeItem']){const o=p[f];p[f]=function(){wait(${before});o.apply(this,arguments);wait(${after})}}}`;
        const { a, z } = await two();
        await a.eval(free(100, 5)); await a.eval('finishSession()'); await a.eval(free(40, 10, 'Remo con barra')); await look(z, a);
        // Sumarlo al anterior borra un entreno y cambia el otro: la segunda relee cuando ya está la marca y falta la lista
        await z.eval(`clearTimeout(_heard);window.__heard=heard;heard=()=>{}`);
        const joined = a.eval(`finishSession();${SLOW(0, 500)};${press('session_merge_yes')}`);
        await z.until(`(localStorage.getItem('bm-sync')||'').includes('"gone":{"bm-sessions"')`);
        await z.eval(`heard=__heard;${SLOW(800, 0)};reread()`); await joined; await a.eval(eat('Arroz')); await look(z, a);
        const both = async (t) => [exNames((await read(t, 'bm-sessions')).slice(0, 1)), await t.eval(`state.sessions[0].exercises.length`)];
        ok('sumar un entreno al anterior: queda con todo', (await both(z)).join() === 'Sentadilla+Remo con barra,2' && (await both(a)).join() === 'Sentadilla+Remo con barra,2', [await both(z), await both(a)]);
        // Lo que una versión anterior pisó, sí se repone
        await z.eval(`localStorage.setItem('bm-food','[]')`); ok('lo que pisó una versión anterior vuelve', await a.until(`JSON.parse(localStorage.getItem('bm-food')).length===1`), await read(a, 'bm-food'));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: al coach le llega una sola vez', async (ok) => {
        const env = makeEnv(), day = (name, ex) => ({ name, exercises: ex.map((n) => ({ name: n, kind: 'strength', sets: 3, reps: '8' })) });
        const { shares: [{ token }] } = await makeCoach(b, env, 'Ana', ['Prueba'], [day('A1', ['Sentadilla', 'Press de banca']), day('A2', ['Peso muerto'])]);
        // Los envíos quedan esperando hasta que la prueba los deja pasar
        const gates = [], net = { on: true, hold: false };
        const { p, t: a } = await ready(b, { env, net, onApi: async (r, u) => { if (net.hold && r.method === 'POST' && u.pathname.endsWith('/sessions')) await new Promise((res) => gates.push(res)); return null; } });
        const posts = () => p.log.filter((x) => x === 'POST /api/shares/' + token + '/sessions').length, coach = async () => (await call(env, 'GET', '/api/shares/' + token)).body.sessions || [];
        await a.eval(`await (async()=>{const s=await apiGetShareByToken('${token}');linkCoachRoutine(Object.assign({share_token:'${token}'},s.routine),true,s)})()`);
        const z = await p.tab(); await z.go();
        const plan = `state.activeRoutinePlanIdx=1;state.activeRoutineIdx=0;state.routineSession={};switchTab('routines')`, BOTH = `window.__sent=0;flushCoachOutbox().then(()=>{__sent=1})`;
        await a.eval(plan); await a.eval(row(1, 80, 8)); net.on = false; await a.eval('finishRoutineSession()'); await a.until('!_coachTurn||coachOutbox().length===1'); net.on = true;
        await a.eval('await flushCoachOutbox()'); const n0 = posts();   // si salió al volver la señal, esa es la única vez
        await a.eval(`{const d=coachDayPayload(state.customRoutines[0],todayStr());d.exercises[0].sets[0].kg=82.5;queueCoachSession('${token}',d)}`); await same(a, z);   // con otro peso: si el coach ya lo tiene igual, no sale
        net.hold = true; await a.eval(`${BOTH};0`); await z.eval(`${BOTH};0`);
        await a.until('true'); for (const end = Date.now() + PATIENCE; Date.now() < end && !gates.length;) await sleep(50);
        net.hold = false; gates.splice(0).forEach((f) => f());
        ok('las dos terminan', await a.until('__sent===1') && await z.until('__sent===1'));
        ok('lo que estaba en cola sale una sola vez', posts() - n0 === 1, posts() - n0);
        ok('y la cola queda vacía', (await read(a, 'bm-coach-outbox') || []).length === 0, await read(a, 'bm-coach-outbox'));
        // "Ya entrenaste hoy" abierta en una: la otra no lo manda por su cuenta
        const n1 = posts();
        await a.eval(plan); await a.eval(row(4, 60, 10)); await a.eval('finishRoutineSession()');
        ok('la pregunta está abierta', (await a.text()).includes('Ya entrenaste hoy'));
        await same(a, z); await z.eval('await flushCoachOutbox()'); await z.eval(`${ROUTINES};await syncCoachRoutines(true)`);
        ok('mientras tanto la otra no lo manda', posts() === n1, posts() - n1);
        await a.eval(press('session_merge_yes')); await a.until(`!coachOutbox().length`);
        const d = await coach();
        ok('al elegir sale una vez, con el día completo', posts() - n1 === 1 && d.length === 1 && d[0].exercises.length === 2, [posts() - n1, d[0] && d[0].exercises]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: una pestaña congelada por el teléfono', async (ok) => {
        const { a, z } = await two(), n0 = (await read(a, 'bm-sessions')).length;
        await z.eval(ROUTINES); await z.eval(row(1, 80, 8)); await same(z, a);
        await z.cdp('Page.setWebLifecycleState', { state: 'frozen' });
        await a.eval(eat('Arroz')); await look(a, a); await a.eval(ROUTINES); await a.eval(row(2, 82.5, 6)); await a.eval(`state.user.weight=84;saveUser()`);
        await z.cdp('Page.setWebLifecycleState', { state: 'active' });
        ok('al descongelarse tiene lo que se anotó mientras tanto', await z.until(`state.foodLog.length===1&&state.user.weight===84&&Object.values(state.routineSession.exercises).flat().filter(s=>s.kg).length===2`));
        await z.eval('finishRoutineSession()');
        const ss = await read(z, 'bm-sessions');
        ok('y al terminar ahí no falta nada', ss.length === n0 + 1 && setsOf(ss[0]) === 2, [ss.length, setsOf(ss[0])]);
        await look(a, z); ok('la otra lo da por terminado', await a.eval('routineHasData(state.routineSession)') === false);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-25: la copia en IndexedDB, con la app abierta en dos lados', async (ok) => {
        const { a, z } = await two(true);
        const kinds = async (t, n) => { let l = []; for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if ((l = (await t.eval(KEPT)).filter((r) => r.text).map((r) => r.kind)).length === n) break; return l; };   // los que están en curso
        await a.eval(ROUTINES); await a.eval(row(1, 80, 8)); await look(z, a); await z.eval(ROUTINES); await z.eval(row(2, 80, 7)); await look(a, z);
        ok('el mismo entreno en las dos es una sola copia', (await kinds(a, 1)).join() === 'bm-routine-draft', await kinds(a, 1));
        await a.eval('finishRoutineSession()'); await same(a, z); await z.eval('saveRoutineDraft()');   // la segunda todavía no se enteró
        ok('terminado en una, la otra no lo vuelve a escribir', !(await kinds(z, 0)).length, await kinds(z, 0));
        await a.go(); await z.go(); await sleep(300);
        ok('y no reaparece en ninguna', !await a.eval('routineHasData(state.routineSession)') && !await z.eval('routineHasData(state.routineSession)'));
        // Uno distinto en cada una (dos días de la rutina): en localStorage entra uno solo
        const day = (i) => `switchTab('routines');state.activeRoutineIdx=${i};state.routineDayPicked=true;renderRoutines()`, now = `Object.values((state.routineSession||{}).exercises||{}).flat().filter(s=>s.kg).map(s=>s.kg).join()`;
        await a.eval(day(0)); await a.eval(row(1, 81, 8)); await z.eval(day(1)); await z.eval(row(1, 52, 5)); await same(z, a);
        ok('dos entrenos distintos: cada uno tiene su copia', (await kinds(a, 2)).length === 2, await kinds(a, 2));
        const n0 = (await read(a, 'bm-sessions')).length, first = async () => { await a.go(); await a.until(`${now}!==''`); return a.eval(now); };
        await z.close(); const one = await first(); await a.eval('finishRoutineSession()'); await a.eval(APART); const other = await first();
        ok('si se cierran las dos, al abrir vuelve uno, y al terminarlo el otro', one === '52' && other === '81', [one, other]);
        await a.eval('finishRoutineSession()'); await a.eval(APART);
        ok('y se guardan los dos', (await read(a, 'bm-sessions')).length === n0 + 2 && !(await kinds(a, 0)).length, [(await read(a, 'bm-sessions')).length - n0, await kinds(a, 0)]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('Corte después de "Terminar", con la app abierta en dos lados', async (ok) => {
        const { a, z } = await two(), n0 = (await read(a, 'bm-sessions')).length, idle = `!routineHasData(state.routineSession)&&localStorage.getItem('bm-routine-draft')===null`;
        const done = async (fn) => { for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if (fn((await a.eval(KEPT)).filter((r) => r.done))) return; };
        await a.eval(ROUTINES); await a.eval(row(1, 80, 8)); await same(a, z); const some = await a.eval(SNAP);
        await a.eval(row(2, 80, 7)); await look(z, a); await z.eval(ROUTINES); await z.eval(row(3, 80, 6)); await look(a, z); await a.eval('finishRoutineSession()'); await done((l) => l.length); await same(a, z);
        await crash([a, z], some); await a.until(`state.sessions.length===${n0 + 1}`); await z.until(`state.sessions.length===${n0 + 1}`);
        let ss = await read(a, 'bm-sessions');
        ok('al abrir las dos a la vez entra una sola vez, con lo anotado en las dos', ss.length === n0 + 1 && setsOf(ss[0]) === 3, [ss.length, setsOf(ss[0])]);
        ok('y no queda en curso en ninguna', await a.until(idle) && await z.until(idle));
        // Terminado en una y corregido en la otra
        await z.eval(`state.editSessId=state.sessions[0].id;state.editData=JSON.parse(JSON.stringify(state.sessions[0]));state.editFrom=JSON.parse(JSON.stringify(state.sessions[0]));switchTab('stats');(()=>{const i=document.querySelector('#view-stats input');i.value='91';i.dispatchEvent(new Event('input'))})()`);
        await z.eval(press('btn_save')); await same(z, a); await done((l) => l.some((r) => r.s && r.s.exercises[0].sets[0].kg === 91));
        await crash([a, z], some); await a.until(`state.sessions.length===${n0 + 1}`); ss = await read(a, 'bm-sessions');
        ok('si se corrigió en la otra, vuelve corregido', ss.length === n0 + 1 && ss[0].exercises[0].sets[0].kg === 91, [ss.length, ss[0].exercises[0].sets[0].kg]);
        // Y borrado en la otra
        await z.until(`state.sessions.length===${n0 + 1}`); await z.eval(`state.sessions=state.sessions.slice(1);saveSessions()`); await same(z, a); await done((l) => l.length && l.every((r) => !r.s)); await crash([a, z], some);
        ok('si se borró en la otra, no vuelve ni en curso', await a.until(idle) && await z.until(idle) && (await read(a, 'bm-sessions')).length === n0, (await read(a, 'bm-sessions')).length);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: la otra se abre justo cuando se está descartando', async (ok) => {
        const { a, z } = await two(), saved = `localStorage.getItem('bm-train-draft')`; await away(z); await a.eval(free(100, 5));
        // Descartar son dos escrituras: la marca y sacar lo anotado. La que se abre puede ver una y todavía no la otra
        await a.eval(`{const o=Storage.prototype.removeItem;Storage.prototype.removeItem=function(k){if(this===localStorage&&k==='bm-train-draft'){window.__late=()=>o.call(localStorage,k);return}return o.apply(this,arguments)}}`);
        await a.eval('showTrainDraftPrompt()'); await a.eval(press('draft_discard')); const now = await a.eval('Date.now()');
        ok('quedó en el medio', await a.eval(`!!window.__late&&${saved}!==null&&state.sessionSets.length===0`));
        await z.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Date.now=()=>${now}` }); await z.go();   // aunque la PC tarde en abrirla, para la app es el mismo instante
        ok('en la que se abre no está en curso', await z.eval('state.sessionSets.length') === 0, await z.eval('state.sessionSets.length'));
        await a.eval('__late()'); await same(a, z); await sleep(1500);   // lo que falta se repone al segundo
        ok('ni vuelve a guardarse', await z.eval(`${saved}===null&&state.sessionSets.length===0`) && await a.eval(`${saved}===null&&state.sessionSets.length===0`), [await z.eval(saved), await a.eval(saved)]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: ventanas abiertas en las dos', async (ok) => {
        const { a, z } = await two();
        // La hoja para terminar el mismo cronómetro
        await a.eval(`state.cardioSport='running';state.cardioRunning=true;state.cardioStartTime=Date.now()-600000;saveCardioRun();switchTab('cardio')`); await z.go();
        await z.eval(`switchTab('cardio');stopCardio()`); await same(z, a); await a.eval('stopCardio()');
        await z.eval(press('cardio_edit_save')); await same(z, a); await a.eval(press('cardio_edit_save'));
        ok('guardar el mismo cronómetro en las dos anota un solo cardio', (await read(a, 'bm-cardio')).length === 1, (await read(a, 'bm-cardio')).length);
        await look(a, z); ok('y queda en cero', await a.eval('state.cardioTimer') === 0 && await read(a, 'bm-cardio-run') === null, await read(a, 'bm-cardio-run'));
        // Sesión de running guiada
        await a.eval(`startRunSession('5k',1,1)`); const rg = await a.eval('!!state.rg');
        await z.go(); await z.until(`!!document.querySelector('.rg-ov')`); await look(a, z);
        await a.eval('rgFinish(false)'); await look(z, a);
        ok('terminar la sesión guiada en una la cierra en la otra', rg && await z.eval(`!state.rg&&!document.querySelector('.rg-ov')`) && await read(z, 'bm-run-guided') === null, [rg, await read(z, 'bm-run-guided')]);
        // Plantillas de rutina del coach: se borra la que se tocó, aunque la lista haya cambiado
        await a.eval(put('bm-coach-templates', ['Uno', 'Dos', 'Tres'].map((name) => ({ name, plan: [], created: '2026-12-01' })))); await a.go(); await z.go();
        await z.eval(`${ROUTINES};routineCreator={open:true,step:0,forAlumno:true,name:'',alumnoName:'',days:1,plan:[]};renderRoutines()`);
        await a.eval(`state.coachTemplates=state.coachTemplates.filter(x=>x.name!=='Uno');saveCoachTemplates()`); await look(z, a);
        await z.eval(`(()=>{const p=[...document.querySelectorAll('.pill')].find(x=>x.textContent.startsWith('Dos'));if(p)p.lastChild.click()})()`);
        ok('borrar una plantilla borra esa y no otra', (await read(z, 'bm-coach-templates')).map((x) => x.name).join() === 'Tres', (await read(z, 'bm-coach-templates')).map((x) => x.name));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    group('A-3: "Revisá estos pesos" con el historial cambiado por la otra', async (ok) => {
        const { a, z } = await two(), bad = (await read(a, 'bm-sessions')).map((s, i) => ({ ...s, exercises: [{ exercise: 'Sentadilla', sets: [{ kg: i === 1 ? 725 : 72.5, reps: 8 }] }] }));
        await a.eval(put('bm-sessions', bad)); await a.eval(put('bm-coma', { dot: true })); await a.go(); await z.go();
        await a.eval('openCommaReview()'); const asked = await a.eval('commaRows().length');
        await z.eval(free(40, 10, 'Curl con barra')); await z.eval('finishSession()'); await same(z, a);
        await a.until(`state.sessions.length===${bad.length + 1}`);
        await a.eval(`(()=>{const b=[...document.querySelectorAll('.rup-sheet button')].find(x=>/72[.,]5/.test(x.textContent));if(b)b.click()})()`);
        const ss = await read(a, 'bm-sessions');
        ok('corrige el peso que se tocó y no pierde el entreno nuevo', asked === 1 && ss.length === bad.length + 1 && ss[2].exercises[0].sets[0].kg === 72.5 && ss[0].exercises[0].sets[0].kg === 40, ss.map((s) => s.exercises[0].sets[0].kg));
        await look(z, a); ok('y la otra ya no pregunta', await z.eval('commaRows().length') === 0, await z.eval('commaRows().length'));
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),

    // El día que se publica, puede quedar abierta la versión anterior, que no une: acá se la imita escribiendo como ella
    group('A-3: la otra es la versión anterior, que pisa', async (ok) => {
        const { a, z } = await two(true), old = await read(a, 'bm-sessions');
        const back = (expr) => a.until(expr), stored = (n) => `JSON.parse(localStorage.getItem('bm-sessions')).length===${n}`;   // lo repone un segundo después
        await a.eval(free(100, 5)); await a.eval('finishSession()'); await same(a, z);
        const theirs = { id: Date.now(), date: old[0].date, day: 'X', exercises: [{ exercise: 'Prensa', sets: [{ kg: 200, reps: 10 }] }] };
        await z.eval(put('bm-sessions', [theirs, ...old])); await look(a, z); await back(stored(old.length + 2));
        let ss = await read(a, 'bm-sessions');
        ok('lo que pisó vuelve, y queda lo que ella agregó', ss.length === old.length + 2 && exNames(ss).includes('Prensa') && exNames(ss).includes('Sentadilla'), exNames(ss));
        await a.eval(`state.sessions=state.sessions.filter(s=>s.id!==${old[1].id});saveSessions()`); await same(a, z); await z.eval(put('bm-sessions', ss)); await look(a, z); await back(stored(ss.length - 1));
        ok('lo que se borró acá no vuelve porque ella lo tenga', !(await read(a, 'bm-sessions')).some((s) => s.id === old[1].id) && await a.eval('state.sessions.length') === ss.length - 1, (await read(a, 'bm-sessions')).length);
        // El entreno en curso
        await a.eval(ROUTINES); await a.eval(row(1, 80, 8)); await a.eval(row(2, 80, 7)); await same(a, z);
        await z.eval(`localStorage.removeItem('bm-routine-draft')`); await look(a, z); await back(`${DRAFT}===2`);   // ella lo borra con solo abrir Rutinas
        ok('si borra el entreno en curso, vuelve a quedar guardado', await a.eval(DRAFT) === 2 && await a.eval(ROWS) === '1:80x8 2:80x7', [await a.eval(DRAFT), await a.eval(ROWS)]);
        await same(a, z); await z.eval(`(()=>{const d=JSON.parse(localStorage.getItem('bm-routine-draft')),l=Object.values(d.exercises)[0];l[2].kg='70';l[2].reps='6';l[0].kg='';l[0].reps='';delete d.sid;localStorage.setItem('bm-routine-draft',JSON.stringify(d))})()`);
        await look(a, z);
        ok('lo que ella anota se suma, y lo que ella no tenía no se borra', await a.eval(ROWS) === '1:80x8 2:80x7 3:70x6', await a.eval(ROWS));
        // Lo termina ella: guarda el entreno y borra el borrador, sin dejar marca
        await back(`${DRAFT}===3`); await same(a, z); ss = await read(z, 'bm-sessions');
        const done = { id: Date.now(), date: await a.eval('todayStr()'), day: 'D', exercises: [{ exercise: await a.eval(`Object.keys(state.routineSession.exercises)[0]`), sets: [{ kg: 80, reps: 8 }, { kg: 80, reps: 7 }, { kg: 70, reps: 6 }] }] };
        await z.eval(put('bm-sessions', [done, ...ss])); await z.eval(`localStorage.removeItem('bm-routine-draft')`); await look(a, z);
        ok('si lo termina ella, acá no sigue en curso ni se duplica', await a.eval('routineHasData(state.routineSession)') === false && await a.eval(DRAFT) === 0 && await a.eval('state.sessions.length') === ss.length + 1, [await a.eval(DRAFT), await a.eval('state.sessions.length')]);
        ok('sin errores en las páginas', a.errors.length + z.errors.length === 0, [a.errors, z.errors]);
    }),
]);

await b.close(); end();
