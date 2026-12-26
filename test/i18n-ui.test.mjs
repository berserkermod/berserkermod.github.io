// Textos de interfaz escritos en español directo en el código (sin t()): se ven
// sin traducir en inglés y portugués. Este test los busca en las llamadas que
// muestran algo en pantalla y falla si aparece uno nuevo. Si un texto tiene que
// quedar así a propósito, va en ALLOW con el motivo.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const L = readFileSync(path.join(here, '..', 'BERSERKERMOD.html'), 'utf8').split('\n');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra ? '\n      ' + extra.join('\n      ') : '')); } };

// Zonas que no son interfaz o que ya traduce core/i18n-data.js
const zone = (startPat, endTest) => {
    const s = L.findIndex((l) => l.includes(startPat));
    if (s < 0) return [0, -1];
    const e = L.findIndex((l, i) => i > s && endTest(l));
    return [s, e];
};
const closes = (l) => /^ {8}[\]}];?$/.test(l.trimEnd());
const SKIP = [
    zone('const I18N = {', closes),                       // el diccionario
    zone('const EX_DB = {', closes), zone('const SPORTS = [', closes), zone('const EXERCISE_LIBRARY = [', closes),
    zone('const QUOTES = [', closes), zone('const HEALTHY_FOODS = [', closes), zone('const FOOD_POOL = {', closes),
    zone('const COUNTRIES = [', closes),
    zone('function getRoutinePlan(', (l) => /^ {8}function \w+\(/.test(l)),
];
// Módulo de salud y sus autotests (HealthService … HealthDev): no se muestran en la app
{
    const s = L.findIndex((l) => l.startsWith('        const HealthService = (function'));
    const dev = L.findIndex((l) => l.startsWith('        const HealthDev = (function'));
    const e = dev < 0 ? -1 : L.findIndex((l, i) => i > dev && /^ {8}\}\)\(\);/.test(l));
    if (s >= 0 && e > s) SKIP.push([s, e]);
}

