// El QR del link del alumno se arma en la app, sin pedírselo a nadie (auditoría dic 2026, A-36): el link es la llave del
// alumno. Acá: que el QR diga el link, con un lector escrito aparte (lector-qr.mjs); que sea el mismo dibujo que ya se
// leyó con un lector de verdad; y que ningún archivo le pida un QR a otro sitio.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { readQR } from './lector-qr.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); } };
console.log('\n=== QR del link del alumno ===\n');

const box = { TextEncoder }; box.self = box; vm.createContext(box);
vm.runInContext(readFileSync(path.join(root, 'app', 'qr.js'), 'utf8'), box);
const read = (text) => { try { const r = readQR(box.bmQR.matrix(text)); return r.text === text ? r.version : 'dice otra cosa: ' + r.text.slice(0, 60); } catch (e) { return e.message; } };
const link = 'https://ejemplo.com/r/', fill = (n) => (link + 'aB3-_~%?=&/ñ'.repeat(120)).slice(0, n);

// El largo de los links de hoy: el sitio, /r/ y 10 letras o números
const today = 'https://ejemplo-inventado.io/r/A1b2C3d4E5'.padEnd(43, 'x');
ok('un link como los de hoy (43 letras): se lee, en la versión 5', today.length === 43 && read(today) === 5, read(today));
// Los bordes: el más largo que entra en una versión y el primero de la siguiente
for (const [n, v] of [[1, 1], [7, 1], [8, 2], [14, 2], [15, 3], [25, 4], [44, 5], [45, 6], [59, 7], [65, 8], [119, 10], [178, 14], [403, 21], [842, 32], [1273, 40]]) { const text = 'https://ejemplo.com/r/'.padEnd(n, 'k7').slice(0, n), got = read(text); ok(`${n} letras: se lee (versión ${v})`, got === v, got); }
ok('con acentos y eñes', read(fill(60)) > 6, read(fill(60)));
let long = ''; try { box.bmQR.matrix('x'.repeat(1274)); } catch (e) { long = e.message; }
ok('un texto que no entra en ningún QR avisa, no dibuja uno roto', long.includes('no entra'), long);

// Leídos con lectores de verdad el 25-dic-2026 (quirc). Si cambia el dibujo, esto falla: hay que volver a leerlos
// con un lector de verdad (una cámara, o quirc) antes de poner la huella nueva.
const SEEN = { 7: '964de6eeb8632d00', 43: '4eaeeee16e91bbea', 120: '4ad35e58365b0cbd', 403: '68c1422f729cac53' };
for (const [n, hash] of Object.entries(SEEN)) {
    const got = createHash('sha256').update(box.bmQR.matrix(link.padEnd(n, 'k7').slice(0, n)).map((r) => r.join('')).join('\n')).digest('hex').slice(0, 16);
    ok(`${n} letras: es el mismo dibujo que ya se leyó con un lector de verdad`, got === hash, { ahora: got, leido: hash });
}

// Ningún archivo público le pide un QR a otro sitio
const pages = ['', 'en', 'pt', 'guias', 'app', 'core'].flatMap((d) => existsSync(path.join(root, d)) ? readdirSync(path.join(root, d)).filter((f) => /\.(html|js)$/.test(f)).map((f) => path.join(d, f)) : []);
const asks = pages.filter((f) => /qrserver|goqr\.|quickchart\.io|chart\.googleapis|chart\?cht=qr|create-qr|qr-?code[^\s"']*\?|api\.qr/i.test(readFileSync(path.join(root, f), 'utf8')));
ok('ningún archivo de la app ni de la web le pide el QR a otro sitio (' + pages.length + ' revisados)', pages.includes('BERSERKERMOD.html') && asks.length === 0, asks);

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===\n');
process.exit(fail === 0 ? 0 : 1);
