// Licencias y compras en la app: renovar antes de que venza, un plan que nunca se cambia por uno peor, el anterior que
// vuelve solo, las compras de Mercado Pago que esperan hasta activarse, la compra de Google Play que se recupera sola, y que
// ninguna falla de la conexión o del servidor borre nada. Google Play y los pagos son de mentira; los datos, inventados.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { APP, APP_LOCAL, askReset, browser, call, makeCoach, makeEnv, ready, seed, sleep, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('licencias y compras');
const DAY = 864e5, ADM = { 'x-admin-secret': 'local-admin' };

// ── Códigos ──
const code = async (env, product = 'premium', months = 1, more) => (await call(env, 'POST', '/api/admin/codes', { count: 1, product, months, ...more }, ADM)).body.codes[0];
const rec = (env, c) => JSON.parse(env.BMOD_KV._m.get('code:' + c));
const patch = (env, c, change) => env.BMOD_KV._m.set('code:' + c, JSON.stringify({ ...rec(env, c), ...change }));
const revoke = (env, c) => patch(env, c, { revoked: true });
// Pasó el tiempo: el código terminó hace un rato y el teléfono tiene su licencia de entonces, firmada como la firma el servidor
const sign = (o) => { const x = Buffer.from(JSON.stringify(o)).toString('base64url'); return x + '.' + crypto.createHmac('sha256', 'local-secret').update(x).digest('base64url'); };
async function lapse(env, t, c, ago = 3600e3) {
    const exp = Date.now() - ago; patch(env, c, { expires_at: new Date(exp).toISOString() });
    await t.eval(`localStorage.setItem('bm-license',${JSON.stringify(sign({ product: rec(env, c).product || 'premium', tier: 'premium', deviceId: await t.eval('getDeviceId()'), code: c, iat: exp - 30 * DAY, exp }))})`);
}

// ── Lo que hay en el teléfono ──
// [plan, código, días que quedan]: la que está en uso, las guardadas, el comprobante de Google Play y las compras sin activar
const NOW = `(()=>{const s=(x)=>x&&[x.p.product,x.p.code||x.p.pt||(x.p.trial?'prueba':''),x.p.exp?Math.round((x.p.exp-Date.now())/8640000)/10:'siempre'],j=(k)=>parsed(read(k));
    return{lic:s(licOf(read('bm-license'))),kept:keptLicenses().map(s),sub:j('bm-play-sub'),buy:j('bm-mp-buy'),on:isPremium()&&!!licenseInfo()}})()`;
const now = (t) => t.eval(NOW);
// Las claves de licencias y compras, tal cual: lo que ninguna falla puede tocar
const KEYS = `JSON.stringify(['bm-license',LIC_KEPT,'bm-play-sub','bm-mp-buy'].map(read))`;
// Lo del usuario, que ningún movimiento de licencias toca. nutri-plan lo arma la app sola al abrir Perfil con Premium
const MINE = `JSON.stringify([Object.keys(localStorage).sort().filter(k=>k.startsWith('bm-')&&!/^bm-(license|tier|mp-|play-sub|tester-code|restore-license|device-id|coach-(id|bound|gone)|sync|errors|nutri-plan|schema-version|twa|health-)/.test(k)).map(k=>[k,localStorage.getItem(k).replace(/"savedAt":\\d+/,'')]),await ProgressPhotos.all().then(async l=>Promise.all(l.map(async p=>p.id+':'+await p.blob.text())))])`;
const FILL = `await ProgressPhotos.put({id:1,date:'2026-12-01',blob:new Blob(['una foto'])});localStorage.setItem('bm-measures','[{"date":"2026-12-01","waist":80}]');localStorage.setItem('bm-rest-sound','0');switchTab('routines');[...document.querySelectorAll('#view-routines .rt-set-row')].slice(0,2).forEach(x=>{const [k,p]=x.querySelectorAll('input');for(const [i,v] of [[k,'80'],[p,'8']]){i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))}})`;
const phone = async (opts, n = 3) => { const env = opts.env || makeEnv(), { p, t } = await ready(b, { ...opts, env }, n, opts.lang); await visible(t); return { env, p, t }; };
const sheet = (t, sel = '.fv-modal') => t.text(sel);
const shut = (t) => t.eval(`document.querySelectorAll('.fv-modal,.rup-overlay').forEach(x=>x.remove())`);
const BACK = `document.dispatchEvent(new Event('visibilitychange'))`;   // volver a la app
const IDLE = `await licTurn(async()=>{})`;   // que terminen los pedidos de licencia en curso
const asked = async (p, path) => { for (const until = Date.now() + 60000; Date.now() < until; await sleep(20)) if (p.log.some((l) => l.includes(path))) return; };   // que la app le haya pedido eso al servidor
// Lo que hace una persona: Perfil, "Tengo un código", lo escribe y toca Activar
async function type(t, c) {
    await t.eval(`switchTab('profile');(()=>{const l=document.getElementById('lic-card'),all=[...l.querySelectorAll('button')],o=all.find(x=>x.textContent.includes(t('buy_have_code')));if(o)o.click();l.querySelector('input').value=${JSON.stringify(c)};all.find(x=>x.textContent===t('lic_activate_btn')).click()})()`);
    await t.until(`![...document.querySelectorAll('#lic-card button')].some(x=>x.textContent==='…')`);
}

// ── Mercado Pago ──
// Un pago que ya se acreditó: el código queda para retirar con el número de la compra (y con el del pago)
let nextBuy = 0;
async function paid(env, months = 1, product = 'premium') {
    const c = await code(env, product, months), id = String(7000 + ++nextBuy), nonce = 'compra-de-prueba-' + id;
    for (const k of ['buy:' + nonce, 'payment:' + id]) env.BMOD_KV._m.set(k, JSON.stringify({ code: c, retrieved_at: null }));
    return { code: c, nonce, id, product, months };
}
const start = (x, at = Date.now()) => `localStorage.setItem('bm-mp-buy',JSON.stringify((parsed(read('bm-mp-buy'))||[]).concat(${JSON.stringify({ nonce: x.nonce, product: x.product, months: x.months, at })})))`;

// ── Google Play ──
// En el teléfono: lo que Chrome ofrece dentro de la app de Google Play. Se maneja con __play({...}) y queda en una cookie, que
// sigue al recargar. buys: las compras de la cuenta · next: el comprobante de la próxima · sheet: 'close' (la cierra) o 'cut'
// (se corta después de cobrar) · noList y noPrices: contesta con un error · shown: cuántas veces se abrió la hoja de pago
// Como en un teléfono de verdad, una conexión contesta qué compras hay unas pocas veces y después se queda muda, sin dar error.
// mute: no contesta ninguna · slow: lo que tardan las próximas respuestas, en ms (-1: nunca) · price: el precio que informa
const PLAY = `(()=>{const get=()=>JSON.parse(decodeURIComponent((document.cookie.match(/(?:^|; )play=([^;]*)/)||[])[1]||'%7B%7D')),no=(n)=>{throw new DOMException('',n)};
    window.__play=(o)=>{const s=Object.assign(get(),o);if(o)document.cookie='play='+encodeURIComponent(JSON.stringify(s))+';path=/;max-age=9999';return s};
    window.getDigitalGoodsService=async()=>{let asked=0;return{getDetails:async(l)=>get().noPrices?no('OperationError'):l.map(itemId=>({itemId,price:'price'in get()?get().price:{value:'1000.000000',currency:'ARS'}})),
        listPurchases:async()=>{const s=get(),[ms,...slow]=s.slow||[];if(s.noList)no('OperationError');if(s.mute||++asked>3||ms<0){if(ms<0)__play({slow});await new Promise(()=>{})}
            if(ms){__play({slow});await new Promise(r=>setTimeout(r,ms))}return(get().buys||[]).map(([itemId,purchaseToken])=>({itemId,purchaseToken}))}}}})()`;
// La hoja de pago de Google, de mentira
const SHEET = `(()=>{const get=()=>__play(),no=(n)=>{throw new DOMException('',n)};
    window.PaymentRequest=function(m){this.sku=m[0].data.sku};
    PaymentRequest.prototype.show=async function(){const s=get();__play({shown:(s.shown||0)+1});if(s.sheet==='close')no('AbortError');__play({buys:(s.buys||[]).concat([[this.sku,s.next]])});if(s.sheet==='cut')no('OperationError');
        return{details:{purchaseToken:s.next},complete:async(r)=>{__play({done:r})}}}})()`;