const ALLOW = [
    /localhost|serve\.ps1|file:\/\//,          // avisos que solo ve quien desarrolla en esta PC
    /🇪🇸 Español|Entrenador personal inteligente/, // cada idioma se presenta en su propia lengua
];
const UI_CALL = /\bh\(|flash\(|textContent\s*=|innerHTML\s*=|confirm\(|alert\(|fillText\(|doc\.text\(|placeholder\s*=|new Error\(/;
const STR = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
const SPANISH = /[áéíóúñ¿¡]|\b(de|del|la|las|los|el|tu|tus|para|con|sin|por|que|hoy|días?|entrenamiento|rutina|ejercicios?|guardar|agregar|cargando|nuevo|nueva|volver|cerrar|crear|elegir|alumno|siguiente|anterior|listo|error|ajuste|semana|peso|meta|objetivo|comida|descanso|minutos|segundos|nombre|edad|altura|nivel|todos|ahora|antes|editar|borrar|eliminar|compartir|copiar|abrir|cancelar|aceptar|seguir|empezar|terminar|cargar|subir|bajar|ver|(?:actualiz|descarg|guard|borr|elimin|envi)ad[ao]s?)\b/i;

const found = [];
let inScript = false;
for (let i = 0; i < L.length; i++) {
    const st = L[i].trim();
    if (st.startsWith('<script') && !st.includes('src=')) inScript = true;
    if (st.startsWith('</script>')) inScript = false;
    if (!inScript || SKIP.some(([s, e]) => i >= s && i <= e)) continue;
    const line = L[i];
    if (/^\s*(\/\/|\*)/.test(line) || /console\.\w+\(|logAppError\(|DEBUG_APP/.test(line) || !UI_CALL.test(line)) continue;
    if (ALLOW.some((re) => re.test(line))) continue;
    const code = line.split(' // ')[0];
    for (const m of code.matchAll(STR)) {
        const v = m[1] ?? m[2] ?? m[3] ?? '';
        if (!/[A-Za-zÁ-ú]{3}/.test(v) || /^[\w-]+$/.test(v) && !/[áéíóúñ]/i.test(v)) continue;     // ids, clases
        if (/^(bm-|https?:|data:|var\(|#|\.)/.test(v) || /<\/?[a-z]+[^>]*>$/.test(v.trim()) && !SPANISH.test(v.replace(/<[^>]+>/g, ''))) continue;
        if (SPANISH.test(v.replace(/<[^>]+>|\$\{[^}]*\}/g, ' '))) found.push(`${i + 1}: ${v.slice(0, 90)}`);
    }
}

// El foco del día ("Pecho/Espalda/Hombros") se traduce ANTES de pegarle otro texto:
// si no, h() solo traduce las partes que quedan sueltas ("Focus: Pecho/Back/Shoulders").
const focusRaw = [];
// Números y fechas con el formato del idioma elegido (appLocale), nunca 'es-AR' fijo.
const fixedLocale = [];
inScript = false;
for (let i = 0; i < L.length; i++) {
    const st = L[i].trim();
    if (st.startsWith('<script') && !st.includes('src=')) inScript = true;
    if (st.startsWith('</script>')) inScript = false;
    if (!inScript || /^\s*(\/\/|\*)/.test(L[i])) continue;
    const code = L[i].split(' // ')[0];
    if (/\+\s*(day|today|d)\.focus\b(?!\s*\()|\b(day|today|d)\.focus\s*\+/.test(code)) focusRaw.push(`${i + 1}: ${st.slice(0, 110)}`);
    if (/toLocale(Date|Time)?String\(\s*'es-AR'/.test(code)) fixedLocale.push(`${i + 1}: ${st.slice(0, 110)}`);
}

console.log('\n=== i18n de interfaz ===\n');
ok('sin textos de interfaz en español fuera de t()', found.length === 0, found);
ok('el foco del día se traduce con trD antes de concatenarlo', focusRaw.length === 0, focusRaw);
ok("números y fechas sin 'es-AR' fijo (usar appLocale)", fixedLocale.length === 0, fixedLocale);
// Los tres idiomas son gratis (decisión del 14-dic-2026): ningún idioma lleva candado ni cartel de Premium.
const langLock = L.map((l, i) => [l, i]).filter(([l]) => /canUseLang|showUpgradeModal\('pt'\)|upgrade_locked_lang/.test(l)).map(([l, i]) => `${i + 1}: ${l.trim().slice(0, 100)}`);
ok('ningún idioma es Premium', langLock.length === 0, langLock);
// Decimales con coma en castellano y portugués (14-dic-2026): solo número o rango pegado a una
// unidad, con 1 o 2 decimales. El punto de miles ("7.168 kg" = siete mil) no se toca.
const decLine = L.find((l) => /const DEC_UNIT = /.test(l)) || '';
const decSrc = decLine.slice(decLine.indexOf('/'), decLine.lastIndexOf('/g') + 2);
let decOk = false, decOut = [];
try {
    const DEC = Function('return ' + decSrc)();
    const conv = (s) => s.replace(DEC, (m, pre, num) => pre + num.replace(/\./g, ','));
    const cases = [['subí 2.5kg', 'subí 2,5kg'], ['1.25-2.5kg/semana', '1,25-2,5kg/semana'], ['61.25 kg', '61,25 kg'], ['1.5min', '1,5min'],
        ['7.168 kg', '7.168 kg'], ['12.500 kg', '12.500 kg'], ['Versión 1.2.3', 'Versión 1.2.3'], ['12-16 semanas', '12-16 semanas'], ['2.5 kcal', '2.5 kcal']];
    decOut = cases.map(([a, b]) => [a, conv(a), b]).filter(([, got, want]) => got !== want);
    decOk = decOut.length === 0;
} catch (e) { decOut = [String(e)]; }
ok('decimales con coma: solo junto a la unidad, sin tocar el punto de miles', decOk, decOut);
// Los iPhone con iOS anterior a 16.4 no entienden "lookbehind" en las expresiones regulares: si
// aparece en el código, el script entero no carga y la app queda en blanco.
const lookbehind = L.map((l, i) => [l, i]).filter(([l]) => /\(\?<[=!]/.test(l)).map(([l, i]) => `${i + 1}: ${l.trim().slice(0, 100)}`);
ok('sin "lookbehind" en las expresiones regulares (iOS viejo)', lookbehind.length === 0, lookbehind);
console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===\n');
process.exit(fail === 0 ? 0 : 1);
