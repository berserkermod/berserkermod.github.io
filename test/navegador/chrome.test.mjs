// El Chrome de las pruebas: arranca solo con las variables que necesita, no guarda informes de falla y su carpeta se borra siempre,
// también cuando la prueba falla.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { browser, PATIENCE, sleep, suite } from './banco.mjs';

// Se vuelve a correr sola, con lo justo para andar y una variable inventada: aunque algún día el arreglo se rompa, a los informes que esta
// prueba provoca no puede llegar nada de quien la corre. Y con su propia carpeta temporal, para no cruzarse con otras que corran a la vez.
if (!process.env.BM_TESTIGO) {
    const own = fs.mkdtempSync(path.join(os.tmpdir(), `bm-test-${process.pid}-`)), need = /^(SystemRoot|ProgramFiles|ProgramFiles\(x86\)|LOCALAPPDATA|PATH|HOME|CHROME_PATH|CI|BM_\w+)$/i;
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => need.test(k)));
    const { status } = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...env, TEMP: own, TMP: own, TMPDIR: own, BM_TESTIGO: 'inventado' } });
    const left = fs.readdirSync(own).length; fs.rmSync(own, { recursive: true, force: true });
    if (left) console.log('  ✗ quedaron ' + left + ' carpetas sin borrar');
    process.exit(status === 0 && !left ? 0 : 1);
}
const b = await browser();
if (!b) { console.log('\n=== navegador: OMITIDO, no encontré Chrome (se puede indicar con CHROME_PATH) ===\n'); process.exit(0); }
const { group, end } = suite('Chrome de prueba');
const win = process.platform === 'win32', here = (f) => fs.existsSync(f), bank = JSON.stringify(new URL('./banco.mjs', import.meta.url).href);
const ended = (p, ms = 20000) => Promise.race([p.exitCode !== null || p.signalCode !== null ? true : new Promise((r) => p.once('exit', () => r(true))), sleep(ms).then(() => false)]);
const reports = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.dmp')).map((f) => path.join(dir, f));
// Hace caer una página y dice si se cayó de verdad: ya no contesta
const crashPage = async (x) => { const t = await (await x.phone()).tab(); t.cdp('Page.crash').catch(() => { }); await sleep(1500); return { t, down: await Promise.race([t.eval('1').then(() => false, () => true), sleep(3000).then(() => true)]) }; };
const crashAll = async (x) => { const t = await (await x.phone()).tab(); t.cdp('Browser.crash').catch(() => { }); const down = await ended(x.proc); await sleep(1000); return down; };

