// Lector de QR para las pruebas, escrito aparte de app/qr.js: si el generador se equivoca, no comparten el error.
// Es estricto: no corrige nada. Una casilla mal, y dice qué falló. Solo nivel H y texto en bytes (lo que usa la app).
// Tablas de la norma ISO/IEC 18004, solo las versiones que se prueban: corrección por bloque, bloques, centros de alineación.
const TABLE = {
    1: [17, 1, []], 2: [28, 1, [6, 18]], 3: [22, 2, [6, 22]], 4: [16, 4, [6, 26]], 5: [22, 4, [6, 30]], 6: [28, 4, [6, 34]], 7: [26, 5, [6, 22, 38]],
    8: [26, 6, [6, 24, 42]], 10: [28, 8, [6, 28, 50]], 14: [24, 16, [6, 26, 46, 66]], 17: [28, 19, [6, 30, 54, 78]], 21: [30, 25, [6, 28, 50, 72, 94]], 32: [30, 54, [6, 34, 60, 86, 112, 138]], 40: [30, 81, [6, 30, 58, 86, 114, 142, 170]]
};
const FLIP = [(r, c) => !((r + c) % 2), (r) => !(r % 2), (r, c) => !(c % 3), (r, c) => !((r + c) % 3), (r, c) => !((Math.floor(r / 2) + Math.floor(c / 3)) % 2),
    (r, c) => (r * c) % 2 + (r * c) % 3 === 0, (r, c) => !(((r * c) % 2 + (r * c) % 3) % 2), (r, c) => !(((r + c) % 2 + (r * c) % 3) % 2)];
const times = (a, b) => { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a <<= 1; if (a & 256) a ^= 0x11D; } return p; };
const divides = (value, poly, len) => { for (let i = 31 - Math.clz32(value); i >= len; i--) if (value >> i & 1) value ^= poly << (i - len); return value === 0; };
const FINDER = ['111111100', '100000100', '101110100', '101110100', '101110100', '100000100', '111111100', '000000000'].map((r) => r.slice(0, 8));

// rows: filas de 0 y 1, sin margen. Devuelve { text, version, mask } o tira un error
export function readQR(rows) {
    const n = rows.length, v = (n - 17) / 4, bad = (why) => { throw new Error('QR ilegible: ' + why); };
    if (!TABLE[v]) bad('versión ' + v + ' (' + n + ' casillas) fuera de la tabla');
    if (rows.some((r) => r.length !== n)) bad('no es cuadrado');
    const [ec, blocks, centers] = TABLE[v], at = (r, c) => rows[r][c];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) for (const [y, x] of [[r, c], [r, n - 1 - c], [n - 1 - r, c]]) if (at(y, x) !== +FINDER[r][c]) bad('esquina en ' + y + ',' + x);
    for (let i = 8; i < n - 8; i++) if (at(6, i) !== 1 - i % 2 || at(i, 6) !== 1 - i % 2) bad('guía en ' + i);
    if (at(n - 8, 8) !== 1) bad('casilla fija');
    // Formato, dos copias, del bit 14 al 0
    const one = [0, 1, 2, 3, 4, 5, 7].map((c) => at(8, c)).concat([at(8, 8), at(7, 8)], [5, 4, 3, 2, 1, 0].map((r) => at(r, 8)));
    const two = [1, 2, 3, 4, 5, 6, 7].map((k) => at(n - k, 8)).concat([8, 7, 6, 5, 4, 3, 2, 1].map((k) => at(8, n - k)));
    if (one.join('') !== two.join('')) bad('las dos copias del formato no coinciden');
    const format = parseInt(one.join(''), 2) ^ 0x5412;
    if (!divides(format, 0x537, 10)) bad('control del formato');
    if (format >> 13 !== 2) bad('no es nivel H');
    const mask = format >> 10 & 7;
    if (v >= 7) {
        let a = 0, b = 0;
        for (let i = 17; i >= 0; i--) { a = a * 2 + at(Math.floor(i / 3), n - 11 + i % 3); b = b * 2 + at(n - 11 + i % 3, Math.floor(i / 3)); }
        if (a !== b || a >> 12 !== v || !divides(a, 0x1F25, 12)) bad('versión escrita');
    }
    const fixed = (r, c) => (r < 9 && (c < 9 || c >= n - 8)) || (r >= n - 8 && c < 9) || r === 6 || c === 6
        || centers.some((y) => centers.some((x) => !(y < 9 && (x < 9 || x > n - 9)) && !(y > n - 9 && x < 9) && Math.abs(y - r) < 3 && Math.abs(x - c) < 3))
        || (v >= 7 && ((r < 6 && c >= n - 11) || (c < 6 && r >= n - 11)));
    for (const y of centers) for (const x of centers) if (!(y < 9 && (x < 9 || x > n - 9)) && !(y > n - 9 && x < 9)) for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) if (at(y + r, x + c) !== +(Math.max(Math.abs(r), Math.abs(c)) !== 1)) bad('alineación en ' + y + ',' + x);
    let bits = '';
    for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6) right = 5;
        for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const c of [right, right - 1]) if (!fixed(r, c)) bits += at(r, c) ^ +FLIP[mask](r, c); }
    }
    const words = bits.match(/.{8}/g).map((b) => parseInt(b, 2)), len = Math.floor(words.length / blocks), long = words.length % blocks;
    const parts = Array.from({ length: blocks }, () => []);
    let k = 0;
    for (let i = 0; i <= len - ec; i++) for (let b = 0; b < blocks; b++) if (i < len - ec || b >= blocks - long) parts[b].push(words[k++]);
    const data = parts.flatMap((p) => p.slice());
    for (let i = 0; i < ec; i++) for (let b = 0; b < blocks; b++) parts[b].push(words[k++]);
    parts.forEach((p, b) => { for (let i = 0, root = 1; i < ec; i++, root = times(root, 2)) if (p.reduce((s, w) => times(s, root) ^ w, 0)) bad('corrección del bloque ' + b); });
    const flat = data.map((w) => w.toString(2).padStart(8, '0')).join(''), size = v < 10 ? 8 : 16;
    if (flat.slice(0, 4) !== '0100') bad('modo ' + flat.slice(0, 4));
    const count = parseInt(flat.slice(4, 4 + size), 2), body = flat.slice(4 + size, 4 + size + count * 8);
    return { version: v, mask, text: new TextDecoder().decode(Uint8Array.from(body.match(/.{8}/g) || [], (b) => parseInt(b, 2))) };
}

// De una imagen a casillas, en la página: expresión que da { side, margin, rows } de un <img>, un canvas o un ImageBitmap.
// Mira el centro de cada casilla. El ancho de la casilla sale de la esquina de arriba a la izquierda (7 casillas)
export const PIXELS = `((src)=>{const w=src.naturalWidth||src.width,h=src.naturalHeight||src.height,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(src,0,0);const d=g.getImageData(0,0,w,h).data,on=(x,y)=>d[(y*w+x)*4]<128;let y=0,x=0;out:for(y=0;y<h;y++)for(x=0;x<w;x++)if(on(x,y))break out;let e=x;while(e<w&&on(e,y))e++;const k=(e-x)/7;let last=w-1;while(last>x&&!on(last,y))last--;const n=Math.round((last+1-x)/k);return{side:[w,h],margin:x,cell:k,rows:Array.from({length:n},(_,r)=>Array.from({length:n},(_,q)=>on(Math.floor(x+(q+.5)*k),Math.floor(y+(r+.5)*k))?1:0))}})`;
