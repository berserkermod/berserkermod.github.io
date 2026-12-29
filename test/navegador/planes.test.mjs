// Un plan que está por terminar, o que terminó (A-51): la tarjeta de Inicio, y "Coach activo" en Perfil. La tarjeta nunca dice que terminó un
// plan que sigue, no se amontona con otros avisos y no cambia ninguna licencia. El servidor es el de verdad; los planes, inventados.
import crypto from 'node:crypto';
import { APP, browser, call, makeCoach, makeEnv, ready, sleep, suite, visible } from './banco.mjs';
import { android, subs, playEnv } from './google-play.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('un plan que termina');
const DAY = 864e5, ADM = { 'x-admin-secret': 'local-admin' }, IDLE = `await licTurn(async()=>{})`;
const code = async (env, product = 'premium', months = 1, more) => (await call(env, 'POST', '/api/admin/codes', { count: 1, product, months, ...more }, ADM)).body.codes[0];
const sign = (o) => { const x = Buffer.from(JSON.stringify(o)).toString('base64url'); return x + '.' + crypto.createHmac('sha256', 'local-secret').update(x).digest('base64url'); };

// ── Pasan los días ── En vez de mover el reloj, todas las fechas se corren para atrás, en el servidor y en los teléfonos
async function later(env, phones, days) {
    const ms = days * DAY, back = (v) => new Date(Date.parse(v) - ms).toISOString();
    for (const [k, v] of env.BMOD_KV._m) if (k.startsWith('code:')) { const r = JSON.parse(v); ['expires_at', 'activated_at'].forEach((f) => { if (r[f]) r[f] = back(r[f]); }); if (r.carried) r.carried.at -= ms; env.BMOD_KV._m.set(k, JSON.stringify(r)); }
    const old = (l) => { const p = JSON.parse(Buffer.from(l.split('.')[0], 'base64url')); return sign({ ...p, iat: p.iat - ms, ...(p.exp ? { exp: p.exp - ms } : {}) }); };
    for (const t of [phones].flat()) {
        const [lic, prev, note, at] = JSON.parse(await t.eval(`JSON.stringify(['bm-license','bm_license_prev','bm_plan_note','bm-license-checked'].map(read))`)), n = JSON.parse(note || 'null');
        Object.values(n || {}).forEach((x) => { x.end -= ms; if (x.day) x.day = back(x.day + 'T12:00:00Z').slice(0, 10); });
        const put = { 'bm-license': lic && old(lic), 'bm_license_prev': prev && JSON.stringify(JSON.parse(prev).map(old)), 'bm_plan_note': n && JSON.stringify(n), 'bm-license-checked': at && String(at - ms) };
        await t.eval(`Object.entries(${JSON.stringify(put)}).forEach(([k,v])=>v?localStorage.setItem(k,v):localStorage.removeItem(k))`);
    }
}
// Hasta que al plan del primer teléfono le queden n días (negativo: terminó hace esos días)
const until = async (env, phones, n) => later(env, phones, await [phones].flat()[0].eval(`Math.ceil((licOf(read('bm-license')).end-Date.now())/864e5)`) - n);

