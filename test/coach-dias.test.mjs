// Un día que cambia en el teléfono, y qué ve el coach (core/calc.js: applyDay y box*): corregir, borrar, volver a cargar, cambiar la
// fecha, y lo mismo mezclado con el link del alumno, con cortes. Los casos con nombre van contra el Worker de verdad, en memoria;
// después, días armados al azar. BM_DIAS=cuántos y BM_SEMILLA=n para correr más.
import { createRequire } from 'node:module';
import { makeEnv, call } from './navegador/banco.mjs';
const calc = createRequire(import.meta.url)('../core/calc.js'), { applyDay, boxBack, boxChange, boxMine, boxNote, boxTry, boxSent, boxNext, dayFar, goneBack, goneDone, goneNext, goneTry, logClean, logLimit, hasDayName, joinDayNames, splitDayNames } = calc;

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 900) : '')); } };
const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : x), DAY = 864e5, day = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10), T = day(0), KNOWN = ['Día A', 'Día B'];
const S = (...l) => l.map((x) => (Array.isArray(x) ? { kg: x[0], reps: x[1] } : { kg: x, reps: 8 })), ex = (name, ...l) => ({ name, sets: S(...l) }), run = (min) => ({ name: 'Cinta', kind: 'cardio', min });
const show = (s) => (!s ? '(nada)' : `[${s.day_name}] ` + ((s.exercises || []).map((e) => e.name + ' ' + (e.sets ? e.sets.map((x) => x.kg + (x.reps === 8 ? '' : 'x' + x.reps)).join('/') : e.min + ' min')).join(' · ') || '(sin detalle)') + (s.rpe ? ` · esfuerzo ${s.rpe}` : '') + (s.note ? ` · nota "${s.note}"` : ''));

// ── El teléfono, el link y el servidor ──
// Mandar es como en la app (sendQueued): mirar, anotar el intento, mandar y sacar de la cola. how: 'sin señal', 'llegó' o 'no llegó'
// (salió y no volvió la respuesta) · during: lo que el alumno cambia mientras el envío está saliendo · mid: lo que pasa del otro
// lado entre que se miró y que llegó (una vez por intento). mine: los días que dejó en la cola, por si otra copia de la app los pisa
// Después, lo que se borró acá (sendGone): dels son los borrados que se pidieron, y wrong los de un día que el teléfono todavía tiene
function phone(srv, token = 'uno') {
    const f = { box: { out: [], gone: [] }, days: {}, born: {}, now: Date.now(), posts: [], dels: [], hollow: 0, wrong: 0, clash: 0, mine: new Map() }, queued = (date) => f.box.out.concat(f.box.gone).find((x) => (x.payload || x).date === date);
    f.change = (next, date = next.date) => {
        const none = { date, day_name: '', exercises: [] }, before = f.days[date] || none, full = next && next.exercises.length; if (full && !f.days[date]) f.born[date] = f.now;
        f.box = boxChange(f.box, token, before, next || none, f.now, { born: f.born[date], twin: f.twin, mine: f.mine.get(date) }); if (full) f.days[date] = clone(next); else { delete f.days[date]; delete f.born[date]; }
        f.mine.set(date, boxNote(f.box, token, clone(next) || none, f.now)); return f;
    };
    f.edit = (fn, date = T) => { const d = clone(f.days[date]) || { date, day_name: '', exercises: [] }; fn(d); return f.change(d, date); };
    f.empty = (date = T) => f.change(null, date);
    f.again = (date = T) => { f.box = boxChange(f.box, token, undefined, f.days[date], f.now, { twin: f.twin, mine: f.mine.get(date) }); return f; };   // va de nuevo, sin decir cómo estaba antes
    f.restore = (days, pending) => { f.days = clone(days); f.box = { out: (pending || []).map((payload) => ({ token, payload, old: true })), gone: [] }; f.mine.clear(); return f; };
    f.sent = (it) => { const date = it.payload.date, m = f.mine.get(date); f.mine.set(date, boxNote(f.box, token, m && queued(date) ? m.payload : it.payload, f.now, it.payload)); };
    f.over = (g, how) => { f.box = goneDone(f.box, g, how); if (how) f.mine.set(g.date, boxNote(f.box, token, { date: g.date, day_name: '', exercises: [] }, f.now)); else f.mine.delete(g.date); };
    f.flush = async (how, during, mid) => {
        if (f.see) f.see(true);
        for (const [date, m] of f.twin ? f.mine : []) f.box = boxMine(f.box, m, f.days[date] || { date, day_name: '', exercises: [] }, f.now);
        for (const it of f.box.out.slice()) {
            if (how === 'sin señal' || !f.box.out.includes(it)) continue;
            const { list, now } = await srv.look(), date = it.payload.date; let one = now && dayFar(list, date) ? await srv.one(date) : null;
            for (let left = 3; left && f.box.out.includes(it); left--) {
                const r = boxNext(it, list, KNOWN, one);
                if (r.wait) break;
                if (r.none) { f.box.out = f.box.out.filter((x) => x !== it); break; }
                if (r.send) {
                    f.box = boxTry(f.box, it, r.was); f.posts.push(clone(r.send)); if (!f.days[date]) f.hollow++;
                    if (mid) await mid();
                    const got = how === 'no llegó' ? null : await srv.send(r.send, r.at);
                    if (during) { during(); during = null; } if (f.see) f.see();
                    if (how) break;
                    if (got.changed) { f.box = boxBack(f.box, it); one = got; f.clash++; continue; }
                }
                f.box = boxSent(f.box, it); f.sent(it); break;
            }
        }
        for (const g of how === 'sin señal' ? [] : f.box.gone.slice()) {
            const now = f.now, s = g.off ? {} : await srv.look(), still = () => !f.days[g.date] && f.box.gone.some((x) => x.date === g.date && x.at === g.at); let one = s.now && dayFar(s.list, g.date) ? await srv.one(g.date) : null;
            for (let left = 3; left && s.now && still(); left--) {
                const r = goneNext(g, s.list, KNOWN, one, { now, skew: now - Date.parse(s.now) });
                if (r.wait) break;
                if (r.keep || r.drop) { f.over(g, r.keep && 'keep'); break; }
                f.box = goneTry(f.box, g, r.was); if (r.send) f.posts.push(clone(r.send)); else f.dels.push(g.date); if (f.days[g.date]) f.wrong++;
                if (mid) await mid();
                const got = how === 'no llegó' ? null : r.send ? await srv.send(r.send, r.at) : await srv.del(g.date, r.at);
                if (during) { during(); during = null; }
                if (how) break;
                if (got.changed) { f.box = goneBack(f.box, g); one = got; f.clash++; continue; }
                f.over(g, r.send && 'rest'); break;
            }
        }
        f.box = clone(f.box);   // como al pasar por localStorage
        return f;
    };
    return f;
}
// La app abierta en dos lados del mismo teléfono: el historial es uno, y la cola también, pero lo que escribe una tarda en verse en la otra
// (see: ya se ve, salvo que estén escribiendo justo a la vez: late). Cada una la escribe entera: tapa lo que todavía no vio. alone: sin volver a
// poner lo que le taparon
function pair(srv, late, alone) {
    let disk = { out: [], gone: [] }; const two = [phone(srv), phone(srv)];
    two.forEach((f) => { let seen = disk; f.days = two[0].days; f.born = two[0].born; f.twin = !alone; f.see = (turn) => { if (turn || !late()) seen = disk; }; Object.defineProperty(f, 'box', { get: () => seen, set: (b) => { if (JSON.stringify(b) !== JSON.stringify(seen)) seen = disk = b; } }); });
    return two;
}
// Con el Worker anterior: no dice la hora, ni sabe mirar un día suelto ni borrarlo
const older = (srv) => { const look = srv.look; srv.look = async () => ({ list: (await look()).list }); srv.one = srv.del = () => { throw new Error('no lo conoce'); }; return srv; };
// La hoja del link: base es lo que mostró al abrirse. Si se corta, sigue abierta y se guarda de nuevo
function link(srv) {
    const l = { base: null, tried: null, clash: 0 };
    l.open = async () => { l.base = clone((await srv.list()).find((s) => s.date === T)) || null; l.tried = null; return l; };
    l.save = async (fn, how, mid) => {
        const m = fn(clone(l.base) || { day_name: 'Día A', exercises: [] }); m.date = T;
        let his = (await srv.look()).list.find((s) => s.date === T);
        for (let left = 3; left; left--) {
            const before = l.tried, r = applyDay(l.base, m, his, { link: true, tried: l.tried, known: KNOWN });
            if (!r.send) break;
            l.tried = m; if (mid) await mid();
            const got = how === 'no llegó' ? null : await srv.send(r.send, his && his.at);
            if (how || !got.changed) break;
            l.tried = before; his = got.session; l.clash++; if (left === 1) how = 'cambió';
        }
        if (!how) await l.open();
        l.shut = !how; return l;
    };
    return l;
}
async function real() {
    const env = makeEnv(), made = (await call(env, 'POST', '/api/routines', { name: 'R', coach_name: 'Ana', alumno_name: 'Prueba', plan: [] }, { 'x-coach-id': 'coach-inventado-0001' })).body, path = '/api/shares/' + (made.routine || made).share_token;
    const srv = {
        look: async () => { const { sessions: list, now } = (await call(env, 'GET', path)).body; return { list, now }; }, list: async () => (await srv.look()).list, one: async (date) => (await call(env, 'GET', path + '/sessions/' + date)).body,
        // send: con la versión que se miró; si cambió, dice cómo está. post: sin decirla, como una app anterior: entra siempre
        send: async (p, at) => { const r = await call(env, 'POST', path + '/sessions', { ...p, exercises: logLimit(p.exercises), base_at: at || null }); if (r.status !== 201 && r.status !== 409) throw new Error(JSON.stringify(r)); return r.body.session && r.status === 201 ? r.body.session : r.body; },
        post: async (p) => { const r = await call(env, 'POST', path + '/sessions', { ...p, exercises: logLimit(p.exercises) }); if (r.status !== 201) throw new Error(JSON.stringify(r)); return r.body.session; },
        del: async (date, at) => { const r = await call(env, 'DELETE', path + '/sessions/' + date + '?base_at=' + encodeURIComponent(at || '')); if (r.status !== 200 && r.status !== 409) throw new Error(JSON.stringify(r)); return r.body; }
    };
    srv.day = async (date = T) => (await srv.list()).find((s) => s.date === date); srv.show = async (date) => show(await srv.day(date));
    return srv;
}
// Lo mismo que guarda el Worker (se compara más abajo), para los días al azar. old: el anterior, que no mira la versión, no dice la hora ni
// sabe borrar. srv.t: su hora
function fake(old) {
    let list = [];
    const srv = {
        t: Date.now(), dels: [],
        list: async () => list, look: async () => ({ list, now: old ? undefined : new Date(srv.t).toISOString() }),
        del: async (date, at) => { const { session } = await srv.one(date); if (session && (at || null) !== session.at) return { changed: true, session, total: null }; list = list.filter((x) => x.date !== date); return { ok: true }; }, one: async (date) => ({ session: list.find((x) => x.date === date) || null, total: null }),
        send: async (p, at) => { const { session } = await srv.one(p.date); return !old && (at || null) !== (session && session.at) ? { changed: true, session, total: null } : srv.post(p); },
        post: async (p) => { const s = { date: p.date, day_name: String(p.day_name || '').trim().slice(0, 60), at: new Date(++srv.t).toISOString() }, l = logClean(logLimit(p.exercises)); if (l.length) s.exercises = l; if (p.rpe) s.rpe = p.rpe; if (p.note) s.note = p.note; list = [s].concat(list.filter((x) => x.date !== s.date)).sort((a, b) => (a.date < b.date ? 1 : -1)); return s; }
    };
    return srv;
}
const A = (date = T) => ({ date, day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)] }), B = (d) => { d.day_name = joinDayNames([d.day_name, 'Día B']); d.exercises.push(ex('Curl', 15, 15)); };
const press = (d) => d.exercises.find((e) => e.name === 'Press'), extra = (d) => { press(d).sets.push({ kg: 40, reps: 15 }); d.rpe = 8; d.note = 'cansado'; return d; };

