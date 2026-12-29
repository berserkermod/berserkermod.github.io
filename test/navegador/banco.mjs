// Banco de pruebas en un navegador de verdad: Chrome sin ventana, con pantalla y dedos de teléfono.
// La app sale del disco como si fuera berserkermod.github.io y el Worker real corre en memoria con
// los dobles de worker/test/do-fake.mjs. Nada llega a internet: cualquier otro pedido se corta.
//
// Sin dependencias: habla con Chrome por su protocolo (WebSocket de Node). Usa el Chrome instalado;
// si está en otro lado, poner la ruta en CHROME_PATH. Los datos y las claves de acá son inventados.
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import worker, { Notifier } from '../../worker/src/index.js';
import { makeDONamespace, makeKV } from '../../worker/test/do-fake.mjs';
import { CLOCK } from '../reloj.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://berserkermod.github.io', LOCAL = 'http://localhost';   // LOCAL: donde Chrome deja llegar hasta el final al pago de verdad
export const APP = SITE + '/BERSERKERMOD.html', APP_LOCAL = LOCAL + '/BERSERKERMOD.html';
export const API = 'https://berserkermod-api.berserkermod.workers.dev';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Cuánto se espera a que algo pase antes de darlo por fallado. Largo a propósito: si pasa, no demora nada, y con la PC muy
// cargada todo tarda. BM_ESPERA=2500 lo acorta, para correr las pruebas contra una versión sin el arreglo.
export const PATIENCE = Number(process.env.BM_ESPERA) || 60000;

// ── Worker en memoria ──
export function makeEnv(extra = {}) {
    const env = Object.assign({
        BMOD_KV: makeKV(), LICENSE_SECRET: 'local-secret', ADMIN_SECRET: 'local-admin', APP_ORIGIN: SITE,
        APP_PATH: '/BERSERKERMOD.html', LANDING_URL: SITE + '/', ENABLE_HEALTH_SYNC: 'false', DO_DATA: 'on', KV_MIRROR: 'on', DATA_EPOCH: '1'
    }, extra);
    env.NOTIFIER = makeDONamespace(Notifier, env);
    return env;
}
const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => { }); } };
export async function call(env, method, p, body, headers = {}) {
    const init = { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1', ...headers } };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await worker.fetch(new Request(API + p, init), env, ctx);
    return { status: res.status, body: await res.json().catch(() => null) };
}

// ── Chrome ──
const groupPhones = new AsyncLocalStorage();   // lo que abrió cada grupo de pruebas, para cerrarlo cuando termina
function chromePath() {
    const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    return [process.env.CHROME_PATH, ...pf.map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
        '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f)) || '';
}
// Cada Chrome usa una carpeta propia en la temporal. Se borra al cerrarlo, y también si la prueba falla, tira un error, sale antes o se
// corta con Ctrl+C. Lleva en el nombre el número de este proceso: si lo matan de golpe, la próxima corrida ve que ya no existe y la borra.
const folders = new Map();   // carpeta → su Chrome
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
function wipe(dir, ms = 8000) {   // Windows tarda en soltar los archivos: se insiste
    for (const end = Date.now() + ms; ; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)) {
        try { fs.rmSync(dir, { recursive: true, force: true }); folders.delete(dir); return; } catch { if (Date.now() > end) return; }
    }
}
function newFolder() {
    for (const e of fs.readdirSync(os.tmpdir(), { withFileTypes: true })) { const m = /^bm-test-(\d+)-\w{6}$/.exec(e.name); if (m && e.isDirectory() && !alive(Number(m[1]))) wipe(path.join(os.tmpdir(), e.name), 0); }
    return fs.mkdtempSync(path.join(os.tmpdir(), `bm-test-${process.pid}-`));
}
// Fuera de Windows se mata el grupo entero: los procesos hijos de Chrome viven un instante más que él, y volvían a crear la carpeta ya borrada
const posix = process.platform !== 'win32';
process.on('exit', () => { for (const [dir, proc] of folders) { try { if (posix) process.kill(-proc.pid, 'SIGKILL'); else proc.kill('SIGKILL'); } catch { /* ya cerró */ } wipe(dir); } });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => process.exit(1));

