// Panel del coach sin conexión (auditoría dic 2026, A-15) y el link del alumno cuando hace dos días
// de la rutina en la misma fecha: el servidor guarda uno por fecha, así que tiene que viajar todo junto.
import { browser, makeEnv, makeCoach, call, ready, sleep, suite, APP } from './banco.mjs';
import { readQR, PIXELS } from '../lector-qr.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('coach y alumno');
const day = (name, ex) => ({ name, exercises: ex.map((n) => ({ name: n, kind: 'strength', sets: 2, reps: '8', kg: 50 })) });
const PLAN = [day('Día A', ['Sentadilla', 'Press de banca']), day('Día B', ['Sentadilla', 'Remo con barra'])];
const VIEW = '#view-routines', EMPTY = 'Aún no creaste rutinas';
const LAST = `((state.alumnoSessions||[])[0]||{}).at||''`;   // cambia cuando el servidor confirma el registro

// El día con un ejercicio y un cardio repetidos, y el link de un alumno abierto en su teléfono
const lift = (name, sets, reps, kg = '') => ({ name, kind: 'strength', sets, reps, kg }), tread = (duration_min) => ({ name: 'Cinta', kind: 'cardio', duration_min });
const TWICE = [{ name: 'Día A', exercises: [tread(5), lift('Press de banca', 2, '5'), lift('Remo con barra', 2, '8'), lift('Press de banca', 2, '12'), tread(5)] }];
const press = (l) => ({ name: 'Press de banca', sets: l.map(([kg, reps]) => ({ kg, reps })) }), row = { name: 'Remo con barra', sets: [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }] }, run = (min) => ({ name: 'Cinta', kind: 'cardio', min });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), show = (l) => (l || []).map((e) => e.name + ' ' + (e.sets ? e.sets.map((s) => s.kg + 'x' + s.reps).join(' ') : e.min)).join(' | ');
async function link(plan) {
    const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], plan), url = APP + '?r=' + s.token;
    const p = await b.phone({ env }), t = await p.tab(), ready = `state.viewMode==='alumno' && Array.isArray(state.alumnoLocalPlan)`;
    const reload = async () => { await t.go(url); await t.until(ready); };
    await t.go(url); await t.eval(`localStorage.setItem('bm-lang','es');localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); await reload();
    const rows = `[...document.querySelectorAll('.fv-modal .fv-card > div > div')].filter(x=>x.querySelector('input'))`;
    return {
        t, reload, env, token: s.token,
        post: async (body) => { await call(env, 'POST', '/api/shares/' + s.token + '/sessions', { date: await t.eval('todayStr()'), ...body }); await reload(); },
        day: async () => ((await call(env, 'GET', '/api/shares/' + s.token)).body.sessions || [])[0],
        open: () => t.eval(`openAlumnoSessionSheet(state.alumnoLocalPlan[0])`),
        save: async () => { const at = await t.eval(LAST); await t.tap('Guardar'); await t.until(`(${LAST})!=='${at}'`); },
        cards: () => t.eval(`${rows}.map(x=>x.firstChild.textContent+': '+(x.querySelector('button')?[...x.children].filter(l=>l.querySelector('input')).map(l=>[...l.querySelectorAll('input')].map(i=>i.value).join('x')).join(' '):[...x.querySelectorAll('input')].map(i=>i.value).join(','))).join(' | ')`),
        write: (i, vals) => t.eval(`(()=>{const c=${rows}[${i}],l=c.querySelector('button')?[...c.children].filter(x=>x.querySelector('input')):[c];${JSON.stringify(vals)}.forEach((v,r)=>[...l[r].querySelectorAll('input')].slice(0,v.length).forEach((e,k)=>{e.value=String(v[k]);e.dispatchEvent(new Event('input',{bubbles:true}))}))})()`),
        addSet: (i) => t.eval(`${rows}[${i}].querySelector('button').click()`)
    };
}

// El alumno con la rutina del coach en su app. say.api puede contestar en lugar del servidor. restore: como una persona, y
// hasta que la app volvió a abrir
async function student(plan) {
    const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], plan), say = {}, { p, t } = await ready(b, { env, onApi: (r, u) => say.api && say.api(r, u) }, 0), path = '/api/shares/' + s.token, POST = 'POST ' + path + '/sessions';
    await t.eval(`{const s=await apiGetShareByToken('${s.token}');linkCoachRoutine(Object.assign({share_token:'${s.token}'},s.routine),true,s)}`); await t.go();
    const all = async () => (await call(env, 'GET', path)).body.sessions || [];
    return {
        p, t, env, say, path, token: s.token, id: s.id, all, day: async (n = 0) => { const d = await t.eval(`perfAddDays(todayStr(),-${n})`); return (await all()).find((x) => x.date === d); },
        post: async (body, n = 0) => call(env, 'POST', path + '/sessions', { date: await t.eval(`perfAddDays(todayStr(),-${n})`), ...body }),
        train: async (kg = '60') => { await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');switchTab('routines');[...document.querySelectorAll('#view-routines .rt-set-row')].forEach(r=>[...r.querySelectorAll('input')].forEach((e,k)=>{e.value=['${kg}','8'][k];e.dispatchEvent(new Event('input',{bubbles:true}))}));finishRoutineSession()`); await sleep(150); await t.tap('aparte'); await sleep(50); },
        // forget: vacía la cola y deja terminar el envío en curso. Con la señal todavía cortada: si vuelve antes, ese envío sale
        forget: () => t.eval('saveCoachOutbox([]);await flushCoachOutbox()'),
        copy: () => t.eval('buildBackup()'), flush: () => t.eval('await flushCoachOutbox()'), queue: () => t.eval('coachOutbox().length'), sent: () => p.log.filter((x) => x === POST).length,
        restore: async (c) => { await t.eval(`window.__old=1;openBackup(${JSON.stringify(c)});[...document.querySelectorAll('.fv-modal button')].find(x=>x.textContent.trim()===t('imp_confirm')).click()`); await t.until(`!window.__old&&document.readyState==='complete'&&!!state.user`); }
    };
}

