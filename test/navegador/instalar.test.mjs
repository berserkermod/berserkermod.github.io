// Chrome avisa que la app se puede instalar y, después, que ya se instaló. En el link del alumno esos avisos no tocan la pantalla: la rutina
// sigue, con lo que estaba escribiendo. En la app, la tarjeta "Instalá la app" sale y se va. Van a mano: el Chrome de las pruebas no los manda.
// Y el aviso "Actualizar": sale cuando hay una versión nueva con la app abierta, y solo entonces.
import { APP, browser, makeCoach, makeEnv, ready, suite } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('los avisos de instalar y de actualizar la app');
const CAN = 'beforeinstallprompt', DONE = 'appinstalled', GATE = `document.querySelector('.terms-gate .btn-primary')`;
const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const lift = (name) => ({ name, kind: 'strength', sets: 2, reps: '8', kg: 50 });
const PLAN = [{ name: 'Día A', exercises: [lift('Sentadilla'), lift('Press de banca')] }, { name: 'Día B', exercises: [lift('Remo con barra')] }];
// El aviso de Chrome. prompt() es lo que abre el instalador: se cuenta cuántas veces se usó
const tell = (t, name) => t.eval(`(()=>{const e=new Event('${name}',{cancelable:true});e.prompt=()=>{window.__opened=(window.__opened||0)+1};dispatchEvent(e)})()`);
// El service worker, de mentira, para manejar el orden. __take(v): la versión v toma el control. Como el de verdad, ya creó su caché, y la de la
// anterior se borra un momento después. __answer(): Chrome contesta el registro, que en un teléfono lento puede llegar mucho más tarde
const worker = (had) => `(()=>{const l=[],sw={controller:${had}?{}:null,ready:new Promise(()=>{}),getRegistration:async()=>null,removeEventListener:()=>{},addEventListener:(n,f)=>{if(n==='controllerchange')l.push(f)},register:()=>new Promise((r)=>{window.__answer=()=>r({update:async()=>{}})})};
    Object.defineProperty(navigator,'serviceWorker',{configurable:true,get:()=>sw});window.__take=async(v)=>{const was=(await caches.keys()).filter((k)=>k!=='bm-prefs'&&k!=='berserkermod-v'+v);await caches.open('berserkermod-v'+v);sw.controller={};l.forEach((f)=>f(new Event('controllerchange')));await new Promise((r)=>setTimeout(r,400));for(const k of was)await caches.delete(k)}})()`;
// was: la versión instalada hasta ahora (ninguna, la primera vez)
const withWorker = async (was) => { const { t } = await ready(b, {}, 1); if (was) await t.eval(`await caches.open('berserkermod-v'+${was}).then(()=>1)`); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: worker(!!was) }); await t.go(); return t; };
const MINE = `new URL(document.querySelector('script[src*="calc.js"]').src).searchParams.get('v')`, bars = (t) => t.eval(`document.querySelectorAll('#upd-bar').length`), take = (t, v) => t.eval(`await __take(${v})`), answer = (t) => t.eval(`__answer();await new Promise((r)=>setTimeout(r,50))`);
const clean = (ok, t) => ok('sin errores en la página', !t.errors.length, t.errors);

const inLink = (who, start, isNew) => group('En el link, ' + who + ': la rutina sigue, con lo que estaba escribiendo', async (ok) => {
    const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], PLAN), t = await start(env);
    const open = async () => { await t.go(APP + '?r=' + s.token); await t.until(`!!document.getElementById('al-app-go')`); };
    const routine = async () => { const x = await t.text('#view-home'); return ['Sentadilla', 'Press de banca', 'Remo con barra'].every((n) => x.includes(n)); };
    if (isNew) { await open(); await t.until(`!!${GATE}`); await tell(t, CAN); await t.eval(`${GATE}.click()`); ok('el aviso llega mientras lee los términos: los acepta y la rutina está', await routine()); }
    for (const [name, what] of [[CAN, 'se puede instalar'], [DONE, 'ya se instaló']]) {
        // Está cambiando las repeticiones de la sentadilla, sin salir del campo
        await open(); await t.eval(`document.querySelector('.al-adjust-btn').click();window.__field=document.querySelectorAll('.al-editing .alumno-ex-input')[1];__field.focus();__field.value='12';window.__all=[...$('view-home').querySelectorAll('*')]`);
        const before = await t.eval(`document.activeElement===__field&&__all.length>30`) && await routine(); await tell(t, name);
        ok(`«${what}»: la rutina sigue en pantalla, sin redibujarse`, before && await routine() && await t.eval(`(()=>{const now=[...$('view-home').querySelectorAll('*')];return now.length===__all.length&&now.every((x,i)=>x===__all[i])})()`), await t.text('#view-home'));
        ok('y lo que estaba escribiendo también, con el cursor en el campo', await t.eval(`document.activeElement===__field&&__field.isConnected&&__field.value==='12'`));
        if (name === CAN) ok('el aviso queda guardado', await t.eval('!!_installEvt'));
    }
    clean(ok, t);
});
const card = (t) => t.eval(`$('view-home').innerText.includes(t('inst_body'))`), opened = (t) => t.eval('window.__opened||0'), steps = (t) => t.eval(`!!document.querySelector('.rup-sheet')`);

