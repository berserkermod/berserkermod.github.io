// Las listas que se abren y se cierran con el título: récords e historial en Stats, deporte e historial en Cardio. Y el
// deporte que Cardio propone solo, sin empezar nada.
import { browser, license, makeEnv, ready, sleep, suite, visible } from './banco.mjs';
import { AHEAD } from '../reloj.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('desplegables de Stats y Cardio');

// ── Datos inventados ──
const DAY = 864e5, NAMES = ['Press de banca', 'Sentadilla', 'Peso muerto', 'Press militar', 'Remo con barra', 'Curl con barra', 'Fondos', 'Dominadas', 'Prensa', 'Hip Thrust'];
const iso = (at) => new Date(at - new Date(at).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
// n entrenos, uno cada dos días, con each ejercicios cada uno, de una lista de pool. El más nuevo, ayer
const workouts = (n, pool = 10, each = 5) => Array.from({ length: n }, (_, i) => { const at = Date.now() - (i * 2 + 1) * DAY; return {
    id: at, date: iso(at), day: 'Día ' + (i % 4 + 1), duration: 50, exercises: Array.from({ length: each }, (_, k) => { const x = (i * each + k) % pool; return { exercise: NAMES[x] || 'Propio ' + x, sets: [{ kg: 40 + x * 2.5, reps: 8 }, { kg: 40 + x * 2.5, reps: 7 }] }; })
}; });
const cardio = (sport, daysAgo, more = {}) => { const at = Date.now() - daysAgo * DAY; return { id: at, date: iso(at), sport, duration: 1800, calories: 250, met: 8, level: 2, ...more }; };
const cardios = (n) => Array.from({ length: n }, (_, i) => cardio(['running', 'cycling', 'walking'][i % 3], i + 1));
const put = (s, c) => `localStorage.setItem('bm-sessions',${JSON.stringify(JSON.stringify(s))});localStorage.setItem('bm-cardio',${JSON.stringify(JSON.stringify(c))})`;

// ── La app ──
async function phone(s, c, { lang = 'es', ...o } = {}) {
    const { p, t } = await ready(b, { env: makeEnv(), width: 360, height: 740, ...o }, 0, lang);
    await visible(t); await t.eval(put(s, c)); await t.go();
    return { p, t };
}
// Cada lista de la pantalla: título | cuántos | flecha | aria-expanded | renglones de adentro
const folds = (t, view) => t.eval(`[...document.querySelectorAll('#view-${view} .fold')].map(c=>{const b=c.firstElementChild,q=(s)=>b.querySelector(s).textContent;return[q('b'),q('small'),q('i'),b.getAttribute('aria-expanded'),c.children[1]?c.children[1].children.length:0].join(' | ')})`);
const TITLE = (view, n) => `document.querySelectorAll('#view-${view} .fold-btn')[${n}]`, IN = (view, n) => `document.querySelectorAll('#view-${view} .fold')[${n}].children[1]`;
const press = (t, view, n) => t.eval(`${TITLE(view, n)}.click()`);
const open = async (t, view, n) => (await t.eval(`${TITLE(view, n)}.getAttribute('aria-expanded')`)) === 'true';
const lines = (t, view, n) => t.eval(`${IN(view, n)}.innerText.replace(/\\s+/g,' ')`);
const PICKED = `[state.cardioSport,state.cardioLevel,state.cardioOtherName,state.cardioTimer,state.cardioSid,localStorage.getItem('bm-cardio-run')].join('|')`;
const CLOCK = `(document.querySelector('#view-cardio .timer-display')||{}).textContent||''`;
const sportCard = (id) => `document.querySelectorAll('.sport-card')[SPORTS.findIndex(x=>x.id==='${id}')]`;
// Lo guardado en el teléfono, menos lo que la parte de salud anota sola un rato después de abrir
const store = (t) => t.eval(`JSON.stringify(Object.entries(Object.assign({},localStorage)).filter(([k])=>!k.startsWith('bm-health-')).sort())`);

// ── Los dedos ──
const touch = (t, type, x, y, at) => t.cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }], timestamp: at && at - AHEAD / 1000 });   // con la hora de Chrome
async function swipe(t, up) {   // sin envión: se queda quieto antes de soltar
    let at = Date.now(); const y = up > 0 ? 560 : 260, step = async (type, wait, dy) => { await sleep(wait); at += wait; await touch(t, type, 180, y - dy, at / 1000); };
    await step('touchStart', 0, 0); for (let i = 1; i <= 8; i++) await step('touchMove', 16, up * i / 8); await step('touchEnd', 150, up); await sleep(350);
}
const tapAt = async (t, x, y) => { await t.eval(`(()=>{window.__hit=0;document.addEventListener('click',()=>{__hit=1},{capture:true,once:true})})()`); await touch(t, 'touchStart', x, y); await sleep(40); await touch(t, 'touchEnd'); await t.until('__hit===1', 5000); };
// Ya se dibujó todo y terminó de abrirse: en Stats, lo de las fotos llega un instante después y corre lo que está abajo
const drawn = (t, view) => t.until(`[...document.getElementById('view-${view}').children].every(c=>c.childNodes.length&&!(c.children[1]&&c.children[1].getAnimations().length))`);
// Dónde está el título, por dónde va la página, si la barra está escondida y quién tiene el foco
const where = (t, view, n) => t.eval(`(()=>{const e=${TITLE(view, n)},r=e.getBoundingClientRect();return{top:r.top,y:document.body.scrollTop,away:document.body.classList.contains('nav-away'),focus:document.activeElement===e}})()`);
const place = (t, view, n, top) => t.eval(`(()=>{const e=${TITLE(view, n)};document.body.scrollTop+=e.getBoundingClientRect().top-(${top})})()`);

