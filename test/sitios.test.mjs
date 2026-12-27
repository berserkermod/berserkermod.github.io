// La lista de sitios de la app: la Content-Security-Policy de BERSERKERMOD.html. Chrome corta todo lo que no figure ahí.
// Frena si la lista cambia sin querer, si el código nombra un sitio que no está anotado acá, o si uno que usa no está permitido.
// Las pruebas de navegador, además, fallan si Chrome corta algo mientras se usa la app (banco.mjs).
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'BERSERKERMOD.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra) : '')); } };

console.log('\n=== lista de sitios ===\n');

// Lo que la app puede cargar, y desde dónde. Un sitio nuevo se agrega acá y en BERSERKERMOD.html, solo donde haga falta
const LIST = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://accounts.google.com/gsi/client'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", 'https://world.openfoodfacts.org', 'https://berserkermod-api.berserkermod.workers.dev', 'https://www.googleapis.com', 'https://accounts.google.com/gsi/', 'https://play.google.com/billing'],
    'frame-src': ['https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://accounts.google.com/gsi/'],
    'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"], 'manifest-src': ["'self'", 'blob:'], 'worker-src': ["'self'", 'blob:']
};
const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/g)].map((m) => m[1]);
const list = Object.fromEntries((metas[0] || '').split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...from]) => [name, from]));
ok('la app tiene una sola lista', metas.length === 1, metas.length);
for (const d of new Set([...Object.keys(LIST), ...Object.keys(list)])) ok(d + ': exactamente lo anotado', JSON.stringify([...(list[d] || ['no está'])].sort()) === JSON.stringify([...(LIST[d] || ['de más'])].sort()), list[d]);

// Qué hace la app con cada dirección que nombra. La que carga algo lleva la parte de la lista que la tiene que permitir; null: es un
// link, un ejemplo escrito en un campo o el nombre de un formato, y no carga nada
const USE = {
    'https://berserkermod-api.berserkermod.workers.dev': 'connect-src', 'https://world.openfoodfacts.org/': 'connect-src', 'https://www.googleapis.com': 'connect-src',
    'https://play.google.com/billing': 'connect-src',   // el pago: Chrome lo mira como un pedido
    'https://unpkg.com/': 'script-src', 'https://accounts.google.com/gsi/client': 'script-src', 'https://www.youtube-nocookie.com/embed/': 'frame-src',
    'https://accounts.google.com/o/oauth2/': null, 'https://play.google.com/store/': null, 'https://wa.me/': null, 'https://www.youtube.com/results': null, 'https://drive.google.com/…': null,
    'https://youtu.be/...': null, 'https://berserkermod.github.io': null, 'http://www.w3.org/': null, 'http://localhost:3000': null, 'http://192.168.1.20': null, 'http://+:': null, 'https://…': null, 'https://...': null
};
// Como lo decide Chrome: el mismo sitio, y la misma ruta si la lista la dice (si termina en /, todo lo de adentro)
const allowed = (url, from) => from.some((src) => {
    if (!/^https?:\/\//.test(src)) return false;
    const a = new URL(url), b = new URL(src), whole = src === b.origin;
    return a.origin === b.origin && (whole || (b.pathname.endsWith('/') ? a.pathname.startsWith(b.pathname) : a.pathname === b.pathname));
});
const files = ['BERSERKERMOD.html', ...['app', 'core'].flatMap((d) => readdirSync(path.join(root, d)).filter((f) => f.endsWith('.js')).map((f) => d + '/' + f))];
const named = new Map();   // dirección → dónde
for (const f of files) {
    readFileSync(path.join(root, f), 'utf8').split('\n').forEach((line, i) => {
        if (line.includes('http-equiv="Content-Security-Policy"')) return;
        for (const m of line.matchAll(/(?:https?|wss?):\/\/[^\s'"`<>\\)]*/g)) {
            // "https://" solo es un texto que habla de links, salvo que después se le pegue algo: ahí es una dirección armada al vuelo
            if (m[0].endsWith('//') && !/^['"`]\s*\+/.test(line.slice(m.index + m[0].length))) continue;
            if (!named.has(m[0])) named.set(m[0], f + ':' + (i + 1));
        }
    });
}
ok('encuentra las direcciones que nombra la app', named.size > 15, named.size);
const unknown = [], blocked = [];
for (const [url, at] of named) {
    const key = Object.keys(USE).filter((k) => url.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (!key) unknown.push(url + '  (' + at + ')');
    else if (USE[key] && !allowed(url.replace(/\$\{.*$/, 'x'), list[USE[key]] || list['default-src'] || [])) blocked.push(USE[key] + ' ' + url + '  (' + at + ')');
}
ok('todas están anotadas (una nueva: decir en USE para qué se usa, y sumarla a la lista solo si carga algo)', unknown.length === 0, unknown);
ok('las que cargan algo están permitidas', blocked.length === 0, blocked);
ok('y no queda anotada ninguna que la app ya no nombra', Object.keys(USE).every((k) => [...named.keys()].some((u) => u.startsWith(k))), Object.keys(USE).filter((k) => ![...named.keys()].some((u) => u.startsWith(k))));

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===\n');
process.exit(fail === 0 ? 0 : 1);