// Las únicas variables que recibe Chrome: ninguna es de quien corre las pruebas. Las vacías son las que Node, en Windows, completa solo si
// faltan. USERPROFILE también la agrega Node, y se deja: sin ella Chrome no abre. CHROME_HEADLESS: que no mande informes de falla.
// BREAKPAD_DUMP_LOCATION: dónde los guarda fuera de Windows. Va en su carpeta, para que launch no lo deje escribirlos.
const chromeEnv = (dir) => ({
    CHROME_HEADLESS: '1', ...(process.platform === 'win32'
        ? { SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, PATH: '', USERNAME: '', USERDOMAIN: '', LOGONSERVER: '', HOMEDRIVE: '', HOMEPATH: '' }
        : { PATH: process.env.PATH, HOME: dir, LANG: 'C.UTF-8', BREAKPAD_DUMP_LOCATION: path.join(dir, 'Crashpad') })
});
// Abre un Chrome sin ventana. args: las banderas de cada uso. dir: para volver a abrir la misma carpeta. Lo usan también guiones de afuera.
export async function launch({ args = [], dir = newFolder() } = {}) {
    // Que no guarde informes de falla: apenas abre, las carpetas donde los escribe pasan a ser archivos vacíos y no tiene dónde. Quien atiende
    // las caídas sigue andando, así que lo demás no cambia. La bandera va solo en Windows: en Linux, con ella, Chrome no carga ninguna página.
    const home = path.join(dir, 'Crashpad'), spots = (posix ? ['new', 'pending', 'completed'] : ['reports']).map((n) => path.join(home, n));
    const clear = () => spots.forEach((f) => fs.rmSync(f, { recursive: true, force: true }));
    clear();
    const proc = spawn(chromePath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
        '--disable-extensions', '--mute-audio', ...(posix ? [] : ['--disable-crashpad-for-testing']), ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], env: chromeEnv(dir), detached: posix });
    folders.set(dir, proc);
    const url = await new Promise((res, rej) => {
        let out = '';
        proc.stderr.on('data', (d) => { out += d; const m = out.match(/DevTools listening on (ws:\S+)/); if (m) res(m[1]); });
        setTimeout(() => rej(new Error('Chrome no arrancó: ' + out.slice(-300))), 60000).unref();   // en frío, con el disco ocupado, pasa los 20 s
    });
    clear(); fs.mkdirSync(home, { recursive: true }); spots.forEach((f) => fs.writeFileSync(f, ''));
    return { proc, url, dir };
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

class Conn {
    constructor(ws) {
        this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map();
        ws.onmessage = (m) => {
            const d = JSON.parse(m.data);
            if (!d.id) { for (const f of this.handlers.get((d.sessionId || '') + d.method) || []) f(d.params); return; }
            const q = this.pending.get(d.id); if (!q) return;
            this.pending.delete(d.id);
            if (d.error) q.rej(new Error(q.method + ': ' + d.error.message)); else q.res(d.result);
        };
    }
    send(method, params = {}, sessionId) {
        const id = ++this.id;
        this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
        return new Promise((res, rej) => this.pending.set(id, { res, rej, method }));
    }
    on(event, f, sessionId = '') { const k = sessionId + event; this.handlers.set(k, (this.handlers.get(k) || []).concat(f)); }
}

