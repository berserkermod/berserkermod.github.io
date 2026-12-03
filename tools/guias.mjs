// Arma las guías (guias/*.html y guias/index.html) desde tools/guias-contenido.mjs, con el
// mismo encabezado, pie, datos para buscadores (JSON-LD Article + migas) y métricas anónimas.
// Uso: node tools/guias.mjs   (escribe los archivos)   ·   import { generate } (lo usa el test)
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { GUIAS } from './guias-contenido.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://berserkermod.github.io/';
const BASE = SITE + 'guias/';
const OG = SITE + 'og-image.png';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const ld = (o) => JSON.stringify(o, null, 1).replace(/</g, '\\u003c');
const fecha = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return d + ' de ' + ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][m - 1] + ' de ' + y;
};
const minutes = (g) => Math.max(2, Math.round(text(g.lead + ' ' + g.body).split(' ').length / 200));

const head = ({ title, desc, url, type }) => `<!DOCTYPE html>
<html lang="es-AR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}">
    <link rel="canonical" href="${url}">
    <meta name="theme-color" content="#0A0A0B">
    <meta property="og:type" content="${type}">
    <meta property="og:site_name" content="BERSERKERMOD">
    <meta property="og:locale" content="es_AR">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${OG}">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" type="image/png" sizes="192x192" href="../icon-192.png">
    <link rel="apple-touch-icon" href="../icon-192.png">
    <link rel="stylesheet" href="guias.css">`;

const header = `<header class="g-header">
    <a class="g-brand" href="../" aria-label="BERSERKERMOD inicio"><img src="../icon-192.png" alt="" width="24" height="24"><b>BERSERKER<span>MOD</span></b></a>
    <a class="g-open" href="../BERSERKERMOD.html" data-cta="app_guia_header">Abrir app</a>
</header>`;

const footer = `<footer class="g-footer">
    <p><a href="../">BERSERKERMOD</a> · Hecho en Argentina · <a href="./">Guías</a></p>
    <p>Contacto: <a href="mailto:berserkermod3@gmail.com">berserkermod3@gmail.com</a> · <a href="../privacy.html">Privacidad</a> · <a href="../terms.html">Términos</a></p>
    <p class="g-note">Estas guías son información general sobre entrenamiento y no reemplazan la consulta con un profesional de la salud.</p>
</footer>
<script src="guias.js" defer></script>
</body>
</html>
`;

const ORG = { '@type': 'Organization', '@id': SITE + '#org', name: 'BERSERKERMOD', url: SITE, logo: SITE + 'icon-512.png' };
const AUTHOR = { '@type': 'Person', name: 'Ezequiel', url: SITE + '#quien', worksFor: { '@id': SITE + '#org' } };