console.log('\n=== los días del alumno, y lo que ve su coach ===\n');
console.log('Los nombres de los días');
{
    const long = 'Lunes: piernas con énfasis en cuádriceps', other = 'Miércoles: espalda completa y bíceps', both = joinDayNames([long, other]);
    ok('dos nombres largos se acortan por igual y se reconocen', both.length <= 60 && hasDayName(both, long) && hasDayName(both, other) && splitDayNames(both, [long, other]).join('|') === long + '|' + other, both);
    ok('un nombre con + propio es un solo día', splitDayNames('Piernas + Core + Torso + Core', ['Torso + Core', 'Piernas + Core']).join('|') === 'Piernas + Core|Torso + Core');
    ok('el que ya no está en la rutina también cuenta', splitDayNames('Día A + Viejo', KNOWN).join('|') === 'Día A|Viejo' && splitDayNames('', KNOWN).length === 0);
    ok('no confunde un nombre con parte de otro', !hasDayName('Día AB', 'Día A') && hasDayName('Día A + Día B', 'Día B') && !hasDayName('Día A', ''));
}

console.log('\nLo que se compara es lo que guarda el servidor');
{
    const srv = await real(), names = ['Press', ' press ', 'x'.repeat(70), '', 'Remo'], nums = [0, 8, 62.55, 61.25, -3, 1001, '72,5', '60', null, 201, 5.04, 240, 3600, 3601]; let bad = null, seed = 5; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 400 && !bad; i++) {
        const list = Array.from({ length: 1 + rnd(24) }, () => { const name = names[rnd(5)]; return rnd(3) ? { name, sets: Array.from({ length: rnd(15) }, () => ({ kg: nums[rnd(nums.length)], reps: nums[rnd(nums.length)] })) } : { name, kind: 'cardio', min: nums[rnd(nums.length)], km: nums[rnd(nums.length)] }; });
        const got = (await srv.post({ date: T, day_name: 'Día A', exercises: list })).exercises || [], mine = logClean(logLimit(list)); if (JSON.stringify(got) !== JSON.stringify(mine)) bad = [list, got, mine];
    }
    ok('400 registros con datos raros: logClean da lo mismo que el Worker', !bad, bad);
}

console.log('\nCorregir y borrar, con y sin algo cargado en el link');
const ACTS = {
    'corrige 60 → 65 en una serie': [(d) => { press(d).sets[0].kg = 65; }, 'Press 65/60/60 · Remo 50/50', 'Press 65/60/60/40x15 · Remo 50/50'],
    'borra una serie': [(d) => { press(d).sets.pop(); }, 'Press 60/60 · Remo 50/50', 'Press 60/60/40x15 · Remo 50/50'],
    'borra un ejercicio': [(d) => { d.exercises.shift(); }, 'Remo 50/50', 'Press 40x15 · Remo 50/50'],
    'suma Dominadas desde Libre': [(d) => { d.exercises.push(ex('Dominadas', [0, 10], [0, 10])); }, 'Press 60/60/60 · Remo 50/50 · Dominadas 0x10/0x10', 'Press 60/60/60/40x15 · Remo 50/50 · Dominadas 0x10/0x10']
};
for (const [name, [fn, alone, both]] of Object.entries(ACTS)) for (const withLink of [false, true]) {
    const srv = await real(), p = await phone(srv).change(A()).flush(); if (withLink) await (await link(srv).open()).save(extra);
    await p.edit(fn).flush(); const got = await srv.show(), want = '[Día A] ' + (withLink ? both + ' · esfuerzo 8 · nota "cansado"' : alone);
    ok(name + (withLink ? ', con algo en el link' : ''), got === want, got);
    p.edit((d) => { d.exercises.find((e) => e.name === 'Remo').sets[0].kg = 52.5; }); await p.flush(); const again = await srv.show(); ok('   y la corrección siguiente conserva todo', again === want.replace('Remo 50/50', 'Remo 52.5/50'), again);
}
{
    const srv = await real(), p = await phone(srv).change({ ...A(), exercises: A().exercises.concat(run(10)) }).flush();
    await p.edit((d) => { d.exercises[2].min = 12; }).flush(); const a = await srv.show(); await p.edit((d) => { d.exercises.pop(); }).flush(); const b = await srv.show();
    ok('el cardio de la rutina se corrige y se borra igual', a === '[Día A] Press 60/60/60 · Remo 50/50 · Cinta 12 min' && b === '[Día A] Press 60/60/60 · Remo 50/50', [a, b]);
}

{
    // El servidor corta cada ejercicio en 12 series: las que siguen van en otra entrada
    const Z = (...l) => ({ date: T, day_name: 'Día A', exercises: [ex('Press', ...l)] }), n80 = (n) => Array(n).fill(80), long = async (fn, how, more) => { const srv = await real(), p = await phone(srv).change(Z(...n80(14))).flush(how); if (more) await (await link(srv).open()).save(more); await p.edit(fn).flush(); await p.flush(); return srv.show(); }, L = (...l) => '[Día A] Press ' + l.map((x) => x.join('/')).join(' · Press ');
    let got = await long((d) => { press(d).sets[13].kg = 85; }); ok('con 14 series: corrige la última', got === L(n80(12), [80, 85]), got);
    got = await long((d) => { press(d).sets.splice(0, 3); }); ok('   borra tres: vuelven a entrar en una sola entrada', got === L(n80(11)), got);
    got = await long((d) => { press(d).sets[13].kg = 85; }, 'llegó'); ok('   el primer envío llegó y no volvió la respuesta: no se repite nada', got === L(n80(12), [80, 85]), got);
    got = await long((d) => { press(d).sets[13].kg = 85; }, '', (d) => { d.exercises[1].sets.push({ kg: 40, reps: 15 }); return d; }); ok('   con una serie más en el link', got === L(n80(12), [80, 85, '40x15']), got);
}

console.log('\nEl mismo día en el link y en la app');
{
    let srv = await real(); await (await link(srv).open()).save(() => ({ day_name: 'Día A', exercises: [ex('Press', 60, 60, 60), ex('Remo', 50, 50)], rpe: 8 }));
    await phone(srv).change({ date: T, day_name: 'Día A', exercises: [ex('Press', 62.5, 62.5, 65), ex('Remo', 50, 50)] }).flush(); let got = await srv.show();
    ok('anotado en los dos: valen los pesos de la app', got === '[Día A] Press 62.5/62.5/65 · Remo 50/50 · esfuerzo 8', got);
    srv = await real(); const p = await phone(srv).change(A()).flush(), l = await link(srv).open(); await l.save((d) => { press(d).sets[2].kg = 70; return d; }); await p.edit((d) => { press(d).sets[0].kg = 65; }).flush(); got = await srv.show();
    ok('cada uno corrigió una serie distinta: quedan las dos', got === '[Día A] Press 65/60/70 · Remo 50/50', got);
    srv = await real(); const q = await phone(srv).change(A()).flush(), m = await link(srv).open(); await q.edit((d) => { press(d).sets[0].kg = 65; }).flush(); await m.save((d) => { press(d).sets[0].kg = 70; return d; }); got = await srv.show();
    ok('los dos la misma serie, y el link guarda último: vale la de la app', got === '[Día A] Press 65/60/60 · Remo 50/50', got);
    srv = await real(); const u = await phone(srv).change(A()).flush(); await (await link(srv).open()).save((d) => { press(d).sets[0].kg = 70; return d; }); await u.edit((d) => { press(d).sets[0].kg = 65; }).flush(); got = await srv.show();
    ok('y si la app guarda última, también', got === '[Día A] Press 65/60/60 · Remo 50/50', got);
    srv = await real(); const w = await phone(srv).change(A()).flush(); await (await link(srv).open()).save((d) => { press(d).sets.pop(); return d; }); await w.edit((d) => { press(d).sets[0].kg = 65; }).flush(); got = await srv.show();
    ok('una sacada en el link y otra corregida en la app: valen las dos cosas', got === '[Día A] Press 65/60 · Remo 50/50', got);
    srv = await real(); await srv.post({ date: T }); const z = await link(srv).open(); await phone(srv).change({ date: T, day_name: 'Día A', exercises: [ex('Press', 62.5, 62.5, 65), ex('Remo', 50, 50)] }).flush(); await z.save(() => ({ ...A(), note: 'cansado' })); got = await srv.show();
    ok('el link se abrió con el día marcado y sin nada, y anotan lo mismo en los dos: no se suma dos veces', got === '[Día A] Press 62.5/62.5/65 · Remo 50/50 · nota "cansado"', got);
}

