// Arma privacidad y términos en inglés y portugués (en/privacy.html, pt/privacy.html, en/terms.html,
// pt/terms.html) a partir de las páginas en castellano.
//
// Cómo funciona: cada bloque de texto de la página (título, párrafos, puntos de lista, recuadros,
// links del pie) se busca en tools/legal-langs/<página>.json, que tiene filas { es, en, pt }. El
// castellano tiene que coincidir exacto: si cambia un párrafo, el generador falla y dice cuál, para
// que se actualice su traducción. Lo legal manda en castellano: cada traducción lo dice arriba.
//
//     node tools/legal-langs.mjs             → escribe las 4 páginas
//     node tools/legal-langs.mjs --check     → no escribe; falla si algo quedó viejo (lo corre npm test)
//     node tools/legal-langs.mjs --missing   → muestra los bloques en castellano que no tienen traducción
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://berserkermod.github.io/';
const PAGES = ['privacy.html', 'terms.html'];
const LANGS = { en: 'en', pt: 'pt-BR' };
const NOTE = {
    en: (page) => `This is a translation. If it differs from the <a href="../${page}">Spanish original</a>, the Spanish version applies.`,
    pt: (page) => `Esta é uma tradução. Se houver diferença com o <a href="../${page}">original em espanhol</a>, vale a versão em espanhol.`
};

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }

// Bloques de texto, en orden, con su posición en la página: [inicio, fin, texto en castellano]
export function blocks(html) {
    const out = [];
    const add = (re, group) => { for (const m of html.matchAll(re)) { const start = m.index + m[0].indexOf(m[group], m[0].indexOf('>') + 1); out.push([start, start + m[group].length, m[group]]); } };
    add(/<(h1|h2|h3|p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g, 2);
    add(/<div class="callout"[^>]*>([\s\S]*?)<\/div>/g, 1);
    add(/<title>([\s\S]*?)<\/title>/g, 1);
    add(/<a href="[^"]*"(?: class="back-link")?>([^<]+)<\/a>/g, 1);
    for (const m of html.matchAll(/<meta (?:name="description"|property="og:title"|property="og:description") content="([^"]*)">/g)) {
        const start = m.index + m[0].indexOf(m[1]); out.push([start, start + m[1].length, m[1]]);
    }
    // Sin texto que traducir (un link que es un email o una dirección) o bloques dentro de otro bloque: afuera.
    const useful = out.filter(([, , t]) => /[A-Za-zÁÉÍÓÚáéíóúñ]{2}/.test(t.replace(/<[^>]+>/g, '').replace(/\S+@\S+|https?:\/\/\S+|[\w.-]+\.(com|org|io)\b/g, '')));
    useful.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    return useful.filter((b, i) => !useful.some((o, j) => j !== i && o[0] <= b[0] && o[1] >= b[1] && (o[0] !== b[0] || o[1] !== b[1])));
}

// Desde /en/ y /pt/: las páginas que existen en cada idioma quedan al lado; el resto sube un nivel.
export function relink(html) {
    return html.replace(/(\s(?:href|src)=")([^"]*)(")/g, (all, a, v, b) => {
        if (v === './' || v === '' || /^(#|\/|\?|\.\.\/|[a-z][a-z0-9+.-]*:)/i.test(v)) return all;
        if (/^(index|testers|privacy|terms)\.html([?#].*)?$/.test(v)) return all;
        return a + '../' + v.replace(/^\.\//, '') + b;
    });
}

function table(page) {
    const file = path.join(ROOT, 'tools', 'legal-langs', page.replace('.html', '.json'));
    const rows = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
    const map = new Map();
    for (const r of rows) map.set(norm(r.es), r);
    return map;
}
const norm = (s) => s.replace(/\s+/g, ' ').trim();

export function build(src, page, lang, map) {
    const h0 = src.replace(/\r\n/g, '\n');
    let h = h0;
    const bs = blocks(h0);
    for (let i = bs.length - 1; i >= 0; i--) {
        const [a, b, es] = bs[i];
        const row = map.get(norm(es));
        if (!row || !row[lang]) fail(`${page}: falta la traducción (${lang}) de: ${norm(es).slice(0, 100)}`);
        h = h.slice(0, a) + row[lang] + h.slice(b);
    }
    h = h.replace('<html lang="es-AR">', `<html lang="${LANGS[lang]}">`);
    // Aviso: lo legal vale en castellano
    h = h.replace(/(<p class="updated">[\s\S]*?)(<\/p>)/, `$1<br>${NOTE[lang](page)}$2`);
    const url = SITE + lang + '/' + page;
    if (/<link rel="canonical"/.test(h)) h = h.replace(/(<link rel="canonical" href=")[^"]*(">)/, `$1${url}$2`);
    else h = h.replace(/(\n\s*<link rel="alternate" hreflang="es")/, `\n    <link rel="canonical" href="${url}">$1`);
    h = relink(h);
    h = h.replace(/(<meta name="viewport"[^>]*>\n)/, '$1    <!-- Generado por tools/legal-langs.mjs a partir de ' + page + ': no editar a mano -->\n');
    return h;
}

const args = process.argv.slice(2);
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    let stale = 0, missing = [];
    for (const page of PAGES) {
        const src = readFileSync(path.join(ROOT, page), 'utf8');
        for (const k of ['es', 'en', 'pt']) {
            const want = SITE + (k === 'es' ? '' : k + '/') + page;
            if (!src.includes(`hreflang="${k === 'pt' ? 'pt-BR' : k}" href="${want}"`)) fail(page + ': falta el hreflang de ' + k);
        }
        const map = table(page);
        if (args.includes('--missing')) {
            for (const [, , es] of blocks(src.replace(/\r\n/g, '\n'))) if (!map.has(norm(es))) missing.push({ page, es: norm(es) });
            continue;
        }
        for (const lang of Object.keys(LANGS)) {
            const out = build(src, page, lang, map);
            const file = path.join(ROOT, lang, page);
            if (args.includes('--check')) {
                const cur = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
                if (cur !== out) { stale++; console.error('✗ ' + lang + '/' + page + ' quedó vieja: corré node tools/legal-langs.mjs'); }
            } else writeFileSync(file, out);
        }
    }
    if (args.includes('--missing')) { console.log(JSON.stringify(missing, null, 1)); process.exit(0); }
    if (args.includes('--check')) { if (stale) process.exit(1); console.log('✓ privacidad y términos en inglés y portugués al día'); }
    else console.log('✓ escrito: en/ y pt/ privacy.html y terms.html');
}