// Un Google Drive de mentira: la carpeta privada de la app, con lo que contesta la API (listar, leer, crear y pisar).
// files: nombre → { id, at, text }. log: lo que se escribió, "crear nombre" o "pisar nombre". fail(pedido) = true: contesta 500
export function makeDrive() {
    const files = {}, log = [], d = { files, log, fail: () => false }; let clock = Date.now();
    const at = () => new Date(clock += 1000).toISOString(), byId = (u) => { const id = u.pathname.split('/').pop(); return Object.keys(files).find((k) => files[k].id === id); };
    d.put = (name, obj) => { files[name] = { id: files[name] ? files[name].id : 'f' + clock + Object.keys(files).length, at: at(), text: typeof obj === 'string' ? obj : JSON.stringify(obj) }; };
    d.get = (name) => files[name] && JSON.parse(files[name].text);
    d.answer = (method, u, body) => {
        if (d.fail(method + ' ' + u.pathname)) return [500, '{}'];
        const name = byId(u);
        if (method === 'GET' && u.searchParams.get('alt') === 'media') return name ? [200, files[name].text] : [404, '{}'];
        if (method === 'GET') { const n = /name='([^']+)'/.exec(u.searchParams.get('q'))[1]; return [200, JSON.stringify({ files: files[n] ? [{ id: files[n].id, name: n, modifiedTime: files[n].at }] : [] })]; }
        if (method === 'PATCH' && name) { log.push('pisar ' + name); d.put(name, body); return [200, '{}']; }
        const parts = String(body).split(/\r\n--[^\r\n]+|\r\n\r\n/), n = JSON.parse(parts[1]).name;   // multipart: los datos del archivo y el archivo
        log.push('crear ' + n); d.put(n, parts[3]); return [200, JSON.stringify({ id: files[n].id })];
    };
    return d;
}