console.log('\nDos entrenos el mismo día');
{
    let srv = await real(); const p = await phone(srv).change(A()).flush(); await p.edit(B).flush(); let got = await srv.show(); ok('los dos en la app', got === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15', got);
    ok('   si del otro lado no se tocó nada, va el día del teléfono tal cual', JSON.stringify(p.posts[1]) === JSON.stringify(p.days[T]) && JSON.stringify(p.posts[0]) === JSON.stringify(A()), p.posts);
    await p.change(A()).flush(); got = await srv.show(); ok('borra el segundo: queda el primero', got === '[Día A] Press 60/60/60 · Remo 50/50', got);
    srv = await real(); await (await link(srv).open()).save(() => ({ day_name: 'Día B', exercises: [ex('Curl', 15, 15), ex('Press', 60, 60, 60)] })); const q = await phone(srv).change(A()).flush(); got = await srv.show();
    ok('uno en el link y otro en la app: van los dos, aunque repitan un ejercicio', got === '[Día B + Día A] Curl 15/15 · Press 60/60/60/60/60/60 · Remo 50/50', got);
    await q.flush(); ok('   y no se repite', await srv.show() === got && q.posts.length === 1);
    srv = await real(); const r = phone(srv), l = await link(srv).open(); await r.change(A()).flush(); await l.save(() => ({ day_name: 'Día B', exercises: [ex('Curl', 15, 15)] })); got = await srv.show();
    ok('al revés, con el link abierto desde antes: van los dos', got === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15', got);
    srv = await real(); const s = phone(srv), m = await link(srv).open(); await s.change(A()).flush(); await m.save((d) => ({ ...d, exercises: [] })); got = await srv.show();
    ok('"Solo marcar que entrené" no borra lo de la app', got === '[Día A] Press 60/60/60 · Remo 50/50', got);
    srv = await real(); const u = await phone(srv).change(A()).flush(), n = await link(srv).open(); await u.edit(B).flush(); await n.save(extra); got = await srv.show();
    ok('una serie más en el link, después de que la app mandó otro entreno', got === '[Día A + Día B] Press 60/60/60/40x15 · Remo 50/50 · Curl 15/15 · esfuerzo 8 · nota "cansado"', got);
    srv = await real(); const v = await phone(srv).change(A()).flush(); await (await link(srv).open()).save((d) => ({ day_name: 'Día A + Día B', exercises: d.exercises.concat(ex('Dominadas', [0, 8])) })); await v.edit((d) => { d.exercises.push(ex('Dominadas', [0, 10])); }).flush(); got = await srv.show();
    ok('el mismo ejercicio, del Día B en el link y desde Libre en la app: van los dos', got.includes('Dominadas 0/0x10') || got.includes('Dominadas 0x10/0'), got);
}

console.log('\nBorrar el día y volver a cargarlo');
{
    const heavy = () => ({ date: T, day_name: 'Día A', exercises: [ex('Press', 600, 60, 60)] }), light = () => ({ date: T, day_name: 'Día A', exercises: [ex('Press', 60, 60)] }), onlyB = () => ({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15, 15)] });
    let srv = older(await real()), p = await phone(srv).change(heavy()).flush(); const first = await srv.show(); await p.empty().flush();
    ok('con el Worker anterior, al quedar vacío no se manda nada, y el coach sigue viendo lo que tenía', p.posts.length === 1 && await srv.show() === first && !p.box.out.length && p.box.gone.length === 1, p.box);
    await p.change(light()).flush(); let got = await srv.show(); ok('   lo carga de nuevo, corregido: el coach ve solo lo nuevo', got === '[Día A] Press 60/60' && !p.box.gone.length, [got, p.box]);
    srv = older(await real()); p = await phone(srv).change(A()).flush(); await (await link(srv).open()).save(extra); await p.empty().flush(); await p.change(onlyB()).flush(); got = await srv.show(); ok('   con algo cargado en el link: eso queda', got === '[Día B] Press 40x15 · Curl 15/15 · esfuerzo 8 · nota "cansado"', got);
    srv = await real(); p = await phone(srv).change(A()).flush(); await p.empty().flush(); await p.change(onlyB()).flush(); got = await srv.show(); ok('borra el Día A y hace el Día B: el coach ve solo el B', got === '[Día B] Curl 15/15', got);
    srv = await real(); p = await phone(srv).change(A()).flush(); await (await link(srv).open()).save(extra); await p.empty().flush(); await p.change(onlyB()).flush(); got = await srv.show();
    ok('con algo cargado en el link: eso queda', got === '[Día A + Día B] Press 40x15 · Curl 15/15 · esfuerzo 8 · nota "cansado"', got);
    srv = await real(); p = await phone(srv).change(A()).flush(); await (await link(srv).open()).save(extra); await p.empty().flush(); await p.change(light()).flush(); got = await srv.show(); ok('   también si carga de nuevo el mismo día', got === '[Día A] Press 40x15/60/60 · esfuerzo 8 · nota "cansado"', got);
    await p.edit((d) => { press(d).sets[0].kg = 65; }).flush(); await p.empty().flush(); got = await srv.show(); ok('   y si lo corrige y lo vuelve a borrar', got === '[Día A] Press 40x15 · esfuerzo 8 · nota "cansado"', got);
    srv = await real(); p = await phone(srv).change(heavy()).flush(); p.edit((d) => { press(d).sets.pop(); }).edit((d) => { press(d).sets.pop(); }).edit((d) => { d.exercises = []; }); await p.flush(); await p.change(light()).flush(); got = await srv.show();
    ok('borrando serie por serie hasta la última, igual', got === '[Día A] Press 60/60', got);
    srv = await real(); p = phone(srv).change(A()); p.empty(); await p.flush(); ok('entrena sin señal y lo borra antes de que salga: no se manda, y no queda nada que recordar', !await srv.day() && !p.posts.length && !p.box.out.length && !p.box.gone.length, p.box);
    srv = await real(); p = await phone(srv).change(heavy()).flush(); p.edit((d) => { press(d).sets[0].kg = 65; }).empty(); await p.change(light()).flush(); got = await srv.show(); ok('con una corrección sin mandar en el medio', got === '[Día A] Press 60/60', got);
    for (const how of ['llegó', 'no llegó']) {
        srv = await real(); p = await phone(srv).change(heavy()).flush(how); await p.empty().flush(); await p.change(light()).flush(); got = await srv.show(); ok(`el primer envío ${how} y no volvió la respuesta`, got === '[Día A] Press 60/60', got);
        srv = await real(); p = await phone(srv).change(heavy()).flush(); await p.edit((d) => { press(d).sets.pop(); }).flush(how); await p.empty().flush(); await p.change(light()).flush(); got = await srv.show(); ok(`una corrección ${how} y no volvió la respuesta`, got === '[Día A] Press 60/60', got);
    }
    srv = await real(); p = await phone(srv).change(heavy()).flush('', () => p.empty()); await p.flush(); await p.change(light()).flush(); got = await srv.show(); ok('lo borra justo mientras está saliendo', got === '[Día A] Press 60/60', got);
    srv = older(await real()); p = await phone(srv).change(A()).flush(); await p.empty().flush(); await p.change(A()).flush(); ok('lo borra y lo carga igual: con el Worker anterior no hay nada que mandar', p.posts.length === 1 && !p.box.out.length && await srv.show() === show(A()), p.posts);
    srv = await real(); p = await phone(srv).change(A()).flush(); await p.empty().change(A()).flush(); ok('   y si lo carga igual antes de que salga el borrado, tampoco', p.posts.length === 1 && !p.dels.length && !p.box.out.length && await srv.show() === show(A()), p.posts);
    srv = await real(); p = await phone(srv).change(A()).flush(); for (let i = 0; i < 3; i++) { await p.empty().flush(); await p.edit(i % 2 ? (d) => Object.assign(d, A()) : (d) => Object.assign(d, onlyB())).flush(); } got = await srv.show(); ok('tres veces seguidas', got === '[Día B] Curl 15/15', got);
}

console.log('\nCambiar la fecha de un cardio');
{
    const Y = day(1), only = (date, ...m) => ({ date, day_name: 'Día A', exercises: m.map(run) }), srv = await real(), p = await phone(srv).change(only(T, 10)).change(A(Y)).flush();
    p.empty(T).edit((d) => { d.exercises.push(run(10)); }, Y); await p.flush(); let got = [await srv.show(Y), await srv.show(T)];
    ok('a otro día: aparece en el nuevo, y el que quedó vacío se borra', got[0] === '[Día A] Press 60/60/60 · Remo 50/50 · Cinta 10 min' && got[1] === '(nada)' && !p.box.gone.length, got);
    p.edit((d) => { d.exercises.pop(); }, Y).change(only(T, 12)); await p.flush(); got = [await srv.show(Y), await srv.show(T)];
    ok('y de vuelta, corregido: los dos días como en el teléfono', got[0] === '[Día A] Press 60/60/60 · Remo 50/50' && got[1] === '[Día A] Cinta 12 min' && !p.box.gone.length, got);
}