await Promise.all([
    group('El link del alumno se vuelve a abrir en el mismo idioma', async (ok) => {
        const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN), url = APP + '?r=' + s.token;
        const p = await b.phone({ env, locale: 'en-US' }), t = await p.tab(), GATE = `document.querySelector('.terms-gate .btn-primary')`;
        await t.cdp('Emulation.setUserAgentOverride', { userAgent: await t.eval('navigator.userAgent'), acceptLanguage: 'en-US' });
        await t.go(url); await t.until(`!!${GATE}`); const seen = [await t.eval('state.lang')];
        await t.eval(`${GATE}.click()`); await t.go(url); seen.push(await t.eval('state.lang'));
        ok('con el teléfono en inglés, después de aceptar los términos', seen.join() === 'en,en', seen);
        // Uno que ya lo usaba, de cuando el link estaba solo en castellano
        await t.eval(`localStorage.removeItem('bm-lang')`); await t.go(url); await t.go(url);
        ok('quien ya lo usaba en castellano sigue igual', await t.eval('state.lang') === 'es', await t.eval('state.lang'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-15: el panel sin conexión no dice que no hay alumnos', async (ok) => {
        const env = makeEnv(), names = ['Alumna Uno', 'Alumno Dos', 'Alumna Tres'];
        const { p, t } = await makeCoach(b, env, 'Ana', names, PLAN);
        const all = async () => { const x = await t.text(VIEW); return names.every((n) => x.includes(n)); };
        await t.eval(`setRoutinesMode('students');switchTab('routines')`);
        ok('con señal se ven los tres', await t.until(`document.querySelectorAll('#view-routines .student-card').length===3`));
        p.net.on = false; await t.eval(`switchTab('home');switchTab('routines')`); await t.until(`state.studentsLoad==='error'`); await sleep(50);
        ok('sin señal la lista sigue en pantalla', await all());
        ok('y avisa que es la última que se cargó', (await t.text(VIEW)).includes('Reintentar'), (await t.text(VIEW)).slice(0, 200));
        // Abrir la app sin señal: el HTML sale de la caché, así que acá se corta solo la API
        p.net.on = true;
        await t.go(); await t.eval(`window.__of=fetch;window.fetch=(u,o)=>String(u).includes('/api/')?Promise.reject(new TypeError('sin red')):__of(u,o);setRoutinesMode('students');switchTab('routines')`); await t.until(`state.studentsLoad==='error'`); await sleep(50);
        let x = await t.text(VIEW);
        ok('al abrir sin señal no dice que no tiene alumnos', !x.includes(EMPTY) && x.includes('Reintentar'), x.slice(0, 300));
        await t.eval(`window.fetch=(u,o)=>String(u).includes('/api/')?Promise.resolve(new Response('{"error":"Error interno"}',{status:500,headers:{'Content-Type':'application/json'}})):__of(u,o)`);
        await t.tap('Reintentar'); await t.until(`state.studentsLoad==='error'`); await sleep(50); x = await t.text(VIEW);
        ok('con error del servidor tampoco', !x.includes(EMPTY) && x.includes('Reintentar'), x.slice(0, 300));
        await t.eval(`window.fetch=(u,o)=>String(u).includes('/api/')?new Promise(()=>{}):__of(u,o)`);
        await t.tap('Reintentar'); await sleep(150); x = await t.text(VIEW);
        ok('mientras carga dice que está cargando', x.includes('Cargando') && !x.includes(EMPTY), x.slice(0, 300));
        await t.eval(`window.fetch=__of;loadMyStudents().then(()=>renderRoutines())`);
        ok('al volver la señal aparecen todos, sin el aviso', await t.until(`document.querySelectorAll('#view-routines .student-card').length===3`) && !(await t.text(VIEW)).includes('Reintentar'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-36: el QR del link se arma en el teléfono, sin pedirle nada a otro sitio', async (ok) => {
        const { p, t, shares } = await makeCoach(b, makeEnv(), 'Ana', ['Alumna Uno', 'Alumno Dos'], PLAN), IMG = `document.getElementById('share-link-qr')`, SHOWN = `${IMG}.complete&&${IMG}.naturalWidth>0`;
        const url = (i) => APP.replace(/\/[^/]*$/, '') + '/r/' + shares[i].token, read = async (src) => { const px = await t.eval(`${PIXELS}(${src})`); try { return { ...px, ...readQR(px.rows) }; } catch (e) { return { text: e.message, side: px.side }; } };
        const open = async (i) => { await t.eval(`closeShareLinkModal();state.coachActiveRoutineId=null;setRoutinesMode('students');switchTab('routines')`); await t.until(`document.querySelectorAll('#view-routines .student-card').length===2`); await t.eval(`openStudentDetail('${shares[i].id}')`); await t.until(`document.getElementById('view-routines').innerText.includes('Ver link')`); await t.tap('Ver link / QR'); await t.until(`document.getElementById('share-link-modal').classList.contains('show')&&document.getElementById('share-link-url').textContent.endsWith('${shares[i].token}')`); };
        ok('al abrir la app no se carga', await t.eval(`typeof bmQR==='undefined'&&![...document.scripts].some((s)=>s.src.includes('app/qr.js'))`));
        await open(0); await t.until(SHOWN); let q = await read(IMG);
        ok('se ve, y dice el link de ese alumno', q.text === url(0), q.text);
        ok('mide lo mismo que antes: 240 de lado, blanco de 12 alrededor y el dibujo hasta el borde', q.margin === 0 && await t.eval(`(()=>{const r=${IMG}.getBoundingClientRect(),s=getComputedStyle(${IMG});return r.width===240&&Math.round(r.height)===240&&s.padding==='12px'&&s.backgroundColor==='rgb(255, 255, 255)'})()`), await t.eval(`JSON.stringify(${IMG}.getBoundingClientRect())`));
        // El de otro alumno: nunca queda a la vista el anterior
        await t.eval(`closeShareLinkModal()`); const old = await t.eval(`(()=>{const s=(state.myStudents||[]).find((x)=>x.id==='${shares[1].id}');refreshShareLinkUI(shareLinkUrl('${shares[1].token}'));return ${IMG}.getAttribute('src')})()`);
        await open(1); await t.until(SHOWN); q = await read(IMG);
        ok('con otro alumno se borra el anterior y sale el suyo', old === null && q.text === url(1), [old && old.slice(0, 40), q.text]);
        // Descargar QR: se mira el archivo, sin que Chrome lo guarde en la PC
        await t.eval(`window.__a=null;(()=>{const real=URL.createObjectURL;URL.createObjectURL=(f)=>{window.__f=f;return real.call(URL,f)}})();HTMLAnchorElement.prototype.click=function(){__a={name:this.download,blob:__f}}`);
        await t.tap('Descargar QR'); await t.until(`!!__a`); q = await read(`await createImageBitmap(__a.blob)`);
        ok('"Descargar QR" baja una imagen PNG de 600 × 600, con su margen', q.text === url(1) && q.side.join() === '600,600' && q.margin >= 20 && await t.eval(`__a.blob.type`) === 'image/png', [q.text, q.side, q.margin]);
        ok('con el nombre de siempre', await t.eval(`__a.name`) === 'qr_Rutina_de_Ana_Alumno_Dos.png', await t.eval(`__a.name`));
        // A-42: los dos avisos de esta ventana, en el idioma elegido
        const heard = {}; await t.eval(`(()=>{const real=flash;window.__said=[];flash=(m,c)=>{__said.push(m);return real(m,c)}})()`);
        for (const lang of ['en', 'pt', 'es']) { await t.eval(`await loadLang('${lang}');state.lang='${lang}';__said=[];await downloadShareQR();applyShareBaseUrl()`); heard[lang] = (await t.eval('__said')).join(' · '); }
        ok('A-42: "QR descargado" y "URL base actualizada" salen en el idioma elegido', heard.es === '⬇ QR descargado · ✓ URL base actualizada' && heard.en === '⬇ QR downloaded · ✓ Base URL updated' && heard.pt === '⬇ QR baixado · ✓ URL base atualizada', heard);
        // Un link largo (con otra dirección base), y sin señal
        p.net.on = false; const far = 'https://' + 'gimnasio-con-un-nombre-largo.'.repeat(8) + 'com';
        await t.eval(`document.getElementById('share-base-input').value='${far}';applyShareBaseUrl()`); await t.until(`${IMG}.getAttribute('data-url').startsWith('${far}')&&${SHOWN}`); q = await read(IMG);
        ok('sin señal y con un link largo también', q.text === far + '/r/' + shares[1].token && q.version > 15, [q.text, q.version]);
        await t.eval(`setShareBaseUrl('')`); p.net.on = true;
        ok('ningún pedido salió a otro sitio', p.out.length === 0, p.out);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
        // Si el archivo no se puede cargar: el link sigue, sin una imagen rota y sin pedirle el QR a nadie
        await t.eval(`HTMLAnchorElement.prototype.click=function(){__a='bajó algo'};__a=null;BM_FILES.qr='app/no-existe.js'`); await open(0); await t.until(`${IMG}.style.display==='none'`);
        ok('si no se puede armar, avisa y deja el link', (await t.text('#share-link-url')) === url(0) && (await t.text('body')).includes('No se pudo armar el QR'), await t.text('#share-link-modal'));
        await t.tap('Descargar QR'); await sleep(200);
        ok('y "Descargar QR" tampoco baja nada roto', await t.eval(`__a`) === null && p.out.length === 0, p.out);
    }),

    group('A-15: un coach sin alumnos ve el mensaje de siempre', async (ok) => {
        const { t } = await makeCoach(b, makeEnv(), 'Beto', [], PLAN);
        await t.eval(`setRoutinesMode('students');switchTab('routines')`);
        ok('dice que todavía no creó rutinas', await t.until(`document.getElementById('view-routines').innerText.includes('${EMPTY}')`));
    }),

    group('Link del alumno: dos días en la misma fecha', async (ok) => {
        const env = makeEnv();
        const { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN);
        const p = await b.phone({ env }), t = await p.tab();
        await t.go(APP + '?r=' + s.token); await t.eval(`localStorage.setItem('bm-lang','es');localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); await t.go(APP + '?r=' + s.token);
        ok('abre la rutina', await t.until(`state.viewMode==='alumno' && Array.isArray(state.alumnoLocalPlan)`));
        const today = async () => ((await call(env, 'GET', '/api/shares/' + s.token)).body.sessions || []);
        const sets = (d, name) => ((d.exercises || []).find((e) => e.name === name) || { sets: [] }).sets.length;
        const log = async (i, btn) => { await t.eval(`openAlumnoSessionSheet(state.alumnoLocalPlan[${i}])`); const at = await t.eval(LAST); await t.tap(btn); await t.until(`(${LAST})!=='${at}'`); };
        await log(0, 'Guardar'); let d = await today();
        ok('registra el día A', d.length === 1 && d[0].day_name === 'Día A' && d[0].exercises.length === 2, d);
        await log(1, 'Guardar'); d = await today();
        ok('al registrar el día B, el coach ve los dos', d.length === 1 && d[0].day_name === 'Día A + Día B' && d[0].exercises.length === 3 && sets(d[0], 'Sentadilla') === 4 && sets(d[0], 'Press de banca') === 2, d);
        const marks = await t.eval(`[...document.querySelectorAll('.alumno-day-block')].map(x=>x.querySelector('button').className.includes('btn-secondary'))`);
        ok('los dos figuran como hechos', marks.length === 2 && marks.every(Boolean), marks);
        await log(1, 'Guardar'); d = await today();
        ok('volver a guardar el día B no lo duplica', sets(d[0], 'Sentadilla') === 4 && sets(d[0], 'Remo con barra') === 2 && sets(d[0], 'Press de banca') === 2 && d[0].day_name === 'Día A + Día B', d);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Link del alumno: "solo marcar" el segundo día conserva el detalle del primero', async (ok) => {
        const env = makeEnv(), long = [day('Lunes: piernas con énfasis en cuádriceps', ['Prensa']), day('Miércoles: espalda completa y bíceps', ['Dominadas'])];
        const { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], long);
        const p = await b.phone({ env }), t = await p.tab();
        await t.go(APP + '?r=' + s.token); await t.eval(`localStorage.setItem('bm-lang','es');localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); await t.go(APP + '?r=' + s.token);
        await t.until(`state.viewMode==='alumno' && Array.isArray(state.alumnoLocalPlan)`);
        for (const i of [0, 1]) {
            await t.eval(`openAlumnoSessionSheet(state.alumnoLocalPlan[${i}])`); const at = await t.eval(LAST);
            await t.eval(`[...document.querySelectorAll('button')].filter(x=>x.textContent.includes(${i ? `noEmoji(t('al_log_quick'))` : `noEmoji(t('al_log_save'))`})).pop().click()`); await t.until(`(${LAST})!=='${at}'`);
        }
        const d = (await call(env, 'GET', '/api/shares/' + s.token)).body.sessions;
        ok('el detalle del primero sigue', d.length === 1 && (d[0].exercises || []).length === 1 && d[0].exercises[0].name === 'Prensa', d);
        const marks = await t.eval(`[...document.querySelectorAll('.alumno-day-block')].map(x=>x.querySelector('button').className.includes('btn-secondary'))`);
        ok('con nombres largos los dos figuran como hechos', marks.length === 2 && marks.every(Boolean), [marks, d[0].day_name]);
    }),

    // ── A-28: el mismo ejercicio dos veces en el día. Al coach le llega de dos formas: una entrada por tarjeta
    // (desde el link) o una sola con todas las series en orden (desde la app)
    group('A-28: guardar el día sin tocar nada deja al coach exactamente lo mismo', async (ok) => {
        const FORMS = {
            'dos entradas (desde el link)': [run(10), press([[70, 5], [70, 5]]), row, press([[50, 12], [50, 12]]), run(20)],
            'una sola con todas las series (desde la app)': [press([[70, 5], [70, 5], [50, 12], [50, 12]]), row, run(10), run(20)],
            'con series y cardio de más': [press([[70, 5], [70, 5], [50, 12], [50, 12], [50, 10], [50, 9]]), row, run(10), run(20), run(5)],
            'con ejercicios que ya no están en el plan': [run(10), { name: 'Fondos', sets: [{ kg: 0, reps: 12 }] }, press([[70, 5], [70, 5], [50, 12], [50, 12]]), { name: 'Bici', kind: 'cardio', min: 15, km: 6 }],
            'con un ejercicio del plan sin hacer': [press([[70, 5]]), press([[50, 12], [50, 12]])],
            'con un cardio que se llama igual que uno de fuerza': [{ name: 'Remo con barra', kind: 'cardio', min: 12 }, press([[70, 5], [70, 5], [50, 12]])]
        };
        for (const [form, exercises] of Object.entries(FORMS)) {
            const l = await link(TWICE);
            await l.post({ day_name: 'Día A', exercises, rpe: 8, note: 'Me sentí bien' });
            const was = await l.day(); await l.open(); await l.save(); const now = await l.day();
            ok(form, same(was.exercises, now.exercises), [show(was.exercises), show(now.exercises)]);
            ok('   y el nombre del día, el esfuerzo y la nota', now.day_name === 'Día A' && now.rpe === 8 && now.note === 'Me sentí bien', now);
            if (l.t.errors.length) ok('   sin errores en la página', false, l.t.errors);
        }
        // El servidor corta el nombre en 60 letras: uno más largo también se reconoce
        const name = 'Press de banca con mancuernas en banco inclinado a treinta grados, agarre neutro', l = await link([{ name: 'Día A', exercises: [lift(name, 2, '8')] }]);
        await l.open(); await l.save(); const was = await l.day(); await l.open(); await l.save(); const now = await l.day();
        ok('un nombre de más de 60 letras no se duplica', was.exercises.length === 1 && same(was.exercises, now.exercises), show(now.exercises));
    }),

    group('A-28: cada tarjeta muestra y cambia solo lo suyo', async (ok) => {
        const l = await link(TWICE);
        await l.post({ day_name: 'Día A', exercises: [press([[70, 5], [70, 5], [50, 12], [50, 12]]), run(10), run(20)] });
        await l.open(); let c = await l.cards();
        ok('las series se reparten según el plan', c === 'Cinta: 10, | Press de banca: 70x5 70x5 | Remo con barra: x x | Press de banca: 50x12 50x12 | Cinta: 20,', c);
        await l.write(3, [[52.5, 12]]); await l.write(4, [[25]]); await l.save(); let d = await l.day();
        ok('cambiar la liviana no toca la pesada, y cada cardio queda en su lugar', show(d.exercises) === 'Press de banca 70x5 70x5 52.5x12 50x12 | Cinta 10 | Cinta 25', show(d.exercises));
        await l.open(); await l.write(2, [[60, 8], [60, 8]]); await l.save(); d = await l.day();
        ok('lo que faltaba se suma sin repetir el resto', show(d.exercises) === 'Press de banca 70x5 70x5 52.5x12 50x12 | Remo con barra 60x8 60x8 | Cinta 10 | Cinta 25', show(d.exercises));
        // Con una sola hecha, la otra queda vacía: al anotarla va aparte y las dos siguen en su tarjeta
        const l2 = await link(TWICE);
        await l2.post({ day_name: 'Día A', exercises: [press([[70, 5], [70, 5]])] });
        await l2.open(); await l2.write(3, [[50, 12], [50, 12]]); await l2.save(); await l2.open(); c = await l2.cards();
        ok('anotar la que faltaba no mezcla las dos', c.includes('Press de banca: 70x5 70x5 |') && c.includes('Press de banca: 50x12 50x12 |'), c);
        // El servidor guarda hasta 12 series por ejercicio: si no entran en una entrada, van en dos
        const l3 = await link([{ name: 'Día A', exercises: [lift('Press de banca', 5, '5'), lift('Press de banca', 5, '12')] }]);
        await l3.post({ day_name: 'Día A', exercises: [press(Array.from({ length: 10 }, (_, i) => [i < 5 ? 70 : 50, i < 5 ? 5 : 12]))] });
        await l3.open(); for (let i = 0; i < 4; i++) await l3.addSet(0); await l3.save(); d = await l3.day();
        const n = d.exercises.reduce((a, e) => a + e.sets.length, 0);
        ok('con más de 12 series al coach le llegan todas', n === 14, show(d.exercises));
        await l3.open(); c = await l3.cards();
        ok('y al volver a abrir, las que agregó siguen en su tarjeta', c === 'Press de banca: ' + Array(9).fill('70x5').join(' ') + ' | Press de banca: ' + Array(5).fill('50x12').join(' '), c);
        ok('sin errores en la página', [l, l2, l3].every((x) => !x.t.errors.length), [l, l2, l3].flatMap((x) => x.t.errors));
    }),

    group('Más de 12 series de un ejercicio en el día, desde la app: le llegan todas', async (ok) => {
        // El mismo ejercicio dos veces, de 7 series: en el teléfono queda una sola vez, con las 14
        const l = await link([{ name: 'Día A', exercises: [lift('Press de banca', 7, '5'), lift('Press de banca', 7, '12')] }]);
        const { t } = await ready(b, { env: l.env }, 0), heavy = Array(7).fill('70x5'), light = Array(7).fill('50x12'), all = heavy.concat(light);
        await t.eval(`{const s=await apiGetShareByToken('${l.token}');linkCoachRoutine(Object.assign({share_token:'${l.token}'},s.routine),true,s)}`); await t.go();
        await t.eval(`switchTab('routines');[...document.querySelectorAll('#view-routines .rt-set-row')].forEach((r,i)=>[...r.querySelectorAll('input')].forEach((e,k)=>{e.value=(i<7?['70','5']:['50','12'])[k];e.dispatchEvent(new Event('input',{bubbles:true}))}));finishRoutineSession()`);
        await t.until('!coachOutbox().length'); const d = await l.day();
        ok('el servidor guarda hasta 12 por entrada: van en dos y en orden', show(d && d.exercises) === 'Press de banca ' + all.slice(0, 12).join(' ') + ' | Press de banca ' + all.slice(12).join(' '), show(d && d.exercises));
        await l.reload(); await l.open(); const c = await l.cards();
        ok('en el link, cada tarjeta muestra las suyas', c === 'Press de banca: ' + heavy.join(' ') + ' | Press de banca: ' + light.join(' '), c);
        await l.save(); const again = await l.day();
        ok('y guardar sin tocar nada lo deja igual', !!d && same(again.exercises, d.exercises), show(again && again.exercises));
        ok('sin errores en la página', !t.errors.length && !l.t.errors.length, [t.errors, l.t.errors]);
    }),

    group('A-28: lo que se precarga otro día', async (ok) => {
        const FORMS = { 'desde el link': [run(10), press([[70, 5], [70, 5]]), row, press([[50, 12], [50, 12]]), run(20)], 'desde la app': [press([[70, 5], [70, 5], [50, 12], [50, 12]]), row, run(10), run(20)] };
        for (const [form, exercises] of Object.entries(FORMS)) {
            const l = await link(TWICE);
            await l.post({ date: await l.t.eval(`perfAddDays(todayStr(),-3)`), day_name: 'Día A', exercises }); await l.reload();
            await l.open(); const c = await l.cards();
            ok('la última vez llegó ' + form + ': cada tarjeta trae lo suyo', c === 'Cinta: 10, | Press de banca: 70x5 70x5 | Remo con barra: 60x8 60x8 | Press de banca: 50x12 50x12 | Cinta: 20,', c);
        }
    }),

    group('A-37: la flecha del panel compara el ejercicio repetido entero', async (ok) => {
        const env = makeEnv(), { t, shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], TWICE), H = [[70, 5], [70, 5]], L = [[50, 12], [50, 12]];
        // Lo que registró hace tres días y ayer, y la flecha que ve el coach al lado de cada renglón de ayer
        const arrows = async (before, now) => {
            for (const [n, exercises] of [[3, before], [1, now]]) await call(env, 'POST', '/api/shares/' + s.token + '/sessions', { date: await t.eval(`perfAddDays(todayStr(),-${n})`), day_name: 'Día A', exercises });
            await t.eval(`setRoutinesMode('students');switchTab('routines');await openStudentDetail('${s.id}')`);
            return t.eval(`[...document.querySelectorAll('#view-routines span[title]')].filter(x=>/^[↑↓=]$/.test(x.textContent)).map(x=>x.textContent).join('')`);
        };
        const CASES = {
            'antes dos entradas (link) y ahora una (app), las mismas series: igual': ['=', [press(H), press(L)], [press(H.concat(L))]],
            'al revés, también igual en las dos': ['==', [press(H.concat(L))], [press(H), press(L)]],
            'subió solo la segunda: sube': ['↑↑', [press(H), press(L)], [press(H), press([[55, 12], [55, 12]])]],
            'bajó solo la segunda: baja': ['↓↓', [press(H), press(L)], [press(H), press([[50, 12], [50, 8]])]]
        };
        for (const [what, [want, before, now]] of Object.entries(CASES)) { const got = await arrows(before, now); ok(what, got === want, got); }
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-34: lo que quedó sin mandar en una copia no tapa el día que el coach ya tiene', async (ok) => {
        const l = await student(PLAN); l.p.net.api = false; await l.train(); await l.flush(); const old = await l.copy();
        l.p.net.api = true; await l.train('62.5'); await l.t.until('!coachOutbox().length'); const full = await l.day();
        ok('entrenó dos veces y el coach tiene las dos', full.day_name === 'Día A + Día B' && full.exercises.length === 3, show(full.exercises));
        l.p.log.length = 0; await l.restore(old); await l.flush();
        ok('al restaurar la copia de la primera, el coach sigue con las dos', same(await l.day(), full), show((await l.day()).exercises));
        ok('no se le manda nada, y no queda pendiente', l.sent() === 0 && await l.queue() === 0, [l.p.log, await l.queue()]);
        ok('en el teléfono queda lo de la copia', await l.t.eval('state.sessions.length') === 1);
        // Desde ahí, lo que entrena se manda como siempre: sin preguntar antes
        const tomorrow = `{const d=Date.now()+864e5,D=Date;Date=class extends D{constructor(...a){super(...(a.length?a:[d]))}static now(){return d}}}`;
        await l.t.eval(tomorrow); l.p.log.length = 0; await l.train(); await l.t.until('!coachOutbox().length');
        ok('el entreno siguiente sale de una', l.sent() === 1 && l.p.log[0].startsWith('POST '), l.p.log);
        ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
    }),

    group('A-34: si al coach le falta, le llega; si tiene otra cosa de ese día, se suma', async (ok) => {
        const l = await student(PLAN); l.p.net.api = false; await l.train(); await l.flush(); const old = await l.copy();
        // Con lo que faltaba mandar borrado en el teléfono: solo está en la copia
        await l.forget(); l.p.net.api = true; const none = !await l.day(); await l.restore(old); await l.t.until('!coachOutbox().length'); let d = await l.day();
        ok('no lo tenía: le llega entero', none && !!d && d.day_name === 'Día A' && show(d.exercises) === 'Sentadilla 60x8 60x8 | Press de banca 60x8 60x8', show(d && d.exercises));
        // Otro día de la rutina, registrado desde el link
        await l.post({ day_name: 'Día B', exercises: [{ name: 'Sentadilla', sets: [{ kg: 80, reps: 3 }] }, row, run(10)], rpe: 8, note: 'Desde el link' });
        await l.restore(old); await l.t.until('!coachOutbox().length'); d = await l.day();
        ok('tenía otro día: queda ese y se le suma este', d.day_name === 'Día B + Día A' && show(d.exercises) === 'Sentadilla 80x3 | Remo con barra 60x8 60x8 | Cinta 10 | Sentadilla 60x8 60x8 | Press de banca 60x8 60x8', [d.day_name, show(d.exercises)]);
        ok('con el esfuerzo y la nota que ya tenía', d.rpe === 8 && d.note === 'Desde el link', d);
        await l.restore(old); await l.flush(); ok('restaurarla otra vez no repite nada', same(await l.day(), d), show((await l.day()).exercises));
        // El mismo día de la rutina, con un peso corregido y con una serie menos
        await l.post({ day_name: 'Día A', exercises: [{ name: 'Sentadilla', sets: [{ kg: 65, reps: 8 }, { kg: 65, reps: 8 }] }, { name: 'Press de banca', sets: [{ kg: 60, reps: 8 }] }] });
        await l.restore(old); await l.t.until('!coachOutbox().length'); d = await l.day();
        ok('tenía el mismo día corregido: no se repite, y solo se suma la serie que faltaba', d.day_name === 'Día A' && show(d.exercises) === 'Sentadilla 65x8 65x8 | Press de banca 60x8 | Press de banca 60x8', show(d.exercises));
        ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
    }),

    group('A-34: si no se puede saber qué tiene el coach, no se manda ni se pierde', async (ok) => {
        const l = await student(PLAN); l.p.net.api = false; await l.train(); await l.flush(); const today = await l.copy(), old = await l.copy(), gone = (status, body = {}) => (r, u) => u.pathname === l.path ? { status, body } : null;
        old.data['bm-coach-outbox'] = JSON.stringify(JSON.parse(today.data['bm-coach-outbox']).map((x) => { x.payload.date = new Date(Date.now() - 40 * 864e5).toLocaleDateString('sv'); return x; }));
        await l.forget(); l.p.net.api = true; await l.post({ day_name: 'Día A + Día B', exercises: [press([[70, 5], [70, 5]]), row, { name: 'Sentadilla', sets: [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }, { kg: 60, reps: 8 }] }, press([[60, 8], [60, 8]])] }, 40); const his = await l.day(40);
        // Tiene más de 14 días: uno de siempre, sin señal, ya habría salido de la cola
        l.say.api = () => 'cut'; await l.restore(old); await l.flush(); const waits = async () => [await l.queue(), l.sent(), same(await l.day(40), his)].join();
        ok('sin señal espera, aunque sea de hace 40 días', await waits() === '1,0,true', await waits());
        for (const [why, api] of [['con error del servidor', gone(500)], ['con demasiados pedidos', gone(429)], ['si el coach cambió el link', gone(410, { moved: true })], ['si la respuesta no se entiende', gone(200, { ok: true })]]) { l.say.api = api; await l.flush(); ok(why + ', también', await waits() === '1,0,true', await waits()); }
        l.say.api = null; await l.flush(); ok('cuando se puede mirar: ya lo tenía todo, y no se le manda nada', await waits() === '0,0,true', await waits());
        // El servidor muestra las últimas 30: de uno anterior no se sabe
        for (let n = 0; n < 30; n++) await l.post({ day_name: 'Día B' }, n); await l.restore(old); await l.flush();
        ok('si ese día ya no entra en lo que muestra el servidor, espera', await l.queue() === 1 && l.sent() === 0, [await l.queue(), l.p.log.slice(-4)]);
        // Uno de hoy que espera, y ese mismo día termina otro: sigue sin tapar nada
        await l.post({ day_name: 'Día A + Otro', exercises: [{ name: 'Sentadilla', sets: [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }] }, press([[60, 8], [60, 8]]), { name: 'Fondos', sets: [{ kg: 0, reps: 12 }] }] });
        l.say.api = gone(500); await l.restore(today); l.p.log.length = 0; await l.train('62.5'); await l.flush(); ok('otro entreno del mismo día espera con él', await l.queue() === 1 && l.sent() === 0, [await l.queue(), l.p.log.slice(-4)]);
        await l.t.eval('window.__said=0;{const f=flash;flash=(m,c)=>{if(m===t("coach_sent"))__said++;return f(m,c)}}'); l.say.api = null; await l.flush(); const d = await l.day();
        ok('y al poder mirar le llega sumado', await l.queue() === 0 && show(d.exercises) === 'Sentadilla 60x8 60x8 | Press de banca 60x8 60x8 | Fondos 0x12 | Sentadilla 62.5x8 62.5x8 | Remo con barra 62.5x8 62.5x8', show(d.exercises));
        // El coach lo dio de baja: se va de la cola a los 14 días, como siempre
        l.say.api = (r, u) => u.pathname.startsWith(l.path) ? { status: 404, body: {} } : null; await l.restore(old); await l.flush(); ok('si lo dio de baja, no espera para siempre', await l.queue() === 0, await l.queue());
        ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
    }),

    group('A-34: un día corregido espera a que se sepa qué tiene el coach', async (ok) => {
        const l = await student([PLAN[0]]), bad = [{ name: 'Sentadilla', sets: [{ kg: 725, reps: 8 }, { kg: 725, reps: 8 }] }], fine = [{ name: 'Sentadilla', sets: [{ kg: 72.5, reps: 8 }, { kg: 72.5, reps: 8 }] }], D = await l.t.eval(`perfAddDays(todayStr(),-2)`);
        // La app también sincroniza sola al abrir: acá no, desde antes de sembrar, así el corte le toca a la primera consulta de estas
        await l.t.eval(`await (async()=>{while(_coachSyncing)await new Promise(r=>setTimeout(r,50));_coachSyncing=true})()`);
        const sess = (e) => ({ id: 5, date: D, day: 'Día A', duration: 40, coachRef: l.id, exercises: e.map((x) => ({ exercise: x.name, sets: x.sets })) });
        await l.post({ day_name: 'Día A', exercises: bad }, 2);
        // El teléfono ya tiene el peso corregido; en la cola de la copia estaba el de antes, y el coach lo recibió
        await l.t.eval(`state.sessions=[${JSON.stringify(sess(fine))}];saveSessions();localStorage.setItem('bm-coma',${JSON.stringify(JSON.stringify({ closed: true, days: { [D]: { list: [sess(bad)], unit: 'kg' } } }))});saveCoachOutbox([${JSON.stringify({ token: l.token, payload: { date: D, day_name: 'Día A', exercises: bad }, old: true })}])`);
        let n = 0; l.say.api = (r, u) => u.pathname === l.path && r.method === 'GET' && !n++ ? 'cut' : null; l.p.log.length = 0; await l.t.eval('await sendFixedDays()');
        ok('si justo no se pudo mirar, no se da por enviado', l.sent() === 0 && await l.t.eval(`!!(JSON.parse(localStorage.getItem('bm-coma')).days||{})['${D}']`), l.p.log);
        await l.t.eval('await sendFixedDays()'); ok('la próxima le llega el corregido', show((await l.day(2)).exercises) === 'Sentadilla 72.5x8 72.5x8' && await l.queue() === 0 && await l.t.eval(`!JSON.parse(localStorage.getItem('bm-coma')).days`), show((await l.day(2)).exercises));
        ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
    }),

    group('A-27: los tildes del cobro y de las fotos se ven y conservan lo guardado', async (ok) => {
        // El cuadradito de la última ventana: tamaño, si está a la vista (lo que hay en ese punto es él) y si está tildado
        const BOX = `(()=>{const i=[...document.querySelectorAll('input[type=checkbox]')].pop();if(!i)return 'no está';i.scrollIntoView({block:'center'});const r=i.getBoundingClientRect();return [Math.round(r.width)+'x'+Math.round(r.height),r.width>0&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===i?'a la vista':'no se ve',i.checked?'tildado':'sin tildar'].join(' ')})()`;
        const CLICK = `[...document.querySelectorAll('input[type=checkbox]')].pop().click()`, SEEN = '18x18 a la vista ';
        // Cobro: el coach lo guarda en el servidor y lo vuelve a abrir
        const env = makeEnv(), { t } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN), saved = `(state.myStudents[0].billing||{}).on`;
        const bill = async () => { await t.eval(`document.querySelectorAll('.rup-overlay').forEach(x=>x.remove());await loadMyStudents();openBillingSheet(state.myStudents[0].billing,async(x)=>{await api('PUT','/api/routines/'+state.myStudents[0].id,x);await loadMyStudents();window.__done=(window.__done||0)+1})`); return t.eval(BOX); };
        const send = async () => { await t.eval('window.__done=0'); await t.tap('Guardar'); await t.until('__done===1'); };
        let c = await bill(); ok('cobro nuevo: se ve, tildado', c === SEEN + 'tildado', c);
        await t.eval(CLICK); await send(); c = await bill();
        ok('sin tildar se guarda así y al volver sigue igual', c === SEEN + 'sin tildar' && await t.eval(saved) === false, [c, await t.eval(saved)]);
        await t.eval(CLICK); await send(); c = await bill();
        ok('y tildado también', c === SEEN + 'tildado' && await t.eval(saved) !== false, [c, await t.eval(saved)]);
        // Fotos: el control semanal del alumno, desde su link
        const l = await link(PLAN), sheet = async () => { await l.t.eval(`state.alumnoPhotosLink='https://drive.google.com/x';document.querySelectorAll('.fv-modal').forEach(x=>x.remove());renderAlumnoView();[...document.querySelectorAll('button')].filter(x=>[t('chk_open'),t('chk_edit')].includes(x.textContent.trim())).pop().click()`); return l.t.eval(BOX); };
        c = await sheet(); ok('fotos: se ve, sin tildar', c === SEEN + 'sin tildar', c);
        await l.t.eval(CLICK); await l.t.eval(`[...document.querySelectorAll('.fv-modal button')].find(x=>x.textContent.trim()===t('chk_send')).click()`);
        await l.t.until(`(state.alumnoCheckins||[]).some(x=>x.photos)`); await l.reload(); c = await sheet();
        ok('tildado, le llega al coach y al volver sigue así', c === SEEN + 'tildado' && await l.t.eval(`state.alumnoCheckins[0].photos`) === true, c);
        ok('sin errores en las páginas', !t.errors.length && !l.t.errors.length, t.errors.concat(l.t.errors));
    }),
]);

await b.close();
end();
