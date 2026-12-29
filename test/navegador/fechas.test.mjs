// Que las fechas en números y los textos con días se lean como en cada idioma (auditoría dic 2026, A-39).
import { browser, call, license, makeCoach, makeEnv, ready, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('fechas y días en cada idioma');
const LANGS = ['es', 'en', 'pt'], YEAR = new Date().getFullYear(), LAST = YEAR - 1;
// Día y mes de 12 o menos: dados vuelta también son una fecha, y nadie se daría cuenta
const order = (lang, y, m, d) => (lang === 'en' ? [m, d] : [d, m]).concat(y || []).join('/');
const texts = (t, sel) => t.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(x=>x.textContent)`);
const press = (key, sel = 'button') => `(()=>{const x=[...document.querySelectorAll('${sel}')].filter(e=>e.getClientRects().length&&e.textContent.trim()===t('${key}').trim()).pop();if(x)x.click();return !!x})()`;

await Promise.all([
    ...LANGS.map((lang) => group('A-39: las fechas en números van en el orden de cada idioma (' + lang + ')', async (ok) => {
        const PHOTOS = `await new Promise((ok)=>{const r=indexedDB.open('bm-progress',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'});r.onsuccess=async()=>{const db=r.result,c=document.createElement('canvas');c.width=60;c.height=80;const blob=await new Promise(k=>c.toBlob(k,'image/jpeg')),x=db.transaction('photos','readwrite');[['${LAST}-03-04',1],['${YEAR}-02-05',2]].forEach(([date,id])=>x.objectStore('photos').put({id,date,blob}));x.oncomplete=()=>{db.close();ok()}}})`;
        const KEPT = { 'bm-measures': JSON.stringify([{ date: `${LAST}-02-03`, waist: 80 }, { date: `${LAST}-05-06`, waist: 79 }]), 'bm-custom-foods': JSON.stringify([{ id: 'cf_1', name: 'Producto escaneado 04/03', kcal: 90, protein: 1, carbs: 2, fat: 3, icon: '🏷️', created_at: 1 }]) };
        const label = (r, u) => u.pathname === '/api/food-vision' ? { status: 200, body: { name: '', per100: { kcal: 100, protein: 1, carbs: 22, fat: 1 }, portion_g: 30 } } : null;
        const { t } = await ready(b, { env: makeEnv(), onApi: label }, 2, lang), at = (y, m, d) => order(lang, y, m, d); await visible(t);
        await license(t, { product: 'premium', exp: null, code: 'X' }); await t.eval(PHOTOS);
        await t.eval(`Object.entries(${JSON.stringify(KEPT)}).forEach(([k,v])=>localStorage.setItem(k,v));{const d=state.user.routinePlan[0];localStorage.setItem('bm-routine-draft',JSON.stringify({date:'${LAST}-12-03',dayIdx:0,dayName:d.name,plan:'x',planKey:'rec',startedAt:Date.now(),exercises:{[d.exercises[0].name]:[{kg:'60',reps:'8'}]}}))}`);
        await t.go(); await t.eval(`window.__txt=[];window.__dl=[];{const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(s){__txt.push(s);return f.apply(this,arguments)}};downloadText=(n,x)=>__dl.push([n,typeof x==='string'?x:''])`);
        await t.eval(`switchTab('routines')`); let x = await t.text('#view-routines');
        ok('el entreno sin terminar de otro día', x.includes(await t.eval(`t('rt_draft_old').replace('{date}','${at(LAST, '12', '03')}')`)), x.slice(0, 200));
        // Medidas: desde cuándo es el cambio, y cada fecha con su botón de borrar
        await t.eval(`switchTab('stats')`); await t.until(`document.querySelectorAll('.pg-th').length===2`); x = await t.text('#view-stats');
        ok('medidas: desde cuándo', x.includes(await t.eval(`t('ms_since').replace('{date}','${at(LAST, '02', '03')}')`)), x.slice(0, 300));
        await t.eval(`[...document.querySelectorAll('#view-stats button')].filter(e=>e.textContent===t('cardio_show_all').replace('{n}',2)).pop().click()`);
        const rows = await t.eval(`[...document.querySelectorAll('.ms-row')].map(e=>[e.querySelector('b').textContent,e.querySelector('button').getAttribute('aria-label')].join(' = ')).join(' | ')`), del = await t.eval(`t('cyc_del')`), [new1, old1] = [at(LAST, '05', '06'), at(LAST, '02', '03')];
        ok('medidas: la lista, y lo que lee el lector de pantalla', rows === `${new1} = ${del}: ${new1} | ${old1} = ${del}: ${old1}`, rows);
        // Fotos: la de este año va sin el año
        const [now, was] = [at(YEAR, '02', '05'), at(LAST, '03', '04')];
        x = await texts(t, '.pg-th span'); ok('fotos: debajo de cada una', x.join(' ') === `${at('', '02', '05')} ${at(String(LAST).slice(2), '03', '04')}`, x);
        await t.eval(`document.querySelectorAll('.pg-th')[0].click()`); x = await texts(t, '.pg-pair figcaption');
        ok('fotos: la comparación', x[0].endsWith(' · ' + was) && x[1].endsWith(' · ' + now), x);
        await t.eval(`[...document.querySelectorAll('.fv-modal button')].find(e=>e.textContent.includes(t('pg_share'))).click()`); await t.until('__txt.length>1'); const img = await t.eval('__txt');
        ok('fotos: la imagen para compartir', img[0].endsWith(' · ' + was) && img[1].endsWith(' · ' + now), img);
        await t.eval(`[...document.querySelectorAll('.fv-modal button')].find(e=>e.textContent.includes(t('pg_dl'))).click()`); await t.eval(press('pg_delete', '.fv-modal button')); await t.until(`!!document.querySelector('.bm-confirm')`); x = await t.text('.bm-confirm');
        ok('fotos: la pregunta para borrarla', x.includes(' · ' + now), x); await t.eval(`${press('btn_cancel', '.bm-confirm button')};document.querySelectorAll('.fv-modal').forEach(e=>e.remove())`);
        await t.eval(press('ms_dl'));
        // Una etiqueta sin nombre: el que se le pone solo. El de una de antes queda como estaba
        await t.eval(`(async()=>{const c=document.createElement('canvas');c.width=c.height=40;analyzeFoodPhoto('label',new File([await new Promise(k=>c.toBlob(k,'image/jpeg'))],'x.jpg'))})()`); await t.until(`!!document.querySelector('.fv-modal .food-manual-grid')`); await t.eval(press('fe_save_add')); await t.until('state.customFoods.length===2');
        const today = await t.eval('todayStr()'), [, m, d] = today.split('-'), names = await t.eval('state.customFoods.map(f=>f.name)');
        ok('una etiqueta escaneada sin nombre', names[0] === await t.eval(`t('fv_label_default')`) + ' ' + at('', m, d), names);
        // Lo guardado y lo que se baja no cambian
        const files = await t.eval('__dl');
        ok('los archivos se llaman igual, y adentro las fechas siguen como estaban', files.map((f) => f[0]).join() === `progreso-${YEAR}-02-05.jpg,berserkermod-medidas-${today}.csv` && files[1][1].includes(`${LAST}-02-03`) && files[1][1].includes(`${LAST}-05-06`), files);
        ok('lo guardado, igual', await t.eval(`localStorage.getItem('bm-measures')`) === KEPT['bm-measures'] && names[1] === 'Producto escaneado 04/03', names);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    })),

    group('"1 día" en singular, y qué dice con 0, en los tres idiomas', async (ok) => {
        const WANT = {   // hace 0, 1 y 2 días del período · 0, 1 y 2 días entrenados
            es: ['hoy', 'hace 1 día', 'hace 2 días', '0 días entrenados · 0 por semana en promedio', '1 día entrenado · 1 por semana en promedio', '2 días entrenados · 2 por semana en promedio'],
            en: ['today', '1 day ago', '2 days ago', '0 training days · 0 per week on average', '1 training day · 1 per week on average', '2 training days · 2 per week on average'],
            pt: ['hoje', 'há 1 dia', 'há 2 dias', '0 dias de treino · 0 por semana em média', '1 dia de treino · 1 por semana em média', '2 dias de treino · 2 por semana em média']
        };
        await Promise.all(LANGS.map(async (lang) => {
            const { t } = await ready(b, { env: makeEnv() }, 0, lang), cyc = [], cal = [];
            for (const n of [0, 1, 2]) {
                await t.eval(`state.user.sex='F';saveCycle({on:true,starts:[perfAddDays(todayStr(),-${n})]});switchTab('profile');renderProfile()`);
                cyc.push((await texts(t, '#cycle-card .perf-body'))[0].split(' · ').pop());
                // Con 0: entrenó, pero antes de lo que muestra el calendario (26 semanas)
                await t.eval(`state.sessions=${JSON.stringify(n ? [0, 1].slice(0, n) : [250])}.map((d,i)=>({id:9-i,date:perfAddDays(todayStr(),-d),day:'x',duration:30,exercises:[{exercise:'Sentadilla',sets:[{kg:60,reps:8}]}]}));switchTab('stats');renderStats()`);
                cal.push((await texts(t, '.cal-sum'))[0]);
            }
            ok(lang + ': cuándo fue el último período', cyc.join() === WANT[lang].slice(0, 3).join(), cyc);
            ok(lang + ': el resumen del calendario', cal.join() === WANT[lang].slice(3).join(), cal);
            ok(lang + ': sin errores en la página', t.errors.length === 0, t.errors);
        }));
    }),

    group('A-49: Semanal 7, Mensual 30, Trimestral 90 y Anual 365 días, contando hoy, a cualquier hora y en cualquier país', async (ok) => {
        // En cada país, días comunes, fin de mes, y los que cambia la hora (en Santiago, El Cairo y Beirut, a la medianoche)
        const PLACES = { 'America/Argentina/Buenos_Aires': ['2027-03-01', '2027-03-31', '2026-12-28', '2028-02-29'], 'America/New_York': ['2027-03-14', '2027-03-20', '2027-11-07'], 'Europe/Madrid': ['2027-03-28', '2027-10-31'], 'America/Santiago': ['2027-04-04', '2027-09-05', '2027-09-11'], 'Africa/Cairo': ['2027-04-30', '2027-10-29'], 'Asia/Beirut': ['2027-03-28', '2027-04-03'] };
        const HOURS = [[0, 5], [11, 59], [12, 1], [23, 59]], AGO = [0, 3, 6, 7, 29, 30, 89, 90, 364, 365];   // hace cuántos días entrenó: justo adentro y justo afuera de cada período
        const WANT = 'inicio 3,3t,3,30 | semanal 3,3,30,3,7 | mensual 5,5,50,5,30 | trimestral 7,7,70,7,90 | anual 9,9,90,9,365 | sin entrenar 0:no 1:no 2:2 3:3';
        const { t } = await ready(b, { env: makeEnv() }, 0); await license(t, { product: 'premium', exp: null, code: 'X' });
        await t.eval(`{const R=Date,map=renderBodyMap;window.__at=R.now();window.__clock=(...a)=>{window.__at=new R(...a).getTime()};window.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(__at)}static now(){return __at}};renderBodyMap=(v,s,w)=>{window.__map=[s.length,Math.round(w*7)];return map(v,s,w)}}`);
        const LOOK = `(()=>{const vals=(v)=>[...document.querySelectorAll('#view-'+v+' .stat-val')].map(x=>x.textContent),day=(n)=>perfAddDays(todayStr(),-n),one=(n,i)=>({id:i+1,date:day(n),day:'x',duration:30,exercises:[{exercise:'Sentadilla',sets:[{kg:100,reps:10}]}]});
            state.sessions=${JSON.stringify(AGO)}.map(one);state.cardioSessions=${JSON.stringify(AGO)}.map((n,i)=>({id:i+1,date:day(n),sport:'running',duration:30,calories:10}));switchTab('home');const out=['inicio '+vals('home').join()];
            for(const [k,name] of [['weekly','semanal'],['monthly','mensual'],['quarterly','trimestral'],['yearly','anual']]){state.statsPeriod=k;switchTab('stats');const x=vals('stats');out.push(name+' '+[x[0],x[1],x[3],...__map].join())}
            out.push('sin entrenar '+[0,1,2,3].map(n=>{state.sessions=[one(n,0)];switchTab('home');const p=[...document.querySelectorAll('#view-home p')].find(x=>x.textContent.endsWith(t('home_missed_msg')));return n+':'+(p?parseInt(p.textContent,10):'no')}).join(' '));return out.join(' | ')})()`;
        for (const [timezoneId, days] of Object.entries(PLACES)) {
            const bad = []; await t.cdp('Emulation.setTimezoneOverride', { timezoneId });
            for (const d of days) for (const [hh, mm] of HOURS) { const [y, m, dd] = d.split('-').map(Number); await t.eval(`__clock(${y},${m - 1},${dd},${hh},${mm})`); const today = await t.eval('todayStr()'), got = await t.eval(LOOK); if (got !== WANT || today !== d) bad.push(`${d} ${hh}:${mm} (${today}) ${got}`); }
            ok(`${timezoneId}: ${days.length} días, a las 0:05, 11:59, 12:01 y 23:59`, !bad.length, bad.slice(0, 2));
        }
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-49: dentro de un alumno, "en los últimos 30 días" cuenta días y no los últimos 30 entrenos', async (ok) => {
        const { t, shares: [s] } = await makeCoach(b, makeEnv(), 'Ana', ['Prueba'], [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 2, reps: '8' }] }]);
        await t.eval(`{const get=apiGetRoutine;apiGetRoutine=async(id)=>{const x=await get(id);x.sessions=window.__ago.map(n=>({date:perfAddDays(todayStr(),-n),day_name:'Día A'}));return x}}`);
        const says = async (ago) => { await t.eval(`window.__ago=${JSON.stringify(ago)};await openStudentDetail('${s.id}')`); return t.eval(`([...document.querySelectorAll('#view-routines p')].map(x=>x.textContent).find(x=>x.startsWith('🔥'))||'')`); };
        const a = await says([0, 3, 6, 29, 30, 60, 200]), z = await says([31, 45, 90]);
        ok('entrenó hace 0, 3, 6, 29, 30, 60 y 200 días: son 4', a === '🔥 3 en los últimos 7 días · 4 en los últimos 30', a); ok('lleva más de un mes sin entrenar: 0', z === '🔥 0 en los últimos 7 días · 0 en los últimos 30', z);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    // Entrenó hoy y hace 3, 6, 7, 29 y 30 días. La lista la cuenta el servidor, que está en otra hora, y la ficha la cuenta la app
    group('Los últimos 7 días de un alumno: la lista y la ficha dicen lo mismo, a cualquier hora', async (ok) => {
        const env = makeEnv(), { t, shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], ['A', 'B', 'C', 'D'].map((x) => ({ name: 'Día ' + x, exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 2, reps: '8' }] })));
        for (const n of [0, 3, 6, 7, 29, 30]) await call(env, 'POST', '/api/shares/' + s.token + '/sessions', { date: await t.eval(`perfAddDays(todayStr(),-${n})`), day_name: 'Día A' });
        const LOOK = `await (async()=>{const all=(sel)=>[...document.querySelectorAll('#view-routines '+sel)],row=(sel,e)=>all(sel).find(x=>x.textContent.startsWith(e)),out=[],fits=(x)=>x&&x.scrollWidth<=x.clientWidth&&x.getBoundingClientRect().right<=innerWidth;
            state.myStudents=null;setRoutinesMode('students');switchTab('home');switchTab('routines');for(let i=0;i<250&&!row('.student-meta','🏋️');i++)await new Promise(r=>setTimeout(r,20));const a=row('.student-meta','🏋️'),in1=fits(a);out.push(a.textContent.split(' · ')[0].slice(4),all('.coach-sum-cell')[1].textContent);
            await openStudentDetail('${s.id}');const z=row('p','🔥');out.push(z.textContent.slice(3),in1&&fits(z)?'entra':'NO ENTRA');state.coachActiveRoutineId=null;return out.join(' | ')})()`;
        await t.eval(`{const R=Date;window.__ms=0;window.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+__ms)}static now(){return R.now()+__ms}};0}`); const seen = [];
        for (const [h, m] of [[0, 5], [8, 0], [15, 0], [20, 59], [21, 6], [23, 0]]) { await t.eval(`{const d=new Date();__ms+=new Date(d.getFullYear(),d.getMonth(),d.getDate(),${h},${m})-d;0}`); seen.push(await t.eval(LOOK)); }
        const WANT = '3 en los últimos 7 días | 75%cumplimiento 7 días | 3 en los últimos 7 días · 5 en los últimos 30 | entra'; ok('a las 0:05, 8, 15, 20:59, 21:06 y 23 son 3', seen.every((x) => x === WANT), [...new Set(seen)]);
        // En los tres idiomas, en un teléfono angosto
        await t.cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
        for (const [lang, want] of [['es', WANT], ['en', '3 in the last 7 days | 75%7-day adherence | 3 in the last 7 days · 5 in the last 30 | entra'], ['pt', '3 nos últimos 7 dias | 75%cumprimento 7 dias | 3 nos últimos 7 dias · 5 nos últimos 30 | entra']]) { await t.eval(`localStorage.setItem('bm-lang','${lang}')`); await t.go(); const x = await t.eval(LOOK); ok('a 320 px, en ' + lang, x === want, x); }
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    })
]);

await b.close();
end();