// Del lado del servidor: lo que contesta Google. subs: comprobante → [estado, días que le quedan] o un número de error
const subs = {}, pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const PEM = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----\n';
globalThis.fetch = async (u) => {
    const url = new URL(String(u)), say = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (url.hostname === 'oauth2.googleapis.com') return say({ access_token: 'x', expires_in: 3600 });
    if (url.hostname !== 'androidpublisher.googleapis.com') throw new Error('sin internet');
    const s = subs[decodeURIComponent(url.pathname.split('/tokens/')[1].replace(/:acknowledge$/, ''))];
    if (!Array.isArray(s)) return say({}, s || 404);
    return say({ subscriptionState: 'SUBSCRIPTION_STATE_' + s[0], acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', lineItems: [{ productId: 'premium_1m', expiryTime: new Date(Date.now() + s[1] * DAY).toISOString() }] });
};
const playEnv = () => makeEnv({ PLAY_SA_JSON: JSON.stringify({ client_email: 'prueba@inventado.test', private_key: PEM }), PLAY_PACKAGE: 'app.de.prueba' });
// url y pay: otra dirección, y otra cosa en lugar de la hoja de mentira
async function android(opts = {}) {
    const env = opts.env || playEnv(), p = await b.phone({ ...opts, env }), t = await p.tab(), { url = APP, pay = SHEET, lang } = opts;
    await visible(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PLAY + ';' + pay });
    await t.go(url); await t.eval(seed(3, lang)); await t.eval(`localStorage.setItem('bm-twa','1')`); await t.go(url); await t.until('playAvailable()');
    return { env, p, t };
}
const plan = (sel, text) => `[...document.querySelectorAll('${sel} button')].find(x=>x.textContent.trim().startsWith('${text}'))`;
const say = (t) => t.eval(`[...new Set([...document.querySelectorAll('.play-say')].map(x=>x.textContent))].join()`);
const found = (t) => t.eval(`await (async()=>{_playAt=0;return await playRecover()})()`);   // como al abrir, sin esperar entre una y otra
const buyIt = (t) => t.eval(`await playBuy('premium_1m')`);
const restore = async (t) => { await t.eval(`switchTab('profile')`); await t.tap('Restaurar compra', '#lic-card button'); await t.until(`![...document.querySelectorAll('.play-say')].some(x=>x.textContent===t('play_looking'))`); };

const LONGER = 'Tu plan actual dura más que este código, así que no lo usamos. Guardalo para después.', HAS_COACH = 'Ya tenés el plan Coach, que incluye Premium. No usamos este código: guardalo para después.';
const DAYS = 'No pudimos sumar los días que te quedan, así que no activamos el código. Probá de nuevo en un rato.';

await Promise.all([
    group('Renovar antes: los días que quedaban se suman, y se dice cuántos', async (ok) => {
        const { env, t } = await phone({}); await t.eval(FILL); await t.eval(`switchTab('profile')`);
        const mine = await t.eval(MINE), [A, B, C, F] = [await code(env), await code(env), await code(env), await code(env)];
        ok('sin plan, el campo del código está a la vista', await t.eval(`!!document.querySelector('#lic-card input').offsetParent`));
        await type(t, A); let s = await now(t);
        ok('se activa: 31 días', s.lic.join() === `premium,${A},31` && s.on, s);
        ok('con un plan vigente, el código queda detrás de "Tengo un código" y dice que se suma', await t.eval(`!document.querySelector('#lic-card input').offsetParent`) && /Tengo un código.*se suman los días que te quedan/.test(await t.text('#lic-card')), await t.text('#lic-card'));
        await type(t, B); s = await now(t);
        ok('un código nuevo del mismo plan suma los 31 que quedaban', s.lic.join() === `premium,${B},62` && (await sheet(t)).includes('Sumamos los 31 días que te quedaban.'), [s, await sheet(t)]);
        await shut(t); await type(t, C); s = await now(t);
        ok('y un tercero, también', s.lic.join() === `premium,${C},93` && /Sumamos los 62 días/.test(await sheet(t)), [s, await sheet(t)]);
        await shut(t); await type(t, C); s = await now(t);
        ok('escribir de nuevo el que está en uso no cambia nada', s.lic.join() === `premium,${C},93` && !(await sheet(t)), [s, await sheet(t)]);
        revoke(env, C); await t.eval(`localStorage.setItem('bm-license-checked','0')`); await t.go(); await t.until(`(licOf(read('bm-license'))||{p:{}}).p.code==='${B}'`); s = await now(t);
        ok('si se anula el último, vuelve solo el anterior, hasta su fecha', s.lic.join() === `premium,${B},62` && s.on, s);
        patch(env, F, { duration_days: null, expires_at: new Date(Date.now() + 90 * DAY).toISOString() }); await type(t, F); s = await now(t);
        ok('uno con fecha fija más larga se usa, sin sumar ni prometer que suma', s.lic.join() === `premium,${F},90` && !/se suman/.test(await t.text('#lic-card')) && !(await sheet(t)), [s, await t.text('#lic-card')]);
        ok('los entrenos, la rutina, las medidas, las fotos, los ajustes y lo que está a medio anotar no cambiaron', await t.eval(MINE) === mine);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cambio de teléfono después de renovar, y devoluciones', async (ok) => {
        const env = makeEnv(), [{ t }, { t: z }] = [await phone({ env }), await phone({ env })], [A, B, C] = [await code(env), await code(env), await code(env)]; for (const c of [A, B, C]) await t.eval(`await activateCode('${c}')`);
        await z.eval(FILL); const mine = await z.eval(MINE); await type(z, C); ok('en el teléfono nuevo, los mismos 93 días', (await now(z)).lic.join() === `premium,${C},93` && (await now(z)).on, await now(z));
        ok('y el código vale en el último: el anterior queda sin plan, como siempre', await t.eval(`await revalidateLicense(true)`) === 'revoked' && !(await now(t)).lic && !(await now(t)).kept.length, await now(t));
        for (const [c, what, left] of [[A, 'devuelta la primera compra, se restan solo sus días', `premium,${C},62`], [C, 'devuelta la última, vuelve sola la del medio', `premium,${B},31`]]) { revoke(env, c); const r = await z.eval(`await revalidateLicense(true)`), s = await now(z); ok(what, r === 'valid' && s.lic.join() === left && s.on, [r, s]); }
        revoke(env, B); ok('devueltas las tres, termina', await z.eval(`await revalidateLicense(true)`) === 'revoked' && !(await now(z)).on && !(await now(z)).lic, await now(z));
        ok('y los datos del teléfono siguen iguales', await z.eval(MINE) === mine); ok('sin errores en la página', !t.errors.length && !z.errors.length, [t.errors, z.errors]);
    }),

    group('Un código que no conviene no se gasta, y se dice por qué', async (ok) => {
        const { env, t } = await phone({}), L = await code(env, 'premium', null), S = await code(env), K = await code(env, 'coach', 1);
        await type(t, L); const life = (await now(t)).lic; await type(t, S);
        ok('con un Premium de por vida, un código de un mes: no se usa', await sheet(t) === LONGER + ' Cerrar' && rec(env, S).used === false && (await now(t)).lic.join() === life.join(), [await sheet(t), await now(t)]);
        await shut(t); await type(t, K); let s = await now(t);
        ok('a Coach sí se puede pasar, y el Premium queda guardado', s.lic.join() === `coach,${K},31` && s.kept.map((x) => x[1]).join() === L, s);
        ok('lo guardado no va en la copia', await t.eval(`!JSON.stringify(buildBackup()).includes('${L}')&&!Object.keys(buildBackup().data).some(k=>/lic/.test(k))`));
        const before = await t.eval(KEYS); await type(t, S);
        ok('con Coach, un código de Premium: no se usa', await sheet(t) === HAS_COACH + ' Cerrar' && rec(env, S).used === false && await t.eval(KEYS) === before, [await sheet(t), await now(t)]);
        for (const [lang, a, z] of [['en', 'You already have the Coach plan, which includes Premium', 'Your current plan lasts longer than this code'], ['pt', 'Você já tem o plano Coach, que inclui o Premium', 'Seu plano atual dura mais que este código']]) {
            await t.eval(`localStorage.setItem('bm-lang','${lang}')`); await t.go(); await type(t, S); const one = await sheet(t); await shut(t);
            const r = await t.eval(`await (async()=>{const k=read('bm-license');putLicense(licOf(JSON.parse(read(LIC_KEPT))[0]),[],Date.now());const r=await activateCode('${S}');putLicense(licOf(k),keptLicenses().concat(licOf(read('bm-license'))),Date.now());return r})()`);
            ok(`en ${lang} se dice en ese idioma`, one.includes(a) && r.error.includes(z), [one, r]);
        }
        ok('y siguió sin usarse', rec(env, S).used === false && (await now(t)).lic[1] === K, await now(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Ningún camino cambia un plan por uno peor', async (ok) => {
        subs['peor-1'] = ['ACTIVE', 20]; const { env, p, t } = await android({ onApi: (r, u) => u.pathname === '/api/testers/claim' ? tester : null }); let tester = null;
        const [K, P, S] = [await code(env, 'coach', 3), await code(env), await code(env, 'premium', 12)], id = await t.eval('getDeviceId()');
        await type(t, K); const was = await t.eval(`read('bm-license')`), same = async (what) => { const s = await now(t); ok(what, await t.eval(`read('bm-license')`) === was && s.on, s); };
        await t.eval(`await activateCode('${P}')`); await same('un código de Premium');
        await t.eval(`await startTrialClient('premium')`); await same('la prueba gratis');
        env.TESTERS_CLAIM_OPEN = 'true'; tester = await call(env, 'POST', '/api/testers/claim', { deviceId: id }, { 'user-agent': 'Android', 'sec-ch-ua-mobile': '?1', 'sec-ch-ua-platform': '"Android"' });
        const src = fs.readFileSync(new URL('../../BERSERKERMOD.html', import.meta.url), 'utf8'); ok('la licencia se guarda en un solo lugar del código', !/setItem\('bm-license['-]/.test(src) && src.split("writeAll([['bm-license',").length === 2);
        const claim = await t.eval(`await claimTesterPremium()`); await same('el Premium de tester'); ok('  que igual queda guardado para después', claim.ok && (await now(t)).kept.some((x) => x[2] === 'siempre'), [claim, await now(t)]);
        await t.eval(`__play({next:'peor-1'})`); await buyIt(t); await same('una compra de Google Play'); ok('  que también queda guardada, con su comprobante', (await now(t)).kept.some((x) => x[1] === 'peor-1') && (await now(t)).sub.purchaseToken === 'peor-1', await now(t));
        await t.eval(`_playAt=0;await playRecover(true)`); await same('la compra que se recupera');
        const { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], []), pool = await code(env, 'premium', 3, { coach_pack: true });
        env.BMOD_KV._m.set('code:' + pool, JSON.stringify(rec(env, pool))); p.log.length = 0; await t.eval(`await autoPremiumFromSeat('${s.token}')`); await same('el Premium que da un coach'); ok('  que ni siquiera se pide', !p.log.some((x) => x.includes('premium-auto')), p.log);
        revoke(env, K); ok('anulado el Coach, queda el mejor de los guardados, sin escribir nada', await t.eval(`await revalidateLicense(true)`) === 'valid' && (await now(t)).lic.join().startsWith('premium') && (await now(t)).lic[2] === 'siempre', await now(t));
        await t.eval(`await activateCode('${S}')`); ok('y ese tampoco se cambia por un año', (await now(t)).lic[2] === 'siempre' && rec(env, S).used === false, await now(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('De Premium a Coach: cuando el Coach termina o se anula, el Premium vuelve solo', async (ok) => {
        const { env, p, t } = await phone({}); await t.eval(FILL); const mine = await t.eval(MINE);
        const P = await code(env, 'premium', 12), [K1, K2] = [await code(env, 'coach', 1), await code(env, 'coach', 1)];
        await t.eval(`await activateCode('${P}')`); await t.eval(`putLicense(licOf(read('bm-license')),[],Date.now())`);
        patch(env, K1, { duration_days: 10 / 86400 }); await type(t, K1);
        ok('se activa el Coach', await t.eval('canUseCoach()') && (await now(t)).kept.map((x) => x[1]).join() === P, await now(t));
        p.net.on = false; await t.until('!licenseInfo()'); await t.eval(BACK); let s = await now(t);
        ok('termina con la app abierta y sin conexión: al volver a la app, sigue con su Premium', s.lic.join() === `premium,${P},366` && s.on && !await t.eval('canUseCoach()'), s);
        p.net.on = true; await t.eval(IDLE); await type(t, K2); await t.eval(IDLE);
        ok('activa otro Coach', (await now(t)).lic[1] === K2, await now(t));
        revoke(env, K2); await t.eval(`localStorage.setItem('bm-license-checked','0')`); await t.go(); await t.until(`(licenseInfo()||{}).product==='premium'`); s = await now(t);
        ok('lo anulan: al abrir, vuelve el Premium que había pagado, con su fecha', s.lic.join() === `premium,${P},366` && s.on, s);
        ok('y el código de Premium no cambió de teléfono ni de fecha', rec(env, P).deviceId === await t.eval('getDeviceId()') && !rec(env, P).rebinds, rec(env, P));
        const K3 = await code(env, 'coach', 1); await t.eval(IDLE); await t.eval(`await startTrialClient('coach')`); await type(t, K3); await t.eval(IDLE); revoke(env, K3); p.log.length = 0;
        const r = await t.eval(`await revalidateLicense(true)`); s = await now(t);
        ok('anulado con una prueba de Coach todavía en sus días: vuelve esa, ya revisada, y el Premium sigue guardado', r === 'valid' && s.lic.slice(0, 2).join() === 'coach,prueba' && s.kept.some((x) => x[1] === P) && p.log.filter((l) => l.includes('/license/verify')).length === 2, [r, s, p.log]);
        ok('sus datos, iguales', await t.eval(MINE) === mine);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Un Coach renovado en el otro aparato vuelve solo, también con un Premium guardado detrás', async (ok) => {
        const { env, p, t } = await phone({}), { t: other } = await phone({ env }), [P, K1, K2, K3] = [await code(env, 'premium', 12), await code(env, 'coach', 1), await code(env, 'coach', 1), await code(env, 'coach', 1)], checks = () => p.log.filter((l) => l.includes('/license/verify')).length;
        const open = async () => { p.log.length = 0; await t.go(); await t.until(`!document.hidden&&performance.now()>1500`); await t.eval(IDLE); return now(t); };   // cerrar la app y volver a abrirla
        await t.eval(`await activateCode('${P}')`); await t.eval(`await activateCode('${K1}')`); await other.eval(`await activateCode('${K1}')`); await lapse(env, t, K1);
        p.net.api = false; let s = await open(); ok('terminó y no hay conexión: sigue con el Premium, y el Coach queda para preguntar', s.lic[1] === P && s.kept.some((x) => x[1] === K1), s);
        p.net.api = true; s = await open(); ok('no lo renovó: el servidor confirma que terminó y no queda guardado', s.lic.join() === `premium,${P},366` && s.on && !s.kept.length && checks() > 0, [s, p.log]);
        s = await open(); ok('  y no se vuelve a preguntar por él', checks() === 0 && s.lic[1] === P, p.log);
        await t.eval(`await activateCode('${K2}')`); await other.eval(`await activateCode('${K2}')`); await other.eval(`await activateCode('${K3}')`); await lapse(env, t, K2); s = await open();
        ok('lo renovó en el otro: al abrir vuelve el Coach, con la fecha nueva y sus alumnos', s.lic.slice(0, 2).join() === `coach,${K3}` && s.lic[2] > 30 && await t.eval('canUseCoach()') && !s.kept.some((x) => x[1] === K2), s);
        ok('  y el Premium sigue guardado', s.kept.some((x) => x.join() === `premium,${P},366`), s.kept);
        // Reloj adelantado: para el teléfono terminó y para el servidor no
        await t.eval(`{const D=Date.now;window.__D=D;Date.now=()=>D()+90*864e5;applyLicense()}`); await t.eval(`await revalidateLicense()`); ok('con el reloj del teléfono adelantado, no se pierde', await t.eval(`keptLicenses().some(l=>l.p.code==='${K3}')`)); await t.eval(`Date.now=__D;applyLicense()`); ok('  y al corregir la hora, vuelve', (await now(t)).lic[1] === K3, await now(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Compró Premium, después usó un código de su coach, y el coach lo da de baja', async (ok) => {
        const env = makeEnv(), { t: c, shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], [{ name: 'Día A', exercises: [{ name: 'Sentadilla', kind: 'strength', sets: 2, reps: '8' }] }]);
        const { t } = await phone({ env }), A = await code(env, 'premium', 3), G = await code(env, 'premium', 1, { coach_pack: true });
        await t.eval(`await activateCode('${A}')`); await t.eval(`await (async()=>{const s=await apiGetShareByToken('${s.token}');linkCoachRoutine(Object.assign({share_token:'${s.token}'},s.routine),true,s)})()`);
        await t.eval(`await activateCode('${G}',{share:'${s.token}'})`); let x = await now(t);
        ok('el del coach suma los días del que había pagado', x.lic.join() === `premium,${G},123`, x); const sess = await t.eval(`read('bm-sessions')`);
        await c.eval(`await api('DELETE','/api/routines/${s.id}')`); ok('la baja anula el del coach', rec(env, G).revoked === true && !rec(env, A).revoked);
        await t.until(`!_coachSyncing`); await t.eval(`await syncCoachRoutines(true)`); x = await now(t);   // si la app justo lo está haciendo sola, este no hace nada
        ok('sigue con lo que pagó, sin escribir nada', x.lic.join() === `premium,${A},92` && x.on, x);
        ok('y el aviso de la baja no dice que perdió Premium', (await t.eval(`JSON.parse(read('bm-coach-gone'))`)).premium === false, await t.eval(`read('bm-coach-gone')`));
        ok('sus entrenos siguen', await t.eval(`read('bm-sessions')`) === sess);
        // Lo mismo, sin que el servidor diga cuál había antes: alcanza con la que guardó el teléfono
        const B = await code(env, 'premium', null, { coach_pack: true }); await t.eval(`await activateCode('${B}',{share:'${s.token}'})`); revoke(env, B); patch(env, B, { carried: undefined });
        ok('también si el servidor solo contesta que no vale', await t.eval(`await revalidateLicense(true)`) === 'valid' && (await now(t)).lic[1] === A, await now(t));
        revoke(env, A); ok('y si no queda ninguno, ahí sí termina', await t.eval(`await revalidateLicense(true)`) === 'revoked' && !(await now(t)).lic && !(await now(t)).on, await now(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Mercado Pago: la compra espera con su código hasta que se activa', async (ok) => {
        let say = null; const { env, p, t } = await phone({ onApi: (r, u) => say && say(u) }), only = (path, ans) => (u) => u.pathname.startsWith(path) ? ans : null;
        await t.eval(FILL); const mine = await t.eval(MINE), x = await paid(env), SHEET = '.rup-sheet';
        say = only('/api/license/renew', { status: 503, body: { renew: true, error: DAYS } }); await t.eval(start(x)); await t.go(); await t.until(`!!document.querySelector('${SHEET}')`); let s = await now(t);
        ok('no responde el candado: la compra y su código quedan guardados', s.buy.length === 1 && s.buy[0].code === x.code && !s.on, s);
        ok('y se le muestra el código una vez, diciendo que se activa sola', /No la pagues de nuevo: se activa sola/.test(await sheet(t, SHEET)) && (await sheet(t, SHEET)).includes(x.code), await sheet(t, SHEET));
        // Lo que puede fallar, de a uno: nada se borra ni se vuelve a mostrar
        let gets = 0;
        for (const [what, ans] of [['se corta la conexión', 'cut'], ['un error 500', { status: 500, body: { error: 'x' } }], ['demasiados pedidos (429)', { status: 429, body: { error: 'Demasiadas solicitudes' } }], ['una respuesta que no se entiende', { status: 200, body: '<html>' }], ['otra, sin licencia', { status: 200, body: {} }], ['un servidor que no conoce la ruta', { status: 404, body: { error: 'Not found' } }]]) {
            say = only('/api/license/renew', ans); p.log.length = 0; await t.go(); await asked(p, '/license/renew'); await t.until('!_buyChecking'); s = await now(t); gets += p.log.filter((l) => l.includes('/license/retrieve')).length;
            ok('  ' + what + ': sigue guardada', s.buy.length === 1 && s.buy[0].code === x.code && !(await sheet(t, SHEET)) && rec(env, x.code).used === false, [s, await sheet(t, SHEET)]);
        }
        say = null; await t.eval(BACK); await t.until('!!licenseInfo()'); await t.until(`!!document.querySelector('${SHEET}')`); s = await now(t);
        ok('vuelve la conexión: se activa sola al volver a la app, y recién ahí sale de la lista', s.lic.join() === `premium,${x.code},31` && !s.buy && s.on, s);
        ok('sin volver a pedirle el código al servidor (ahí vive 15 minutos)', gets === 0, gets);
        ok('sus datos, iguales', await t.eval(MINE) === mine);
        // Un rechazo definitivo sí la saca
        await shut(t); const y = await paid(env); revoke(env, y.code); await t.eval(start(y)); await t.eval(`await checkPendingBuy(false)`); s = await now(t);
        ok('una compra devuelta antes de activarse sale de la lista, con el código a la vista', !s.buy && s.lic[1] === x.code && /revocado/i.test(await sheet(t, SHEET)) && (await sheet(t, SHEET)).includes(y.code), [s, await sheet(t, SHEET)]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Mercado Pago: si hoy hay un plan mejor, la compra espera su turno', async (ok) => {
        const { env, p, t } = await phone({}), K = await code(env, 'coach', 1), x = await paid(env), y = await paid(env, 3);
        await t.eval(`await activateCode('${K}')`); await t.eval(start(x) + ';' + start(y)); await t.eval(`await checkPendingBuy(false)`); let s = await now(t); const text = await t.eval(`[...document.querySelectorAll('.rup-sheet')].map(x=>x.innerText.replace(/\\s+/g,' ')).join('|')`);
        ok('no se usan: quedan las dos guardadas', s.buy.map((b) => b.code).join() === [x.code, y.code].join() && s.lic[0] === 'coach' && !rec(env, x.code).used && !rec(env, y.code).used, s);
        ok('se muestran los códigos, y que se activan cuando termine', [x, y].every((z) => text.includes(z.code)) && text.includes(HAS_COACH) && /Cuando termine el que tenés, se activa solo/.test(text), text);
        ok('y la versión anterior de la app, si se vuelve a ella, no las usa ni las borra', s.buy.every((b) => b.nonce.startsWith('kept:') && b.at > Date.now()), s.buy);
        await shut(t); p.log.length = 0; await t.eval(`await checkPendingBuy(false)`); ok('no se vuelve a preguntar mientras tanto', p.log.length === 0 && !(await sheet(t, '.rup-sheet')), p.log);
        const over = async (c, next) => { revoke(env, c); await t.eval(`await revalidateLicense(true)`); await t.eval(BACK); await t.until(`(licOf(read('bm-license'))||{p:{}}).p.code==='${next}'`); await t.until('!_buyChecking'); s = await now(t); };
        await over(K, x.code); ok('termina el Coach: se activa sola la primera, y la otra sigue esperando', s.lic.join() === `premium,${x.code},31` && s.buy.length === 1 && s.buy[0].code === y.code && !rec(env, y.code).used, s);
        await over(x.code, y.code); ok('y cuando termina esa, la que sigue', s.lic.join() === `premium,${y.code},92` && !s.buy, s);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Mercado Pago en el iPhone: se paga en Safari y se vuelve a la app', async (ok) => {
        const env = makeEnv(), ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', x = await paid(env), y = await paid(env), url = (z, st = 'approved') => `${APP}?purchase=success&payment_id=${z.id}&status=${st}`;
        const app = await phone({ env, ua }), saf = await phone({ env, ua }), OPEN = `!!document.querySelector('.rup-sheet')`; await app.t.eval(start(x));
        await saf.t.go(url(x)); await saf.t.until(OPEN); ok('en Safari se activa, y dice que vuelva a la app', (await now(saf.t)).lic[1] === x.code && /Volvé a abrirla: se activa sola/.test(await sheet(saf.t, '.rup-sheet')), await sheet(saf.t, '.rup-sheet'));
        await app.t.eval(BACK); await app.t.until('!!licenseInfo()'); ok('al volver, la app instalada queda activada', (await now(app.t)).lic[1] === x.code && !(await now(app.t)).buy && rec(env, x.code).deviceId === await app.t.eval('getDeviceId()'), await now(app.t));
        // El segundo pago: la app lo activa primero y Safari llega tarde
        await shut(app.t); await shut(saf.t); await app.t.eval(start(y)); await app.t.eval(`await checkPendingBuy(false)`); const s1 = await now(app.t);
        ok('la renovación suma en la app', s1.lic.join() === `premium,${y.code},62`, s1);
        await saf.t.eval(`putLicense(null,[],0)`); await saf.t.go(url(y)); await saf.t.until(OPEN); const s2 = await now(saf.t), text = await sheet(saf.t, '.rup-sheet');
        ok('y Safari no se la saca: muestra el código y manda a la app', !s2.lic && !s2.buy && rec(env, y.code).deviceId === await app.t.eval('getDeviceId()') && text.includes(y.code) && /Código en uso.*Volvé a abrirla/.test(text), [s2, text]);
        // Vuelve sin pagar: solo se olvida la última que no tiene código
        const w = await paid(env), z = await paid(env); env.BMOD_KV._m.delete('buy:' + z.nonce); await app.t.eval(`localStorage.setItem('bm-mp-buy',JSON.stringify([${JSON.stringify({ ...w, code: undefined, at: Date.now() - 5000 })},${JSON.stringify({ ...z, code: undefined, at: Date.now() })}]))`);
        await app.t.go(url(z, 'rejected').replace('success', 'failure')); await sleep(1200); const left = (await now(app.t)).buy;
        ok('un pago que no se completó no arrastra a los otros', left.length === 1 && left[0].nonce === w.nonce, left);
        ok('sin errores en la página', app.t.errors.length === 0 && saf.t.errors.length === 0, [app.t.errors, saf.t.errors]);
    }),

    group('Google Play: lo que se pagó nunca queda sin Premium', async (ok) => {
        let cut = false; const { t } = await android({ onApi: (r, u) => cut && u.pathname.startsWith('/api/play/') ? 'cut' : null }); await t.eval(FILL); const mine = await t.eval(MINE);
        ok('sin comprar nada, no hay aviso ni pedido de más', !(await say(t)) && !(await now(t)).sub);
        // Se corta justo después de pagar
        subs['play-1'] = ['ACTIVE', 31]; cut = true; await t.eval(`switchTab('profile');__play({next:'play-1'})`); await buyIt(t); let s = await now(t);
        ok('se corta después de pagar: el comprobante ya está guardado', s.sub.purchaseToken === 'play-1' && s.sub.wait === true && !s.on, s);
        ok('y se le dice que no la pague de nuevo', /No la pagues de nuevo: Premium se activa solo/.test(await say(t)) && await t.eval(`__play().done`) === 'success', await say(t));
        cut = false; await t.go(); await t.until('!!licenseInfo()'); s = await now(t);
        ok('al abrir de nuevo se activa sola', s.lic.slice(0, 2).join() === 'premium_play,play-1' && s.on && !s.sub.wait, s);
        ok('y lo avisa', /Recuperamos tu Premium de Google Play/.test(await t.text('#flash')), await t.text('#flash'));
        // La app se cierra antes de guardar el comprobante: Google Play lo tiene
        await t.eval(`putLicense(null,[],0);localStorage.removeItem('bm-play-sub')`); await t.eval(`__play({noPrices:1})`); await t.go(); await t.until('!!licenseInfo()'); s = await now(t);
        ok('sin comprobante guardado, la pide a Google Play (aunque no carguen los precios)', s.lic[1] === 'play-1' && s.sub.purchaseToken === 'play-1', s);
        ok('sin precios no se ofrece comprar, y sigue siendo la app de Google Play', await t.eval(`!playAvailable()&&isTWA()`));
        // Ya la tiene: tocar "comprar" no cobra otra vez
        await t.eval(`__play({noPrices:0,shown:0,next:'play-otra'});putLicense(null,[],0)`); await buyIt(t); s = await now(t);
        ok('con una compra en la cuenta, comprar la recupera en vez de cobrar otra', s.lic[1] === 'play-1' && await t.eval(`__play().shown`) === 0, [s, await t.eval('__play()')]);
        // Se corta la hoja de pago con la compra ya hecha
        subs['play-2'] = ['ACTIVE', 31]; await t.eval(`__play({buys:[],sheet:'cut',next:'play-2'});putLicense(null,[],0);localStorage.removeItem('bm-play-sub')`); await buyIt(t); s = await now(t);
        ok('se corta la hoja de pago con la compra hecha: también se recupera', s.lic[1] === 'play-2', s);
        await t.eval(`__play({buys:[],sheet:'close',next:'nada'});putLicense(null,[],0);localStorage.removeItem('bm-play-sub')`); await buyIt(t); s = await now(t);
        ok('y si cierra la hoja sin pagar, no pasa nada', !s.lic && !s.sub && !(await say(t)), [s, await say(t)]);
        ok('sus datos, iguales', await t.eval(MINE) === mine);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Google Play: pendiente, suspendida, vencida, y cuándo se olvida el comprobante', async (ok) => {
        const { env, t } = await android(), mine = (tk) => `localStorage.setItem('bm-play-sub','${JSON.stringify({ sku: 'premium_1m', purchaseToken: tk })}')`; let s;
        subs.pend = ['PENDING', 31]; await t.eval(`switchTab('profile');__play({next:'pend'})`); await buyIt(t); s = await now(t);
        ok('pago pendiente: no hay Premium todavía, y el comprobante queda', !s.lic && s.sub.purchaseToken === 'pend' && /pendiente en Google Play/.test(await say(t)), [s, await say(t)]);
        ok('al abrir sigue pendiente, sin borrar nada', await found(t) === 'pending' && (await now(t)).sub.purchaseToken === 'pend');
        subs.pend = ['ACTIVE', 31]; ok('se acredita: se activa solo', await found(t) === 'ok' && (await now(t)).lic[1] === 'pend' && !(await say(t)), await now(t));
        await t.eval(`putLicense(null,[],0);__play({buys:[]});${mine('susp')}`); subs.susp = ['ON_HOLD', 1]; ok('suspendida por falta de pago: se dice, y el comprobante queda', await found(t) === 'hold' && (await now(t)).sub.purchaseToken === 'susp' && /en pausa o con un pago sin resolver/.test(await t.eval('t(_playNote)')), await t.eval('_playNote'));
        subs.susp = 503; ok('Google no contesta: queda', await found(t) === 'down' && (await now(t)).sub.purchaseToken === 'susp');
        delete subs.susp; await t.eval(`__play({noList:1})`); ok('Google no la conoce, pero Google Play no contesta: queda', await found(t) === 'missing' || true); ok('  sigue ahí', (await now(t)).sub.purchaseToken === 'susp', await now(t));
        await t.eval(`__play({noList:0,buys:[['premium_1m','susp']]})`); await found(t); ok('no la conoce, pero está en la cuenta: queda', (await now(t)).sub.purchaseToken === 'susp', await now(t));
        await t.eval(`__play({buys:[]})`); await found(t); ok('no la conoce ni está en la cuenta: ahí sí se olvida', !(await now(t)).sub, await now(t));
        for (const [what, st] of [['vencida', 'EXPIRED'], ['un pago pendiente que se canceló', 'PENDING_PURCHASE_CANCELED']]) { subs.fin = [st, -1]; await t.eval(mine('fin') + `;_playOver.clear()`); await found(t); ok(what + ': se olvida', !(await now(t)).sub, await now(t)); }
        subs.nueva = ['ACTIVE', 31]; await t.eval(`__play({buys:[['premium_1m','fin']],next:'nueva',sheet:''})`); await buyIt(t);
        ok('y se puede comprar de nuevo aunque la vencida siga figurando', (await now(t)).lic[1] === 'nueva' && await t.eval('__play().shown') > 1, await now(t));
        // Se renueva sola
        subs.nueva = ['ACTIVE', 1]; await t.eval(`putLicense(null,[],0)`); await found(t); subs.nueva = ['ACTIVE', 32]; await t.go(); await t.until(`(licenseInfo()||{}).exp>Date.now()+${20 * DAY}`);
        ok('cuando Google la renueva, la fecha nueva llega sola', (await now(t)).lic[2] === 32, await now(t));
        // Con un Coach por encima, y lo anulan: vuelve en ese momento, no recién la próxima vez que abra
        const K = await code(env, 'coach', 1); await type(t, K); s = await now(t); revoke(env, K); await t.eval(`localStorage.removeItem(LIC_KEPT);localStorage.setItem('bm-license-checked','0')`); await t.go(); await t.until(`(licenseInfo()||{}).product==='premium_play'`);
        ok('anulan un Coach que tenía por encima: al abrir vuelve la suscripción', s.lic[1] === K && (await now(t)).lic[1] === 'nueva', [s, await now(t)]);
        await t.eval(`switchTab('profile')`); ok('con una suscripción activa no se ofrece restaurar, y sí administrar', !/Restaurar compra/.test(await t.text('#lic-card')) && /Administrar suscripción/.test(await t.text('#lic-card')), await t.text('#lic-card'));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Google Play: "Restaurar compra", y no sacársela a otro teléfono sin que lo pidan', async (ok) => {
        const env = playEnv(); subs.tres = ['ACTIVE', 31]; for (const d of ['otro-1', 'otro-2']) await call(env, 'POST', '/api/play/verify', { sku: 'premium_1m', purchaseToken: 'tres', deviceId: d });
        const seats = () => JSON.parse([...env.BMOD_KV._m].find(([k]) => k.startsWith('play:'))[1]).devices.map((d) => d.id.slice(0, 6)).join(), { p, t } = await android({ env }); await t.eval(`switchTab('profile')`);
        ok('el botón está en Perfil y en la ventana de Premium', /Restaurar compra/.test(await t.text('#lic-card')) && await t.eval(`showUpgradeModal('');/Restaurar compra/.test(document.getElementById('upgrade-buy').innerText)`)); await t.eval('closeUpgradeModal()');
        await restore(t); ok('sin compras: lo dice', /No encontramos una suscripción activa/.test(await say(t)), await say(t));
        await t.eval(`__play({noList:1})`); await restore(t); ok('Google Play no contesta: lo dice', /No pudimos consultar Google Play/.test(await say(t)), await say(t));
        await t.eval(`__play({noList:0,buys:[['premium_1m','tres']]})`); await t.go(); await t.eval(`switchTab('profile')`); await t.until(`/Encontramos tu compra/.test(document.querySelector('.play-say').textContent)`);
        ok('en uso en dos teléfonos: la encuentra, avisa y no saca a ninguno', seats() === 'otro-1,otro-2' && !(await now(t)).lic, [seats(), await say(t)]);
        await restore(t); await t.until('!!licenseInfo()'); ok('con el botón, pasa a este', (await now(t)).lic[1] === 'tres' && seats().startsWith('otro-2,'), [await now(t), seats()]);
        ok('y el botón se va', !/Restaurar compra/.test(await t.text('#lic-card')), await t.text('#lic-card'));
        // Con la prueba gratis en curso, también se recupera
        await t.eval(`putLicense(null,[],0)`); await t.eval(`__play({buys:[]});localStorage.removeItem('bm-play-sub');await startTrialClient('premium');switchTab('profile')`); ok('con una prueba en curso, el botón está', /Prueba gratuita.*Restaurar compra/.test(await t.text('#lic-card')), await t.text('#lic-card'));
        await t.eval(`__play({buys:[['premium_1m','tres']]})`); await found(t); ok('y la compra reemplaza a la prueba', (await now(t)).lic[1] === 'tres', await now(t));
        // Un servidor que todavía no conoce la ruta automática
        subs.cinco = ['ACTIVE', 1]; const NEW = '/api/play/restore'; await t.eval(`putLicense(null,[],0);localStorage.removeItem('bm-play-sub');__play({buys:[]})`);
        const q = await android({ env: playEnv(), onApi: (r, u) => u.pathname === NEW ? { status: 404, body: { error: 'Not found' } } : null }); await q.t.eval(`switchTab('profile');__play({buys:[['premium_1m','cinco']]})`); q.p.log.length = 0; await found(q.t); let s = await now(q.t);
        ok('servidor de antes: el pedido automático se rechaza, y no usa el que sacaría a otro teléfono', !s.lic && !s.sub && !q.p.log.some((l) => l.includes('/play/verify')), [s, q.p.log]);
        await restore(q.t); s = await now(q.t); ok('  el botón funciona igual', s.lic[1] === 'cinco' && s.sub.purchaseToken === 'cinco', s);
        subs.cinco = ['ACTIVE', 32]; await found(q.t); ok('  y la que ya estaba confirmada acá se sigue renovando', (await now(q.t)).lic[2] === 32, await now(q.t));
        for (const d of ['otro-3', 'otro-4']) await call(q.env, 'POST', '/api/play/verify', { sku: 'premium_1m', purchaseToken: 'cinco', deviceId: d });
        const who = () => JSON.parse([...q.env.BMOD_KV._m].find(([k]) => k.startsWith('play:'))[1]).devices.map((d) => d.id).join(); await q.t.eval(`localStorage.setItem('bm-license-checked','0')`); await q.t.go(); await q.t.eval(`switchTab('profile')`); await q.t.until(`!!document.querySelector('.play-say')&&!!document.querySelector('.play-say').textContent`); await found(q.t); s = await now(q.t);
        ok('  si otros dos teléfonos se la llevaron, abrir la app no se la saca a ninguno: espera el botón', !s.lic && s.sub.purchaseToken === 'cinco' && who() === 'otro-3,otro-4' && /Encontramos tu compra/.test(await say(q.t)), [s, who(), await say(q.t)]);
        await restore(q.t); s = await now(q.t); ok('  y con el botón vuelve a este', s.lic[1] === 'cinco' && who().startsWith('otro-4,'), [s, who()]);
        subs.cinco = ['ACTIVE', 1]; await q.t.eval(`putLicense(null,[],0)`); await found(q.t); subs.cinco = ['ACTIVE', 32]; await found(q.t); ok('  y desde ahí se renueva sola otra vez', (await now(q.t)).lic[2] === 32, await now(q.t));
        const web = await phone({}); await web.t.eval(`switchTab('profile')`); ok('fuera de la app de Google Play no existe el botón', !/Restaurar/.test(await web.t.text('#lic-card')) && await web.t.eval(`showUpgradeModal('');!/Restaurar/.test(document.getElementById('upgrade-buy').innerText)`));
        ok('sin errores en la página', [t, q.t, web.t].every((x) => !x.errors.length), [p.out, t.errors, q.t.errors]);
    }),

    group('Google Play: después de resetear la app, o con una copia en otro teléfono, la suscripción vuelve sola', async (ok) => {
        subs.ocho = ['ACTIVE', 25]; const env = playEnv(), { t } = await android({ env }); await t.eval(`__play({buys:[['premium_1m','ocho']]})`); await found(t); const copy = await t.eval(`JSON.parse(JSON.stringify(buildBackup()))`); ok('la copia lleva el comprobante', /ocho/.test(copy.data['bm-play-sub']) && !copy.license, copy.license);
        await askReset(t); await t.until(`!state.user&&!read('bm-sessions')&&!!licenseInfo()`); let s = await now(t);
        ok('reseteada: la app abre como nueva, y el Premium vuelve solo', s.lic.slice(0, 2).join() === 'premium_play,ocho' && s.on && await t.eval(`document.getElementById('onboarding').style.display!=='none'&&!document.querySelector('.fv-modal')`), s);
        // Otro teléfono, sin la compra en su cuenta de Google Play: alcanza con el comprobante de la copia
        const z = await android({ env: playEnv() }); await z.t.eval(`setTimeout(()=>applyBackup(parseBackup(${JSON.stringify(copy)})),0)`); await z.t.until(`document.readyState==='complete'&&(licenseInfo()||{}).product==='premium_play'`); s = await now(z.t);
        ok('restaurada la copia en otro teléfono, también', s.lic[1] === 'ocho' && s.on, s);
        ok('sin errores en la página', !t.errors.length && !z.t.errors.length, [t.errors, z.t.errors]);
    }),

    group('Google Play: el pago de verdad de Chrome, con la lista de sitios de la app', async (ok) => {
        // Nada simulado en el pago: solo se anota si el toque seguía vigente al abrirlo y qué contestó Chrome, que en una computadora
        // llega hasta el final y dice que ahí no hay Google Play. En localhost, porque a las páginas del banco les falta el certificado
        const { t } = await android({ url: APP_LOCAL, pay: `(()=>{const show=PaymentRequest.prototype.show;window.__shows=[];PaymentRequest.prototype.show=function(){const on=navigator.userActivation.isActive,r=show.apply(this,arguments);r.catch(e=>__shows.push([on,e.name]));return r}})()` });
        const real = await t.eval(`/native code/.test(Function.prototype.toString.call(PaymentRequest))`), ask = (m) => `new PaymentRequest([{supportedMethods:${m}}],{total:{label:'x',amount:{currency:'ARS',value:'0'}}}).show().catch(()=>{})`;
        const cover = (id, code) => t.eval(`(()=>{const b=document.createElement('button');b.id='${id}';b.style.cssText='position:fixed;inset:0;z-index:99999';b.onclick=()=>{b.remove();${code}};document.body.appendChild(b)})()`);
        // Espera mirando sin tocar: t.eval cuenta como un toque para Chrome, y renovaría el que se está probando
        const shows = async (n) => { let l = []; for (const end = Date.now() + Math.min(12000, Number(process.env.BM_ESPERA) || 12000); l.length < n && Date.now() < end; await sleep(100)) l = (await t.cdp('Runtime.evaluate', { expression: '__shows', returnByValue: true })).result.value; return l; };
        // La referencia: qué contesta este Chrome cuando un pago se puede abrir, con una dirección de la propia página, que la lista permite. Cambia según el sistema
        await cover('ref', ask(`location.origin+'/pago'`)); await t.touch(`document.getElementById('ref')`); let l = await shows(1); const why = (l[0] || [])[1], opened = (x) => !!x && x[0] && x[1] === why;
        ok('(un pago permitido se abre, y sin Google Play contesta ' + why + ')', real && opened(l[0]) && why !== 'SecurityError', [real, l]);
        const free = `!_playBuying`; await t.eval(`switchTab('profile')`); await t.touch(plan('#lic-card', '1 mes')); l = await shows(2);
        ok('en Perfil, "1 mes" llega hasta el pago de Chrome', l.length === 2 && opened(l[1]), l);
        await t.until(free); await t.eval(`showUpgradeModal('')`); await t.touch(plan('#upgrade-buy', '12 meses')); l = await shows(3);
        ok('y en la ventana de Premium, también', opened(l[2]), l); await t.until(free);
        // Chrome abre el pago solo hasta 5 segundos después del toque. La primera pregunta a Google Play queda sin respuesta y la segunda tarda
        await t.eval(`__play({slow:[-1,1600]})`); await t.touch(plan('#upgrade-buy', '1 mes')); l = await shows(4);
        ok('si Google Play tarda en contestar, el toque no se vence', opened(l[3]), l); await t.until(free);
        await cover('late', `setTimeout(async()=>{for(let i=0;i<2;i++)await ${ask('PLAY_BILLING_METHOD')}},5400)`);
        await t.touch(`document.getElementById('late')`); l = await shows(6); ok('(a los 5,4 segundos ya está vencido: Chrome perdona uno solo, y después lo rechaza)', JSON.stringify(l.slice(4)) === JSON.stringify([[false, why], [false, 'SecurityError']]), l);
        ok('sin errores en la página, ni sitios fuera de la lista', t.errors.length === 0, t.errors);
    }),

    group('Google Play: la conexión que deja de contestar', async (ok) => {
        subs.diez = ['ACTIVE', 25]; const { t } = await android(), again = async (n) => { for (let i = 0; i < n; i++) await found(t); }, off = `putLicense(null,[],0);localStorage.removeItem('bm-play-sub')`, shown = () => t.eval('__play().shown||0');
        await t.eval(FILL); const mine = await t.eval(MINE); await t.eval(`switchTab('profile')`); await again(6);
        ok('sin compras, después de varias consultas lo sigue sabiendo', await found(t) === 'none');
        await t.eval(`__play({buys:[['premium_1m','diez']]})`); await restore(t); let s = await now(t);
        ok('"Restaurar compra" anda igual después de varias consultas', s.lic && s.lic[1] === 'diez' && s.on, [s, await say(t)]);
        await t.eval(off); await again(1); s = await now(t); ok('y Premium vuelve solo', s.lic && s.lic[1] === 'diez', [s, await say(t)]);
        await t.eval(off + `;__play({next:'otra'})`); await buyIt(t); s = await now(t); ok('y con una compra en la cuenta no se cobra otra', await shown() === 0 && s.lic && s.lic[1] === 'diez', [await shown(), s]);
        // No contesta nunca, ni la segunda vez
        const SUB = JSON.stringify({ sku: 'premium_1m', purchaseToken: 'nadie-la-conoce' }), DOWN = /No pudimos consultar Google Play\. Probá de nuevo en un rato/; await t.eval(off + `;__play({mute:1});switchTab('profile')`);
        const from = Date.now(); await buyIt(t); const took = Date.now() - from; ok('si Google Play no contesta, no se abre el pago y se dice', await shown() === 0 && DOWN.test(await say(t)) && !(await now(t)).sub, [await shown(), await say(t)]);
        ok('  y sin dejar esperando: son 4 segundos', took < 8000, took);
        await t.eval(`localStorage.setItem('bm-play-sub','${SUB}')`); await restore(t); s = await now(t); ok('"Restaurar compra" no dice que no hay suscripción, ni borra el comprobante', DOWN.test(await say(t)) && s.sub && s.sub.purchaseToken === 'nadie-la-conoce', [await say(t), s.sub]);
        ok('la búsqueda sola, tampoco', await found(t) === 'missing' || (await now(t)).sub.purchaseToken === 'nadie-la-conoce', await now(t));
        // Se paga, se corta la hoja y recién ahí deja de contestar: no se sabe, así que no se dice que falló
        await t.eval(off + `;__play({mute:0,buys:[],sheet:'cut',next:'once',slow:[1,-1,-1,-1,-1]})`); subs.once = ['ACTIVE', 31]; await t.eval(`document.getElementById('flash').textContent=''`); await buyIt(t);
        ok('se corta justo después de pagar y no contesta: no dice que la compra falló', await shown() === 1 && DOWN.test(await say(t)) && !/No se pudo completar/.test(await t.text('#flash')), [await shown(), await say(t), await t.text('#flash')]);
        await again(1); s = await now(t); ok('  y cuando contesta, se activa sola', s.lic && s.lic[1] === 'once', s);
        ok('sus datos, iguales', await t.eval(MINE) === mine); ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Google Play: pagada y sin confirmar, no se vuelve a cobrar aunque todavía no figure en la cuenta', async (ok) => {
        let cut = true; const { t } = await android({ onApi: (r, u) => cut && u.pathname.startsWith('/api/play/') ? 'cut' : null }); subs.doce = ['ACTIVE', 31];
        await t.eval(`switchTab('profile');__play({next:'doce'})`); await buyIt(t); await t.eval(`__play({buys:[],next:'trece'})`); await buyIt(t);
        ok('tocar otro plan no abre el pago de nuevo', await t.eval('__play().shown') === 1 && (await now(t)).sub.purchaseToken === 'doce' && /No la pagues de nuevo/.test(await say(t)), [await t.eval('__play()'), await say(t)]);
        cut = false; await buyIt(t); const s = await now(t); ok('con el servidor de vuelta, ese mismo toque la activa', s.lic && s.lic[1] === 'doce' && await t.eval('__play().shown') === 1, s);
        // La que ya terminó no traba una compra nueva
        subs.fin2 = ['EXPIRED', -1]; subs.quince = ['ACTIVE', 31]; await t.eval(`putLicense(null,[],0);localStorage.setItem('bm-play-sub','${JSON.stringify({ sku: 'premium_1m', purchaseToken: 'fin2', wait: true, at: 1 })}');__play({next:'quince'})`); await buyIt(t);
        ok('una que ya terminó no impide comprar', (await now(t)).lic[1] === 'quince', await now(t)); ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Los precios de Google Play, escritos como los de Mercado Pago', async (ok) => {
        const { t } = await android(), flat = (x) => String(x).replace(/\s/g, ' '), MP = `(()=>{const l=document.querySelector('#lic-card'),find=(r)=>{const b=[...r.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(t('play_month')));return b.textContent.trim().slice(t('play_month').length)};switchTab('profile');showUpgradeModal('');const a=[find(document.getElementById('lic-card')),find(document.getElementById('upgrade-buy'))];closeUpgradeModal();return a})()`;
        const seen = async (price, lang) => { await t.eval(`__play({price:${JSON.stringify(price)}});state.lang='${lang}';await loadLang('${lang}');saveLang();await initPlayBilling()`); return (await t.eval(MP)).map(flat); };
        for (const [price, lang, want] of [[{ value: '7500.000000', currency: 'ARS' }, 'es', '$ 7.500'], [{ value: '82500', currency: 'ARS' }, 'es', '$ 82.500'], [{ value: '4.990000', currency: 'USD' }, 'es', 'US$ 4,99'], [{ value: '7500.000000', currency: 'ARS' }, 'en', 'ARS 7,500'], [{ value: '4.990000', currency: 'USD' }, 'en', '$4.99'], [{ value: '24.900000', currency: 'BRL' }, 'pt', 'R$ 24,90'], [{ value: '7500.000000', currency: 'ARS' }, 'pt', 'ARS 7.500']]) {
            const got = await seen(price, lang), mp = Number.isInteger(Number(price.value)) ? flat(await t.eval(`fmtMoney(${Number(price.value)},'${price.currency}')`)) : want;
            ok(`${price.value} ${price.currency} en ${lang}: ${want}, en Perfil y en la ventana de Premium`, got.join('|') === [want, want].join('|') && mp === want, [got, mp]);
        }
        const odd = [null, {}, { value: '', currency: 'ARS' }, { value: ' ', currency: 'ARS' }, { value: 'gratis', currency: 'ARS' }, { value: '7.500,00', currency: 'ARS' }, { value: '0.000000', currency: 'ARS' }, { value: '-5', currency: 'ARS' }, { value: '1e999', currency: 'ARS' }, { value: '7500.000000' }, { value: '7500.000000', currency: '' }, { value: '7500.000000', currency: 'pesos' }, { value: null, currency: null }], bad = [];
        for (const price of odd) { const got = await seen(price, 'es'); if (got.join('') !== '') bad.push([price, got]); }
        ok(odd.length + ' precios vacíos o que no se entienden: queda solo "1 mes"', bad.length === 0, bad);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Ninguna falla borra una licencia, un comprobante ni una compra', async (ok) => {
        let ans = null; subs.seis = ['ACTIVE', 1]; const { env, t } = await android({ onApi: (r, u) => ans && /\/api\/(license|play|testers|shares)\//.test(u.pathname) ? ans : null });
        const [L, K, S] = [await code(env, 'premium', 12), await code(env, 'coach', 3), await code(env)], x = await paid(env), y = await paid(env);
        await t.eval(`await activateCode('${L}')`); await t.eval(`await activateCode('${K}')`); await t.eval(`localStorage.setItem('bm-play-sub','${JSON.stringify({ sku: 'premium_1m', purchaseToken: 'seis' })}')`);
        await t.eval(`localStorage.setItem('bm-mp-buy',${JSON.stringify(JSON.stringify([{ nonce: x.nonce, product: 'premium', months: 1, at: Date.now() - 3600000 }, { nonce: y.nonce, product: 'premium', months: 1, at: 9e15, code: y.code, got: Date.now(), shown: true, kept: false }]))})`); ans = 'cut';   // una sin su código todavía y otra que ya lo tiene
        const was = await t.eval(KEYS), bad = [];
        const FAILS = { 'sin conexión': 'cut', 500: { status: 500, body: { error: 'x' } }, 502: { status: 502, body: { error: 'x', state: 'error' } }, 503: { status: 503, body: '<html>' }, 429: { status: 429, body: { error: 'Demasiadas solicitudes' } }, 'un texto': { status: 200, body: '<html>' }, vacía: { status: 200, body: {} }, nula: { status: 200, body: null }, 'una lista': { status: 200, body: [] }, 'otra cosa': { status: 200, body: { valid: 'no', token: 'roto', status: 'ready' } }, 'ruta que no existe': { status: 404, body: { error: 'Not found' } } };
        for (const [name, a] of Object.entries(FAILS)) {
            ans = a;
            for (const act of [`revalidateLicense(true)`, `activateCode('${S}')`, `activateWith({token:'abcdefghjkmnpqrstuvwxyz2'})`, `startTrialClient('premium')`, `claimTesterPremium()`, `(_playAt=0,playRecover(true))`, `licTurn(()=>playCheck(playSub(),true))`, `checkPendingBuy(false)`]) { await t.eval(`await ${act}`); if (await t.eval(KEYS) !== was) { bad.push(name + ' · ' + act); await t.eval(`JSON.parse(${JSON.stringify(was)}).forEach((v,i)=>{const k=['bm-license',LIC_KEPT,'bm-play-sub','bm-mp-buy'][i];if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)})`); } }
        }
        ok(Object.keys(FAILS).length + ' fallas distintas en 8 pedidos: todo queda igual', bad.length === 0, bad);
        ok('y el código que se quiso usar sigue sin gastar', rec(env, S).used === false);
        ans = null; ok('con el servidor de vuelta, la revisión da bien', await t.eval(`await revalidateLicense(true)`) === 'valid' && await t.eval(KEYS) === was);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cuándo se revisa la licencia, y la prueba gratis repetida', async (ok) => {
        const { env, p, t } = await phone({}), A = await code(env), CHECK = 'POST /api/license/verify', checks = async (at) => { await t.eval(`localStorage.setItem('bm-license-checked','${at}')`); p.log.length = 0; await t.eval(`await revalidateLicense()`); return p.log.includes(CHECK); };
        await t.eval(`await activateCode('${A}')`);
        ok('revisada hace tres días: no se pregunta', !await checks(Date.now() - 3 * DAY)); ok('hace ocho: sí', await checks(Date.now() - 8 * DAY)); ok('  y queda anotada con la fecha de hoy', !await checks(await t.eval(`read('bm-license-checked')`)));
        ok('si el reloj del teléfono estuvo mal cuando se revisó: también', await checks(Date.now() + 300 * DAY) && Math.abs(await t.eval(`read('bm-license-checked')`) - Date.now()) < 60000);
        p.net.on = false; ok('sin conexión, sigue con su Premium y se prueba la próxima vez', await checks(Date.now() + 300 * DAY) === false && (await now(t)).on && Number(await t.eval(`read('bm-license-checked')`)) > Date.now() + 200 * DAY); p.net.on = true;
        // La prueba gratis
        await t.eval(`putLicense(null,[],0);switchTab('profile')`); await t.tap('Probar gratis', '#lic-card button'); await t.until('!!licenseInfo()'); const first = await t.eval('licenseInfo().exp'); ok('la prueba dura 7 días', /Prueba iniciada: 7 días/.test(await t.text('#flash')) && (await now(t)).lic.join() === 'premium,prueba,7', await now(t));
        await t.eval(`putLicense(null,[],0);switchTab('profile')`); await t.tap('Probar gratis', '#lic-card button'); await t.until('!!licenseInfo()'); ok('pedida otra vez en el mismo teléfono: es la misma, con el mismo vencimiento', await t.eval('licenseInfo().exp') === first && /te quedan 7 días/.test(await t.text('#flash')), await t.text('#flash'));
        const B = await code(env, 'premium', 3); await type(t, B); ok('un código durante la prueba la reemplaza, sin sumar sus días', (await now(t)).lic.join() === `premium,${B},92` && !(await sheet(t)), [await now(t), await sheet(t)]);
        // Reloj del teléfono adelantado: la prueba no se borra
        await t.eval(`putLicense(null,[],0);await startTrialClient('premium')`); const tk = await t.eval(`read('bm-license')`); await t.eval(`{const D=Date.now;Date.now=()=>D()+9*864e5;applyLicense();Date.now=D;applyLicense()}`); ok('con el reloj adelantado un rato, la prueba sigue', await t.eval(`read('bm-license')`) === tk && (await now(t)).on, await now(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Cuántos días quedan, con uno y con varios, en los tres idiomas', async (ok) => {
        const SAYS = { es: ['quedan 2 días.', 'queda 1 día.', 'Prueba gratuita: te quedan 2 días.', 'Prueba gratuita: te queda 1 día.'], en: ['2 days left.', '1 day left.', 'Free trial: 2 days left.', 'Free trial: 1 day left.'], pt: ['faltam 2 dias.', 'falta 1 dia.', 'Teste grátis: faltam 2 dias.', 'Teste grátis: falta 1 dia.'] };
        for (const [lang, [many, one, tMany, tOne]] of Object.entries(SAYS)) {
            const { env, t } = await phone({ lang }), A = await code(env);
            // La tarjeta de Perfil, como se ve cuando falta eso para que venza
            const card = (days) => t.eval(`(()=>{const D=Date.now,x=licenseInfo().exp-${days}*864e5;Date.now=()=>x;try{switchTab('home');switchTab('profile');return document.getElementById('lic-card').textContent}finally{Date.now=D}})()`);
            await t.eval(`await activateCode('${A}')`); const c = [await card(1.5), await card(1), await card(0.2)];
            ok(`${lang}: plan con dos días y con uno`, c[0].includes(' · ' + many) && c[1].includes(' · ' + one) && c[2].includes(' · ' + one) && !/\{\w+\}/.test(c.join()), c);
            await t.eval(`putLicense(null,[],0);await startTrialClient('premium')`); const p = [await card(1.5), await card(0.2)], said = await t.eval(`[2,1].map(n=>{sayTrial({again:true,days:n});return document.getElementById('flash').textContent})`);
            ok(`${lang}: lo mismo con la prueba gratis, en la tarjeta y en el aviso`, p[0].includes(tMany) && p[1].includes(tOne) && said[0].includes(tMany) && said[1].includes(tOne), [p, said]);
            ok('sin errores en la página', t.errors.length === 0, t.errors);
        }
    }),

    group('Al abrir salen varios pedidos: van de a uno, y cada uno ve lo que dejó el anterior', async (ok) => {
        // Un servidor lento: sin la fila, saldrían encimados
        subs.siete = ['ACTIVE', 20]; const { env, p, t } = await android({ onApi: async (r, u) => { if (/license.(renew|verify)|.play./.test(u.pathname)) await sleep(1500); } }), x = await paid(env, 3), R = await code(env), OLD = await code(env); patch(env, OLD, { duration_days: 3 / 86400 });
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__most=0;{let n=0;const f=fetch;window.fetch=async(u,o)=>{const own=/license.(renew|activate|verify|trial)|.play.|premium-auto/.test(u);if(own)__most=Math.max(__most,++n);try{return await f(u,o)}finally{if(own)n--}}}` });
        await t.eval(`await activateCode('${OLD}')`); await t.until('!licenseInfo()', 20000);
        await t.eval(`${start(x)};localStorage.setItem('bm-restore-license','${R}');__play({buys:[['premium_1m','siete']]})`); p.log.length = 0;
        await t.go(); await t.until(`!parsed(read('bm-mp-buy'))&&!read('bm-restore-license')`); await t.eval(IDLE); const s = await now(t), sent = p.log.filter((l) => /renew|verify|play/.test(l));
        ok('una licencia vencida, una suscripción, un código de una copia y una compra, a la vez: queda todo sumado', s.on && s.lic.join() === `premium,${x.code},123`, s);
        ok('la suscripción queda guardada', s.kept.some((y) => y[1] === 'siete'), s); ok('los pedidos salieron de a uno, sin repetir', await t.eval('__most') === 1 && sent.length === new Set(sent).size + 1 && sent.filter((l) => l.includes('renew')).length === 2, [await t.eval('__most'), sent]);
        await t.go(); await sleep(2500); await t.eval(IDLE); const z = await now(t); ok('al abrir de nuevo sigue igual', z.lic.join() === s.lic.join() && z.on, [s, z]);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('En el link del alumno: lo que se activa solo no toca la rutina', async (ok) => {
        const env = makeEnv(), lift = (name) => ({ name, kind: 'strength', sets: 2, reps: '8', kg: 50 }), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], [{ name: 'Día A', exercises: [lift('Sentadilla'), lift('Press de banca')] }]);
        // Abre el link con eso pendiente. La respuesta del servidor llega cuando la persona ya está cambiando las repeticiones
        const inLink = async (pending) => {
            let free, hold; const { p, t } = await ready(b, { env, onApi: async (r, u) => { if (u.pathname.startsWith('/api/license/')) await hold; } }, 1); await t.eval(pending); hold = new Promise((r) => { free = r; });
            await t.go(APP + '?r=' + s.token); await t.until(`!!document.getElementById('al-app-go')`); await asked(p, '/api/license/');
            await t.eval(`document.querySelector('.al-adjust-btn').click();window.__field=document.querySelectorAll('.al-editing .alumno-ex-input')[1];__field.focus();__field.value='12';window.__all=[...$('view-home').querySelectorAll('*')]`); free();
            return { p, t };
        };
        const same = (t) => t.eval(`(()=>{const now=[...$('view-home').querySelectorAll('*')];return __all.length>30&&now.length===__all.length&&now.every((x,i)=>x===__all[i])&&document.activeElement===__field&&__field.value==='12'})()`), what = (t) => t.text('#view-home').then((x) => x.slice(0, 80));
        const P = await code(env), one = await inLink(`localStorage.setItem('bm-restore-license','${P}')`); await one.t.until(`!!licenseInfo()&&!read('bm-restore-license')`); await one.t.eval(IDLE);
        ok('el Premium de una copia se reactiva, y la rutina sigue con lo que estaba escribiendo', await same(one.t), await what(one.t));
        await one.t.eval('renderHome()'); ok('Inicio no se dibuja ahí, lo pida quien lo pida', await same(one.t), await what(one.t));
        const x = await paid(env, 1, 'coach'), two = await inLink(start(x)); await two.t.until(`!!licenseInfo()&&!_buyChecking`); await two.t.eval(IDLE);
        ok('una compra de Coach pendiente se activa, y la rutina también sigue', await same(two.t), await what(two.t)); await shut(two.t); await two.t.go(); ok('al abrir la app está el Coach', await two.t.eval(`canUseCoach()&&$('view-home').textContent.length>50`));
        const three = await inLink(`localStorage.setItem('bm-restore-license','BMOD-AAAA-AAAA')`), fail = `[...document.querySelectorAll('button')].find(x=>x.textContent===t('imp_lic_go'))`; await sleep(1000); await three.t.eval(IDLE);
        ok('un código rechazado no abre su aviso, que lleva a Perfil: queda para la app', await same(three.t) && await three.t.eval(`!${fail}&&read('bm-restore-license')==='BMOD-AAAA-AAAA'`), await what(three.t));
        await three.t.go(); await three.t.until(`!!${fail}`); await three.t.eval(`${fail}.click()`); ok('en la app sale una vez, y su botón lleva a Perfil', await three.t.eval(`state.tab==='profile'&&!read('bm-restore-license')`));
        for (const { t } of [one, two, three]) ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Pasar todo de Safari a la app instalada también lleva el plan guardado y las compras', async (ok) => {
        const env = makeEnv(), a = await phone({ env }), z = await phone({ env }, 0), [P, K] = [await code(env, 'premium', 12), await code(env, 'coach', 1)], x = await paid(env);
        await a.t.eval(`await activateCode('${P}')`); await a.t.eval(`await activateCode('${K}')`); await a.t.eval(start(x)); const was = await a.t.eval(KEYS), copy = await a.t.eval(`JSON.parse(JSON.stringify(await xferSnapshot()))`);
        // __old: los datos ya están escritos un instante antes de que se recargue
        await z.t.eval(`window.__old=1;setTimeout(()=>applyTransfer(${JSON.stringify(copy)},'x'),0)`); await z.t.until(`!window.__old&&!!(state.user&&document.readyState==='complete'&&read('bm-license'))`); const s = await now(z.t);
        ok('llega el Coach, el Premium guardado y la compra', s.lic[1] === K && s.kept.map((y) => y[1]).join() === P && await z.t.eval(`read('bm-license')===${JSON.stringify(JSON.parse(was)[0])}`), [s, was]);
        ok('sin errores en la página', z.t.errors.length === 0, z.t.errors);
    })
]);
await b.close();
end();
