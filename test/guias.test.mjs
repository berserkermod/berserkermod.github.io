// Guías de entrenamiento (guias/*.html): al día con tools/guias.mjs, con lo que necesitan los
// buscadores (título, descripción, canonical, JSON-LD), en el sitemap y en llms.txt, con links
// que existen y sin mails ni claves (salvo el mail de clientes, público a propósito).
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { generate } from '../tools/guias.mjs';
import { GUIAS } from '../tools/guias-contenido.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const SITE = 'https://berserkermod.github.io/';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + JSON.stringify(extra).slice(0, 400) : '')); } };

console.log('\n=== guías de entrenamiento ===\n');

const want = generate();
for (const [rel, body] of Object.entries(want)) ok(`${rel} al día (si falla: node tools/guias.mjs)`, existsSync(path.join(root, rel)) && read(rel) === body);
ok('cada guía tiene su página y el índice', Object.keys(want).length === GUIAS.length + 1);
ok('slugs únicos y solo minúsculas y guiones', new Set(GUIAS.map((g) => g.slug)).size === GUIAS.length && GUIAS.every((g) => /^[a-z0-9-]+$/.test(g.slug)));
ok('cada guía recomienda otras guías que existen', GUIAS.every((g) => g.related.length >= 2 && g.related.every((s) => s !== g.slug && GUIAS.some((x) => x.slug === s))));
ok('fechas en formato AAAA-MM-DD y actualizada después de publicada', GUIAS.every((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.published) && /^\d{4}-\d{2}-\d{2}$/.test(g.updated) && g.updated >= g.published));

const sm = read('sitemap.xml'), llms = read('llms.txt'), landing = read('index.html');
for (const [rel, h] of Object.entries(want)) {
    const url = SITE + (rel.endsWith('index.html') ? rel.slice(0, -'index.html'.length) : rel);
    const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
    const desc = (h.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
    ok(`${rel}: título de 30 a 75 letras (${title.length})`, title.length >= 30 && title.length <= 75, title);
    ok(`${rel}: descripción de 100 a 170 letras (${desc.length})`, desc.length >= 100 && desc.length <= 170, desc);
    ok(`${rel}: canonical y og:url a su dirección`, h.includes(`<link rel="canonical" href="${url}">`) && h.includes(`<meta property="og:url" content="${url}">`));
    ok(`${rel}: en español y se indexa`, h.includes('<html lang="es-AR">') && !/name="robots" content="[^"]*noindex/.test(h));
    ok(`${rel}: un solo h1`, (h.match(/<h1[\s>]/g) || []).length === 1);
    let g = null;
    try { g = JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']; } catch (e) { g = null; }
    ok(`${rel}: JSON-LD válido con migas`, Array.isArray(g) && g.some((x) => x['@type'] === 'BreadcrumbList'));
    if (g && !rel.endsWith('index.html')) {
        const a = g.find((x) => x['@type'] === 'Article');
        ok(`${rel}: artículo con título, autor, editorial y fechas`, a && a.headline && a.author && a.author.name && a.publisher && a.publisher['@id'] === SITE + '#org' && a.datePublished && a.dateModified);
    }
    ok(`${rel}: está en el sitemap`, sm.includes(`<loc>${url}</loc>`));
    ok(`${rel}: está en llms.txt`, llms.includes(`(${url})`));
    const dir = path.dirname(path.join(root, rel));
    const broken = [...h.replace(/<script[\s\S]*?<\/script>/g, ' ').matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1])
        .filter((v) => v && !/^(#|[a-z][a-z0-9+.-]*:)/i.test(v))
        .filter((v) => { const f = v.split(/[?#]/)[0]; return f && !existsSync(path.join(dir, f)); });
    ok(`${rel}: links y archivos relativos existen`, broken.length === 0, broken);
    const plain = h.split('berserkermod3@gmail.com').join('');
    ok(`${rel}: sin mails ni claves`, !/[\w.+-]+@[\w-]+\.[a-z]|api[_-]?key\s*[:=]|bearer\s|sk-[a-z0-9]{8}|AKIA[0-9A-Z]{8}|eyJ[a-zA-Z0-9_-]{10}|-----BEGIN/i.test(plain));
    const ctas = [...h.matchAll(/data-cta="([^"]*)"/g)].map((m) => m[1]);
    ok(`${rel}: nombres de botones que el Worker acepta`, ctas.length > 0 && ctas.every((c) => /^[a-z0-9._-]{1,32}$/.test(c)), ctas);
    ok(`${rel}: con las métricas anónimas`, h.includes('<script src="guias.js" defer></script>'));
}
ok('la landing enlaza las guías', landing.includes('href="guias/"'));
ok('las métricas de las guías no corren en local', /localhost\|127/.test(read('guias/guias.js')));

console.log(`\n${pass} ok, ${fail} con error\n`);
if (fail) process.exit(1);