await Promise.all([
    group('Al abrir la app están cerradas, y dicen cuántos hay', async (ok) => {
        const T = {
            es: ['Récords personales', 'Historial de entrenamiento', ['1 ejercicio', '10 ejercicios', '20 de 34 ejercicios'], ['1 entrenamiento', '40 entrenamientos', '300 entrenamientos'], ['1 sesión', '40 sesiones', '300 sesiones'], 'Seleccionar deporte | 27 deportes', '🏃 Running | Tocá para cambiar'],
            en: ['Personal records', 'Training history', ['1 exercise', '10 exercises', '20 of 34 exercises'], ['1 workout', '40 workouts', '300 workouts'], ['1 session', '40 sessions', '300 sessions'], 'Select sport | 27 sports', '🏃 Running | Tap to change'],
            pt: ['Recordes pessoais', 'Histórico de treino', ['1 exercício', '10 exercícios', '20 de 34 exercícios'], ['1 treino', '40 treinos', '300 treinos'], ['1 sessão', '40 sessões', '300 sessões'], 'Selecionar esporte | 27 esportes', '🏃 Corrida | Toque para trocar']
        };
        for (const [lang, [records, history, ex, wk, ses, none, sport]] of Object.entries(T)) {
            const { t } = await phone([], [], { lang, width: 320 }), shut = ' | ▼ | false | 0', see = async () => { await t.eval(`switchTab('stats')`); const s = await folds(t, 'stats'); await t.eval(`switchTab('cardio')`); return JSON.stringify([s, await folds(t, 'cardio')]); };
            let got = await see(); ok(lang + ', sin datos: nada en Stats, y en Cardio solo el deporte', got === JSON.stringify([[], [none + shut]]), got);
            for (const [i, [n, pool, each]] of [[1, 1, 1], [40, 10, 5], [300, 34, 5]].entries()) {
                await t.eval(put(workouts(n, pool, each), cardios(n))); await t.go(); got = await see();
                ok(`${lang}, con ${n}`, got === JSON.stringify([[records + ' | ' + ex[i] + shut, history + ' | ' + wk[i] + shut], [sport + shut, history + ' | ' + ses[i] + shut]]), got);
            }
            ok(lang + ': entra en 320 px y sin errores', await t.eval('document.documentElement.scrollWidth') === 320 && !t.errors.length, t.errors);
        }
    }),

    group('Se toca toda la fila, y la pantalla no salta', async (ok) => {
        const { t } = await phone(workouts(40, 16), cardios(30));
        for (const [view, n, name] of [['stats', 0, 'récords'], ['stats', 1, 'historial de Stats'], ['cardio', 0, 'deporte'], ['cardio', 1, 'historial de Cardio']]) {
            await t.eval(`switchTab('${view}')`); await drawn(t, view);
            const box = await t.eval(`(()=>{const e=${TITLE(view, n)},r=e.getBoundingClientRect(),c=e.parentNode.getBoundingClientRect();return[e.tagName,r.height,c.width-r.width,c.height-r.height]})()`);
            ok(name + ': un botón de todo el ancho y de 44 px o más', box[0] === 'BUTTON' && box[1] >= 44 && box[2] <= 2.1 && box[3] <= 2.1, box);
            await place(t, view, n, 300); const a = await where(t, view, n), y = Math.round(a.top + 20);
            await tapAt(t, 40, y); await drawn(t, view); const o = await where(t, view, n), rows = (await folds(t, view))[n];
            ok('  se abre tocando la punta izquierda, sin moverse', / \| ▲ \| true \| [1-9]/.test(rows) && Math.abs(o.top - a.top) < 1 && o.y === a.y, [rows, a, o]);
            await tapAt(t, 320, y); const c = await where(t, view, n);
            ok('  se cierra tocando la derecha, sin moverse', (await folds(t, view))[n].endsWith(' | ▼ | false | 0') && Math.abs(c.top - a.top) < 1 && c.y === a.y, [a, c]);
            await t.eval(`${TITLE(view, n)}.focus()`); await press(t, view, n); const f1 = (await where(t, view, n)).focus; await press(t, view, n);
            ok('  y conserva el foco', f1 && (await where(t, view, n)).focus);
        }
    }),

    group('Al final de la pantalla, con la barra escondida o a la vista', async (ok) => {
        const { t } = await phone(workouts(40, 16), cardios(30)), gap = () => t.eval(`document.body.scrollHeight-innerHeight-document.body.scrollTop`);
        for (const [view, n] of [['stats', 1], ['cardio', 1]]) for (const hide of [true, false]) {
            const is = (what, cond, extra) => ok(`${view}, barra ${hide ? 'escondida' : 'a la vista'}: ${what}`, cond, extra);
            await t.eval(`switchTab('home');switchTab('${view}')`); await drawn(t, view); if (!await open(t, view, n)) { await press(t, view, n); await drawn(t, view); }
            await place(t, view, n, hide ? 420 : 60); await swipe(t, hide ? 200 : -120);
            const a = await where(t, view, n); is('así queda después de mover el dedo', a.away === hide && a.top > 90 && a.top < 600, a);
            await tapAt(t, 180, a.top + 20); await sleep(300); const c = await where(t, view, n);
            is('al cerrarla el título no se mueve y la barra sigue igual', !await open(t, view, n) && Math.abs(c.top - a.top) < 1 && c.away === hide, [a, c]);
            const more = await gap(); is('abajo queda en blanco lo justo', Math.abs(more - 64) < 2, more);
            await tapAt(t, 180, c.top + 20); await drawn(t, view); const o = await where(t, view, n);
            is('al volver a abrirla, tampoco', await open(t, view, n) && Math.abs(o.top - a.top) < 1 && o.away === hide, [a, o]);
            await tapAt(t, 180, o.top + 20); await sleep(100); for (let i = 0; i < 12 && await t.eval('document.body.scrollTop') > 0; i++) await swipe(t, -280);
            await sleep(200); is('y al subir se va lo que sobraba', await t.eval(`$('view-${view}').style.minHeight`) === '' && await t.eval(`(()=>{const v=$('view-${view}');return Math.round(v.getBoundingClientRect().bottom-v.lastElementChild.getBoundingClientRect().bottom)})()`) === 16);
        }
        // Una lista cerrada y vuelta a abrir, y de ahí al formulario de editar: tiene que verse
        await t.eval(`switchTab('home');switchTab('stats')`); await drawn(t, 'stats'); await place(t, 'stats', 1, 200); await press(t, 'stats', 1); await press(t, 'stats', 1); await press(t, 'stats', 1); await t.tap('Editar', '#view-stats button');
        ok('"Editar" muestra el formulario, sin un hueco abajo', await t.eval(`(()=>{const r=document.querySelector('#view-stats .btn-primary').getBoundingClientRect();return $('view-stats').style.minHeight===''&&document.body.scrollHeight-innerHeight-document.body.scrollTop>=-1&&r.bottom>0})()`));
    }),

    group('Cada una queda como la dejé mientras la app está abierta', async (ok) => {
        const { t } = await phone(workouts(40, 16), cardios(30)); await license(t, { product: 'premium', trial: false }); await t.eval(`switchTab('stats')`);
        const keys = async () => JSON.parse(await store(t)).map(([k]) => k).join(), k0 = await keys(), both = async (what) => { const l = await folds(t, 'stats'); ok(what, l.length === 2 && l[0].includes('▲ | true | 16') && l[1].includes('▲ | true'), l); };
        await press(t, 'stats', 0); await press(t, 'stats', 1);
        const days = (sel) => t.eval(`[...${IN('stats', 1)}.children].map(x=>x.querySelector('.hist-detail-open')?1:0).join('')`);
        ok('en el historial, el más reciente viene abierto', await days() === '10000000000', await days());   // 10 días y "Ver más"
        await t.eval(`${IN('stats', 1)}.children[2].firstElementChild.click()`); ok('se abre otro día y se cierra ese', await days() === '00100000000', await days()); await both('al tocar un día siguen abiertas');
        ok('sin volver a animar la lista entera', await t.eval(`[${IN('stats', 0)},${IN('stats', 1)}].every(x=>!x.getAnimations().length)`));
        await t.tap('Ver más (30 anteriores)', '#view-stats button'); ok('"Ver más" suma 10', await days() === '001' + '0'.repeat(18), await days()); await both('con "Ver más" también');
        await t.tap('Editar', '#view-stats button'); await t.tap('Cancelar', '#view-stats button'); await both('al cancelar una edición');
        await t.tap('Editar', '#view-stats button'); await t.eval(`(()=>{const i=document.querySelectorAll('#view-stats .card input')[1];i.value='12';i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await t.tap('Guardar', '#view-stats button');
        ok('la edición se guardó', (await lines(t, 'stats', 1)).includes('× 12, '), (await lines(t, 'stats', 1)).slice(0, 400)); await both('al guardarla');
        await t.tap('Mensual', '#view-stats .period-pill'); await both('al cambiar de período');
        await t.eval(`switchTab('home')`); await t.eval(`switchTab('stats')`); await both('al cambiar de menú');
        ok('y siguen las que mostró "Ver más"', (await days()).length === 21, await days());
        await press(t, 'stats', 1); await press(t, 'stats', 1); ok('al cerrar el historial y abrirlo de nuevo, empieza otra vez: las 10 más nuevas, con la última abierta', await days() === '10000000000' && (await lines(t, 'stats', 1)).endsWith('Ver más (30 anteriores)'), await days());
        await press(t, 'stats', 0); await t.eval(`switchTab('cardio')`); await press(t, 'cardio', 1); await t.eval(`switchTab('stats')`); await t.eval(`switchTab('cardio')`);
        ok('cada una por su lado', !await open(t, 'stats', 0) && await open(t, 'stats', 1) && !await open(t, 'cardio', 0) && await open(t, 'cardio', 1));
        ok('no se anota nada nuevo en el teléfono', await keys() === k0, [k0, await keys()]);
        await t.go(); const all = []; for (const v of ['stats', 'cardio']) { await t.eval(`switchTab('${v}')`); all.push(...await folds(t, v)); }
        ok('al volver a abrir la app, cerradas', all.length === 4 && all.every((x) => x.endsWith('▼ | false | 0')), all);
    }),

    group('Adentro, lo mismo de siempre', async (ok) => {
        const { t } = await phone(workouts(40, 34, 3), cardios(300)); await t.eval(`switchTab('stats')`); await press(t, 'stats', 0);
        const names = await t.eval(`[...${IN('stats', 0)}.children].map(x=>x.querySelector('span').textContent)`), best = await t.eval(`[...${IN('stats', 0)}.children].map(x=>parseFloat(x.querySelectorAll('b')[1].textContent.replace(',','.')))`);
        ok('los 20 récords más altos, de mayor a menor', names.length === 20 && names[0].endsWith('Propio 33') && best.every((x, i) => !i || x <= best[i - 1]), [names, best]);
        ok('con 🏆 los de las últimas dos semanas', names.some((x) => x.startsWith('🏆 ')) && names.some((x) => !x.startsWith('🏆 ')), names);
        await t.eval(`switchTab('cardio')`); await press(t, 'cardio', 1); const rows = () => t.eval(`document.querySelectorAll('#view-cardio .cardio-hist-row').length`);
        ok('en el historial de Cardio, las últimas 10', await rows() === 10 && (await lines(t, 'cardio', 1)).startsWith('Tocá una sesión para corregirla o borrarla.'), await rows());
        await t.tap('Ver todas (300)', '#view-cardio button'); ok('"Ver todas" muestra todas', await rows() === 300 && await open(t, 'cardio', 1), await rows());
        await t.eval(`document.querySelectorAll('#view-cardio .cardio-hist-row')[299].click()`); await t.until(`!!document.querySelector('.fv-card')`);
        await t.eval(`[...document.querySelectorAll('.rpe-btn')][8].click()`); await t.tap('Guardar', '.fv-card button');
        ok('y la más vieja se puede corregir', await t.eval(`state.cardioSessions.length===300&&state.cardioSessions[299].rpe===9`) && await open(t, 'cardio', 1));
        await t.eval(`switchTab('stats');switchTab('cardio')`); ok('al cambiar de menú siguen todas', await rows() === 300, await rows());
        await t.tap('Ver menos', '#view-cardio button'); ok('"Ver menos" vuelve a 10', await rows() === 10, await rows());
        await t.tap('Ver todas (300)', '#view-cardio button'); const every = await rows(); await press(t, 'cardio', 1); await press(t, 'cardio', 1);
        ok('y cerrar el historial también: se abre de nuevo con las últimas 10', every === 300 && await rows() === 10 && (await lines(t, 'cardio', 1)).endsWith('Ver todas (300)'), [every, await rows()]);
    }),

    group('Animación corta, y ninguna con "reducir movimiento"', async (ok) => {
        const { t } = await phone(workouts(6), cardios(6)), run = async (view, n) => { await t.eval(`switchTab('${view}')`); return t.eval(`(()=>{const b=${TITLE(view, n)};b.click();const l=${IN(view, n)}.getAnimations().map(a=>a.effect.getTiming().duration);b.click();return l.join()})()`); };
        const all = async () => [await run('stats', 0), await run('stats', 1), await run('cardio', 0), await run('cardio', 1)].join(' ');
        const day = await t.eval(`(()=>{switchTab('stats');${TITLE('stats', 1)}.click();const l=document.querySelector('.hist-detail-open').getAnimations().map(a=>a.effect.getTiming().duration).join();${TITLE('stats', 1)}.click();return l})()`);
        let got = await all(); ok('igual a la de los días', got === [day, day, day, day].join(' ') && Number(day) <= 300, [day, got]);
        await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        got = await all(); ok('con "reducir movimiento", ninguna', got === '   ', got);
    }),

    group('Cardio: el último deporte ya aparece elegido', async (ok) => {
        const { t } = await phone([], []), look = async (c) => { await t.eval(put([], c)); await t.go(); const s0 = await store(t); await t.eval(`switchTab('cardio')`); return [(await folds(t, 'cardio'))[0].split(' | ▼')[0], await t.eval(PICKED), await t.eval(CLOCK), await store(t) === s0]; };
        const is = async (what, c, want) => { const got = await look(c); ok(what, JSON.stringify(got) === JSON.stringify([...want, true]), got); };
        await is('el de la fecha más reciente, en intensidad media y con el tiempo en cero', [cardio('yoga', 9), cardio('boxing', 2), cardio('running', 5)], ['🥊 Boxeo | Tocá para cambiar', 'boxing|1||0||', '00:00']);
        await is('cargado a mano también cuenta', [cardio('swimming', 1, { manual: true }), cardio('boxing', 2)], ['🏊 Natación | Tocá para cambiar', 'swimming|1||0||', '00:00']);
        await is('con dos el mismo día, el último que se anotó', [cardio('boxing', 1), { ...cardio('padel', 1), id: Date.now() }], ['🎾 Pádel | Tocá para cambiar', 'padel|1||0||', '00:00']);
        const others = [cardio('yoga', 1, { fromRoutine: true }), cardio('running', 2, { plan: { id: 'x', week: 1, day: 1 } }), cardio('cycling', 3, { source: 'gpx' })];
        await is('no cuentan los de una rutina, los del plan de correr ni los importados', [...others, cardio('tennis', 30)], ['🎾 Tenis | Tocá para cambiar', 'tennis|1||0||', '00:00']);
        await is('si solo hay de esos, a elegir', others, ['Seleccionar deporte | 27 deportes', '|1||0||', '']);
        await is('un deporte que la app no conoce tampoco', [cardio('curling', 1), cardio('yoga', 4)], ['🧘 Yoga | Tocá para cambiar', 'yoga|1||0||', '00:00']);
        await is('"Otro", con el nombre que tenía', [cardio('other', 1, { customName: 'Kayak' }), cardio('boxing', 2)], ['➕ Otro | Tocá para cambiar', 'other|1|Kayak|0||', '00:00']);
        ok('y se ve escrito', await t.eval(`document.querySelector('#view-cardio .card-accent input').value`) === 'Kayak');
        const run = { sid: 5, sport: 'rowing', level: 2, running: false, start: 0, timer: 754, other: '' };
        await t.eval(`localStorage.setItem('bm-cardio-run',${JSON.stringify(JSON.stringify(run))})`); await t.go(); await t.eval(`switchTab('cardio')`);
        ok('un cardio en pausa manda: aparece cerrado, con su deporte y su tiempo', (await folds(t, 'cardio'))[0] === '🚣 Remo | Tocá para cambiar | ▼ | false | 0' && await t.eval(CLOCK) === '12:34' && await t.eval('state.cardioLevel') === 2, [await folds(t, 'cardio'), await t.eval(CLOCK)]);
    }),

    group('Cardio: elegir otro', async (ok) => {
        const { t } = await phone([], [cardio('running', 1)]); await t.eval(`switchTab('cardio')`); await place(t, 'cardio', 0, 300); await press(t, 'cardio', 0);
        ok('los 27 deportes, en su orden y con sus íconos', await t.eval(`[...document.querySelectorAll('.sport-card')].map(x=>x.innerText.replace(/\\s+/g,' ')).join()===SPORTS.map(s=>s.icon+' '+s.name).join()&&SPORTS.length===27`));
        ok('con el elegido marcado', await t.eval(`[...document.querySelectorAll('.sport-card.active')].map(x=>x.textContent).join()`) === '🏃Running');
        const seen = () => t.eval(`(()=>{const r=(s)=>document.querySelector(s).getBoundingClientRect(),h=r('.app-header').bottom,f=r('#view-cardio .fold-btn'),c=r('#view-cardio .timer-display'),p=r('.timer-controls'),n=r('.nav-item.mid').top;return[f.top>=h-1,c.top>f.bottom&&c.top-f.bottom<90,p.bottom<=n]})()`);
        for (const [id, title] of [['pilates', '🤸 Pilates'], ['cycling', '🚴 Ciclismo']]) {
            await t.eval(`${sportCard(id)}.scrollIntoView({block:'center'});state.cardioLevel=2;${sportCard(id)}.click()`); await sleep(100); const f = (await folds(t, 'cardio'))[0], s = await seen();
            ok(`${title}: se cierra solo y pasa al título`, f === title + ' | Tocá para cambiar | ▼ | false | 0', f);
            ok('  con el cronómetro a la vista justo debajo, y el foco en el título', s.every(Boolean) && (await where(t, 'cardio', 0)).focus, [s, await where(t, 'cardio', 0)]);
            ok('  en intensidad media y sin empezar nada', await t.eval(PICKED) === id + '|1||0||', await t.eval(PICKED)); await press(t, 'cardio', 0);
        }
        await t.eval(`state.cardioLevel=2;${sportCard('cycling')}.click()`); ok('si toco el que ya estaba, se cierra sin cambiar nada', !await open(t, 'cardio', 0) && await t.eval(PICKED) === 'cycling|2||0||', await t.eval(PICKED));
        await t.eval(`switchTab('home')`); await t.eval(`state.cardioSessions.unshift(${JSON.stringify(cardio('yoga', 0))});switchTab('cardio')`); ok('sigue el que elegí al cambiar de menú, aunque haya una sesión más nueva', (await t.eval(PICKED)).startsWith('cycling'), await t.eval(PICKED));
        await t.eval(`state.cardioTimer=1500;saveCardioRun();renderCardio();stopCardio()`); await t.until(`!!document.querySelector('.fv-card')`); await t.tap('Guardar', '.fv-card button');
        ok('después de guardar una sesión queda ese, con el tiempo en cero', await t.eval(`state.cardioSessions[0].sport`) === 'cycling' && (await folds(t, 'cardio'))[0].startsWith('🚴 Ciclismo') && await t.eval(CLOCK) === '00:00' && (await t.eval(PICKED)).endsWith('|0||'), [await t.eval(PICKED), await t.eval(CLOCK)]);
        await press(t, 'cardio', 0); await t.eval(`${sportCard('other')}.click()`); await t.eval(`(()=>{const i=document.querySelector('#view-cardio .card-accent input');i.value='Kayak';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
        await press(t, 'cardio', 0); await press(t, 'cardio', 0); await press(t, 'cardio', 1);
        ok('"Otro": el nombre no se borra al abrir o cerrar', await t.eval(`document.querySelector('#view-cardio .card-accent input').value+'|'+state.cardioOtherName`) === 'Kayak|Kayak'); ok('sin errores', !t.errors.length, t.errors);
    }),

    group('Cardio: el cronómetro a la vista también en un iPhone chico', async (ok) => {
        // Con la zona de abajo del iPhone, la barra queda más arriba
        const { t } = await phone([], [cardio('yoga', 1)], { width: 375, height: 667, edit: (_, s) => s.replace('--safe-b: env(safe-area-inset-bottom)', '--safe-b: 34px') }); await t.eval(`switchTab('cardio')`);
        for (const [top, what, stays] of [[400, 'abajo: baja lo justo', (m) => m[2] > m[3] - 24], [200, 'al medio: no se mueve', (m) => Math.abs(m[1] - 200) < 2], [-300, 'más arriba de lo que se ve: sube hasta él', (m) => Math.abs(m[1] - m[0] - 8) < 2]]) {
            if (!await open(t, 'cardio', 0)) { await press(t, 'cardio', 0); await drawn(t, 'cardio'); }
            await place(t, 'cardio', 0, top); const at = (await where(t, 'cardio', 0)).top; await t.eval(`${sportCard('running')}.click()`);
            const m = await t.eval(`(()=>{const r=(s)=>document.querySelector(s).getBoundingClientRect();return[r('.app-header').bottom,r('#view-cardio .fold-btn').top,r('.timer-controls').bottom,r('.nav-item.mid').top]})()`);
            ok(`con el título ${what}`, Math.abs(at - top) < 2 && m[1] >= m[0] && m[2] <= m[3] && m[3] < 667 - 34 - 64 && stays(m), [at, m]);
        }
    }),

    group('Con un cardio corriendo', async (ok) => {
        const { t } = await phone([], [cardio('running', 1)]); await t.eval(`switchTab('cardio')`); await t.eval(`document.querySelector('.timer-btn-start').click()`); const start = await t.eval('state.cardioStartTime');
        await press(t, 'cardio', 0); const c0 = await t.eval(CLOCK); await t.until(`(${CLOCK})!=='${c0}'&&(${CLOCK})!=='00:01'`);
        ok('el reloj avanza y el menú sigue abierto', await open(t, 'cardio', 0) && await t.eval(`document.querySelectorAll('.sport-card').length`) === 27);
        await t.eval(`${sportCard('boxing')}.click()`); const run = await t.eval(`JSON.parse(localStorage.getItem('bm-cardio-run'))`);
        ok('cambiar de deporte no reinicia ni frena el tiempo', run.sport === 'boxing' && run.running && run.start === start && await t.eval('state.cardioRunning&&!!state.cardioInterval') && !await open(t, 'cardio', 0), run);
        await t.go(); await t.eval(`switchTab('cardio')`); ok('al volver a abrir la app: cerrado, con ese deporte, y sigue corriendo', (await folds(t, 'cardio'))[0].startsWith('🥊 Boxeo | Tocá para cambiar | ▼') && await t.eval(`state.cardioRunning&&state.cardioStartTime===${start}`) && await t.eval(CLOCK) !== '00:00', await folds(t, 'cardio'));
        await t.eval('pauseCardio()'); const paused = await t.eval(CLOCK); await press(t, 'cardio', 0); await press(t, 'cardio', 0); ok('en pausa, abrir y cerrar no cambia el tiempo', await t.eval(CLOCK) === paused && !await t.eval('state.cardioRunning'), paused);
    }),

    group('Con la app abierta en dos lados', async (ok) => {
        const { p, t: a } = await phone(workouts(12), [cardio('running', 2)]), z = await p.tab(); await visible(z); await z.go();
        const s0 = await store(z); await a.eval(`switchTab('cardio')`); await sleep(400);
        ok('el deporte que aparece solo no cambia nada en la otra', await store(z) === s0 && await z.eval(`state.cardioSport===null&&!_stale`), await z.eval('[state.cardioSport,_stale]'));
        await press(a, 'cardio', 0); await place(a, 'cardio', 0, 100); const y = await a.eval('document.body.scrollTop');
        await z.eval(`state.cardioSessions.unshift(${JSON.stringify(cardio('boxing', 1))});saveCardio()`); await a.until(`state.cardioSessions.length===2&&!_stale`); await a.until(`(${TITLE('cardio', 0)}||{}).innerText?.includes('Boxeo')`, 8000);
        ok('lo que guarda la otra se ve sin cerrar el menú ni mover la pantalla', await open(a, 'cardio', 0) && await a.eval('document.body.scrollTop') === y && (await folds(a, 'cardio'))[1].includes('2 sesiones'), await folds(a, 'cardio'));
        await z.eval(`switchTab('cardio')`); await press(z, 'cardio', 0); await z.eval(`${sportCard('tennis')}.click();startCardio()`); await a.until(`state.cardioRunning&&state.cardioSport==='tennis'`); await a.until(`${TITLE('cardio', 0)}.innerText.includes('Tenis')`, 8000);
        ok('si la otra empieza un cardio, manda ese, y el menú sigue abierto', (await folds(a, 'cardio'))[0].startsWith('🎾 Tenis | Tocá para cambiar | ▲ | true'), await folds(a, 'cardio'));
        await z.eval('pauseCardio()'); await a.until('!state.cardioRunning'); await a.eval(`switchTab('stats')`); await press(a, 'stats', 1); await z.eval(`state.sessions[0].duration=77;saveSessions()`); await a.until(`(${IN('stats', 1)}||{}).innerText?.includes('77min')`, 8000);
        ok('en Stats, el historial tampoco se cierra', await open(a, 'stats', 1) && !await open(a, 'stats', 0), await folds(a, 'stats')); ok('sin errores', !a.errors.length && !z.errors.length, [a.errors, z.errors]);
    }),
]);
await b.close(); end();
