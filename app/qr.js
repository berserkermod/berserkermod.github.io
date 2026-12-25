// BERSERKERMOD — QR del link del alumno (auditoría dic 2026, A-36).
// Se arma en el teléfono y sin pedirle nada a nadie: el link es la llave del alumno, no puede viajar a otro sitio.
// Lo carga refreshShareLinkUI() recién al abrir la ventana del link. Código propio, sin librerías.
// Norma ISO/IEC 18004, texto como bytes y corrección de nivel H (se lee aunque falte cerca de un 30 %).
// Si cambia, subir VERSION en sw.js (test/release.test.mjs) y volver a leerlo con un lector de verdad (test/qr.test.mjs).
(() => {
    'use strict';
    // Nivel H, versiones 1 a 40: bytes de corrección que lleva cada bloque, y cuántos bloques son
    const EC = [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
    const BLOCKS = [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81];
    // Las ocho máscaras: dónde se invierte un dato (x = columna, y = fila)
    const MASKS = [
        (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
        (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
        (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
    ];

    // ── Corrección de errores (Reed-Solomon, bytes con el polinomio 0x11D) ──
    const EXP = [], LOG = [];
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x * 2 ^ (x > 127 ? 0x11D : 0); }
    const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
    // (x + 1)(x + 2)(x + 4)… con n factores
    function divisor(n) {
        let g = [1];
        for (let i = 0; i < n; i++) g = [...g, 0].map((c, j) => c ^ (j ? mul(g[j - 1], EXP[i]) : 0));
        return g;
    }
    // El resto de dividir los datos por ese polinomio
    function correction(data, g) {
        const r = data.concat(new Array(g.length - 1).fill(0));
        data.forEach((_, i) => { const f = r[i]; g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); });
        return r.slice(data.length);
    }
    // Formato y versión llevan su propio control: el valor seguido del resto de dividirlo por poly
    function control(value, poly) {
        const deg = (n) => 31 - Math.clz32(n), len = deg(poly);
        let r = value << len;
        while (r && deg(r) >= len) r ^= poly << (deg(r) - len);
        return value << len | r;
    }

    // ── Casillas ──
    // Dónde va cada bit del formato (0 a 14), en sus dos copias
    function formatCells(n) {
        const l = [];
        for (let i = 0; i < 15; i++) l.push([i, ...(i < 8 ? [8, i < 6 ? i : i + 1] : [i < 9 ? 7 : 14 - i, 8])], [i, ...(i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i])]);
        return l;
    }
    // Lo que no depende del texto: esquinas, alineación, guías y versión. Las casillas en null son para los datos
    function frame(v) {
        const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(null));
        const square = (cx, cy, r, whites) => {
            for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (m[cy + y] && m[cy + y][cx + x] !== undefined) m[cy + y][cx + x] = whites.includes(Math.max(Math.abs(x), Math.abs(y))) ? 0 : 1;
        };
        for (let i = 0; i < n; i++) m[6][i] = m[i][6] = i % 2 ? 0 : 1;
        for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) square(x, y, 4, [2, 4]);
        if (v > 1) {
            const last = n - 7, gaps = Math.floor(v / 7) + 1, step = v === 32 ? 26 : Math.ceil((last - 6) / gaps / 2) * 2, at = [6];
            for (let i = gaps - 1; i >= 0; i--) at.push(last - i * step);
            const taken = [[6, 6], [6, last], [last, 6]];   // ahí ya hay una esquina
            for (const x of at) for (const y of at) if (!taken.some((t) => t[0] === x && t[1] === y)) square(x, y, 2, [1]);
        }
        for (const [, x, y] of formatCells(n)) m[y][x] = 0;
        m[n - 8][8] = 1;
        if (v > 6) { const bits = control(v, 0x1F25); for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = i / 3 | 0; m[b][a] = m[a][b] = bits >> i & 1; } }
        return m;
    }
    // Las casillas de datos, en orden: de a dos columnas desde la derecha, subiendo y bajando, sin la columna de la guía
    function dataCells(m) {
        const n = m.length, l = [];
        for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) {
            if (x === 6) x--;
            for (let i = 0; i < n; i++) { const y = up ? n - 1 - i : i; for (const c of [x, x - 1]) if (m[y][c] === null) l.push([c, y]); }
        }
        return l;
    }
    // Cuánto confunde a un lector: tiras y cuadrados de un color, dibujos parecidos a una esquina, y claros y oscuros desparejos
    function penalty(m) {
        const n = m.length; let p = 0, dark = 0;
        for (const line of [...m, ...m.map((_, x) => m.map((row) => row[x]))]) {
            const s = line.join('');
            for (const run of s.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
            for (const like of ['10111010000', '00001011101']) for (let i = s.indexOf(like); i >= 0; i = s.indexOf(like, i + 1)) p += 40;
        }
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            dark += m[y][x];
            if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
        }
        return p + Math.floor(Math.abs(dark * 20 / (n * n) - 10)) * 10;
    }

    // El QR de un texto, en filas de 0 (claro) y 1 (oscuro). Usa la versión más chica en la que entra
    function matrix(text) {
        const bytes = [...new TextEncoder().encode(text)];
        for (let v = 1; v <= 40; v++) {
            const base = frame(v), cells = dataCells(base), n = base.length, ec = EC[v - 1], blocks = BLOCKS[v - 1];
            const room = (cells.length >> 3) - ec * blocks, size = v < 10 ? 8 : 16;
            if (4 + size + bytes.length * 8 > room * 8) continue;
            // Modo bytes (4), largo, texto y relleno
            let bits = '0100' + bytes.length.toString(2).padStart(size, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('') + '0000';
            const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
            for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xEC);
            // Los datos se reparten en bloques (los últimos llevan uno más), cada uno con su corrección, y se intercalan
            const g = divisor(ec), parts = [], fixes = [];
            for (let b = 0, at = 0; b < blocks; b++) { const d = data.slice(at, at += Math.floor(room / blocks) + (b >= blocks - room % blocks ? 1 : 0)); parts.push(d); fixes.push(correction(d, g)); }
            const out = [];
            for (const group of [parts, fixes]) for (let i = 0; i < group[blocks - 1].length; i++) for (const d of group) if (i < d.length) out.push(d[i]);
            bits = out.map((b) => b.toString(2).padStart(8, '0')).join('');
            // De las ocho máscaras queda la que menos confunde
            let best = null, least = Infinity;
            MASKS.forEach((flip, k) => {
                const m = base.map((row) => row.slice()), format = control(2 << 3 | k, 0x537) ^ 0x5412;   // 2 = nivel H
                cells.forEach(([x, y], i) => { m[y][x] = (bits[i] === '1' ? 1 : 0) ^ (flip(x, y) ? 1 : 0); });
                for (const [i, x, y] of formatCells(n)) m[y][x] = format >> i & 1;
                const p = penalty(m);
                if (p < least) { least = p; best = m; }
            });
            return best;
        }
        throw new Error('QR: el texto no entra');
    }

    // Dibujado en un canvas, negro sobre blanco en los dos temas. Cada casilla mide puntos enteros, así sale nítido.
    // margin: el blanco mínimo alrededor, en una imagen de side × side. Con 0, la imagen termina justo donde termina el QR
    function canvas(text, side, margin) {
        const m = matrix(text), n = m.length, k = Math.max(1, Math.floor((side - 2 * margin) / n));
        const cv = document.createElement('canvas'), g = cv.getContext('2d');
        cv.width = cv.height = margin ? Math.max(side, n * k + 2 * margin) : n * k;
        const from = Math.floor((cv.width - n * k) / 2);
        g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.width);
        g.fillStyle = '#000';
        m.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect(from + x * k, from + y * k, k, k); }));
        return cv;
    }
    self.bmQR = { matrix, canvas };
})();
