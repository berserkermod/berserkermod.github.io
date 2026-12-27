// Perfil → Configuración (las opciones que antes estaban sueltas) y los avisos del teléfono: el recordatorio, el fin del
// descanso y los del coach usan una sola suscripción, y cada uno se prende y se apaga sin tocar a los otros (A-33).
import { APP, browser, makeCoach, makeEnv, PATIENCE, ready, seed, sleep, suite } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('Configuración y avisos');
const PLAN = [{ name: 'Día A', exercises: [{ name: 'Sentadilla', sets: 2, reps: '8', type: 'strength' }] }];

// ── Los avisos del teléfono, imitados ──
// Van en cookies, que siguen al recargar: sub (el número de suscripción que tiene, o nada), perm (el permiso) y ans (lo que
// contesta la persona cuando se lo piden). En window.__did queda lo que sonó, se dijo o se mostró.
const PUSH = `(()=>{
    const get=(k)=>(document.cookie.match(new RegExp('(?:^|; )'+k+'=([^;]*)'))||[])[1]||'',put=(k,v)=>{document.cookie=k+'='+v+';path=/;max-age=9999'};
    const mk=(n)=>{const endpoint='https://fcm.googleapis.com/fcm/send/direccion-inventada-numero-'+n;return{endpoint,toJSON:()=>({endpoint,keys:{p256dh:'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',auth:'tBHItJI5svbpez7KI4CCXg'}}),unsubscribe:async()=>{put('sub','');return true}}};
    const reg={pushManager:{getSubscription:async()=>get('sub')?mk(get('sub')):null,subscribe:async()=>{if(!get('sub')){put('n',Number(get('n')||0)+1);put('sub',get('n'))}return mk(get('sub'))}},showNotification:async()=>{__did.push('notificación')},update:async()=>{}};
    window.__did=[];window.__put=put;window.__sub=()=>get('sub');
    Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(reg),register:async()=>reg,getRegistration:async()=>reg,controller:null,addEventListener(){}}});
    window.PushManager=window.PushManager||function(){};window.Notification=function(){};
    Object.defineProperty(Notification,'permission',{get:()=>get('perm')||'default'});
    Notification.requestPermission=async()=>{const p=get('perm')||'default';if(p==='default')put('perm',get('ans')||'granted');return get('perm')};
})()`;
const addr = (n) => 'https://fcm.googleapis.com/fcm/send/direccion-inventada-numero-' + n;
// Un teléfono que puede recibir avisos. sent: lo que le pidió al servidor sobre avisos, [ruta, cuerpo]. say(url): contestar en lugar del Worker
async function phone(env, { say, link, net, n = 0 } = {}) {
    const sent = [], onApi = (req, u) => { if (!/\/push/.test(u.pathname)) return null; sent.push([u.pathname.replace(/^\/api\/(shares\/[^/]+\/)?/, ''), JSON.parse(req.postData || '{}')]); return say && say(u); };
    const p = await b.phone({ env, onApi, net }), t = await p.tab();
    await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PUSH });
    if (link) { await t.go(APP + '?r=' + link); await t.eval(`localStorage.setItem('bm-lang','es');localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); return { p, t, sent }; }
    await t.go(); await t.eval(seed(n)); await t.go();
    return { p, t, sent };
}
// Las direcciones que tiene el servidor: para el recordatorio y para los avisos del coach
const values = (env) => [...env.NOTIFIER._dos.values()].flatMap((d) => [...d.storage._m.values()]);
const reminders = (env) => { const all = values(env).map((v) => JSON.stringify(v)).filter((s) => /"endpoint":"[^"]+"/.test(s) && !/push_subs|"kind":"rest"|share_token/.test(s)); return all.map((s) => /"endpoint":"([^"]+)"/.exec(s)[1]); };
const ofCoach = (env, id) => { const r = values(env).map((v) => (typeof v === 'string' && v.startsWith('{') ? JSON.parse(v) : v)).find((v) => v && v.id === id && 'share_token' in v); return r ? (r.push_subs || []).map((s) => s.endpoint) : null; };

// La fila de Configuración que dice eso
const row = (txt) => `[...document.querySelectorAll('.cfg-opt')].find(x=>x.querySelector('b').textContent===${JSON.stringify(txt)})`;
const SOUND = 'Sonido al terminar el descanso', REST = 'Avisarme aunque salga de la app', VOICE = 'Voz en el plan de correr', REMIND = 'Avisarme si no entrené';
const isOn = (t, txt) => t.eval(`(${row(txt)}||{getAttribute(){return 'no está'}}).getAttribute('aria-checked')`);
const all = (t) => t.eval(`Object.fromEntries([...document.querySelectorAll('.cfg-opt')].map(x=>[x.querySelector('b').textContent,x.getAttribute('aria-checked')==='true']))`);
const flip = async (t, txt) => { await t.eval(`${row(txt)}.click()`); await t.until(`${row(txt)}.getAttribute('aria-busy')==='false'`); };
const picked = (t) => t.eval(`[...document.querySelectorAll('.cfg-pk')].map(x=>[...x.children].filter(y=>y.getAttribute('aria-pressed')==='true').map(y=>y.textContent).join())`);
const open = async (t) => { await t.eval(`switchTab('profile');document.querySelector('.cfg-go').click()`); await sleep(150); };
const flashed = (t) => t.text('body');
const saved = (t, k) => t.eval(`localStorage.getItem('${k}')`);

await Promise.all([
    group('Perfil y Configuración: qué hay en cada una y cómo se va y se vuelve', async (ok) => {
        const { t } = await phone(makeEnv(), { n: 4 });
        await t.eval(`switchTab('profile')`);
        ok('la fila está justo debajo del nombre', await t.eval(`document.querySelector('#view-profile').children[1].matches('.cfg-go')&&document.querySelector('.cfg-go').innerText.includes('Configuración')`));
        const prof = await t.text('#view-profile');
        const stay = ['TU PLAN NUTRICIONAL', 'DATOS PERSONALES', 'TU PLAN DE ENTRENAMIENTO', 'BIBLIOTECA', 'Exportar Datos', 'Importar Datos', 'BMOD'], gone = ['LANGUAGE', 'English', 'Oscuro', 'libras', 'Smartwatch', 'Resetear', 'a las 18 h'];
        const missing = await t.eval(`(()=>{const v=document.querySelector('#view-profile'),s=(v.innerText+[...v.querySelectorAll('input')].map(x=>x.placeholder).join()).toUpperCase();return ${JSON.stringify(stay)}.filter(x=>!s.includes(x.toUpperCase()))})()`);
        ok('en Perfil siguen el plan, los datos, la biblioteca, el código y la copia', missing.length === 0, missing);
        ok('y ya no están las que se mudaron', gone.every((x) => !prof.toUpperCase().includes(x.toUpperCase())), gone.filter((x) => prof.toUpperCase().includes(x.toUpperCase())));
        ok('ni el modo desarrollador', !prof.toUpperCase().includes(await t.eval(`t('prof_devmode').toUpperCase()`)));

        await t.eval(`document.body.scrollTop=400;document.querySelector('.cfg-go').click()`); await sleep(200);
        ok('se abre arriba, con su título', await t.eval(`document.body.scrollTop===0&&document.querySelector('.cfg-title').textContent==='Configuración'`));
        const heads = await t.eval(`[...document.querySelectorAll('.cfg-h')].map(x=>x.textContent)`);
        ok('las secciones, en orden', heads.join() === 'Entrenamiento,Recordatorio diario,Apariencia y unidades,Dispositivos,Zona de cuidado', heads);
        ok('la barra sigue visible', await t.eval(`document.querySelector('.bottom-nav').getBoundingClientRect().height>40`));
        ok('dice que el sonido también es el pitido del plan de correr', (await t.eval(`${row(SOUND)}.innerText`)).includes('plan de correr'));
        await t.eval(`document.querySelector('.cfg-back').click()`);
        ok('"‹ Perfil" vuelve a Perfil', await t.eval(`state.tab==='profile'&&!!document.querySelector('.cfg-go')&&!document.querySelector('.cfg-title')`));
        await open(t); const one = await t.eval(`handleBack()&&state.tab==='profile'&&!!document.querySelector('.cfg-go')`), two = await t.eval(`handleBack()&&state.tab==='home'`);
        ok('"atrás" vuelve a Perfil, y otra vez, a Inicio', one && two, [one, two]);
        await open(t); await t.eval(`switchTab('home');switchTab('profile')`);
        ok('al volver a Perfil desde otra pantalla abre Perfil, no Configuración', await t.eval(`!!document.querySelector('.cfg-go')`));
        await open(t); await t.eval(`document.body.scrollTop=300;switchTab('profile')`);
        ok('tocar Perfil estando en Configuración vuelve a Perfil, arriba', await t.eval(`!!document.querySelector('.cfg-go')&&document.body.scrollTop===0`));
        await open(t); await t.eval(`[...document.querySelectorAll('#view-profile button')].pop().click()`);
        ok('Resetear está al final y abre la ventana de siempre', await t.until(`!!document.querySelector('.fv-modal .btn-danger')&&!!state.user`), await t.text('.fv-modal'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cada opción muestra lo que estaba guardado y hace lo de siempre', async (ok) => {
        const { t } = await phone(makeEnv(), { n: 3 });
        await open(t);
        let s = await all(t);
        ok('de fábrica: sonido y voz prendidos, avisos apagados', s[SOUND] && s[VOICE] && !s[REST] && !s[REMIND], s);
        ok('idioma, tema y unidad de hoy', (await picked(t)).join() === 'Español,Oscuro,kg', await picked(t));
        // Como lo deja guardado la versión anterior
        await t.eval(`Object.entries({'bm-rest-sound':'0','bm-run-voice':'0','bm-rest-push':'1','bm-push-on':'1','bm-theme':'light'}).forEach(([k,v])=>localStorage.setItem(k,v));__put('perm','granted');__put('sub','1')`);
        await t.go(); await open(t); s = await all(t);
        ok('lo elegido antes sigue igual', !s[SOUND] && !s[VOICE] && s[REST] && s[REMIND] && (await picked(t)).join() === 'Español,Claro,kg', [s, await picked(t)]);

        // El sonido: el pitido del descanso y el del plan de correr
        const sounds = async () => { await t.eval(`__did.length=0;window.speechSynthesis.speak=()=>__did.push('voz');restBeep=()=>__did.push('pitido');restAlert();rpCue(['jog',60])`); return (await t.eval('__did')).filter((x) => x !== 'notificación').join(); };
        ok('apagados, no suena ni habla', await sounds() === '', await t.eval('__did'));
        await flip(t, SOUND); ok('sonido: se prende, con la misma clave', await saved(t, 'bm-rest-sound') === '1' && await isOn(t, SOUND) === 'true');
        ok('pita al terminar el descanso y en el plan de correr', await sounds() === 'pitido,pitido', await t.eval('__did'));
        await flip(t, VOICE); ok('voz: se prende, y habla en el plan de correr', await saved(t, 'bm-run-voice') === '1' && await sounds() === 'pitido,pitido,voz', await t.eval('__did'));
        await flip(t, VOICE); await flip(t, SOUND);
        ok('y se vuelven a apagar', await saved(t, 'bm-run-voice') === '0' && await saved(t, 'bm-rest-sound') === '0' && await sounds() === '', await t.eval('__did'));
        // La voz se sigue pudiendo cambiar adentro del plan
        await t.eval(`state.rg={sid:1,planId:'5k',week:1,day:1,segs:[['jog',60]],total:60,start:Date.now(),pausedAt:0,pausedMs:0,lastIdx:0};openRunGuidedView();document.querySelector('.rg-voice').click()`);
        ok('la voz también se cambia dentro del plan', await saved(t, 'bm-run-voice') === '1' && (await t.text('.rg-voice')).includes('🔊'), await t.text('.rg-voice'));
        await t.eval(`state.rg=null;localStorage.removeItem('bm-run-guided')`); await t.go(); await open(t);
        ok('y Configuración lo muestra', await isOn(t, VOICE) === 'true');

        // Tema, unidad e idioma
        const pick = (txt) => t.eval(`[...document.querySelectorAll('.cfg-pk button')].find(x=>x.textContent===${JSON.stringify(txt)}).click()`);
        await pick('Oscuro');
        ok('tema: cambia en el momento', await t.eval(`document.documentElement.dataset.theme`) === 'dark' && await saved(t, 'bm-theme') === 'dark' && (await picked(t))[1] === 'Oscuro');
        const kg = await t.eval(`state.sessions[0].exercises[0].sets[0].kg`); await pick('lb');
        const lb = await t.eval(`state.sessions[0].exercises[0].sets[0]`); await pick('kg'); const back = await t.eval(`state.sessions[0].exercises[0].sets[0].kg`);
        ok('unidad: convierte lo anotado y, al volver, queda como estaba', lb.kg > kg * 2 && back === kg && await saved(t, 'bm-unit') === 'kg' && (await picked(t))[2] === 'kg', [kg, lb, back]);
        // La página vieja ya dice "en" antes de recargarse: se marca, y se espera a la que no tiene la marca
        await t.eval('document.body.scrollTop=300;window.vieja=1'); await pick('English'); const there = await t.until(`!window.vieja&&typeof handleBack==='function'&&document.readyState==='complete'&&state.lang==='en'&&state.settings&&Math.abs(document.body.scrollTop-300)<2`);
        ok('idioma: queda en el mismo lugar de Configuración, ya en inglés', there && (await picked(t))[0] === 'English' && await t.eval(`document.querySelector('.cfg-title').textContent`) === 'Settings' && await saved(t, 'bm-lang') === 'en');
        ok('y desde ahí "atrás" lleva a Perfil', await t.eval(`handleBack()&&state.tab==='profile'&&!state.settings`)); await open(t); await t.go(); ok('la próxima vez abre en Inicio, como siempre', await t.eval('state.tab') === 'home');
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-33: cada aviso se prende y se apaga sin tocar a los otros', async (ok) => {
        const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN);
        const { t, sent } = await phone(env, { n: 2 });
        const coach = (on) => t.eval(`await setCoachPush('${s.token}',${on})`), coachOn = () => t.eval(`coachPushOn('${s.token}')`);
        const three = async () => [await isOn(t, REMIND), await isOn(t, REST), String(await coachOn())].join();
        await open(t); await flip(t, REST); await flip(t, REMIND); await coach(true);
        ok('los tres prendidos, con la misma dirección', await three() === 'true,true,true' && reminders(env).join() === addr(1) && ofCoach(env, s.id).join() === addr(1), [await three(), reminders(env), ofCoach(env, s.id)]);

        await flip(t, REMIND);
        ok('apago el recordatorio: el servidor lo saca', reminders(env).length === 0 && await saved(t, 'bm-push-on') === null, reminders(env));
        ok('y los otros dos siguen, con la misma dirección', await three() === 'false,true,true' && await t.eval('__sub()') === '1' && ofCoach(env, s.id).join() === addr(1), [await three(), ofCoach(env, s.id)]);
        // El del descanso, de verdad: con la app en segundo plano se lo pide al servidor
        const rest = async () => { sent.length = 0; await t.eval(`startRestTimer(60);restPushSchedule()`); await sleep(250); const x = sent.map(([r, q]) => [r, (q.subscription || {}).endpoint, !!q.cancel].join(' ')); await t.eval(`stopRestTimer()`); await sleep(150); return x.join(); };
        ok('el del descanso sale a esa dirección', await rest() === 'push/rest ' + addr(1) + ' false', sent);

        await flip(t, REMIND); await flip(t, REST);
        ok('apago el del descanso: los otros dos siguen', await three() === 'true,false,true' && reminders(env).join() === addr(1) && await rest() === '', [await three(), reminders(env), sent]);
        await flip(t, REST); await coach(false);
        ok('apago el del coach: los otros dos siguen', await three() === 'true,true,false' && ofCoach(env, s.id).length === 0 && reminders(env).join() === addr(1) && (await rest()).startsWith('push/rest'), [await three(), ofCoach(env, s.id)]);
        await t.go(); await open(t); await sleep(1700);
        ok('al volver a abrir la app, todo igual', await three() === 'true,true,false', await three());
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Los interruptores muestran el estado real', async (ok) => {
        const env = makeEnv(), net = { on: true }; let full = false;
        const { t } = await phone(env, { net, say: (u) => (full && u.pathname === '/api/push/subscribe' ? { status: 409, body: { error: 'Cupo de recordatorios completo' } } : null) });
        await open(t); await t.eval(`__put('ans','denied')`);
        for (const [txt, k] of [[REMIND, 'bm-push-on'], [REST, 'bm-rest-push']]) {
            await t.eval(`__put('perm','')`); await flip(t, txt);
            ok(txt + ': si rechazo el permiso queda apagado, con el aviso de siempre', await isOn(t, txt) === 'false' && await saved(t, k) === null && (await flashed(t)).includes('Bloqueaste las notificaciones'), [await isOn(t, txt), await saved(t, k)]);
        }
        await t.eval(`__put('perm','granted')`); await flip(t, REST); full = true; await flip(t, REMIND);
        ok('sin cupo: el recordatorio queda apagado, lo dice, y el del descanso sigue', await isOn(t, REMIND) === 'false' && await isOn(t, REST) === 'true' && (await flashed(t)).includes('completos por ahora') && await t.eval('__sub()') === '1');
        full = false; await flip(t, REMIND); net.on = false; await flip(t, REMIND);
        ok('sin internet no se puede apagar: sigue prendido y lo dice', await isOn(t, REMIND) === 'true' && await saved(t, 'bm-push-on') === '1' && (await flashed(t)).includes('No se pudo desactivar'), await isOn(t, REMIND));
        net.on = true; await flip(t, REMIND); ok('con internet, se apaga', await isOn(t, REMIND) === 'false' && reminders(env).length === 0);

        // Los bloqueó desde los ajustes del teléfono: al volver a la app se ve
        await flip(t, REMIND); await t.eval(`__put('perm','denied');document.dispatchEvent(new Event('visibilitychange'))`); await sleep(200);
        ok('bloqueados desde los ajustes del teléfono: los dos se ven apagados', await isOn(t, REMIND) === 'false' && await isOn(t, REST) === 'false');
        await t.eval(`__put('perm','granted');document.dispatchEvent(new Event('visibilitychange'))`); await sleep(200);
        ok('y permitidos de nuevo, prendidos', await isOn(t, REMIND) === 'true' && await isOn(t, REST) === 'true');
        // Dos toques seguidos con el servidor lento: cuenta uno
        await t.eval(`{const f=fetch;window.fetch=(...a)=>new Promise(r=>setTimeout(r,300)).then(()=>f(...a))};${row(REMIND)}.click();${row(REMIND)}.click()`);
        ok('mientras espera al servidor, se nota', await t.eval(`${row(REMIND)}.getAttribute('aria-busy')`) === 'true'); await sleep(900);
        ok('dos toques seguidos cuentan como uno', await isOn(t, REMIND) === 'false' && await saved(t, 'bm-push-on') === null, await isOn(t, REMIND));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-33: a quien ya le pasó', async (ok) => {
        const env = makeEnv(), { shares: [a, c, x] } = await makeCoach(b, env, 'Ana', ['Uno', 'Dos', 'Tres'], PLAN);
        // Un teléfono con la versión de antes. La página que lo prepara no anota nada: lo hace a los 1,5 s de abrir, y con la PC cargada se adelantaba
        const old = (keys, sub, perm = 'granted') => `relinkCoachPush=async()=>{};localStorage.removeItem('bm-coach-ep');Object.entries(${JSON.stringify(keys)}).forEach(([k,v])=>localStorage.setItem(k,v));__put('perm','${perm}');__put('sub','${sub}')`;
        const noted = (t) => t.until(`!!localStorage.getItem('bm-coach-ep')`);   // ya revisó los avisos del coach
        const flag = (k) => 'bm-coach-push-' + k.token, linkApp = (k) => `await (async()=>{const s=await apiGetShareByToken('${k.token}');linkCoachRoutine(Object.assign({share_token:'${k.token}'},s.routine),true,s)})()`;
        const button = (t) => t.eval(`switchTab('routines');[...document.querySelectorAll('#view-routines button')].some(x=>x.textContent.includes('Activar avisos de tu coach'))`);

        // Apagó el recordatorio con la versión de antes: no quedó suscripción, y los otros figuraban prendidos
        let { t, sent } = await phone(env, { n: 1 }); await t.eval(linkApp(a)); await t.eval(old({ [flag(a)]: '1', 'bm-rest-push': '1' }, '')); await t.go();
        await t.eval(`switchTab('routines')`); await sleep(1800);
        ok('sin suscripción: el del descanso se ve apagado y vuelve el botón para activar los del coach', await button(t) && (await open(t), await isOn(t, REST)) === 'false');
        ok('y no se anota nada solo', sent.length === 0 && ofCoach(env, a.id).length === 0, sent);
        await flip(t, REMIND); ok('prender el recordatorio no prende los otros dos', await isOn(t, REMIND) === 'true' && await isOn(t, REST) === 'false' && await button(t), [await all(t)]);
        await t.go(); await sleep(1800); ok('tampoco al abrir de nuevo', ofCoach(env, a.id).length === 0 && await button(t), sent);
        await t.tap('Activar avisos de tu coach'); await t.until(`coachPushOn('${a.token}')`); ok('con el botón se activan', ofCoach(env, a.id).join() === addr(1) && !await button(t), ofCoach(env, a.id));

        // Lo volvió a prender: hay suscripción, pero el coach tiene la dirección de antes. c figura prendido; x lo apagó
        await fetchPush(env, c, addr(77)); ({ t, sent } = await phone(env, { n: 1 })); await t.eval(linkApp(c)); await t.eval(linkApp(x)); await t.eval(old({ [flag(c)]: '1', 'bm-push-on': '1' }, '5')); await t.go(); await noted(t);
        const did = sent.filter(([r]) => r === 'push');
        ok('se anota la dirección de ahora, solo con el coach que figuraba prendido', did.length === 1 && ofCoach(env, c.id)[0] === addr(5) && ofCoach(env, x.id).length === 0, [did.length, ofCoach(env, c.id), ofCoach(env, x.id)]);
        ok('y sigue figurando prendido; el que lo apagó, apagado', await t.eval(`coachPushOn('${c.token}')&&!coachPushOn('${x.token}')`));
        sent.length = 0; await t.go(); await sleep(1900); ok('una sola vez: al abrir de nuevo no se repite', sent.filter(([r]) => r === 'push').length === 0, sent);
        await t.eval(`await setCoachPush('${c.token}',false)`); await t.go(); await sleep(1900);
        ok('si después los apaga, no se prenden solos', ofCoach(env, c.id).every((e) => e !== addr(5)) && !await t.eval(`coachPushOn('${c.token}')`), ofCoach(env, c.id));

        // Sin permiso, o sin internet al abrir
        ({ t, sent } = await phone(env, { n: 1 })); await t.eval(old({ [flag(a)]: '1' }, '6', 'denied')); await t.go(); await noted(t);
        ok('con las notificaciones bloqueadas no se anota nada', sent.length === 0 && !await t.eval(`coachPushOn('${a.token}')`), sent);
        const net = { on: true }; ({ t, sent } = await phone(env, { n: 1, net })); await t.eval(old({ [flag(x)]: '1' }, '8')); net.api = false; await t.go(); await sleep(1900);
        const before = ofCoach(env, x.id).length; net.api = true; await t.go(); await noted(t);
        ok('si al abrir no hay servidor, se anota la próxima vez', before === 0 && ofCoach(env, x.id).join() === addr(8), [before, ofCoach(env, x.id)]);

        // Los apaga justo mientras se está anotando el otro: ese no se vuelve a prender
        const lock = []; let hold = null; ({ t, sent } = await phone(env, { n: 1, say: async (u) => { if (hold && /shares/.test(u.pathname)) { lock.push(u.pathname); await hold; } return null; } }));
        await t.eval(old({ [flag(a)]: '1', [flag(c)]: '1' }, '9')); let free; hold = new Promise((r) => { free = r; }); await t.go(); for (const until = Date.now() + PATIENCE; !lock.length && Date.now() < until;) await sleep(50);
        const first = lock[0].includes(a.token) ? a : c, other = first === a ? c : a; await t.eval(`localStorage.removeItem('${flag(other)}')`); hold = null; free(); await noted(t);
        ok('si apaga uno mientras se anota el otro, queda apagado', lock.length === 1 && ofCoach(env, first.id).includes(addr(9)) && !ofCoach(env, other.id).includes(addr(9)), [lock.length, ofCoach(env, first.id), ofCoach(env, other.id)]);

        // Una copia de otro teléfono dice que estaban prendidos, pero acá nunca se activaron
        ({ t, sent } = await phone(env, { n: 1 })); await t.eval(old({}, '8')); await t.go(); await noted(t);
        await t.eval(`localStorage.setItem('${flag(a)}','1')`); await t.go(); await sleep(1900);
        ok('un "prendido" que vino en una copia no cuenta', !await t.eval(`coachPushOn('${a.token}')`) && !ofCoach(env, a.id).includes(addr(8)));
        ok('la marca es de este teléfono: no va en la copia', await t.eval(`BACKUP_EXCLUDE.includes('bm-coach-ep')&&!!localStorage.getItem('bm-coach-ep')&&!('bm-coach-ep' in buildBackup().data)`));

        // El link del alumno, sin la app
        ({ t, sent } = await phone(env, { link: x.token })); await t.eval(old({ [flag(x)]: '1' }, '')); await t.go(APP + '?r=' + x.token); await t.until(`!!document.getElementById('al-push-card')`);
        await t.until(`document.getElementById('al-push-card').innerText.includes('Activá los avisos')`);
        ok('en el link también se ve el estado real', (await t.text('#al-push-card')).includes('Activar avisos'), await t.text('#al-push-card'));
        await t.eval(`document.querySelector('#al-push-card button').click()`); await t.until(`document.getElementById('al-push-card').innerText.includes('Desactivar')`);
        ok('y desde ahí se activan', ofCoach(env, x.id)[0] === addr(1) && (await t.text('#al-push-card')).includes('✓ Avisos activados'), [ofCoach(env, x.id), await t.text('#al-push-card')]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('A-41: apagar los avisos del coach cuando el servidor no contesta', async (ok) => {
        const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Uno'], PLAN), net = { on: true }; let down = 0;
        const { t, sent } = await phone(env, { link: s.token, net, say: () => (down ? { status: down, body: { error: 'x' } } : null) });
        const card = () => t.text('#al-push-card'), tap = async (until) => { await t.eval(`document.querySelector('#al-push-card button').click()`); return t.until(until, 15000); };
        const says = (txt) => `document.body.innerText.includes(${JSON.stringify(txt)})`, inCard = (txt) => `document.getElementById('al-push-card').innerText.includes(${JSON.stringify(txt)})`;
        const WORDS = { es: ['Desactivar avisos', 'Activar avisos', 'No se pudo desactivar. Probá de nuevo con internet.', 'Avisos desactivados'], en: ['Turn off notifications', 'Turn on notifications', "Couldn't disable. Try again with internet.", 'Notifications off'], pt: ['Desativar avisos', 'Ativar avisos', 'Não foi possível desativar. Tente de novo com internet.', 'Avisos desativados'] };
        for (const [lang, [off, on, fail, done]] of Object.entries(WORDS)) {
            await t.eval(`localStorage.setItem('bm-lang','${lang}')`); await t.go(APP + '?r=' + s.token); await t.until(`!!document.getElementById('al-push-card')`);
            await tap(inCard(off)); net.api = false; const told = await tap(says(fail)); await sleep(150);
            const still = told && (await card()).includes(off) && await t.eval(`coachPushOn('${s.token}')`) && !await t.eval(says(done)) && ofCoach(env, s.id).join() === addr(1);
            ok(lang + ': sin internet siguen prendidos, y lo dice', still, [told, await card(), ofCoach(env, s.id)]); if (!still) return;
            net.api = true; const out = await tap(says(done)); await t.until(inCard(on), 15000);
            ok(lang + ': con internet se apagan, también en el servidor', out && !(await card()).includes(off) && !await t.eval(`coachPushOn('${s.token}')`) && ofCoach(env, s.id).length === 0, [out, await card(), ofCoach(env, s.id)]);
        }
        const FAIL = WORDS.pt[2], [OFF, ON] = WORDS.pt;
        await tap(inCard(OFF)); await t.go(APP + '?r=' + s.token); await t.until(inCard(OFF)); down = 503; await tap(says(FAIL)); await sleep(150);
        ok('si el servidor contesta con un error, tampoco', (await card()).includes(OFF) && ofCoach(env, s.id).join() === addr(1) && sent.at(-1)[1].off === true, [await card(), ofCoach(env, s.id)]);
        await t.go(APP + '?r=' + s.token); await t.until(inCard(OFF)); ok('y al volver a abrir el link siguen prendidos', (await card()).includes(OFF), await card());
        down = 404; await tap(inCard(ON)); ok('si esa rutina ya no existe, se apagan', !await t.eval(`coachPushOn('${s.token}')`) && !await t.eval(says(FAIL)), await card());
        down = 0; await t.eval(`await setCoachPush('${s.token}',true)`); await t.eval(`__put('sub','')`); net.api = false; await t.eval(`renderAlumnoView()`);
        ok('si este teléfono ya no recibe avisos, se apagan aunque no haya internet', await t.eval(`await setCoachPush('${s.token}',false)`) === true && await saved(t, 'bm-coach-push-' + s.token) === null);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Donde no se puede: iPhone sin instalar y navegador sin avisos', async (ok) => {
        const NONE = `delete window.PushManager;Object.defineProperty(window,'PushManager',{configurable:true,value:undefined});delete window.PushManager;`;
        for (const [who, ua, says] of [['iPhone sin instalar', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'Agregar a inicio'], ['navegador sin avisos', undefined, 'no permite notificaciones']]) {
            const p = await b.phone({ env: makeEnv(), ua }), t = await p.tab();
            await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: NONE }); await t.go(); await t.eval(seed(1)); await t.go(); await open(t);
            const cards = await t.eval(`[...document.querySelectorAll('.cfg-h')].map(x=>[x.textContent,x.parentNode.innerText])`), remind = cards.find(([h]) => h === 'Recordatorio diario');
            if (ua) ok(who + ': en vez del interruptor dice cómo instalarla', !!remind && remind[1].includes('Compartir → Agregar a inicio') && await isOn(t, REMIND) === 'no está', remind);
            else ok(who + ': el recordatorio no aparece, como hasta ahora', !remind, cards.map(([h]) => h));
            await flip(t, REST);
            ok(who + ': el del descanso queda apagado y dice por qué', await isOn(t, REST) === 'false' && (await flashed(t)).includes(says) && await saved(t, 'bm-rest-push') === null, await isOn(t, REST));
            ok(who + ': sin errores en la página', t.errors.length === 0, t.errors);
        }
    }),

    group('Entra en 320 y 430 px, en los tres idiomas', async (ok) => {
        for (const lang of ['es', 'en', 'pt']) for (const width of [320, 430]) {
            const { t } = await ready(b, { width, env: makeEnv() }, 1, lang); await open(t);
            const bad = await t.eval(`(()=>{const v=document.getElementById('view-profile'),out=[];
                if(document.body.scrollWidth>innerWidth)out.push('la página se corre de costado');
                v.querySelectorAll('button').forEach(x=>{const r=x.getBoundingClientRect();if(r.height<43.5)out.push('bajo: '+x.innerText+' '+r.height);if(x.scrollWidth>x.clientWidth+1)out.push('no entra: '+x.innerText);if(r.right>innerWidth||r.left<0)out.push('afuera: '+x.innerText)});
                document.body.scrollTop=1e6;const last=[...v.querySelectorAll('button')].pop().getBoundingClientRect(),nav=document.querySelector('.bottom-nav').getBoundingClientRect();if(last.bottom>nav.top)out.push('la barra tapa el último botón');return out})()`);
            ok(`${lang}, ${width} px`, bad.length === 0, bad);
        }
    })
]);
// Lo que dejó anotado en el servidor un teléfono de antes: el coach tiene esa dirección
async function fetchPush(env, share, endpoint) {
    const { call } = await import('./banco.mjs');
    const r = await call(env, 'POST', '/api/shares/' + share.token + '/push', { subscription: { endpoint, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } }, lang: 'es' });
    if (r.status !== 200) throw new Error('no se anotó: ' + JSON.stringify(r));
}
await b.close();
end();
