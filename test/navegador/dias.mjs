// Lo que hace un alumno con sus entrenos en la app (terminar, corregir, borrar, pasar de día) y lo que ve su coach, para las pruebas de
// corregir y de borrar
import { call, makeStudent, sleep } from './banco.mjs';

export const day = (name, ...ex) => ({ name, exercises: ex.map(([n, sets]) => ({ name: n, kind: 'strength', sets, reps: '8', kg: 50 })) });
export const PLAN = [day('Día A', ['Press', 3], ['Remo', 2]), day('Día B', ['Curl', 2]), { name: 'Día C', exercises: [...day('', ['Curl', 2]).exercises, { name: 'Cinta', kind: 'cardio', duration_min: 20 }] }, day('Largo', ['Press', 14])];
export const S = (...l) => l.map((x) => (Array.isArray(x) ? { kg: x[0], reps: x[1] } : { kg: x, reps: 8 })), ex = (name, ...l) => ({ name, sets: S(...l) });
export const show = (s) => (!s ? '(nada)' : `[${s.day_name}] ` + (s.exercises || []).map((e) => e.name + ' ' + (e.sets ? e.sets.map((x) => x.kg + (x.reps === 8 ? '' : 'x' + x.reps)).join('/') : e.min + ' min')).join(' · ') + (s.rpe ? ` · esfuerzo ${s.rpe}` : '') + (s.note ? ` · nota "${s.note}"` : ''));
export const A = '[Día A] Press 60/60/60 · Remo 50/50', EXTRA = ' · esfuerzo 8 · nota "cansado"';