console.log('\nSin señal, y respuestas que no vuelven');
{
    let srv = await real(), p = await phone(srv).change(A()).flush(); for (const kg of [65, 67.5]) p.edit((d) => { press(d).sets[0].kg = kg; }); p.edit((d) => { press(d).sets.pop(); }); await p.flush('sin señal'); await p.flush();
    let got = await srv.show(); ok('tres correcciones salen en un solo envío', got === '[Día A] Press 67.5/60 · Remo 50/50' && p.posts.length === 2, got); await p.flush(); ok('repetir no manda nada', p.posts.length === 2);
    srv = await real(); p = await phone(srv).change(A()).flush(); await p.edit((d) => { press(d).sets.pop(); }).flush('llegó'); await p.edit((d) => { press(d).sets.pop(); }).flush(); got = await srv.show(); ok('llegó sin avisar, y borra otra serie: no borra de más', got === '[Día A] Press 60 · Remo 50/50', got);
    srv = await real(); p = await phone(srv).change(A()).flush('llegó'); await p.flush(); ok('llegó sin avisar: al reintentar no manda nada', p.posts.length === 1 && !p.box.out.length); await p.edit(B).flush(); got = await srv.show(); ok('   y el segundo entreno no duplica el primero', got === '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15', got);
    srv = await real(); p = await phone(srv).change(A()).flush(); p.edit((d) => { press(d).sets[0].kg = 65; }); await p.flush('', () => p.edit((d) => { press(d).sets.pop(); })); await p.flush(); got = await srv.show(); ok('corrige otra vez mientras sale la primera', got === '[Día A] Press 65/60 · Remo 50/50', got);
    srv = await real(); const l = await link(srv).open(); await l.save(() => A(), 'llegó'); await l.save(() => { const d = A(); press(d).sets.push({ kg: 40, reps: 15 }); return d; }); got = await srv.show(); ok('en el link: guardó, se cortó, agregó una serie y guardó de nuevo: no se repite nada', got === '[Día A] Press 60/60/60/40x15 · Remo 50/50', got);
}

console.log('\nEl link y la app guardan a la vez');
{
    const all = '[Día A] Press 65/60/60/40x15 · Remo 50/50 · esfuerzo 8 · nota "cansado"', heavier = (d) => { press(d).sets[0].kg = 65; };
    let srv = await real(), p = await phone(srv).change(A()).flush(), l = await link(srv).open(); const once = (fn, n = 1) => async () => { if (n-- > 0) await fn(n); };
    await p.edit(heavier).flush('', null, once(() => l.save(extra))); let got = await srv.show(); ok('la app corrige, y justo antes de que llegue guarda el link: quedan las dos cosas', got === all && p.clash === 1 && !p.box.out.length, [got, p.box]);
    await p.flush(); ok('   y no se repite', p.posts.length === 3 && await srv.show() === all, p.posts.length);
    srv = await real(); p = await phone(srv).change(A()).flush(); l = await link(srv).open(); p.edit(heavier); await l.save(extra, '', once(() => p.flush())); got = await srv.show(); ok('al revés, el link guarda y justo antes llega lo de la app: también', got === all && l.clash === 1 && l.shut, got);
    srv = await real(); p = phone(srv).change(A()); l = await link(srv).open(); await p.flush('', null, once(() => l.save(() => ({ day_name: 'Día B', exercises: [ex('Curl', 15, 15)] })))); got = await srv.show(); ok('el primer entreno del día en los dos: van los dos', got === '[Día B + Día A] Curl 15/15 · Press 60/60/60 · Remo 50/50', got);
    for (const n of [2, 3]) {
        srv = await real(); p = await phone(srv).change(A()).flush(); let i = 0; const add = async () => { i++; await (await link(srv).open()).save((d) => { press(d).sets.push({ kg: 20 + i, reps: 15 }); return d; }); };
        await p.edit(heavier).flush('', null, once(add, n)); const waits = p.box.out.length, tried = waits && p.box.out[0].tried; await p.flush(); got = await srv.show();
        ok(n === 2 ? 'cambia dos veces en el medio: entra al tercer intento' : 'cambia tres veces: queda en la cola como estaba, y sale después', waits === n - 2 && !tried && !p.box.out.length && got === `[Día A] Press 65/60/60/${Array.from({ length: n }, (_, k) => 21 + k + 'x15').join('/')} · Remo 50/50`, [waits, tried, got]);
    }
    // El alumno sigue cambiando cosas mientras el envío choca
    srv = await real(); p = await phone(srv).change(A()).flush(); l = await link(srv).open(); await p.edit(heavier).flush('', () => p.edit((d) => { press(d).sets[1].kg = 70; }), once(() => l.save(extra))); await p.flush(); got = await srv.show();
    ok('y si corrige otra vez justo ahí, sale lo último', got === '[Día A] Press 65/70/60/40x15 · Remo 50/50 · esfuerzo 8 · nota "cansado"' && !p.box.out.length, got);
    srv = await real(); p = await phone(srv).change(A()).flush(); l = await link(srv).open(); await p.edit(heavier).flush('', () => p.empty(), once(() => l.save(extra))); got = await srv.show(); ok('   o borra el día: se va lo que le había llegado, y lo del link queda', got === '[Día A] Press 40x15 · esfuerzo 8 · nota "cansado"' && !p.box.out.length, [got, p.box]);
    await p.change({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15, 15)] }).flush(); got = await srv.show(); ok('   y al cargar otra cosa, también', got === '[Día A + Día B] Press 40x15 · Curl 15/15 · esfuerzo 8 · nota "cansado"', got);
    // Un reintento del navegador: el servidor lo recibe dos veces, y contesta que cambió con lo que ya mandó este teléfono
    srv = await real(); p = await phone(srv).change(A()).flush(); await p.edit(heavier).flush('', null, once(() => srv.post(p.days[T]))); ok('si lo que cambió es lo mismo que mandaba, no lo repite', p.posts.length === 2 && p.clash === 1 && !p.box.out.length && await srv.show() === show(p.days[T]), p.posts.length);
}

console.log('\nUna versión anterior, una copia restaurada y un día que ya no se ve');
{
    const full = () => { const d = A(); B(d); press(d).sets[0].kg = 65; return d; }, was = { [T]: A() };
    let srv = await real(), p = await phone(srv).change(A()).flush(); await srv.post({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15, 15)] }); await p.edit((d) => { press(d).sets[0].kg = 65; }).flush(); let got = await srv.show();
    ok('una versión anterior pisó el día: a la primera corrección vuelve lo de este teléfono, y lo otro queda', got === '[Día B + Día A] Curl 15/15 · Press 65/60/60 · Remo 50/50', got);
    srv = await real(); p = await phone(srv).change(full()).flush(); await p.restore(was, [A()]).flush(); got = await srv.show(); ok('copia con un envío pendiente, y el coach ya tenía más: no se toca', got === '[Día A + Día B] Press 65/60/60 · Remo 50/50 · Curl 15/15' && p.posts.length === 1, got);
    srv = await real(); p = await phone(srv).change(full()).flush(); await p.restore(was, [A()]).edit((d) => { d.exercises[1].sets[0].kg = 55; }).flush(); got = await srv.show(); ok('   y si antes corrige algo: entra la corrección y lo demás queda', got === '[Día A + Día B] Press 65/60/60 · Remo 55/50 · Curl 15/15', got);
    srv = await real(); p = await phone(srv).change(full()).flush(); await p.restore(was).edit((d) => { press(d).sets[1].kg = 62.5; }).flush(); got = await srv.show(); ok('copia sin nada pendiente, y corrige otra serie', got === '[Día A + Día B] Press 65/62.5/60 · Remo 50/50 · Curl 15/15', got);
    srv = await real(); p = await phone(srv).restore(was, [A()]).flush(); got = await srv.show(); ok('copia con un envío que el coach nunca recibió: le llega', got === show(A()), got);
    srv = await real(); p = phone(srv).restore(was, [A()]); await p.empty().flush(); ok('copia con un envío pendiente que el coach no tiene, y borra el día: no se manda nada', !p.posts.length && !p.dels.length && !p.box.gone.length, p.box);
}

