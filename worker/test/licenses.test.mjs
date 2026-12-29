// Licencias: renovar antes de que venza, códigos anulados, un plan que nunca se cambia por uno peor, la compra de
// Google Play que la app recupera sola y el paso de una versión del servidor a la otra. Datos inventados, sin red.
//
// Los días se cuentan desde un "día 0" inventado: at(10, …) corre algo como si fuera el día 10.
// Correr con: node worker/test/licenses.test.mjs
import worker, { Notifier } from '../src/index.js';
import { makeDONamespace, makeKV } from './do-fake.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BASE_COMMIT = 'f740918';   // Worker publicado antes de este cambio
const here = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0, skipped = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 500) : '')); } }

// ── El tiempo ──
const DAY = 86400000, RealDate = Date, T0 = Date.parse('2026-06-01T12:00:00.000Z');
let clock = T0;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const at = async (day, fn) => { clock = T0 + day * DAY; return fn(); };
const dayOf = (v) => (v ? Math.round(((typeof v === 'number' ? v : Date.parse(v)) - T0) / DAY * 100) / 100 : v === null ? 'siempre' : v);

const ADM = { 'x-admin-secret': 'test-admin' };
const read = (token) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());
function world({ w = worker, N = Notifier, kv, ns, doData = true } = {}) {
    const env = {
        BMOD_KV: kv || makeKV(), LICENSE_SECRET: 'test-secret-local', ADMIN_SECRET: 'test-admin', APP_ORIGIN: 'https://example.test',
        APP_PATH: '/BERSERKERMOD.html', TESTERS_CLAIM_OPEN: 'true', KV_MIRROR: 'on'
    };
    if (ns !== null) env.NOTIFIER = makeDONamespace(N, env);
    if (ns) for (const [k, v] of ns._dos) env.NOTIFIER._dos.set(k, { storage: v.storage, obj: new N({ storage: v.storage }, env) });   // los mismos objetos, con otra versión
    if (!doData) env.DO_DATA = 'off';
    const call = async (method, p, body, headers = {}) => {
        const init = { method, headers: { 'Content-Type': 'application/json', ...headers } };
        if (body !== undefined) init.body = JSON.stringify(body);
        const res = await w.fetch(new Request('https://api.test' + p, init), env);
        let j = null; try { j = await res.json(); } catch { /* sin cuerpo */ }
        return { status: res.status, body: j };
    };
    const rec = (code) => { const v = env.BMOD_KV._m.get('code:' + code); return v ? JSON.parse(v) : null; };
    const patch = (code, change) => env.BMOD_KV._m.set('code:' + code, JSON.stringify(Object.assign(rec(code), change)));
    return {
        env, call, rec, patch,
        code: async (product = 'premium', months = 1, more) => (await call('POST', '/api/admin/codes', Object.assign({ count: 1, product, months }, more), ADM)).body.codes[0],
        old: (code, deviceId, more) => call('POST', '/api/license/activate', Object.assign({ code, deviceId }, more)),
        renew: (code, deviceId, license, more) => call('POST', '/api/license/renew', Object.assign({ code, deviceId, license }, more)),
        check: (token) => call('POST', '/api/license/verify', { token }),
        refund: (code) => patch(code, { revoked: true, revoked_reason: 'mp_refund' })
    };
}
const quiet = async (fn) => { const e = console.error, l = []; console.error = (...a) => l.push(a.join(' ')); try { return await fn(l); } finally { console.error = e; } };
// Renueva A (día 0) con B (día 10) y C (día 20), un mes cada uno, en el mismo teléfono
async function chain(w, dev = 'tel-1', product = 'premium') {
    const [A, B, C] = [await w.code(product), await w.code(product), await w.code(product)];
    const a = await at(0, () => w.renew(A, dev));
    const b = await at(10, () => w.renew(B, dev, a.body.token));
    const c = await at(20, () => w.renew(C, dev, b.body.token));
    return { A, B, C, a: a.body, b: b.body, c: c.body };
}