// Termina en la app el día i de la rutina del coach con esos pesos (uno por serie, en orden; [kg, reps]; null: no la hizo). o: { ago: hace cuántos
// días, min: minutos de cinta, plan: cuál de sus rutinas, more: lo que se toca si ya había otro entreno ("aparte") }
export const CLOSE = `document.querySelectorAll('[id$=modal],.fv-modal').forEach(x=>x.style.display='none')`, ON = (ago) => `perfAddDays(todayStr(),-${ago || 0})`, type = `const type=(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))}`;
export const finish = async (l, i, kgs, o = {}) => {
    await l.t.eval(`${CLOSE};${o.plan === undefined ? '' : `state.activeRoutinePlanIdx=planIdxOfCustom(${o.plan});`}state.activeRoutineIdx=${i};state.routineDayPicked=true;state.routineSession={};switchTab('routines');renderRoutines()`);
    await l.t.eval(`{${type};${JSON.stringify(kgs)}.forEach((kg,n)=>{if(kg===null)return;const [a,z]=[...document.querySelectorAll('#view-routines .rt-set-row')][n].querySelectorAll('input');const [w,r]=[].concat(kg,8);type(a,w);type(z,r)});const rs=state.routineSession;rs.date=${ON(o.ago)};${o.min ? `rs.cardio={Cinta:{min:'${o.min}',km:'',sport:'running'}};` : ''}finishRoutineSession()}`);
    await l.t.tap(o.more || 'aparte');
};
// En Historial: abre un entreno, escribe (write: [número de campo, valor]), borra series (del: cuál ✖, una por una) y guarda; o lo elimina
export const open = (l, { ago, name = 'Día A' }) => l.t.eval(`${CLOSE};state.histLimit=99;state.histExpanded=state.sessions.find(x=>x.date===${ON(ago)}&&x.day==='${name}').id;switchTab('stats');renderStats();{const f=[...document.querySelectorAll('#view-stats .fold-btn')].find(x=>x.textContent.includes(t('stats_hist')));if(f.getAttribute('aria-expanded')!=='true')f.click();[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('stats_edit_btn')).click()}`);
export const fix = async (l, write, o = {}) => {
    await open(l, o); await l.t.eval(`{${type};${JSON.stringify(write)}.forEach(([n,v])=>type([...document.querySelectorAll('#view-stats input')][n],v));${JSON.stringify(o.del || [])}.forEach(n=>[...document.querySelectorAll('#view-stats button')].filter(x=>x.textContent==='✖')[n].click())}`);
    await l.t.eval(`[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('btn_save')).click()`);
};
export const erase = async (l, o = {}) => { await open(l, o); await l.t.eval(`[...document.querySelectorAll('#view-stats button')].find(x=>x.textContent.trim()===t('stats_del_btn')).click()`); await l.t.eval(`document.querySelector('.bm-confirm .btn-danger').click()`); await l.t.until('!state.editSessId'); };
// Una serie hecha en Libre, y sumada (o no) a lo de ese día
export const free = async (l, name, kg, reps, o = {}) => { await l.t.eval(`${CLOSE};switchTab('train');state.sessionDate=${ON(o.ago)};state.selEx='${name}';renderTrain();$('inp-kg').value='${kg}';$('inp-reps').value='${reps}';addSet();stopRestTimer();state.sessionDate=${ON(o.ago)};finishSession()`); await l.t.tap(o.more || 'Sumar'); };
// El cardio de la rutina: minutos, a qué fecha pasa, o borrarlo
export const cardio = async (l, ago, min, to) => { await l.t.eval(`${CLOSE};openCardioSheet(state.cardioSessions.find(x=>x.date===${ON(ago)}),'edit');{${type};const [m,d]=[...document.querySelectorAll('.fv-modal')].pop().querySelectorAll('input');${min ? `type(m,${min});` : ''}${to === undefined ? '' : `type(d,${ON(to)});`}}`); await l.t.tap(min || to !== undefined ? 'Guardar' : 'Borrar'); if (!min && to === undefined) { await l.t.eval(`document.querySelector('.bm-confirm .btn-danger').click()`); await sleep(50); } };
// Lo que dice la app en pantalla
export const listen = (l) => l.t.eval(`window.__said=[];{const f=flash;flash=(m,c)=>{__said.push(m);f(m,c)}};0`), said = (l, msg) => l.t.eval(`__said.filter(x=>x===${JSON.stringify(msg)}).length`), FIXED = 'Tu coach ya ve el entreno corregido', ERASED = 'Tu coach ya no ve ese entreno';
export const DAY_A = [60, 60, 60, 50, 50];
// Todo lo que había en la cola salió, o se intentó: nada depende de cuánto tarda
export const settle = (l) => l.t.eval(`await (async()=>{while(_coachSyncing)await new Promise(r=>setTimeout(r,20));await flushCoachOutbox()})()`);
// La app recién abierta, y ya preguntó sola todo lo que pregunta al abrir: si no, eso cae en el medio de la prueba
export const awake = async (l) => { await l.t.until('!!_opening'); await l.t.eval('await _opening'); await settle(l); };
export const starter = (b) => async (plan = PLAN, opts) => { const l = await makeStudent(b, plan, opts); await awake(l); return l; };
export const history = (l) => l.t.eval(`localStorage.getItem('bm-sessions')+localStorage.getItem('bm-cardio')`);
export const calm = async (l, ok) => ok('sin errores en la página', l.t.errors.length === 0, l.t.errors);
// Contesta en lugar del servidor. Llegó y se cortó la respuesta: el servidor lo guarda, y desde ahí no hay señal
export const isPost = (r) => r.method === 'POST' && r.url.endsWith('/sessions'), isErase = (r) => r.method === 'DELETE' && r.url.includes('/sessions/');
// Lo que se mandó, sin la versión que se había mirado (base_at)
export const bare = (b) => { const { base_at, ...d } = JSON.parse(b); return JSON.stringify(d); }, seenAt = (b) => JSON.parse(b).base_at;
// Las primeras n veces, algo pasa del otro lado justo antes de que llegue lo que se manda
export const meanwhile = (n, fn, is = isPost) => async (r) => { if (is(r) && n > 0) { n--; await fn(n); } return null; };
export const lostAnswer = (l, is = isPost) => { let lost = false; return async (r, u) => { if (is(r)) { await call(l.env, r.method, u.pathname + u.search, r.postData ? JSON.parse(r.postData) : undefined); lost = true; } return lost ? 'cut' : null; }; };
