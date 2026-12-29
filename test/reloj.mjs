// Corre las pruebas como si la computadora tuviera otra hora: BM_AHORA=2026-12-28T22:30-03:00 node test/navegador/coach.test.mjs
// Mueve el reloj de Node (las pruebas y el Worker, que corre en memoria) y, desde banco.mjs, el de cada página. Con TZ=UTC, además,
// todo queda en la zona de GitHub, también Chrome. Para las pruebas que no abren Chrome: node --import ./test/reloj.mjs worker/test/worker.test.mjs
export const AHEAD = process.env.BM_AHORA ? Date.parse(process.env.BM_AHORA) - Date.now() : 0;   // cuánto está adelantado, en ms
if (Number.isNaN(AHEAD)) throw new Error('BM_AHORA no es una fecha y hora: ' + process.env.BM_AHORA);
// Sigue corriendo, y una prueba lo puede cambiar encima como al de verdad. Vacío si no se pidió otra hora
export const CLOCK = AHEAD ? `(()=>{const D=Date,real=D.now.bind(D),now=()=>real()+${AHEAD};D.now=now;globalThis.Date=new Proxy(D,{construct:(T,a,N)=>Reflect.construct(T,a.length?a:[now()],N),apply:()=>new D(now()).toString()})})()` : '';
if (CLOCK && !globalThis.__bmClock) { globalThis.__bmClock = true; (0, eval)(CLOCK); }