// ── La tarjeta ── __seen: todas las que llegaron a verse desde que se abrió, aunque sea un instante
const SEEN = `window.__seen=[];new MutationObserver(()=>{const c=document.getElementById('plan-card'),x=c&&c.querySelector('p').textContent;if(x&&!__seen.includes(x))__seen.push(x)}).observe(document,{childList:true,subtree:true})`;
const card = (t) => t.eval(`(()=>{const c=document.getElementById('plan-card');return c?[...c.querySelectorAll('p,button')].map(x=>x.textContent).filter(x=>x!=='✕').join(' | '):''})()`);
// Abrir la app y esperar a que termine de preguntar
const open = async (t) => { await t.go(); await t.eval(`await (async()=>{if(typeof _opening==='undefined')return new Promise(r=>setTimeout(r,2500));while(!_opening)await new Promise(r=>setTimeout(r,20));await _opening})()`); return card(t); };
const none = async (t) => { const c = await open(t), seen = await t.eval('__seen'); return !c && !seen.length ? '' : [c, seen]; };   // ni un instante
const shut = (t) => t.eval(`document.querySelector('#plan-card button').click()`);
const phone = async (opts = {}, n = 3) => { const env = opts.env || makeEnv(), { p, t } = await ready(b, { ...opts, env }, n, opts.lang); await visible(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: SEEN }); return { env, p, t }; };
const use = async (t, c) => { const r = await t.eval(`await activateCode('${c}')`); if (!r.ok) throw new Error('no se activó: ' + JSON.stringify(r)); };
const ends = (t, lang = 'es-AR') => t.eval(`new Date(licOf(read('bm-license')).end).toLocaleDateString('${lang}',{day:'numeric',month:'long'})`);
const plan = (t) => t.eval(`(licenseInfo()||{}).product||''`);
// Todo lo guardado, menos lo que la tarjeta anota
const ALL = `JSON.stringify(Object.entries(Object.assign({},localStorage)).filter(([k])=>k!=='bm_plan_note').sort())`;
// La hora del teléfono, corrida esos días
const clock = async (t, days) => { const { identifier } = await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const D=Date,ms=${days * DAY};window.Date=class extends D{constructor(...a){if(a.length)super(...a);else super(D.now()+ms)}static now(){return D.now()+ms}}}` }); return () => t.cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }); };
const lift = (name) => ({ name, kind: 'strength', sets: 2, reps: '8', kg: 50 }), DAYS = [{ name: 'Día A', exercises: [lift('Sentadilla'), lift('Press de banca')] }];
const clean = (ok, ...t) => ok('sin errores en la página', t.every((x) => !x.errors.length), t.flatMap((x) => x.errors));

await Promise.all([
    group('Un Premium con código: una tarjeta 5 días antes y una al terminar', async (ok) => {
        const { env, t } = await phone(); await use(t, await code(env));
        ok('con un mes por delante, nada', !await none(t)); await until(env, t, 6); ok('con 6 días, nada', !await none(t));
        await until(env, t, 5); const day = await ends(t), soon = `Tu Premium termina el ${day} | Si no lo renovás, la app sigue funcionando gratis y no se borra nada. Si lo renovás antes, se suman los días que te quedan. | Ver planes`;
        let c = await open(t); ok('con 5, avisa qué día termina', c === soon, c);
        ok('  debajo de "Hoy toca" y antes que la racha', await t.eval(`(()=>{const c=$('plan-card'),y=(x)=>x.getBoundingClientRect().top,all=[...document.querySelectorAll('#view-home .card')];return c.previousElementSibling.textContent.includes(t('home_go_train'))&&all[all.indexOf(c)+1].textContent.includes(t('home_streak_label'))&&y(c)>0})()`));
        ok('  si no la toca, sigue ahí al volver a abrir', await open(t) === soon); const before = await t.eval(ALL); await shut(t);
        ok('  con la ✕ se va', await card(t) === '' && await t.eval(ALL) === before); ok('  y no vuelve, ni al otro día', !await none(t) && (await until(env, t, 4), !await none(t)));
        await until(env, t, 0); c = await open(t); ok('al terminar, avisa que terminó', c === 'Tu Premium terminó | No se borró nada: tus entrenos, rutinas, comidas y fotos siguen guardados. La app sigue gratis, y lo de Premium vuelve cuando lo renueves. | Ver planes' && !await plan(t), c);
        ok('  sus entrenos siguen', await t.eval('state.sessions.length') === 3);
        await later(env, t, 6); ok('  si no la toca, la ve durante 7 días', /^Tu Premium terminó/.test(await open(t))); await later(env, t, 1); ok('  y después se va sola', !await none(t));
        const { env: e2, t: u } = await phone(); await use(u, await code(e2)); await until(e2, u, -40); ok('quien vuelve más de un mes después también se entera', /^Tu Premium terminó/.test(await open(u)), await card(u));
        await shut(u); ok('  y cerrada no vuelve', !await none(u)); await use(u, await code(e2)); ok('si después activa otro, no dice nada', !await none(u)); await until(e2, u, 3); ok('  hasta que a ese le queden pocos días', /^Tu Premium termina el /.test(await open(u)));
        clean(ok, t, u);
    }),

    group('Un código con fecha fija: no promete que los días se suman', async (ok) => {
        const { env, t } = await phone(), day = new Date(Date.now() + 4 * DAY).toISOString(); await use(t, await code(env, 'premium', null, { expires_at: day }));
        const fixed = await t.eval('licenseInfo()&&licenseInfo().fixed'), c = await open(t); ok('termina ese día, sin la frase de los días', fixed === true && c === `Tu Premium termina el ${await ends(t)} | Si no lo renovás, la app sigue funcionando gratis y no se borra nada. | Ver planes`, [fixed, c]);
        clean(ok, t);
    }),

    group('Las pruebas gratis: 2 días antes, y al terminar', async (ok) => {
        for (const [product, soon, over] of [['premium', /^Tu prueba gratis termina el /, /^Tu prueba gratis terminó/], ['coach', /^Tu prueba del plan Coach termina el /, /^Tu prueba del plan Coach terminó/]]) {
            const { env, p, t } = await phone(); await t.eval(`await startTrialClient('${product}')`); await until(env, t, 3); ok(product + ': con 3 días, nada', !await none(t));
            await until(env, t, 2); p.net.api = false; let c = await open(t); ok('  con 2, avisa, también sin conexión', soon.test(c) && c.includes(await ends(t)), c);
            await until(env, t, -1); ok('  terminó y no hay conexión: espera', !await none(t)); p.net.api = true; c = await open(t); ok('  con conexión, lo dice', over.test(c), c);
            await shut(t); ok('  una sola vez', !await none(t)); clean(ok, t);
        }
    }),

    group('Un coach: que "Mis alumnos" se fue tiene su explicación, y con un Premium detrás solo sale esa', async (ok) => {
        const { env, t } = await phone({}, 1), P = await code(env, 'premium', 3); await use(t, P); await use(t, await code(env, 'coach')); await t.eval(IDLE);
        await until(env, t, 5); let c = await open(t); ok('5 días antes', c === `Tu plan Coach termina el ${await ends(t)} | Si no lo renovás, dejás de ver a tus alumnos en la app hasta que lo hagas. No se borra nada: ellos siguen entrenando con su link y sus entrenos se guardan. | Ver planes`, c);
        await until(env, t, 0); c = await open(t); ok('al terminar', c === 'Tu plan Coach terminó | No se borró nada: tus alumnos siguen entrenando con su link y sus entrenos se guardan. Cuando renueves, «Mis alumnos» vuelve tal como estaba. | Ver planes', c);
        ok('  sigue con su Premium, y no dice que terminó', await plan(t) === 'premium' && await t.eval('isPremium()') && (await t.eval('__seen')).every((x) => /Coach/.test(x)), await t.eval('__seen'));
        await t.tap('Ver planes', '#plan-card button'); ok('  "Ver planes" abre los de Coach, y la tarjeta no vuelve', /BERSERKER ?COACH/.test(await t.text('#upgrade-modal')) && await card(t) === '', (await t.text('#upgrade-modal')).slice(0, 60)); ok('  ni al volver a abrir', !await none(t));
        await until(env, t, 5); c = await open(t); ok('cuando a ese Premium le quedan 5 días, avisa por él', /^Tu Premium termina el /.test(c), c); await until(env, t, 0); c = await open(t); ok('  y al terminar', /^Tu Premium terminó/.test(c), c);
        clean(ok, t);
    }),

    group('Renovado en otro teléfono: no avisa, ni antes ni después', async (ok) => {
        // El Coach va en dos aparatos
        for (const [when, n] of [['antes de terminar', 5], ['después', -1]]) {
            const { env, t } = await phone(), { t: u } = await phone({ env }), K = await code(env, 'coach'); await use(t, K); await use(u, K); await until(env, [t, u], 6); await use(u, await code(env, 'coach')); await until(env, [t, u], n);
            const c = await none(t); ok(`Coach, ${when}: ni un instante, y toma la fecha nueva`, !c && await plan(t) === 'coach' && await t.eval('daysLeft(licenseInfo().exp)') > 25, [c, await plan(t), await t.eval('daysLeft((licenseInfo()||{}).exp)')]); clean(ok, t, u);
        }
        {   // Renovado cuando ya había terminado: si no lo había dicho, no lo dice; si lo dijo, la tarjeta se va
            const { env, t } = await phone(), { t: u } = await phone({ env }), { t: v } = await phone({ env }), K = await code(env, 'coach'), K2 = await code(env, 'coach'); await use(u, K); await use(t, K); await until(env, [t, u], -1);
            let c = await open(t); ok('Coach que terminó: lo dice', /^Tu plan Coach terminó/.test(c), c); await use(u, K2); c = await open(t); ok('  lo renueva en el otro: la tarjeta se va, y vuelve el Coach', !c && await plan(t) === 'coach', c); ok('  y no vuelve a salir', !await none(t));
            const Q = await code(env, 'coach'), Q2 = await code(env, 'coach'); await v.eval(`localStorage.setItem('bm-coach-id','otro-panel-0001')`); await u.eval(`localStorage.setItem('bm-coach-id','otro-panel-0001')`); await use(u, Q); await use(v, Q); await until(env, [v, u], -1); await use(u, Q2); c = await none(v);
            ok('  y si abre la app recién después de renovarlo, ni un instante', !c && await plan(v) === 'coach', [c, await plan(v)]); clean(ok, t, u, v);
        }
        // El Premium es de un teléfono: se fue al otro. En este sigue hasta la revisión de siempre
        const { env, t } = await phone(), { t: u } = await phone({ env }), P = await code(env); await use(t, P); await until(env, t, 5); await t.eval(`localStorage.setItem('bm-license-checked',Date.now()-864e5)`); await use(u, P); await use(u, await code(env));
        const KEYS = `JSON.stringify(['bm-license','bm_license_prev','bm-license-checked'].map(read))`, was = await t.eval(KEYS), c = await none(t);
        ok('Premium que pasó a otro teléfono: no avisa, y la pregunta no le saca nada antes de tiempo', !c && await t.eval(KEYS) === was && await plan(t) === 'premium', [c, was, await t.eval(KEYS)]);
        await until(env, [t, u], -1); ok('  al terminar tampoco: sigue en el otro', !await none(t), await t.eval('__seen')); clean(ok, t, u);
    }),

    group('Sin conexión, y con la hora del teléfono mal puesta', async (ok) => {
        const { env, p, t } = await phone(); await use(t, await code(env)); await until(env, t, 3); p.net.api = false; ok('sin conexión no se sabe si lo renovó: espera', !await none(t)); p.net.api = true; ok('  con conexión, avisa', /^Tu Premium termina el /.test(await open(t)));
        await until(env, t, -1); p.net.api = false; const lic = await t.eval(`read('bm-license')`); ok('terminó, sin conexión: espera, y la licencia queda para preguntar', !await none(t) && await t.eval(`read('bm-license')`) === lic); p.net.api = true; ok('  con conexión, avisa', /^Tu Premium terminó/.test(await open(t)));
        // Volver a la app, sin cerrarla
        const { env: e4, t: w } = await phone(); await use(w, await code(e4)); await open(w); await until(e4, w, 0); await w.eval(`document.dispatchEvent(new Event('visibilitychange'))`); await w.until(`!!document.getElementById('plan-card')`); ok('terminó con la app abierta: lo dice al volver', /^Tu Premium terminó/.test(await card(w)));
        const { env: e2, t: u } = await phone(); await use(u, await code(e2)); await until(e2, u, 20); let fix = await clock(u, 40);
        ok('adelantada 40 días, con 20 por delante: no dice que terminó', !await none(u), await u.eval('__seen')); await fix(); ok('  al corregirla, sigue con su Premium y sin aviso', !await none(u) && await plan(u) === 'premium');
        fix = await clock(u, 17); const day = await ends(u), c = await open(u); ok('adelantada 17: si avisa, con la fecha de verdad', !c || c.startsWith(`Tu Premium termina el ${day} |`), c); await fix();
        const { env: e3, t: v } = await phone(); await use(v, await code(e3)); await open(v); await until(e3, v, 2); fix = await clock(v, -40); ok('atrasada 40 días: no se adelanta a decir nada que no es', !/terminó/.test(await open(v)), await card(v)); await until(e3, v, -1); ok('  cuando termina de verdad, lo dice el servidor', /^Tu Premium terminó/.test(await open(v)), await card(v)); await fix();
        clean(ok, t, u, v, w);
    }),

    group('Quién no la ve: de por vida, y quien ya lo tenía vencido antes de esta versión', async (ok) => {
        const { env, t } = await phone(); await use(t, await code(env, 'premium', null)); let bad = []; for (const n of [0, 30, 365, 3000]) { await later(env, t, n); const c = await none(t); if (c) bad.push([n, c]); }
        ok('Premium de por vida: nunca, ni en 9 años', !bad.length && await plan(t) === 'premium' && await t.eval(`read('bm_plan_note')`) === null, [bad, await t.eval(`read('bm_plan_note')`)]);
        const K = await code(env, 'coach'); await use(t, K); await until(env, t, 0); ok('  detrás de un Coach que termina: solo la del Coach', /^Tu plan Coach terminó/.test(await open(t)) && await plan(t) === 'premium'); await shut(t); await later(env, t, 400); ok('  y después, nada más', !await none(t));
        // Un Premium que terminó y no se llegó a contar, y después un Coach: ya no importa
        const { env: e3, t: v } = await phone(); await use(v, await code(e3)); await until(e3, v, -1); await open(v); const said = await card(v); await use(v, await code(e3, 'coach')); await until(e3, v, 0); await open(v); await shut(v); ok('un Premium que terminó antes del Coach no se cuenta después', /^Tu Premium terminó/.test(said) && !await none(v), [said, await v.eval('__seen')]);
        const { env: e2, t: u } = await phone(); await use(u, await code(e2)); await until(e2, u, -3); await u.eval(`localStorage.removeItem('bm_plan_note')`); ok('vencido antes de actualizar la app: no le dice nada', !await none(u)); clean(ok, t, u, v);
    }),

    group('El Premium que da el coach', async (ok) => {
        const env = makeEnv(), coach = await makeCoach(b, env, 'Ana', ['Uno', 'Dos', 'Tres', 'Cuatro'], DAYS), id = await coach.t.eval('getCoachId()'), H = { 'x-coach-id': id };
        await call(env, 'POST', '/api/admin/codes', { count: 5, product: 'premium', months: 1, coach_pack: true, coach_code: await coach.t.eval('backupLicenseCode()') }, ADM);
        const seat = (s, how = 'POST') => call(env, how, `/api/routines/${s.id}/premium`, how === 'POST' ? {} : undefined, H), [one, two, three, four] = coach.shares;
        // El alumno con la rutina en su app. Las 6 horas entre una sincronización y otra pasan solas
        const student = async (s, before) => { const x = await phone({ env }); if (before) await before(x.t); await x.t.eval(`await (async()=>{const s=await apiGetShareByToken('${s.token}');linkCoachRoutine(Object.assign({share_token:'${s.token}'},s.routine),true,s)})()`); await x.t.until('!_coachSyncing'); await x.t.eval(IDLE); return x; };
        const hours = (t) => t.eval(`state.customRoutines.forEach(r=>{if(r.coach)r.coach.syncedAt=1});saveRoutines()`);
        await seat(one); const { p, t } = await student(one); await open(t); ok('le llega solo', await plan(t) === 'premium', p.log); await until(env, t, 5); let c = await open(t);
        ok('5 días antes, dice de quién es y que sigue con su rutina', c === `El Premium que te dio tu coach termina el ${await ends(t)} | Después seguís con su rutina y con la app gratis, y no se borra nada. Si querés seguir con Premium, hablalo con tu coach o activá el tuyo. | Ver planes`, c);
        // Uno que ya lo tenía de antes de esta versión: lo dice la rutina
        await t.eval(`localStorage.removeItem('bm_plan_note')`); await hours(t); c = await open(t); ok('si ya lo tenía antes de actualizar, también lo sabe', /^El Premium que te dio tu coach termina el /.test(c), c); await shut(t);
        await until(env, t, -1); await hours(t); c = await open(t); ok('al terminar', c === 'El Premium que te dio tu coach terminó | No se borró nada: seguís con su rutina, tus entrenos y la app gratis. Si querés seguir con Premium, hablalo con tu coach o activá el tuyo. | Ver planes', c);
        await seat(one, 'DELETE'); await seat(one); ok('el coach le da otro: al abrir entra solo, y no llega a decir que terminó', !await none(t) && await plan(t) === 'premium', [await t.eval('__seen'), await plan(t)]);
        // El coach lo da de baja: tiene su propio aviso
        await until(env, t, 3); await call(env, 'DELETE', `/api/routines/${one.id}`, undefined, H); await hours(t); ok('la baja tiene su aviso, y no se suma este', !await none(t) && /TU COACH/i.test(await t.text('#view-home')) && !await plan(t), [await t.eval('__seen'), await plan(t), await t.eval(`read('bm-coach-gone')`)]);
        await t.eval(`localStorage.removeItem('bm-coach-gone')`); ok('  ni después de cerrarlo', !await none(t)); clean(ok, t);
        // Pagó el suyo y además el coach le dio uno: cuando termina el suyo, sigue con ese
        await seat(two); const { t: u } = await student(two, async (x) => use(x, await code(env))); await until(env, u, 4); await hours(u); ok('con uno suyo y otro esperando: no avisa', !await none(u), await u.eval('__seen')); await until(env, u, -1); ok('  y al terminar el suyo entra el del coach, sin decir nada', !await none(u) && await plan(u) === 'premium', [await u.eval('__seen'), await plan(u)]);
        // El del coach terminó, y después pagó el suyo: detrás ya no hay nada
        await seat(four); const { t: w } = await student(four); await open(w); await until(env, w, -1); await hours(w); c = await open(w); const first = c; await shut(w); await use(w, await code(env)); await hours(w); await open(w); await until(env, w, 4); await hours(w); c = await open(w);
        ok('el del coach terminó, y después pagó el suyo: avisa que termina el suyo', /^El Premium que te dio tu coach terminó/.test(first) && /^Tu Premium termina el /.test(c), [first, c]); await until(env, w, -1); c = await open(w); ok('  y cuando termina', /^Tu Premium terminó/.test(c), c); clean(ok, w);
        // Pagó el suyo y su coach no le dio ninguno
        const { p: q, t: v } = await student(three, async (x) => use(x, await code(env))); await until(env, v, 4); await hours(v); c = await open(v); ok('con uno suyo, y nada del coach: es "Tu Premium"', /^Tu Premium termina el /.test(c), c); await until(env, v, -1); c = await open(v); ok('  también al terminar', /^Tu Premium terminó/.test(c), c);
        q.net.api = false; ok('  y sin conexión no lo repite: su coach pudo darle uno', !await none(v), await v.eval('__seen')); q.net.api = true; await v.eval(`document.dispatchEvent(new Event('visibilitychange'))`); await v.until(`!!document.getElementById('plan-card')`); ok('  al volver con conexión, sí', /^Tu Premium terminó/.test(await card(v))); clean(ok, u, v);
    }),

    group('Ni en el link del alumno ni en medio de un entreno', async (ok) => {
        const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], DAYS), { t } = await phone({ env }); await use(t, await code(env)); await until(env, t, 4); ok('en la app, avisa', /^Tu Premium termina el /.test(await open(t)));
        await t.go(APP + '?r=' + s.token); await t.until(`!!document.getElementById('al-app-go')`); await sleep(2500); await t.eval(IDLE); await t.eval(`await askPlans();renderHome()`); ok('en el link, no', !(await t.eval('__seen')).length && !await card(t), await t.eval('__seen'));
        for (const [name, start, key] of [
            ['la rutina a medio hacer', `switchTab('routines');(()=>{const [k,r]=document.querySelector('#view-routines .rt-set-row').querySelectorAll('input');[[k,'50'],[r,'8']].forEach(([e,x])=>{e.value=x;['input','change'].forEach(n=>e.dispatchEvent(new Event(n,{bubbles:true})))})})()`, 'bm-routine-draft'],
            ['Libre con algo anotado', `state.sessionSets=[{exercise:'Sentadilla',sets:[{kg:50,reps:8}]}]`, 'bm-train-draft'],
            ['el cardio andando', `LIVE['bm-cardio-run'].set({sport:'running',running:true,start:Date.now()-6e4,level:1,sid:'x'})`, 'bm-cardio-run']]) {
            await open(t); await t.eval(`${start};switchTab('home')`); const during = await card(t), live = await t.eval('liveNow().length'); await t.eval(`endLive('${key}',LIVE['${key}'].get().sid);LIVE['${key}'].set(null);switchTab('home')`); ok(`con ${name}, espera; al terminar, vuelve`, live === 1 && !during && /^Tu Premium termina/.test(await card(t)), [live, during, await card(t)]);
        }
        clean(ok, t);
    }),

    group('De los avisos, uno por vez', async (ok) => {
        const { env, t } = await phone(), INSTALL = `document.querySelector('#view-home').innerText.includes(t('inst_btn'))`; await open(t); ok('sin nada que avisar, se ofrece instalar la app', await t.eval(INSTALL)); await use(t, await code(env)); await until(env, t, 4);
        ok('primero el del plan, y no el de instalar', !!await open(t) && !await t.eval(INSTALL)); await shut(t); await t.eval(`switchTab('home')`); ok('  cerrado, vuelve el de instalar', await t.eval(INSTALL)); await t.eval(`editPlans(n=>{delete n.premium.shut})`);
        await t.eval(`localStorage.setItem('bm-coma','{"tell":{"Ana":["2026-12-01"]}}')`); ok('si hay pesos para revisar, va ese y el del plan espera', !await none(t) && await t.eval(`!!document.querySelector('.comma-card')`)); await t.eval(`localStorage.removeItem('bm-coma')`); ok('  contestado, sale el del plan', !!await open(t));
        await t.eval(`localStorage.setItem('bm-coach-gone','{"coach":"Ana","premium":false}')`); ok('si su coach lo dio de baja, va ese', !await none(t)); await t.eval(`localStorage.removeItem('bm-coach-gone')`);
        // Un pago o un código que está por entrar
        await t.eval(`localStorage.setItem('bm-mp-buy',JSON.stringify([{nonce:'compra-de-prueba',product:'premium',months:1,at:Date.now()}]))`); ok('con una compra en camino, no avisa', !await none(t)); await t.eval(`localStorage.removeItem('bm-mp-buy')`); ok('  sin la compra, sí', !!await open(t)); clean(ok, t);
    }),

    group('En la app de Google Play', async (ok) => {
        // Lo que Chrome ofrece ahí adentro: sin compras en la cuenta, o sin contestar (zz-mute)
        const PLAY = `window.getDigitalGoodsService=async()=>({getDetails:async(l)=>l.map(itemId=>({itemId,price:{value:'1000.000000',currency:'ARS'}})),listPurchases:async()=>{if(localStorage.getItem('zz-mute'))await new Promise(()=>{});return JSON.parse(localStorage.getItem('zz-buys')||'[]')}})`;
        const app = async (n) => { const x = await phone({}, n); await x.t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PLAY }); await x.t.eval(`localStorage.setItem('bm-twa','1')`); return x; }, settle = async (t) => { await open(t); await t.until('_noPlay'); await t.eval('await askPlans()'); return card(t); };
        const OUT = /mercado ?pago|\$|navegador|sitio|web\b|p[aá]gina|https?:|tarjeta/i, links = (t) => t.eval(`[...document.querySelectorAll('#plan-card a,#upgrade-modal a')].map(a=>a.href)`), bought = (p) => p.log.filter((l) => /products|checkout/.test(l));
        const { env, p, t } = await app(0); await use(t, await code(env)); await until(env, t, 4); let c = await settle(t); ok('Premium: sin la frase de los días, que con la suscripción de Google no se suman', c === `Tu Premium termina el ${await ends(t)} | Si no lo renovás, la app sigue funcionando gratis y no se borra nada. | Ver planes`, c);
        p.log.length = 0; await t.tap('Ver planes', '#plan-card button'); await sleep(400); let w = await t.text('#upgrade-modal'); ok('  los planes son los de Google, sin nombrar ni enlazar otra forma de pagar', /1 mes/.test(w) && !OUT.test(w.replace(/\$ ?1\.000/g, '')) && !(await links(t)).length && !bought(p).length, [w, await links(t), p.log]);
        const { env: e2, p: q, t: u } = await app(3); await use(u, await code(e2, 'coach')); await until(e2, u, 0); c = await open(u); ok('Coach: el botón es para activar un código', /^Tu plan Coach terminó \| .* \| Activar código$/.test(c) && !OUT.test(c), c); const offer = () => u.eval(`!!document.getElementById('tester-card')`); ok('  y la oferta a los testers espera', !await offer());
        q.log.length = 0; await u.tap('Activar código', '#plan-card button'); await sleep(400); w = await u.text('#upgrade-modal'); ok('  y la ventana tampoco nombra otra forma de pagar', /COACH/.test(w) && !OUT.test(w) && !(await links(u)).length && !bought(q).length, [w, q.log]); await u.eval(`closeUpgradeModal();switchTab('home')`); ok('  cerrada, vuelve la oferta', await offer() && !await card(u));
        // Google Play puede tener una compra de esa cuenta
        const { env: e3, t: v } = await app(0); await use(v, await code(e3)); await until(e3, v, 4); await v.eval(`localStorage.setItem('zz-mute','1')`); ok('si Google Play no contesta, no avisa', !await none(v)); await v.eval(`localStorage.removeItem('zz-mute');localStorage.setItem('zz-buys','[{"itemId":"premium_1m","purchaseToken":"una-compra"}]')`); await open(v); await v.eval('await askPlans()'); ok('con una compra en la cuenta, tampoco', !(await v.eval('__seen')).length && !await v.eval('_noPlay'));
        // Quien puede reclamar el Premium de tester ve esa tarjeta: no tiene sentido ofrecerle planes al lado
        const { env: e4, t: x } = await app(3); await x.eval(`await startTrialClient('premium')`); await until(e4, x, 2); await settle(x); ok('con el Premium de tester para reclamar, va ese', !(await x.eval('__seen')).length && await x.eval(`!!document.getElementById('tester-card')`)); clean(ok, t, u, v, x);
    }),

    group('Una suscripción de Google Play: se renueva sola, así que solo se cuenta si terminó', async (ok) => {
        const env = playEnv(), sku = 'premium_1m', full = async (t) => { await open(t); await t.eval('await _playLine;await askPlans()'); return card(t); };
        const buy = async (tk, left) => { subs[tk] = ['ACTIVE', left]; const x = await android(b, { env }, 0); await x.t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: SEEN }); await x.t.eval(`__play({next:'${tk}'})`); await x.t.eval(`await playBuy('${sku}')`); await x.t.until(`(licenseInfo()||{}).product==='premium_play'`); return x; };
        const { t } = await buy('sigue', 31); await until(env, t, 1); subs.sigue = ['ACTIVE', 1]; ok('le queda un día: no dice que termina', !await full(t) && !(await t.eval('__seen')).length && await plan(t) === 'premium_play');
        await until(env, t, -1); subs.sigue = ['ACTIVE', 30]; ok('Google la renovó: no llega a decir nada, y sigue', !await full(t) && !(await t.eval('__seen')).length && await t.eval('daysLeft((licenseInfo()||{}).exp)') === 30, [await t.eval('__seen'), await plan(t)]);
        // Sin respuesta, o con el pago sin resolver, no terminó
        await until(env, t, -1); subs.sigue = 503; ok('no se pudo confirmar con Google: no dice nada', !await full(t) && !(await t.eval('__seen')).length); subs.sigue = ['ON_HOLD', -1]; ok('en pausa por un pago sin resolver: tampoco', !await full(t) && !(await t.eval('__seen')).length);
        await t.eval(`__play({mute:1})`); subs.sigue = ['EXPIRED', -1]; await open(t); await t.eval(`await Promise.race([askPlans(),new Promise(r=>setTimeout(r,1500))])`); ok('terminó, pero Google Play no contesta qué compras hay: espera', !(await t.eval('__seen')).length, await t.eval('__seen')); await t.eval(`__play({mute:0,buys:[]})`);
        const c = await full(t); ok('terminó: lo dice', /^Tu suscripción a Premium terminó \| No se borró nada: .* si te suscribís de nuevo\. \| Ver planes$/.test(c) && !/mercado ?pago|navegador|sitio|web\b/i.test(c), c); await shut(t); ok('  una sola vez', !await full(t) && !(await t.eval('__seen')).length);
        // Con otra compra en la cuenta, esa se activa sola
        const { t: u } = await buy('una', 31); await until(env, u, -1); subs.una = ['EXPIRED', -1]; subs.otra = ['ACTIVE', 31]; await u.eval(`__play({buys:[['${sku}','otra']]})`); ok('la cuenta tiene otra: entra esa, sin decir nada', !await full(u) && !(await u.eval('__seen')).length && await plan(u) === 'premium_play', [await u.eval('__seen'), await plan(u)]);
        clean(ok, t, u);
    }),

    group('Mostrarla y cerrarla no cambia nada más, y no viaja en la copia', async (ok) => {
        const { env, t } = await phone(); await use(t, await code(env, 'premium', 3)); await use(t, await code(env, 'coach')); await until(env, t, 4); await open(t); const was = await t.eval(ALL); ok('avisa', !!await card(t)); await shut(t); await t.eval(`switchTab('home')`); ok('cerrarla no toca licencias, días ni datos', await t.eval(ALL) === was);
        await until(env, t, 0); await open(t); const over = await t.eval(ALL); await shut(t); ok('tampoco al terminar', await t.eval(ALL) === over); ok('la copia de seguridad no la lleva', !/plan_note/.test(await t.eval(`JSON.stringify(buildBackup())`))); clean(ok, t);
    }),

    group('Las once tarjetas en los tres idiomas y en pantallas chicas', async (ok) => {
        const KINDS = [['coach', 'coach'], ['coach', 'coachtrial'], ['premium', 'trial'], ['premium', 'premium'], ['premium', 'seat'], ['premium', 'play']], texts = {};
        for (const lang of ['es', 'en', 'pt']) for (const width of [320, 412]) {
            const { t } = await phone({ lang, width }), bad = []; await t.eval(`switchTab('home')`); texts[lang] = [];
            for (const [k, kind] of KINDS) for (const over of kind === 'play' ? [true] : [false, true]) {
                const r = await t.eval(`(()=>{const x={end:Date.now()+3*864e5,kind:'x'},was=planNotice;planNotice=()=>({k:'${k}',x,over:${over},lic:{p:{}},key:'pln_${kind}_${over ? 'over' : 'soon'}'});localStorage.setItem('bm_plan_note',JSON.stringify({'${k}':x}));renderHome();planNotice=was;
                    const c=document.getElementById('plan-card'),r=c.getBoundingClientRect(),[close,go]=[...c.querySelectorAll('button')].map(x=>x.getBoundingClientRect());return{text:c.innerText,wide:document.documentElement.scrollWidth>innerWidth||r.right>innerWidth||[...c.querySelectorAll('*')].some(e=>e.getBoundingClientRect().right>r.right+1),close:[close.width,close.height],go:go.height,name:c.querySelector('button').getAttribute('aria-label')}})()`);
                texts[lang].push(r.text); if (r.wide || Math.min(...r.close) < 44 || r.go < 40 || !r.name || /pln_|[{}]|undefined/.test(r.text)) bad.push([kind, over, r]);
            }
            ok(`${lang}, ${width} px: entran, con la ✕ de 44 px`, !bad.length && texts[lang].length === 11, bad.slice(0, 2)); clean(ok, t);
        }
        ok('ninguna quedó sin traducir', ['en', 'pt'].every((l) => texts[l].every((x, i) => x.split('\n').filter((y) => y.length > 3).every((y) => !texts.es[i].split('\n').includes(y)))), texts.pt); ok('la fecha, como se dice en cada idioma', / el \d+ de /.test(texts.es[0]) && / on [A-Z][a-z]+ \d+/.test(texts.en[0]) && / em \d+ de /.test(texts.pt[0]), [texts.es[0], texts.en[0], texts.pt[0]]);
    }),

    group('Perfil le dice "Coach activo" a un coach, con la fecha en el orden del idioma de la app', async (ok) => {
        for (const [lang, on, until1, order] of [['es', 'Coach activo', 'Coach hasta el {d} · quedan 5 días.', 'dd/mm'], ['en', 'Coach active', 'Coach until {d} · 5 days left.', 'm/d'], ['pt', 'Coach ativo', 'Coach até {d} · faltam 5 dias.', 'dd/mm']]) {
            const { env, t } = await phone({ lang, locale: lang === 'en' ? 'es-AR' : 'en-US' }); await use(t, await code(env, 'coach')); await until(env, t, 5); await open(t); await t.eval(`switchTab('profile')`);
            const x = new Date(await t.eval('licenseInfo().exp')), two = (n) => String(n).padStart(2, '0'), d = order === 'm/d' ? `${x.getMonth() + 1}/${x.getDate()}/${x.getFullYear()}` : `${two(x.getDate())}/${two(x.getMonth() + 1)}/${x.getFullYear()}`, w = await t.text('#view-profile');
            ok(`${lang}: ${on}`, w.includes(on) && w.includes(until1.replace('{d}', d)) && / · COACH/.test(w) && !/ · PREMIUM/.test(w), [d, w.match(/.{0,30}Coach.{0,60}/g)]);
        }
        const { env, t } = await phone(); await use(t, await code(env)); await t.eval(`switchTab('profile')`); let w = await t.text('#view-profile'); ok('a quien tiene Premium le sigue diciendo Premium', /Premium activo/.test(w) && /Premium hasta el /.test(w) && / · PREMIUM/.test(w)); await t.eval(`putLicense(null,[],0);await startTrialClient('coach');switchTab('profile')`); w = await t.text('#view-profile'); ok('en la prueba de Coach, los días que quedan', /Coach activo/.test(w) && /te quedan 10 días/.test(w), w.match(/.{0,30}Coach.{0,60}/g)); clean(ok, t);
    })
]);
await b.close();
end();