await Promise.all([
    inLink('un alumno nuevo', async (env) => (await b.phone({ env })).tab(), true),
    inLink('un alumno que ya usa la app', async (env) => (await ready(b, { env }, 1)).t),

    group('En la app, en una computadora: la tarjeta sale con el aviso y se va al instalarla', async (ok) => {
        const { t } = await ready(b, { ua: COMPUTER }, 1); ok('sin el aviso no está', !await card(t));
        await tell(t, CAN); ok('con el aviso, sale', await card(t));
        await t.tap('Instalar'); ok('el botón abre el instalador, una sola vez', await opened(t) === 1 && !await steps(t), await opened(t));
        await tell(t, DONE); ok('ya instalada, se va', !await card(t));
        await t.go(); await tell(t, CAN); ok('y no vuelve al abrir la app otra vez', !await card(t)); clean(ok, t);
    }),

    group('En la app, en un Android: la tarjeta está desde el principio y el aviso le da el instalador', async (ok) => {
        const { t } = await ready(b, {}, 1); ok('está desde que abre', await card(t));
        await t.tap('Instalar'); ok('sin el aviso, el botón muestra los pasos', await steps(t) && await opened(t) === 0); await t.eval(`document.querySelector('.rup-overlay').remove()`);
        await tell(t, CAN); await t.tap('Instalar'); ok('con el aviso, abre el instalador', await card(t) && await opened(t) === 1 && !await steps(t), await opened(t));
        await tell(t, DONE); ok('ya instalada, se va', !await card(t)); clean(ok, t);
    }),

    group('Sale una versión nueva con la app abierta: el aviso "Actualizar" no se pierde', async (ok) => {
        const t = await withWorker(MINE); await take(t, `'9-98'`); ok('toma el control antes de que Chrome conteste el registro: avisa', await bars(t) === 1, await bars(t));
        await answer(t); await take(t, `'9-99'`); ok('otra más, con el aviso todavía a la vista: sigue uno solo', await bars(t) === 1, await bars(t));
        await t.eval(`document.querySelector('#upd-bar .upd-close').click()`); ok('se puede cerrar', await bars(t) === 0); await take(t, `'9-100'`); ok('y vuelve con la versión siguiente', await bars(t) === 1);
        await t.eval('window.__old=1'); await t.tap('Actualizar'); ok('el botón vuelve a abrir la app', await t.until(`!window.__old&&typeof state!=='undefined'&&document.readyState==='complete'`)); clean(ok, t);
    }),

    group('Sin nada para actualizar, ese aviso no sale', async (ok) => {
        const t = await withWorker(`'1-1'`); await answer(t); await take(t, MINE); ok('la app se abrió con señal y la página ya llegó nueva: no avisa', await bars(t) === 0);
        // Como de la 2-99 a la 2-100: por orden alfabético, la nueva queda antes que la vieja
        const x = await withWorker(`'9-9'`); await answer(x); await take(x, MINE); ok('y tampoco si el número de la anterior parece más alto', await bars(x) === 0); clean(ok, x);
        const z = await withWorker(); await take(z, MINE); ok('la primera vez que se instala, tampoco', await bars(z) === 0); await answer(z); await take(z, `'9-99'`); ok('y con la versión siguiente, sí', await bars(z) === 1); clean(ok, t); clean(ok, z);
    })
]);
await b.close();
end();
