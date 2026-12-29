// La barra de abajo, el descanso y los avisos que van encima, con toques de verdad: el dedo baja, se mueve y suelta, y
// Chrome desplaza la pantalla (con inercia) y manda el clic adonde cae.
import { APP, browser, makeCoach, makeEnv, ready, seed, sleep, suite, visible } from './banco.mjs';
import { AHEAD } from '../reloj.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('la barra de abajo y el descanso');

// Un teléfono con la app abierta. iphone: la app cree que está en uno
async function phone({ width = 360, height = 740, lang = 'es', iphone = false, ...o } = {}) {
    const { p, t } = await ready(b, { width, height, env: makeEnv(), ...o }, 6, lang);
    if (iphone) { await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const s=CSS.supports;CSS.supports=function(a){return a==='-webkit-touch-callout'||s.apply(CSS,arguments)}}` }); await t.go(); }
    return { p, t };
}
const size = async (t, width, height = 740) => { await t.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true }); await t.until(`innerWidth===${width}&&innerHeight===${height}`, 5000); };
const away = (t, yes = true) => t.until(`document.body.classList.contains('nav-away')===${yes}`, 3000);
const touch = (t, type, x, y, timestamp) => t.cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }], timestamp: timestamp && timestamp - AHEAD / 1000 });   // con la hora de Chrome
// El dedo sube (la pantalla baja) up píxeles. still: se queda quieto antes de soltar, así no hay inercia. Cada toque lleva
// su hora: con la máquina cargada llegan tarde, y el envión tiene que ser el mismo
async function finger(t, up, { y = up > 0 ? 560 : 260, x = 180, steps = 8, ms = 16, still = false } = {}) {
    let now = Date.now(); const step = async (type, wait, dy) => { await sleep(wait); now += wait; await touch(t, type, x, y - dy, now / 1000); };
    await step('touchStart', 0, 0);
    for (let i = 1; i <= steps; i++) await step('touchMove', ms, up * i / steps);
    await step('touchEnd', still ? 150 : 5, up);
}
// El dedo pasa por cada [espera, y] y suelta
async function path(t, list, x = 180) {
    let now = Date.now(); const step = async (type, wait, y) => { await sleep(wait); now += wait; await touch(t, type, x, y, now / 1000); };
    for (const [i, [wait, y]] of list.entries()) await step(i ? 'touchMove' : 'touchStart', wait, y);
    await step('touchEnd', 150);
}
// Repite en la página lo que pasó en un teléfono, sin que Chrome desplace nada. Cada paso: un número es por dónde va la página;
// 'd300', un dedo ('d300,520', dos); 'f', los levanta ('f520', queda uno); 'c', el teléfono corta el toque; 'kEnd', una tecla;
// 'w120', pasan 120 ms.
// seen: el alto que se ve. Devuelve si la barra está escondida después de cada paso
const play = async (t, steps, seen = 0) => { await sleep(260); return t.eval(`await (async()=>{const p=document.body,own=Object.getOwnPropertyDescriptor(Element.prototype,'scrollTop');let n=0;
    const T=(name,l)=>{n=l.length;p.dispatchEvent(new TouchEvent(name,{bubbles:true,touches:l.map((y,i)=>new Touch({identifier:i,target:p,clientX:100,clientY:+y}))}))},go=(s)=>{
        if(typeof s==='number'){Object.defineProperty(p,'scrollTop',{configurable:true,get:()=>s,set(v){own.set.call(this,v)}});p.dispatchEvent(new Event('scroll'));return}
        const l=s.slice(1).split(',').filter(Boolean);if(s[0]==='k')p.dispatchEvent(new KeyboardEvent('keydown',{key:s.slice(1),bubbles:true}));else T(s[0]==='d'?(l.length>n?'touchstart':'touchmove'):s[0]==='f'?'touchend':'touchcancel',l)};
    if(${seen})Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>${seen}});
    const out=[];for(const s of ${JSON.stringify(steps)}){if(s[0]==='w')await new Promise(r=>setTimeout(r,+s.slice(1)));else go(s);out.push(p.classList.contains('nav-away'))}if(n)T('touchend',[]);delete visualViewport.height;delete p.scrollTop;return out})()`); };
// Un toque, hasta que llega el clic
const tap = async (t, [x, y]) => {
    const n = await t.eval(`(()=>{if(!window.__taps){window.__taps=1;document.addEventListener('click',()=>{__taps++},true)}return __taps})()`);
    await touch(t, 'touchStart', x, y); await sleep(40); await touch(t, 'touchEnd'); await t.until('__taps>' + n, 3000);
};
const center = (t, sel, i = 0) => t.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})][${i}],r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);
// Dónde está cada cosa. mid: el círculo de Rutinas, con su borde
const at = (t) => t.eval(`(()=>{const r=(s)=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return{l:b.left,r:b.right,t:b.top,b:b.bottom}};
    return{y:document.body.scrollTop,away:document.body.classList.contains('nav-away'),w:innerWidth,h:innerHeight,nav:r('.bottom-nav'),mid:r('.nav-item.mid'),rest:r('.rest-timer'),upd:r('#upd-bar'),undo:r('.undo-bar')}})()`);
// Espera a que la barra, el descanso y los avisos terminen de moverse. Antes, dos cuadros: la app mide lo que apareció recién al dibujarlo
const settle = async (t) => { await t.eval(`await new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)))`); await sleep(60); await t.until(`[...document.querySelectorAll('.bottom-nav,.rest-timer,.undo-bar,#upd-bar')].every(e=>!e.getAnimations().length)`, 5000); return at(t); };
// La pantalla está quieta: pasaron 260 ms y 12 cuadros sin moverse
const quiet = (t) => t.eval(`await new Promise((done)=>{let y=-1,n=0,at=0;const end=setTimeout(done,20000),look=()=>{const s=document.body.scrollTop,now=performance.now();if(s!==y){y=s;n=0;at=now}else if(++n>11&&now-at>260){clearTimeout(end);return done()}requestAnimationFrame(look)};look()})`);
// Al final de la pantalla, aunque algo se termine de dibujar tarde y crezca
const bottom = async (t) => { for (let i = 0, ok = 0; i < 60 && ok < 4; i++) { ok = await t.eval(`(()=>{const p=document.body,left=p.scrollHeight-p.clientHeight-p.scrollTop;p.scrollTop=1e6;return left<=1})()`) ? ok + 1 : 0; await sleep(100); } };
const near = (a, c, d = 0.6) => Math.abs(a - c) <= d;
const air = (m, r) => near(m.nav.t - 8 - r.b, 14, 1);   // sobre el círculo, que sobresale 8 (con Rutinas abierta se agranda un poco)
const over = (a, c) => a && c && a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
// Lo que se pisa entre la barra, el descanso y los avisos, o queda fuera de la pantalla
const clash = (m) => { const l = Object.entries({ barra: m.away ? null : m.nav, círculo: m.away ? null : m.mid, descanso: m.rest, actualizar: m.upd, deshacer: m.undo }).filter(([, r]) => r), out = [];
    l.forEach(([n, r], i) => { if (r.t < 0 || r.b > m.h || r.l < 0 || r.r > m.w) out.push(n + ' afuera'); l.slice(i + 1).forEach(([k, q]) => { if (n !== 'barra' || k !== 'círculo') if (over(r, q)) out.push(n + ' y ' + k); }); }); return out; };
const REST = (left) => `state.restEnd=Date.now()+${left}*1000;state.restAlerted=${left <= 0};renderRestTimer()`;

await Promise.all([
    group('Cinco menús, y Perfil en el avatar', async (ok) => {
        const NAMES = { es: 'Inicio,Libre,Rutinas,Cardio,Stats', en: 'Home,Freestyle,Routines,Cardio,Stats', pt: 'Início,Livre,Rotinas,Cardio,Stats' };
        await Promise.all(['es', 'en', 'pt'].map(async (lang) => {
            const { t } = await phone({ width: 320, lang }), is = (what, cond, extra) => ok(lang + ': ' + what, cond, extra);
            is('en orden, con Rutinas al medio', await t.eval(`[...document.querySelectorAll('.nav-item')].map(x=>x.innerText).join()`) === NAMES[lang] && await t.eval(`document.querySelector('.nav-item.mid')===document.querySelectorAll('.nav-item')[2]`));
            is('"Stats" lleva el nombre completo para el lector de pantalla', await t.eval(`document.querySelectorAll('.nav-item')[4].getAttribute('aria-label')`) === (lang === 'pt' ? 'Estatísticas' : 'Stats'));
            const tight = [];
            for (const w of [320, 345, 346, 360, 393, 430]) {
                await size(t, w); await t.eval(`switchTab('routines')`); await sleep(230);   // con Rutinas abierta el círculo es un poco más grande
                tight.push(...await t.eval(`(()=>{const c=document.querySelector('.nav-item.mid').getBoundingClientRect(),n=document.querySelector('.bottom-nav').getBoundingClientRect();return[...document.querySelectorAll('.nav-item:not(.mid) span')].map(x=>{const g=document.createRange();g.selectNodeContents(x);const r=g.getBoundingClientRect(),gap=r.right<c.left?c.left-5.3-r.right:r.left-c.right-5.3;return[innerWidth,x.innerText,Math.round(gap*10)/10,Math.round(Math.min(r.left-n.left,n.right-r.right))]}).filter(x=>x[2]<2||x[3]<6)})()`));
            }
            is('ningún nombre toca el círculo ni el borde, de 320 a 430 px', tight.length === 0, tight);
            is('sin errores en la página', t.errors.length === 0, t.errors);
        }));
        const { t } = await phone({ width: 360 }); await settle(t); const m = await at(t), mark = () => t.eval(`[document.querySelectorAll('.nav-item.active').length,[...document.querySelectorAll('[aria-current=page]')].map(x=>x.id||x.innerText).join(),state.tab]`);
        ok('flota: 12 px a los costados y abajo, 64 de alto', near(m.nav.l, 12) && near(m.w - m.nav.r, 12) && near(m.h - m.nav.b, 12) && near(m.nav.b - m.nav.t, 64), m);
        ok('el círculo mide 62 y sobresale 8', near(m.mid.b - m.mid.t, 62) && near(m.mid.r - m.mid.l, 62) && near(m.nav.t - m.mid.t, 8) && near((m.mid.l + m.mid.r) / 2, 180), m.mid);
        const went = []; for (const [i, id] of [[1, 'train'], [2, 'routines'], [3, 'cardio'], [4, 'stats'], [0, 'home']]) { await tap(t, await center(t, '.nav-item', i)); const [n, cur, tab] = await mark(); if (tab !== id || n !== 1 || cur !== NAMES.es.split(',')[i]) went.push([id, n, cur, tab]); }
        ok('cada uno abre lo suyo y queda marcado, uno solo', went.length === 0, went);
        const [ax, ay] = await center(t, '#app-avatar');
        ok('el avatar se toca en 44 px', await t.eval(`[[-21,0],[21,0],[0,-21],[0,21]].every(([x,y])=>document.elementFromPoint(${ax}+x,${ay}+y).id==='app-avatar')`));
        await tap(t, [ax - 20, ay]); const prof = await mark();
        ok('abre Perfil: lo marca a él y a ninguno de la barra', prof[0] === 0 && prof[1] === 'app-avatar' && prof[2] === 'profile' && await t.eval(`document.getElementById('app-avatar').classList.contains('active')`), prof);
        ok('"atrás" vuelve a Inicio', await t.eval(`handleBack()&&state.tab==='home'`));
        ok('los botones de la barra no se vuelven a crear al cambiar de menú', await t.eval(`(()=>{const l=[...document.querySelectorAll('.nav-item')];switchTab('cardio');switchTab('home');return l.every((x,i)=>x===document.querySelectorAll('.nav-item')[i])})()`));
    }),

    group('Se esconde al bajar y vuelve al subir', async (ok) => {
        const { t } = await phone(); await t.eval(`switchTab('routines');window.__log=[];document.body.addEventListener('scroll',()=>__log.push([document.body.scrollTop,document.body.classList.contains('nav-away')]))`);
        await finger(t, 120, { steps: 40, ms: 12, still: true }); await quiet(t);
        const down = await t.eval('__log'), i = down.findIndex((x) => x[1]);
        ok('desde arriba se esconde recién a los 24 px', i >= 0 && down[i][0] >= 24 && (!i || down[i - 1][0] < 24), down.slice(0, i + 1));
        let m = await settle(t);
        ok('escondida, no asoma nada', m.away && m.nav.t >= m.h && m.mid.t >= m.h, m);
        ok('y ahí el toque le llega al contenido', await t.eval(`!document.elementFromPoint(180,${m.h - 40}).closest('.bottom-nav')`));
        await t.eval('__log.length=0'); const y0 = m.y; await finger(t, -60, { steps: 30, ms: 12, still: true }); await quiet(t);
        const up = await t.eval('__log'), j = up.findIndex((x) => !x[1]);
        ok('vuelve apenas sube 4 px', j >= 0 && y0 - up[j][0] > 4 && (j === 0 || y0 - up[j - 1][0] <= 4 + 0.6), [y0, up.slice(0, j + 1)]);
        m = await settle(t); ok('en su lugar', !m.away && near(m.h - m.nav.b, 12), m);
        await t.eval('__log.length=0'); await finger(t, 60, { steps: 30, ms: 12, still: true }); await quiet(t); const again = await t.eval('__log'), n = again.findIndex((x) => x[1]);
        ok('desde el medio, a los 14 px', n >= 0 && again[n][0] - m.y > 14 && (!n || again[n - 1][0] - m.y <= 14.6), [m.y, again.slice(0, n + 1)]);

        await t.eval(`__log.length=0;document.addEventListener('touchend',()=>{window.__up=__log.length},{once:true})`); await finger(t, 260); await quiet(t); const fly = (await t.eval('__log')).slice(await t.eval('__up')); m = await settle(t);
        ok('con la inercia sigue escondida', fly.length > 3 && fly.at(-1)[0] - fly[0][0] > 40 && fly.every((x) => x[1]) && m.away, [fly.length, fly[0], fly.at(-1)]);
        // Los movimientos de la app: ni la esconden ni la muestran
        const app = async (name, js) => { const was = (await at(t)).away; await t.eval(js); await sleep(80); await quiet(t); const n = await at(t); return n.away === was ? null : [name, was, n.away]; };
        const wrong = [];
        for (const start of ['escondida', 'a la vista']) {
            await t.eval(`document.body.scrollTop=600`); await sleep(260);
            await finger(t, start === 'escondida' ? 90 : -60, { still: true }); await quiet(t); if ((await at(t)).away !== (start === 'escondida')) wrong.push(['no quedó ' + start]);
            for (const [n, js] of [['desplazar suave hacia arriba', `document.body.scrollBy({top:-150,behavior:'smooth'})`], ['desplazar suave hacia abajo', `document.body.scrollBy({top:220,behavior:'smooth'})`], ['volver a dibujar', 'redraw()'], ['ir a un ejercicio', `document.querySelectorAll('.rt-ex-card')[2].scrollIntoView({block:'start',behavior:'smooth'})`], ['de golpe', 'document.body.scrollTop=500']]) { const w = await app(start + ': ' + n, js); if (w) wrong.push(w); }
        }
        ok('lo que desplaza la app no la mueve', wrong.length === 0, wrong);
        // Un toque (sin arrastrar) y enseguida la app desplaza: el ✓ de una serie
        await t.eval(`document.body.scrollTop=300`); await sleep(260); await finger(t, -60, { still: true }); await quiet(t);
        await tap(t, [10, 300]); await t.eval(`document.body.scrollBy({top:200,behavior:'smooth'})`); await sleep(80); await quiet(t);
        ok('tampoco justo después de un toque', !(await at(t)).away);

        await finger(t, 90, { still: true }); await quiet(t); const hid = (await at(t)).away; await t.eval(`switchTab('cardio')`); ok('al cambiar de menú vuelve', hid && !(await at(t)).away);
        await t.eval(`switchTab('routines')`); await finger(t, 200, { still: true }); await quiet(t); const h2 = (await at(t)).away; for (let k = 0; k < 6 && (await at(t)).y > 0; k++) { await finger(t, -400, { steps: 6 }); await quiet(t); }
        ok('arriba está siempre', h2 && !(await at(t)).away && (await at(t)).y === 0);
        await finger(t, 200, { still: true }); await quiet(t); const h5 = (await at(t)).away; await t.eval(`document.body.scrollTop=1e6`); ok('al final también', h5 && await away(t, false));
        // Lo último que se ve de cada pantalla, contra lo primero que flota (lo plegado no cuenta)
        const LAST = (tab) => `(()=>{let low=-1e9;document.querySelectorAll('#view-${tab} *').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height||!e.checkVisibility({visibilityProperty:true}))return;for(let q=e.parentElement;q.id!=='view-${tab}';q=q.parentElement)if(getComputedStyle(q).overflow!=='visible'&&q.getBoundingClientRect().bottom<r.bottom-1)return;low=Math.max(low,r.bottom)});const p=document.body;return[Math.round((document.querySelector('.rest-timer.show')||document.querySelector('.nav-item.mid')).getBoundingClientRect().top-low),Math.round(p.scrollHeight-p.clientHeight-p.scrollTop)]})()`, hides = [];
        for (const [tab, rest] of [['home'], ['train'], ['routines'], ['cardio'], ['stats'], ['profile'], ['routines', 1], ['train', 1]]) {
            await t.eval(`switchTab('${tab}');${rest ? 'startRestTimer(90)' : 'stopRestTimer()'}`); await bottom(t); await settle(t); const [gap, left] = await t.eval(LAST(tab)); if (gap < 10 || left > 1) hides.push([tab, rest, gap, left]);
        }
        ok('y no tapa lo último de ninguna pantalla, con descanso y sin él', hides.length === 0, hides);
        await t.eval(`stopRestTimer();switchTab('routines');document.body.scrollTop=200`); await sleep(260); await finger(t, 90, { still: true }); await quiet(t); const h3 = (await at(t)).away; await t.eval(`document.getElementById('view-routines').innerHTML=''`);
        ok('si ya no hay nada que desplazar, vuelve', h3 && await away(t, false));
        await t.eval(`switchTab('routines');document.body.scrollTop=200`); await sleep(260); await finger(t, 90, { still: true }); await quiet(t); const h6 = await at(t);
        await t.eval(`(()=>{const p=document.body,v=document.getElementById('view-routines');v.style.cssText='overflow:hidden;height:'+(v.offsetHeight-(p.scrollHeight-p.clientHeight-p.scrollTop)+10)+'px'})()`); await away(t, false); const h7 = await at(t); await t.eval(`document.getElementById('view-routines').style.cssText=''`);
        ok('y si lo de abajo se achica y quedó en el final, sin que nada se mueva, también', h6.away && !h7.away && h7.y === h6.y, [h6.away, h7.away, h6.y, h7.y]);
        // Con teclado o lector de pantalla
        await t.eval(`switchTab('routines')`); await finger(t, 200, { still: true }); await quiet(t); const h4 = (await at(t)).away; await t.eval(`document.querySelector('.nav-item').focus({preventScroll:true})`);
        ok('si le llega el foco, vuelve', h4 && !(await at(t)).away);
        // En una PC, con la rueda
        await t.cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 180, y: 300, deltaX: 0, deltaY: 200 });
        ok('con la rueda también se esconde', await away(t)); await quiet(t);
        const w1 = await app('después de la rueda', `document.body.scrollBy({top:-150,behavior:'smooth'})`); await t.eval(`switchTab('routines');document.body.scrollTop=0`); await sleep(260); await finger(t, 30, { still: true }); await quiet(t);
        const w2 = await app('después de una pasada corta', `document.body.scrollBy({top:300,behavior:'smooth'})`); ok('y si enseguida la desplaza la app, queda como estaba', !w1 && !w2, [w1, w2]);
        // El rebote del iPhone: pasa de largo y vuelve solo, mientras el dedo todavía arrastra
        const max = await t.eval(`document.body.scrollHeight-document.body.clientHeight`), top = await play(t, [60, 'd400', 'd500', 20, 0, -40, -80, 'd470', -60, -30, -5, 0]), end = await play(t, [max - 300, 'd500', 'd400', max - 200, max - 120, max, max + 50, max + 80, 'd430', max + 30, max]);
        ok('el rebote del iPhone, arriba y abajo, no la esconde', !top.slice(3).includes(true) && end[4] && !end.slice(5).includes(true), [top, end]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('El sentido lo da el dedo, no lo que la página retrocede sola', async (ok) => {
        const { t } = await phone(); await t.eval(`switchTab('routines');window.__log=[];document.body.addEventListener('scroll',()=>__log.push([document.body.scrollTop,document.body.classList.contains('nav-away')]))`);
        // Con toques de verdad: va, duda (retrocede 10 px, con pausas) y sigue; después cambia de idea sin levantar el dedo
        for (const down of [true, false]) {
            const dir = down ? 'bajando' : 'subiendo', y = (n) => down ? 560 - n : 200 + n, ten = (from, to) => Array.from({ length: 10 }, (_, i) => [14, y(from + (to - from) * (i + 1) / 10)]);
            await t.eval(`document.body.scrollTop=900`); await sleep(260); await finger(t, down ? 90 : -90, { still: true }); await quiet(t); const was = (await at(t)).away; await t.eval('__log.length=0');
            await path(t, [[0, y(0)], ...ten(0, 100), [90, y(97)], [50, y(93)], [50, y(90)], [90, y(91)], ...ten(91, 190)]); await quiet(t);
            const log = await t.eval('__log'), back = Math.max(...log.map(([v], i) => Math.max(...log.slice(0, i + 1).map(([w]) => down ? w - v : v - w))));
            ok(dir + ': si el dedo duda, se queda como está', was === down && back > 4 && log.every((x) => x[1] === down), [was, back, log.filter((x) => x[1] !== down).length]);
            await path(t, [[0, y(0)], ...ten(0, 100), ...ten(100, 50)]); await quiet(t);
            ok(dir + ': si cambia de idea sin levantarse, la barra también', (await at(t)).away === !down);
        }
        // Grabado en un Android: la barra de direcciones aparece o se va, y Chrome corre la página para el otro lado
        await play(t, [500, 'd500', 'd400', 560, 'f']); const up = await play(t, [666.5, 'd142', 'd157', 664.4, 660, 'd162', 654.9, 'd173', 646.2, 'd178', 639.3, 'd188', 644.4, 653.8, 'd198', 658.5, 659.6, 'd214', 'f', 646.9, 646.2, 643.3, 640]);
        ok('al subir vuelve una sola vez, aunque la página baje 20 px', up[0] && up.join().split('true,false').length === 2 && !up.at(-1) && !up.join().includes('false,true'), up);
        const dn = await play(t, [1428, 'd540', 'd524', 'd509', 1433.1, 'd496', 'd482', 1450.9, 1446.9, 1459.3, 'd442', 1490.9, 1480, 1468, 1456.7, 'f']);
        ok('al bajar se esconde una sola vez, aunque suba 34', !dn[0] && dn.at(-1) && !dn.join().includes('true,false'), dn);
        // Grabado también: al levantarse, el dedo retrocede 8 px y la página 40
        const lift = await play(t, [685.8, 'd593', 'd579', 698.5, 'd566', 'd553', 715.6, 'd539', 723.6, 'd544', 'd547', 'f', 712.7, 709.5, 702.5, 696.7, 691.6, 687.3, 684]);
        ok('si el dedo retrocede al levantarse, sigue escondida', lift[6] && lift.slice(6).every(Boolean), lift);
        const late = await play(t, [900, 'd400', 'd500', 860, 'f', 'd500', 'd470', 868, 'f', 880, 900, 890]); ok('y si se esconde ya con la inercia, también', !late[8] && late.slice(9).every(Boolean), late);
        // Con esa barra escondida se ven 56 px más, y el final llega antes
        const [max, tall] = await t.eval(`[document.body.scrollHeight-document.body.clientHeight,document.body.clientHeight]`), last = await play(t, [max - 500, 'd500', 'd400', max - 300, max - 130, max - 56], tall + 56);
        ok('al final vuelve también con la barra de direcciones escondida', last[4] && !last[5], last);
        const two = await play(t, [900, 'd500', 'd400', 960, 'd400,520', 'f520', 'd514', 950, 940]); ok('con dos dedos, al levantar uno se mide desde el otro', two[3] && two.slice(3).every(Boolean), two);
        const cut = await play(t, [900, 'd500', 'd485', 'c', 910, 940, 934]); ok('si el teléfono corta el toque, vale lo que hace la página', cut[5] && !cut[6], cut);
        const key = await play(t, [900, 'd500', 'd485', 'f', 'kPageDown', 910, 940, 934]); ok('con el teclado de una PC también', key[6] && !key[7], key);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('El iPhone no avisa del dedo que agarra la página mientras corre', async (ok) => {
        // Grabado en un iPhone: iba para arriba con la inercia, otro dedo la tira para abajo y no llega ningún toque
        const down = [1500, 'd340', 'd404', 1440, 'd572', 1300, 'f', 1220, 1140, 'w120', 1070, 1000, 1080, 1160], up = [900, 'd560', 'd470', 960, 'f', 1010, 'w120', 1050, 1044, 1000];
        const { t } = await phone({ iphone: true }); await t.eval(`switchTab('routines')`);
        const a = await play(t, down); ok('si la agarra y baja, se esconde', !a[11] && a[12] && a[13], a);
        const c = await play(t, up); ok('si la agarra y sube, vuelve', c[7] && !c[8] && !c[9], c);
        const top = await play(t, [500, 'd200', 'd420', 260, 'f', 90, 0, 'w500', 9, 60, 130]); ok('si la agarra mientras rebota arriba, también', !top[8] && top[9] && top[10], top);
        const lift = await play(t, [900, 'd500', 'd400', 960, 'd405', 'f', 954, 949, 946]); ok('si el dedo retrocede al levantarse, sigue escondida', lift[3] && lift.slice(3).every(Boolean), lift);
        const app = await play(t, [900, 'd500', 'd400', 960, 'f', 990, 'w120', 'd300', 'f', 1100, 'w120', 700, 400]); ok('lo que desplaza la app después de un toque no la mueve', app[3] && app.slice(3).every(Boolean), app);
        const late = await play(t, [900, 'd500', 'd400', 960, 'f', 990, 'w2200', 700, 400]); ok('ni lo que desplaza cuando ya paró', late[3] && late.slice(3).every(Boolean), late);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
        // Un Android avisa siempre: ahí, lo que la página retrocede sola no es de la persona
        const { t: x } = await phone(); await x.eval(`switchTab('routines')`);
        const d = await play(x, down), e = await play(x, up); ok('en Android ese movimiento no es de la persona', !d.some(Boolean) && e[3] && e.slice(3).every(Boolean), [d, e]);
    }),

    group('Con el teclado abierto se esconde', async (ok) => {
        const { t } = await phone({ height: 740 }); await t.eval(`switchTab('routines')`);
        const focus = `document.querySelector('#view-routines .rt-set-inp').focus({preventScroll:true})`;
        await t.eval(focus); await sleep(100); ok('un campo activo sin teclado no la esconde', !(await at(t)).away);
        await size(t, 360, 420); ok('se achica la ventana (Android viejo): se esconde', await away(t));
        await t.eval(`document.body.scrollTop=0`); await sleep(100); ok('arriba de todo sigue escondida', (await at(t)).away);
        await t.eval(`document.activeElement.blur()`); await size(t, 360, 740); ok('al cerrarlo vuelve', await away(t, false));
        // Android de hoy y iPhone: solo se achica la parte visible
        const seen = (h) => t.eval(`Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>${h}});visualViewport.dispatchEvent(new Event('resize'))`);
        await t.eval(focus); await seen(450); ok('se achica solo lo visible: se esconde', (await at(t)).away);
        await seen(740); ok('cerrado con "atrás" (el campo sigue activo): vuelve', !(await at(t)).away);
        await seen(450); await t.eval(`document.activeElement.blur()`); ok('y si el teléfono no avisa que se cerró, vuelve igual', await away(t, false));
        await t.eval(focus); await seen(690); ok('la barra de direcciones que aparece no es el teclado', !(await at(t)).away);
        await seen(450); await t.eval(`document.body.scrollTop=400`); await finger(t, 60, { y: 300, still: true }); await quiet(t); await t.eval('document.activeElement.blur()'); await seen(740);
        ok('si se desplazó mientras escribía, al cerrarlo está', !(await at(t)).away);
    }),

    group('El descanso: una fila que entra en todas las pantallas', async (ok) => {
        await Promise.all(['es', 'en', 'pt'].map(async (lang) => {
            const { t } = await phone({ lang }); await t.eval(`switchTab('routines');startRestTimer(90)`);
            const bad = [], sizes = {};
            for (const w of [320, 345, 360, 385, 393, 430]) {
                await size(t, w); let xs = '';
                for (const left of [90, 600, -5, -755, -7205]) {
                    await t.eval(REST(left)); const m = await settle(t);
                    const d = await t.eval(`(()=>{const q=(s)=>document.querySelector('.rest-timer'+s),g=document.createRange(),tx=(e)=>{g.selectNodeContents(e);return g.getBoundingClientRect()},B=[...document.querySelectorAll('.rest-timer button')].map(x=>x.getBoundingClientRect()),time=tx(q('-time')),lab=tx(q('-label')),bar=q('-bar').getBoundingClientRect();
                        return{time:time.right,lab:lab.right,labH:lab.height,text:q('-time').textContent,label:q('-label').textContent,font:parseFloat(getComputedStyle(q('-time')).fontSize),btn:B.map(r=>[r.left,r.right,r.width,r.height,r.top]),mid:B.map(r=>r.top+r.height/2),bar:[bar.left,bar.right,bar.bottom,bar.height],skip:q('-skip').innerText.trim(),radius:getComputedStyle(q('')).borderRadius}})()`);
                    const say = (cond, what) => { if (!cond) bad.push([w, d.text, what]); }, card = m.rest;
                    say(near(card.l, 12) && near(m.w - card.r, 12) && d.radius === '22px', 'costados'); say(air(m, card), 'aire sobre el círculo: ' + (m.nav.t - 8 - card.b));
                    say(d.btn.length === 3 && d.btn.every((x) => x[2] >= 44 && x[3] >= 44), 'botones chicos'); say(new Set(d.mid.map(Math.round)).size === 1, 'no están en una fila');
                    say(d.time <= d.btn[0][0] - 2, 'el tiempo pisa el botón: ' + (d.btn[0][0] - d.time)); say(d.lab <= d.btn[0][0] - 1 && d.labH < 24, 'el rótulo no entra: ' + (d.btn[0][0] - d.lab));
                    say(d.btn[2][1] <= card.r - 8 && d.bar[0] > card.l + 8 && d.bar[1] < card.r - 8 && d.bar[2] < card.b - 8 && near(d.bar[3], 4), 'algo se sale de la tarjeta');
                    const now = d.btn.map((x) => Math.round(x[0])).join(); say(!xs || xs === now, 'los botones se corrieron'); xs = now;
                    say(w > 345 ? /^(SALTAR|SKIP|PULAR)\s*✕$/.test(d.skip) : d.skip === '✕', 'saltar: ' + d.skip); say(!/\p{Extended_Pictographic}/u.test(d.label + d.text), 'dibujitos');
                    if (left === 90) sizes[w] = d.font;
                }
            }
            ok(lang + ': de 320 a 430 px, con 1:30, 10:00, +0:05, +12:35 y +2 horas', bad.length === 0, bad.slice(0, 6));
            ok(lang + ': el tiempo mide 42 px, y 34 hasta 385', sizes[320] === 34 && sizes[385] === 34 && sizes[393] === 42 && sizes[430] === 42, sizes);
            const names = await t.eval(`[...document.querySelectorAll('.rest-timer button')].map(x=>x.getAttribute('aria-label'))`);
            ok(lang + ': cada botón tiene su nombre para el lector de pantalla', names.length === 3 && names.every(Boolean) && new Set(names).size === 3, names);
        }));
        const { t } = await phone({ width: 393 }); await t.eval(`switchTab('routines');startRestTimer(90)`); await settle(t);
        const red = (s) => t.eval(`getComputedStyle(document.querySelector('${s}')).color`), var1 = (v) => t.eval(`(()=>{const e=document.createElement('i');e.style.color='var(${v})';document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c})()`);
        for (const theme of ['dark', 'light']) {
            await t.eval(`setThemePref('${theme}');${REST(60)}`); const run = [await red('.rest-timer-time') === await var1('--accent'), await red('.rest-timer-skip') === await var1('--red')];
            await t.eval(REST(-3)); ok(theme + ': verde mientras corre, SALTAR rojo, y naranja al pasarse', run.every(Boolean) && await red('.rest-timer-time') === await var1('--orange') && await red('.rest-timer-label') === await var1('--orange'), run);
        }
        await t.eval(REST(60)); const e0 = await t.eval('state.restEnd'); await tap(t, await center(t, '.rest-timer-adj', 1)); const e1 = await t.eval('state.restEnd'); await tap(t, await center(t, '.rest-timer-adj', 0)); const e2 = await t.eval('state.restEnd');
        ok('+15 y −15, una vez por toque', e1 - e0 === 15000 && e2 === e0, [e1 - e0, e2 - e0]);
        await tap(t, await center(t, '.rest-timer-skip')); ok('SALTAR lo termina', await t.eval(`!state.restInterval&&!document.querySelector('.rest-timer').classList.contains('show')&&localStorage.getItem('bm-rest-run')===null`));
    }),

    group('A-40: "Actualizar" y "Deshacer" no tapan nada', async (ok) => {
        for (const width of [320, 360, 430]) {
            const { t } = await phone({ width, height: 640 }), is = (what, cond, extra) => ok(width + ' px: ' + what, cond, extra);
            await t.eval(`switchTab('routines')`); const steps = {};
            const see = async (name, js) => { if (js) await t.eval(js); const m = await settle(t); steps[name] = m; return clash(m).map((x) => name + ': ' + x); };
            const undo = `undoBar('Serie borrada',()=>{window.__undo=(window.__undo||0)+1});clearTimeout(_undoTimer)`, bad = [];
            bad.push(...await see('solo deshacer', undo), ...await see('los dos', 'showUpdateBar()'), ...await see('con el descanso', 'startRestTimer(90)'), ...await see('pasado', REST(-755)));
            const all = steps['con el descanso'];
            is('no se pisan entre sí, ni con el descanso ni con la barra', bad.length === 0, bad);
            is('van arriba de la tarjeta: Actualizar y encima Deshacer', all.upd.b <= all.rest.t && all.undo.b <= all.upd.t && all.rest.t - all.upd.b < 14 && all.upd.t - all.undo.b < 14, all);
            await finger(t, 150, { y: 200, still: true }); await quiet(t); bad.length = 0; bad.push(...await see('barra escondida')); const low = steps['barra escondida'];
            is('bajan cuando la barra se esconde', low.away && bad.length === 0 && near(low.h - low.rest.b, 12) && low.upd.b > all.upd.b + 60 && low.undo.b > all.undo.b + 60, [bad, low]);
            await finger(t, -60, { y: 100, still: true }); await quiet(t); await settle(t); await tap(t, await center(t, '.rest-timer-skip')); bad.length = 0; bad.push(...await see('sin descanso')); const none = steps['sin descanso'];
            is('y cuando el descanso termina', !none.rest && bad.length === 0 && none.upd.b > all.upd.b + 60 && air(none, none.upd), [bad, none]);
            await tap(t, await center(t, '.upd-close')); const shut = await settle(t);
            is('la ✕ cierra Actualizar y Deshacer baja', !shut.upd && air(shut, shut.undo), shut);
            await tap(t, await center(t, '.undo-bar button')); is('Deshacer se toca bien', await t.eval('window.__undo') === 1);
            await t.eval(`switchTab('home');document.dispatchEvent(new Event('visibilitychange'));switchTab('routines')`); const still = !(await at(t)).upd; await t.eval('showUpdateBar()');
            is('cerrado no vuelve solo; con otra versión, sí', still && !!(await settle(t)).upd);
        }
    }),

    group('Un botón no se mueve mientras lo toco', async (ok) => {
        const { t } = await phone(); await t.eval(`switchTab('routines');startRestTimer(90)`); await settle(t);
        const box = () => t.eval(`document.querySelectorAll('.rest-timer-adj')[1].getBoundingClientRect().top`), wrong = [];
        await finger(t, 150, { y: 300, still: true }); await quiet(t); await settle(t);
        for (let i = 0; i < 3; i++) {
            const e0 = await t.eval('state.restEnd');
            // La tarjeta está subiendo, a cámara lenta: así el dedo cae en el botón y no donde estaba recién
            await t.eval(`showNav();document.querySelectorAll('.bottom-nav,.rest-timer').forEach(e=>e.getAnimations().forEach(a=>{a.playbackRate=.06}))`); await sleep(50);
            const b0 = await box(); await sleep(80); if (near(b0, await box())) wrong.push('no estaba subiendo');
            const [x, y] = await center(t, '.rest-timer-adj', 1); await touch(t, 'touchStart', x, y); await sleep(30); const a = await box(); await sleep(200); const c = await box();
            await touch(t, 'touchEnd'); await t.until('state.restEnd!==' + e0, 3000); const got = await t.eval('state.restEnd') - e0; await sleep(150);
            await t.eval(`document.querySelectorAll('.bottom-nav,.rest-timer').forEach(e=>e.getAnimations().forEach(a=>{a.playbackRate=1}))`); const m = await settle(t);
            if (!near(a, c) || got !== 15000 || !air(m, m.rest)) wrong.push([a, c, got, m]);
            await t.eval(REST(90)); await finger(t, 150, { y: 300, still: true }); await quiet(t); await settle(t);
        }
        ok('se queda quieto, el toque cae en él y después termina de subir', wrong.length === 0, wrong);
        await t.eval(`showNav()`); await settle(t); const [x, y] = await center(t, '.rest-timer-adj', 0), e0 = await t.eval('state.restEnd');
        await touch(t, 'touchStart', x, y); for (let i = 1; i < 10; i++) { await sleep(16); await touch(t, 'touchMove', x, y - i * 16); } await sleep(150); await touch(t, 'touchEnd'); await sleep(200); const e1 = await t.eval('state.restEnd');
        await finger(t, 120, { y: 300, still: true }); await quiet(t); const m = await settle(t);
        ok('si arrastra desde un botón no lo toca, y después la barra sigue andando', e0 === e1 && m.away, [e1 - e0, m]);
        // Se borra lo que estaba tocando (Deshacer dura 5 s): no queda trabada
        await t.eval(`showNav();undoBar('Serie borrada',()=>{})`); await settle(t); const [ux, uy] = await center(t, '.undo-bar span'); await touch(t, 'touchStart', ux, uy); await sleep(30); await t.eval(`document.querySelector('.undo-bar').remove()`); await touch(t, 'touchEnd');
        await finger(t, 120, { y: 300, still: true }); await quiet(t); ok('y si el aviso se va mientras lo toca, tampoco queda trabada', (await settle(t)).away);
    }),

    group('Un entreno entero, con la barra yendo y viniendo', async (ok) => {
        const { t } = await phone({ height: 640 });
        await t.eval(`switchTab('routines');window.__hits=[];document.addEventListener('click',(e)=>{const x=e.target.closest('button,a,input')||e.target;__hits.push(x.className+'|'+x.textContent)},true)`);
        const total = await t.eval(`document.querySelectorAll('#view-routines .rt-set-check').length`), hidden = [], covered = [], lost = []; let taps = 0;
        for (let i = 0; i < total; i++) {
            const where = () => t.eval(`(()=>{const e=document.querySelectorAll('#view-routines .rt-set-check')[${i}],r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=y>0&&y<innerHeight?document.elementFromPoint(x,y):null;return{x,y,free:hit===e,h:innerHeight}})()`);
            let s = await where();
            // Se acerca con el dedo hasta que se ve; en la mitad de las series, además, baja o sube un poco antes de tocar
            const reach = async () => { for (let k = 0; k < 14 && !s.free; k++) { await finger(t, Math.max(-260, Math.min(260, Math.round(s.y - s.h * 0.4) + (k % 2 ? 0 : 30))), { x: 30, y: s.y > s.h * 0.4 ? 330 : 120, steps: 6, ms: 12, still: true }); await quiet(t); s = await where(); } };
            await reach(); if (i % 2) { await finger(t, i % 4 === 1 ? 70 : -70, { x: 30, y: i % 4 === 1 ? 300 : 150, steps: 6, still: true }); await quiet(t); s = await where(); await reach(); }
            if (!s.free) { covered.push(i); continue; }
            hidden.push((await at(t)).away); await tap(t, [s.x, s.y]); taps++;
            if (await t.eval(`document.querySelectorAll('#view-routines .rt-set-row.done').length`) !== i + 1) lost.push(i);
            await sleep(120); await quiet(t);
            // La serie que sigue queda por encima de la tarjeta
            const next = await t.eval(`(()=>{const r=[...document.querySelectorAll('#view-routines .rt-set-row')].find(x=>!x.classList.contains('done'))||document.querySelector('#view-routines .rt-finish');return r.getBoundingClientRect().bottom})()`), m = await at(t);
            if (m.rest && next > m.rest.t - 6 && next < m.h + 200) covered.push(['después de la ' + i, Math.round(next), Math.round(m.rest.t), m.away]);
        }
        const hits = await t.eval('__hits');
        ok(`las ${total} series quedan hechas, ninguna perdida`, taps === total && lost.length === 0, [taps, lost, covered]);
        ok('ningún toque cayó en otro botón', hits.length === total && hits.every((x) => x.startsWith('rt-set-check')), hits.filter((x) => !x.startsWith('rt-set-check')));
        ok('la serie que sigue nunca queda detrás del descanso', covered.length === 0, covered);
        ok('la barra estuvo escondida en unas y a la vista en otras', hidden.filter(Boolean).length > 4 && hidden.filter((x) => !x).length > 4, hidden);
        for (let k = 0; k < 12 && !await t.eval(`(()=>{const e=document.querySelector('.rt-finish'),r=e.getBoundingClientRect(),y=r.top+r.height/2;return y>0&&y<innerHeight&&document.elementFromPoint(r.left+r.width/2,y)===e})()`); k++) { await finger(t, 220, { x: 30, y: 330, still: true }); await quiet(t); }
        await settle(t); const before = await t.eval('state.sessions.length'); await tap(t, await center(t, '.rt-finish')); await t.until('state.sessions.length>' + before, 5000);
        const s = await t.eval(`(()=>{const s=JSON.parse(localStorage.getItem('bm-sessions'));return[s.length,s[0].date===todayStr(),s[0].exercises.reduce((n,e)=>n+e.sets.length,0)]})()`);
        ok('se guarda un entreno con todas, sin repetir ninguna', s[0] === before + 1 && s[1] && s[2] === total, [before, total, s]);
        await t.eval(`document.querySelectorAll('.modal,.fv-modal').forEach(x=>x.remove())`);
        ok('y el descanso se cierra', !(await at(t)).rest && await t.eval(`getComputedStyle(document.documentElement).getPropertyValue('--rest-h')`) === '0px');
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Avisos de una sola vez, para quien ya usaba la app', async (ok) => {
        const { t } = await phone({ width: 320, height: 640 }); await visible(t); await t.eval(`localStorage.removeItem('bm-tip-me');localStorage.removeItem('bm-tip-rest')`); await t.go();
        const tip = `document.querySelector('.me-tip')`; const came = await t.until(`!!${tip}`, 10000);
        const box = await t.eval(`(()=>{const r=${tip}.getBoundingClientRect(),a=document.getElementById('app-avatar').getBoundingClientRect();return{text:${tip}.textContent,pe:getComputedStyle(${tip}).pointerEvents,in:r.left>=0&&r.right<=innerWidth,below:r.top>=a.bottom-1,near:r.top-a.bottom<14}})()`);
        ok('al abrir, junto al avatar: "Tu perfil ahora está acá"', came && box.text === 'Tu perfil ahora está acá' && box.pe === 'none' && box.in && box.below && box.near, box);
        await t.until(`localStorage.getItem('bm-tip-me')==='1'`, 6000); const stays = await t.eval(`!!${tip}`); await t.until(`!${tip}`, 9000); ok('se va solo', stays);
        await t.go(); await sleep(1700); ok('la próxima vez que abre ya no está', await t.eval(`!${tip}`));
        await t.eval(`switchTab('routines');startRestTimer(90)`); const m = await settle(t); const r = await t.eval(`(()=>{const p=document.querySelector('.rest-timer-tip').getBoundingClientRect(),b=[...document.querySelectorAll('.rest-timer button')].map(x=>x.getBoundingClientRect());return{text:document.querySelector('.rest-timer-tip').textContent.replace(/\\u00a0/g,' '),free:b.every(x=>x.top>=p.bottom),right:p.right}})()`);
        ok('en el primer descanso dice dónde quedaron el sonido y los avisos, sin tapar botones', r.text === 'El sonido y los avisos ahora están en Perfil → Configuración' && r.free && r.right <= m.rest.r, r);
        await t.until(`localStorage.getItem('bm-tip-rest')==='1'`, 6000); await t.eval('startRestTimer(60)'); const second = await t.eval(`!document.querySelector('.rest-timer-tip')`); await t.go(); await t.eval(`switchTab('routines');startRestTimer(60)`);
        ok('en los demás, no', second && await t.eval(`!document.querySelector('.rest-timer-tip')`));
        ok('esas marcas no van en la copia', await t.eval(`!/bm-tip-/.test(JSON.stringify(buildBackup()))`));
        await t.eval(`stopRestTimer();localStorage.removeItem('bm-tip-me')`); await t.go(); await t.eval(`openLibrary&&openLibrary()`).catch(() => { }); await t.eval(`showUpgradeModal&&showUpgradeModal()`).catch(() => { });
        const layer = await t.eval(`!!backTopLayer()`); await sleep(1800); const waits = await t.eval(`!${tip}`); await t.eval(`(()=>{for(let i=0;i<4&&backTopLayer();i++)backCloseLayer(backTopLayer())})()`);
        ok('con una ventana abierta espera a que se cierre', layer && waits && await t.until(`!!${tip}`, 5000), [layer, waits]);
        await t.eval(`switchTab('profile')`); ok('si entra a Perfil se da por visto', await t.eval(`!${tip}&&localStorage.getItem('bm-tip-me')==='1'`));
        // Alguien que empieza hoy no tiene nada que buscar
        const q = await b.phone({ env: makeEnv(), width: 360, height: 740 }), n = await q.tab(); await visible(n); await n.go();
        await n.eval(`localStorage.setItem('bm-terms-ok',TERMS_VERSION);Object.assign(onbData,{name:'Prueba',age:'30',weight:'80',height:'178',sex:'M',level:'intermedio',goal:'muscle',days:4,wantsNutrition:true,country:'Argentina'});finishOnboarding()`);
        await sleep(1700); await n.eval(`startRestTimer(60)`); const fresh = await n.eval(`!document.querySelector('.me-tip,.rest-timer-tip')`); await n.eval('stopRestTimer()'); await n.go(); await sleep(1700);
        ok('a quien empieza no se le muestran, ni al volver a abrir', fresh && await n.eval(`!!state.user&&!document.querySelector('.me-tip')`));
        ok('sin errores en la página', t.errors.length + n.errors.length === 0, [t.errors, n.errors]);
    }),

    group('Esos avisos salen una sola vez, aunque se bloquee el teléfono, y el del descanso se va sin mover los botones', async (ok) => {
        const { t } = await phone(), TIP = `!!document.querySelector('.rest-timer-tip')`, ME = `!!document.querySelector('.me-tip')`, again = (k) => t.eval(`localStorage.removeItem('bm-tip-${k}')`); await visible(t);
        const lock = (on) => t.eval(`Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'${on ? 'hidden' : 'visible'}'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>${on}});document.dispatchEvent(new Event('visibilitychange'))`);
        await again('me'); await t.go(); const me = await t.until(ME); await lock(true); await t.go(); await sleep(1700); ok('"Tu perfil ahora está acá": abre la app y bloquea enseguida; la próxima vez ya no está', me && !await t.eval(ME));
        await again('rest'); await t.eval(`switchTab('routines');startRestTimer(60)`); const first = await t.eval(TIP); await lock(true); await lock(false); const next = []; for (let i = 0; i < 3; i++) { await t.eval('startRestTimer(60)'); next.push(await t.eval(TIP)); }
        ok('el del descanso: bloquea apenas empieza el primero, y en los demás ya no está', first && !next.includes(true), [first, next]);
        await again('rest'); await t.eval(`startRestTimer(60)`); const t0 = Date.now(), gone = await t.until('!' + TIP, 30000), secs = (Date.now() - t0) / 1000; ok('con la pantalla prendida se va solo a los 6 segundos, y el descanso sigue', gone && secs > 5.5 && await t.eval('!!state.restInterval'), secs);
        // Cerca del final y con la barra escondida: al achicarse la tarjeta volvía la barra, y los botones subían. Acá se va cuando lo dice la prueba
        await t.eval(`{const st=setTimeout;setTimeout=(f,ms,...a)=>ms===6000?(window.__leave=f,0):st(f,ms,...a)}`);
        const spots = () => t.eval(`[...document.querySelectorAll('.rest-timer button')].map(x=>{const r=x.getBoundingClientRect();return Math.round(r.left)+','+Math.round(r.top)}).join(' ')`);
        const low = async () => { await again('rest'); await t.eval('startRestTimer(300)'); await bottom(t); await t.eval('document.body.scrollTop-=220'); await quiet(t); await finger(t, 160, { x: 30, y: 330, still: true }); await quiet(t); await t.eval('document.body.scrollTop+=navLeft()-40'); await settle(t); return t.eval(`document.body.classList.contains('nav-away')&&${TIP}&&Math.round(navLeft())===40`); };
        const there = await low(), was = await spots(); await t.eval('__leave()'); await settle(t); await sleep(200); await settle(t); const now = await spots();
        ok('se va cerca del final de la pantalla: −15, +15 y Saltar quedan donde estaban', there && !await t.eval(TIP) && was === now, [there, was, now]);
        for (const [i, name, moved] of [[0, '−15', -15], [1, '+15', 15], [2, 'Saltar', null]]) {
            const ready = await low(), end = await t.eval('state.restEnd'), [x, y] = await center(t, '.rest-timer button', i); await touch(t, 'touchStart', x, y); await sleep(60); await t.eval('__leave()'); await sleep(150); await touch(t, 'touchEnd'); await sleep(300);
            const e = await t.eval('state.restEnd'); ok(`con el dedo en ${name} justo cuando se va, el toque vale`, ready && !await t.eval(TIP) && (moved === null ? e === null : e - end === moved * 1000), [ready, e && e - end]);
        }
        const ready = await low(), end = await t.eval('state.restEnd'), [x, y] = await center(t, '.rest-timer button', 1); for (let i = 0; i < 6; i++) { if (i === 2) await t.eval('__leave()'); await touch(t, 'touchStart', x, y); await sleep(40); await touch(t, 'touchEnd'); await sleep(200); }
        ok('seis toques seguidos en +15 mientras se va: suma los seis, y sigue en Rutinas', ready && await t.eval('state.restEnd') - end === 90000 && await t.eval('state.tab') === 'routines', [ready, await t.eval('state.restEnd') - end, await t.eval('state.tab')]);
        await t.eval('startRestTimer(60)'); const mid = await settle(t); ok('en el descanso siguiente el lugar reservado es el de la tarjeta, sin el cartel', near(await t.eval(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rest-h'))`), mid.rest.b - mid.rest.t + 10, 1), mid.rest);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('El link del alumno sigue sin barra', async (ok) => {
        const env = makeEnv(), coach = await makeCoach(b, env, 'Ana', ['Prueba'], [{ name: 'Día 1', exercises: [{ name: 'Prensa', kind: 'strength', sets: 3, reps: '8' }] }]);
        const p = await b.phone({ env, width: 360, height: 740 }), t = await p.tab(); await t.go(APP + '?r=' + coach.shares[0].token); await t.until(`document.body.classList.contains('no-nav')`, 10000);
        const m = await t.eval(`(()=>{undoBar('Listo',()=>{});const g=(s)=>getComputedStyle(document.querySelector(s)),u=document.querySelector('.undo-bar').getBoundingClientRect();return{nav:g('.bottom-nav').display,head:g('.app-header').display,pad:g('#app').paddingBottom,fade:getComputedStyle(document.getElementById('app'),'::after').display,undo:innerHeight-u.bottom,tip:!!document.querySelector('.me-tip')}})()`);
        ok('sin encabezado ni barra, con los mismos espacios de antes', m.nav === 'none' && m.head === 'none' && m.pad === '72px' && near(m.undo, 84) && m.fade === 'none' && !m.tip, m);
        await t.eval(`document.querySelectorAll('.terms-gate').forEach(x=>x.remove())`); await finger(t, 200, { still: true }); await quiet(t); const d = await settle(t);
        ok('y al bajar, "Deshacer" no se mueve', d.y > 100 && near(d.h - d.undo.b, 84), [d.y, d.undo]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('El pulso, una PC y sin animaciones', async (ok) => {
        const { t } = await phone({ width: 320 });
        await t.eval(`state.watch.connected=true;state.watch.lastHr=128;switchTab('routines')`); await sleep(100); const hit = [];
        for (const w of [320, 360, 430]) { await size(t, w); await sleep(60); const x = await t.eval(`(()=>{const h=document.querySelector('.hr-widget').getBoundingClientRect(),a=document.getElementById('app-avatar').getBoundingClientRect();return[a.left-4-h.right,h.left,h.width]})()`); if (x[0] < 0 || x[1] < 0 || !x[2]) hit.push([w, ...x]); }
        ok('el pulso queda a la izquierda del avatar, sin taparlo', hit.length === 0, hit);
        const pc = await b.phone({ env: makeEnv(), width: 1280, height: 800 }), k = await pc.tab(); await k.go(); await k.eval(seed(6)); await k.go();
        await k.eval(`switchTab('routines');startRestTimer(90);showUpdateBar();undoBar('Serie borrada',()=>{})`); const m = await settle(k), all = [m.nav, m.rest, m.upd, m.undo];
        ok('en una PC, todo centrado y del mismo ancho (480)', all.every((r) => near(r.r - r.l, 480) && near((r.l + r.r) / 2, 640, 8)) && clash(m).length === 0, all);
        await t.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await t.eval(`startRestTimer(90);showUpdateBar();undoBar('Listo',()=>{})`);
        const still = await t.eval(`['.bottom-nav','.rest-timer','#upd-bar','.undo-bar','.nav-item.mid'].filter(s=>{const c=getComputedStyle(document.querySelector(s));return c.transitionDuration.split(',').some(x=>parseFloat(x)>0)||(s==='.rest-timer'&&c.animationName!=='none')})`);
        ok('con "reducir movimiento" nada se anima', still.length === 0, still);
        ok('sin errores en la página', t.errors.length + k.errors.length === 0, [t.errors, k.errors]);
    })
]);
await b.close();
end();
