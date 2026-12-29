// El Premium que un coach le da a su alumno: lo pide la app donde el alumno entrena, y no el link por abrirlo. Si lo usa otro
// teléfono, pasa a este solo si el alumno lo toca. Alumnos, códigos y coach inventados.
import { APP, browser, call, makeCoach, makeEnv, ready, sleep, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('el Premium que da el coach');
const ADM = { 'x-admin-secret': 'local-admin' }, lift = (name) => ({ name, kind: 'strength', sets: 2, reps: '8', kg: 50 });
const PLAN = [{ name: 'Día A', exercises: [lift('Sentadilla'), lift('Press de banca')] }, { name: 'Día B', exercises: [lift('Remo con barra')] }];
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const GO = `document.getElementById('al-app-go')`, SHEET = `document.querySelector('.fv-modal')`, IDLE = `await licTurn(async()=>{})`;
const asked = (p) => p.log.filter((x) => x.endsWith('/premium-auto')).length, plan = (t) => t.eval(`licenseInfo()?'Premium':'gratis'`);

// Un coach con accesos en su cupo y un alumno. give: le da uno ({ reset: true }: le habilita otro teléfono) · seat: qué ve el coach
async function scene(given = true) {
    const env = makeEnv(), coach = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN), [s] = coach.shares, id = await coach.t.eval('getCoachId()'), H = { 'x-coach-id': id };
    await call(env, 'POST', '/api/admin/codes', { count: 2, product: 'premium', months: 6, coach_pack: true, coach_code: await coach.t.eval('backupLicenseCode()') }, ADM);
    const give = (body = {}) => call(env, 'POST', `/api/routines/${s.id}/premium`, body, H), path = '/api/shares/' + s.token; if (given) await give();
    return { env, coach, H, ...s, path, url: APP + '?r=' + s.token, give, seat: async () => (await call(env, 'GET', `/api/routines/${s.id}?coach_id=${id}`, undefined, H)).body.routine.seat };
}
const linkOn = async (t, c) => { await t.go(c.url); await t.until(`!!${GO}`); await sleep(500); await t.eval(IDLE); };   // abrir el link, y un rato para que pida lo que quiera pedir
const inApp = (t) => t.until(`state.viewMode!=='alumno'&&document.readyState==='complete'&&!!document.querySelector('#view-routines')`);
const openApp = async (t) => { await t.go(); await t.until('!!_opening'); await t.eval('await _opening;0'); await t.until('!_coachSyncing'); await t.eval(IDLE); await sleep(100); };   // al abrir, la app pregunta a los 0,8 s
// El alumno con la rutina en su app, que ya recibió el Premium desde el link
async function student(c, opts = {}) {
    const { p, t } = await ready(b, { env: c.env, ...opts }, 0); await visible(t); await linkOn(t, c); await t.touch(GO); await inApp(t); await sleep(1100); await t.eval(IDLE); return { p, t };
}
// Pasa una semana en ese teléfono: toca revisar la licencia y la rutina del coach
const week = (t) => t.eval(`{const d=8*864e5;if(read('bm-license'))localStorage.setItem('bm-license-checked',Date.now()-d);state.customRoutines.forEach(r=>{if(r.coach)r.coach.syncedAt=Date.now()-d});saveRoutines()}`);
const windowIs = async (t) => ({ text: await t.text('.fv-modal'), code: await t.eval(`!!document.querySelector('.fv-modal input')`), buttons: await t.eval(`[...document.querySelectorAll('.fv-modal button')].map(x=>x.textContent)`) });
// Lo usa otro teléfono: lo que dice la ventana del link, y la tarjeta de Inicio
const USED = 'Tu Premium está en uso en otro teléfono.', NOTE = 'En el otro deja de funcionar. Tus datos no se tocan.', USE = 'Usarlo en este teléfono', CARD = [USED, '✕', USE, NOTE].join(' | '), OURS = `document.querySelector('#view-home #plan-card')`;
const card = (t) => t.eval(`(()=>{const c=${OURS};return c?[...c.querySelectorAll('p,button')].map((x)=>x.textContent).join(' | '):''})()`), use = async (t) => { await t.touch(`${OURS}.querySelector('.btn')`); await sleep(100); await t.eval(IDLE); await sleep(100); };
const old = async (c, t) => { const r = await call(c.env, 'POST', c.path + '/premium-auto', { deviceId: typeof t === 'string' ? t : await t.eval('getDeviceId()') }); if (r.body.token && typeof t !== 'string') await t.eval(`takeLicense('${r.body.token}')`); return r; };   // una versión anterior se lo lleva sin preguntar
const DATA = `JSON.stringify(Object.keys(localStorage).filter(k=>!/license|bm_plan|bm-tier|sync|push|errors/.test(k)).sort().map(k=>[k,localStorage.getItem(k)]))`;
const clean = (ok, ...t) => ok('sin errores en la página', t.every((x) => !x.errors.length), t.flatMap((x) => x.errors));

