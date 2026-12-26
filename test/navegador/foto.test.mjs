// La foto de perfil: se acomoda antes de guardarla, se ve arriba y en Perfil, queda solo en el teléfono (ni la copia, ni
// Drive, ni el servidor, ni el coach), y si algo falla queda todo como estaba.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askReset, browser, makeCoach, makeDrive, makeEnv, PATIENCE, ready, seed, sleep, suite, visible } from './banco.mjs';

const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('foto de perfil');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-foto-'));
process.on('exit', () => fs.rmSync(DIR, { recursive: true, force: true }));

// ── Las fotos inventadas ──
// Lo que un celular le agrega a una foto: la marca de la cámara, para qué lado se sacó y la ubicación
function camera(jpeg, turn) {
    const x = Buffer.alloc(122); let at = 2; const n = (...l) => l.forEach(([v, size]) => { at = size === 4 ? x.writeUInt32BE(v, at) : x.writeUInt16BE(v, at); });
    x.write('MM'); n([42], [8, 4], [3], [0x010f], [2], [17, 4], [50, 4], [0x0112], [3], [1, 4], [turn], [0], [0x8825], [4], [1, 4], [68, 4], [0, 4]);
    x.write('CAMARA-INVENTADA', 50, 'latin1'); at = 68; n([2], [1], [2], [2, 4]); x.write('S', at, 'latin1'); at += 4; n([2], [5], [3, 4], [98, 4], [0, 4], [34, 4], [1, 4], [36, 4], [1, 4], [12, 4], [1, 4]);
    const head = Buffer.from([0xff, 0xe1, 0, 8 + x.length, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    return Buffer.concat([jpeg.subarray(0, 2), head, x, jpeg.subarray(2)]);
}
// Las partes de un JPEG, hasta donde empieza el dibujo: e0 es el encabezado común; e1 a ef y fe, lo que se le puede agregar
function parts(jpeg) { const out = []; for (let i = 2; jpeg[i] === 0xff && jpeg[i + 1] !== 0xda; i += 2 + jpeg.readUInt16BE(i + 2)) out.push(jpeg[i + 1].toString(16)); return out; }
const bytes = (src) => Buffer.from(src.split(',')[1], 'base64');
const draw = (t, w, hh, code, type = 'image/jpeg') => t.eval(`(()=>{const c=document.createElement('canvas');c.width=${w};c.height=${hh};const x=c.getContext('2d');${code};return c.toDataURL('${type}',.95)})()`).then(bytes);
const file = (name, data) => { const f = path.join(DIR, name); fs.writeFileSync(f, data); return f; };
const paint = (color) => `x.fillStyle='${color}';x.fillRect(0,0,c.width,c.height)`;

// ── La app ──
const HEAD = '#profile-head', FACE = `document.querySelector('${HEAD} .profile-avatar')`;
const toast = (t) => t.eval(`document.getElementById('flash').textContent`);
const labels = (t) => t.eval(`[...document.querySelectorAll('${HEAD} button')].map(x=>x.textContent).join('|')`);
// Lo que se ve en cada círculo: las letras, o la foto (y si de verdad se dibujó)
const shown = (t) => t.eval(`[document.getElementById('app-avatar'),${FACE}].map(x=>{const i=x.querySelector('img');return i?(i.complete&&i.naturalWidth===256?'foto':'rota'):x.textContent}).join()`);
const width = (t) => t.eval(`Math.round(${FACE}.getBoundingClientRect().width)`);
// Las fotos de perfil guardadas, y cuántas de progreso
const STORED = `await new Promise((ok)=>{const r=indexedDB.open('bm-avatar');r.onupgradeneeded=()=>r.transaction.abort();r.onerror=()=>ok([]);r.onsuccess=()=>{const q=r.result.transaction('photo').objectStore('photo').getAll();q.onsuccess=()=>{r.result.close();ok(q.result)}}})`;
const putRaw = (rec) => `await avatarTx('readwrite',(st)=>st.put(${JSON.stringify(rec)}))`;
const back = (t) => t.eval(`document.dispatchEvent(new Event('visibilitychange'))`);
// Elige un archivo en el selector que abre el botón. Si es una imagen, aparece la ventana para acomodarla
const FIT = `document.querySelector('.ava-fit')`, press = (n) => `document.querySelectorAll('.fv-modal .bm-confirm-row button')[${n}].click()`, idle = (t) => t.until(`!document.querySelector('${HEAD} button:disabled')`);   // 0: Cancelar. 1: Guardar
async function pick(t, f) {
    await t.eval(`document.getElementById('flash').textContent=''`);
    const { result } = await t.cdp('Runtime.evaluate', { expression: `document.querySelector('${HEAD} input[type=file]')` });
    await t.cdp('DOM.setFileInputFiles', { files: [f], objectId: result.objectId });
    await t.until(`!!${FIT}||document.getElementById('flash').textContent!==''`);
}
// La elige y la guarda como aparece, sin moverla
async function choose(t, f, wait = `document.getElementById('flash').textContent!==''`) { await pick(t, f); if (await t.eval(`!!${FIT}`)) await t.eval(press(1)); await t.until(wait); await idle(t); }
// Una foto en la que cada punto dice dónde está: el rojo crece de izquierda a derecha, y el verde de arriba abajo
const map = (w, hh) => `const d=x.createImageData(${w},${hh});for(let i=0;i<${w * hh};i++)d.data.set([i%${w}/${w - 1}*255,(i/${w}|0)/${hh - 1}*255,0,255],i*4);x.putImageData(d,0,0)`;
// Qué parte de esa foto muestra una imagen en el centro y cerca de los cuatro bordes del círculo: por mil del ancho y por mil del alto
const parts5 = (t, src) => t.eval(`await openImage(${JSON.stringify(src)}).then(i=>{const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);return [[.5,.5],[.1,.5],[.9,.5],[.5,.1],[.5,.9]].map(([a,b])=>[...x.getImageData(a*c.width,b*c.height,1,1).data].slice(0,2).map(v=>Math.round(v/.255)))})`);
const spot = (t) => t.eval(`(()=>{const r=${FIT}.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`);
const onScreen = async (t) => parts5(t, 'data:image/png;base64,' + (await t.cdp('Page.captureScreenshot', { format: 'png', clip: await spot(t) })).data);
const near = (a, b2, d = 15) => a.flat().every((v, i) => Math.abs(v - b2.flat()[i]) <= d);
// La parte que se tiene que ver, a partir del cuadrado elegido (izquierda, arriba y lado, en píxeles de la foto)
const square = (w, hh, x, y, s) => [[.5, .5], [.1, .5], [.9, .5], [.5, .1], [.5, .9]].map(([a, c]) => [(x + a * s) / w * 1000, (y + c * s) / hh * 1000]);
// Dedos de verdad: van de un lugar al otro en varios pasos. Cada uno, medido desde el centro del círculo
async function fingers(t, from, to) {
    const r = await spot(t), cx = r.x + r.width / 2, cy = r.y + r.height / 2, send = (type, l) => t.cdp('Input.dispatchTouchEvent', { type, touchPoints: l.map(([x, y], id) => ({ x: cx + x, y: cy + y, id })) });
    await send('touchStart', from); for (let i = 1; i <= 8; i++) await send('touchMove', from.map(([x, y], k) => [x + (to[k][0] - x) * i / 8, y + (to[k][1] - y) * i / 8])); await send('touchEnd', []);
}
async function phone(opts = {}, lang = 'es') {
    const { p, t } = await ready(b, { env: makeEnv(), ...opts }, 3, lang); await visible(t); await t.go(); await t.eval(`switchTab('profile')`);
    return { p, t };
}

await Promise.all([
    group('Agregar, cambiar y quitar', async (ok) => {
        const { t } = await phone();
        ok('sin foto, las iniciales: arriba y en Perfil', await shown(t) === 'P,P' && await width(t) === 72, [await shown(t), await width(t)]);
        ok('con un solo botón', await labels(t) === 'Agregar foto', await labels(t));
        const asked = await t.eval(`(()=>{const o=HTMLInputElement.prototype.click,l=[];HTMLInputElement.prototype.click=function(){l.push(this.type+' '+this.accept+' '+this.hasAttribute('capture')+' '+this.multiple)};document.querySelector('${HEAD} .btn').click();${FACE}.click();HTMLInputElement.prototype.click=o;return l})()`);
        ok('que abre el selector de imágenes de siempre, igual que tocar el círculo', asked.join() === 'file image/* false false,file image/* false false', asked);

        // Sacada con el celular parado: viene acostada, y dice que hay que girarla. Derecha, el centro es claro arriba y oscuro abajo,
        // azul a la izquierda y rojo a la derecha. Lo que sobra es verde (arriba) y amarillo (abajo)
        const raw = await draw(t, 400, 200, `[['#0f0',0,0,100,200],['#f00',100,0,100,100],['#600',200,0,100,100],['#00f',100,100,100,100],['#006',200,100,100,100],['#ff0',300,0,100,200]].forEach(([f,...r])=>{x.fillStyle=f;x.fillRect(...r)})`), photo = camera(raw, 6);
        const size = await t.eval(`await openImage('data:image/jpeg;base64,${photo.toString('base64')}').then(i=>i.naturalWidth+'x'+i.naturalHeight)`);
        ok('(la foto de prueba está girada y trae la cámara y la ubicación)', size === '200x400' && parts(photo).includes('e1') && photo.includes('CAMARA-INVENTADA'), [size, parts(photo)]);
        await choose(t, file('parada.jpg', photo));
        ok('elegida, se ve arriba y en Perfil, más grande', await shown(t) === 'foto,foto' && await width(t) === 112 && /Foto guardada/.test(await toast(t)), [await shown(t), await width(t), await toast(t)]);
        ok('y los botones pasan a ser "Cambiar" y "Quitar"', await labels(t) === 'Cambiar|Quitar', await labels(t));
        ok('el teclado sigue en el mismo lugar', await t.eval(`document.activeElement.textContent`) === 'Cambiar', await t.eval(`document.activeElement.outerHTML.slice(0,90)`));
        const ring = `getComputedStyle(document.getElementById('app-avatar')).boxShadow`; await t.eval(`switchTab('home')`); const off = await t.until(`${ring}==='none'`); await t.eval(`switchTab('profile')`);
        ok('estando en Perfil, el de arriba se sigue marcando', off && await t.until(`/ 0px 0px 0px 4px/.test(${ring})`), await t.eval(ring));

        const [rec, ...more] = await t.eval(STORED), out = bytes(rec.src);
        ok('se guarda una sola, en JPEG y de menos de 40 KB', !more.length && rec.src.startsWith('data:image/jpeg;base64,') && out.length <= 40000, [more.length, out.length]);
        ok('sin la ubicación ni los datos de la cámara', !parts(out).some((p) => /^(e1|e[3-9a-f]|fe)$/.test(p)) && !out.includes('Exif') && !out.includes('CAMARA'), parts(out));
        const px = await t.eval(`await openImage(_avatar.src).then(i=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.drawImage(i,0,0);return [i.naturalWidth,i.naturalHeight,...[[30,30],[226,30],[30,226],[226,226]].map(p=>[...x.getImageData(...p,1,1).data].slice(0,3).map(v=>v>200?'#':v>60?'+':'.').join(''))].join(' ')})`);
        ok('de 256 × 256, derecha y recortada al centro', px === '256 256 ..# #.. ..+ +..', px);
        await t.go(); await t.eval(`switchTab('profile')`); ok('al abrir de nuevo sigue', await t.until(`!!${FACE}.querySelector('img')`) && await shown(t) === 'foto,foto', await shown(t));

        // La que más pesa: puro ruido, del tamaño justo. Y una con partes transparentes, acostada
        await choose(t, file('ruido.png', await draw(t, 256, 256, `const d=x.createImageData(256,256);let s=7;for(let i=0;i<d.data.length;i++){s=s*1103515245+12345&2147483647;d.data[i]=i%4===3?255:s>>16&255}x.putImageData(d,0,0)`, 'image/png')));
        const noise = await t.eval(STORED); ok('"Cambiar" la reemplaza: queda una, y tampoco pasa de 40 KB', noise.length === 1 && noise[0].id !== rec.id && bytes(noise[0].src).length <= 40000, noise.map((r) => bytes(r.src).length));
        await choose(t, file('transparente.png', await draw(t, 900, 300, `x.fillStyle='#080';x.fillRect(400,100,100,100)`, 'image/png')));
        ok('lo transparente queda blanco, no negro', await t.eval(`await openImage(_avatar.src).then(i=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(5,5,1,1).data[0]>245&&x.getImageData(128,128,1,1).data[0]<40})`));

        await t.eval(`document.getElementById('flash').textContent=''`); await t.tap('Quitar', HEAD + ' button'); await t.until(`!${FACE}.querySelector('img')`);
        ok('"Quitar": vuelven las iniciales y "Agregar foto"', await shown(t) === 'P,P' && await width(t) === 72 && await labels(t) === 'Agregar foto' && (await t.eval(STORED)).length === 0, [await shown(t), await labels(t)]);
        await t.go(); await t.eval(`switchTab('profile')`); await sleep(400); ok('y al abrir de nuevo no está', await shown(t) === 'P,P', await shown(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Se acomoda antes de guardarla', async (ok) => {
        const { t } = await phone(), wide = file('ancha.png', await draw(t, 600, 300, map(600, 300), 'image/png')), tab = () => t.eval(`state.tab`);
        await pick(t, wide); const S = (await spot(t)).width; let seen = await onScreen(t);
        ok('al elegirla se abre una ventana con la foto al centro, y todavía no se guarda nada', near(seen, square(600, 300, 150, 0, 300)) && (await t.eval(STORED)).length === 0 && await t.eval(`document.getElementById('app-avatar').textContent`) === 'P', [seen, (await t.eval(STORED)).length]);
        await fingers(t, [[0, 0]], [[70, 40]]); seen = await onScreen(t); const x = 150 - 70 * 300 / S;
        ok('con un dedo se mueve lo mismo que el dedo, y no para donde no sobra foto', near(seen, square(600, 300, x, 0, 300)), [seen, square(600, 300, x, 0, 300)]);
        await fingers(t, [[-100, 0]], [[130, 0]]); seen = await onScreen(t); ok('no pasa del borde: nunca queda un lugar vacío', near(seen, square(600, 300, 0, 0, 300)), seen);
        await fingers(t, [[-30, 0], [30, 0]], [[-60, 0], [60, 0]]); seen = await onScreen(t); ok('con dos se agranda, y lo que está entre los dedos queda en su lugar', near(seen, square(600, 300, 75, 75, 150)), [seen, square(600, 300, 75, 75, 150)]);
        await fingers(t, [[0, 0]], [[-90, -50]]); seen = await onScreen(t); const at = [75 + 90 * 150 / S, 75 + 50 * 150 / S, 150]; ok('agrandada, se mueve para los cuatro lados', near(seen, square(600, 300, ...at)), [seen, square(600, 300, ...at)]);
        await t.eval(press(1)); await t.until(`!!${FACE}.querySelector('img')`); await idle(t); const [rec, ...more] = await t.eval(STORED), kept = await parts5(t, rec.src);
        ok('se guarda justo lo que se veía en el círculo', !more.length && near(kept, seen, 12) && await shown(t) === 'foto,foto' && await t.eval(`!${FIT}`), [kept, seen]);

        // Con foto ya puesta: cancelar no la cambia. De las dos maneras, y tocar afuera no pierde lo acomodado
        const was = JSON.stringify(await t.eval(STORED)), same = async () => JSON.stringify(await t.eval(STORED)) === was && await t.eval(`!${FIT}`) && await shown(t) === 'foto,foto' && await tab() === 'profile' && await t.eval(`document.getElementById('flash').textContent`) === '';
        const tall = file('alta.png', await draw(t, 300, 900, map(300, 900), 'image/png')); await pick(t, tall); await fingers(t, [[0, 0]], [[0, -60]]); const y = 300 + 60 * 300 / S; seen = await onScreen(t);
        ok('una parada se mueve para arriba y para abajo', near(seen, square(300, 900, 0, y, 300)), [seen, square(300, 900, 0, y, 300)]);
        await t.eval(`document.querySelector('.fv-modal').click()`); ok('tocar afuera no la cierra', near(await onScreen(t), seen));
        await t.eval(press(0)); await idle(t); ok('"Cancelar" deja la que estaba', await same(), await shown(t)); ok('y el teclado vuelve a "Cambiar"', await t.eval(`document.activeElement.textContent`) === 'Cambiar');
        await pick(t, tall); const back1 = await t.eval(`handleBack()`); await idle(t); ok('el "atrás" de Android también cancela, y no sale de Perfil', back1 === true && await same(), [back1, await tab()]);

        // Los topes, con dos dedos. Y con el mouse, en una computadora
        await pick(t, wide); await fingers(t, [[-10, 0], [10, 0]], [[-120, 0], [120, 0]]); seen = await onScreen(t); ok('se agranda hasta 6 veces', near(seen, square(600, 300, 275, 125, 50)), seen);
        await fingers(t, [[-120, 0], [120, 0]], [[-10, 0], [10, 0]]); seen = await onScreen(t); ok('y se achica hasta que entra justa, sin bordes vacíos', near(seen, square(600, 300, 150, 0, 300)), seen);
        const r = await spot(t), mouse = (type, dx, more2 = {}, dy = 0) => t.cdp('Input.dispatchMouseEvent', { type, x: r.x + r.width / 2 + dx, y: r.y + r.height / 2 + dy, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more2 });
        await mouse('mousePressed', 0); await mouse('mouseMoved', -30); await mouse('mouseMoved', -70, {}, -190); await mouse('mouseReleased', -70, {}, -190); await mouse('mouseMoved', 60, { button: 'none', buttons: 0 }); seen = await onScreen(t); ok('con el mouse se arrastra, también si se sale del recuadro, y al soltarlo no sigue', near(seen, square(600, 300, 150 + 70 * 300 / S, 0, 300)), seen);
        await t.eval(`addEventListener('wheel',(e)=>{window.__turn=e.deltaY},{once:true})`); await mouse('mouseWheel', 0, { button: 'none', buttons: 0, deltaX: 0, deltaY: -400 }); await t.until(`!!window.__turn`); await sleep(150);
        seen = await onScreen(t); const s2 = 300 / Math.exp(-await t.eval(`__turn`) / 400), x2 = 150 + 70 * 300 / S; ok('y con la rueda se agranda', near(seen, square(600, 300, x2 + (300 - s2) / 2, (300 - s2) / 2, s2)), [seen, square(600, 300, x2 + (300 - s2) / 2, (300 - s2) / 2, s2)]);
        await t.eval(press(0)); await idle(t);

        // Muy alargada, chiquita y de cámara: siempre se guarda lo del círculo
        for (const [w, hh] of [[3000, 200], [40, 60], [4000, 3000]]) {
            await pick(t, file(`de-${w}.png`, await draw(t, w, hh, w > 3500 ? `x.drawImage((()=>{const c=document.createElement('canvas');c.width=400;c.height=300;const y=c.getContext('2d');{const x=y;${map(400, 300)}}return c})(),0,0,${w},${hh})` : map(w, hh), 'image/png')));
            const size = await t.eval(`(()=>{const c=document.querySelector('.ava-fit canvas');return c.width+'x'+c.height})()`); await fingers(t, [[0, 0]], [[-20, -20]]); seen = await onScreen(t); await t.eval(press(1)); await t.until(`/Foto guardada/.test(document.getElementById('flash').textContent)`); await idle(t); const k = await parts5(t, (await t.eval(STORED))[0].src);
            ok(`una de ${w} × ${hh} también`, near(k, seen, 20) && size === (w === 4000 ? '2048x1536' : w + 'x' + hh), [k, seen, size]);
        }
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('La ventana para acomodarla entra en todas las pantallas y en los tres idiomas', async (ok) => {
        for (const [lang, title, buttons, width, height] of [['es', 'Acomodá la foto', 'Cancelar|Guardar', 320, 568], ['en', 'Adjust your photo', 'Cancel|Save', 320, 568], ['pt', 'Ajuste a foto', 'Cancelar|Salvar', 320, 568], ['es', 'Acomodá la foto', 'Cancelar|Guardar', 740, 360]]) {
            const { t } = await phone({ width, height }, lang); await pick(t, file(`v-${lang}-${width}.png`, await draw(t, 300, 200, map(300, 200), 'image/png')));
            const m = await t.eval(`(()=>{const c=document.querySelector('.fv-card'),r=c.getBoundingClientRect(),b=[...c.querySelectorAll('.bm-confirm-row button')].map(x=>x.getBoundingClientRect()),f=${FIT}.getBoundingClientRect(),n=c.querySelector('.fv-note');return {title:c.querySelector('.fv-title').textContent,note:n.textContent,buttons:[...c.querySelectorAll('.bm-confirm-row button')].map(x=>x.textContent).join('|'),fits:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&c.scrollWidth<=c.clientWidth,scroll:c.scrollHeight-c.clientHeight,small:Math.min(...b.map(x=>x.height)),round:Math.abs(f.width-f.height)<1&&f.width>=140,inside:b.every(x=>x.bottom<=innerHeight)}})()`);
            ok(`${lang}, ${width} × ${height}: entra entera, sin desplazar, y con botones de 44 px`, m.title === title && m.buttons === buttons && m.note.length > 20 && !/ava_/.test(m.note) && m.fits && m.scroll <= 0 && m.small >= 44 && m.round && m.inside, m);
        }
    }),

    group('No sale del teléfono', async (ok) => {
        const drive = makeDrive(), env = makeEnv(), sent = [], { p, t } = await phone({ env, drive, onApi: (r) => { sent.push(r.url + ' ' + (r.postData || '')); return null; } });
        await t.eval(`await ProgressPhotos.put({id:1,date:'2026-12-01',blob:new Blob(['x'])})`); const before = await t.eval(`JSON.stringify(Object.assign({},localStorage))`);
        await choose(t, file('comun.jpg', await draw(t, 300, 300, paint('#0a7')))); const src = (await t.eval(STORED))[0].src, piece = src.slice(1200, 1280), has = (s) => String(s).includes(piece);
        ok('no toca nada de lo guardado', await t.eval(`JSON.stringify(Object.assign({},localStorage))`) === before && piece.length === 80);
        ok('no va en la copia que se descarga', !has(await t.eval(`JSON.stringify(buildBackup())`)));
        await t.eval(`Drive.token='x';Drive.exp=Date.now()+36e5`); await t.tap('Guardar copia en Drive'); await t.until(`/Drive/.test(document.getElementById('flash').textContent)`);
        ok('ni en la de Drive', drive.log.length > 0 && !Object.values(drive.files).some((f) => has(f.text)), drive.log);
        ok('no cuenta como foto de progreso, ni aparece entre ellas', (await t.eval(`(await photoIds()).join()`)) === '1');
        await askReset(t, false); ok('ni en lo que se pierde al resetear', /Fotos: 1/.test(await t.text('.fv-modal')), await t.text('.fv-modal')); await t.eval(`document.querySelector('.fv-modal .btn-secondary:last-of-type').click()`);
        // Un entreno con el coach: le llega a él, sin la foto. Y la que tiene el coach en su teléfono no le cambia la lista
        const c = await makeCoach(b, env, 'Rodrigo', ['Ana'], [{ name: 'Día A', exercises: [{ name: 'Sentadilla', sets: 2, reps: '8', type: 'strength' }] }]), n = sent.length;
        await t.eval(`await sendCoachSession(${JSON.stringify(c.shares[0].token)},{date:todayStr(),day:'Día A',duration:30,exercises:[{exercise:'Sentadilla',sets:[{kg:60,reps:8}]}]})`);
        await c.t.eval(`switchTab('profile')`); await choose(c.t, path.join(DIR, 'comun.jpg')); await c.t.eval(`switchTab('routines')`); await c.t.until(`!!document.querySelector('.student-avatar')`);
        ok('el coach sigue viendo las iniciales de cada alumno', await c.t.eval(`[...document.querySelectorAll('.student-avatar')].map(x=>x.innerHTML).join()`) === 'A' && await c.t.eval(`!!document.querySelector('#app-avatar img')`), await c.t.eval(`[...document.querySelectorAll('.student-avatar')].map(x=>x.innerHTML.slice(0,40)).join()`));
        await t.eval(`switchTab('stats')`); await t.eval(`switchTab('home')`); await sleep(300);
        ok('ni la recibe, ni va en ningún otro pedido', sent.slice(n).some((s) => s.includes('Sentadilla')) && !sent.some(has) && !p.out.some(has), sent.map((s) => s.slice(0, 80)));
        ok('sin errores en las páginas', t.errors.length + c.t.errors.length === 0, [t.errors, c.t.errors]);
    }),

    group('Restaurar una copia no la borra, resetear sí', async (ok) => {
        const { p, t } = await phone(); await choose(t, file('restaurar.jpg', await draw(t, 300, 300, paint('#a07'))));
        const copy = await t.eval(`JSON.stringify(buildBackup())`); await t.eval(`state.user.name='Otro Nombre';saveUser();window.__same=1`);
        await t.eval(`setTimeout(()=>applyBackup(parseBackup(${copy})),0)`); await t.until(`typeof __same==='undefined'&&typeof state!=='undefined'&&!!state.user&&state.user.name==='Prueba'`); await t.until(`!!document.querySelector('#app-avatar img')`);
        await t.eval(`switchTab('profile')`); ok('después de restaurar, sigue', await shown(t) === 'foto,foto', await shown(t));
        // Con el reloj adelantado cuando se guardó, y otra copia de la app abierta en Perfil
        const src = (await t.eval(STORED))[0].src; await t.eval(putRaw({ id: Date.now() + 9e8, src })); await t.eval(`await avatarTx('readwrite',(st)=>st.delete(IDBKeyRange.upperBound(Date.now()+1e8)))`); await t.go();
        const u = await p.tab(); await visible(u); await u.go(); await u.eval(`switchTab('profile')`); await u.until(`!!${FACE}.querySelector('img')`);
        await u.eval(`reread=()=>{};heard=()=>{}`);   // no se entera sola: sigue con lo de antes en pantalla
        await askReset(t); await t.until(`!state.user`); await t.until(`document.getElementById('onboarding').style.display!=='none'`);
        ok('al resetear se borra, aunque el reloj haya estado adelantado', (await t.eval(STORED)).length === 0, (await t.eval(STORED)).map((r) => r.id));
        const old = await shown(u); await u.eval(`setTimeout(()=>putAvatar({id:Date.now(),src:${JSON.stringify(src)}}),0)`); await u.until(`!state.user`); await sleep(300);
        ok('la otra copia, que seguía con lo de antes, no la vuelve a poner', old === 'foto,foto' && (await t.eval(STORED)).length === 0, [old, (await t.eval(STORED)).length]);
        await t.eval(seed(1)); await t.go(); await t.eval(`switchTab('profile')`); await sleep(300); ok('y quien empieza de cero ve sus iniciales', await shown(t) === 'P,P', await shown(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Resetear: si la foto no se pudo borrar, se prueba de nuevo al abrir', async (ok) => {
        const { t } = await phone(); await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if(/traba=1/.test(document.cookie)){const o=IDBObjectStore.prototype.delete;IDBObjectStore.prototype.delete=function(){if(this.name==='photo')throw new Error('traba');return o.apply(this,arguments)}}` });
        await choose(t, file('traba.jpg', await draw(t, 300, 300, paint('#70a')))); await t.eval(`document.cookie='traba=1;path=/'`); await t.go();
        await askReset(t); await t.until(`!state.user&&/menos tus fotos/.test((document.querySelector('.fv-modal')||{}).innerText||'')`);
        ok('lo dice, y el resto se borró', /menos tus fotos/.test(await t.text('.fv-modal')) && await t.eval(`localStorage.getItem('bm-sessions')`) === null, await t.text('.fv-modal'));
        await t.eval(`document.cookie='traba=0;path=/'`); await t.go(); for (const e = Date.now() + PATIENCE; Date.now() < e && (await t.eval(STORED)).length; await sleep(50)); ok('al abrir de nuevo se completa', (await t.eval(STORED)).length === 0);
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Si algo falla, queda todo como estaba', async (ok) => {
        const { t } = await phone(); const text = file('no-es-foto.jpg', 'esto no es una imagen');
        await choose(t, text); ok('un archivo que no es una imagen: lo dice, y siguen las iniciales', /No se pudo leer esa imagen/.test(await toast(t)) && await shown(t) === 'P,P' && await labels(t) === 'Agregar foto', [await toast(t), await shown(t)]);
        await choose(t, file('buena.jpg', await draw(t, 300, 300, paint('#07a')))); const good = await t.eval(STORED); ok('después se puede elegir otra', await shown(t) === 'foto,foto', await shown(t));
        await choose(t, text); ok('con foto, tampoco la cambia', /No se pudo leer/.test(await toast(t)) && await shown(t) === 'foto,foto' && JSON.stringify(await t.eval(STORED)) === JSON.stringify(good), await toast(t));
        // El teléfono la acepta y a último momento no la guarda
        await t.eval(`window.__put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){const q=__put.apply(this,arguments);q.addEventListener('success',()=>this.transaction.abort());return q}`);
        await choose(t, file('otra.jpg', await draw(t, 300, 300, paint('#a70')))); ok('sin lugar: lo dice, y sigue la que estaba', /No se pudo guardar el cambio/.test(await toast(t)) && JSON.stringify(await t.eval(STORED)) === JSON.stringify(good) && await t.eval('_avatar.id') === good[0].id, await toast(t));
        await t.eval(`IDBObjectStore.prototype.put=__put`);
        for (const [what, rec] of [['cortada', { id: good[0].id + 1, src: good[0].src.slice(0, 400) }], ['de otro tipo', { id: good[0].id + 2, src: 5 }], ['vacía', { id: good[0].id + 3 }]]) {
            await t.eval(`await avatarTx('readwrite',(st)=>st.clear())`); await t.eval(putRaw(rec)); await t.go(); await t.eval(`switchTab('profile')`); await sleep(400);
            ok('si la guardada está ' + what + ', las iniciales', await shown(t) === 'P,P' && await labels(t) === 'Agregar foto', [await shown(t), await labels(t)]);
        }
        await choose(t, path.join(DIR, 'buena.jpg')); ok('y se puede poner una nueva', await shown(t) === 'foto,foto' && (await t.eval(STORED)).length === 1, await shown(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Si el teléfono no deja usar esa base, o no contesta, la app sigue igual', async (ok) => {
        const { t } = await phone(), jpg = file('lenta.jpg', await draw(t, 300, 300, paint('#777')));
        // Nadie contesta al abrirla. Lo pendiente se puede soltar después
        await t.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const o=IDBFactory.prototype.open;window.__late=[];IDBFactory.prototype.open=function(n){if(n!=='bm-avatar'||/libre=1/.test(document.cookie))return o.apply(this,arguments);if(/libre=2/.test(document.cookie))throw new DOMException('no','SecurityError');const r={};__late.push(()=>{const q=o.apply(this,arguments);q.onupgradeneeded=(e)=>{r.result=q.result;r.onupgradeneeded(e)};q.onsuccess=()=>{r.result=q.result;r.onsuccess()}});return r}}` });
        await t.go(); const open = await t.eval(`document.getElementById('view-home').innerText.length>100&&!!document.querySelector('.nav-item.active')`);
        await t.eval(`switchTab('profile')`); ok('sin respuesta: abre como siempre, con las iniciales', open && await shown(t) === 'P,P', [open, await shown(t)]);
        await t.eval(`switchTab('train')`); const n = await t.eval(`state.sessions.length`); await t.eval(`state.sessions=[{id:Date.now(),date:todayStr(),day:'Libre',duration:20,exercises:[{exercise:'Sentadilla',sets:[{kg:60,reps:8}]}]}].concat(state.sessions);saveSessions()`);
        ok('y un entreno se guarda igual', JSON.parse(await t.eval(`localStorage.getItem('bm-sessions')`)).length === n + 1);
        await t.eval(`switchTab('profile')`); await choose(t, jpg, `/No se pudo/.test(document.getElementById('flash').textContent)`); ok('al elegir una foto espera unos segundos y avisa que no se pudo', /No se pudo guardar el cambio/.test(await toast(t)) && await shown(t) === 'P,P', [await toast(t), await shown(t)]);
        await t.eval(`__late.splice(0).forEach(f=>f())`); await sleep(400); await t.eval(`document.cookie='libre=1;path=/'`); ok('si la base contesta después, no guarda lo que ya se dijo que no', (await t.eval(STORED)).length === 0);
        await t.eval(`document.cookie='libre=2;path=/'`); await t.go(); await t.eval(`switchTab('profile')`); await choose(t, jpg); ok('si el teléfono la prohíbe, lo mismo', /No se pudo guardar el cambio/.test(await toast(t)) && await shown(t) === 'P,P', await toast(t));
        ok('sin errores en la página', t.errors.length === 0, t.errors);
    }),

    group('Con la app abierta en dos lados', async (ok) => {
        const { p, t } = await phone(), u = await p.tab(); await visible(u); await u.go(); await u.eval(`switchTab('profile')`);
        await choose(t, file('dos.jpg', await draw(t, 300, 300, paint('#3a3')))); await back(u); ok('la otra la muestra al volver', await u.until(`!!${FACE}.querySelector('img')`) && await shown(u) === 'foto,foto', await shown(u));
        const all = `JSON.stringify([localStorage.getItem('bm-sessions'),localStorage.getItem('bm-user'),localStorage.getItem('bm-bodyweight')])`, was = await t.eval(all);
        // Con el peso a medio escribir en Perfil, que la foto cambie en la otra no lo borra
        await t.eval(`(()=>{const i=[...document.querySelectorAll('#view-profile input')].find(x=>x.type!=='file'&&x.getClientRects().length);i.value='7';i.dataset.mine='1'})()`);
        await u.tap('Quitar', HEAD + ' button'); await u.until(`!${FACE}.querySelector('img')`); await back(t); ok('si la otra la quita, acá también', await t.until(`!${FACE}.querySelector('img')`) && await shown(t) === 'P,P', await shown(t));
        ok('sin borrar lo que estaba a medio escribir', await t.eval(`(document.querySelector('#view-profile [data-mine]')||{}).value`) === '7'); ok('ni tocar nada más', await t.eval(all) === was);
        ok('sin errores en las páginas', t.errors.length + u.errors.length === 0, [t.errors, u.errors]);
    }),

    group('En los tres idiomas y en pantallas angostas', async (ok) => {
        for (const [lang, add, both] of [['es', 'Agregar foto', 'Cambiar|Quitar'], ['en', 'Add photo', 'Change|Remove'], ['pt', 'Adicionar foto', 'Trocar|Remover']]) {
            const { t } = await phone({ width: 320 }, lang), none = await labels(t); await choose(t, file(lang + '.jpg', await draw(t, 300, 300, paint('#c63'))));
            const m = await t.eval(`(()=>{const b=[...document.querySelectorAll('${HEAD} button')].map(x=>x.getBoundingClientRect());return [Math.min(...b.map(x=>x.height)),Math.max(...b.map(x=>x.right)),document.documentElement.scrollWidth]})()`);
            ok(lang + ': los textos, y botones de 44 px que entran', none === add && await labels(t) === both && m[0] >= 44 && m[1] <= 320 && m[2] <= 320, [none, await labels(t), m]);
            await choose(t, file('no-' + lang + '.jpg', 'x')); ok(lang + ': y el aviso, sin claves a la vista', !/ava_|undefined/.test(await toast(t)) && (await toast(t)).length > 20, await toast(t));
        }
    })
]);

await b.close();
end();
