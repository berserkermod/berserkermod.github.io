// Panel del coach sin conexión (auditoría dic 2026, A-15) y el link del alumno cuando hace dos días
// de la rutina en la misma fecha: el servidor guarda uno por fecha, así que tiene que viajar todo junto.
import { browser, makeEnv, makeCoach, call, sleep, suite, APP } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('coach y alumno');
const day = (name, ex) => ({ name, exercises: ex.map((n) => ({ name: n, kind: 'strength', sets: 2, reps: '8', kg: 50 })) });
const PLAN = [day('Día A', ['Sentadilla', 'Press de banca']), day('Día B', ['Sentadilla', 'Remo con barra'])];
const VIEW = '#view-routines', EMPTY = 'Aún no creaste rutinas';
const LAST = `((state.alumnoSessions||[])[0]||{}).at||''`;   // cambia cuando el servidor confirma el registro

await Promise.all([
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
]);

await b.close();
end();