console.log('\n=== Licencias ===\n');

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('Renovar antes: los días que quedaban se suman');
    const w = world(), x = await chain(w);
    ok('primera activación: 31 días', dayOf(x.a.expiresAt) === 31 && x.a.renew === true && x.a.added === undefined, x.a);
    ok('renovar el día 10 (quedaban 21) → vence el día 62 y dice cuántos sumó', dayOf(x.b.expiresAt) === 62 && x.b.added === 21, x.b);
    ok('tercera renovación seguida, el día 20 (quedaban 42) → vence el día 93', dayOf(x.c.expiresAt) === 93 && x.c.added === 42, x.c);
    ok('la licencia firmada lleva esa misma fecha', dayOf(read(x.c.token).exp) === 93 && read(x.c.token).code === x.C);
    ok('el registro del código anterior no se toca (misma fecha, mismo teléfono)', dayOf(w.rec(x.A).expires_at) === 31 && w.rec(x.A).deviceId === 'tel-1' && !w.rec(x.A).carried, w.rec(x.A));
    const again = await at(20, () => w.renew(x.C, 'tel-1', x.b.token));
    ok('repetir el pedido (se cortó la respuesta) da la misma fecha y no suma dos veces', again.status === 200 && dayOf(again.body.expiresAt) === 93, again.body);
    const later = await at(25, () => w.renew(x.C, 'tel-1', x.c.token));
    ok('escribir de nuevo el código que ya está en uso no cambia nada', later.status === 200 && dayOf(later.body.expiresAt) === 93 && later.body.added === undefined, later.body);
    const v = await at(30, () => w.check(x.c.token));
    ok('la revisión semanal lo da por válido, sin mandar otra licencia', v.body.valid === true && !v.body.token && dayOf(v.body.expiresAt) === 93, v.body);
    const viejo = await at(30, () => w.check(x.a.token));
    ok('una licencia del código viejo, en el mismo teléfono, recibe la del último', viejo.body.valid === true && read(viejo.body.token).code === x.C && dayOf(viejo.body.expiresAt) === 93, viejo.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nDevoluciones, con y sin cambio de teléfono (A el día 0, B el 10, C el 20)');
    // qué se devuelve → qué día vence lo que queda y con qué código
    const cases = [[['A'], 72, 'C'], [['B'], 62, 'C'], [['C'], 62, 'B'], [['A', 'B'], 51, 'C'], [['A', 'C'], 41, 'B'], [['B', 'C'], 31, 'A'], [['A', 'B', 'C'], null, null]];
    for (const moved of [false, true]) for (const [gone, want, by] of cases) {
        const w = world(), x = await chain(w);
        let token = x.c.token, dev = 'tel-1';
        if (moved) {   // cambio de teléfono después de renovar: activated_at pasa a ser el día 25
            dev = 'tel-nuevo';
            const m = await at(25, () => w.renew(x.C, dev));
            token = m.body.token;
            ok('cambio de teléfono después de renovar: misma fecha (día 93)', dayOf(m.body.expiresAt) === 93 && dayOf(w.rec(x.C).activated_at) === 25, m.body);
        }
        for (const g of gone) w.refund(x[g]);
        const v = await at(26, () => w.check(token));
        const lic = v.body.token ? read(v.body.token) : read(token);
        ok((moved ? 'en el teléfono nuevo, ' : '') + 'devuelta ' + gone.join(' y ') + ' → ' + (want ? 'sigue con ' + by + ' hasta el día ' + want : 'no queda nada'),
            want ? v.body.valid === true && dayOf(lic.exp) === want && lic.code === x[by] && lic.deviceId === dev : v.body.valid === false, [v.body, dayOf(lic.exp)]);
        if (want) {
            const re = await at(27, () => w.renew(x[by], dev, v.body.token || token));
            ok('  y volver a escribir ese código da la misma fecha', re.status === 200 && dayOf(re.body.expiresAt) === want, re.body);
        }
    }
    const w = world();
    const [A, B, C] = [await w.code(), await w.code(), await w.code()];
    const a = await at(0, () => w.renew(A, 't')), b = await at(10, () => w.renew(B, 't', a.body.token)), c = await at(50, () => w.renew(C, 't', b.body.token));
    ok('renovada el día 50 (quedaban 12) → vence el día 93', dayOf(c.body.expiresAt) === 93, c.body);
    w.refund(A);
    const v = await at(51, () => w.check(c.body.token));
    ok('devuelta la primera, cuyos días ya se habían usado en parte → vence el día 81 (su compra entera)', dayOf(read(v.body.token).exp) === 81, v.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nUna devolución entre dos renovaciones: los días se descuentan una sola vez');
    const w = world(), [A, B, C, D] = [await w.code(), await w.code(), await w.code(), await w.code()];
    const a = await at(0, () => w.renew(A, 't')), b = await at(10, () => w.renew(B, 't', a.body.token)); w.refund(A);
    const v = await at(12, () => w.check(b.body.token));
    ok('A el día 0, B el 10 y devuelta A el 12 → B vence el día 41', dayOf(read(v.body.token).exp) === 41, v.body);
    const c = await at(15, () => w.renew(C, 't', v.body.token));
    ok('C el día 15 suma los 26 que quedaban → vence el día 72', dayOf(c.body.expiresAt) === 72 && c.body.added === 26, c.body);
    const d = await at(20, () => w.renew(D, 't', c.body.token));
    ok('D el día 20 suma los 52 → vence el día 103', dayOf(d.body.expiresAt) === 103 && d.body.added === 52, d.body);
    w.refund(B);
    const v2 = await at(21, () => w.check(d.body.token));
    ok('devuelta también B → vence el día 77 (C entera y D entera)', dayOf(read(v2.body.token).exp) === 77, v2.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nHistorias al azar, contra una cuenta aparte');
    // Activar, renovar, devolver y cambiar de teléfono en cualquier orden. La cuenta: lo que dura el código desde que se activó,
    // más lo que quedaba del anterior (si está devuelto, lo que quedaba del de antes)
    let seed = 20261227, n = 0, bad = null;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, pick = (l) => l[Math.floor(rnd() * l.length)];
    const end = (x) => x.at + x.days + Math.max(0, left(x.prev) - x.at), left = (x) => (!x ? 0 : x.gone ? left(x.prev) : end(x));
    for (let h = 0; h < 120 && !bad; h++) {
        const w = world(), all = [], log = []; let day = 0, tip = null, dev = 't0', token = null;
        const live = () => { let x = tip; while (x && (x.gone || end(x) <= day)) x = x.prev; return x; };
        for (let i = 0; i < 12 && !bad; i++) {
            day += Math.floor(rnd() * 15) + 0.5;
            const what = pick(['renovar', 'renovar', 'devolver', 'mudar']), cur = live();
            if (what === 'renovar') {
                const code = await w.code('premium', pick([1, 1, 3])), r = await at(day, () => w.renew(code, dev, token || undefined));
                tip = { code, at: day, days: w.rec(code).duration_days, prev: cur }; all.push(tip); token = r.body.token;
            } else if (what === 'devolver') {
                const x = pick(all.filter((y) => !y.gone)); if (x) { x.gone = true; w.refund(x.code); }
            } else if (cur) { dev = 't' + (i + 1); token = (await at(day, () => w.renew(cur.code, dev))).body.token; }
            log.push('día ' + day + ' ' + what);
            if (!token) continue;
            const v = await at(day, () => w.check(token)), x = live(); n++;
            if (v.body.token) token = v.body.token;
            if (x ? !v.body.valid || dayOf(read(token).exp) !== end(x) || read(token).code !== x.code : v.body.valid) bad = [h, log.join(', '), v.body, x && end(x)];
            if (!x) { token = null; tip = null; }
        }
    }
    ok(n + ' pasos en 120 historias: cada licencia vence el día que da la cuenta', !bad && n > 900, bad || n);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nAnte la duda, no se resta nada');
    let w = world(), x = await chain(w);
    w.env.BMOD_KV._m.delete('code:' + x.B);
    let v = await at(30, () => w.check(x.c.token));
    ok('si el código anterior no aparece, la fecha no cambia', v.body.valid === true && !v.body.token, v.body);
    w = world(); x = await chain(w); w.refund(x.B);
    const real = w.env.BMOD_KV.get;
    w.env.BMOD_KV.get = async (k) => { if (k === 'code:' + x.B) throw new Error('KV GET failed: 500'); return real(k); };
    v = await at(30, () => w.check(x.c.token));
    ok('si KV no lo puede leer, tampoco', v.body.valid === true && !v.body.token, v.body);
    w.env.BMOD_KV.get = async (k) => { if (k.startsWith('code:')) throw new Error('KV GET failed: 500'); return real(k); };
    v = await quiet(() => at(30, () => w.check(x.c.token)));
    ok('si no se puede leer ningún código, el servidor contesta un error, no "no válida"', v.status === 500 && v.body.valid === undefined, v);
    w.env.BMOD_KV.get = real;
    // Lectura atrasada: KV todavía muestra el código sin usar
    w = world(); const [A, B] = [await w.code(), await w.code()], unused = w.env.BMOD_KV._m.get('code:' + B);
    const a = await at(0, () => w.renew(A, 't')), b = await at(10, () => w.renew(B, 't', a.body.token));
    w.env.BMOD_KV.stale.set('code:' + B, unused);
    v = await at(10, () => w.check(b.body.token));
    ok('una lectura atrasada no cambia la licencia ni la hace de por vida', v.body.valid === true && !v.body.token, v.body);
    const C = await w.code();
    w.env.BMOD_KV.stale.set('code:' + B, unused);
    const c = await at(10, () => w.renew(C, 't', b.body.token));
    ok('y renovar justo en ese momento suma los días igual', dayOf(c.body.expiresAt) === 93, c.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nQué suma y qué no');
    const w = world();
    const day = (n) => new Date(T0 + n * DAY).toISOString();
    const A = await w.code(), F = await w.code('premium', null, { expires_at: day(100) });
    const a = await at(0, () => w.renew(A, 'f1')), f = await at(10, () => w.renew(F, 'f1', a.body.token));
    ok('un código con fecha fija que termina después se usa, y vale hasta su fecha', f.status === 200 && dayOf(f.body.expiresAt) === 100 && f.body.added === undefined, f.body);
    ok('  y su licencia dice que es de fecha fija; la de un código por duración, no', read(f.body.token).fixed === true && read(a.body.token).fixed === undefined, [read(f.body.token), read(a.body.token)]);
    const B = await w.code();
    const b = await at(20, () => w.renew(B, 'f1', f.body.token));
    ok('con uno de fecha fija en curso (día 100), uno de 31 días termina antes: no se usa', b.status === 409 && b.body.kept === 'longer' && w.rec(B).used === false, [b.body, w.rec(B)]);
    const b2 = await at(80, () => w.renew(B, 'f1', f.body.token));
    ok('y más adelante, cuando termina después, se usa sin sumar', b2.status === 200 && dayOf(b2.body.expiresAt) === 111 && b2.body.added === undefined, b2.body);
    const t = await at(0, () => w.call('POST', '/api/license/trial', { deviceId: 'p1', product: 'premium' }));
    const P = await w.code(), p = await at(2, () => w.renew(P, 'p1', t.body.token));
    ok('una prueba gratis no suma', dayOf(p.body.expiresAt) === 33 && p.body.added === undefined, p.body);
    const Y = await w.code('premium', 12), M = await w.code('premium', 3);
    const y = await at(0, () => w.renew(Y, 'l1')), m = await at(300, () => w.renew(M, 'l1', y.body.token));
    ok('un año más tres meses: 366 + 92 días', dayOf(m.body.expiresAt) === 458 && m.body.added === 66, m.body);
    const expired = await at(500, async () => w.renew(await w.code(), 'l1', m.body.token));
    ok('un plan ya vencido no suma nada', dayOf(expired.body.expiresAt) === 531 && expired.body.added === undefined, expired.body);
    const ajena = await at(1, async () => w.renew(await w.code(), 'otro-tel', y.body.token));
    ok('la licencia de otro teléfono no cuenta', dayOf(ajena.body.expiresAt) === 32, ajena.body);
    const trucha = await at(1, async () => w.renew(await w.code(), 'x9', y.body.token.slice(0, -4) + 'AAAA'));
    ok('ni una con la firma cambiada', dayOf(trucha.body.expiresAt) === 32, trucha.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nUn plan nunca se cambia por uno peor, y el código queda sin gastar');
    const w = world();
    const life = await w.code('premium', null), L = await at(0, () => w.renew(life, 'd1'));
    const S = await w.code(), s = await at(1, () => w.renew(S, 'd1', L.body.token));
    ok('uno de por vida no se cambia por uno con vencimiento', s.status === 409 && s.body.kept === 'longer' && s.body.renew === true && /dura más que este código/.test(s.body.error), s.body);
    ok('  y el código quedó sin usar: sirve para otra persona', w.rec(S).used === false && (await at(1, () => w.renew(S, 'd2'))).status === 200);
    const K = await w.code('coach', 3), k = await at(0, () => w.renew(K, 'd3', undefined, { coach_id: 'aaaaaaaa-1111-4111-8111-000000000001' }));
    const P = await w.code('premium', 12), p = await at(1, () => w.renew(P, 'd3', k.body.token));
    ok('Coach no se cambia por Premium, aunque el Premium dure más', p.status === 409 && p.body.kept === 'coach' && /Ya tenés el plan Coach/.test(p.body.error) && w.rec(P).used === false, p.body);
    const tc = await at(0, () => w.call('POST', '/api/license/trial', { deviceId: 'd4', product: 'coach' }));
    const p4 = await at(1, () => w.renew(P, 'd4', tc.body.token));
    ok('tampoco la prueba de Coach mientras dura', p4.status === 409 && p4.body.kept === 'coach', p4.body);
    const p4b = await at(11, () => w.renew(P, 'd4', tc.body.token));
    ok('  y cuando termina, el código se usa', p4b.status === 200, p4b.body);
    const Pa = await w.code('premium', 6), Kb = await w.code('coach', 1);
    const pa = await at(0, () => w.renew(Pa, 'd5')), kb = await at(5, () => w.renew(Kb, 'd5', pa.body.token));
    ok('de Premium a Coach sí, sin sumar días', kb.status === 200 && kb.body.product === 'coach' && dayOf(kb.body.expiresAt) === 36 && kb.body.added === undefined, kb.body);
    ok('  y el Premium anterior queda como estaba', (await at(6, () => w.check(pa.body.token))).body.valid === true && dayOf(w.rec(Pa).expires_at) === 183);
    const lk = await at(5, async () => w.renew(await w.code('coach', 1), 'd1', L.body.token));
    ok('también desde un Premium de por vida', lk.status === 200 && lk.body.product === 'coach', lk.body);
    // Una licencia que ya no vale en el servidor no frena nada
    const Z = await w.code('premium', 12), z = await at(0, () => w.renew(Z, 'd6'));
    w.refund(Z);
    const n = await at(1, async () => w.renew(await w.code(), 'd6', z.body.token));
    ok('una licencia anulada no frena la activación ni suma días', n.status === 200 && dayOf(n.body.expiresAt) === 32, n.body);
    // Mover un código que ya estaba en otro teléfono también se compara antes
    const Q = await w.code(), R = await w.code('premium', 12);
    await at(0, () => w.renew(Q, 'd7')); const r = await at(0, () => w.renew(R, 'd8'));
    const q = await at(1, () => w.renew(Q, 'd8', r.body.token));
    ok('un código que está en otro teléfono y dura menos no se mueve', q.status === 409 && q.body.kept === 'longer' && w.rec(Q).deviceId === 'd7' && !w.rec(Q).rebinds, [q.body, w.rec(Q)]);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nCódigo nuevo anulado y anterior vigente');
    const w = world(), S = (r) => r.body;
    const PANEL = 'coach-alumno-0001';
    const R = S(await w.call('POST', '/api/routines', { coach_id: PANEL, name: 'Plan', plan: [{ day: 'Push' }], alumno_name: 'Alumno Inventado' }));
    const own = await w.code('premium', 3), gift = await w.code('premium', 1, { coach_pack: true });
    const o = await at(0, () => w.renew(own, 'alu-1')), g = await at(10, () => w.renew(gift, 'alu-1', o.body.token, { share: R.share_token }));
    ok('el alumno compró 3 meses y su coach le da 1 más: vence el día 123', dayOf(g.body.expiresAt) === 123 && w.rec(gift).routine_id === R.id, [g.body, w.rec(gift)]);
    await at(40, () => w.call('DELETE', '/api/routines/' + R.id + '?coach_id=' + PANEL));
    ok('el coach lo da de baja: su código queda anulado y el que pagó no', w.rec(gift).revoked === true && !w.rec(own).revoked, [w.rec(gift), w.rec(own)]);
    const v = await at(40, () => w.check(g.body.token));
    ok('la app vuelve sola a lo que pagó, hasta la fecha que pagó (día 92)', v.body.valid === true && read(v.body.token).code === own && dayOf(read(v.body.token).exp) === 92, v.body);
    ok('  sin gastarle un cambio de teléfono', !w.rec(own).rebinds && w.rec(own).deviceId === 'alu-1');

    // Lo mismo, pero cambió de teléfono después de activar el del coach
    const w2 = world(), R2 = S(await w2.call('POST', '/api/routines', { coach_id: PANEL, name: 'Plan', plan: [{ day: 'Push' }], alumno_name: 'Alumno Inventado' }));
    const own2 = await w2.code('premium', 3), gift2 = await w2.code('premium', 1, { coach_pack: true });
    const o2 = await at(0, () => w2.renew(own2, 'viejo')); await at(10, () => w2.renew(gift2, 'viejo', o2.body.token, { share: R2.share_token }));
    const n2 = await at(20, () => w2.renew(gift2, 'nuevo'));
    await at(40, () => w2.call('DELETE', '/api/routines/' + R2.id + '?coach_id=' + PANEL));
    const v2 = await at(40, () => w2.check(n2.body.token));
    ok('con el teléfono cambiado en el medio, también vuelve a lo que pagó', v2.body.valid === true && read(v2.body.token).code === own2 && read(v2.body.token).deviceId === 'nuevo' && dayOf(read(v2.body.token).exp) === 92, v2.body);
    const v2b = await at(41, () => w2.check(v2.body.token));
    ok('  y la semana siguiente sigue valiendo', v2b.body.valid === true && !v2b.body.token, v2b.body);

    // El coach le da el mismo código a otro alumno: el primero no pierde lo que pagó
    const w3 = world(), own3 = await w3.code('premium', 3), gift3 = await w3.code('premium', 1, { coach_pack: true });
    const o3 = await at(0, () => w3.renew(own3, 'alu-a')), g3 = await at(10, () => w3.renew(gift3, 'alu-a', o3.body.token));
    const e3 = await at(12, () => w3.renew(gift3, 'alu-b'));
    ok('el código del coach pasa a otro teléfono (vale en el último, como siempre)', e3.status === 200 && (await at(13, () => w3.check(g3.body.token))).body.valid === false);
    ok('  y en el del primero la licencia de lo que pagó sigue valiendo', (await at(13, () => w3.check(o3.body.token))).body.valid === true);
    w3.patch(gift3, { revoked: true });
    const ve = await at(14, () => w3.check(e3.body.token)), va = await at(14, () => w3.check(o3.body.token));
    ok('  y si el coach lo anula, el que pagó lo sigue teniendo en su teléfono', va.body.valid === true && w3.rec(own3).deviceId === 'alu-a', [ve.body, va.body]);
    const extra = await w3.code(), x3 = await at(15, () => w3.renew(extra, 'alu-a', o3.body.token));
    ok('  y al renovar lo suyo, sus días se suman igual', dayOf(x3.body.expiresAt) === 123 && x3.body.added === 77, x3.body);

    // Premium → Coach anulado: vuelve el Premium, también en otro teléfono
    const w4 = world(), pr = await w4.code('premium', 12), co = await w4.code('coach', 1);
    const p4 = await at(0, () => w4.renew(pr, 'c1')), c4 = await at(5, () => w4.renew(co, 'c1', p4.body.token));
    w4.refund(co);
    const v4 = await at(6, () => w4.check(c4.body.token));
    ok('devuelto el Coach, vuelve el Premium que había', v4.body.valid === true && v4.body.product === 'premium' && read(v4.body.token).code === pr && dayOf(read(v4.body.token).exp) === 366, v4.body);
    const w5 = world(), pr5 = await w5.code('premium', 12), co5 = await w5.code('coach', 3);
    const p5 = await at(0, () => w5.renew(pr5, 'celu')), c5 = await at(5, () => w5.renew(co5, 'celu', p5.body.token)), pc5 = await at(6, () => w5.renew(co5, 'compu'));
    w5.refund(co5);
    const vc = await at(7, () => w5.check(pc5.body.token)), vm = await at(7, () => w5.check(c5.body.token));
    ok('Coach en dos aparatos: el Premium vuelve al que lo tenía, no al otro', vc.body.valid === false && vm.body.valid === true && read(vm.body.token).code === pr5, [vc.body, vm.body]);
    // Lo activó en otro teléfono mientras tanto: no se lo saca
    const w6 = world(), pr6 = await w6.code('premium', 12), co6 = await w6.code('coach', 3);
    const p6 = await at(0, () => w6.renew(pr6, 'u1')), c6 = await at(5, () => w6.renew(co6, 'u1', p6.body.token)); const u2 = await at(6, () => w6.renew(pr6, 'u2'));
    w6.refund(co6);
    const v6 = await at(7, () => w6.check(c6.body.token));
    ok('si el Premium ya se usa en otro teléfono, queda en ese', v6.body.valid === false && (await at(7, () => w6.check(u2.body.token))).body.valid === true && w6.rec(pr6).deviceId === 'u2', v6.body);
    // Una compra propia devuelta y escrita de nuevo en otro teléfono activa la anterior; la de un coach, no
    const w7 = world(), x7 = await chain(w7); w7.refund(x7.C);
    const t7 = await at(30, () => w7.renew(x7.C, 'otro'));
    ok('escribir en otro teléfono un código devuelto activa el anterior, que sigue pago', t7.status === 200 && read(t7.body.token).code === x7.B && dayOf(t7.body.expiresAt) === 62, t7.body);
    const t8 = await at(50, () => w3.renew(gift3, 'otro'));
    ok('uno de un coach anulado no: da "revocado" y no toca el de nadie', t8.status === 403 && w3.rec(own3).deviceId === 'alu-a', t8.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nCódigos viejos, otros teléfonos y dos aparatos');
    const w = world(), x = await chain(w);
    const t = await at(30, () => w.renew(x.A, 'nuevo'));
    ok('escribir el código viejo en un teléfono nuevo activa el que lo renovó, con todos los días', t.status === 200 && read(t.body.token).code === x.C && dayOf(t.body.expiresAt) === 93, t.body);
    const v = await at(31, () => w.check(x.a.token));
    ok('y en el teléfono anterior ninguna licencia sigue valiendo por su lado', v.body.valid === false && v.body.reason === 'device_mismatch', v.body);
    const late = await at(40, () => w.renew(x.A, 'nuevo-2'));
    ok('también con el código viejo ya vencido', late.status === 200 && read(late.body.token).code === x.C, late.body);
    // Una app sin actualizar guarda lo que le llega, sin comparar: por un código que ya no sirve recibe lo mismo de siempre
    const wo = world(), xo = await chain(wo), o1 = await at(25, () => wo.old(xo.A, 'tel'));
    ok('una app sin actualizar, con el código viejo todavía vigente, recibe el que lo renovó', o1.status === 200 && read(o1.body.token).code === xo.C && o1.body.renew === undefined, o1.body);
    const o2 = await at(40, () => wo.old(xo.A, 'tel')); wo.refund(xo.C);
    const o3 = await at(41, () => wo.old(xo.C, 'tel')), o4 = await at(41, () => wo.renew(xo.C, 'tel'));
    ok('  y con uno vencido o anulado, el rechazo de siempre: no le cambia el plan', o2.status === 403 && /vencido/.test(o2.body.error) && o3.status === 403 && /revocado/.test(o3.body.error), [o2, o3]);
    ok('  la app nueva, con el anulado, recibe el anterior', o4.status === 200 && read(o4.body.token).code === xo.B && dayOf(o4.body.expiresAt) === 62, o4.body);
    w.patch(x.C, { rebinds: 10 });
    const cap = await at(20, () => w.renew(x.A, 'nuevo-3'));
    ok('si el nuevo ya no admite más cambios de teléfono, vale el viejo hasta su fecha', cap.status === 200 && read(cap.body.token).code === x.A && dayOf(cap.body.expiresAt) === 31, cap.body);
    // Coach en el celular y la compu
    const w2 = world(), PANEL = 'bbbbbbbb-2222-4222-8222-000000000002';
    const A = await w2.code('coach', 1), B = await w2.code('coach', 1);
    const a1 = await at(0, () => w2.renew(A, 'celu', undefined, { coach_id: PANEL })), a2 = await at(1, () => w2.renew(A, 'compu'));
    const b1 = await at(20, () => w2.renew(B, 'celu', a1.body.token, { coach_id: PANEL }));
    ok('Coach: renovar suma y conserva el panel de alumnos', dayOf(b1.body.expiresAt) === 62 && b1.body.coach_id === PANEL, b1.body);
    const c2 = await at(22, () => w2.check(a2.body.token));
    ok('la compu pasa sola al código nuevo en su próxima revisión', c2.body.valid === true && read(c2.body.token).code === B && read(c2.body.token).deviceId === 'compu' && w2.rec(B).devices.length === 2, c2.body);
    ok('  y el celular sigue', (await at(23, () => w2.check(b1.body.token))).body.valid === true && !w2.rec(B).rebinds);
    const w3 = world(), A3 = await w3.code('coach', 1), B3 = await w3.code('coach', 1);
    const c31 = await at(0, () => w3.renew(A3, 'celu')), c32 = await at(1, () => w3.renew(A3, 'compu'));
    await at(20, () => w3.renew(B3, 'celu', c31.body.token));
    const l3 = await at(33, () => w3.check(c32.body.token));
    ok('aunque su licencia ya haya vencido, la compu recibe la nueva', l3.body.valid === true && read(l3.body.token).code === B3 && dayOf(l3.body.expiresAt) === 62, l3.body);
    const z1 = await at(0, async () => w3.renew(await w3.code(), 'z1')), solo = await at(40, () => w3.check(z1.body.token));
    ok('una licencia vencida que nadie renovó sigue sin valer', solo.body.valid === false, solo.body);
    const w4 = world(), A4 = await w4.code('coach', 1), B4 = await w4.code('coach', 1);
    const d1 = await at(0, () => w4.renew(A4, 'm1')), d2 = await at(1, () => w4.renew(A4, 'm2'));
    await at(20, () => w4.renew(B4, 'm1', d1.body.token)); await at(21, () => w4.renew(B4, 'm3'));
    const v4 = await at(22, () => w4.check(d2.body.token));
    ok('si el nuevo ya está en dos aparatos, el tercero sigue con el viejo hasta su fecha', v4.body.valid === true && !v4.body.token && w4.rec(B4).devices.map((d) => d.id).join() === 'm1,m3', [v4.body, w4.rec(B4).devices]);
    const w5 = world(), A5 = await w5.code('coach', 12), B5 = await w5.code('coach', 1), C5 = await w5.code('coach', 1);
    const e1 = await at(0, () => w5.renew(A5, 'm1')), e2 = await at(1, () => w5.renew(A5, 'm2'));
    await at(20, () => w5.renew(B5, 'm1', e1.body.token)); await at(21, () => w5.renew(B5, 'm3'));
    const e3 = await at(22, () => w5.renew(C5, 'm2', e2.body.token));
    ok('  y ese tercero tampoco cambia el suyo por uno que termina antes', e3.status === 409 && e3.body.kept === 'longer' && w5.rec(C5).used === false, e3.body);
    // Una licencia de antes que dice una fecha un poco mayor que la anotada
    const w6 = world(), A6 = await w6.code(), g = await at(0, () => w6.old(A6, 's1'));
    w6.patch(A6, { expires_at: new Date(T0 + 29 * DAY).toISOString() });
    const v6 = await at(30, () => w6.check(g.body.token));
    ok('si la fecha anotada en el servidor es menor que la de la licencia, no se le saca ningún día', v6.body.valid === true && !v6.body.token && dayOf(v6.body.expiresAt) === 31, v6.body);
    w6.patch(A6, { expires_at: new Date(T0 + 60 * DAY).toISOString() });
    const v7 = await at(30, () => w6.check(g.body.token));
    ok('  y si es mayor, se la alarga', v7.body.valid === true && dayOf(read(v7.body.token).exp) === 60, v7.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nUn Coach que venció y se renovó después: el otro aparato recibe el nuevo');
    const P = 'cccccccc-3333-4333-8333-000000000003';
    // Un mes de Coach en el celular y la compu, desde el día 0: vence el 31
    const start = async () => {
        const w = world(), K1 = await w.code('coach'), celu = (await at(0, () => w.renew(K1, 'celu', undefined, { coach_id: P }))).body.token, compu = (await at(1, () => w.renew(K1, 'compu'))).body.token;
        const again = async (day, dev = 'celu', panel = P, months = 1) => { const K = await w.code('coach', months); return { K, r: (await at(day, () => w.renew(K, dev, celu, { coach_id: panel }))).body }; };
        return { w, K1, celu, compu, again };
    };
    const code = (r) => (r.body.valid && r.body.token ? read(r.body.token).code : r.body.reason || r.body.valid), devs = (w, K) => w.rec(K).devices.map((d) => d.id).join();
    let s = await start(), a = await at(33, () => s.w.check(s.compu)); ok('nadie lo renovó: no vale', code(a) === 'expired', a.body);
    let n = await s.again(35); a = await at(36, () => s.w.check(s.compu));
    ok('lo renueva en el celular 4 días después: la compu recibe el nuevo, con su fecha', code(a) === n.K && read(a.body.token).deviceId === 'compu' && a.body.product === 'coach' && dayOf(a.body.expiresAt) === 66 && dayOf(n.r.expiresAt) === 66, a.body);
    ok('  queda en los dos, sin contar como cambio de teléfono', devs(s.w, n.K) === 'celu,compu' && !s.w.rec(n.K).rebinds, s.w.rec(n.K));
    ok('  y las dos licencias valen', (await at(37, () => s.w.check(a.body.token))).body.valid === true && (await at(37, () => s.w.check(n.r.token))).body.valid === true);
    const before = JSON.stringify(s.w.rec(n.K)); a = await at(38, () => s.w.check(s.compu)); ok('  preguntar otra vez da lo mismo, sin cambiar nada', code(a) === n.K && JSON.stringify(s.w.rec(n.K)) === before, a.body);
    ok('  el vencido queda como estaba', dayOf(s.w.rec(s.K1).expires_at) === 31 && devs(s.w, s.K1) === 'celu,compu');
    // Varias renovaciones
    s = await start(); await s.again(35); n = await s.again(80); a = await at(81, () => s.w.check(s.compu)); ok('renovó dos veces, siempre después de vencer: recibe el último', code(a) === n.K && dayOf(a.body.expiresAt) === 111, a.body);
    s = await start(); n = await s.again(35); const K3 = await s.w.code('coach'), c3 = await at(50, () => s.w.renew(K3, 'celu', n.r.token, { coach_id: P })); a = await at(51, () => s.w.check(s.compu));
    ok('y si después lo renovó antes de vencer, el que sumó los días', code(a) === K3 && dayOf(a.body.expiresAt) === dayOf(c3.body.expiresAt) && dayOf(a.body.expiresAt) === 97, a.body);
    s.w.refund(K3); a = await at(52, () => s.w.check(s.compu)); ok('  si ese se devuelve, el anterior', code(a) === n.K && dayOf(a.body.expiresAt) === 66, a.body);
    // Con un Premium pago detrás: el Coach nuevo va antes, y el Premium sigue siendo suyo
    for (const [own, how] of [['compu', 'en la compu'], ['celu', 'en el celular']]) {
        const w = world(), Pm = await w.code('premium', 12), K1 = await w.code('coach'), K2 = await w.code('coach'), lic = {};
        const pm = await at(0, () => w.renew(Pm, own)); lic[own] = pm.body.token;
        for (const d of own === 'celu' ? ['celu', 'compu'] : ['compu', 'celu']) lic[d] = (await at(1, () => w.renew(K1, d, lic[d], { coach_id: P }))).body.token;
        a = await at(33, () => w.check(lic.compu)); ok(`con un Premium ${how}: mientras nadie lo renueva, como siempre`, code(a) === (own === 'compu' ? Pm : 'revoked'), a.body);
        await at(35, () => w.renew(K2, 'celu', own === 'celu' ? pm.body.token : undefined, { coach_id: P })); a = await at(36, () => w.check(lic.compu)); ok('  renovado, la compu recibe el Coach', code(a) === K2 && devs(w, K2) === 'celu,compu', a.body);
        const q = await at(37, () => w.check(pm.body.token)); ok('  y el Premium sigue valiendo donde estaba', q.body.valid === true && w.rec(Pm).deviceId === own && !w.rec(Pm).rebinds, [q.body, w.rec(Pm)]);
        if (own === 'compu') { a = await at(70, () => w.check(a.body.token)); ok('  cuando termina el nuevo, el Premium sigue ahí', a.body.valid === false && (await at(70, () => w.check(pm.body.token))).body.valid === true, a.body); }
    }
    // A quién no
    s = await start(); n = await s.again(35); await at(36, () => s.w.renew(n.K, 'tablet')); a = await at(37, () => s.w.check(s.compu)); ok('si el nuevo ya está en dos aparatos, no: no le saca el lugar a ninguno', code(a) === 'expired' && devs(s.w, n.K) === 'celu,tablet', [a.body, s.w.rec(n.K)]);
    s = await start(); n = await s.again(35, 'otro', 'dddddddd-4444-4444-8444-000000000004'); a = await at(36, () => s.w.check(s.compu)); ok('si el nuevo es de otro panel, no', code(a) === 'expired' && devs(s.w, n.K) === 'otro', a.body);
    s = await start(); n = await s.again(35); s.w.refund(n.K); a = await at(36, () => s.w.check(s.compu)); ok('si el nuevo se anuló, no', code(a) === 'expired', a.body);
    s = await start(); n = await s.again(35); a = await at(70, () => s.w.check(s.compu)); ok('si el nuevo también venció, no', code(a) === 'expired', a.body);
    s = await start(); await at(20, () => s.w.renew(s.K1, 'tablet')); n = await s.again(35); a = await at(36, () => s.w.check(s.celu)); ok('un aparato que ya había salido del vencido, tampoco', code(a) === 'device_mismatch', [a.body, s.w.rec(s.K1)]);
    s = await start(); s.w.refund(s.K1); n = await s.again(35); a = await at(36, () => s.w.check(s.compu)); ok('ni uno anulado', code(a) === 'revoked', a.body);
    s = await start(); const pr = await s.w.code('premium'), z = await at(0, () => s.w.renew(pr, 'compu-2')); n = await s.again(35); a = await at(36, () => s.w.check(z.body.token)); ok('ni un Premium vencido', code(a) === 'expired', a.body);
    // El que termina más tarde es el que queda anotado, aunque se active otro
    s = await start(); n = await s.again(35, 'celu', P, 12); const short = await s.w.code('coach'); await at(36, () => s.w.renew(short, 'compu', undefined, { coach_id: P })); await at(37, () => s.w.check(n.r.token));
    a = await at(40, () => s.w.check(s.compu)); ok('con dos vigentes, vale el que termina más tarde', code(a) === n.K, a.body);
    // Uno renovado con el servidor de antes, que no lo anotaba: se completa solo cuando la app pregunta
    s = await start(); n = await s.again(35); s.w.env.BMOD_KV._m.delete('panel:' + P); a = await at(36, () => s.w.check(s.compu)); ok('uno que no quedó anotado: todavía no', code(a) === 'expired', a.body);
    await at(37, () => s.w.check(n.r.token)); a = await at(38, () => s.w.check(s.compu)); ok('  y cuando el celular pregunta, sí', code(a) === n.K, a.body);
    s = await start(); n = await s.again(35); s.w.env.BMOD_KV._m.delete('panel:' + P); await at(37, () => s.w.call('POST', '/api/coach/bind', { license: n.r.token, coach_id: P })); a = await at(38, () => s.w.check(s.compu)); ok('  o cuando ata su panel', code(a) === n.K, a.body);
    // La IA de la compu, con la licencia nueva
    ok('la licencia nueva sirve como cualquiera', read(a.body.token).product === 'coach' && read(a.body.token).tier === 'premium' && (await at(39, () => s.w.check(a.body.token))).body.valid === true);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nPedidos a la vez, cortes y reintentos');
    let w = world(), A = await w.code(), B = await w.code(), C = await w.code();
    let a = await at(0, () => w.renew(A, 't'));
    let two = await at(10, () => Promise.all([w.renew(B, 't', a.body.token), w.renew(B, 't', a.body.token)]));
    ok('dos toques seguidos: los dos dan la misma fecha', two.every((r) => r.status === 200 && dayOf(r.body.expiresAt) === 62), two.map((r) => r.body));
    w = world(); [A, B, C] = [await w.code(), await w.code(), await w.code()]; a = await at(0, () => w.renew(A, 't'));
    two = await at(10, () => Promise.all([w.renew(B, 't', a.body.token), w.renew(C, 't', a.body.token)]));
    const good = two.filter((r) => r.status === 200), retry = two.filter((r) => r.status === 503);
    ok('dos códigos distintos a la vez: los días van a uno solo y el otro espera o sigue desde ese', good.length + retry.length === 2 && good.length >= 1, two.map((r) => [r.status, r.body.error || dayOf(r.body.expiresAt)]));
    if (retry.length) {
        const code = two[0].status === 503 ? B : C, r = await at(10.01, () => w.renew(code, 't', good[0].body.token));
        ok('  y al reintentar el segundo, queda todo sumado (día 93)', r.status === 200 && dayOf(r.body.expiresAt) === 93, r.body);
    } else ok('  y quedó todo sumado (día 93)', Math.max(...good.map((r) => dayOf(r.body.expiresAt))) === 93, good.map((r) => dayOf(r.body.expiresAt)));

    // El candado no responde
    w = world(); [A, B] = [await w.code(), await w.code()]; a = await at(0, () => w.renew(A, 't'));
    w.env.NOTIFIER.down = true;
    let r = await quiet(() => at(10, () => w.renew(B, 't', a.body.token)));
    ok('si el candado no responde: 503, el código sin gastar y el plan de hoy igual', r.status === 503 && r.body.renew === true && w.rec(B).used === false && dayOf(w.rec(A).expires_at) === 31, r.body);
    const v = await at(10, () => w.check(a.body.token));
    ok('  la licencia que tenía sigue valiendo', v.body.valid === true);
    w.env.NOTIFIER.down = false;
    r = await at(11, () => w.renew(B, 't', a.body.token));
    ok('  y al reintentar se suma todo', r.status === 200 && dayOf(r.body.expiresAt) === 62, r.body);

    // KV no deja guardar el código nuevo
    w = world(); [A, B] = [await w.code(), await w.code()]; a = await at(0, () => w.renew(A, 't'));
    w.env.BMOD_KV.failPut = true;
    r = await quiet(() => at(10, () => w.renew(B, 't', a.body.token)));
    w.env.BMOD_KV.failPut = false;
    ok('si no se puede guardar: 500 y nada cambió', r.status === 500 && w.rec(B).used === false && w.rec(A).deviceId === 't', r.body);
    r = await at(13, () => w.renew(B, 't', a.body.token));
    ok('  tres días después, el reloj arranca recién ahí: no se pierde ningún día (día 62)', r.status === 200 && dayOf(r.body.expiresAt) === 62 && dayOf(w.rec(B).activated_at) === 13, [r.body, w.rec(B)]);
    w = world(); B = await w.code();
    w.env.BMOD_KV.failPut = true; await quiet(() => at(0, () => w.old(B, 't'))); w.env.BMOD_KV.failPut = false;
    r = await at(3, () => w.old(B, 't'));
    ok('  lo mismo con una app vieja y sin plan anterior (día 34)', dayOf(r.body.expiresAt) === 34, r.body);

    // Los días quedaron apartados para un código que no llegó a activarse, y usa otro
    w = world(); [A, B, C] = [await w.code(), await w.code(), await w.code()]; a = await at(0, () => w.renew(A, 't'));
    w.env.BMOD_KV.failPut = true; await quiet(() => at(10, () => w.renew(B, 't', a.body.token))); w.env.BMOD_KV.failPut = false;
    r = await at(10.0005, () => w.renew(C, 't', a.body.token));
    ok('apartados hace segundos para otro código: espera, sin gastar nada', r.status === 503 && w.rec(C).used === false, r.body);
    r = await at(10.01, () => w.renew(C, 't', a.body.token));
    ok('  y un rato después pasan al que sí se activa', r.status === 200 && dayOf(r.body.expiresAt) === 62 && w.rec(C).carried.from === A, [r.body, w.rec(C)]);
    const b2 = await at(20, () => w.renew(B, 't', r.body.token));
    ok('  y el que había quedado a medias, después, suma lo que queda (día 93)', b2.status === 200 && dayOf(b2.body.expiresAt) === 93 && w.rec(B).carried.from === C, [b2.body, w.rec(B)]);

    // Se devolvió la renovación y compra otra: los días de la primera se vuelven a sumar
    w = world(); [A, B, C] = [await w.code('premium', 3), await w.code(), await w.code()]; a = await at(0, () => w.renew(A, 't'));
    const b = await at(10, () => w.renew(B, 't', a.body.token)); w.refund(B);
    const back = await at(12, () => w.check(b.body.token)), c = await at(15, () => w.renew(C, 't', back.body.token));
    ok('devuelta la renovación, la siguiente suma los días de la primera (92 + 31)', dayOf(c.body.expiresAt) === 123 && w.rec(C).carried.from === A, c.body);

    // Otro teléfono activa el código recién comprado, con KV atrasado
    w = world(); [A, B] = [await w.code(), await w.code()]; const unused = w.env.BMOD_KV._m.get('code:' + B); a = await at(0, () => w.renew(A, 't'));
    await at(10, () => w.renew(B, 't', a.body.token));
    w.env.BMOD_KV.stale.set('code:' + B, unused);
    r = await at(10.0001, () => w.renew(B, 't2'));
    ok('otro teléfono lo activa enseguida, con una lectura atrasada: la misma fecha, con los días sumados', r.status === 200 && dayOf(r.body.expiresAt) === 62 && w.rec(B).carried.from === A, r.body);

    // Dos teléfonos activan el mismo código a la vez, y el segundo ya tenía un plan más largo
    w = world(); [A, B, C] = [await w.code('premium', 12), await w.code(), await w.code()]; const fresh = w.env.BMOD_KV._m.get('code:' + B); a = await at(0, () => w.renew(A, 't2'));
    await at(10, () => w.renew(B, 't1'));
    w.env.BMOD_KV.stale.set('code:' + B, fresh);
    r = await at(10.0001, () => w.renew(B, 't2', a.body.token));
    ok('dos teléfonos a la vez con el mismo código: el que ya tenía uno más largo se queda con el suyo', r.status === 409 && r.body.kept === 'longer' && w.rec(B).deviceId === 't1' && !w.rec(B).rebinds, [r.body, w.rec(B)]);
    r = await at(11, () => w.renew(C, 't2', a.body.token));
    ok('  y con otro código suma sus días como siempre (día 397)', r.status === 200 && dayOf(r.body.expiresAt) === 397, r.body);

    // Vuelve al anterior justo cuando KV todavía lo muestra sin usar
    w = world(); [A, B] = [await w.code(), await w.code()]; const never = w.env.BMOD_KV._m.get('code:' + A); a = await at(0, () => w.renew(A, 't'));
    const nb = await at(0.0002, () => w.renew(B, 't', a.body.token)); w.refund(B); w.env.BMOD_KV.stale.set('code:' + A, never);
    r = await at(0.0004, () => w.check(nb.body.token));
    ok('volver al anterior con una lectura atrasada no lo hace de por vida', r.body.valid === true && !r.body.token, r.body);
    w.env.BMOD_KV.stale.clear();
    r = await at(1, () => w.check(nb.body.token));
    ok('  y en la próxima revisión recibe el suyo, con su fecha', r.body.valid === true && read(r.body.token).code === A && dayOf(read(r.body.token).exp) === 31, r.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nReintento automático y links');
    const w = world(), A = await w.code();
    await at(0, () => w.renew(A, 'tel-otro'));
    const r = await at(1, () => w.renew(A, 'tel-mio', undefined, { auto: true }));
    ok('el reintento automático no le saca el código a otro teléfono', r.status === 409 && r.body.in_use === true && w.rec(A).deviceId === 'tel-otro' && !w.rec(A).rebinds, r.body);
    ok('  y a mano, sí (vale en el último teléfono, como siempre)', (await at(1, () => w.renew(A, 'tel-mio'))).status === 200);
    const B = await w.code();
    ok('automático y sin usar: se activa', (await at(1, () => w.renew(B, 'tel-mio2', undefined, { auto: true }))).status === 200);
    const mk = async (code) => (await w.call('POST', '/api/admin/activation-link', { code, days: 60 }, ADM)).body.token;
    const link = (token, deviceId, license) => w.call('POST', '/api/license/renew-link', { token, deviceId, license });
    const L1 = await w.code('premium', 12), l1 = await at(0, () => w.renew(L1, 'k1'));
    const C1 = await w.code(), t1 = await at(1, () => mk(C1)), longer = await at(1, () => link(t1, 'k1', l1.body.token));
    ok('link: con un plan que se suma, suma', longer.status === 200 && dayOf(longer.body.expiresAt) === 397 && longer.body.renew === true, longer.body);
    const K = await w.code('coach', 1), k = await at(0, () => w.renew(K, 'k2')), C2 = await w.code(), t2 = await at(1, () => mk(C2));
    const kept = await at(1, () => link(t2, 'k2', k.body.token));
    ok('link: con Coach en curso no se gasta', kept.status === 409 && kept.body.kept === 'coach' && w.rec(C2).used === false, kept.body);
    ok('  y el link sigue sirviendo', (await at(2, () => link(t2, 'k3'))).status === 200);
    const used = await at(3, () => link(t2, 'k4'));
    ok('  una sola vez', used.status === 410 && used.body.renew === true, used.body);
    const t3 = await at(3, () => mk(B)); w.env.NOTIFIER.down = true;
    const down = await at(3, () => link(t3, 'k5')); w.env.NOTIFIER.down = false;
    ok('si el objeto del link no responde: 503 (se puede reintentar), no "ya se usó"', down.status === 503, down.body);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nPrueba gratis (A-17)');
    const w = world();
    const ask = (deviceId, product = 'premium', ip = '9.9.9.9') => w.call('POST', '/api/license/trial', { deviceId, product }, { 'CF-Connecting-IP': ip });
    const a = await at(0, () => ask('t1')), b = await at(3, () => ask('t1'));
    ok('pedida de nuevo dentro de sus días: la misma, con el mismo vencimiento (día 7)', b.status === 200 && b.body.again === true && dayOf(b.body.expiresAt) === 7 && a.body.expiresAt === b.body.expiresAt && read(b.body.token).trial === true, b.body);
    ok('  y dice los días que quedan (4), no 7 de nuevo', a.body.days === 7 && b.body.days === 4, [a.body.days, b.body.days]);
    ok('  y esa licencia vale', (await at(4, () => w.check(b.body.token))).body.valid === true);
    for (let i = 0; i < 6; i++) await at(3, () => ask('t1'));
    const others = []; for (let i = 0; i < 5; i++) others.push((await at(3, () => ask('red-' + i))).status);
    ok('no cuenta como otra prueba de esa red', others.join() === '200,200,200,200,429', others);
    const c = await at(8, () => ask('t1'));
    ok('pasados los días: ya la usó', c.status === 409 && /Ya usaste/.test(c.body.error), c.body);
    w.env.BMOD_KV._m.set('trial:coach:t2', JSON.stringify({ issued_at: new Date(T0).toISOString() }));   // guardada por la versión anterior
    const d = await at(4, () => ask('t2', 'coach')), e = await at(11, () => ask('t2', 'coach'));
    ok('una prueba guardada por la versión anterior: se cuenta desde el día en que se dio', d.status === 200 && dayOf(d.body.expiresAt) === 10 && e.status === 409, [d.body, e.status]);
}

// ─────────────────────────────────────────────────────────────────────────────
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const PEM = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const realFetch = globalThis.fetch;
// Google Play de mentira: subs = { comprobante: suscripción | número de error }
function google(w, subs) {
    w.env.PLAY_SA_JSON = JSON.stringify({ client_email: 'prueba@inventado.test', private_key: PEM }); w.env.PLAY_PACKAGE = 'app.de.prueba';
    const seen = [];
    globalThis.fetch = async (u) => {
        const url = String(u); seen.push(url);
        if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 }));
        if (url.includes(':acknowledge')) return new Response('');
        const s = subs[decodeURIComponent((url.match(/tokens\/([^/?:]+)$/) || [])[1] || '')];
        return s === undefined ? new Response('{}', { status: 404 }) : typeof s === 'number' ? new Response('{}', { status: s }) : typeof s === 'string' ? new Response(s) : new Response(JSON.stringify(s));
    };
    return seen;
}
const sub = (state, day, productId = 'premium_1m') => ({ subscriptionState: 'SUBSCRIPTION_STATE_' + state, acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', lineItems: [{ productId, expiryTime: new Date(T0 + day * DAY).toISOString() }] });
{
    console.log('\nGoogle Play: la compra que la app recupera sola (A-16)');
    const w = world();
    const subs = { ok: sub('ACTIVE', 30), pend: sub('PENDING', 30), hold: sub('ON_HOLD', 30), pausa: sub('PAUSED', 30), venc: sub('EXPIRED', -1), canc: sub('CANCELED', -1), pcanc: sub('PENDING_PURCHASE_CANCELED', 30), caida: 503, rara: sub('ALGO_NUEVO', 30), vacia: {}, html: '<html>', atras: sub('ACTIVE', -1) };
    google(w, subs);
    const ask = (route, pt, deviceId) => w.call('POST', '/api/play/' + route, { sku: 'premium_1m', purchaseToken: pt, deviceId });
    const want = { ok: [200, 'ok'], pend: [402, 'pending'], hold: [402, 'hold'], pausa: [402, 'hold'], venc: [403, 'ended'], canc: [403, 'ended'], pcanc: [403, 'ended'], nada: [404, 'missing'], caida: [502, 'error'], rara: [502, 'error'], vacia: [502, 'error'], html: [502, 'error'], atras: [502, 'error'] };
    for (const route of ['verify', 'restore']) {
        const got = {};
        for (const k of Object.keys(want)) { const r = await at(1, () => ask(route, k, 'g1')); got[k] = [r.status, r.body.state]; }
        ok('/api/play/' + route + ': cada estado de Google, y solo "terminada" o "no existe" son definitivos', JSON.stringify(got) === JSON.stringify(want), got);
    }
    await at(1, () => ask('verify', 'ok', 'g2'));
    const recPlay = () => JSON.parse([...w.env.BMOD_KV._m.entries()].find(([k, v]) => k.startsWith('play:') && v.includes('"g2"'))[1]);
    const full = await at(2, () => ask('restore', 'ok', 'g3'));
    ok('automático con la compra en dos teléfonos: no saca a ninguno ni gasta cambios', full.status === 409 && full.body.state === 'full' && recPlay().devices.map((d) => d.id).join() === 'g1,g2' && !recPlay().moves, [full.body, recPlay()]);
    const own = await at(2, () => ask('restore', 'ok', 'g2'));
    ok('  el que ya tiene lugar la recupera', own.status === 200 && own.body.product === 'premium_play', own.body);
    const btn = await at(2, () => ask('verify', 'ok', 'g3'));
    ok('  y con el botón sí pasa a este teléfono', btn.status === 200 && recPlay().devices.map((d) => d.id).join() === 'g2,g3' && recPlay().moves === 1, recPlay());
    // La revisión semanal con una respuesta que no se entiende
    const lic = await at(2, () => ask('verify', 'ok', 'g2')); subs.ok = {};
    const v = await at(10, () => w.check(lic.body.token));
    ok('revisión semanal con una respuesta de Google que no se entiende: el Premium sigue', v.body.valid === true, v.body);
    subs.ok = sub('ACTIVE', 30);
    // Con Google Play en curso, un código que dura menos no se usa
    const S = await w.code(), year = Object.assign(sub('ACTIVE', 366, 'premium_12m')); subs.anual = year;
    const y = await at(1, () => ask('verify', 'anual', 'g9')), s = await at(2, () => w.renew(S, 'g9', y.body.token));
    ok('con un año de Google Play, un código de un mes no se gasta', s.status === 409 && s.body.kept === 'longer' && w.rec(S).used === false, s.body);
    subs.mes = sub('ACTIVE', 12);
    const m = await at(1, () => ask('verify', 'mes', 'g8')), s2 = await at(2, () => w.renew(S, 'g8', m.body.token));
    ok('con uno que termina antes, se usa y no suma (Google Play se renueva sola)', s2.status === 200 && dayOf(s2.body.expiresAt) === 33 && s2.body.added === undefined, s2.body);
    globalThis.fetch = realFetch;
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nLa IA usa la misma regla');
    const w = world(), x = await chain(w);
    w.env.AI = { run: async () => ({ response: { insights: [{ icon: '💡', title: 'Ok', text: 'ok' }] } }) };
    const ask = (token) => w.call('POST', '/api/oracle', { token, lang: 'es', goal: 'muscle', level: 'intermediate', age: 30, findings: [{ code: 'progress', exs: 'Press banca', pct: '5' }] });
    ok('con una licencia vigente, responde', (await at(25, () => ask(x.c.token))).status === 200);
    w.refund(x.C);
    ok('anulada la última pero con la anterior vigente, no se corta', (await at(26, () => ask(x.c.token))).status === 200);
    w.refund(x.B); w.refund(x.A);
    ok('anuladas todas, sí', (await at(27, () => ask(x.c.token))).status === 403);
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nPagos de Mercado Pago de punta a punta');
    const w = world(); w.env.MP_ACCESS_TOKEN = 'TEST-inventado'; w.env.PREMIUM_PRICE_ARS_1M = '7500'; w.env.PREMIUM_PRICE_ARS_3M = '19500';
    const pays = {};
    globalThis.fetch = async (u) => { const id = (String(u).match(/payments\/(\d+)/) || [])[1]; return pays[id] ? new Response(JSON.stringify(pays[id])) : new Response('{}', { status: 404 }); };
    const hook = (id) => w.call('POST', '/api/webhook/mercadopago', { type: 'payment', data: { id: String(id) } });
    const pay = async (id, ref, amount) => { pays[id] = { status: 'approved', external_reference: ref, transaction_amount: amount, currency_id: 'ARS' }; await hook(id); return w.env.BMOD_KV._m.get('paid:' + id); };
    const A = await at(0, () => pay(9001, 'premium_3m', 19500)), a = await at(0, () => w.renew(A, 'mp'));
    const B = await at(80, () => pay(9002, 'premium_1m', 7500)), b = await at(80, () => w.renew(B, 'mp', a.body.token, { auto: true }));
    ok('compró 3 meses y, 12 días antes de que termine, 1 más: vence el día 123', dayOf(b.body.expiresAt) === 123 && b.body.added === 12, b.body);
    pays[9001].status = 'refunded'; await at(81, () => hook(9001));
    const v = await at(82, () => w.check(b.body.token));
    ok('devolución de la primera: salen solo sus días (vence el 111)', dayOf(read(v.body.token).exp) === 111, v.body);
    pays[9001].status = 'approved'; w.patch(A, { revoked: false });
    pays[9002].status = 'charged_back'; await at(83, () => hook(9002));
    const v2 = await at(84, () => w.check(b.body.token));
    ok('contracargo de la segunda: vuelve la primera, hasta su fecha (92)', v2.body.valid === true && read(v2.body.token).code === A && dayOf(read(v2.body.token).exp) === 92, v2.body);
    globalThis.fetch = realFetch;
}

// ─────────────────────────────────────────────────────────────────────────────
{
    console.log('\nSin el objeto de candados (datos en KV)');
    const w = world({ ns: null, doData: false }), x = await chain(w);
    ok('las tres renovaciones dan lo mismo', dayOf(x.b.expiresAt) === 62 && dayOf(x.c.expiresAt) === 93, [x.b, x.c]);
    w.refund(x.B);
    ok('y las devoluciones también', dayOf(read((await at(26, () => w.check(x.c.token))).body.token).exp) === 62);
}

// ─────────────────────────────────────────────────────────────────────────────
// Publicar y volver atrás: el servidor anterior sale del historial
let old = null;
try {
    const src = execFileSync('git', ['show', BASE_COMMIT + ':worker/src/index.js'], { cwd: here, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    const dir = mkdtempSync(path.join(tmpdir(), 'bm-worker-'));
    try {
        for (const f of ['coach-store.js', 'food-db.js']) writeFileSync(path.join(dir, f), execFileSync('git', ['show', BASE_COMMIT + ':worker/src/' + f], { cwd: here, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
        writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
        writeFileSync(path.join(dir, 'index.js'), src);
        old = await import(pathToFileURL(path.join(dir, 'index.js')).href);
    } finally { rmSync(dir, { recursive: true, force: true }); }
} catch (e) { skipped++; console.log('\n  ⚠ SALTEADO: pruebas contra el servidor anterior (sin historial de git: ' + String(e.message).slice(0, 80) + ')'); }
if (old) {
    console.log('\nCon el servidor anterior, y la vuelta atrás');
    const back = (w) => world({ w: old.default, N: old.Notifier, kv: w.env.BMOD_KV, ns: w.env.NOTIFIER });
    const fwd = (w) => world({ kv: w.env.BMOD_KV, ns: w.env.NOTIFIER });
    const o = world({ w: old.default, N: old.Notifier }), A = await o.code(), B = await o.code();
    const a = await at(0, () => o.old(A, 't'));
    const r = await at(10, () => o.renew(B, 't', a.body.token)), rl = await at(10, () => o.call('POST', '/api/license/renew-link', { token: 'abcdefghjkmnpqrstuvwxyz2', deviceId: 't' })), rp = await at(10, () => o.call('POST', '/api/play/restore', { sku: 'premium_1m', purchaseToken: 'x', deviceId: 't' }));
    ok('el servidor anterior no conoce las rutas nuevas: 404 sin marca, y no gasta el código', [r, rl, rp].every((x) => x.status === 404 && x.body.renew === undefined && x.body.state === undefined) && o.rec(B).used === false, [r, rl, rp]);
    // Se publica el nuevo sobre los mismos datos
    const n = fwd(o), v = await at(11, () => n.check(a.body.token));
    ok('una licencia de antes sigue valiendo igual con el servidor nuevo', v.body.valid === true && !v.body.token && dayOf(v.body.expiresAt) === 31, v.body);
    const b = await at(12, () => n.renew(B, 't', a.body.token));
    ok('y al renovar suma los días de un código activado antes', dayOf(b.body.expiresAt) === 62, b.body);
    // Vuelta atrás: el anterior lee lo que dejó el nuevo
    const z = back(n), vz = await at(40, () => z.check(b.body.token)), rz = await at(41, () => z.old(B, 't2'));
    ok('vuelta atrás: la licencia con días sumados sigue valiendo hasta el día 62', vz.body.valid === true && dayOf(vz.body.expiresAt) === 62, vz.body);
    ok('  cambiar de teléfono conserva la fecha', rz.status === 200 && dayOf(rz.body.expiresAt) === 62, rz.body);
    ok('  y no borra lo que anotó el nuevo', n.rec(B).carried.from === A && z.env.BMOD_KV._m.get('next:' + A) === B, n.rec(B));
    const C = await z.code(), cz = await at(42, () => z.old(C, 't2'));
    ok('  una activación nueva con el anterior anda como siempre', dayOf(cz.body.expiresAt) === 73, cz.body);
    // Y se vuelve a publicar el nuevo
    const n2 = fwd(z), v2 = await at(43, () => n2.check(rz.body.token));
    ok('publicado de nuevo: todo sigue y las devoluciones se calculan bien', v2.body.valid === true, v2.body);
    n2.refund(A);
    const v3 = await at(43, () => n2.check(rz.body.token));
    ok('  devuelta la primera, vence el día 43 (12 + 31)', v3.body.valid === false || dayOf(read(v3.body.token).exp) === 43, v3.body);
    // Una app vieja (2-78) contra el servidor nuevo
    const m = world(), M1 = await m.code(), M2 = await m.code();
    const m1 = await at(0, () => m.old(M1, 'q')), m2 = await at(10, () => m.old(M2, 'q'));
    ok('una app sin actualizar activa como siempre (sin sumar) y recibe la misma forma de respuesta', m1.status === 200 && dayOf(m2.body.expiresAt) === 41 && Object.keys(m2.body).join() === 'ok,token,product,tier,expiresAt', m2.body);
    const x = await chain(m, 'tel-q'); m.refund(x.C);
    const vv = await at(30, () => m.check(x.c.token));
    ok('  y con la última anulada y la anterior vigente recibe "válida": no pierde Premium', vv.body.valid === true, vv.body);
    // Un entrenador con la app vieja y las rutinas de alumnos no notan nada
    const P = 'cccccccc-3333-4333-8333-000000000003', K = await m.code('coach', 1), k = await at(0, () => m.old(K, 'coach-q', { coach_id: P }));
    ok('  Coach: el panel queda atado igual que antes', k.body.coach_id === P && m.rec(K).panel_id === P && m.rec(K).devices.length === 1, k.body);
}

globalThis.Date = RealDate;
console.log('\n=== ' + pass + ' passed, ' + fail + ' failed' + (skipped ? ', ' + skipped + ' salteado' : '') + ' ===\n');
process.exit(fail === 0 ? 0 : 1);