console.log('\nBorrar un día: su coach deja de verlo');
{
    const once = (fn, n = 1) => async () => { if (n-- > 0) await fn(n); }, onlyB = () => ({ day_name: 'Día B', exercises: [ex('Curl', 15, 15)] }), clean = (p) => !p.box.out.length && !p.box.gone.some((g) => !g.off);
    let srv = await real(), p = await phone(srv).change(A()).flush(); await p.empty().flush(); ok('lo borra: el coach deja de verlo, y no queda nada pendiente', !await srv.day() && p.dels.length === 1 && p.posts.length === 1 && !p.box.gone.length, [p.dels, p.box]);
    await p.flush(); ok('   y no se pide de nuevo', p.dels.length === 1); await p.change(A()).flush(); ok('   lo carga otra vez: lo vuelve a ver', await srv.show() === show(A()));
    srv = await real(); p = await phone(srv).change(A()).flush(); for (let i = 0; i < 5; i++) p.edit((d) => { d.exercises[0].sets.pop(); d.exercises = d.exercises.filter((e) => e.sets.length); if (!d.exercises.length) d.day_name = ''; }); await p.flush('sin señal'); const still = await srv.show(); await p.flush(); ok('lo vacía serie por serie, sin señal: sale cuando vuelve', still === show(A()) && !await srv.day() && p.posts.length === 1 && clean(p), [still, p.box]);
    for (const how of ['llegó', 'no llegó']) {
        srv = await real(); p = await phone(srv).change(A()).flush(); await p.empty().flush(how); await p.flush(); ok(`el borrado ${how} y no volvió la respuesta`, !await srv.day() && p.dels.length === (how === 'llegó' ? 1 : 2) && clean(p), [p.dels, p.box]);
        srv = await real(); p = await phone(srv).change(A()).flush(how); await p.empty().flush(); ok(`el entreno ${how} sin respuesta, y lo borra`, !await srv.day() && p.dels.length === (how === 'llegó' ? 1 : 0) && p.box.gone.length === (how === 'llegó' ? 0 : 1), [p.dels, p.box]);
        p.now += 2 * 36e5; await p.flush(); ok('   y a la hora ya no se espera nada', clean(p) && !p.box.gone.length, p.box);
        srv = await real(); p = await phone(srv).change(A()).flush(); await (await link(srv).open()).save(extra); await p.empty().flush(how); await p.flush(); const got = await srv.show(); ok(`   con algo del link: queda eso, una sola vez (${how})`, got === '[Día A] Press 40x15 · esfuerzo 8 · nota "cansado"' && clean(p), [got, p.box]);
    }
    const left = async (what, fn, want) => { const s = await real(), q = await phone(s).change(A()).flush(); await (await link(s).open()).save(fn); await q.empty().flush(); const got = await s.show(); ok('del link había ' + what + (want === '(nada)' ? ': se va con lo demás' : ': queda'), got === want && clean(q), [got, q.box]); await q.flush(); ok('   y no se repite', await s.show() === got && q.posts.length + q.dels.length === 2, [q.posts.length, q.dels]); };
    await left('una serie más, esfuerzo y nota', extra, '[Día A] Press 40x15 · esfuerzo 8 · nota "cansado"'); await left('solo una nota', (d) => { d.note = 'cansado'; return d; }, '[Día A] (sin detalle) · nota "cansado"');
    await left('otro día de la rutina', (d) => ({ day_name: 'Día A + Día B', exercises: d.exercises.concat(ex('Curl', 15, 15)) }), '[Día B] Curl 15/15'); await left('un cardio', (d) => { d.exercises.push(run(20)); return d; }, '[Día A] Cinta 20 min');
    await left('un peso corregido', (d) => { press(d).sets[0].kg = 70; return d; }, '(nada)');
    srv = await real(); await (await link(srv).open()).save(onlyB); p = await phone(srv).change({ ...A(), exercises: A().exercises.concat(ex('Curl', 15, 15)) }).flush(); await p.empty().flush(); let got = await srv.show(); ok('el mismo ejercicio en los dos, de días distintos: queda el del link', got === '[Día B] Curl 15/15', got);

    // Mientras sale el borrado
    srv = await real(); p = await phone(srv).change(A()).flush(); await p.empty().flush('', () => p.change({ date: T, ...onlyB() })); await p.flush(); got = await srv.show(); ok('carga otra cosa mientras sale: el coach ve eso', got === '[Día B] Curl 15/15' && clean(p), [got, p.box]);
    srv = await real(); p = await phone(srv).change(A()).flush(); let l = await link(srv).open(); await p.empty().flush('', null, once(() => l.save(extra))); got = await srv.show(); ok('el link guarda justo antes de que llegue: queda lo suyo', got === '[Día A] Press 40x15 · esfuerzo 8 · nota "cansado"' && p.clash === 1 && clean(p), [got, p.box]);
    srv = await real(); p = await phone(srv).change(A()).flush(); let i = 0; await p.empty().flush('', null, once(async () => { i++; await (await link(srv).open()).save((d) => { press(d).sets.push({ kg: 20 + i, reps: 15 }); return d; }); }, 3)); const waits = !clean(p); await p.flush(); got = await srv.show(); ok('   tres veces: queda para después, y sale', waits && got === '[Día A] Press 21x15/22x15/23x15' && clean(p), [waits, got]);

    // Uno de hace mucho
    const D = day(30), OLD = day(44), full = async (X = {}) => { const s = await real(); for (let n = 44; n >= 0; n--) await s.post(X[n] || { date: day(n), day_name: 'Día B', exercises: [ex('Curl', 15)] }); return s; }, had = (q, d) => { q.days[d.date] = clone(d); q.born[d.date] = q.now - 44 * DAY; return q; };
    srv = await full({ 30: A(D) }); p = had(phone(srv), A(D)); await p.empty(D).flush(); ok('uno que ya no está entre los últimos 30: se borra', !(await srv.one(D)).session && p.dels.length === 1 && clean(p), p.box);
    srv = await full({ 44: A(OLD) }); p = had(phone(srv), A(OLD)); await p.empty(OLD).flush(); ok('uno del que el servidor ya no guarda qué se hizo, y el total es el mismo: se borra', !(await srv.one(OLD)).session && !(await srv.one(OLD)).total && p.dels.length === 1 && clean(p), [await srv.one(OLD), p.box]);
    for (const [name, d, born] of [['con algo más del link', extra(A(OLD))], ['con otra cosa', { date: OLD, day_name: 'Día A', exercises: [ex('Press', 60, 60)] }], ['con lo mismo, pero de antes de cargarlo acá', A(OLD), true]]) {
        srv = await full({ 44: { ...d, date: OLD } }); const was = JSON.stringify(await srv.one(OLD)); p = had(phone(srv), A(OLD)); if (born) p.born[OLD] = p.now + 2 * 36e5; await p.empty(OLD).flush(); ok('   ' + name + ': no se toca', JSON.stringify(await srv.one(OLD)) === was && !p.dels.length && p.box.gone[0].off === true, [was, p.box]);
    }
    srv = await full({ 44: { ...A(OLD), rpe: 8 } }); p = had(phone(srv), A(OLD)); await p.empty(OLD).flush(); ok('   con un esfuerzo puesto en el link: queda eso solo', show((await srv.one(OLD)).session) === '[Día A] (sin detalle) · esfuerzo 8' && !(await srv.one(OLD)).total && !p.dels.length, [await srv.one(OLD), p.box]);
}

console.log('\nLo que no se borra nunca del lado del coach');
{
    // La hora pasa igual para todos; el reloj de cada teléfono puede estar corrido
    const world = (skew = 0) => { const srv = fake(), all = []; return { srv, phone: () => { const p = phone(srv); p.now = srv.t + skew; all.push(p); return p; }, tick: (min) => { srv.t += min * 6e4; all.forEach((p) => { p.now += min * 6e4; }); }, show: async (date = T) => show((await srv.one(date)).session) }; };
    const safe = async (w, q, name) => { await q.flush(); await q.flush(); const got = await w.show(); ok(name, got === show(A()) && !q.dels.length && !q.posts.length && !q.wrong, [got, q.dels, q.posts, q.box]); };
    for (const [name, days] of [['un teléfono nuevo, o uno reseteado o al que el navegador le limpió los datos', {}], ['una copia vieja, sin ese día', { [day(3)]: A(day(3)) }], ['una copia nueva, con ese día', { [T]: A() }]]) { const w = world(), p = w.phone(); await p.change(A()).change(A(day(3))).flush(); w.tick(600); const q = w.phone().restore(days); await safe(w, q, name); }
    let w = world(), p = w.phone(); await p.change(A()).flush(); w.tick(60); p.empty(); w.tick(60); p.restore({ [T]: A() }); await safe(w, Object.assign(p, { posts: [] }), 'lo borró sin señal y después restauró una copia que lo tiene');

    w = world(); p = w.phone(); await p.change(A()).flush(); w.tick(60); p.empty(); p.days[T] = A(); p.posts = []; await safe(w, p, 'dos copias abiertas: una lo borró y la otra lo volvió a cargar, pero en la cola quedó el borrado');

    // Dos teléfonos con la misma rutina
    w = world(); p = w.phone(); let q = w.phone(); await p.change(A()).flush(); w.tick(30); await q.change(A()).flush(); w.tick(30); q.empty(); await safe(w, q, 'dos teléfonos: en el segundo cargó lo mismo, y lo borra ahí');
    w = world(); p = w.phone(); q = w.phone(); await p.change(A()).flush(); w.tick(30); await q.change({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15), ex('Press', 60)] }).flush(); const two = await w.show(); w.tick(30); await q.empty().flush(); let got = await w.show(); ok('   en el segundo cargó otro día, y lo borra: queda el del primero', two === '[Día A + Día B] Press 60/60/60/60 · Remo 50/50 · Curl 15' && got === show(A()) && !q.dels.length, [two, got]);
    w = world(); p = w.phone(); q = w.phone(); await p.change(A()).flush(); w.tick(30); p.empty(); w.tick(30); await q.change(A()).edit((d) => { press(d).sets[0].kg = 62; }).edit((d) => { press(d).sets[0].kg = 60; }).flush(); await w.srv.post(A()); w.tick(5); await safe(w, Object.assign(p, { posts: [] }), '   en el primero lo borró sin señal, y en el segundo lo guardó después');
    w = world(); p = w.phone(); q = w.phone(); await p.change(A()).flush(); w.tick(30); await safe(w, q, '   el segundo no lo tiene');

    // El link lo guardó después de que lo borrara en la app
    w = world(); p = w.phone(); await p.change(A()).flush(); w.tick(30); p.empty(); w.tick(30); await w.srv.post(A()); w.tick(5); await safe(w, Object.assign(p, { posts: [] }), 'lo borró sin señal, y después lo guardó desde el link');
    for (const [name, h] of [['adelantado', 5], ['atrasado', -5]]) {
        w = world(h * 36e5); p = w.phone(); await p.change(A()).flush(); w.tick(30); p.empty(); w.tick(30); await w.srv.post(A()); await safe(w, Object.assign(p, { posts: [] }), `   con el reloj del teléfono ${name} 5 horas`);
        w = world(h * 36e5); p = w.phone(); await p.change(A()).flush(); w.tick(30); await p.empty().flush(); ok('   y ahí mismo, borrar anda igual', await w.show() === '(nada)' && p.dels.length === 1, p.box);
    }
    // Solo se saca lo que es de este teléfono
    w = world(); p = w.phone(); await p.change(A()).flush(); await w.srv.post({ date: T, day_name: 'Día A' }); p.empty(); await p.flush(); ok('si lo pisó un "Solo marcar" de un link sin actualizar, la marca queda', await w.show() === '[Día A] (sin detalle)' && !p.dels.length && p.box.gone[0].off === true, [await w.show(), p.box]);
    w = world(); p = w.phone(); await p.change(A()).flush(); w.tick(9); p.empty(); p.box.gone[0].born = undefined; await p.flush(); ok('lo que borró con la versión anterior también sale', await w.show() === '(nada)', p.box);
    w = world(); p = w.phone(); await p.change(A()).flush(); w.tick(9); p.empty().change({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15)] }); w.tick(9); await p.empty().flush(); ok('lo borra, carga otra cosa sin señal y también la borra: se va lo primero', await w.show() === '(nada)' && p.dels.length === 1, p.box);
}