await Promise.all([
    group('Un alumno nuevo: abrir el link no pide el Premium, «Entrenar en la app» sí', async (ok) => {
        const c = await scene(), p = await b.phone({ env: c.env }), t = await p.tab();
        await t.go(c.url); await t.until(`!!document.querySelector('.terms-gate .btn-primary')`); await t.eval(`document.querySelector('.terms-gate .btn-primary').click()`); await linkOn(t, c); await visible(t);
        ok('abre el link, dos veces: no pide nada', asked(p) === 0 && await plan(t) === 'gratis' && (await c.seat()).status === 'assigned', [p.log, await c.seat()]);
        await t.touch(GO); await inApp(t); const s = await c.seat();
        ok('lo toca: queda activo en ese teléfono, con un solo pedido', asked(p) === 1 && await plan(t) === 'Premium' && s.status === 'active' && s.moves === 0, [asked(p), s]);
        ok('y la rutina ya está en la app', await t.eval(`state.customRoutines.length===1&&state.customRoutines[0].coach.token==='${c.token}'`));
        await linkOn(t, c); ok('si vuelve al link, el botón abre la app', await t.eval(`${GO}.textContent===t('al_app_open')`)); await t.touch(GO); await inApp(t); ok('sin pedirlo otra vez', asked(p) === 1 && await plan(t) === 'Premium', asked(p));
        clean(ok, t);
    }),

    group('La app en un teléfono y el link abierto en otro navegador, seis semanas', async (ok) => {
        const c = await scene(), a = await student(c), o = await ready(b, { env: c.env }, 0), seen = []; ok('el alumno lo tiene en su app', await plan(a.t) === 'Premium');
        for (let w = 0; w < 6; w++) { await week(o.t); await linkOn(o.t, c); await week(a.t); await openApp(a.t); const s = await c.seat(); seen.push([await plan(a.t), await plan(o.t), s.moves, s.blocked].join()); }
        ok('la app lo conserva todas las semanas y no cuenta ningún cambio de teléfono', seen.every((x) => x === 'Premium,gratis,0,false'), seen);
        ok('el link no lo pidió nunca', asked(o.p) === 0 && asked(a.p) === 1, [asked(o.p), asked(a.p)]); clean(ok, a.t, o.t);
    }),

    group('Quien lo había perdido por abrir el link lo recupera en la app, con un toque', async (ok) => {
        // Como quedó con una versión anterior: lo tiene el otro navegador, y la app ya se quedó sin plan
        const c = await scene(), a = await student(c), o = await ready(b, { env: c.env }, 0); await linkOn(o.t, c); await old(c, o.t); await a.t.eval('await revalidateLicense(true)');
        ok('la app está sin Premium y el otro navegador lo tiene', await plan(a.t) === 'gratis' && await plan(o.t) === 'Premium' && (await c.seat()).moves === 1, await c.seat());
        await openApp(a.t); ok('abre la app, aunque se haya sincronizado recién: le dice dónde está', await card(a.t) === CARD && await plan(a.t) === 'gratis' && (await c.seat()).moves === 1, [await card(a.t), await c.seat()]);
        await use(a.t); ok('lo toca: lo tiene de nuevo, y la tarjeta se va', await plan(a.t) === 'Premium' && await a.t.until(`state.tier==='premium'`) && await card(a.t) === '' && (await c.seat()).moves === 2, [await card(a.t), await c.seat()]); const seen = [];
        for (let w = 0; w < 4; w++) { await week(o.t); await linkOn(o.t, c); await week(a.t); await openApp(a.t); const s = await c.seat(); seen.push([await plan(a.t), await plan(o.t), s.moves, s.blocked].join()); }
        ok('y no lo vuelve a perder en las semanas que siguen', seen.every((x) => x === 'Premium,gratis,2,false'), seen); clean(ok, a.t, o.t);
    }),

    group('Un alumno con la app en dos teléfonos: lo usa el que él toca, y ninguno se lo saca al otro', async (ok) => {
        const c = await scene(), a = await student(c), o = await ready(b, { env: c.env }, 0), seen = []; await visible(o.t); await linkOn(o.t, c); await o.t.touch(GO); await o.t.until(`!!${SHEET}`); const w = await windowIs(o.t);
        ok('en el segundo, el link le dice que está en uso y se lo ofrece', w.text.includes(USED) && w.text.includes(NOTE) && !w.code && w.buttons.join() === USE + ',Cancelar' && await plan(o.t) === 'gratis', w);
        await o.t.tap('Cancelar'); await week(a.t); await openApp(a.t); ok('si cancela no cambia nada', await plan(a.t) === 'Premium' && (await c.seat()).moves === 0 && !(await c.seat()).blocked && await o.t.eval('state.customRoutines.length') === 0, await c.seat());
        await o.t.touch(GO); await o.t.until(`!!${SHEET}`); await o.t.tap(USE); await inApp(o.t); await openApp(o.t);
        ok('lo toca: entra a la app con el Premium y la rutina, y cuenta un cambio', await plan(o.t) === 'Premium' && (await c.seat()).moves === 1 && await o.t.eval('state.customRoutines.length') === 1 && await card(o.t) === '', await c.seat());
        for (let i = 0; i < 6; i++) { await week(a.t); await openApp(a.t); await week(o.t); await openApp(o.t); const s = await c.seat(); seen.push([await plan(a.t), await card(a.t) === CARD ? 'tarjeta' : '', await plan(o.t), await card(o.t), s.moves, s.blocked].join()); }
        ok('seis semanas abriendo los dos: el primero se entera en la misma apertura en que lo pierde, y no cambia nada más', seen.every((x) => x === 'gratis,tarjeta,Premium,,1,false'), seen);
        await use(a.t); await week(o.t); await openApp(o.t); ok('vuelve al primero cuando lo toca ahí', await plan(a.t) === 'Premium' && await card(a.t) === '' && await plan(o.t) === 'gratis' && await card(o.t) === CARD && (await c.seat()).moves === 2, await c.seat()); clean(ok, a.t, o.t);
    }),

    group('La tarjeta de Inicio cuando lo usa otro teléfono', async (ok) => {
        const c = await scene(), a = await student(c), { p, t } = a; await old(c, 'otro-telefono-01'); await t.eval(`state.sessions=[{id:'s1',date:todayStr(),type:'free',exercises:[]}];saveSessions()`); await week(t); await openApp(t);
        await t.eval(`switchTab('routines');switchTab('home')`); ok('sigue al cambiar de pestaña', await card(t) === CARD, await card(t));
        await t.touch(`${OURS}.querySelector('button')`); ok('la ✕ la saca', await card(t) === ''); await t.eval(`await syncCoachRoutines(true);switchTab('routines');switchTab('home')`); ok('y no vuelve en esa apertura, aunque sincronice', await card(t) === '', await card(t));
        await openApp(t); ok('al abrir de nuevo, está', await card(t) === CARD && (await c.seat()).moves === 1, await card(t)); const data = await t.eval(DATA);
        p.net.api = false; await use(t); let w = await windowIs(t); ok('sin señal: le dice que pruebe de nuevo', w.text.includes(await t.eval(`t('sp_no_answer')`)) && w.buttons.join() === 'Reintentar,Cancelar' && await plan(t) === 'gratis' && await card(t) === CARD, w);
        await t.tap('Reintentar'); await sleep(200); w = await windowIs(t); ok('   todas las veces que haga falta', w.buttons.join() === 'Reintentar,Cancelar', w); p.net.api = true; await t.tap('Reintentar'); await t.until('!!licenseInfo()'); await t.eval(IDLE); await sleep(100);
        ok('vuelve la señal: lo tiene, sin tocar nada de lo suyo', await plan(t) === 'Premium' && await card(t) === '' && !(await t.eval(`!!${SHEET}`)) && await t.eval(DATA) === data && (await c.seat()).moves === 2, await c.seat());
        // Lo que puede cambiar mientras tanto
        await old(c, 'otro-telefono-01'); await week(t); await openApp(t); const shown = await card(t); await call(c.env, 'DELETE', `/api/routines/${c.id}/premium?coach_id=${c.H['x-coach-id']}`, undefined, c.H); await use(t); w = await windowIs(t);
        ok('el coach se lo quitó: se lo dice, y la tarjeta se va', shown === CARD && w.text.includes(await t.eval(`t('pln_seat_over')`)) && !w.code && w.buttons.join() === 'Cerrar' && await card(t) === '' && await plan(t) === 'gratis', [shown, w, await card(t)]); clean(ok, t);
    }),

    group('La tarjeta en los tres idiomas, en un teléfono angosto', async (ok) => {
        const c = await scene(), { t } = await student(c); await old(c, 'otro-telefono-01'); await t.cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
        for (const [lang, want] of [['es', CARD], ['en', 'Your Premium is in use on another phone. | ✕ | Use it on this phone | It will stop working on the other one. Your data stays as it is.'], ['pt', 'Seu Premium está em uso em outro celular. | ✕ | Usar neste celular | No outro ele deixa de funcionar. Seus dados não mudam.']]) {
            await t.eval(`localStorage.setItem('bm-lang','${lang}')`); await week(t); await openApp(t); const x = await card(t), fits = await t.eval(`(()=>{const c=${OURS};return !!c&&c.scrollWidth<=c.clientWidth&&[...c.querySelectorAll('p,button')].every(x=>x.scrollWidth<=x.clientWidth&&x.getBoundingClientRect().right<=innerWidth)&&[...c.querySelectorAll('button')].every(x=>x.getBoundingClientRect().height>=40)})()`); ok(lang, x === want && fits, [x, fits]);
        }
        clean(ok, t);
    }),

    group('El tope: tres cambios en 30 días, y después lo pasa el coach', async (ok) => {
        const c = await scene(), a = await student(c), { t } = a, k = c.coach.t; for (const d of ['otro-uno-0001', 'otro-dos-0002', 'otro-tres-0003']) await old(c, d); await week(t); await openApp(t); ok('lo usa otro: preguntar no lo traba', await card(t) === CARD && !(await c.seat()).blocked && (await c.seat()).moves === 3, await c.seat());
        await use(t); const w = await windowIs(t); ok('lo toca y llegó al tope: le dice que hable con su coach', w.text.includes(await t.eval(`t('sp_moved_max')`)) && w.buttons.join() === 'Cerrar' && await plan(t) === 'gratis' && await card(t) === CARD, w);
        await k.eval(`setRoutinesMode('students');switchTab('routines');await openStudentDetail('${c.id}')`); ok('y el coach lo ve en su ficha', (await k.text('#view-routines')).includes(await k.eval(`t('sp_blocked')`)) && (await c.seat()).blocked, await c.seat()); clean(ok, t, k);
    }),

    group('Quien lo tiene solo en el navegador del link no lo pierde al actualizar', async (ok) => {
        const c = await scene(), o = await ready(b, { env: c.env }, 0); await linkOn(o.t, c); await o.t.eval(`await autoPremiumFromSeat('${c.token}')`); const was = await o.t.eval(`parseLicense(read('bm-license')).code`), seen = [];
        for (let w = 0; w < 3; w++) { await week(o.t); await linkOn(o.t, c); await sleep(900); await o.t.eval(IDLE); seen.push(await plan(o.t)); }
        ok('tres semanas después sigue con el mismo', seen.join() === 'Premium,Premium,Premium' && await o.t.eval(`parseLicense(read('bm-license')).code`) === was && (await c.seat()).moves === 0, [seen, await c.seat()]); clean(ok, o.t);
    }),

    group('Un alumno trabado: lo recibe cuando el coach le habilita el cambio', async (ok) => {
        const c = await scene(), a = await student(c); for (const d of ['otro-uno-0001', 'otro-dos-0002', 'otro-tres-0003']) await old(c, d);
        await a.t.eval('await revalidateLicense(true)'); a.p.log.length = 0; await openApp(a.t); for (let i = 0; i < 3; i++) { await a.t.eval(`switchTab('home');switchTab('routines')`); await a.t.until('!_coachSyncing'); }
        ok('trabado: la app pregunta una vez por apertura', await plan(a.t) === 'gratis' && asked(a.p) === 1, [asked(a.p), await c.seat()]);
        const o = await ready(b, { env: c.env }, 0); await visible(o.t); await linkOn(o.t, c); await o.t.touch(GO); await o.t.until(`!!${SHEET}`); await o.t.tap(USE); await o.t.until(`!!${SHEET}&&!${SHEET}.textContent.includes(t('sp_use_here'))`); const w = await windowIs(o.t);
        ok('desde el link se le dice por qué, sin pedirle un código', w.text.includes(await o.t.eval(`t('sp_moved_max')`)) && !w.code && w.buttons.join() === 'Cerrar' && await o.t.eval('state.customRoutines.length') === 0, w);
        // El coach se lo habilita desde la ficha
        const k = c.coach.t; await k.eval(`setRoutinesMode('students');switchTab('routines');await openStudentDetail('${c.id}')`); await k.tap('Pasarlo a su teléfono nuevo'); await k.until(`!!${SHEET}`); await k.until(`!document.querySelector('#view-routines').textContent.includes(t('sp_blocked'))`); const said = await windowIs(k); await sleep(2200);
        ok('al coach se le explica cómo sigue, y el aviso queda hasta que lo cierra', said.text.includes(await k.eval(`t('sp_unblocked')`)) && await k.eval(`!!${SHEET}`), said);
        await linkOn(o.t, c); await openApp(a.t); ok('abre la app, sincronizada hace un rato: ya lo tiene, y el link abierto en otro lado no se lo saca', await plan(a.t) === 'Premium' && await plan(o.t) === 'gratis' && !(await c.seat()).blocked, await c.seat());
        await c.give({ reset: true }); await linkOn(o.t, c); await o.t.touch(GO); await inApp(o.t); ok('en un teléfono nuevo, con el botón del link', await plan(o.t) === 'Premium' && (await c.seat()).moves === 1, await c.seat()); clean(ok, a.t, o.t, k);
    }),

    group('De Safari a la app instalada con el pase: el mismo Premium en las dos', async (ok) => {
        const c = await scene(), a = await student(c, { ua: IPHONE }), x = await a.t.eval(`await (async()=>{const x=await createTransfer();return {id:x.id,key:x.key}})()`), p = await b.phone({ env: c.env, ua: IPHONE }), t = await p.tab();
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'standalone',{get:()=>true})` });
        await t.go(APP + '?xfer=' + x.id + '#xk=' + x.key); await t.until(`!location.search&&document.readyState==='complete'&&!!state.user&&!!licenseInfo()`); await sleep(1100); await t.eval(IDLE);
        ok('la app instalada trae la rutina y el Premium, sin pedirlo', await plan(t) === 'Premium' && asked(p) === 0 && await t.eval('state.customRoutines.length') === 1 && await t.eval('getDeviceId()') === await a.t.eval('getDeviceId()'), asked(p)); const seen = [];
        for (let w = 0; w < 3; w++) { await week(a.t); await linkOn(a.t, c); await sleep(700); await a.t.eval(IDLE); await week(t); await openApp(t); const s = await c.seat(); seen.push([await plan(t), await plan(a.t), s.moves].join()); }
        ok('usando las dos, no cuenta ningún cambio de teléfono', seen.every((y) => y === 'Premium,Premium,0') && asked(a.p) === 1 && asked(p) === 0, [seen, asked(a.p), asked(p)]); clean(ok, a.t, t);
    }),

    group('Sin señal o con el servidor fallando: avisa y deja reintentar, sin la hoja del código', async (ok) => {
        const c = await scene(); let say = null; const { p, t } = await ready(b, { env: c.env, onApi: (r, u) => (u.pathname.endsWith('/premium-auto') ? say : null) }, 0); await visible(t); await linkOn(t, c); const msg = await t.eval(`t('sp_no_answer')`);
        const again = async (what) => { await t.until(`!!${SHEET}&&!${GO}.disabled`); const w = await windowIs(t); ok(what, w.text.includes(msg) && !w.code && w.buttons.join() === 'Reintentar,Cancelar' && await plan(t) === 'gratis' && await t.eval('state.customRoutines.length') === 0, w); };
        p.net.api = false; await t.touch(GO); await again('sin señal'); await t.tap('Reintentar'); await again('reintenta y sigue sin señal'); p.net.api = true;
        for (const [name, answer] of [['un error del servidor', { status: 500, body: { error: 'Internal error' } }], ['demasiados pedidos', { status: 429, body: { error: 'Demasiadas solicitudes' } }], ['una respuesta que no se entiende', { status: 200, body: { ok: true } }], ['se corta en el medio', 'cut']]) { say = answer; await t.tap('Reintentar'); await sleep(150); await again(name); }
        ok('en ningún caso gastó un cambio ni lo dio por activado', (await c.seat()).status === 'assigned', await c.seat());
        say = null; await t.tap('Reintentar'); await inApp(t); ok('vuelve la señal y toca Reintentar: Premium y a la app', await plan(t) === 'Premium' && await t.eval('state.customRoutines.length') === 1 && (await c.seat()).moves === 0, await c.seat());
        // En la app: sin señal no pasa nada, y lo recibe cuando vuelve
        await t.eval(`putLicense(null,[],0)`); p.net.api = false; await openApp(t); ok('la app sin señal: sigue andando, sin avisos', await plan(t) === 'gratis' && !(await t.eval(`!!${SHEET}`)) && await t.eval('state.customRoutines.length') === 1);
        p.net.api = true; await t.eval(`switchTab('routines')`); await t.until('!!licenseInfo()'); ok('vuelve la señal y entra a Rutinas: lo tiene', await plan(t) === 'Premium' && await t.until(`state.tier==='premium'`)); clean(ok, t);
    }),

    group('Un Premium comprado, o la prueba gratis, no se tocan', async (ok) => {
        let c;
        for (const [what, get] of [['comprado', async (t) => { const code = (await call(c.env, 'POST', '/api/admin/codes', { count: 1, product: 'premium', months: 12 }, ADM)).body.codes[0]; await t.eval(`await activateCode('${code}')`); }], ['de prueba', (t) => t.eval(`await startTrialClient('premium')`)]]) {
            c = await scene(); const { p, t } = await ready(b, { env: c.env }, 0); await visible(t); await get(t); const was = await t.eval(`read('bm-license')`);
            await linkOn(t, c); await t.touch(GO); await inApp(t); await sleep(1100); await t.eval(IDLE);
            ok(`${what}: entra a la app con el suyo, y el del coach ni se pide`, !!was && await t.eval(`read('bm-license')`) === was && asked(p) === 0 && (await c.seat()).status === 'assigned' && await t.eval('state.customRoutines.length') === 1, [asked(p), await c.seat()]);
            await old(c, 'otro-telefono-01'); await t.eval(`state.customRoutines.forEach(r=>{r.coach.syncedAt=0});saveRoutines()`); await openApp(t); ok('   y si el del coach lo usa otro teléfono, no le dice nada', await t.eval(`read('bm-license')`) === was && asked(p) === 0 && !(await card(t)).includes(USED) && (await c.seat()).moves === 0, [asked(p), await card(t), await c.seat()]);
            clean(ok, t);
        }
    }),

    group('Si el coach no le dio Premium: la hoja del código, como siempre', async (ok) => {
        const c = await scene(false), { p, t } = await ready(b, { env: c.env }, 0); await visible(t); await linkOn(t, c); await t.touch(GO); await t.until(`!!${SHEET}`); const w = await windowIs(t);
        ok('se le ofrece poner el código', w.code && w.text.includes(await t.eval(`t('al_app_pro')`)) && await plan(t) === 'gratis', w);
        await t.tap('Cancelar'); await c.give(); await t.touch(GO); await inApp(t); ok('si se lo dan con el link ya abierto, alcanza con tocar de nuevo', await plan(t) === 'Premium' && asked(p) === 2, asked(p)); clean(ok, t);
    }),

    group('Con la página abierta, el coach cambia el link o el acceso termina: se lo dice, sin pedirle un código', async (ok) => {
        let say = { status: 403, body: { error: 'Tu acceso a esta rutina terminó', closed: true } }; const c = await scene(), { p, t } = await ready(b, { env: c.env, onApi: (r, u) => (u.pathname.endsWith('/premium-auto') ? say : null) }, 0); await visible(t); await linkOn(t, c);
        const says = async (what, key) => { await t.touch(GO); await t.until(`!!${SHEET}`); const w = await windowIs(t); ok(what, w.text.includes(await t.eval(`t('${key}')`).then((x) => x.replace(/\.$/, ''))) && !w.code && w.buttons.join() === 'Cerrar' && await t.eval('state.customRoutines.length') === 0, w); await t.tap('Cerrar'); };
        await says('el acceso terminó', 'apierr_access_ended'); say = null; const moved = await call(c.env, 'POST', `/api/routines/${c.id}/new-link`, {}, c.H); await says('el link cambió', 'apierr_routine_gone');
        ok('y no gastó nada', moved.status === 200 && (await c.seat()).status === 'assigned', [moved.status, await c.seat()]); clean(ok, t);
    }),

    group('Los textos del coach nombran el botón que ve el alumno, en los tres idiomas', async (ok) => {
        for (const lang of ['es', 'en', 'pt']) {
            const { t } = await ready(b, { env: makeEnv() }, 0, lang), bad = await t.eval(`['sp_assigned','sp_given','sp_unblocked'].filter(k=>!t(k).includes(t('al_app_btn')))`);
            ok(lang, bad.length === 0 && await t.eval(`t('sp_no_answer')!=='sp_no_answer'`), bad);
        }
    })
]);
await b.close();
end();
