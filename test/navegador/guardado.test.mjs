// Que lo anotado no se pierda al guardar (auditoría dic 2026): sin lugar en el teléfono (A-8) y cierre brusco de Chrome (A-25).
import { askReset, browser, call, crash, KEPT, makeCoach, makeEnv, PATIENCE, putKept, ready, seed, sleep, SNAP, suite, visible, license } from './banco.mjs';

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
    await t.eval('__copy=null'); await t.tap('Descargar una copia'); await t.until('!!__copy');
    const j = await t.eval(`__copy?parseBackup(JSON.parse(await __copy.text())):null`);
    return (key) => (j ? JSON.parse(j.keys[key] || 'null') : null);
};
const said = async (t, re) => (await t.eval('__said')).filter((m) => re.test(m));

// ── Cierre brusco de Chrome (A-25) ──
// Espera a que IndexedDB tenga lo mismo que el borrador (una versión que no lo usa, sigue a los 8 segundos)
const onDisk = async (t, key = 'bm-routine-draft') => { const now = await t.eval(`localStorage.getItem('${key}')`); for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if ((await t.eval(KEPT)).some((r) => r.text === now)) return true; return false; };
const gone = async (t) => { for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if (!(await t.eval(KEPT)).some((r) => r.text)) return true; return false; };   // ninguno en curso
// Los terminados que guarda la copia. Espera a que haya n (una versión que no los guarda, sigue a los 8 segundos)
const ended = async (t, n = 1) => { let l = []; for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if ((l = (await t.eval(KEPT)).filter((r) => r.done)).length === n) break; return l; };
// IndexedDB no contesta hasta que la prueba lo suelta (__open). Después de __left escrituras, las que siguen no llegan
const HOLD = `{let held=[];const o=IDBFactory.prototype.open;IDBFactory.prototype.open=function(...a){const r=o.apply(this,a);if(a[0]!=='bm-drafts'||!held)return r;const f={get result(){return r.result},get error(){return r.error}};r.onupgradeneeded=(e)=>f.onupgradeneeded&&f.onupgradeneeded(e);r.onerror=(e)=>f.onerror&&f.onerror(e);r.onsuccess=()=>{const go=()=>f.onsuccess&&f.onsuccess();if(held)held.push(go);else go()};return f};
    window.__open=()=>{const l=held;held=null;l.forEach((go)=>go())};window.__left=1e6;for(const f of ['put','delete']){const p=IDBObjectStore.prototype[f];IDBObjectStore.prototype[f]=function(){return __left--<=0?{}:p.apply(this,arguments)}}}`;
