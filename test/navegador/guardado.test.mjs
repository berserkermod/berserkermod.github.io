// Que lo anotado no se pierda al guardar (auditoría dic 2026): sin lugar en el teléfono (A-8) y cierre brusco de Chrome (A-25).
import { APP, browser, KEPT, makeEnv, putKept, ready, seed, sleep, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('que no se pierda lo que se guarda');

const read = (t, key) => t.eval(`JSON.parse(localStorage.getItem('${key}')||'null')`);
const put = (key, v) => `localStorage.setItem('${key}',${JSON.stringify(JSON.stringify(v))})`;
const setsOf = (s) => s.exercises.reduce((n, e) => n + e.sets.length, 0);
const ROUTINES = `switchTab('routines')`;
const fill = (n, kg = '80', reps = '8') => `(()=>{const set=(i,v)=>{i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))};[...document.querySelectorAll('#view-routines .rt-set-row')].slice(0,${n}).forEach(x=>{const [k,p]=x.querySelectorAll('input');set(k,'${kg}');set(p,'${reps}')})})()`;
const ON_SCREEN = `[...document.querySelectorAll('#view-routines .rt-set-row')].filter(x=>[...x.querySelectorAll('input')].every(i=>i.value!=='')).length`;
const free = (kg, reps, ex = 'Sentadilla') => `switchTab('train');state.selEx='${ex}';renderTrain();$('inp-kg').value='${kg}';$('inp-reps').value='${reps}';addSet();stopRestTimer()`;

// ── Sin lugar en el teléfono (A-8) ──
// Se llena el almacenamiento de verdad, con un dato que no es de la app, hasta que no entra ni una letra
// (Chrome da unos 5 millones). leave: cuánto lugar dejar.
const full = (leave = 0) => `(()=>{let s='';const add=(n)=>{try{localStorage.setItem('relleno',s+'x'.repeat(n));s+='x'.repeat(n);return true}catch{return false}};for(let n=4e6;n>=1;n=Math.floor(n/2))add(n);while(add(1));if(${leave})localStorage.setItem('relleno',s.slice(${leave}))})()`;
const ROOM = `localStorage.removeItem('relleno')`;
const NOTICE = 'No se pudo guardar';
// Los avisos cortos que muestra la app y el archivo que baja quedan anotados para mirarlos
const WATCH = `window.__said=[];window.__copy=null;{const _f=flash;flash=function(m){__said.push(m);return _f.apply(this,arguments)}}URL.createObjectURL=(x)=>{__copy=x;return 'blob:prueba'}`;
const DATA = `(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith('bm-')&&k!=='bm-last-backup')o[k]=localStorage.getItem(k).replace(/"savedAt":\\d+/,'')}return o})()`;   // sin la hora en que se guardó el borrador
const diff = (a, z) => Object.keys({ ...a, ...z }).filter((k) => a[k] !== z[k]);
const notice = async (t) => (await t.text('.bm-confirm')).includes(NOTICE);
const close = (t) => t.eval(`[...document.querySelectorAll('.bm-confirm')].forEach(x=>x.click())`);   // tocar afuera
// Baja la copia que ofrece el aviso y la lee como la leería la app al restaurarla
const copy = async (t) => {
    await t.eval('__copy=null'); await t.tap('Descargar una copia'); await t.until('!!__copy', 3000);
    const j = await t.eval(`__copy?parseBackup(JSON.parse(await __copy.text())):null`);
    return (key) => (j ? JSON.parse(j.keys[key] || 'null') : null);
};
const said = async (t, re) => (await t.eval('__said')).filter((m) => re.test(m));

// ── Cierre brusco de Chrome (A-25) ──
// Chrome pasa localStorage al disco con demora: si el teléfono lo cierra de golpe, al abrir está como segundos antes.
// Acá se lo vuelve atrás a mano (SNAP es cómo estaba) con la app ya cerrada, desde otra página del sitio, y se reabre.
const SNAP = `JSON.stringify(Object.assign({},localStorage))`;
const crash = async (t, snap) => { await t.cdp('Page.navigate', { url: APP.replace(/[^/]*$/, 'sw.js') }); await t.until(`location.pathname.endsWith('sw.js')`); await t.eval(`(()=>{localStorage.clear();Object.entries(JSON.parse(${JSON.stringify(snap)})).forEach(([k,v])=>localStorage.setItem(k,v))})()`); await t.go(); };
// Espera a que IndexedDB tenga lo mismo que el borrador (una versión que no lo usa, sigue a los 2 segundos)
const onDisk = async (t, key = 'bm-routine-draft') => { const now = await t.eval(`localStorage.getItem('${key}')`); for (const end = Date.now() + 2000; Date.now() < end; await sleep(20)) if ((await t.eval(KEPT)).some((r) => r.text === now)) return true; return false; };
const gone = async (t) => { for (const end = Date.now() + 2000; Date.now() < end; await sleep(20)) if (!(await t.eval(KEPT)).length) return true; return false; };
const LIVE = `Object.values((state.routineSession||{}).exercises||{}).flat().filter(s=>s.kg!==''&&s.reps!=='').map(s=>s.kg+'x'+s.reps).join(' ')`;
const LIST = `state.sessionSets.map(e=>e.exercise+':'+e.sets.map(s=>s.kg).join()).join(' ')`;
const press = (key) => `(()=>{const l=[...document.querySelectorAll('button')].filter(x=>x.getClientRects().length&&x.textContent.trim()===t('${key}'));if(l.length)l.pop().click();return l.length})()`;
const again = (n, v) => Array(n).fill(v).join(' ');

await Promise.all([
    group('Sin lugar: la rutina no se da por guardada', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        await t.eval(ROUTINES); await t.eval(fill(4));
        const n0 = (await read(t, 'bm-sessions')).length, before = await t.eval(DATA);
        await t.eval(full()); await t.eval(fill(6));
        ok('al anotar una serie que no entra, avisa', await notice(t), await t.text('.bm-confirm'));
        await close(t); await t.eval(fill(6, '82,5'));
        ok('una sola vez, no por cada número', !(await notice(t)));
        await t.tap('FINALIZAR'); await sleep(100);
        ok('terminar no dice "guardado" ni abre la tarjeta para compartir', (await said(t, /guardad/i)).length === 0 && await t.eval(`$('share-modal').style.display!=='flex'`), await t.eval('__said'));
        ok('avisa que no se pudo', await notice(t));
        ok('las 6 series siguen en pantalla', await t.eval(ON_SCREEN) === 6, await t.eval(ON_SCREEN));
        ok('el borrador y todo lo demás quedan como estaban', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        const c = await copy(t), ss = c('bm-sessions') || [];
        ok('la copia que ofrece trae ese entreno, con sus 6 series, y los de antes', ss.length === n0 + 1 && setsOf(ss[0]) === 6 && ss[0].exercises[0].sets[0].kg === 82.5, ss.length);
        await t.eval(ROOM); await t.tap('FINALIZAR'); await sleep(100);
        const now = await read(t, 'bm-sessions');
        ok('con lugar se guarda, una sola vez', now.length === n0 + 1 && setsOf(now[0]) === 6 && (await said(t, /guardado/i)).length === 1, [now.length, await t.eval('__said')]);
        ok('y recién ahí se va el borrador', await read(t, 'bm-routine-draft') === null && await t.eval(`!routineHasData(state.routineSession)`));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: el cardio de la rutina no se guarda solo', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        await t.eval(ROUTINES); await t.eval(fill(6)); await t.eval(`state.routineSession.cardio={'Cinta':{min:'20',km:'3',sport:'running'}};saveRoutineDraft()`);
        const before = await t.eval(DATA), n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(full(350)); await t.eval('finishRoutineSession()'); await sleep(100);   // entra el cardio, el entreno no
        ok('si el entreno no entra, no queda el cardio suelto', diff(before, await t.eval(DATA)).length === 0 && await notice(t), diff(before, await t.eval(DATA)));
        ok('ni en pantalla', await t.eval('state.cardioSessions.length') === 0, await t.eval('state.cardioSessions.length'));
        await close(t); await t.eval(ROOM); await t.eval('finishRoutineSession()'); await sleep(100);
        ok('con lugar: un entreno y un cardio', (await read(t, 'bm-sessions')).length === n0 + 1 && (await read(t, 'bm-cardio')).length === 1);
        // Un día de solo cardio
        await t.eval(`closeShareModal();${ROUTINES};state.routineSession.cardio={'Remo':{min:'15',km:'2',sport:'rowing'}};saveRoutineDraft()`);
        await t.eval(full()); await t.eval('finishRoutineSession()'); await sleep(50);
        ok('un día de solo cardio tampoco se pierde', (await read(t, 'bm-routine-draft') || {}).cardio !== undefined && await t.eval(`state.routineSession.cardio.Remo.min`) === '15' && await notice(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: Libre', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        await t.eval(free(100, 5)); await t.eval(free(105, 5));
        const n0 = (await read(t, 'bm-sessions')).length, before = await t.eval(DATA);
        await t.eval(full()); await t.eval(free(110, 5));
        ok('al agregar una serie que no entra, avisa', await notice(t)); await close(t);
        await t.eval('finishSession()'); await sleep(50);
        ok('terminar no dice "guardada"', (await said(t, /guardad|récord|PR/i)).length === 0 && await notice(t), await t.eval('__said'));
        ok('las 3 series siguen en pantalla y el borrador como estaba', await t.eval(`document.querySelectorAll('#view-train .set-card').length`) === 3 && diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        const c = await copy(t), ss = c('bm-sessions') || [];
        ok('la copia trae las 3', ss.length === n0 + 1 && setsOf(ss[0]) === 3, ss.length);
        // Lo mismo desde "Sesión sin guardar", al volver a abrir. La serie que no entraba quedó en IndexedDB
        await t.until(`(${KEPT}).some(r=>JSON.parse(r.text).sessionSets[0].sets.length===3)`, 2000);
        await t.go(); await t.eval(WATCH); await t.until(`document.body.innerText.includes('Guardar sesión')`);
        ok('al abrir no avisa: todavía no se quiso guardar nada', !await t.eval(`document.body.innerText.includes('${NOTICE}')`)); await t.tap('Guardar sesión'); await sleep(100);
        ok('desde "Sesión sin guardar" tampoco se pierde, y quedan las 3 a la vista', await notice(t) && await t.eval(`state.tab==='train'&&document.querySelectorAll('#view-train .set-card').length`) === 3, await t.eval(`document.querySelectorAll('#view-train .set-card').length`));
        await close(t); await t.eval(ROOM); await t.eval('finishSession()'); await sleep(50);
        ok('con lugar se guarda una vez', (await read(t, 'bm-sessions')).length === n0 + 1 && await read(t, 'bm-train-draft') === null);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: comidas, agua y alimentos propios', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        await t.eval(`openPortionModal({name:'Arroz',kcal_100g:130,protein_100g:2.7,carbs_100g:28,fat_100g:0.3});$('portion-grams').value='150'`);
        const before = await t.eval(DATA), OPEN = `$('portion-modal').classList.contains('show')&&$('portion-grams').value`;
        await t.eval(full()); await t.eval('confirmPortionAdd()');
        ok('una comida que no entra no se da por anotada', (await said(t, /Arroz/)).length === 0 && await notice(t) && await t.eval('state.foodLog.length') === 0, await t.eval('__said'));
        ok('y la ventana sigue abierta con lo escrito', await t.eval(OPEN) === '150', await t.eval(OPEN));
        const c = await copy(t);
        ok('la copia la trae', (c('bm-food') || []).some((x) => x.name.startsWith('Arroz')), c('bm-food'));
        await t.eval('addWater(250)');
        ok('el agua que no entra no se suma', await t.eval('todayWaterMl()') === 0 && await notice(t), await t.eval('todayWaterMl()')); await close(t);
        await t.eval(`openAddFoodModal();setFoodTab('manual');$('manual-food-name').value='Budín';$('manual-food-kcal').value='300'`); await t.tap('Guardar y'); await sleep(50);
        ok('un alimento propio tampoco: queda escrito', await t.eval(`state.customFoods.length===0&&$('manual-food-name').value`) === 'Budín' && await notice(t), await t.eval('state.customFoods.length')); await close(t);
        ok('nada de lo guardado cambió', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        await t.eval(ROOM); await t.eval('confirmPortionAdd()');
        ok('con lugar se anota una vez', (await read(t, 'bm-food')).length === 1 && (await said(t, /Arroz/)).length === 1, await read(t, 'bm-food'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: cardio, medidas y peso', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        const SHEET = `(document.querySelector('.fv-modal input[inputmode=decimal]')||{}).value`, type = (v) => `(()=>{const i=document.querySelector('.fv-modal input[inputmode=decimal]');i.value='${v}';i.dispatchEvent(new Event('input'))})()`;
        await t.eval(`switchTab('cardio');openCardioSheet({sport:'running',level:1,duration:0,date:todayStr()},'manual');${type(30)}`);
        await t.eval(full()); await t.tap('Guardar'); await sleep(50);
        ok('un cardio que no entra no se da por guardado', await notice(t) && await t.eval('state.cardioSessions.length') === 0 && (await said(t, /kcal/)).length === 0, await t.eval('__said'));
        ok('la hoja sigue abierta con lo escrito', await t.eval(SHEET) === '30', await t.eval(SHEET)); await close(t);
        await t.eval(ROOM); await t.tap('Guardar'); await sleep(50);
        ok('con lugar se guarda una vez', (await read(t, 'bm-cardio')).length === 1 && await t.eval(SHEET) === undefined);
        // Corregir uno guardado
        const one = await read(t, 'bm-cardio');
        await t.eval(`openCardioSheet(state.cardioSessions[0],'edit');${type(3000)};${type(300)}`); await t.eval(full()); await t.tap('Guardar'); await sleep(50);
        ok('una corrección que no entra no cambia nada', JSON.stringify(await read(t, 'bm-cardio')) === JSON.stringify(one) && await t.eval('JSON.stringify(state.cardioSessions)') === JSON.stringify(one) && await notice(t), await t.eval('state.cardioSessions'));
        ok('y sigue escrita', await t.eval(SHEET) === '300'); await close(t); await t.eval(`document.querySelector('.fv-modal').remove()`);
        // Medidas y peso
        await t.eval(`{const c=document.createElement('div');c.id='prueba';document.body.appendChild(c);renderMeasuresCard(c);c.querySelector('input').value='81'}`);
        await t.eval(`document.querySelector('#prueba .btn-primary').click()`);
        ok('las medidas no dicen "guardadas"', await notice(t) && await read(t, 'bm-measures') === null && (await said(t, /medidas/i)).length === 0 && await t.eval(`document.querySelector('#prueba input').value`) === '81', await t.eval('__said'));
        const c = await copy(t);
        ok('la copia las trae', ((c('bm-measures') || [])[0] || {}).waist === 81, c('bm-measures'));
        await t.eval(`switchTab('home');{const w=document.createElement('div');w.id='peso';document.body.appendChild(w);renderWeightCard(w);w.querySelector('input').value='84,5'.replace(',','.');w.querySelector('button').click()}`);
        ok('el peso tampoco, y el del perfil no cambia', await notice(t) && await read(t, 'bm-bodyweight') === null && await t.eval('state.user.weight') === 80 && (await said(t, /peso/i)).length === 0, [await t.eval('state.user.weight'), await t.eval('__said')]);
        await close(t); await t.eval(ROOM); await t.eval(`document.querySelector('#peso button').click()`);
        ok('con lugar, los dos', (await read(t, 'bm-bodyweight')).length === 1 && (await read(t, 'bm-user')).weight === 84.5, await read(t, 'bm-bodyweight'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: rutinas, perfil y unidad', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        const before = await t.eval(DATA);
        await t.eval(full());
        await t.eval(`showPdfPreview({name:'Importada',days:[{name:'Día X',exercises:[{name:'Prensa',sets:3,reps:'10'}]}]})`);
        await t.tap(await t.eval(`t('routine_import_save')`)); await sleep(50);
        ok('una rutina importada que no entra no se da por guardada', await notice(t) && await t.eval('state.customRoutines.length') === 0 && (await said(t, /import/i)).length === 0, await t.eval('__said')); await close(t);
        ok('y sigue en pantalla para volver a guardarla', (await t.text()).includes('Importada'));
        await t.eval(`[...document.querySelectorAll('button')].filter(x=>x.textContent===t('btn_cancel')).pop().click()`);
        await t.eval(`${ROUTINES};routineCreator={open:true,step:1,name:'Mía',days:1,plan:[{name:'Día 1',exercises:[{name:'Prensa',kind:'strength',sets:3,reps:'10'}]}]};renderRoutines();$('routine-finalize-btn').click()`); await sleep(50);
        ok('una rutina creada tampoco: el creador sigue abierto', await notice(t) && await t.eval('routineCreator.open') === true && await t.eval('state.customRoutines.length') === 0 && (await said(t, /Rutina Guardada/i)).length === 0, await t.eval('__said')); await close(t);
        await t.eval(`routineCreator.open=false;switchTab('profile')`);
        ok('cambiar objetivo y días: no lo aplica a medias', await t.eval(`applyPlanChange({goal:'strength',days:6,level:'avanzado',focus:'upper'})`) === false && await t.eval('state.user.days+state.user.goal') === '4muscle' && await notice(t), await t.eval('state.user.days+state.user.goal')); await close(t);
        await t.eval(`state.sessionSets=[{exercise:'Sentadilla',sets:[{kg:100,unit:'kg',reps:5,at:1}]}]`); const live = await t.eval('JSON.stringify([state.sessions,state.sessionSets])');
        await t.eval(`setTrainingUnit('lbs')`);
        ok('pasar a libras: o todo o nada', await t.eval('state.unit') === 'kg' && await t.eval('JSON.stringify([state.sessions,state.sessionSets])') === live && await notice(t), await t.eval('state.unit')); await close(t);
        ok('nada de lo guardado cambió', diff(before, await t.eval(DATA)).length === 0, diff(before, await t.eval(DATA)));
        await t.eval(ROOM); await t.eval(`state.sessionSets=[];setTrainingUnit('lbs')`);
        ok('con lugar pasa a libras', await t.eval(`localStorage.getItem('bm-unit')`) === 'lbs' && (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].origUnit === 'kg');
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Sin lugar: corregir un entreno viejo y el primer ingreso', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await t.eval(WATCH);
        const before = await t.eval(DATA), first = (s) => s.exercises[0].sets[0].kg, kg0 = first((await read(t, 'bm-sessions'))[0]);
        await t.eval(`state.editSessId=state.sessions[0].id;state.editData=JSON.parse(JSON.stringify(state.sessions[0]));switchTab('stats');(()=>{const i=document.querySelector('#view-stats input');i.value='1234.5';i.dispatchEvent(new Event('input'))})()`);
        await t.eval(full()); await t.tap('Guardar'); await sleep(50);
        ok('no dice que lo actualizó', await notice(t) && (await said(t, /actualizad/i)).length === 0 && await t.eval('state.sessions[0].exercises[0].sets[0].kg') === kg0, await t.eval('__said')); await close(t);
        ok('y lo corregido sigue en pantalla', await t.eval(`document.querySelector('#view-stats input').value`) === '1234.5' && diff(before, await t.eval(DATA)).length === 0);
        await t.eval(ROOM); await t.tap('Guardar'); await sleep(50);
        ok('con lugar se guarda', first((await read(t, 'bm-sessions'))[0]) === 1234.5, first((await read(t, 'bm-sessions'))[0]));
        ok('sin errores en la página', t.errors.length === 0, t.errors);

        const p = await b.phone({ env: makeEnv() }), n = await p.tab(); await n.go(); await n.eval(WATCH);
        await n.eval(`Object.assign(onbData,{name:'Prueba',age:'30',weight:'80',height:'178',sex:'M',level:'intermedio',goal:'muscle',days:4,wantsNutrition:true,country:'Argentina'})`);
        await n.eval(full()); await n.eval('finishOnboarding()'); await sleep(50);
        ok('primer ingreso: si no entra, no pasa de pantalla', await notice(n) && await n.eval(`state.user===null&&$('onboarding').style.display!=='none'`) === true, await n.eval('state.user')); await close(n);
        await n.eval(ROOM); await n.eval('finishOnboarding()');
        ok('con lugar entra, con sus datos', (await read(n, 'bm-user') || {}).name === 'Prueba' && await n.eval(`$('app').style.display`) === 'block');
        ok('sin errores en la página', n.errors.length === 0, n.errors);
    }),

    group('Cierre brusco: la rutina vuelve con todo lo anotado', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); await t.eval(ROUTINES);
        const none = await t.eval(SNAP), n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(fill(2)); const some = await t.eval(SNAP);
        await t.eval(fill(5, '82.5', '7')); await onDisk(t); await crash(t, some);
        ok('al abrir, Inicio ofrece seguir', await t.until(`document.body.innerText.includes(t('home_continue'))`, 3000));
        await t.eval(ROUTINES);
        ok('están las últimas series, no las de segundos antes', await t.until(`${LIVE}==='${again(5, '82.5x7')}'`, 3000) && await t.eval(ON_SCREEN) === 5, await t.eval(LIVE));
        ok('y quedan guardadas otra vez en los dos lados', await onDisk(t) && (await read(t, 'bm-routine-draft') || {}).sid > 0);
        await crash(t, none); await t.until(`${LIVE}!==''`, 3000); await t.eval(ROUTINES);
        ok('también si recién había empezado', await t.eval(ON_SCREEN) === 5, await t.eval(LIVE));
        await t.eval(fill(6, '82.5', '7')); await t.eval('finishRoutineSession()');
        const ss = await read(t, 'bm-sessions');
        ok('se termina una sola vez, con todas', ss.length === n0 + 1 && setsOf(ss[0]) === 6, [ss.length, setsOf(ss[0])]);
        ok('y la copia se borra', await gone(t), await t.eval(KEPT));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cierre brusco: Libre también', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP), n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(free(100, 5)); const some = await t.eval(SNAP);
        await t.eval(free(105, 5)); await t.eval(free(60, 8, 'Press de banca')); await onDisk(t, 'bm-train-draft'); await crash(t, some);
        const asks = `document.body.innerText.includes(t('draft_msg').replace('{ex}',2).replace('{sets}',3).replace(/<[^>]+>/g,'').slice(0,40))`;
        ok('la pregunta al abrir cuenta todas las series', await t.until(asks, 4000) && await t.eval(LIST) === 'Sentadilla:100,105 Press de banca:60', await t.eval(LIST));
        // Borrar una y que se corte ahí: no vuelve la borrada
        await t.eval(press('draft_continue')); await t.eval(`document.querySelector('#view-train .set-del').click()`); await onDisk(t, 'bm-train-draft');
        await crash(t, some); await t.until(asks.replace("'{sets}',3", "'{sets}',2"), 4000);
        ok('una serie borrada no vuelve', await t.eval(LIST) === 'Sentadilla:105 Press de banca:60', await t.eval(LIST));
        await crash(t, none); ok('también si recién había empezado', await t.until(`${LIST}==='Sentadilla:105 Press de banca:60'`, 3000), await t.eval(LIST));
        await t.until(`document.body.innerText.includes(t('draft_title'))`, 4000); await t.eval(press('draft_save'));
        const ss = await read(t, 'bm-sessions');
        ok('se guarda una sola vez y la copia se borra', ss.length === n0 + 1 && setsOf(ss[0]) === 2 && await gone(t), [ss.length, setsOf(ss[0]), await t.eval(KEPT)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cierre brusco: un entreno cerrado no reaparece', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP);
        const idle = async () => { await t.go(); await sleep(300); return await t.eval(LIVE) === '' && await gone(t); };
        await t.eval(ROUTINES); await t.eval(fill(6)); ok('mientras se entrena hay una copia', await onDisk(t)); let old = await t.eval(KEPT);
        const plain = await t.eval(`JSON.stringify({keys:{'bm-user':JSON.stringify(state.user),'bm-sessions':JSON.stringify(state.sessions),'bm-coach-id':localStorage.getItem('bm-coach-id')},schema:SCHEMA_VERSION})`);
        await t.eval('finishRoutineSession()'); ok('al terminar se borra', await gone(t));
        if (old.length) await t.eval(putKept(old));   // otra copia de la app la escribió tarde
        ok('y si quedara una vieja, no vuelve', await idle(), await t.eval(LIVE));
        // Descartar, y deshacer
        await t.eval(ROUTINES); await t.eval(fill(3, '50', '5')); await onDisk(t); old = await t.eval(KEPT);
        await t.eval(`state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`); ok('al descartar se borra', await gone(t));
        await t.eval(`document.querySelector('#undo-bar button').click()`); ok('con "Deshacer" vuelve a estar', await onDisk(t));
        await crash(t, none); ok('y aguanta un cierre brusco', await t.until(`${LIVE}==='${again(3, '50x5')}'`, 3000), await t.eval(LIVE));
        await t.eval(`switchTab('routines');state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`); await gone(t); if (old.length) await t.eval(putKept(old));
        ok('descartado, no vuelve', await idle(), await t.eval(LIVE));
        // Restaurar una copia: lo que está en curso no viaja en ella y, como siempre, queda como está
        await t.eval(ROUTINES); await t.eval(fill(4, '50', '5')); await onDisk(t); old = await t.eval(KEPT); await t.eval(fill(3, '55', '5')); await onDisk(t);
        await t.eval(`window.__before=1;setTimeout(()=>applyBackup(${plain}),0)`); await t.until(`typeof __before==='undefined'&&typeof state!=='undefined'&&!!state.user`);
        ok('al restaurar una copia se borra', await gone(t)); if (old.length) await t.eval(putKept(old.map((r) => ({ ...r, savedAt: r.savedAt + 6e5 }))));
        await t.go(); await sleep(300);
        ok('y una de antes no cambia lo que está en curso', await t.eval(LIVE) === again(3, '55x5') + ' 50x5' && await gone(t), await t.eval(LIVE));
        // Resetear
        await t.eval(ROUTINES); await t.eval(fill(3, '50', '5')); await onDisk(t); old = await t.eval(KEPT);
        await t.eval(`switchTab('profile');${press('prof_reset')}`); await t.eval(`[...document.querySelectorAll('.bm-confirm button')].pop().click()`); await t.until(`typeof state!=='undefined'&&!state.user`);
        ok('al resetear se borra', await gone(t)); if (old.length) await t.eval(putKept(old)); await t.eval(seed(2));
        ok('y no aparece en el perfil nuevo', await idle(), await t.eval(LIVE));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cierre brusco: vale lo más nuevo, y lo que anotó una versión anterior se suma', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); await t.eval(ROUTINES);
        await t.eval(fill(2)); await onDisk(t); const old = await t.eval(KEPT); await t.eval(fill(2, '90', '4')); await onDisk(t); if (old.length) await t.eval(putKept(old));   // corrigió las dos
        await t.go(); await sleep(300);
        ok('si IndexedDB quedó atrás, vale localStorage', await t.eval(LIVE) === again(2, '90x4'), await t.eval(LIVE));
        // La 2-64 no usa IndexedDB, y en Libre no guarda de qué entreno es
        await t.eval(free(100, 5)); await onDisk(t, 'bm-train-draft');
        await t.eval(`(()=>{const d=JSON.parse(localStorage.getItem('bm-train-draft'));delete d.sid;delete d.savedAt;d.sessionSets[0].sets.push({kg:110,unit:'kg',reps:3,at:Date.now()});localStorage.setItem('bm-train-draft',JSON.stringify(d))})()`);
        await t.go(); await sleep(300);
        ok('lo que agregó la versión anterior queda, sin repetir', await t.eval(LIST) === 'Sentadilla:100,110', await t.eval(LIST));
        ok('y sigue siendo un solo entreno', (await t.eval(KEPT)).filter((r) => r.kind === 'bm-train-draft').length <= 1, await t.eval(KEPT));
        // Pasar a libras y que se corte: localStorage vuelve en kg
        const kg = await t.eval(SNAP); await t.eval(`setTrainingUnit('lbs')`); await t.eval(free(225, 2)); await onDisk(t, 'bm-train-draft'); await crash(t, kg);
        ok('con el cambio a libras perdido, los pesos vuelven en kg', await t.until(`${LIST}==='Sentadilla:100,110,102'`, 3000) && await t.eval('state.unit') === 'kg', [await t.eval('state.unit'), await t.eval(LIST)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Si IndexedDB falla o no contesta, la app abre y anota igual', async (ok) => {
        const broken = { 'no existe': `Object.defineProperty(window,'indexedDB',{value:undefined})`, 'da error': `IDBFactory.prototype.open=()=>{throw new Error('no anda')}`, 'no contesta': `IDBFactory.prototype.open=()=>({})`,
            'no deja escribir': `IDBDatabase.prototype.transaction=()=>{throw new Error('no anda')}` };
        for (const [what, source] of Object.entries(broken)) {
            const p = await b.phone({ env: makeEnv() }), t = await p.tab(); await visible(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source });
            await t.go(); await t.eval(seed(2)); await t.go(); await t.eval(ROUTINES); await t.eval(fill(4)); await t.eval(free(100, 5)); await t.go();
            const live = await t.eval(LIVE) === again(4, '80x8') && await t.eval(LIST) === 'Sentadilla:100' && await t.until(`document.body.innerText.includes(t('draft_title'))`, 4000);
            await t.eval(press('draft_save')); await t.eval(ROUTINES); await t.eval('finishRoutineSession()'); await t.eval(press('session_merge_no'));
            const saved = (await read(t, 'bm-sessions')).length === 4 && await t.eval(LIVE) === '';
            await t.eval(`switchTab('profile');${press('prof_reset')}`); await t.eval(`[...document.querySelectorAll('.bm-confirm button')].pop().click()`);
            ok(what + ': sigue lo que estaba en curso, guarda y resetea', live && saved && await t.until(`typeof state!=='undefined'&&!state.user`, 6000) && t.errors.length === 0, [live, saved, t.errors]);
            await t.close();
        }
    }),
]);

await b.close(); end();