// null si no hay Chrome en esta computadora (en CI es un error: ahí tiene que estar)
export async function browser({ lang = 'es-AR' } = {}) {
    if (!chromePath()) { if (process.env.CI) throw new Error('No hay Chrome en CI'); return null; }
    const { proc, url, dir } = await launch({ args: ['--disable-web-security', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-background-networking', '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
        '--lang=' + lang, '--accept-lang=' + lang, ...(process.env.CI ? ['--no-sandbox'] : [])] });
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new Conn(ws);

    // Un teléfono = un almacenamiento propio. phone.tab() abre la app (dos veces = dos pestañas).
    // net.on = false corta la red; net.api = false, solo el servidor. onApi(request, url) puede contestar en lugar del Worker ('cut': se corta ese pedido).
    // locale: el idioma del teléfono (decide si los números usan coma o punto). Se fija siempre: si no,
    // en CI mandaría el de esa máquina.
    // drive: la cuenta de Google (makeDrive). Dos teléfonos con la misma comparten las copias.
    // edit(archivo, texto) puede cambiar una página antes de que cargue: lo que Chrome no imita de un iPhone.
    async function phone({ env, width = Number(process.env.BM_W) || 390, height = 844, net = { on: true }, onApi, drive, ua, edit, locale = lang } = {}) {
        const { browserContextId } = await c.send('Target.createBrowserContext', { disposeOnDetach: true });
        const mine = groupPhones.getStore();
        if (mine) mine.push(() => c.send('Target.disposeBrowserContext', { browserContextId }).catch(() => { }));
        const ph = { env, net, log: [], out: [] };   // log = pedidos al Worker, "MÉTODO /ruta". out = lo que quiso ir a otro sitio (se corta)
        ph.tab = async () => {
            const { targetId } = await c.send('Target.createTarget', { url: 'about:blank', browserContextId });
            const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
            const s = (m, p) => c.send(m, p, sessionId);
            const t = { errors: [], cdp: s };
            await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
            await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
            if (process.env.BM_CPU) await s('Emulation.setCPUThrottlingRate', { rate: Number(process.env.BM_CPU) });   // BM_CPU=4: como un teléfono lento
            await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
            await s('Emulation.setLocaleOverride', { locale }).catch(() => { });   // dos pestañas del mismo teléfono comparten el ajuste
            if (process.env.TZ) await s('Emulation.setTimezoneOverride', { timezoneId: process.env.TZ }).catch(() => { });
            if (CLOCK) await s('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });   // la hora de reloj.mjs
            await s('Emulation.setUserAgentOverride', { userAgent: ua || 'Mozilla/5.0 (Linux; Android 13; 2201117TL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', acceptLanguage: lang });
            c.on('Runtime.exceptionThrown', (p) => t.errors.push(((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').split('\n').slice(0, 2).join(' | ')), sessionId);
            // Un sitio que la app usa y no está en su lista (Content-Security-Policy): Chrome lo corta, y acá cuenta como un error de la página
            await s('Audits.enable'); c.on('Audits.issueAdded', ({ issue }) => { const d = issue.details.contentSecurityPolicyIssueDetails; if (d) t.errors.push('fuera de la lista de sitios: ' + d.violatedDirective + ' ' + (d.blockedURL || '')); }, sessionId);
            c.on('Page.javascriptDialogOpening', () => { s('Page.handleJavaScriptDialog', { accept: true }).catch(() => { }); }, sessionId);
            c.on('Fetch.requestPaused', async (p) => {
                const u = new URL(p.request.url);
                const fail = () => s('Fetch.failRequest', { requestId: p.requestId, errorReason: 'InternetDisconnected' }).catch(() => { });
                const reply = (code, headers, buf) => s('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: code, responseHeaders: Object.entries(headers).map(([name, value]) => ({ name, value: String(value) })), body: buf.toString('base64') }).catch(() => { });
                if (/^(data|blob):$/.test(u.protocol)) return s('Fetch.continueRequest', { requestId: p.requestId }).catch(() => { });
                if (!net.on || (net.api === false && u.origin === API)) return fail();
                if (u.origin === SITE || u.origin === LOCAL) {
                    const f = path.join(ROOT, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
                    if (!fs.existsSync(f)) return reply(404, { 'content-type': 'text/plain' }, Buffer.from('404'));
                    return reply(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }, edit && f.endsWith('.html') ? Buffer.from(edit(u.pathname, fs.readFileSync(f, 'utf8'))) : fs.readFileSync(f));
                }
                const body = async () => p.request.postData ?? (p.request.hasPostData ? (await s('Network.getRequestPostData', { requestId: p.networkId })).postData : undefined);
                if (drive && u.origin === 'https://www.googleapis.com') { const [code, out] = drive.answer(p.request.method, u, await body()); return reply(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, Buffer.from(out)); }
                if (u.origin !== API) ph.out.push(p.request.url);
                if (u.origin !== API || !env) return fail();
                ph.log.push(p.request.method + ' ' + u.pathname);
                const own = onApi && await onApi(p.request, u);
                if (own === 'cut') return fail();
                if (own) return reply(own.status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, Buffer.from(JSON.stringify(own.body)));
                try {
                    const init = { method: p.request.method, headers: { ...p.request.headers, 'CF-Connecting-IP': '10.0.0.9' } };
                    if (!['GET', 'HEAD'].includes(p.request.method)) init.body = await body();
                    const r = await worker.fetch(new Request(p.request.url, init), env, ctx);
                    return reply(r.status, Object.fromEntries(r.headers), Buffer.from(await r.arrayBuffer()));
                } catch (e) { t.errors.push('Worker: ' + e.message); return fail(); }
            }, sessionId);
            await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
            t.eval = async (expression) => {
                const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true, replMode: true });
                if (r.exceptionDetails) throw new Error('página: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text).slice(0, 400));
                return r.result.value;
            };
            // Espera a que la expresión dé verdadero (hasta ms). Devuelve si pasó. Si la página se recarga
            // justo en ese momento, Chrome no contesta nunca esa consulta: se abandona y se pregunta de nuevo.
            t.until = async (expression, ms = PATIENCE) => {
                for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) if (await Promise.race([t.eval(expression).catch(() => false), sleep(2000)])) return true;
                console.log(`    (no pasó en ${ms / 1000} s: ${expression.slice(0, 100)})`); return false;
            };
            t.go = async (url = APP) => {
                const load = new Promise((r) => c.on('Page.loadEventFired', r, sessionId));
                await s('Page.navigate', { url }); await Promise.race([load, sleep(60000)]);
                // Con la PC cargada puede tardar: si no llega, se dice. Seguir con la app a medio cargar daba fallas al azar
                if (!await t.until(`typeof state !== 'undefined' && document.readyState === 'complete'`, 60000)) throw new Error('la página no terminó de cargar: ' + url);
                await sleep(250);
            };
            // Un dedo de verdad sobre el elemento que da la expresión: es lo que Chrome pide para abrir un pago. Espera a que esté quieto y sin nada encima
            t.touch = async (el) => {
                await t.eval(`(${el}).scrollIntoView({block:'center'})`); const where = `(()=>{const e=${el},r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return[x,y,e.contains(document.elementFromPoint(x,y))]})()`;
                let [x, y, on] = [0, 0, false]; for (const end = Date.now() + 10000; Date.now() < end; await sleep(100)) { const was = [x, y].join(); [x, y, on] = await t.eval(where); if (on && [x, y].join() === was) break; }
                if (!on) throw new Error('hay algo encima de ' + el);
                await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            };
            t.shot = async (file) => fs.writeFileSync(file, Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
            t.close = () => c.send('Target.closeTarget', { targetId });
            // Toca el último botón visible con ese texto. Devuelve false si no está.
            t.tap = (text, sel = 'button, a, [onclick]') => t.eval(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.getClientRects().length&&x.textContent.replace(/\\s+/g,' ').includes(${JSON.stringify(text)})).pop();if(b)b.click();return !!b})()`);
            t.text = (sel = 'body') => t.eval(`((document.querySelector(${JSON.stringify(sel)})||{}).innerText||'').replace(/\\s+/g,' ')`);
            return t;
        };
        return ph;
    }
    const close = async () => {
        // Chrome puede cortar la conexión antes de contestar: no se espera para siempre
        await Promise.race([c.send('Browser.close').catch(() => { }), sleep(3000)]); await sleep(300);
        try { ws.close(); } catch { /* ya cerró */ }
        if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch { /* ya cerró */ } await Promise.race([new Promise((r) => proc.once('exit', r)), sleep(3000)]); }
        wipe(dir);
    };
    return { phone, close, dir, proc };
}

// ── Datos inventados ──
// Usuario con la rutina que arma la app y n sesiones (una cada dos días, hasta anteayer). Ya vio los avisos de una sola vez:
// si no, la app los anota sola unos segundos después de abrir, a veces en medio de una comparación
export const seed = (n = 4, lang = 'es') => `(()=>{
    const plan = selectWorkoutPlan(4, 'intermedio', 'muscle').plan, iso = (d) => localDateStr(d);
    const user = { name: 'Prueba', age: 30, weight: 80, height: 178, sex: 'M', level: 'intermedio', goal: 'muscle', days: 4, wantsNutrition: true, country: 'Argentina', created: iso(new Date(Date.now() - 60 * 864e5)), routinePlan: plan, routinePlanGen: 2, routinePlanHash: routineInputHash({ goal: 'muscle', days: 4, level: 'intermedio' }) };
    const ss = [];
    for (let i = ${n}; i >= 1; i--) { const d = new Date(Date.now() - i * 2 * 864e5), pd = plan[(${n} - i) % plan.length]; ss.unshift({ id: d.getTime(), date: iso(d), day: pd.name, duration: 55, exercises: pd.exercises.filter((e) => e.kind !== 'cardio').map((e) => ({ exercise: e.name, sets: Array.from({ length: 3 }, () => ({ kg: 60, reps: 8 })) })) }); }
    localStorage.setItem('bm-user', JSON.stringify(user)); localStorage.setItem('bm-sessions', JSON.stringify(ss));
    localStorage.setItem('bm-lang', '${lang}'); localStorage.setItem('bm-terms-ok', TERMS_VERSION); ['bm-tip-me', 'bm-tip-rest'].forEach(tipSeen);
})()`;
// Teléfono con ese usuario y la app ya abierta
export async function ready(b, opts = {}, n = 4, lang = 'es') {
    const p = await b.phone(opts), t = await p.tab();
    await t.go(); await t.eval(seed(n, lang)); await t.go();
    return { p, t };
}
// Coach inventado: activa un código local y arma una rutina. Devuelve el link (token) y el id de cada alumno.
export async function makeCoach(b, env, name, students, plan) {
    const { p, t } = await ready(b, { env }, 0);
    const code = (await call(env, 'POST', '/api/admin/codes', { count: 1, product: 'coach', months: 1 }, { 'x-admin-secret': 'local-admin' })).body.codes[0];
    await t.eval(`await activateCode('${code.code || code}')`);
    const out = [];
    for (const s of students) out.push(await t.eval(`await api('POST', '/api/routines', ${JSON.stringify({ alumno_name: s, coach_name: name, name: 'Rutina de ' + name, plan })})`));
    return { p, t, shares: out.map((r) => ({ id: r.id || r.routine_id, token: r.share_token || r.token || '' })) };
}

export const SAVED = `!document.querySelector('.fv-modal')`;   // en el link: la hoja se cierra cuando quedó guardado
// El link de un alumno abierto en su teléfono (en otro que el de la app)
export async function openLink(b, env, token, opts = {}) {
    const p = await b.phone({ env, ...opts }), t = await p.tab(), url = APP + '?r=' + token, open = `state.viewMode==='alumno' && Array.isArray(state.alumnoLocalPlan)`;
    const reload = async () => { await t.go(url); await t.until(open); };
    await t.go(url); await t.eval(`localStorage.setItem('bm-lang','es');localStorage.setItem('bm-terms-ok',TERMS_VERSION)`); await reload();
    const rows = `[...document.querySelectorAll('.fv-modal .fv-card > div > div')].filter(x=>x.querySelector('input'))`;
    return {
        p, t, reload, env, token,
        post: async (body) => { await call(env, 'POST', '/api/shares/' + token + '/sessions', { date: await t.eval('todayStr()'), ...body }); await reload(); },
        day: async () => ((await call(env, 'GET', '/api/shares/' + token)).body.sessions || [])[0],
        open: (i = 0) => t.eval(`openAlumnoSessionSheet(state.alumnoLocalPlan[${i}])`),
        save: async (button = 'Guardar') => { await t.tap(button); await t.until(SAVED); },
        cards: () => t.eval(`${rows}.map(x=>x.firstChild.textContent+': '+(x.querySelector('button')?[...x.children].filter(l=>l.querySelector('input')).map(l=>[...l.querySelectorAll('input')].map(i=>i.value).join('x')).join(' '):[...x.querySelectorAll('input')].map(i=>i.value).join(','))).join(' | ')`),
        write: (i, vals) => t.eval(`(()=>{const c=${rows}[${i}],l=c.querySelector('button')?[...c.children].filter(x=>x.querySelector('input')):[c];${JSON.stringify(vals)}.forEach((v,r)=>[...l[r].querySelectorAll('input')].slice(0,v.length).forEach((e,k)=>{e.value=String(v[k]);e.dispatchEvent(new Event('input',{bubbles:true}))}))})()`),
        addSet: (i) => t.eval(`${rows}[${i}].querySelector('button').click()`)
    };
}
// Restaurar una copia como una persona, y hasta que la app volvió a abrir
export async function restoreCopy(t, c) { await t.eval(`window.__old=1;openBackup(${JSON.stringify(c)});[...document.querySelectorAll('.fv-modal button')].find(x=>x.textContent.trim()===t('imp_confirm')).click()`); await t.until(`!window.__old&&document.readyState==='complete'&&!!state.user`); }
// El alumno con la rutina del coach en su app. say.api puede contestar en lugar del servidor, y bodies es lo que se mandó
export async function makeStudent(b, plan, opts = {}) {
    const env = makeEnv(), { shares: [s] } = await makeCoach(b, env, 'Ana', ['Prueba'], plan), say = {}, bodies = [], path = '/api/shares/' + s.token, POST = 'POST ' + path + '/sessions';
    const { p, t } = await ready(b, { ...opts, env, onApi: (r, u) => { if (r.method + ' ' + u.pathname === POST) bodies.push(r.postData); return say.api && say.api(r, u); } }, 0);
    await t.eval(`{const s=await apiGetShareByToken('${s.token}');linkCoachRoutine(Object.assign({share_token:'${s.token}'},s.routine),true,s)}`); await t.go();
    const all = async () => (await call(env, 'GET', path)).body.sessions || [];
    return {
        p, t, env, say, bodies, path, token: s.token, id: s.id, all, day: async (n = 0) => { const d = await t.eval(`perfAddDays(todayStr(),-${n})`); return (await all()).find((x) => x.date === d); },
        post: async (body, n = 0) => call(env, 'POST', path + '/sessions', { date: await t.eval(`perfAddDays(todayStr(),-${n})`), ...body }),
        train: async (kg = '60') => { await t.eval(`document.querySelectorAll('[id$=modal]').forEach(x=>x.style.display='none');switchTab('routines');[...document.querySelectorAll('#view-routines .rt-set-row')].forEach(r=>[...r.querySelectorAll('input')].forEach((e,k)=>{e.value=['${kg}','8'][k];e.dispatchEvent(new Event('input',{bubbles:true}))}));finishRoutineSession()`); await sleep(150); await t.tap('aparte'); await sleep(50); },
        // forget: vacía la cola y deja terminar el envío en curso. Con la señal todavía cortada: si vuelve antes, ese envío sale
        forget: () => t.eval('saveCoachOutbox([]);await flushCoachOutbox()'),
        copy: () => t.eval('buildBackup()'), flush: () => t.eval('await flushCoachOutbox()'), queue: () => t.eval('coachOutbox().length'), sent: () => p.log.filter((x) => x === POST).length,
        restore: (c) => restoreCopy(t, c)
    };
}

// Los entrenos en curso que hay en IndexedDB (ninguno, en una versión que no lo usa)
export const KEPT = `await new Promise((ok)=>{const r=indexedDB.open('bm-drafts');r.onupgradeneeded=()=>r.transaction.abort();r.onerror=()=>ok([]);r.onsuccess=()=>{const q=r.result.transaction('drafts').objectStore('drafts').getAll();q.onsuccess=()=>{r.result.close();ok(q.result)}}})`;
// Los vuelve a poner, como si otra copia de la app los hubiera escrito tarde
export const putKept = (l) => `await new Promise((ok)=>{const r=indexedDB.open('bm-drafts');r.onsuccess=()=>{const x=r.result.transaction('drafts','readwrite');${JSON.stringify(l)}.forEach((d)=>x.objectStore('drafts').put(d));x.oncomplete=()=>{r.result.close();ok()}}})`;
// Cierre brusco: Chrome pasa localStorage al disco con demora, así que al abrir está como un rato antes. Acá se lo vuelve
// atrás a mano (SNAP es cómo estaba) con la app ya cerrada, desde otra página del sitio. Con varias pestañas, se cierran
// todas y se vuelven a abrir a la vez.
export const SNAP = `JSON.stringify(Object.assign({},localStorage))`;
// Sincronizar con el coach ahora, y que termine. La app también lo hace sola un rato después de abrir, y con una en marcha
// syncCoachRoutines no hace nada: esperar a que termine y pedirlo van en el mismo paso, para que no empiece otra en el medio
export const SYNC = `await (async()=>{while(_coachSyncing)await new Promise(r=>setTimeout(r,20));await syncCoachRoutines(true)})()`;
// Para onApi. El servidor anterior: no dice la hora, no mira la versión y no conoce el pedido de un día suelto
export const oldWorker = (l) => async (r, u) => {
    if (!u.pathname.startsWith(l.path)) return null;
    if (u.pathname.startsWith(l.path + '/sessions/')) return { status: 404, body: { error: 'Not found' } };
    const res = await call(l.env, r.method, u.pathname, r.method === 'POST' ? { ...JSON.parse(r.postData), base_at: undefined } : undefined); delete res.body.now; return res;
};
// Abre una lista de Stats o de Cardio tocando su título (la 0 es la de arriba), si no estaba abierta
export const unfold = (view, n) => `(()=>{const e=document.querySelectorAll('#view-${view} .fold-btn')[${n}];if(e.getAttribute('aria-expanded')!=='true')e.click()})()`;
// Perfil → Configuración → Resetear App. yes: también lo confirma
export async function askReset(t, yes = true) {
    const ok = `[...document.querySelectorAll('.bm-confirm button,.fv-modal .btn-danger')].pop()`;
    await t.eval(`switchTab('profile');openSettings();[...document.querySelectorAll('#view-profile button')].filter(x=>x.textContent.trim()===t('prof_reset')).pop().click()`);
    await t.until(`!!${ok}`); if (yes) await t.eval(`${ok}.click()`);
}
// Cierra la app: la pestaña pasa a otra página del sitio. Si la app se recarga sola justo entonces, Chrome descarta el
// pedido y la pestaña no sale: se insiste
export async function away(t) {
    for (const end = Date.now() + 60000; Date.now() < end;) {
        await t.cdp('Page.navigate', { url: APP.replace(/[^/]*$/, 'sw.js') });
        for (const soon = Date.now() + 3000; Date.now() < soon; await sleep(40)) if (await Promise.race([t.eval(`location.pathname.endsWith('sw.js')`).catch(() => false), sleep(1000)])) return;
    }
    throw new Error('la pestaña no salió de la app');
}
// gone: lo que pasa con la app ya cerrada, antes de volver a abrirla (que vuelva la señal, por ejemplo)
export async function crash(tabs, snap, gone) {
    const l = [].concat(tabs), sorted = (s) => JSON.stringify(Object.entries(JSON.parse(s)).sort());
    for (const t of l) await away(t);
    if (gone) gone();
    await l[0].eval(`(()=>{localStorage.clear();Object.entries(JSON.parse(${JSON.stringify(snap)})).forEach(([k,v])=>localStorage.setItem(k,v))})()`);
    for (const t of l) await t.until(`JSON.stringify(Object.entries(Object.assign({},localStorage)).sort())===${JSON.stringify(sorted(snap))}`);
    await Promise.all(l.map((t) => t.go()));
}
// La pestaña está a la vista desde que abre (las del banco figuran ocultas)
export const visible = (t) => t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>false})` });

// ── Resultado ──
// Una licencia ya activada en el teléfono: { product, trial, exp, code }
export const license = (t, o, more = '') => t.eval(`localStorage.setItem('bm-license',btoa(JSON.stringify(${JSON.stringify({ tier: 'premium', deviceId: 'x', ...o })}))+'.x');localStorage.setItem('bm-license-checked',Date.now());applyLicense();${more}`);
export function suite(title) {
    let pass = 0, fail = 0;
    // Como mucho 4 grupos a la vez (BM_JUNTOS lo cambia): con todos juntos la PC se satura y cada página tarda mucho más
    let free = Number(process.env.BM_JUNTOS) || 4; const queue = [];
    console.log('\n=== navegador: ' + title + ' ===\n');
    // Cada grupo junta sus renglones y los imprime al final: varios corren a la vez sin mezclarse
    // BM_SOLO=texto corre solo los grupos que lo tienen en el nombre (para trabajar en uno)
    const group = async (name, fn) => {
        if (process.env.BM_SOLO && !name.includes(process.env.BM_SOLO)) return;
        if (free > 0) free--; else await new Promise((r) => queue.push(r));
        const lines = [], ok = (what, cond, extra) => { if (cond) pass++; else fail++; lines.push((cond ? '  ✓ ' : '  ✗ ') + what + (cond || extra === undefined ? '' : '  → ' + JSON.stringify(extra).slice(0, 500))); };
        const open = [];
        try { await groupPhones.run(open, () => fn(ok)); } catch (e) { ok(name + ': terminó sin errores', false, e.message); }
        // Sus pestañas se cierran: si quedaban todas hasta el final, se acababa la memoria y las que seguían no cargaban
        await Promise.race([Promise.all(open.map((close) => close())), sleep(5000)]);
        if (queue.length) queue.shift()(); else free++;
        console.log('· ' + name + '\n' + lines.join('\n'));
    };
    const end = () => { console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===\n'); process.exit(fail ? 1 : 0); };
    return { group, end };
}