console.log('\nUn día que ya no está entre los últimos 30 entrenos');
{
    // Con 45 entrenos: el 31 (day(30)) guarda el detalle, y el 45 (day(44)) ya no. X: lo que tiene el coach esos dos días; lo demás, relleno
    const D = day(30), OLD = day(44), full = async (X = {}) => { const srv = await real(); for (let n = 44; n >= 0; n--) if (X[n] !== null) await srv.post(X[n] || { date: day(n), day_name: 'Día B', exercises: [ex('Curl', 15)] }); srv.total = async (date) => (await srv.one(date)).total; return srv; };
    const had = (p, d) => { p.days[d.date] = clone(d); return p; }, five = (d) => { press(d).sets[0].kg = 65; };
    let srv = await full({ 30: A(D) }), p = had(phone(srv), A(D)); await p.edit(five, D).flush(); let got = show((await srv.one(D)).session);
    ok('corrige el 31: le llega', got === '[Día A] Press 65/60/60 · Remo 50/50' && !p.box.out.length && !(await srv.list()).some((x) => x.date === D), got);
    srv = await full({ 30: { ...extra(A(D)), date: D } }); p = had(phone(srv), A(D)); await p.edit(five, D).flush(); got = show((await srv.one(D)).session); ok('   con algo del link: queda', got === '[Día A] Press 65/60/60/40x15 · Remo 50/50 · esfuerzo 8 · nota "cansado"', got);
    srv = await full({ 30: null }); p = phone(srv).change(A(D)); await p.flush(); got = show((await srv.one(D)).session); ok('   si el coach no lo tenía, también', got === show(A(D)), got);
    srv = await full({ 30: A(D) }); p = phone(srv).restore({ [D]: A(D) }, [A(D)]); await p.flush(); ok('   el de una copia: ya lo tiene, y sale de la cola', !p.posts.length && !p.box.out.length, p.box);

    srv = await full({ 44: A(OLD) }); p = had(phone(srv), A(OLD)); await p.edit(five, OLD).flush(); ok('corrige el 45, del que solo queda el total: llega el nuevo', String(await srv.total(OLD)) === [65 * 8 + 60 * 16 + 50 * 16, 5].join() && p.posts.length === 1 && !p.box.out.length, await srv.total(OLD));
    await p.edit((d) => { press(d).sets.pop(); }, OLD).flush('llegó'); await p.flush(); ok('   se corta la respuesta: al reintentar no lo repite', String(await srv.total(OLD)) === [65 * 8 + 60 * 8 + 50 * 16, 4].join() && p.posts.length === 2 && !p.box.out.length, [await srv.total(OLD), p.posts.length]);
    await p.edit((d) => { press(d).sets[0].kg = 70; }, OLD).flush('no llegó'); await p.flush(); ok('   no llegó: sale después', String(await srv.total(OLD)) === [70 * 8 + 60 * 8 + 50 * 16, 4].join() && !p.box.out.length, await srv.total(OLD));
    srv = await full({ 44: { ...extra(A(OLD)), date: OLD } }); const was = String(await srv.total(OLD)); p = had(phone(srv), A(OLD)); await p.edit(five, OLD).flush(); ok('   si además había algo del link no se puede saber qué: no se manda, y sale de la cola', !p.posts.length && !p.box.out.length && String(await srv.total(OLD)) === was, p.box);
    p = phone(srv).restore({ [OLD]: A(OLD) }, [A(OLD)]); await p.flush(); ok('   uno así, de una copia, sigue esperando', !p.posts.length && p.box.out.length === 1);
    srv = await full({ 44: A(OLD) }); p = phone(srv).restore({ [OLD]: A(OLD) }, [A(OLD)]); await p.flush(); ok('   y si el total es el mismo, ya lo tiene', !p.posts.length && !p.box.out.length);
    srv = await full({ 44: { date: OLD, day_name: 'Día A' } }); p = phone(srv).change(A(OLD)); await p.flush(); ok('   uno que estaba solo marcado: le llega', String(await srv.total(OLD)) === [60 * 24 + 50 * 16, 5].join() && !p.box.out.length, await srv.total(OLD));

    // El Worker anterior no dice la hora ni conoce el pedido
    srv = await full({ 30: A(D) }); const look = srv.look; srv.look = async () => ({ list: (await look()).list }); srv.one = () => { throw new Error('no lo conoce'); }; p = had(phone(srv), A(D)); await p.edit(five, D).flush(); ok('con el Worker anterior: no se manda, y sale de la cola', !p.posts.length && !p.box.out.length);
    p.restore({ [D]: A(D) }, [A(D)]); await p.flush(); ok('   el de una copia sigue esperando', !p.posts.length && p.box.out.length === 1);
}

console.log('\nLo que el servidor no guarda: 0 repeticiones, más de una hora, o más de 200 con peso');
{
    const plank = (reps, ...more) => ({ date: T, day_name: 'Día A', exercises: [ex('Plancha', [0, reps], [0, reps]), ...more] }), onlyB = () => ({ date: T, day_name: 'Día B', exercises: [ex('Curl', 15, 15)] }), bare = '[Día A] (sin detalle)';
    for (const [name, d] of [['solo planchas de más de una hora', plank(4000)], ['solo series de 0 repeticiones', plank(0)]]) {
        const srv = await real(), p = await phone(srv).change(d).flush(); let got = await srv.show(); ok(name + ': el día le llega igual, sin detalle', got === bare && p.posts.length === 1, [got, p.box]);
        await p.edit(B).flush(); got = await srv.show(); ok('   suma otro día', got === '[Día A + Día B] Curl 15/15', got);
        await p.change(onlyB()).flush(); got = await srv.show(); ok('   y borra el primero', got === '[Día B] Curl 15/15', got);
    }
    let srv = await real(), p = await phone(srv).change(plank(120)).flush(); await p.change(plank(4000)).flush(); const a = await srv.show(); await p.change(plank(90)).flush(); let got = await srv.show();
    ok('lo corrige a más de una hora y de vuelta: siempre como está en el teléfono', a === bare && got === '[Día A] Plancha 0x90/0x90', [a, got]);
    srv = await real(); p = await phone(srv).change(plank(240)).flush(); const b = await srv.show(); await p.change(plank(3600)).flush(); got = await srv.show(); ok('una plancha de 4 minutos, corregida a una hora: las ve enteras', b === '[Día A] Plancha 0x240/0x240' && got === '[Día A] Plancha 0x3600/0x3600' && p.posts.length === 2, [b, got]);
    srv = await real(); p = await phone(srv).change(plank(4000, ex('Press', 60))).flush(); got = await srv.show(); ok('con otro ejercicio: va ese, como siempre', got === '[Día A] Press 60', got);
    for (const how of ['', 'llegó', 'no llegó']) {
        srv = await real(); p = await phone(srv).change(plank(4000)).flush(how); await p.empty().flush(); await p.change(onlyB()).flush(); got = await srv.show(); ok(`lo borra y hace el Día B (el primer envío ${how || 'llegó bien'})`, got === '[Día B] Curl 15/15' && !p.hollow, got);
        srv = await real(); p = await phone(srv).change(A()).flush(); await p.edit((d) => { d.day_name = 'Día A + Día B'; d.exercises.push(ex('Curl', [15, 300])); }).flush(how); await p.change(A()).flush(); got = await srv.show(); ok(`   suma un Día B sin detalle y lo borra (${how || 'llegó bien'})`, got === show(A()), got);
    }
}

console.log('\nLos días vacíos que se recuerdan');
{
    const srv = fake(true), p = phone(srv); for (let n = 0; n < 40; n++) { await p.change(A(day(n))).flush(); p.now += 1000; p.empty(day(n)); }
    ok('hasta 30, los más nuevos, y sin ocupar lugar en la cola', p.box.gone.length === 30 && p.box.gone[29].date === day(39) && !p.box.out.length, p.box.gone.length);
    p.now += 59 * DAY; p.change(A(day(50))); ok('siguen a los 59 días', p.box.gone.length === 30); p.now += 2 * DAY; p.change(A(day(51))); ok('se olvidan a los 60', p.box.gone.length === 0, p.box.gone.length);
    const q = phone(srv); await q.change(A()).flush(); q.now += 5000; q.empty(); const g = q.box.gone[0]; ok('cada uno dice de qué link y qué día es, qué tiene el coach, y cuándo se cargó y se borró', g.token === 'uno' && g.date === T && show(g.was) === show(A()) && g.at - g.born === 5000 && !('payload' in g), g);
    const two = phone(srv, 'dos'); two.box = q.box; two.change(A()); ok('lo que se recuerda para un coach no se usa con otro', !two.box.out[0].was && two.box.gone.length === 1, two.box);
}