const DAY = 864e5, older = (l, ms) => l.map((r) => ({ ...r, done: r.done - ms }));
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
        await t.until(`(${KEPT}).some(r=>JSON.parse(r.text).sessionSets[0].sets.length===3)`);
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
        const { t } = await ready(b, { env: makeEnv() }); await license(t, { product: 'premium' }); await t.eval(WATCH);   // agregar medidas pide Premium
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
        await t.eval(`{const c=document.createElement('div');c.id='prueba';document.body.appendChild(c);renderProgressSection(c);c.querySelector('input').value='81'}`);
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
        await t.eval(`routineCreator.open=false;switchTab('profile');openSettings()`);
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
        ok('al abrir, Inicio ofrece seguir', await t.until(`document.body.innerText.includes(t('home_continue'))`));
        await t.eval(ROUTINES);
        ok('están las últimas series, no las de segundos antes', await t.until(`${LIVE}==='${again(5, '82.5x7')}'`) && await t.eval(ON_SCREEN) === 5, await t.eval(LIVE));
        ok('y quedan guardadas otra vez en los dos lados', await onDisk(t) && (await read(t, 'bm-routine-draft') || {}).sid > 0);
        await crash(t, none); await t.until(`${LIVE}!==''`); await t.eval(ROUTINES);
        ok('también si recién había empezado', await t.eval(ON_SCREEN) === 5, await t.eval(LIVE));
        await t.eval(fill(6, '82.5', '7')); await t.eval('finishRoutineSession()');
        const ss = await read(t, 'bm-sessions');
        ok('se termina una sola vez, con todas', ss.length === n0 + 1 && setsOf(ss[0]) === 6, [ss.length, setsOf(ss[0])]);
        ok('y ya no está en curso en ningún lado', await gone(t), await t.eval(KEPT));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cierre brusco: Libre también', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP), n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(free(100, 5)); const some = await t.eval(SNAP);
        await t.eval(free(105, 5)); await t.eval(free(60, 8, 'Press de banca')); await onDisk(t, 'bm-train-draft'); await crash(t, some);
        const asks = (ex, sets) => `document.body.innerText.includes(t('draft_msg').replace('{ex}',${ex}).replace('{sets}',${sets}))`;
        ok('la pregunta al abrir cuenta todas las series', await t.until(asks(2, 3)) && await t.eval(LIST) === 'Sentadilla:100,105 Press de banca:60', await t.eval(LIST));
        const { identifier } = await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: HOLD }); await crash(t, some); const first = await t.until(asks(1, 1)); await t.eval('__open()');
        ok('si salió antes de que aparecieran, la cuenta se corrige', first && await t.until(asks(2, 3)) && await t.eval(`document.body.innerText.split(t('draft_title')).length`) === 2, await t.eval(LIST)); await t.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        // Borrar una y que se corte ahí: no vuelve la borrada
        await t.eval(press('draft_continue')); await t.eval(`document.querySelector('#view-train .set-del').click()`); await onDisk(t, 'bm-train-draft');
        await crash(t, some); await t.until(asks(2, 2));
        ok('una serie borrada no vuelve', await t.eval(LIST) === 'Sentadilla:105 Press de banca:60', await t.eval(LIST));
        await crash(t, none); ok('también si recién había empezado', await t.until(`${LIST}==='Sentadilla:105 Press de banca:60'`), await t.eval(LIST));
        await t.until(`document.body.innerText.includes(t('draft_title'))`); await t.eval(press('draft_save'));
        const ss = await read(t, 'bm-sessions');
        ok('se guarda una sola vez y ya no está en curso', ss.length === n0 + 1 && setsOf(ss[0]) === 2 && await gone(t), [ss.length, setsOf(ss[0]), await t.eval(KEPT)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-43: el entreno de Libre vuelve tarde: la pregunta sale solo si no se tocó nada', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP), ALL = 'Sentadilla:100 Press de banca:60';
        await t.eval(free(100, 5)); await t.eval(free(60, 8, 'Press de banca')); await onDisk(t, 'bm-train-draft');
        const asked = () => t.eval(`document.body.innerText.split(t('draft_title')).length-1`), wait = (ms) => t.eval(`await new Promise(r=>setTimeout(r,${ms}))`);
        await crash(t, none); await t.until(`${LIST}==='${ALL}'`); await wait(1800); ok('si vuelve a tiempo, sale una sola vez, como siempre', await asked() === 1 && await t.eval(LIST) === ALL, [await asked(), await t.eval(LIST)]);

        const { identifier } = await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
        // before y after: qué se hace antes y después del momento en que la app pregunta (un segundo y medio, contado adentro de la página)
        const late = async (before, after, list = ALL) => { await crash(t, none); if (before) await before(); await wait(1700); const early = await asked(); if (after) await after(); await t.eval('__open()'); await t.until(`${LIST}==='${list}'`, 15000); await wait(300); return [early, await asked(), await t.eval(LIST)]; };
        const touch = (type, y) => t.cdp('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 180, y }] : [] }), swipe = async () => { await touch('touchStart', 500); await touch('touchMove', 440); await touch('touchMove', 380); await touch('touchEnd'); };
        const key = async () => { for (const type of ['rawKeyDown', 'keyUp']) await t.cdp('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }); };
        let r = await late(); ok('nadie tocó nada: sale al volver, una sola vez', r.join() === [0, 1, ALL].join(), r);
        ok('con la cuenta completa', await t.eval(`document.body.innerText.includes(t('draft_msg').replace('{ex}',2).replace('{sets}',2))`), await t.text('body'));
        await t.eval(press('draft_continue')); ok('"Seguir entrenando" lleva a Libre, con todo', await t.eval(`state.tab==='train'&&document.querySelectorAll('#view-train .set-card').length`) === 2 && await asked() === 0);
        r = await late(swipe); ok('si ya toqué la pantalla antes, no sale', r.join() === [0, 0, ALL].join(), r);
        r = await late(null, swipe); ok('si la toqué mientras tanto, tampoco', r.join() === [0, 0, ALL].join(), r);
        await t.eval(`switchTab('train')`); ok('y el entreno está en Libre, entero', await t.eval(`document.querySelectorAll('#view-train .set-card').length`) === 2);
        r = await late(null, key); ok('con el teclado, igual', r.join() === [0, 0, ALL].join(), r);
        const MORE = ALL + ' Remo con Barra:50'; r = await late(null, () => t.eval(free(50, 5, 'Remo con Barra')), MORE); ok('si ya anoté algo, no sale, y queda todo junto', r.join() === [0, 0, MORE].join(), r);
        await onDisk(t, 'bm-train-draft'); await t.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        await crash(t, none); await t.until(`${LIST}==='${MORE}'`); await wait(1800); ok('al volver a abrir la app, sale como siempre', await asked() === 1, [await asked(), await t.eval(LIST)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cierre brusco: un entreno cerrado no reaparece', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP);
        const idle = async () => { await t.go(); await sleep(300); return await t.eval(LIVE) === '' && await gone(t); };
        await t.eval(ROUTINES); await t.eval(fill(6)); ok('mientras se entrena hay una copia', await onDisk(t)); let old = await t.eval(KEPT);
        const plain = await t.eval(`JSON.stringify({keys:{'bm-user':JSON.stringify(state.user),'bm-sessions':JSON.stringify(state.sessions),'bm-coach-id':localStorage.getItem('bm-coach-id')},schema:SCHEMA_VERSION})`);
        await t.eval('finishRoutineSession()'); ok('al terminar deja de estar en curso', await gone(t));
        if (old.length) await t.eval(putKept(old));   // otra copia de la app la escribió tarde
        ok('y si quedara una vieja, no vuelve', await idle(), await t.eval(LIVE));
        // Descartar, y deshacer
        await t.eval(ROUTINES); await t.eval(fill(3, '50', '5')); await onDisk(t); old = await t.eval(KEPT);
        await t.eval(`state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`); ok('al descartar se borra', await gone(t));
        await t.eval(`document.querySelector('#undo-bar button').click()`); ok('con "Deshacer" vuelve a estar', await onDisk(t));
        await crash(t, none); ok('y aguanta un cierre brusco', await t.until(`${LIVE}==='${again(3, '50x5')}'`), await t.eval(LIVE));
        await t.eval(`switchTab('routines');state.activeRoutineIdx++;renderRoutines();${press('draft_discard')}`); await gone(t); if (old.length) await t.eval(putKept(old));
        ok('descartado, no vuelve', await idle(), await t.eval(LIVE));
        // Restaurar una copia: lo que está en curso se descarta (la ventana lo avisa antes)
        await t.eval(ROUTINES); await t.eval(fill(4, '50', '5')); await onDisk(t); old = await t.eval(KEPT); await t.eval(fill(3, '55', '5')); await onDisk(t);
        await t.eval(`window.__before=1;setTimeout(()=>applyBackup(${plain}),0)`); await t.until(`typeof __before==='undefined'&&typeof state!=='undefined'&&!!state.user`);
        ok('al restaurar una copia se borra', await gone(t)); if (old.length) await t.eval(putKept(old.map((r) => ({ ...r, savedAt: r.savedAt + 6e5 }))));
        await t.go(); await sleep(300);
        ok('y una de antes no vuelve', await idle() && await gone(t), await t.eval(LIVE));
        // Resetear
        await t.eval(ROUTINES); await t.eval(fill(3, '50', '5')); await onDisk(t); old = await t.eval(KEPT);
        await askReset(t); await t.until(`typeof state!=='undefined'&&!state.user`);
        ok('al resetear se borra', await gone(t)); if (old.length) await t.eval(putKept(old)); await t.eval(seed(2));
        ok('y no aparece en el perfil nuevo', await idle(), await t.eval(LIVE));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    // ── Corte justo después de "Terminar" ──
    // Todavía no pasó al disco: al abrir, localStorage está como antes de terminar. La copia tiene el entreno terminado.
    group('Corte después de "Terminar": la rutina vuelve al historial', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const none = await t.eval(SNAP);
        await t.eval(ROUTINES); await t.eval(fill(4)); const n0 = (await read(t, 'bm-sessions')).length, first = await t.eval('state.activeRoutineIdx'), some = await t.eval(SNAP);
        await t.eval(`state.routineSession.cardio={'Cinta':{min:'20',km:'3',sport:'running'}}`); await t.eval(fill(6, '82.5', '7')); await t.eval('finishRoutineSession()');
        const was = [(await read(t, 'bm-sessions'))[0], (await read(t, 'bm-cardio'))[0]]; await ended(t);
        const all = async (what) => {
            await t.until(`state.sessions.length===${n0 + 1}`); const ss = await read(t, 'bm-sessions'), cs = await read(t, 'bm-cardio') || [];
            ok(what + ': está en el historial como quedó, una sola vez', ss.length === n0 + 1 && JSON.stringify(ss[0]) === JSON.stringify(was[0]), [ss.length, setsOf(ss[0])]);
            ok('con su cardio', cs.length === 1 && JSON.stringify(cs[0]) === JSON.stringify(was[1]), cs);
            ok('no queda nada en curso', await t.eval(LIVE) === '' && await read(t, 'bm-routine-draft') === null, await t.eval(LIVE));
            ok('y toca el día siguiente', await t.eval(`${ROUTINES};state.activeRoutineIdx%4`) === (first + 1) % 4, [first, await t.eval('state.activeRoutineIdx')]);
        };
        await crash(t, some); await all('con series ya guardadas');
        await crash(t, some); await all('si se corta otra vez');
        await crash(t, none); await all('si ni el borrador había llegado al disco');
        await t.go(); await all('al recargar');
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": solo cardio, y otro entreno ya empezado', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(`${ROUTINES};state.routineSession.cardio={'Remo':{min:'15',km:'2',sport:'rowing'}};saveRoutineDraft()`); const some = await t.eval(SNAP);
        await t.eval('finishRoutineSession()'); await ended(t); await crash(t, some); await t.until('state.cardioSessions.length===1');
        ok('un día de solo cardio vuelve, sin un entreno de pesas vacío', (await read(t, 'bm-cardio') || []).length === 1 && (await read(t, 'bm-sessions')).length === n0 && await read(t, 'bm-routine-draft') === null, [await read(t, 'bm-cardio'), await read(t, 'bm-routine-draft')]);
        // Termina uno, empieza otro y se corta
        await t.eval(ROUTINES); await t.eval(fill(4)); const live = await t.eval(SNAP); await t.eval('finishRoutineSession()'); await t.eval('closeShareModal()');
        await t.eval(ROUTINES); await t.eval(fill(2, '50', '5')); await onDisk(t); await crash(t, live); await t.until(`state.sessions.length===${n0 + 1}`);
        ok('el terminado está en el historial', (await read(t, 'bm-sessions')).length === n0 + 1 && setsOf((await read(t, 'bm-sessions'))[0]) === 4, (await read(t, 'bm-sessions')).length);
        ok('y el que había empezado sigue en curso', await t.eval(LIVE) === again(2, '50x5') && (await read(t, 'bm-routine-draft') || {}).sid > 0, await t.eval(LIVE));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": Libre', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length, none = await t.eval(SNAP);
        await t.eval(free(100, 5)); const some = await t.eval(SNAP); await t.eval(free(105, 5)); await t.eval('finishSession()'); await ended(t);
        await crash(t, some); await t.until(`state.sessions.length===${n0 + 1}`);
        const one = async () => { const ss = await read(t, 'bm-sessions'); return ss.length === n0 + 1 && ss[0].exercises[0].sets.map((s) => s.kg).join() === '100,105' && await t.eval(LIST) === '' && await read(t, 'bm-train-draft') === null; };
        ok('está en el historial, y no en curso', await one(), await t.eval(LIST));
        await sleep(1200); ok('no pregunta por una sesión sin guardar', await t.until(`!document.body.innerText.includes(t('draft_title'))`), await t.text('body'));
        await crash(t, none); await t.until(`state.sessions.length===${n0 + 1}`); ok('si ni el borrador había llegado, también', await one(), await t.eval(LIST));
        // IndexedDB tarda: la pregunta llega a salir, y se cierra cuando aparece el terminado
        const { identifier } = await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: HOLD }); await crash(t, some);
        const asked = await t.until(`document.body.innerText.includes(t('draft_title'))`); await t.eval('__open()'); await t.until(`state.sessions.length===${n0 + 1}`);
        ok('si la pregunta llegó a salir, se cierra', asked && await t.until(`!document.body.innerText.includes(t('draft_title'))`) && await one(), [asked, await t.eval(LIST)]);
        await crash(t, none); await t.eval(`await new Promise(r=>setTimeout(r,1700))`); await t.eval('__open()'); await t.until(`state.sessions.length===${n0 + 1}`); await sleep(300);
        ok('y si el terminado llega tarde, no pregunta (A-43)', !(await t.text('body')).includes('Sesión sin guardar') && await one(), await t.eval(LIST));
        await t.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": lo que se hizo enseguida', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length;
        const count = (n) => t.until(`state.sessions.length===${n0 + n}`), stored = async () => (await read(t, 'bm-sessions')).slice(0, -n0 || undefined), sum = async () => (await stored()).map((s) => s.exercises.flatMap((e) => e.sets.map((x) => x.kg)).join('+'));
        const edit = (kg) => t.eval(`state.editSessId=state.sessions[0].id;state.editData=JSON.parse(JSON.stringify(state.sessions[0]));state.editFrom=JSON.parse(JSON.stringify(state.sessions[0]));switchTab('stats');(()=>{const i=document.querySelector('#view-stats input');i.value='${kg}';i.dispatchEvent(new Event('input'))})()`);
        const del = `(async()=>{state.editSessId=state.sessions[0].id;state.editData=JSON.parse(JSON.stringify(state.sessions[0]));switchTab('stats');[...document.querySelectorAll('#view-stats .btn-full')].pop().click();await new Promise(r=>setTimeout(r,50));[...document.querySelectorAll('.bm-confirm button')].pop().click();await new Promise(r=>setTimeout(r,50))})()`;
        const waits = async (fn) => { for (const end = Date.now() + PATIENCE; Date.now() < end; await sleep(20)) if (fn((await t.eval(KEPT)).filter((r) => r.done))) return; };
        // Corregido
        await t.eval(free(100, 5)); let some = await t.eval(SNAP); await t.eval('finishSession();closeShareModal()'); await edit(105); await t.tap('Guardar Cambios');
        await waits((l) => l.some((r) => r.s && r.s.exercises[0].sets[0].kg === 105)); await t.go(); await sleep(300); ok('corregido y guardado: al abrir no entra otra vez', (await sum()).join() === '105', await sum());
        await crash(t, some); await count(1); ok('corregido y cortado: vuelve corregido', (await sum()).join() === '105', await sum());
        // Borrado
        await t.eval(`await ${del}`); await waits((l) => l.every((r) => !r.s)); await t.go(); await sleep(300); ok('borrado: al abrir no vuelve', (await sum()).join() === '', await sum());
        ok('y la copia ya no lo tiene', (await t.eval(KEPT)).every((r) => !r.s && !r.text), await t.eval(KEPT));
        await crash(t, some); await t.until(`${LIST}===''`); ok('borrado y cortado: no vuelve ni al historial ni en curso', (await sum()).join() === '' && await t.eval(LIST) === '', [await sum(), await t.eval(LIST)]);
        // "Sumar" a otro del mismo día
        some = await t.eval(SNAP); await t.eval(free(60, 8)); const live = await t.eval(SNAP); await t.eval('finishSession();closeShareModal()'); const one = await t.eval(SNAP);
        await t.eval(free(70, 8)); await t.eval('finishSession()'); await t.eval(press('session_merge_yes')); await t.eval('closeShareModal()'); await waits((l) => l.filter((r) => r.s && r.s.exercises[0].sets.length === 2).length === 2); await t.go(); await sleep(300);
        ok('sumado a otro: al abrir no vuelve aparte', (await sum()).join() === '60+70', await sum());
        await crash(t, one); await t.until(`state.sessions[0].exercises[0].sets.length===2`);
        ok('y cortado: vuelve sumado, no aparte', (await sum()).join() === '60+70', await sum());
        await crash(t, live); await count(1); await t.until(`state.sessions[0].exercises[0].sets.length===2`); ok('si ninguno de los dos había llegado al disco, igual', (await sum()).join() === '60+70' && await t.eval(LIST) === '', [await sum(), await t.eval(LIST)]);
        // Y los que se dejaron separados
        await t.eval(free(80, 8)); await t.eval('finishSession()'); await t.eval(press('session_merge_no')); await t.eval('closeShareModal()'); await ended(t, 4); await crash(t, some); await count(2);
        ok('separados: vuelven los dos, el último primero', (await sum()).join() === '80,60+70', await sum());
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": cuándo se borra la copia', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(free(100, 5)); const some = await t.eval(SNAP); await t.eval('finishSession()'); await ended(t);
        await t.go(); await sleep(300); let l = await ended(t); ok('al recargar sigue: todavía puede no estar en el disco', l.length === 1, l);
        await t.eval(putKept(older(l, DAY - 6e4))); await t.go(); await sleep(300); ok('casi un día después, también', (await ended(t)).length === 1);
        await t.eval(putKept(older(l, DAY + 6e4))); await crash(t, some); await t.until(`state.sessions.length===${n0 + 1}`);
        ok('un día después, pero sin el entreno en el historial: entra', (await read(t, 'bm-sessions')).length === n0 + 1);
        l = await ended(t); ok('y la copia sigue: vuelve a contar el día', l.length === 1 && Date.now() - l[0].done < 6e4, l);
        await t.eval(putKept(older(l, DAY + 6e4))); await t.go(); await sleep(300);
        ok('un día después y con el entreno en el historial: se borra', (await ended(t, 0)).length === 0 && (await read(t, 'bm-sessions')).length === n0 + 1, await t.eval(KEPT));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": al coach le llega una sola vez', async (ok) => {
        const day = (name, ex) => ({ name, exercises: ex.map((n) => ({ name: n, kind: 'strength', sets: 3, reps: '8' })) }), env = makeEnv(), net = { on: true };
        const { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], [day('A1', ['Sentadilla', 'Press de banca']), day('A2', ['Peso muerto', 'Remo con barra'])]);
        let no = null; const { p, t } = await ready(b, { env, net, onApi: (r) => (r.method === 'POST' && r.url.endsWith('/sessions') ? no : null) }); await visible(t);
        await t.eval(`await (async()=>{const x=await apiGetShareByToken('${s.token}');linkCoachRoutine(Object.assign({share_token:'${s.token}'},x.routine),true,x)})()`); await t.go();
        const his = async () => ((await call(env, 'GET', '/api/shares/' + s.token)).body.sessions || []), posts = () => p.log.filter((x) => x === 'POST /api/shares/' + s.token + '/sessions').length;
        await t.eval(ROUTINES); await t.eval(fill(6)); const some = await t.eval(SNAP), n0 = (await read(t, 'bm-sessions')).length;
        // Sin señal: el envío estaba en la cola, que también se pierde. La señal vuelve con la app ya cerrada: si volviera antes,
        // la que se cierra podría mandarlo y morir sin anotarlo, y el de la que se abre sería el segundo
        const back = () => { net.api = true; };
        net.api = false; await t.eval('finishRoutineSession()'); await ended(t); await t.eval('await _coachTurn;0'); await crash(t, some, back); await t.until(`state.sessions.length===${n0 + 1}`);
        for (const end = Date.now() + PATIENCE; Date.now() < end && !(await his()).length; await sleep(50));
        let ss = await his();
        ok('si no había salido, sale al abrir, con el día completo', ss.length === 1 && ss[0].exercises.map((e) => e.sets.length).join() === '3,3' && ss[0].day_name === 'A1', ss);
        await sleep(300); const n1 = posts(); ok('una sola vez', n1 === 1, n1);
        ok('queda a la vista el día siguiente de esa rutina', await t.eval(`${ROUTINES};planAt(state.activeRoutinePlanIdx).coach&&state.activeRoutineIdx%2`) === 1, await t.eval('[state.activeRoutinePlanIdx,state.activeRoutineIdx]'));
        // Ya le había llegado: al recuperarlo no se manda de nuevo
        await t.until(`(${KEPT}).every(r=>!r.coach)`); await crash(t, some); await t.until(`state.sessions.length===${n0 + 1}`); await sleep(1500);
        ok('si ya le había llegado, no se manda otra vez', posts() === n1 && (await read(t, 'bm-sessions')).length === n0 + 1, posts());
        // Un segundo entreno del día, aparte: va el día completo
        await t.eval(ROUTINES); await t.eval(fill(3, '60', '10')); const two = await t.eval(SNAP); net.api = false; await t.eval('finishRoutineSession()'); await t.eval(press('session_merge_no')); await ended(t, 2); await t.eval('await _coachTurn;0');
        await crash(t, two, back); await t.until(`state.sessions.length===${n0 + 2}`); for (const end = Date.now() + PATIENCE; Date.now() < end && posts() === n1; await sleep(50)); await sleep(500); ss = await his();
        ok('dos en el mismo día: un envío, con los dos', posts() === n1 + 1 && ss.length === 1 && ss[0].exercises.reduce((n, e) => n + e.sets.length, 0) === 9 && ss[0].day_name === 'A1 + A2', [posts() - n1, ss]);
        // El coach le cerró el acceso: no se insiste cada vez que se abre
        await t.eval(ROUTINES); await t.eval(fill(2, '50', '5')); const three = await t.eval(SNAP), n2 = posts(); no = { status: 403, body: { error: 'Tu acceso a esta rutina terminó', closed: true } };
        await t.eval('finishRoutineSession()'); await t.eval(press('session_merge_no')); for (const end = Date.now() + PATIENCE; Date.now() < end && posts() === n2; await sleep(50)); await t.until(`(${KEPT}).every(r=>!r.coach)`);
        await crash(t, three); await t.until(`state.sessions.length===${n0 + 3}`); await sleep(1500); ok('si el coach cerró el acceso, no se insiste', posts() === n2 + 1 && (await read(t, 'bm-sessions')).length === n0 + 3, [posts() - n2, (await read(t, 'bm-sessions')).length - n0]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": si IndexedDB tarda, lo que se anota mientras tanto no se pierde', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length;
        await t.eval(ROUTINES); await t.eval(fill(4)); const some = await t.eval(SNAP); await t.eval('finishRoutineSession()'); await ended(t);
        const { identifier } = await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
        await crash(t, some); await t.eval(ROUTINES); await t.eval(fill(5, '77', '7')); ok('mientras tanto se puede anotar', await t.eval(LIVE) === again(5, '77x7'), await t.eval(LIVE));
        await t.eval('__open()'); await t.until(`state.sessions.length===${n0 + 1}`);
        ok('el terminado entra al historial', (await read(t, 'bm-sessions')).length === n0 + 1 && setsOf((await read(t, 'bm-sessions'))[0]) === 4);
        ok('y lo anotado sigue en curso, aparte', await t.eval(LIVE) === again(5, '77x7') && await t.eval(ON_SCREEN) === 5 && (await read(t, 'bm-routine-draft') || {}).sid === await t.eval('state.routineSession.sid'), await t.eval(LIVE));
        // Con la escritura atrasada: anotar, terminar y corregir, todo antes de que abra
        await t.go(); await t.eval(ROUTINES); await t.eval(fill(6, '77', '7')); await t.eval('finishRoutineSession()'); await t.eval(press('session_merge_no')); await t.eval(`closeShareModal();state.sessions[0].exercises[0].sets[0].kg=91;saveSessions();__open()`);
        for (const end = Date.now() + PATIENCE; Date.now() < end && !(await t.eval(KEPT)).some((r) => r.done && r.s && setsOf(r.s) === 6 && r.s.exercises[0].sets[0].kg === 91);); await t.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        await crash(t, some); await t.until(`state.sessions.length===${n0 + 2}`);
        ok('lo corregido enseguida también queda en la copia', (await read(t, 'bm-sessions')).length === n0 + 2 && (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg === 91 && await t.eval(LIVE) === '', [(await read(t, 'bm-sessions')).length, (await read(t, 'bm-sessions'))[0].exercises[0].sets[0].kg, await t.eval(LIVE)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Corte después de "Terminar": se corta de nuevo justo cuando IndexedDB contesta', async (ok) => {
        const { t } = await ready(b, { env: makeEnv() }); await visible(t); const n0 = (await read(t, 'bm-sessions')).length, bad = [];
        await t.eval(ROUTINES); await t.eval(fill(4)); const some = await t.eval(SNAP); await t.eval('finishRoutineSession()'); await ended(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
        // Lo que se anota mientras tanto no puede tapar al terminado en ninguna escritura
        for (const n of [0, 1]) {
            await crash(t, some); await t.eval(ROUTINES); await t.eval(fill(5, '77', '7')); await t.eval(`__left=${n};__open()`); await t.until('__left<0');
            await crash(t, some); await t.eval('__open()'); if (!(await t.until(`state.sessions.length===${n0 + 1}`)) || setsOf((await read(t, 'bm-sessions'))[0]) !== 4) bad.push(`después de ${n}: en curso ${await t.eval(LIVE)}`);
        }
        ok('el terminado vuelve al historial igual', !bad.length, bad);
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
        ok('con el cambio a libras perdido, los pesos vuelven en kg', await t.until(`${LIST}==='Sentadilla:100,110,102'`) && await t.eval('state.unit') === 'kg', [await t.eval('state.unit'), await t.eval(LIST)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Si IndexedDB falla o no contesta, la app abre y anota igual', async (ok) => {
        const broken = { 'no existe': `Object.defineProperty(window,'indexedDB',{value:undefined})`, 'da error': `IDBFactory.prototype.open=()=>{throw new Error('no anda')}`, 'no contesta': `IDBFactory.prototype.open=()=>({})`,
            'no deja escribir': `IDBDatabase.prototype.transaction=()=>{throw new Error('no anda')}` };
        for (const [what, source] of Object.entries(broken)) {
            const p = await b.phone({ env: makeEnv() }), t = await p.tab(); await visible(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source });
            await t.go(); await t.eval(seed(2)); await t.go(); await t.eval(ROUTINES); await t.eval(fill(4)); await t.eval(free(100, 5)); await t.go();
            const live = await t.eval(LIVE) === again(4, '80x8') && await t.eval(LIST) === 'Sentadilla:100' && await t.until(`document.body.innerText.includes(t('draft_title'))`);
            await t.eval(press('draft_save')); await t.eval(ROUTINES); await t.eval('finishRoutineSession()'); await t.eval(press('session_merge_no'));
            const saved = (await read(t, 'bm-sessions')).length === 4 && await t.eval(LIVE) === '';
            await askReset(t);
            ok(what + ': sigue lo que estaba en curso, guarda y resetea', live && saved && await t.until(`typeof state!=='undefined'&&!state.user`) && t.errors.length === 0, [live, saved, t.errors]);
            ok(what + ': y si no sabe si borró las fotos, lo dice', await t.until(`/menos tus fotos/.test((document.querySelector('.fv-modal')||{}).innerText||'')`), await t.text('body'));
            await t.close();
        }
    }),
]);

await b.close(); end();
