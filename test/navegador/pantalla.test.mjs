// La pantalla del iPhone con la app instalada: iOS la da corta (termina 59 puntos antes del borde) y la agranda sola si el
// documento mide 100vh. Acá se imita con las medidas tomadas en un iPhone de 852 de alto con iOS 27.2.1: 793 → 852.
// Chrome no conoce -webkit-touch-callout, no deja imitar una app instalada, y para él 100vh es el alto de la ventana (en el
// iPhone es el de la pantalla). A la app que carga se le cambian esas tres cosas en el CSS, solo en los casos que las cumplen.
import { browser, ready, sleep, suite } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('la pantalla del iPhone');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const WAIT = 3200;   // la app mira a los 2,5 s de que la pantalla quedó quieta

// Un iPhone con la app abierta. installed: desde el ícono. grows: iOS agranda la pantalla cuando el documento mide lo que ella
async function iphone({ installed = true, grows = true, ios = true } = {}) {
    const swap = (text, re, by) => { if (!re.test(text)) throw new Error('no encontré ' + re); return text.replace(re, by); };
    const edit = (file, text) => {
        if (ios) text = swap(text, /@supports \(-webkit-touch-callout: none\)/, '@supports (display: block)');
        return installed ? swap(text, /(@supports [^{]+\{\s*)@media \(display-mode: standalone\)([^}]+height: )100vh/, '$1@media all$2852px') : text;
    };
    const { t } = await ready({
        phone: async (o) => { const p = await b.phone({ ...o, ua: UA, width: 393, height: 793, edit }), tab = p.tab; p.tab = async () => {
            const x = await tab();
            await x.cdp('Emulation.setSafeAreaInsetsOverride', { insets: { top: installed ? 59 : 0, bottom: installed ? 34 : 0 } });
            await x.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'standalone',{get:()=>${installed}});${ios ? `{const s=CSS.supports;CSS.supports=function(a,b){return a==='-webkit-touch-callout'||s.apply(CSS,arguments)}}` : ''}` });
            return x;
        }; return p; }
    }, {}, 4);
    const size = (height) => t.cdp('Emulation.setDeviceMetricsOverride', { width: 393, height, screenWidth: 393, screenHeight: 852, deviceScaleFactor: 2, mobile: true });
    const open = async () => { await size(793); await t.go(); if (grows && await t.eval(`document.documentElement.offsetHeight`) >= 852) { await sleep(300); await size(852); } };
    await open();
    const now = () => t.eval(`(()=>{const r=document.documentElement,n=document.querySelector('.bottom-nav'),b=n.getBoundingClientRect();return{window:innerHeight,html:r.offsetHeight,body:document.body.clientHeight,off:r.classList.contains('vh-off'),short:r.classList.contains('short-screen'),bar:Math.round(b.bottom),gap:Math.round(innerHeight-b.bottom),at:Math.round(scrollY)}})()`);
    // El último botón de Perfil, con la pantalla bajada hasta el final: ¿queda arriba de la barra?
    const last = () => t.eval(`(()=>{switchTab('profile');document.body.scrollTop=1e6;const l=[...document.querySelectorAll('#view-profile button,#view-profile a')].filter(x=>x.getClientRects().length).pop().getBoundingClientRect();return Math.round(document.querySelector('.bottom-nav').getBoundingClientRect().top-l.bottom)})()`);
    return { t, size, now, last, open };
}

await Promise.all([
    group('Instalada, y la pantalla crece (lo medido en el iPhone)', async (ok) => {
        const p = await iphone(); await sleep(WAIT); let m = await p.now();
        ok('la app ocupa las 852', m.window === 852 && m.html === 852 && m.body === 852 && !m.off && !m.short, m);
        ok('la barra flota sobre el margen de abajo del iPhone', m.gap === 34, m);
        ok('el último botón de Perfil no queda tapado', await p.last() >= 0, await p.last());
        // El teclado achica la ventana: no es la pantalla corta
        await p.t.eval(`switchTab('home');document.querySelector('#view-home input').focus()`); await p.size(605); await sleep(WAIT); m = await p.now();
        ok('con el teclado abierto no se toca nada', !m.off && !m.short && m.html === 852, m);
        await p.t.eval(`document.activeElement.blur()`); await p.size(852); await sleep(WAIT); m = await p.now();
        ok('al cerrarlo sigue entera y en su lugar', m.window === 852 && m.html === 852 && !m.off && !m.short && m.at === 0, m);
        await p.open(); await sleep(WAIT); m = await p.now();
        ok('al volver a abrirla, igual', m.html === 852 && m.gap === 34 && !m.off && !m.short, m);
        ok('sin errores en la página', p.t.errors.length === 0, p.t.errors);
    }),

    group('Instalada, y la pantalla no crece (plan B)', async (ok) => {
        const p = await iphone({ grows: false }); await p.t.until(`document.documentElement.classList.contains('short-screen')`); let m = await p.now();
        ok('se saca el 100vh: nada queda fuera de la pantalla', m.off && m.html === 793 && m.body === 793 && m.at === 0, m);
        ok('la barra no suma el margen de abajo: esa zona ya quedó afuera', m.short && m.gap === 12, m);
        ok('el último botón de Perfil se puede tocar', await p.last() >= 0, await p.last());
        for (const [theme, color] of [['dark', 'rgb(10, 10, 11)'], ['light', 'rgb(243, 244, 246)']]) {
            await p.t.eval(`setThemePref('${theme}')`); await sleep(400);
            // Lo que iOS pinta debajo es el color del fondo: la sombra de la barra y el degradado tienen que terminar antes del borde
            const c = await p.t.eval(`(()=>{const g=getComputedStyle(document.querySelector('.bottom-nav')),px=g.boxShadow.match(/-?[\\d.]+px/g).map(parseFloat);return[getComputedStyle(document.documentElement).backgroundColor,getComputedStyle(document.getElementById('app'),'::after').backgroundImage,px[1]+px[2]+px[3]]})()`);
            ok('nada se corta contra lo que iOS pinta debajo (' + theme + ')', c[0] === color && c[1].startsWith('linear-gradient(0deg, ' + color) && c[2] <= 12, c);
        }
        ok('sin errores en la página', p.t.errors.length === 0, p.t.errors);
    }),

    group('Sin instalar, o en un Android: no cambia nada', async (ok) => {
        for (const [name, o] of [['iPhone en Safari', { installed: false }], ['otro sistema, instalada', { ios: false }]]) {
            const p = await iphone({ ...o, grows: false }); await sleep(WAIT); const m = await p.now();
            ok(name + ': el alto y la barra, como siempre', m.html === 793 && m.body === 793 && !m.off && !m.short && m.gap === (o.installed === false ? 12 : 34), m);
        }
    })
]);
await b.close();
end();