console.log('\nLa app abierta en dos lados: escriben la cola a la vez');
{
    const C = (d) => { press(d).sets[0].kg = 65; }, D = (d) => { press(d).sets[2].kg = 75; }, both = '[Día A] Press 65/60/75 · Remo 50/50'; let srv, x, y, blind = false; const open = async () => { srv = await real(); blind = false; [x, y] = pair(srv, () => blind); x.change(A()); await x.flush(); y.see(true); blind = true; };
    const done = async (name, want, posts) => { blind = false; for (const f of [x, y, x, y]) await f.flush(); const got = await srv.show(), n = x.posts.length + y.posts.length; ok(name, got === want && !x.box.out.length && (!posts || n === posts), [got, n, x.box]); };
    await open(); await x.edit(C).flush('', () => y.edit(D)); await done('una corrige mientras está saliendo lo de la otra: van las dos', both, 3);
    await open(); x.edit(C); y.edit(D); await done('corrigen a la vez, sin ver lo que dejó la otra: van las dos', both, 2);
    await open(); y.edit(D); x.edit(C); await done('   al revés', both);
    await open(); x.edit(C); y.see(true); y.edit(D); x.see(true); x.box = { out: [], gone: [] }; await done('la cola queda vacía: salen igual', both, 2);
    await open(); x.edit(C); x.box = { out: [], gone: [] }; x.again(); await done('un envío que no dice cómo estaba antes: usa lo que anotó esta copia', '[Día A] Press 65/60/60 · Remo 50/50', 2);
    await open(); x.edit(C); y.see(true); await y.flush(); await x.flush(); ok('ya la mandó la otra: no se repite', x.posts.length + y.posts.length === 2 && await srv.show() === '[Día A] Press 65/60/60 · Remo 50/50', [x.posts.length, y.posts.length]);
    await open(); x.edit(C); y.see(true); await y.flush(); await (await link(srv).open()).save(extra); await x.flush(); let got = await srv.show(); ok('   ni pisa lo que después se cargó desde el link', got === '[Día A] Press 65/60/60/40x15 · Remo 50/50 · esfuerzo 8 · nota "cansado"', got);
    await open(); x.edit(C); y.see(true); await y.flush(); x.edit((d) => { press(d).sets[0].kg = 66; }); await done('   y si la corrige otra vez antes de enterarse, va la última', '[Día A] Press 66/60/60 · Remo 50/50');
    await open(); x.edit(C); y.see(true); y.empty(); await done('una corrige y la otra borra el día: el coach deja de verlo, y no se manda nada', '(nada)', 1); x.now = y.now += 2 * 36e5; await y.flush(); ok('   se pide una sola vez, y cuando ya no puede llegar nada se olvida', !y.box.gone.length && x.dels.length + y.dels.length === 1, [y.box, x.dels, y.dels]);
    await open(); y.empty(); x.box = { out: [], gone: [] }; await y.flush(); ok('borra el día, y la otra le pisa la cola: deja de verlo igual', await srv.show() === '(nada)' && !y.box.gone.length && !y.posts.length && y.dels.length === 1, [y.box, y.dels]);
    srv = await real(); blind = true; [x, y] = pair(srv, () => blind); x.change(A()); y.edit(B); await done('dos entrenos del mismo día, uno en cada una', '[Día A + Día B] Press 60/60/60 · Remo 50/50 · Curl 15/15');
}

