// Google Play de mentira, para las pruebas que abren la app como desde Google Play: lo que Chrome ofrece ahí adentro, la hoja de
// pago, y lo que Google le contesta al servidor. Las compras y los comprobantes son inventados.
import crypto from 'node:crypto';
import { APP, makeEnv, seed, visible } from './banco.mjs';

const DAY = 864e5;
// En el teléfono: lo que Chrome ofrece dentro de la app de Google Play. Se maneja con __play({...}) y queda en una cookie, que
// sigue al recargar. buys: las compras de la cuenta · next: el comprobante de la próxima · sheet: 'close' (la cierra) o 'cut'
// (se corta después de cobrar) · noList y noPrices: contesta con un error · shown: cuántas veces se abrió la hoja de pago
// Como en un teléfono de verdad, una conexión contesta qué compras hay unas pocas veces y después se queda muda, sin dar error.
// mute: no contesta ninguna · slow: lo que tardan las próximas respuestas, en ms (-1: nunca) · price: el precio que informa
export const PLAY = `(()=>{const get=()=>JSON.parse(decodeURIComponent((document.cookie.match(/(?:^|; )play=([^;]*)/)||[])[1]||'%7B%7D')),no=(n)=>{throw new DOMException('',n)};
    window.__play=(o)=>{const s=Object.assign(get(),o);if(o)document.cookie='play='+encodeURIComponent(JSON.stringify(s))+';path=/;max-age=9999';return s};
    window.getDigitalGoodsService=async()=>{let asked=0;return{getDetails:async(l)=>get().noPrices?no('OperationError'):l.map(itemId=>({itemId,price:'price'in get()?get().price:{value:'1000.000000',currency:'ARS'}})),
        listPurchases:async()=>{const s=get(),[ms,...slow]=s.slow||[];if(s.noList)no('OperationError');if(s.mute||++asked>3||ms<0){if(ms<0)__play({slow});await new Promise(()=>{})}
            if(ms){__play({slow});await new Promise(r=>setTimeout(r,ms))}return(get().buys||[]).map(([itemId,purchaseToken])=>({itemId,purchaseToken}))}}}})()`;
// La hoja de pago de Google, de mentira
export const SHEET = `(()=>{const get=()=>__play(),no=(n)=>{throw new DOMException('',n)};
    window.PaymentRequest=function(m){this.sku=m[0].data.sku};
    PaymentRequest.prototype.show=async function(){const s=get();__play({shown:(s.shown||0)+1});if(s.sheet==='close')no('AbortError');__play({buys:(s.buys||[]).concat([[this.sku,s.next]])});if(s.sheet==='cut')no('OperationError');
        return{details:{purchaseToken:s.next},complete:async(r)=>{__play({done:r})}}}})()`;
// Del lado del servidor: lo que contesta Google. subs: comprobante → [estado, días que le quedan] o un número de error
export const subs = {};
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const PEM = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----\n';
globalThis.fetch = async (u) => {
    const url = new URL(String(u)), say = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (url.hostname === 'oauth2.googleapis.com') return say({ access_token: 'x', expires_in: 3600 });
    if (url.hostname !== 'androidpublisher.googleapis.com') throw new Error('sin internet');
    const s = subs[decodeURIComponent(url.pathname.split('/tokens/')[1].replace(/:acknowledge$/, ''))];
    if (!Array.isArray(s)) return say({}, s || 404);
    return say({ subscriptionState: 'SUBSCRIPTION_STATE_' + s[0], acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', lineItems: [{ productId: 'premium_1m', expiryTime: new Date(Date.now() + s[1] * DAY).toISOString() }] });
};
export const playEnv = () => makeEnv({ PLAY_SA_JSON: JSON.stringify({ client_email: 'prueba@inventado.test', private_key: PEM }), PLAY_PACKAGE: 'app.de.prueba' });
// url y pay: otra dirección, y otra cosa en lugar de la hoja de mentira
// b: el Chrome de la prueba · n: cuántos entrenos tiene
export async function android(b, opts = {}, n = 3) {
    const env = opts.env || playEnv(), p = await b.phone({ ...opts, env }), t = await p.tab(), { url = APP, pay = SHEET, lang } = opts;
    await visible(t); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: PLAY + ';' + pay });
    await t.go(url); await t.eval(seed(n, lang)); await t.eval(`localStorage.setItem('bm-twa','1')`); await t.go(url); await t.until('playAvailable()');
    return { env, p, t };
}
