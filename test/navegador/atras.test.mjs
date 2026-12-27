// El "atrás" de Android: cierra la ventana de arriba, después vuelve a Inicio y recién ahí sale de la app. Y cuántos hacen falta para
// salir: recién abierta, después de recargarla y después de que Android la sacó de la memoria (A-44).
// Esto último se imita: la app se carga en una entrada del historial que ya tiene su marca, y lo que hay detrás es otra carga de la
// página. Con Chrome cerrado y abierto otra vez con sus pestañas queda igual: se midió aparte.
import { APP, browser, PATIENCE, ready, sleep, suite } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('el botón atrás');

// La app abierta. icon: desde el ícono, sin nada antes en el historial. Si no, antes hay otra página
async function open(icon) {
    const { t } = await ready(b, {}, 1);
    // Anota cada "atrás" que atiende la página y cada vez que la app retrocede sola
    await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__went=[];addEventListener('popstate',()=>window.__pops++);for(const f of ['go','back']){const real=history[f].bind(history);history[f]=(n)=>{__went.push(f==='go'?n:-1);real(n)}}` });
    await t.go(); if (icon) await t.cdp('Page.resetNavigationHistory');
    return t;
}
const READY = `document.readyState==='complete'&&typeof handleBack==='function'`;
const reload = async (t, state) => { await t.eval(`${state ? `history.replaceState(${state},'');` : ''}window.__old=1;setTimeout(()=>location.reload(),0)`); if (!await t.until(`!window.__old&&${READY}`)) throw new Error('la app no terminó de recargarse'); };
// Android la saca de la memoria y la persona vuelve
async function evict(t, n) {
    const state = await t.eval(`JSON.stringify(Object.assign({},history.state,{bmTop:1}))`);   // la que dejó el último toque
    await t.go(APP + '?n=' + n); await reload(t, state);
}
const touch = (t) => t.eval(`$('app-avatar').click()`);   // el círculo de arriba: abre Perfil
const PLACES = {
    'en Inicio': async (t) => { await touch(t); await t.eval(`$('bottom-nav').children[0].click()`); },
    'en Perfil': touch,
    'con una ventana abierta': async (t) => { await touch(t); await t.eval(`bmConfirm('prueba')`); }
};

// Espera a que la página atienda el "atrás" número n. Devuelve cuánto más retrocedió la app sola (0: nada). Va en una sola consulta: si
// retrocedió, para la segunda ya puede haber otra página, a medio cargar
async function attended(t, n) {
    const ask = `location.protocol==='about:'?'0':${READY}&&(!window.__mine?'0':window.__pops>=${n}&&String(__went[${n - 1}]||0))`;
    for (const until = Date.now() + PATIENCE; Date.now() < until; await sleep(40)) { const r = await Promise.race([t.eval(ask).catch(() => ''), sleep(2000)]); if (r) return Number(r); }
    throw new Error('no terminó el "atrás"');
}
// Un "atrás". false: no hay a dónde volver, y Android cierra la app. Espera a que la página lo atienda, y si la app siguió retrocediendo sola, a que termine
async function back(t) {
    const { currentIndex, entries } = await t.cdp('Page.getNavigationHistory'); let i = currentIndex - 1;
    if (i < 0) return false;
    await t.eval('window.__mine=1;window.__pops=0;window.__went=[]'); await t.cdp('Page.navigateToHistoryEntry', { entryId: entries[i].id });
    for (let n = 1; ; n++) {
        const more = await attended(t, n); if (!more || i + more < 0) return true;
        i += more;
    }
}
const LOOK = `location.protocol==='about:'?null:{load:window.__load=window.__load||Math.random(),tab:state.tab,open:!!document.querySelector('.bm-confirm')}`;
// Aprieta "atrás" hasta salir. Devuelve qué hizo cada uno
async function leave(t) {
    const did = [];
    while (did.length < 9) {
        const was = await t.eval(LOOK), more = await back(t), now = await t.eval(LOOK);
        if (!more || !now) return did.concat('sale');
        did.push(now.load !== was.load ? 'se carga de nuevo' : was.open && !now.open ? 'cierra la ventana' + (now.tab === was.tab ? '' : ' y cambia de pantalla') : now.tab !== was.tab ? 'va a ' + now.tab : 'no se ve nada');
    }
    return did.concat('no sale');
}

// Hasta salir, desde cada lugar: primero lo que hay que cerrar, y después como mucho estos. Abierta desde el ícono, el primero en Inicio
// no hace nada a la vista: es de siempre
const BEFORE = { 'en Inicio': [], 'en Perfil': ['va a home'], 'con una ventana abierta': ['cierra la ventana', 'va a home'] };
const from = (icon) => icon ? 'desde el ícono' : 'con otra página antes', LAST = (icon) => icon ? 2 : 1;
async function check(ok, icon, name, before = async () => { }) {
    const errors = [];
    await Promise.all(Object.keys(PLACES).map(async (place) => {
        const t = await open(icon); await before(t); await PLACES[place](t);
        const did = await leave(t), first = BEFORE[place], rest = did.slice(first.length); errors.push(...t.errors);
        ok(`${name}, ${from(icon)}, ${place}: ${first.length + LAST(icon)} como mucho`, JSON.stringify(did.slice(0, first.length)) === JSON.stringify(first) && rest.length <= LAST(icon) && rest[rest.length - 1] === 'sale', did);
    }));
    ok(`${name}, ${from(icon)}: sin errores en la página`, errors.length === 0, errors);
}

await Promise.all([
    group('Abierta normal', async (ok) => { await check(ok, true, 'recién abierta'); await check(ok, false, 'recién abierta'); }),
    group('Después de recargarla (Actualizar, cambiar el idioma)', async (ok) => {
        const again = (n) => async (t) => { for (let i = 0; i < n; i++) { await touch(t); await reload(t); } };
        await check(ok, true, 'una recarga', again(1)); await check(ok, false, 'tres recargas', again(3));
    }),
    group('Después de que Android la sacó de la memoria', async (ok) => {
        const gone = (n) => async (t) => { for (let i = 1; i <= n; i++) await evict(t, i); };
        await check(ok, true, 'una vez', gone(1)); await check(ok, false, 'una vez', gone(1));
        // No se acumulan: aunque pase muchas veces, salir cuesta lo mismo
        await check(ok, true, 'tres veces seguidas', gone(3)); await check(ok, false, 'tres veces seguidas', gone(3));
    }),
    group('Al volver, sin salir', async (ok) => {
        const t = await open(true); await evict(t, 1);
        ok('la marca vieja se saca al arrancar', await t.eval('!history.state.bmTop&&history.state.bmOld===1'), await t.eval('history.state'));
        await touch(t); await t.eval(`openSettings();bmConfirm('prueba')`); await t.eval('window.__same=1');
        await back(t); ok('el primer "atrás" cierra solo la ventana, y Configuración sigue abierta', await t.eval(`!!window.__same&&state.tab==='profile'&&!!state.settings&&!document.querySelector('.bm-confirm')`));
        await back(t); ok('el segundo vuelve a Perfil', await t.eval(`!!window.__same&&state.tab==='profile'&&!state.settings`));
        await back(t); ok('el tercero, a Inicio', await t.eval(`!!window.__same&&state.tab==='home'`));
        await touch(t); ok('y se puede seguir usando: el próximo toque pone la marca de nuevo', await t.eval(`!!window.__same&&history.state.bmTop===1&&state.tab==='profile'`), await t.eval('history.state'));
        // Chrome guarda 50 entradas como mucho y borra las más viejas: puede faltar lo que la cuenta dice que hay debajo
        await t.cdp('Page.resetNavigationHistory'); await evict(t, 2); await t.cdp('Page.resetNavigationHistory'); await PLACES['en Inicio'](t);
        const did = await leave(t); ok('con el historial recortado también se sale, y sin cargarla de nuevo', did.length <= 2 && did[did.length - 1] === 'sale' && !did.includes('se carga de nuevo'), did);
    })
]);
await b.close();
end();