// ── Días al azar ──
// El alumno entrena, corrige, borra (una serie, un ejercicio o todo), vuelve a cargar y cambia fechas, mientras usa el link, con cortes y
// reintentos. Al final, con señal: el coach ve lo del teléfono más lo que se agregó desde el link; de un día vacío no se mandó nada.
// o.both: además, uno de los dos lados guarda justo entre que el otro miró y mandó. o.old: con el Worker anterior
// sheet: guardó en la hoja del link, abierta desde antes, algo que en la app ya había borrado (el día entero, o la serie que corrige ahí). Al
// coach le vuelve lo que esa hoja mostraba, porque lo guardó el alumno
async function dice(N, W, from, useLink, OFF, o = {}) {
    let seed = from * 1000003; const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };   // mulberry32
    const Y = day(1), PLAN = { 'Día A': ['Press', 'Remo'], 'Día B': ['Curl', 'Press'] }, res = { bad: {}, first: null, posts: 0, dels: 0, sheet: 0, cuts: 0, empties: 0, again: 0, moves: 0, clash: 0 }, vals = (l) => l.map((r) => r.kg);
    const sets = (d, name) => ((d && d.exercises) || []).filter((e) => e.name === name).flatMap((e) => (e.sets ? e.sets : [{ kg: 'm' + e.min }])), all = (d) => ((d && d.exercises) || []).flatMap((e) => sets({ exercises: [e] }, e.name).map((s) => s.kg));
    for (let t = 0; t < N; t++) {
        const srv = fake(o.old), p = phone(srv), l = link(srv), log = [], added = [], swapped = {}, count = {}; let kg = 0, opened = false, retry = null, sheet = false, dead = [], rpe, note, min = 1;
        const fresh = () => ({ kg: W ? 60 + 5 * rnd(W) : ++kg, reps: OFF && !rnd(6) ? 240 : 8 }), at = () => srv.list().then((x) => x.find((s) => s.date === T)), says = (d) => show(d), stored = (d) => ({ ...d, exercises: logClean(logLimit(d.exercises)) }), sent = (d) => show(stored(d));   // más de 12 series van en dos entradas
        const change = (fn, what, date = T) => { const had = !!p.days[date], was = JSON.stringify(p.days[date]); p.edit((d) => { fn(d); d.exercises = d.exercises.filter((e) => !e.sets || e.sets.length); if (!d.exercises.length) d.day_name = ''; }, date); if (JSON.stringify(p.days[date]) === was) return; if (had && !p.days[date]) { res.empties++; if (date === T) dead = dead.concat(all(JSON.parse(was))); } if (!had) { res.again += count[date] ? 1 : 0; count[date] = 1; } log.push(`app ${date === T ? '' : 'ayer '}${what} → ${says(p.days[date])}`); };
        const saveLink = async (fn, what, how, done, mid) => { if (!opened) return; const m = clone(l.base) || { day_name: 'Día A', exercises: [] }; m.exercises = m.exercises || []; const name = fn(m); if (name === false) return; const mine = all(p.days[T]), left = (d) => sets(d, name).length; if (all(l.base).some((v) => dead.includes(v) && !mine.includes(v)) || left(l.base) > left(p.days[T]) + added.filter((a) => a[0] === name).length) sheet = true; const go = (h, x) => l.save(() => clone(m), h, x).then(async () => log.push(`link ${what} ${h || (l.shut ? 'bien' : 'cambió tres veces')} → coach ${says(await at())}`)); await go(how, mid); if (!l.shut) retry = async () => { retry = null; await go(); done(); }; else done(); };
        const one = (d) => { const e = d.exercises.filter((e) => e.sets); return e[0] && e[rnd(e.length)]; };
        // Una vez, dos o tres seguidas (tres: no alcanza, y queda para después)
        const meanwhile = (fn) => { let n = 1 + rnd(3); return async () => { if (n-- > 0) { log.push('  mientras tanto:'); await fn(); } }; };
        const inLink = async (k, i, cut, mid) => {
            let r, name, a, c, x, y;
            if (k <= 13) await saveLink((m) => { const e = one(m); if (!e) return false; r = fresh(); name = e.name; r.reps = 8; e.sets.push(r); }, 'agrega una serie', cut, () => added.push([name, r.kg]), mid);
            else if (k === 14) await saveLink((m) => { m.rpe = a = 6 + rnd(5); m.note = c = 'n' + i; }, 'esfuerzo y nota', cut, () => { rpe = a; note = c; }, mid);
            else await saveLink((m) => { const e = one(m); if (!e) return false; name = e.name; const j = rnd(e.sets.length); x = e.sets[j].kg; e.sets[j] = fresh(); e.sets[j].reps = 8; y = e.sets[j].kg; return name; }, 'corrige una serie', cut, () => { (swapped[name] = swapped[name] || []).push([x, y]); }, mid);
        };
        for (let i = 0, n = 3 + rnd(11); i < n; i++) {
            const k = rnd(useLink ? 17 : 11), M = p.days[T], dn = rnd(2) ? 'Día A' : 'Día B', cut = [, , , 'llegó', 'no llegó'][rnd(5)];
            if (retry && k > 10) { await retry(); continue; }   // la hoja del link quedó abierta con el error: primero se guarda de nuevo
            if (k <= 1 || !M && k < 5) change((d) => { if (hasDayName(d.day_name, dn)) return; d.day_name = joinDayNames([d.day_name, dn]); PLAN[dn].forEach((x) => { const e = d.exercises.find((y) => y.name === x), s = Array.from({ length: rnd(8) ? 3 : 11 + rnd(4) }, fresh); if (e) e.sets.push(...s); else d.exercises.push({ name: x, sets: s }); }); if (!rnd(3)) d.exercises.push(run(min++)); }, 'termina ' + dn);
            else if (k === 2) change((d) => { const e = one(d); if (e) e.sets[rnd(e.sets.length)] = fresh(); }, 'corrige');
            else if (k === 3) change((d) => { const e = one(d); if (e) e.sets.splice(rnd(e.sets.length), 1); }, 'borra una serie');
            else if (k === 4) change((d) => { d.exercises.splice(rnd(d.exercises.length), 1); }, 'borra un ejercicio');
            else if (k === 5) change((d) => { if (d.exercises.length) d.exercises.push({ name: 'Libre' + i, sets: [fresh()] }); }, 'suma de Libre');
            else if (k === 6) change((d) => { d.exercises = []; }, 'borra todo');
            else if (k === 7) { const [a, b] = rnd(2) ? [T, Y] : [Y, T], c = ((p.days[a] || {}).exercises || []).find((e) => e.kind); if (c) { res.moves++; const dnA = p.days[a].day_name; change((d) => { d.exercises = d.exercises.filter((e) => e !== d.exercises.find((x) => x.kind && x.min === c.min)); }, 'saca un cardio', a); change((d) => { d.exercises.push(clone(c)); if (!d.day_name) d.day_name = dnA.split(' + ')[0]; }, 'lo pasa', b); } }
            else if (k <= 10) {
                const how = [undefined, undefined, 'sin señal', 'llegó', 'no llegó'][rnd(5)], n0 = p.posts.length, mid = o.both && opened && !retry && rnd(2) ? meanwhile(async () => { if (retry) return; await l.open(); await inLink(12 + rnd(5), i); }) : null;
                await p.flush(how, rnd(4) ? null : () => change((d) => { const e = one(d); if (!e) return; if (rnd(3)) e.sets[rnd(e.sets.length)] = fresh(); else d.exercises = []; }, 'cambia mientras sale'), mid); res.cuts += how && how !== 'sin señal' && p.posts.length > n0 ? 1 : 0; log.push(`envío ${how || 'bien'} → coach ${says(await at())}`);
            }
            else if (k === 11) { await l.open(); opened = true; log.push('abre el link'); }
            else await inLink(k, i, cut, o.both && rnd(2) ? meanwhile(async () => { if (rnd(2)) change((d) => { const e = one(d); if (e) e.sets[rnd(e.sets.length)] = fresh(); }, 'corrige'); await p.flush(); log.push('    envío → coach ' + says(await at())); }) : null);
        }
        if (retry) await retry();
        await p.flush(); await p.flush(); const n1 = p.posts.length, bad = new Set(); await p.flush(); if (p.posts.length > n1 || p.box.out.length) bad.add('repetir el envío cambió algo');
        if (p.hollow) bad.add('mandó un día vacío');
        for (const date of [T, Y]) {
            const m = p.days[date], c = (await srv.list()).find((s) => s.date === date);
            // Un día que quedó vacío: el coach ve solo lo del link (con el Worker anterior sigue viendo lo que tenía)
            if (!m) {
                if (o.old || !c) { if (!o.old && date === T && (added.length || rpe || note)) bad.add('se fue algo del link con el día borrado'); continue; }
                const mine = date === T ? added.map((a) => a.join()) : [], fixed = Object.values(swapped).flat().map((s) => s[1]), rest = (c.exercises || []).flatMap((e) => sets({ exercises: [e] }, e.name).map((s) => [e.name, s.kg].join())), more = rest.filter((v) => { const i = mine.indexOf(v); if (i >= 0) mine.splice(i, 1); return i < 0; });
                if (more.some((v) => !fixed.includes(+v.split(',')[1]))) bad.add('quedó algo de un día borrado'); if (mine.length && !Object.keys(swapped).length) bad.add('se fue algo del link con el día borrado');
                if (!rest.length && !(date === T && (rpe || note)) && !p.box.gone.some((g) => g.date === date)) bad.add('quedó algo de un día borrado');
                if (date === T && ((c.rpe || 0) !== (rpe || 0) || (c.note || '') !== (note || ''))) bad.add('se perdió el esfuerzo o la nota'); continue;
            }
            if (!useLink || date === Y) { if (show(c) !== sent(m)) bad.add(useLink ? 'el otro día quedó distinto' : 'el coach ve algo distinto del teléfono'); continue; }
            for (const name of new Set(m.exercises.concat((c && c.exercises) || []).map((e) => e.name))) {
                const x = vals(sets(c, name)), left = vals(sets(stored(m), name)).filter((v) => { const i = x.indexOf(v); if (i >= 0) x.splice(i, 1); return i < 0; }), mine = added.filter((a) => a[0] === name).map((a) => a[1]), sw = swapped[name] || [];
                const ghosts = x.filter((v) => { const i = mine.indexOf(v); if (i >= 0) mine.splice(i, 1); return i < 0; });
                if (!sw.length) { if (left.length) bad.add('faltan series del teléfono'); if (mine.length) bad.add('faltan series del link'); if (ghosts.length) bad.add('sobran series'); }
                else { if (left.length > sw.length) bad.add('faltan series del teléfono (con correcciones del link)'); if (ghosts.length > sw.length) bad.add('sobran series (con correcciones del link)'); if (!W && left.some((v) => !sw.some((s) => s[0] === v))) bad.add('una serie de la app quedó con el peso del link'); }
            }
            if (c && ((c.rpe || 0) !== (rpe || 0) || (c.note || '') !== (note || ''))) bad.add('se perdió el esfuerzo o la nota');
        }
        if (sheet) { res.sheet++; for (const b of bad) if (/^(sobran|quedó algo)/.test(b)) bad.delete(b); }
        if (p.wrong) bad.add('borró un día que el teléfono tenía'); res.dels += p.dels.length;
        res.posts += p.posts.length; res.clash += p.clash + l.clash;
        for (const b of bad) { res.bad[b] = (res.bad[b] || 0) + 1; if ((process.env.VER ? b.includes(process.env.VER) : true) && (!res.first || log.length < res.first[1].length)) res.first = [b, log, 'app: ' + says(p.days[T]), 'coach: ' + says(await at()), { added, swapped }]; }
    }
    return res;
}
// Dos copias de la app, sin link: cada una entrena, corrige y borra, con cortes, y a veces una justo cuando la otra está mandando y escribe la
// cola. Al final, el coach ve lo del teléfono. Con el Worker que mira la versión y con el anterior. o.both: además, las dos tocan algo en el
// mismo instante (a mano no pasa: lo que guarda una se ve en la otra en milisegundos). o.alone: como antes de esta corrección
async function twins(N, from, o = {}) {
    let seed = from * 7919; const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };
    const res = { bad: {}, first: null, posts: 0 };
    for (let t = 0; t < N; t++) {
        let blind = false, kg = 0; const old = !(t % 2), srv = fake(old), two = pair(srv, () => blind && rnd(2), o.alone), log = []; const s = () => ({ kg: ++kg, reps: 8 });
        const touch = (i) => { const f = two[i], k = rnd(9); f.see(); f.edit((d) => {
            const e = d.exercises[rnd(d.exercises.length || 1)], dn = rnd(2) ? 'Día A' : 'Día B';
            if (!e || (k < 2 && !hasDayName(d.day_name, dn))) { d.day_name = joinDayNames([d.day_name, dn]); for (const name of dn === 'Día A' ? ['Press', 'Remo'] : ['Curl', 'Press']) { const x = d.exercises.find((y) => y.name === name), l = [s(), s(), s()]; if (x) x.sets.push(...l); else d.exercises.push({ name, sets: l }); } }
            else if (k < 6) e.sets[rnd(e.sets.length)] = s(); else if (k === 6) e.sets.splice(rnd(e.sets.length), 1); else if (k === 7) d.exercises.splice(d.exercises.indexOf(e), 1); else d.exercises = [];
            d.exercises = d.exercises.filter((x) => x.sets.length); if (!d.exercises.length) d.day_name = '';
        }); log.push(`copia ${i + 1}${blind ? ' (a la vez)' : ''} → ${show(two[0].days[T])}`); };
        for (let n = 3 + rnd(9); n; n--) { const i = rnd(2); blind = false; if (rnd(5) < 3) { touch(i); if (o.both && rnd(2)) { blind = true; touch(1 - i); } } else { const how = [undefined, undefined, undefined, 'sin señal', 'llegó', 'no llegó'][rnd(6)]; blind = !how; await two[i].flush(how, rnd(2) ? () => touch(1 - i) : null); log.push(`envío de la ${i + 1} ${how || 'bien'} → coach ${show((await srv.list())[0])}`); } }
        blind = false; for (const i of [0, 1, 0, 1]) await two[i].flush();
        const m = two[0].days[T], c = (await srv.list())[0], bad = (m || !old) && show(c) !== show(m) ? (m ? 'el coach ve algo distinto del teléfono' : 'el coach sigue viendo un día borrado') : two.some((f) => f.wrong) ? 'se borró un día que el teléfono tenía' : two[0].box.out.length ? 'quedó algo en la cola' : two.some((f) => f.hollow) ? 'mandó un día borrado' : '';
        res.posts += two[0].posts.length + two[1].posts.length; if (bad) { res.bad[bad] = (res.bad[bad] || 0) + 1; if (!res.first || log.length < res.first[1].length) res.first = [bad, log, 'app: ' + show(m), 'coach: ' + show(c)]; }
    }
    return res;
}
{
    const N = Number(process.env.BM_DIAS) || 6000, seed = Number(process.env.BM_SEMILLA) || 7, t0 = Date.now();
    console.log(`\nDías al azar (${N} de cada clase, semilla ${seed})`);
    const say = (r) => `${r.posts} envíos, ${r.cuts} cortados, ${r.empties} días vaciados, ${r.dels} borrados del lado del coach, ${r.again} vueltos a cargar, ${r.moves} cambios de fecha`;
    for (const W of [3, 0]) { const r = await dice(N, W, seed, false); ok(`sin link, ${W || 'todos los'} pesos distintos: el coach ve lo mismo que el teléfono (${say(r)})`, !r.first, [r.bad, r.first]); }
    { const r = await dice(N, 0, seed, false, true); ok(`sin link, con series que el servidor no guarda: igual (${say(r)})`, !r.first, [r.bad, r.first]); }
    // Con el link: solo, los dos lados a la vez, y lo mismo con el Worker anterior (que no mira la versión: ahí se pierde algo, y no se exige)
    for (const o of [{}, { both: true }, { both: true, old: true }]) for (const W of [3, 0]) {
        const r = await dice(N, W, seed, true, false, o), n = Object.values(r.bad).reduce((a, b) => a + b, 0), how = 'con link' + (o.both ? ', los dos a la vez' : '') + (o.old ? ', con el Worker anterior' : '');
        console.log(`    ${how}, ${W || 'todos los'} pesos distintos: ${say(r)}, ${r.clash} cruzados, ${r.sheet} guardados desde una hoja vieja · ${JSON.stringify(r.bad)}`); if (process.env.VER) console.log(JSON.stringify(r.first, null, 1));
        if (!o.old) ok(`${how}: menos de 3 de cada 1.000 días quedan distintos de lo ideal (${n} de ${N})`, n * 1000 < N * 3, [r.bad, r.first]);
    }
    { const n = (r) => Object.values(r.bad).reduce((a, b) => a + b, 0), was = await twins(N, seed, { alone: true }), r = await twins(N, seed), x = await twins(N, seed, { both: true }); console.log(`    dos copias, sin volver a poner lo que se pisó: ${JSON.stringify(was.bad)}\n    dos copias que además cambian algo en el mismo instante: ${JSON.stringify(x.bad)}`); if (process.env.VER) console.log(JSON.stringify(r.first, null, 1)); ok(`dos copias de la app, y una cambia algo mientras la otra manda: menos de 1 de cada 1.000 días quedan distintos (${n(r)} de ${N}; antes, ${n(was)})`, n(r) * 1000 < N && n(was) * 50 > N, [r.bad, r.first]); }
    console.log(`    ${Math.round((Date.now() - t0) / 1000)} s`);
}
console.log(`\n=== ${pass} passed, ${fail} failed ===\n`); process.exit(fail ? 1 : 0);