function guidePage(g) {
    const url = BASE + g.slug + '.html';
    const title = g.title + ' | BERSERKERMOD';
    const graph = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Article', '@id': url + '#article', headline: g.title, description: g.desc,
                inLanguage: 'es', datePublished: g.published, dateModified: g.updated,
                author: AUTHOR, publisher: ORG, image: OG, mainEntityOfPage: url,
                isPartOf: { '@type': 'CollectionPage', '@id': BASE, name: 'Guías de entrenamiento' },
            },
            {
                '@type': 'BreadcrumbList', itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE },
                    { '@type': 'ListItem', position: 2, name: 'Guías', item: BASE },
                    { '@type': 'ListItem', position: 3, name: g.h1, item: url },
                ],
            },
        ],
    };
    const rel = g.related.map((s) => GUIAS.find((x) => x.slug === s)).filter(Boolean);
    const extra = g.cta.extra ? ` <a class="g-btn g-btn-ghost" href="${g.cta.extra.href}" data-cta="guia_${g.slug.slice(0, 20)}_extra">${g.cta.extra.label}</a>` : '';
    return `${head({ title, desc: g.desc, url, type: 'article' })}
    <script type="application/ld+json">${ld(graph)}</script>
</head>
<body>
${header}
<main class="g-main">
    <nav class="g-crumbs" aria-label="Migas de pan"><a href="../">Inicio</a> <span>›</span> <a href="./">Guías</a></nav>
    <article class="g-article">
        <p class="g-kicker">Guía · ${minutes(g)} min de lectura</p>
        <h1>${g.h1}</h1>
        <p class="g-lead">${g.lead}</p>
        <p class="g-meta">Por <a href="../#quien">Ezequiel</a>, de BERSERKERMOD · Actualizada el ${fecha(g.updated)}</p>
${g.body.trim()}
        <aside class="g-cta">
            <p class="g-cta-title">${g.cta.title}</p>
            <p>${g.cta.text}</p>
            <a class="g-btn" href="../BERSERKERMOD.html" data-cta="guia_${g.slug.slice(0, 20)}">${g.cta.btn}</a>${extra}
        </aside>
    </article>
    <section class="g-more" aria-label="Otras guías">
        <h2>Otras guías</h2>
        <ul>
${rel.map((r) => `            <li><a href="${r.slug}.html">${r.h1}</a></li>`).join('\n')}
        </ul>
    </section>
</main>
${footer}`;
}

function indexPage() {
    const title = 'Guías de entrenamiento en el gimnasio | BERSERKERMOD';
    const desc = 'Guías claras y basadas en evidencia para entrenar en el gimnasio: rutina para principiantes, cuándo subir el peso, cuántas series hacer y qué división elegir.';
    const graph = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CollectionPage', '@id': BASE, url: BASE, name: 'Guías de entrenamiento', description: desc, inLanguage: 'es', publisher: ORG,
                hasPart: GUIAS.map((g) => ({ '@type': 'Article', '@id': BASE + g.slug + '.html#article', headline: g.title, url: BASE + g.slug + '.html' })),
            },
            {
                '@type': 'BreadcrumbList', itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE },
                    { '@type': 'ListItem', position: 2, name: 'Guías', item: BASE },
                ],
            },
        ],
    };
    return `${head({ title, desc, url: BASE, type: 'website' })}
    <script type="application/ld+json">${ld(graph)}</script>
</head>
<body>
${header}
<main class="g-main">
    <nav class="g-crumbs" aria-label="Migas de pan"><a href="../">Inicio</a> <span>›</span> <span>Guías</span></nav>
    <h1>Guías de entrenamiento</h1>
    <p class="g-lead">Lo que necesitás saber para entrenar bien en el gimnasio, explicado sin vueltas. Son las mismas reglas que usa la app para armar tu rutina y sugerirte el peso.</p>
    <div class="g-cards">
${GUIAS.map((g) => `        <a class="g-card" href="${g.slug}.html">
            <span class="g-card-title">${g.h1}</span>
            <span class="g-card-desc">${g.desc}</span>
            <span class="g-card-min">${minutes(g)} min de lectura →</span>
        </a>`).join('\n')}
    </div>
    <aside class="g-cta">
        <p class="g-cta-title">¿Preferís que la app lo haga por vos?</p>
        <p>BERSERKERMOD te arma la rutina, cuenta tus series y te dice cuándo subir el peso. Gratis, sin cuenta y sin publicidad.</p>
        <a class="g-btn" href="../BERSERKERMOD.html" data-cta="guia_index">Empezar gratis →</a>
    </aside>
</main>
${footer}`;
}

export function generate() {
    const out = { 'guias/index.html': indexPage() };
    for (const g of GUIAS) out['guias/' + g.slug + '.html'] = guidePage(g);
    return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    mkdirSync(path.join(ROOT, 'guias'), { recursive: true });
    const files = generate();
    for (const [rel, body] of Object.entries(files)) writeFileSync(path.join(ROOT, rel), body);
    console.log('✓ escrito: ' + Object.keys(files).join(', '));
}