await Promise.all([
    // Lo demás de acá usa una página vacía, y esa abre siempre: con una bandera que no dejaba cargar ninguna otra, daba todo bien
    group('La app carga de verdad', async (ok) => {
        const x = await browser(), t = await (await x.phone()).tab();
        const why = await Promise.race([t.go().then(() => '', (e) => e.message), sleep(2 * PATIENCE + 9000).then(() => 'Chrome no contesta')]);
        ok('abre, y se ve la bienvenida', !why && await t.eval(`document.getElementById('onboarding').innerText.trim().length > 40`), why);
        ok('sin errores en la página', t.errors.length === 0, t.errors); await x.close();
    }),

    group('Se cae una página y después Chrome entero: no queda ningún informe', async (ok) => {
        ok('la página se cae', (await crashPage(b)).down);
        ok('Chrome sigue andando y abre otra', await (await (await b.phone()).tab()).eval('1 + 1') === 2);
        ok('Chrome entero se cae', await crashAll(b));
        ok('en su carpeta no hay ningún informe de falla', here(b.dir) && reports(b.dir).length === 0, here(b.dir) && reports(b.dir).length);
        await b.close(); ok('al cerrar, la carpeta se borra', !here(b.dir));
    }),

    // Lo que Chrome recibe de verdad. En Windows se le devuelve la carpeta de los informes y se lo hace caer: el informe lleva una copia de sus
    // variables. En Linux y Mac Chrome las borra apenas abre, así que en su lugar se abre un programa que anota las que le llegan. Si algo no
    // da, se dice cuántas y no cuáles: esto queda en el registro público de Actions
    group('Arranca solo con las variables que necesita', async (ok) => {
        const x = await browser(); let raw, name = (k) => (win ? Buffer.from('\0' + k + '=', 'utf16le') : '\n' + k + '=');
        if (win) {
            const d = path.join(x.dir, 'Crashpad', 'reports'); fs.rmSync(d); fs.mkdirSync(d); await crashAll(x);
            ok('con lugar donde escribirlo, el informe sí aparece (control)', reports(x.dir).length > 0);
            raw = Buffer.concat(reports(x.dir).map((f) => fs.readFileSync(f)));
        } else {
            const fake = path.join(x.dir, 'chrome-de-mentira'); fs.writeFileSync(fake, '#!/bin/sh\nenv > "$0.txt"\necho "DevTools listening on ws://x" >&2\nexec sleep 9\n', { mode: 0o755 });
            spawnSync(process.execPath, ['--input-type=module', '-e', `import { launch } from ${bank}; await launch(); process.exit()`], { env: { ...process.env, CHROME_PATH: fake } });
            raw = '\n' + fs.readFileSync(fake + '.txt', 'utf8'); await crashAll(x);
        }
        ok('se ven las suyas (control)', raw.includes(name('CHROME_HEADLESS')));
        const own = ['CHROME_HEADLESS', 'PATH', 'HOME', 'LANG', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'USERDOMAIN', 'LOGONSERVER', 'HOMEDRIVE', 'HOMEPATH'];
        const extra = Object.keys(process.env).filter((k) => !own.includes(k.toUpperCase()) && raw.includes(name(k)));
        ok('la variable testigo no está', !raw.includes(name('BM_TESTIGO')));
        ok('ninguna otra de quien corre las pruebas tampoco', extra.length === 0, extra.length);
        if (win) ok('las que Node completa por su cuenta van vacías', ['USERNAME', 'USERDOMAIN', 'LOGONSERVER', 'HOMEPATH', 'PATH'].every((k) => raw.includes(Buffer.concat([name(k), Buffer.from('\0', 'utf16le')]))));
        await x.close(); ok('la carpeta se borra también si Chrome se cayó', !here(x.dir));
    }),

    group('La carpeta se borra aunque la prueba falle', async (ok) => {
        const fails = `new Error('a propósito')`;
        const run = (code) => {
            const p = spawn(process.execPath, ['--input-type=module', '-e', `import { browser, sleep } from ${bank}; const b = await browser(); console.log(JSON.stringify([b.dir, b.proc.pid])); ${code}`], { stdio: ['ignore', 'pipe', 'ignore'] });
            return { p, open: new Promise((r) => { let out = ''; p.stdout.on('data', (d) => { out += d; if (out.includes('\n')) { const [dir, chrome] = JSON.parse(out.split('\n')[0]); r({ dir, chrome, was: here(dir) }); } }); p.once('exit', () => r({ dir: '' })); }) };
        };
        const cases = { 'tira un error': `throw ${fails}`, 'sale antes de cerrar': 'process.exit(1)', 'falla algo que nadie esperaba': `Promise.reject(${fails}); await sleep(9000)`,
            'se cae Chrome y la prueba con él': `b.proc.kill('SIGKILL'); await sleep(300); throw ${fails}`, 'la cortan con Ctrl+C': `setTimeout(() => process.exit(3), 4000); process.emit('SIGINT')` };
        for (const l of [Object.entries(cases).slice(0, 3), Object.entries(cases).slice(3)]) await Promise.all(l.map(async ([what, code]) => {
            const { p, open } = run(code), o = await open, out = await ended(p, 40000);
            ok(what, !!o.dir && out && p.exitCode === 1 && !here(o.dir), { abrio: !!o.dir, codigo: p.exitCode, quedo: here(o.dir) });
        }));
        // De golpe no hay forma de avisarle: queda, y la borra la corrida que sigue. Chrome también se apaga, como en un corte de luz
        const { p, open } = run('await sleep(60000)'), o = await open; p.kill('SIGKILL'); await ended(p); try { process.kill(win ? o.chrome : -o.chrome, 'SIGKILL'); } catch { /* ya se apagó */ } await sleep(700);
        ok('si la matan de golpe, queda (control)', o.was && here(o.dir));
        // Cada corrida prueba una vez. Con la máquina cargada, Windows puede no haber soltado los archivos todavía: la borra otra
        for (const end = Date.now() + 40000; here(o.dir) && Date.now() < end;) await (await browser()).close();
        ok('y la corrida que sigue la borra', !here(o.dir));
    }),

    group('No borra carpetas que no son suyas', async (ok) => {
        const old = spawn(process.execPath, ['-e', '0']); await ended(old);   // un proceso que ya no existe
        const tail = Math.random().toString(36).slice(2, 8).padEnd(6, 'x'), at = (n) => path.join(os.tmpdir(), n), make = (n) => { fs.mkdirSync(at(n)); fs.writeFileSync(path.join(at(n), 'algo'), ''); return at(n); };
        const mine = make(`bm-test-${old.pid}-${tail}`), others = [make(`bm-test-${process.pid}-${tail}`), make('bm-test-' + tail), make(`bm-otra-${old.pid}-${tail}`), make(`bm-test-${old.pid}-${tail}-copia`), make('bm-destino-' + tail)];
        const link = at(`bm-test-${old.pid}-${tail.slice(1)}z`); fs.symlinkSync(others[4], link, 'junction');
        try {
            const x = await browser(); await x.close();
            ok('la que quedó de un proceso que ya no existe, sí (control)', !here(mine));
            ok('la de una corrida que sigue, las de otro nombre y lo que hay detrás de un acceso, no', others.every((d) => here(path.join(d, 'algo'))), others.map((d) => here(path.join(d, 'algo'))));
        } finally { fs.rmSync(link, { force: true }); for (const d of [mine, ...others]) fs.rmSync(d, { recursive: true, force: true }); }
    })
]);
await b.close(); end();
