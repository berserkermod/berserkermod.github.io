// BERSERKERMOD — capa de cálculo pura
// =====================================================================
// Funciones de negocio SIN dependencias del DOM, de `state`, ni de i18n:
// entran datos, salen números. Único punto de verdad de la matemática de la
// app, así se puede testear en Node (test/calc.test.mjs) y a la vez correr en
// el browser. Sin build step: este archivo se carga con <script src> y expone
// las funciones como globales (para que el código inline las use tal cual) y,
// en Node, vía module.exports.
//
// Si cambiás una fórmula acá, los tests la cubren y la app la usa sin duplicar.
// =====================================================================
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;        // Node / tests
    if (typeof window !== 'undefined') { Object.assign(window, api); window.BMCalc = api; } // browser
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // TDEE = Mifflin-St Jeor BMR × factor de actividad (según días de entrenamiento/semana).
    function calcTDEE(u) {
        if (!u) return 2000;
        var bmr = u.sex === 'M'
            ? (10 * u.weight + 6.25 * u.height - 5 * u.age + 5)
            : (10 * u.weight + 6.25 * u.height - 5 * u.age - 161);
        var factors = { 3: 1.375, 4: 1.55, 5: 1.725, 6: 1.9 };
        return Math.round(bmr * (factors[u.days] || 1.55));
    }

    // Mantenimiento que usa la app: el gasto ajustado con los datos reales del
    // usuario (ver adaptiveTDEE) si ya lo aceptó; si no, la fórmula.
    function maintenanceOf(u) {
        return u && u.tdeeAdaptive > 0 ? Math.round(u.tdeeAdaptive) : calcTDEE(u);
    }

    // Peso sobre el que se calcula la proteína. Con obesidad (IMC ≥ 30) se usa el peso
    // ajustado, como en las guías clínicas: el peso con IMC 25 más el 25 % del exceso. Con
    // el peso total, alguien de 120 kg y 1,75 m recibía 264 g; con el ajuste, 192 g, que
    // sigue por encima de la meseta de ~1,6 g/kg (Morton 2018; Wycherley 2012).
    function proteinWeight(u) {
        var w = Number(u && u.weight) || 0, hm = (Number(u && u.height) || 0) / 100;
        if (!(w > 0) || !(hm > 0)) return w;
        var ref = 25 * hm * hm;
        return w / (hm * hm) >= 30 ? ref + 0.25 * (w - ref) : w;
    }

    // TDEE + ajuste calórico por objetivo + split proteína/grasa/carbo.
    // Devuelve { tdee, adj, targetCals, protein, carbs, fat }.
    function calcMacros(u) {
        if (!u) return { tdee: 2000, adj: 0, targetCals: 2000, protein: 150, carbs: 200, fat: 70 };
        var tdee = maintenanceOf(u);
        var adj = { muscle: 400, fat_loss: -400, strength: 300, recomp: 0, endurance: 200 }[u.goal] || 0;
        var targetCals = Math.max(1200, tdee + adj);

        var proteinPerKg = { muscle: 2.0, fat_loss: 2.2, strength: 2.0, recomp: 2.2, endurance: 1.6 }[u.goal] || 2.0;
        var protein = Math.round(proteinWeight(u) * proteinPerKg);

        var fatPct = { muscle: 0.25, fat_loss: 0.20, strength: 0.30, recomp: 0.25, endurance: 0.25 }[u.goal] || 0.25;
        var fat = Math.max(40, Math.round((targetCals * fatPct) / 9));

        var carbCal = targetCals - (protein * 4) - (fat * 9);
        var carbs = Math.max(50, Math.round(carbCal / 4));

        return { tdee: tdee, adj: adj, targetCals: targetCals, protein: protein, carbs: carbs, fat: fat };
    }

    // Muestra una porción en su unidad natural: contables (huevos) por unidad,
    // líquidos en ml, el resto en gramos. Los macros se calculan siempre desde
    // gramos — esto solo cambia cómo se lee la porción.
    // lang ('es'|'en'|'pt', opcional) elige labelEn/labelPt de la unidad si
    // existen; sin lang o sin traducción cae al label base (español).
    function formatPortion(grams, unit, lang) {
        if (unit && unit.kind === 'count') {
            var n = Math.max(1, Math.round(grams / (unit.g || 50)));
            var one = unit.label, many = unit.labelP;
            if (lang === 'en') { one = unit.labelEn || one; many = unit.labelPEn || many; }
            else if (lang === 'pt') { one = unit.labelPt || one; many = unit.labelPPt || many; }
            var lbl = n === 1 ? (one || 'u') : (many || one || 'u');
            return n + ' ' + lbl;
        }
        if (unit && unit.kind === 'ml') {
            return Math.round(grams / (unit.density || 1)) + ' ml';
        }
        return Math.round(grams) + ' g';
    }

    // Balance energético diario: neto = consumido − quemado (cardio), clasificado
    // contra el mantenimiento (TDEE) y contra lo que pide el objetivo. BAND evita
    // el parpadeo cerca de la línea de mantenimiento.
    // maint (opcional): mantenimiento a usar. Con el gasto real del ajuste semanal, la app
    // pasa ese gasto MENOS el cardio promedio que ya trae adentro: si no, el cardio de hoy
    // se contaría dos veces (una en el gasto real y otra acá).
    function calcDailyBalance(u, consumed, burned, maint) {
        var maintenance = maint > 0 ? Math.round(maint) : maintenanceOf(u);
        var net = Math.round(consumed - burned);
        var diff = net - maintenance;
        var BAND = 100;
        var status = diff > BAND ? 'surplus' : (diff < -BAND ? 'deficit' : 'maintenance');
        var adj = { muscle: 400, fat_loss: -400, strength: 300, recomp: 0, endurance: 200 }[u.goal] || 0;
        var goalWants = adj > 100 ? 'surplus' : (adj < -100 ? 'deficit' : 'maintenance');
        var aligned = status === goalWants;
        return {
            maintenance: maintenance, consumed: Math.round(consumed), burned: Math.round(burned),
            net: net, diff: diff, status: status, goalWants: goalWants, aligned: aligned
        };
    }

    // 1RM estimado (fórmula de Epley). Con 1 rep el 1RM es el peso mismo.
    function calc1RM(w, r) { return r === 1 ? w : Math.round(w * (1 + r / 30)); }

    // kcal de cardio = (MET × factor_intensidad − 1) × peso(kg) × horas. Se resta 1 MET,
    // el gasto en reposo, que ya está dentro del mantenimiento: si no, se cuenta dos veces.
    // Es lo que los relojes llaman "calorías activas". (Compendium of Physical Activities.)
    function cardioKcal(met, intensity, weightKg, seconds) {
        var net = Math.max(0, (met || 0) * (intensity || 1) - 1);
        return Math.round(net * (weightKg || 0) * ((seconds || 0) / 3600));
    }

    // Gasto ESTIMADO de una sesión de pesas, solo informativo: no se suma al balance porque
    // el mantenimiento ya incluye el entrenamiento (factor de actividad por días de gimnasio).
    // Compendio de Actividades Físicas 2024: pesas de 3,5 MET (moderado, 02054) a 6 MET
    // (vigoroso, 02050). Se resta 1 MET de reposo como en el cardio y se informa el punto
    // medio (3,75 MET netos) con su rango (2,5-5). kcal = MET × kg × horas, de a 10.
    function strengthKcal(minutes, weightKg) {
        var hours = (Number(minutes) || 0) / 60, kg = Number(weightKg) || 0;
        if (!(hours > 0) || !(kg > 0)) return null;
        var r10 = function (x) { return Math.round(x / 10) * 10; };
        return { kcal: r10(3.75 * kg * hours), low: r10(2.5 * kg * hours), high: r10(5 * kg * hours) };
    }

    // Minutos de un entreno: del comienzo a la última serie anotada (`at`), aunque se termine horas
    // después. 0 = no se sabe: ninguna serie tiene la hora, o se cargó todo junto.
    function workedMinutes(start, sets) {
        var end = 0;
        (sets || []).forEach(function (s) { if (s && s.at > end) end = s.at; });
        return start > 0 && end > start ? Math.round((end - start) / 60000) : 0;
    }

    // Discos por lado para armar `total` con una barra de `bar`, usando los discos
    // disponibles de mayor a menor. Devuelve { perSide: [25, 10, 2.5], rest } donde
    // rest es lo que no se pudo armar con esos discos (0 si cierra justo).
    function platesPerSide(total, bar, plates) {
        var r = function (x) { return Math.round(x * 1000) / 1000; };
        var left = r((total - bar) / 2);
        if (!(left > 0)) return { perSide: [], rest: 0 };
        var out = [];
        plates.slice().sort(function (a, b) { return b - a; }).forEach(function (p) {
            while (left + 1e-9 >= p) { out.push(p); left = r(left - p); }
        });
        return { perSide: out, rest: r(left * 2) };
    }

    // Series de aproximación hasta el peso de trabajo: barra sola (si hay barra) y
    // escalones al 40/60/80 % redondeados a `step`, sin repetir pesos ni llegar al
    // de trabajo. Con poco peso quedan menos escalones (o ninguno).
    function warmupSets(work, opts) {
        opts = opts || {};
        var bar = opts.bar || 0, step = opts.step || 2.5;
        var out = [];
        if (!(work > 0)) return out;
        if (bar > 0 && work > bar) out.push({ kg: bar, reps: 10 });
        [[0.4, 8], [0.6, 5], [0.8, 3]].forEach(function (s) {
            var kg = Math.round(work * s[0] / step) * step;
            var prev = out.length ? out[out.length - 1].kg : 0;
            if (kg <= Math.max(prev, bar) || kg >= work) return;
            out.push({ kg: kg, reps: s[1] });
        });
        return out;
    }

    // ── Carga sugerida (auditoría de progresión, nov 2026) ─────────────────
    // Tipo de equipo según el nombre: decide de a cuánto se puede subir. El orden importa:
    // "Press Banca Mancuernas" es de mancuernas aunque diga "press banca", "Hack Squat" es una
    // máquina de discos aunque diga "squat" y "Crunch en Polea" es de polea.
    var GEAR_RULES = [
        ['machine', /m[áa]quina|machine|polea|cable|pec deck|jal[óo]n|pulldown|pushdown|face pull|cruces|crossover|extensi[óo]n (de )?cu[áa]driceps|leg extension|curl femoral|leg curl|abductor|aductor|pantorrilla|gemelo|calf/],
        ['plates', /prensa|leg press|hack|smith|t-?bar|landmine/],
        ['dumbbell', /mancuerna|dumbbell|martillo|hammer|arnold|zancada|lunge|b[úu]lgara|goblet|kettlebell|elevaci[óo]n(es)? lateral|lateral raise|elevaci[óo]n(es)? posterior|rear delt|concentrad/],
        ['bodyweight', /dominada|pull-?up|chin-?up|fondos|\bdips?\b|flexi[óo]n|push-?up|plancha|plank|dead bug|dragon flag|elevaci[óo]n de (piernas|rodillas)|leg raise|ab wheel|rueda abdominal|russian twist|burpee|crunch/],
        ['barbell', /barra|barbell|sentadilla|squat|peso muerto|deadlift|press banca|press plano|bench|press militar|overhead press|hip thrust|good morning|press franc[ée]s|skull|\bez\b/]
    ];
    function exerciseGear(name) {
        var n = String(name || '').toLowerCase();
        for (var i = 0; i < GEAR_RULES.length; i++) if (GEAR_RULES[i][1].test(n)) return GEAR_RULES[i][0];
        return 'other';
    }
    function r2(x) { return Math.round(x * 100) / 100; }

    // Peso de trabajo: el que más se repite (empate → el más pesado). Si son todos distintos,
    // el más pesado, salvo que se despegue más de 1,5 veces del siguiente (error de tipeo:
    // 600 entre series de 60). Así no mandan una serie de calentamiento anotada ni un tipeo.
    function workingWeight(sets) {
        var count = {}, list = [];
        (sets || []).forEach(function (s) {
            var kg = Number(s && s.kg) || 0, reps = Number(s && s.reps) || 0;
            if (kg > 0 && reps > 0) { if (!count[kg]) list.push(kg); count[kg] = (count[kg] || 0) + 1; }
        });
        if (!list.length) return 0;
        var best = 0, bestN = 0;
        list.forEach(function (kg) { var n = count[kg]; if (n > bestN || (n === bestN && kg > best)) { best = kg; bestN = n; } });
        if (bestN > 1) return best;
        list.sort(function (a, b) { return b - a; });
        return list.length > 1 && list[0] > list[1] * 1.5 ? list[1] : list[0];
    }

    // Última vez que hizo el ejercicio (sesiones de la más nueva a la más vieja). Con `day`,
    // la última vez en ese día del plan: el día pesado y el liviano del mismo ejercicio no se
    // mezclan. Si nunca lo hizo ese día, devuelve la última vez con `otherDay: true`.
    function lastExerciseEntry(sessions, name, day) {
        var any = null, list = sessions || [];
        for (var i = 0; i < list.length; i++) {
            var s = list[i], exs = (s && s.exercises) || [];
            for (var j = 0; j < exs.length; j++) {
                var e = exs[j];
                if ((e.exercise || e.name) !== name || !e.sets || !e.sets.length) continue;
                var hit = { sets: e.sets, date: s.date, day: s.day };
                if (!day || s.day === day) return hit;
                if (!any) { any = hit; any.otherDay = true; }
            }
        }
        return any;
    }

    // Escalón de las mancuernas del gimnasio, deducido de lo que anotó: 2,5 si usa 12,5 /
    // 17,5 / 22,5…; 2 si usa 12 / 14 / 16…; sin datos, 2.
    function dumbbellGrid(sessions) {
        var c2 = 0, c25 = 0;
        (sessions || []).slice(0, 120).forEach(function (s) {
            ((s && s.exercises) || []).forEach(function (e) {
                if (exerciseGear(e.exercise || e.name) !== 'dumbbell') return;
                (e.sets || []).forEach(function (x) {
                    var kg = Number(x && x.kg) || 0;
                    if (kg < 10) return;
                    var m2 = Math.abs(kg / 2 - Math.round(kg / 2)) < 1e-6, m25 = Math.abs(kg / 2.5 - Math.round(kg / 2.5)) < 1e-6;
                    if (m25 && !m2) c25++; else if (m2 && !m25) c2++;
                });
            });
        });
        return c25 > c2 ? 2.5 : 2;
    }

    // El salto más chico entre los pesos que ya usó en ese ejercicio (placas de una máquina:
    // 40 → 45 dice 5). 0 si no hay al menos dos pesos distintos o el salto es raro.
    function seenStep(sessions, name, unit) {
        var vals = {};
        (sessions || []).slice(0, 120).forEach(function (s) {
            ((s && s.exercises) || []).forEach(function (e) {
                if ((e.exercise || e.name) !== name) return;
                (e.sets || []).forEach(function (x) { var kg = Number(x && x.kg) || 0; if (kg > 0) vals[kg] = 1; });
            });
        });
        var list = Object.keys(vals).map(Number).sort(function (a, b) { return a - b; }), d = 0;
        for (var i = 1; i < list.length; i++) { var g = r2(list[i] - list[i - 1]); if (g > 0 && (!d || g < d)) d = g; }
        var lo = unit === 'lbs' ? 2 : 1, hi = unit === 'lbs' ? 20 : 10;
        return d >= lo && d <= hi ? d : 0;
    }

    // De a cuánto se puede subir (en la unidad de la app). Barra y discos: el disco más
    // chico de cada lado (1,25 → 2,5 en total). Mancuernas: de a 1 kg hasta 10 y después
    // el escalón del gimnasio. Máquinas y el resto: el salto que ya usó, o uno típico.
    function loadStep(gear, kg, unit, opts) {
        var lb = unit === 'lbs', o = opts || {};
        if (gear === 'barbell' || gear === 'plates' || gear === 'bodyweight') return lb ? 5 : 2.5;
        if (gear === 'dumbbell') {
            if (lb) return 5;
            if (kg < 10) return 1;
            // El peso que usa dice el escalón de su gimnasio: 26 → de a 2, 27,5 → de a 2,5,
            // 17 → de a 1. Solo si encaja en los dos (10, 20, 30) manda lo que anotó en general.
            var on2 = Math.abs(kg / 2 - Math.round(kg / 2)) < 1e-6, on25 = Math.abs(kg / 2.5 - Math.round(kg / 2.5)) < 1e-6;
            if (on2 && !on25) return 2;
            if (on25 && !on2) return 2.5;
            if (!on2 && !on25) return 1;
            return o.dbGrid || 2;
        }
        if (o.seenStep) return o.seenStep;
        return gear === 'machine' ? (lb ? 10 : 5) : (lb ? 5 : 2.5);
    }
    // Siguiente peso que existe: las mancuernas van a la próxima del escalón (22 → 24);
    // lo demás suma el escalón al peso que viene usando (respeta su propia grilla).
    function stepUp(kg, step, gear) {
        if (gear === 'dumbbell') {
            // Un peso que quedó fuera de la grilla (11 kg pasados a 24,5 lb) es la mancuerna de
            // al lado (25): la siguiente de verdad es la otra (30), no medio kilo más.
            var up = Math.floor(kg / step + 1e-9) * step + step;
            if (up - kg < step / 2 - 1e-9) up += step;
            return r2(up);
        }
        return r2(kg + step);
    }
    function stepDown(kg, step, gear) {
        if (gear === 'dumbbell') {
            var dn = Math.ceil(kg / step - 1e-9) * step - step;
            if (kg - dn < step / 2 - 1e-9) dn -= step;
            return r2(dn);
        }
        return r2(kg - step);
    }
    // El peso que existe más cerca por debajo de `target`, partiendo de `from`.
    function floorTo(target, from, step, gear) {
        if (gear === 'dumbbell') return r2(Math.floor(target / step + 1e-9) * step);
        return r2(from - Math.ceil((from - target) / step - 1e-9) * step);
    }

    // Carga sugerida para hoy (doble progresión). ex = { name, reps: '8-10', kind }.
    // opts = { today, unit, day, dbGrid }. Devuelve null o { kind, kg, inc, targetReps, weeks, addKg }:
    //   first   — nunca lo hizo: elegir el peso por las reps en reserva
    //   up      — completó el tope del rango en todas las series de trabajo: subir un escalón
    //   extend  — el escalón es > 10 % del peso: primero 2 reps más (regla "2 por 2")
    //   same    — repetir el peso y completar el rango
    //   down    — quedó debajo del rango en todas las series: bajar un escalón
    //   restart — más de 28 días sin hacerlo: volver con ~90 % (en peso que existe)
    //   bw      — con su peso: progresar en reps; addKg cuando ya puede sumar lastre
    function nextLoad(sessions, ex, opts) {
        var o = opts || {};
        if (!ex || ex.kind === 'cardio') return null;
        var rs = String(ex.reps || '').trim();
        if (!/^\d+(-\d+)?$/.test(rs)) return null;   // "30-45s", "10/lado", "al fallo": no
        var parts = rs.split('-'), top = parseInt(parts[parts.length - 1], 10);
        if (!top) return null;
        var bottom = parts.length > 1 ? parseInt(parts[0], 10) : Math.max(1, top - 2);
        var unit = o.unit === 'lbs' ? 'lbs' : 'kg', gear = exerciseGear(ex.name);
        var last = lastExerciseEntry(sessions, ex.name, o.day);
        if (!last) return { kind: 'first', kg: 0, targetReps: top, gear: gear };
        if (last.otherDay) return null;   // solo lo hizo otro día del plan, con otro rango
        var reps = function (s) { return parseInt(s && s.reps, 10) || 0; };
        var w = workingWeight(last.sets);
        var work = last.sets.filter(function (s) { return reps(s) > 0 && (!(w > 0) || (Number(s.kg) || 0) >= w - 1e-9); });
        if (!work.length) return null;
        var rr = work.map(reps), minR = Math.min.apply(null, rr);
        if (!(w > 0)) {   // con su peso
            if (minR >= top + 2) return { kind: 'bw', kg: 0, targetReps: top + 2, addKg: unit === 'lbs' ? 5 : 2.5, gear: gear };
            if (minR >= top) return { kind: 'bw', kg: 0, targetReps: top + 2, gear: gear };
            return { kind: 'bw', kg: 0, targetReps: rr.every(function (r) { return r < bottom; }) ? bottom : top, gear: gear };
        }
        var step = loadStep(gear, w, unit, { dbGrid: o.dbGrid, seenStep: seenStep(sessions, ex.name, unit) });
        var days = o.today && last.date ? dayNum(o.today) - dayNum(last.date) : 0;
        if (days > 28) {
            var back = floorTo(w * 0.9, w, step, gear);
            if (back > 0 && back < w) return { kind: 'restart', kg: back, weeks: Math.round(days / 7), gear: gear };
        }
        if (rr.every(function (r) { return r < bottom; })) {
            var dn = stepDown(w, step, gear);
            if (dn > 0) return { kind: 'down', kg: dn, targetReps: bottom, inc: r2(dn - w), gear: gear };
            return { kind: 'same', kg: w, targetReps: top, gear: gear };
        }
        if (minR >= top) {
            var up = stepUp(w, step, gear), inc = r2(up - w), ext = top + 2;
            // Con lastre el salto se mide contra el peso del cuerpo + lastre: no se estira el rango.
            if (gear !== 'bodyweight' && inc / w > 0.10 && minR < ext) return { kind: 'extend', kg: w, targetReps: ext, gear: gear };
            return { kind: 'up', kg: up, inc: inc, gear: gear };
        }
        return { kind: 'same', kg: w, targetReps: top, gear: gear };
    }

    // Empujón tras un estancamiento (se mantiene desde la auditoría del 3-nov): subir ~pct,
    // pero a un peso que exista. Devuelve { newKg, pct } con el % real.
    function pushLoad(w, pct, gear, unit, opts) {
        var step = loadStep(gear, w, unit, opts), target = w * (1 + pct);
        var kg = stepUp(w, step, gear), guard = 0;
        while (stepUp(kg, step, gear) - step / 2 <= target && guard++ < 20) kg = stepUp(kg, step, gear);
        return { newKg: kg, pct: Math.round((kg - w) / w * 100) };
    }

    // Campos con decimales: se puede escribir coma o punto, sin importar el idioma del teléfono.
    // decimalText: lo que queda escrito (dígitos y un solo separador, el que se usó).
    // Si vienen los dos ("1.250,5"), el último es el decimal y los otros se sacan.
    function decimalText(raw) {
        var s = String(raw == null ? '' : raw).replace(/[^\d.,]/g, '');
        var dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
        var at = dot >= 0 && comma >= 0 ? Math.max(dot, comma) : s.search(/[.,]/);
        return s.split('').filter(function (ch, k) { return k === at || (ch !== '.' && ch !== ','); }).join('');
    }
    // decimalValue: el mismo número con punto, como lo guarda la app ("72,5" → "72.5"; "72," → "72").
    function decimalValue(raw) {
        var s = decimalText(raw).replace(',', '.').replace(/\.$/, '');
        return s.charAt(0) === '.' ? '0' + s : s;
    }

    // Montos y calorías: ahí un punto o una coma seguidos de exactamente 3 cifras separan miles
    // ("15.000" = 15000, "15.000,50" = 15000.5). Los pesos, los km y las medidas van con decimalValue.
    function amountValue(raw) {
        return decimalValue(String(raw == null ? '' : raw).replace(/[^\d.,]/g, '').replace(/[.,](?=\d{3}(?!\d))/g, ''));
    }

    // ── Estadísticas: semanas para promediar ───────────────────────────
    // Las del período, pero si la historia empezó después, solo desde la primera actividad:
    // con 10 semanas de uso, "anual" no divide por 52 (daba 4,6 series por semana en vez de 18).
    // Mínimo 1 semana. firstDate y today en 'AAAA-MM-DD'.
    function effectiveWeeks(periodDays, firstDate, today) {
        var days = periodDays;
        if (firstDate && today) days = Math.min(periodDays, dayNum(today) - dayNum(firstDate) + 1);
        return Math.max(1, days / 7);
    }

    // ── Unidad de las cargas (kg / lb) ─────────────────────────────────
    // Pasar un peso de una unidad a la otra: libras de a 0,5 y kilos de a 0,25.
    function convertLoad(v, from, to) {
        var n = Number(v) || 0;
        if (!(n > 0) || from === to) return n;
        return to === 'lbs' ? Math.round(n * 2.20462 * 2) / 2 : Math.round(n / 2.20462 * 4) / 4;
    }
    // Convierte en el lugar todas las series del historial. Cada serie recuerda el valor y la
    // unidad con que se anotó (orig / origUnit): ir y volver devuelve el número exacto, sin
    // correrse por el redondeo. Si la serie se editó después, el valor editado pasa a ser el
    // original. Devuelve cuántas series cambió.
    function convertSessionsUnit(sessions, from, to) {
        var n = 0;
        if (from === to) return 0;
        (sessions || []).forEach(function (s) {
            ((s && s.exercises) || []).forEach(function (e) {
                (e.sets || []).forEach(function (st) {
                    if (!st) return;
                    var kg = Number(st.kg) || 0;
                    if (st.orig != null && st.origUnit) {
                        var expect = st.origUnit === from ? Number(st.orig) : convertLoad(st.orig, st.origUnit, from);
                        if (Math.abs(expect - kg) > 0.01) { st.orig = kg; st.origUnit = from; }
                    } else { st.orig = kg; st.origUnit = from; }
                    var next = st.origUnit === to ? Number(st.orig) : convertLoad(st.orig, st.origUnit, to);
                    if (next !== kg) n++;
                    st.kg = next;
                    if (st.unit) st.unit = to;
                });
            });
        });
        return n;
    }

    // ── Pesos que perdieron la coma (auditoría dic 2026, A-13) ─────────
    // Hasta la 2-59, en un teléfono con punto decimal, Chrome descartaba la coma: 72,5 quedó 725.
    // Peso como se escribió: si la app se pasó a libras, `kg` está convertido y vale el original.
    function typedLoad(st, unit) {
        var kg = Number(st && st.kg) || 0, from = st && st.orig != null && st.origUnit;
        if (from && Math.abs(convertLoad(st.orig, from, unit) - kg) <= 0.01) return { kg: Number(st.orig), unit: from };
        return { kg: kg, unit: unit };
    }
    // Corrige un peso en la unidad en que se escribió, con su original: si quedara el viejo, el
    // error volvería al pasar de libras a kg.
    function setTypedLoad(st, v, from, unit) {
        st.kg = convertLoad(v, from, unit);
        if (st.orig != null || from !== unit) { st.orig = v; st.origUnit = from; }
    }
    // Más que esto (kg) no es creíble en cada tipo de equipo.
    var COMMA_MAX = { barbell: 300, plates: 450, dumbbell: 70, machine: 250, bodyweight: 120, other: 250 };
    // Qué pudo ser antes de perder la coma: 725 → 72,5 · 7250 → 72,5 · 1025 → 102,5 o 10,25 · 600 → nada.
    function commaOptions(v) {
        if (v !== Math.round(v) || v < 15) return [];
        var out = v % 10 ? [v / 10] : [];
        if (v % 25 === 0 && v % 100 && v >= (v % 10 ? 100 : 1000)) out.push(v / 100);
        return out;
    }
    // Series que pueden haber perdido la coma. No cambia nada: solo las señala, con el peso que
    // propone (`maybe`), para que decida quien las anotó. Son dos señales: pasa lo creíble para ese
    // equipo, o con la coma puesta se parece a lo que usa en ese ejercicio y sin ella no.
    // sessions: de la más nueva a la más vieja. unit: la de la app. until: hasta qué id mirar.
    // ok: lo que ya confirmó ('ejercicio|peso|unidad'). fixed: lo que ya corrigió ({exercise, kg, unit, maybe}).
    function commaSuspects(sessions, opts) {
        var o = opts || {}, unit = o.unit === 'lbs' ? 'lbs' : 'kg', ok = o.ok || [], byEx = Object.create(null), out = [];
        (sessions || []).forEach(function (s, si) {
            ((s && s.exercises) || []).forEach(function (e, ei) {
                var name = e && (e.exercise || e.name), day = [];
                if (!name) return;
                (e.sets || []).forEach(function (st, ti) {
                    var w = typedLoad(st, unit), k = w.unit === 'lbs' ? 1 / 2.20462 : 1;
                    if (!(w.kg > 0)) return;
                    var sure = ok.indexOf(name + '|' + w.kg + '|' + w.unit) >= 0, skip = sure || (o.until && s.id > o.until);
                    day.push({ exercise: name, kg: w.kg, unit: w.unit, id: s.id, date: s.date, si: si, ei: ei, ti: ti,
                        k: k, n: w.kg * k, reps: Number(st.reps) || 1, sure: sure, skip: skip, opts: skip ? [] : commaOptions(w.kg) });
                });
                if (day.length) (byEx[name] = byEx[name] || []).push(day);
            });
        });
        Object.keys(byEx).forEach(function (name) {
            out = out.concat(commaInExercise(name, byEx[name], (o.fixed || []).filter(function (f) { return f && f.exercise === name && f.kg > 0; })));
        });
        return out.sort(function (a, b) { return a.si - b.si || a.ei - b.ei || a.ti - b.ti; }).map(function (x) {
            return { exercise: x.exercise, kg: x.kg, unit: x.unit, maybe: x.maybe, id: x.id, date: x.date, si: x.si, ei: x.ei, ti: x.ti };
        });
    }
    // Lo mismo para un ejercicio. days: sus series, una lista por sesión. En kg: n, el peso anotado.
    // seeds: pesos que ya se sabe que perdieron la coma.
    function commaInExercise(name, days, seeds) {
        var list = [].concat.apply([], days), todo = list.filter(function (x) { return x.opts.length; }), found = [];
        if (!todo.length && !seeds.length) return found;
        var gear = exerciseGear(name), max = COMMA_MAX[gear], bar = gear === 'barbell' || gear === 'plates', EPS = 1e-6;
        var now = function (x) { return x.maybe ? x.maybe * x.k : x.n; };
        // Creíble: no pasa el tope y no termina en 5, como los que pierden la coma
        var sound = function (x) { return x.sure || !!x.maybe || (x.n <= max && !(x.opts.length && x.kg % 5 === 0)); };
        var works, climbed, seen;
        // Los 9 pesos de trabajo más cercanos en el tiempo, distintos del que se mira
        var nearest = function (x, test) {
            var l = [], i = x.day, j = i + 1;
            while (l.length < 9 && (i >= 0 || j < works.length)) {
                var y = j >= works.length || (i >= 0 && x.si - works[i].si <= works[j].si - x.si) ? works[i--] : works[j++];
                if (test(y) && Math.abs(y.n - x.n) > EPS) l.push(y.n);
            }
            return l.sort(function (a, b) { return a - b; });
        };
        var look = function (x) {
            var near = nearest(x, function (y) { return y.sound; });
            if (!near.length) near = nearest(x, function (y) { return y.n <= max; });
            var ref = near[near.length >> 1] || 0, v = x.opts[0], v2 = x.opts[1];
            var far = function (w) { return Math.abs(Math.log(w * x.k / ref)); };
            if (v2 && (ref ? far(v2) < far(v) : v * x.k > max)) v = v2;
            var n = v * x.k;
            if (x.n > max && n <= max) {
                // Pasa el tope, pero si ya usó un peso creíble cercano es que llegó de verdad
                if (climbed[x.n] === undefined) climbed[x.n] = list.some(function (y) { return !y.maybe && y.n <= max && y.n >= x.n / 4 && Math.abs(y.n - x.n) > EPS && !(commaOptions(y.kg).length && y.kg % 5 === 0); });
                if (!climbed[x.n]) return v;
            }
            if (!ref || n < 0.6 * ref || n > 3 * ref) return 0;
            // Con barra o discos tiene que ser una carga que se pueda armar, y no menos que la barra
            var plate = v / (x.unit === 'lbs' ? 2.5 : 1.25);
            return !bar || (Math.abs(plate - Math.round(plate)) < EPS && n >= Math.min(20, near[0]) - 0.5) ? v : 0;
        };
        days.forEach(function (d, i) { d.forEach(function (x) { x.day = i; }); });
        for (var again = true; again;) {   // lo que se encuentra sirve de referencia para el resto
            again = false; climbed = {}; seen = {};
            // Peso de trabajo de cada sesión (no el calentamiento), con lo que ya se encontró corregido
            works = days.map(function (d) {
                var n = workingWeight(d.map(function (x) { return { kg: now(x), reps: x.reps }; }));
                return { si: d[0].si, n: n, sound: sound(d.filter(function (x) { return now(x) === n; })[0] || d[0]) };
            });
            todo = todo.filter(function (x) { return !x.maybe; });
            todo.map(function (x) {
                var key = x.day + '|' + x.kg + '|' + x.unit;
                return seen[key] === undefined ? (seen[key] = look(x)) : seen[key];
            }).forEach(function (v, i) {
                if (!v) return;
                var x = todo[i]; x.maybe = v; found.push(x); again = true;
                if (!seeds.some(function (y) { return y.kg === x.kg && y.unit === x.unit; })) seeds.push(x);
            });
            // Lo que la app sugirió a partir de un peso sin coma (725 → 727,5) también está mal
            if (seeds.length) list.forEach(function (x) {
                if (x.maybe || x.skip) return;
                var from = seeds.filter(function (y) { return y.unit === x.unit && Math.abs(x.kg / y.kg - 1) <= 0.15; })[0];
                if (from) { x.maybe = Math.round(x.kg * from.maybe / from.kg / 2.5) * 2.5 || from.maybe; found.push(x); again = true; }
            });
        }
        return found;
    }

    // ── Código de barras (auditoría de etiqueta y código, nov 2026) ───────
    // Dígito verificador de los códigos de alimentos (EAN-13, EAN-8, UPC-A, GTIN-14 y UPC-E).
    // Si la cámara lee mal un número, el dígito no cierra: se sigue escaneando en vez de
    // traer otro producto.
    function gtinOk(d) {
        var s = 0;
        for (var i = 0; i < d.length - 1; i++) { var x = +d[d.length - 2 - i]; s += i % 2 === 0 ? x * 3 : x; }
        return (10 - s % 10) % 10 === +d[d.length - 1];
    }
    function upcEtoA(e) {   // UPC-E de 8 dígitos → UPC-A de 12 (el verificador es el del UPC-A)
        var ns = e[0], d = e.slice(1, 7), c = e[7], x = d[5], m;
        if ('012'.indexOf(x) >= 0) m = d.slice(0, 2) + x + '0000' + d.slice(2, 5);
        else if (x === '3') m = d.slice(0, 3) + '00000' + d.slice(3, 5);
        else if (x === '4') m = d.slice(0, 4) + '00000' + d[4];
        else m = d.slice(0, 5) + '0000' + x;
        return ns + m + c;
    }
    function validBarcode(code) {
        var d = String(code == null ? '' : code).trim();
        if (!/^\d+$/.test(d)) return false;
        if (d.length === 12 || d.length === 13 || d.length === 14) return gtinOk(d);
        if (d.length === 8) return gtinOk(d) || ((d[0] === '0' || d[0] === '1') && gtinOk(upcEtoA(d)));
        return false;
    }

    // Producto de Open Food Facts → alimento de la app (por 100 g). Si solo trae kJ se pasa a
    // kcal; si faltan las kcal o algún macro, complete = false (no se carga en 0: se pide la
    // foto de la tabla). El nombre va en el idioma de la app si está, con la marca adelante.
    function offToFood(p, lang) {
        if (!p || typeof p !== 'object') return null;
        var n = p.nutriments || {};
        var num = function (v) { var x = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) && x >= 0 ? x : null; };
        var kcal = num(n['energy-kcal_100g']);
        if (kcal == null) { var kj = num(n['energy-kj_100g']); if (kj == null) kj = num(n.energy_100g); if (kj != null) kcal = kj / 4.184; }
        var pr = num(n.proteins_100g), ca = num(n.carbohydrates_100g), fa = num(n.fat_100g);
        var nm = String((lang && p['product_name_' + lang]) || p.product_name || p.product_name_es || p.product_name_en || p.product_name_pt || p.abbreviated_product_name || '').trim();
        var brand = String(p.brands || '').split(',')[0].trim();
        var name = brand && nm && nm.toLowerCase().indexOf(brand.toLowerCase()) < 0 ? brand + ' — ' + nm : (nm || brand);
        var complete = kcal != null && pr != null && ca != null && fa != null && kcal <= 950 && pr + ca + fa <= 105;
        var sq = num(p.serving_quantity);
        var ml = String(p.product_quantity_unit || '').toLowerCase() === 'ml' || /\d\s*(ml|cl|l)\b/i.test(String(p.quantity || ''));
        var r1 = function (x) { return Math.round(x * 10) / 10; };
        return {
            name: name.slice(0, 80), complete: complete,
            kcal: complete ? Math.round(kcal) : null, protein: complete ? r1(pr) : null, carbs: complete ? r1(ca) : null, fat: complete ? r1(fa) : null,
            portion_g: sq > 0 && sq <= 2000 ? Math.round(sq) : null, ml: ml
        };
    }

    // ── Peso corporal y gasto real ──────────────────────────────────────
    var DAY_MS = 86400000;
    function dayNum(iso) { return Math.round(Date.parse(iso + 'T12:00:00Z') / DAY_MS); }

    // ── Períodos ("Semanal", "en los últimos 30 días") ─────────────────
    // Van por día de calendario: dan lo mismo a cualquier hora, y no los corre un país que cambia la hora.
    // Cuántos días pasaron desde esa fecha: 0 es hoy, 1 es ayer.
    function daysAgo(date, today) { return dayNum(today) - dayNum(date); }
    // ¿Entra en los últimos n días, contando hoy? Con 7: hoy y los 6 anteriores. Una fecha de mañana (al volver de un viaje) entra.
    function inLastDays(date, n, today) { return daysAgo(date, today) < n; }

    // Peso de tendencia: media móvil exponencial del 10 % por día (la del Hacker's
    // Diet). Filtra el ruido de agua y sal; si faltan días, se acerca al dato nuevo
    // como si esos días hubieran pasado. Entrada [{date, kg}] en cualquier orden.
    function weightTrend(entries) {
        var list = (entries || []).filter(function (e) { return e && e.date && e.kg > 0; })
            .slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        var out = [], trend = null, prev = null;
        list.forEach(function (e) {
            if (trend === null) trend = e.kg;
            else {
                var gap = Math.max(1, dayNum(e.date) - dayNum(prev));
                trend = trend + (1 - Math.pow(0.9, gap)) * (e.kg - trend);
            }
            prev = e.date;
            out.push({ date: e.date, kg: e.kg, trend: Math.round(trend * 100) / 100 });
        });
        return out;
    }

    // Gasto real estimado a partir de lo que comiste y cómo se movió tu peso:
    // gasto = ingesta media − cambio de peso × 7700 kcal/kg ÷ días (como MacroFactor).
    // Usa los últimos `window` días sin contar hoy (que todavía no terminó).
    // Pide datos suficientes; con pocos días registrados confía más en la fórmula,
    // y nunca se aleja más de ±25 % de ella (un registro incompleto no lo dispara).
    // opts: { weights:[{date,kg}], intakes:[{date,kcal}], formula, today:'YYYY-MM-DD', window }
    // Devuelve null si faltan datos, o { tdee, raw, avgIntake, change, days, loggedDays }.
    function adaptiveTDEE(opts) {
        var o = opts || {}, win = o.window || 21, formula = o.formula || 0;
        if (!o.today || !(formula > 0)) return null;
        var end = dayNum(o.today), start = end - win;
        var inWin = function (d) { var n = dayNum(d); return n >= start && n < end; };
        // Días con comida registrada en serio (con menos de 800 kcal seguro faltó anotar).
        var logged = (o.intakes || []).filter(function (x) { return x && x.date && inWin(x.date) && x.kcal >= 800; });
        var trend = weightTrend(o.weights).filter(function (t) { return inWin(t.date); });
        if (logged.length < 10 || trend.length < 4) return null;
        var days = dayNum(trend[trend.length - 1].date) - dayNum(trend[0].date);
        if (days < 10) return null;
        var avgIntake = logged.reduce(function (a, x) { return a + x.kcal; }, 0) / logged.length;
        var change = trend[trend.length - 1].trend - trend[0].trend;
        var raw = avgIntake - change * 7700 / days;
        var confidence = Math.min(1, logged.length / win);
        var est = formula + (raw - formula) * confidence;
        est = Math.max(formula * 0.75, Math.min(formula * 1.25, est));
        return {
            tdee: Math.round(est / 10) * 10, raw: Math.round(raw), avgIntake: Math.round(avgIntake),
            change: Math.round(change * 100) / 100, days: days, loggedDays: logged.length
        };
    }

    // ── Músculos que trabaja cada ejercicio (para el mapa del cuerpo) ──────
    // 13 zonas. Cada serie suma 1 al músculo principal y 0,5 a los secundarios
    // (la convención de conteo de volumen semanal). Reglas por nombre, en orden:
    // la primera que coincide gana. Nombres en español (los de la app) e inglés.
    var MUSCLES = ['chest', 'shoulders', 'biceps', 'forearms', 'abs', 'quads', 'traps', 'lats', 'triceps', 'lowback', 'glutes', 'hamstrings', 'calves'];
    var MUSCLE_RULES = [
        [/plancha|crunch|abdominal|ab wheel|rueda|russian|dead bug|dragon|pallof|oblicuo|elevaci[oó]n de (piernas|rodillas)|leg raise|plank|sit-?up/, [['abs', 1]]],
        [/gemelo|pantorrilla|calf|calves/, [['calves', 1]]],
        [/curl femoral|femoral|leg curl|nordic/, [['hamstrings', 1]]],
        [/rumano|romanian|piernas r[ií]gidas|stiff|buenos d[ií]as|good morning/, [['hamstrings', 1], ['glutes', 0.5], ['lowback', 0.5]]],
        [/peso muerto|deadlift/, [['glutes', 1], ['hamstrings', 1], ['lowback', 0.5], ['quads', 0.5], ['traps', 0.5]]],
        [/hip thrust|puente de gl[uú]teo|glute bridge|patada de gl[uú]teo|abductor|gl[uú]teo|glute/, [['glutes', 1], ['hamstrings', 0.5]]],
        [/hiperextensi|lumbar|back extension/, [['lowback', 1], ['glutes', 0.5], ['hamstrings', 0.5]]],
        [/extensi[oó]n(es)? (de )?(cu[aá]driceps|piernas)|leg extension|sill[oó]n de cu[aá]driceps/, [['quads', 1]]],
        [/sentadilla|squat|prensa|leg press|hack|zancada|estocada|lunge|b[uú]lgara|step.?up|aductor/, [['quads', 1], ['glutes', 0.5]]],
        [/encogimiento|shrug/, [['traps', 1]]],
        [/face pull|p[aá]jaro|posterior|reverse fly|rear delt/, [['shoulders', 1], ['traps', 0.5]]],
        [/laterales|lateral raise|elevaci[oó]n lateral|elevaciones frontales|frontal/, [['shoulders', 1]]],
        [/press militar|press de hombro|press hombro|arnold|overhead press|shoulder press|military/, [['shoulders', 1], ['triceps', 0.5]]],
        [/franc[eé]s|skull|pushdown|tr[ií]ceps|triceps|patada de tr|extensi[oó]n de codo|extensi[oó]n overhead|overhead extension|press cerrado|close.?grip/, [['triceps', 1]]],
        [/fondos|dips?\b/, [['triceps', 1], ['chest', 0.5], ['shoulders', 0.5]]],
        [/antebrazo|mu[nñ]eca|wrist|farmer|forearm/, [['forearms', 1]]],
        [/martillo|hammer/, [['biceps', 1], ['forearms', 0.5]]],
        [/curl|b[ií]ceps|biceps/, [['biceps', 1]]],
        [/dominada|pull.?up|chin.?up|jal[oó]n|pulldown|pullover/, [['lats', 1], ['biceps', 0.5]]],
        [/remo|row/, [['lats', 1], ['traps', 0.5], ['biceps', 0.5]]],
        [/apertura|cruce|pec deck|fly|crossover/, [['chest', 1]]],
        [/press inclinado|incline/, [['chest', 1], ['shoulders', 0.5], ['triceps', 0.5]]],
        [/press banca|press plano|press de banca|bench|pecho|chest|flexion|push.?up|press declinado/, [['chest', 1], ['triceps', 0.5], ['shoulders', 0.5]]]
    ];
    function muscleTargets(name) {
        var n = String(name || '').toLowerCase();
        for (var i = 0; i < MUSCLE_RULES.length; i++) if (MUSCLE_RULES[i][0].test(n)) return MUSCLE_RULES[i][1];
        return [];
    }
    // Series por músculo de una lista de sesiones [{exercises:[{exercise, sets:[…]}]}].
    // Ejercicios que no se reconocen van a `unknown` (para no inventar músculos).
    function muscleSets(sessions) {
        var out = { unknown: 0 };
        MUSCLES.forEach(function (m) { out[m] = 0; });
        (sessions || []).forEach(function (s) {
            (s && s.exercises || []).forEach(function (e) {
                var n = (e && e.sets || []).length;
                if (!n) return;
                var t = muscleTargets(e.exercise);
                if (!t.length) { out.unknown += n; return; }
                t.forEach(function (mw) { out[mw[0]] += n * mw[1]; });
            });
        });
        return out;
    }

    // ── Ajuste por rendimiento: fatiga, descarga y volumen ──────────────────
    // Rendimiento de un ejercicio en una sesión: 1RM estimado de la mejor serie (Epley,
    // como calc1RM); si es con el peso del cuerpo (0 kg), las reps de la mejor serie.
    function sessionPerf(sets) {
        var bestKg = 0, bestReps = 0;
        (sets || []).forEach(function (s) {
            var kg = Number(s && s.kg) || 0, r = Number(s && s.reps) || 0;
            if (r <= 0) return;
            if (kg > 0) bestKg = Math.max(bestKg, kg * (1 + r / 30));
            else bestReps = Math.max(bestReps, r);
        });
        return bestKg > 0 ? { value: bestKg, kind: 'kg' } : bestReps > 0 ? { value: bestReps, kind: 'reps' } : null;
    }

    // Señales del historial (auditoría nov 2026, cambio 7). Solo con registro constante:
    // al menos 2 sesiones en cada una de las últimas 3 semanas (bloques de 7 días hacia
    // atrás desde hoy). Sin eso no hay señales: no se distingue fatiga de falta de datos.
    // · Fatiga en un ejercicio: sus 2 últimas sesiones quedaron 5 % o más por debajo de su
    //   mejor marca de las 3 semanas anteriores, y la última fue hace 10 días o menos. Una
    //   caída sostenida del rendimiento es la única señal confiable de sobrecarga (Grandou
    //   2020); el 1RM varía ~4 % entre mediciones (Grgic 2020) y una sola sesión mala puede
    //   ser el sueño (Craven 2022): por eso 5 % y dos sesiones.
    // · Progreso: el rendimiento subió 2,5 % o más contra la sesión de hace 3 a 5 semanas.
    // Devuelve { dataOk, fatigued: [nombres], progressing: [nombres] }.
    function performanceSignals(sessions, today) {
        var t = dayNum(today);
        var list = (sessions || []).filter(function (s) { return s && s.date && dayNum(s.date) <= t; });
        var blocks = [0, 0, 0];
        list.forEach(function (s) { var d = t - dayNum(s.date); if (d < 21) blocks[Math.floor(d / 7)]++; });
        var out = { dataOk: blocks[0] >= 2 && blocks[1] >= 2 && blocks[2] >= 2, fatigued: [], progressing: [] };
        if (!out.dataOk) return out;
        var byEx = {};
        list.forEach(function (s) {
            var n = dayNum(s.date);
            if (t - n > 42) return;
            (s.exercises || []).forEach(function (e) {
                var name = String((e && (e.exercise || e.name)) || '').trim();
                var p = name && sessionPerf(e.sets);
                if (!p) return;
                var key = name.toLowerCase();
                (byEx[key] = byEx[key] || { name: name, occ: [] }).occ.push({ n: n, v: p.value, kind: p.kind });
            });
        });
        Object.keys(byEx).forEach(function (k) {
            var ex = byEx[k];
            var occ = ex.occ.sort(function (a, b) { return b.n - a.n; });
            occ = occ.filter(function (o) { return o.kind === occ[0].kind; });
            var last = occ[0];
            if (t - last.n > 10) return;
            if (occ.length >= 3) {
                var ref = 0;
                occ.slice(2).forEach(function (o) { if (last.n - o.n <= 21) ref = Math.max(ref, o.v); });
                if (ref > 0 && last.v <= ref * 0.95 && occ[1].v <= ref * 0.95) { out.fatigued.push(ex.name); return; }
            }
            var old = null;
            occ.forEach(function (o) { var d = last.n - o.n; if (d >= 21 && d <= 35 && (!old || o.n < old.n)) old = o; });
            if (old && last.v >= old.v * 1.025) out.progressing.push(ex.name);
        });
        return out;
    }

    // Series fraccionales por músculo de una rutina ([{ exercises: [{ name, sets }] }]).
    function planMuscleSets(plan) {
        return muscleSets((plan || []).map(function (d) {
            return { exercises: (d.exercises || []).map(function (e) { return { exercise: e.name, sets: new Array(Math.max(0, e.sets | 0)) }; }) };
        }));
    }

    // Suma o resta `delta` series semanales a un músculo, de a 1 serie por ejercicio, en
    // los ejercicios donde es el principal. Empieza por los accesorios (los últimos del
    // día); al restar no baja de 2 series por ejercicio; al sumar no pasa de 5 series por
    // ejercicio ni de `cap` series fraccionales semanales para ese músculo. Cambia la
    // rutina recibida y devuelve cuántas series aplicó.
    function adjustMuscleVolume(plan, muscle, delta, cap) {
        var step = delta > 0 ? 1 : -1, need = Math.abs(delta | 0), applied = 0;
        var cands = [];
        (plan || []).forEach(function (d) {
            (d.exercises || []).forEach(function (e, i) {
                if (muscleTargets(e.name).some(function (mw) { return mw[0] === muscle && mw[1] === 1; })) cands.push({ e: e, i: i });
            });
        });
        cands.sort(function (a, b) { return b.i - a.i; });
        for (var round = 0; round < 4 && applied < need; round++) {
            for (var k = 0; k < cands.length && applied < need; k++) {
                var e = cands[k].e;
                if (step < 0 && e.sets > 2) { e.sets--; applied++; }
                else if (step > 0 && e.sets < 5 && (!(cap > 0) || (planMuscleSets(plan)[muscle] || 0) + 1 <= cap)) { e.sets++; applied++; }
            }
        }
        return applied;
    }

    // Fecha 'YYYY-MM-DD' del día LOCAL, según la zona horaria del teléfono (que
    // ya sabe país y región: Madrid y Canarias, Nueva York y Los Ángeles).
    // toISOString() da el día en UTC: en España la medianoche local cae el día
    // anterior y en Argentina, después de las 21 h, ya es "mañana". Toda fecha
    // de calendario de la app sale de acá.
    function localDateStr(d) {
        var x = d instanceof Date ? d : new Date(d === undefined ? Date.now() : d);
        if (isNaN(x)) return '';
        var m = x.getMonth() + 1, day = x.getDate();
        return x.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
    }

    // ── Modo Coach: resultados que registra el alumno desde su link ──
    // Semana ISO (lunes a domingo) de 'YYYY-MM-DD' → 'YYYY-Www'. Misma cuenta que el Worker.
    function isoWeek(dateStr) {
        var d = new Date(dateStr + 'T00:00:00Z');
        if (isNaN(d)) return '';
        d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));   // el jueves define el año
        var week = Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
        return d.getUTCFullYear() + '-W' + (week < 10 ? '0' : '') + week;
    }

    function sameExercise(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

    // Mejor serie: la de más kg; a igual kg, la de más reps. null si no hay series con reps.
    function topSet(sets) {
        var best = null;
        (sets || []).forEach(function (s) {
            var kg = Number(s && s.kg) || 0, reps = Number(s && s.reps) || 0;
            if (reps <= 0) return;
            if (!best || kg > best.kg || (kg === best.kg && reps > best.reps)) best = { kg: kg, reps: reps };
        });
        return best;
    }

    // Cómo le fue en un ejercicio de la sesión `idx` frente a la vez anterior que
    // lo hizo (sesiones en orden desc): 1 subió, -1 bajó, 0 igual, null sin referencia.
    // Manda la mejor serie (kg, después reps); si empata, el volumen total (kg × reps),
    // así subir una serie de 77,5 a 80 con la misma mejor serie también cuenta.
    // Un ejercicio repetido en el día puede llegar en varias entradas: se comparan todas sus series juntas.
    function exerciseTrend(sessions, idx, name) {
        var list = sessions || [];
        var find = function (s) {
            var sets = [], vol = 0;
            ((s && s.exercises) || []).forEach(function (e) { if (sameExercise(e.name, name) && e.sets) sets = sets.concat(e.sets); });
            var top = topSet(sets);
            if (!top) return null;
            sets.forEach(function (x) { vol += (Number(x.kg) || 0) * (Number(x.reps) || 0); });
            return { kg: top.kg, reps: top.reps, vol: Math.round(vol * 10) / 10 };
        };
        var sign = function (a, b) { return a === b ? 0 : (a > b ? 1 : -1); };
        var cur = find(list[idx]);
        if (!cur) return null;
        for (var j = idx + 1; j < list.length; j++) {
            var prev = find(list[j]);
            if (!prev) continue;
            return sign(cur.kg, prev.kg) || sign(cur.reps, prev.reps) || sign(cur.vol, prev.vol);
        }
        return null;
    }

    // Meta semanal de cardio (objetivos perder grasa y resistencia). Semana de lunes a
    // domingo, en minutos. Arranca en 150: con menos, el efecto sobre el peso es mínimo
    // (ACSM 2009) y es el piso de la OMS 2020. Después sube de a poco: 10 % más que el
    // promedio de las 4 semanas completas anteriores, en pasos de 10 min, hasta 300.
    // sessions: [{ date: 'YYYY-MM-DD', duration: segundos }], today: 'YYYY-MM-DD'.
    // opts.weightOf(sesión) → cuánto vale cada minuto (por defecto 1). La app usa
    // cardioMinuteWeight: como la OMS, el minuto vigoroso vale doble y el liviano no cuenta.
    // Devuelve { minutes, target, remaining, done, daysLeft (contando hoy), avgPrev }.
    function cardioWeek(sessions, today, opts) {
        var o = opts || {}, lo = o.min || 150, hi = o.max || 300;
        var weightOf = typeof o.weightOf === 'function' ? o.weightOf : function () { return 1; };
        var t = dayNum(today);
        // dayNum('1970-01-01') es 1 (redondea al mediodía) y fue jueves: (n + 2) % 7 = 0 el lunes
        var monday = function (n) { return n - ((n + 2) % 7); };
        var cur = monday(t), byWeek = {};
        (sessions || []).forEach(function (s) {
            if (!s || !s.date || !(s.duration > 0)) return;
            var n = dayNum(s.date);
            if (n > t) return;
            var w = monday(n), k = Number(weightOf(s));
            if (!(k > 0)) return;
            byWeek[w] = (byWeek[w] || 0) + s.duration / 60 * k;
        });
        var sum = 0;
        for (var k = 1; k <= 4; k++) sum += byWeek[cur - 7 * k] || 0;
        var avg = sum / 4;
        var target = Math.max(lo, Math.min(hi, Math.round(avg * 1.1 / 10) * 10));
        var minutes = Math.round(byWeek[cur] || 0);
        return {
            minutes: minutes, target: target, remaining: Math.max(0, target - minutes),
            done: minutes >= target, daysLeft: 7 - ((t + 2) % 7), avgPrev: Math.round(avg)
        };
    }

    // Cuánto vale un minuto de cardio para la meta semanal, según su MET (OMS 2020: 150-300
    // min moderados o 75-150 vigorosos, o una combinación equivalente). Moderado = 3 a <6 MET
    // (vale 1); vigoroso = 6 MET o más (vale 2); liviano, menos de 3 MET (yoga, pilates,
    // caminar despacio), no cuenta para la meta aeróbica.
    function cardioMinuteWeight(met) {
        var m = Number(met) || 0;
        return m >= 6 ? 2 : (m >= 3 ? 1 : 0);
    }

    // Promedio de kcal de cardio por día en los `days` días ANTERIORES a `today` (los días sin
    // cardio cuentan como 0). Es el cardio que ya viene adentro del gasto real del ajuste semanal,
    // que mira los 21 días anteriores. sessions: [{ date, calories }].
    function cardioDailyAvg(sessions, today, days) {
        var d = days || 21, end = dayNum(today), start = end - d, sum = 0;
        if (!today) return 0;
        (sessions || []).forEach(function (s) {
            if (!s || !s.date || !(s.calories > 0)) return;
            var n = dayNum(s.date);
            if (n >= start && n < end) sum += s.calories;
        });
        return Math.round(sum / d);
    }

    // ── Cardio: velocidad, esfuerzo, carga, totales y récords ──────────────
    // MET según la velocidad (km/h), del Compendio de Actividades Físicas 2024 (cada rango en mph
    // pasado a km/h por su punto medio; se interpola entre puntos y no se pasa de los extremos).
    // Solo correr, caminar y bici al aire libre: ahí la distancia estima mejor que el nivel elegido.
    var SPEED_METS = {
        // 12028, 12029, 12030, 12045, 12050, 12060, 12070, 12080, 12090, 12100, 12110, 12115, 12120, 12130, 12132, 12134, 12135
        running: [[6.6, 6.5], [7.3, 7.8], [8.2, 8.5], [9.1, 9.0], [9.9, 9.3], [10.8, 10.5], [11.3, 11.0], [12.1, 11.8], [12.9, 12.0],
            [13.8, 12.5], [14.5, 13.0], [15.2, 14.8], [16.1, 14.8], [17.7, 16.8], [19.3, 18.5], [20.9, 19.8], [22.5, 23.0]],
        // 17170, 17190, 17200, 17220, 17230
        walking: [[4.0, 3.0], [5.0, 3.8], [6.0, 4.8], [6.8, 5.5], [7.6, 7.0]],
        // 01018, 01019, 01020, 01030, 01040, 01050, 01060
        cycling: [[8.9, 3.5], [15.1, 5.8], [17.7, 6.8], [20.9, 8.0], [24.1, 10.0], [28.2, 12.0], [32.2, 16.8]]
    };
    function cardioMetFromSpeed(sport, kmh) {
        var tb = SPEED_METS[sport], v = Number(kmh);
        if (!tb || !(v > 0)) return null;
        if (v <= tb[0][0]) return tb[0][1];
        for (var i = 1; i < tb.length; i++) {
            if (v <= tb[i][0]) {
                var a = tb[i - 1], b = tb[i];
                return Math.round((a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0])) * 10) / 10;
            }
        }
        return tb[tb.length - 1][1];
    }

    // Esfuerzo 1-10 de una sesión (escala CR-10): el que anotó o, si no, uno típico de su nivel
    // (baja 3, media 5, alta 7) o de su MET.
    function sessionRpe(s) {
        var r = Number(s && s.rpe);
        if (r >= 1 && r <= 10) return Math.round(r);
        if (s && [0, 1, 2].indexOf(s.level) >= 0) return [3, 5, 7][s.level];
        var m = Number(s && s.met) || 0;
        return m > 0 ? (m < 3 ? 3 : (m < 6 ? 5 : 7)) : 5;
    }
    // Carga de una sesión (método de Foster, 2001; validado en decenas de estudios, Haddad 2017):
    // esfuerzo × minutos, en unidades arbitrarias.
    function sessionLoad(s) { return Math.round(sessionRpe(s) * ((Number(s && s.duration) || 0) / 60)); }

    function isoOfDay(n) { return new Date((n - 1) * DAY_MS).toISOString().slice(0, 10); }

    // Totales de cardio entre dos fechas (incluidas): { count, minutes, km, kcal, load }.
    // sessions: [{ date, duration (s), distance (km), calories, rpe, level, met }].
    function cardioTotals(sessions, from, to) {
        var a = dayNum(from), b = dayNum(to), r = { count: 0, minutes: 0, km: 0, kcal: 0, load: 0 };
        (sessions || []).forEach(function (s) {
            if (!s || !s.date || !(s.duration > 0)) return;
            var n = dayNum(s.date);
            if (n < a || n > b) return;
            r.count++; r.minutes += s.duration / 60; r.km += Number(s.distance) || 0;
            r.kcal += Number(s.calories) || 0; r.load += sessionLoad(s);
        });
        r.minutes = Math.round(r.minutes); r.km = Math.round(r.km * 10) / 10; r.kcal = Math.round(r.kcal);
        return r;
    }
    // Últimas n semanas (lunes a domingo), de la más vieja a la actual: [{ start, ...totales }].
    function cardioWeeks(sessions, today, n) {
        var tn = dayNum(today), mon = tn - ((tn + 2) % 7), out = [];
        for (var k = (n || 8) - 1; k >= 0; k--) {
            var st = mon - 7 * k, r = cardioTotals(sessions, isoOfDay(st), isoOfDay(st + 6));
            r.start = isoOfDay(st); out.push(r);
        }
        return out;
    }
    // Últimos n meses calendario, del más viejo al actual: [{ month: 'YYYY-MM', ...totales }].
    function cardioMonths(sessions, today, n) {
        var y = +String(today).slice(0, 4), m = +String(today).slice(5, 7), out = [];
        for (var k = (n || 6) - 1; k >= 0; k--) {
            var yy = y, mm = m - k;
            while (mm < 1) { mm += 12; yy--; }
            var ms = yy + '-' + (mm < 10 ? '0' : '') + mm, last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
            var r = cardioTotals(sessions, ms + '-01', ms + '-' + (last < 10 ? '0' : '') + last);
            r.month = ms; out.push(r);
        }
        return out;
    }
    // Carga de los últimos 7 días contra el promedio semanal de las 4 semanas anteriores (días 8 a
    // 35). weeks = cuántas de esas semanas tuvieron cardio; pct = cuánto más (o menos) que el promedio.
    function cardioLoadTrend(sessions, today) {
        var tn = dayNum(today), acute = cardioTotals(sessions, isoOfDay(tn - 6), today).load, sum = 0, weeks = 0;
        for (var k = 1; k <= 4; k++) {
            var w = cardioTotals(sessions, isoOfDay(tn - 6 - 7 * k), isoOfDay(tn - 7 * k)).load;
            sum += w; if (w > 0) weeks++;
        }
        var avg = Math.round(sum / 4);
        return { acute: acute, avg: avg, weeks: weeks, pct: avg > 0 ? Math.round((acute / avg - 1) * 100) : null };
    }
    // Récords por deporte: { [sport]: { min, km, pace5, pace10, speed20 } }, cada uno { value, date }.
    // min = sesión más larga; km = distancia más larga; pace5 / pace10 = mejor ritmo (min/km, menos
    // es mejor) corriendo 5 o 10 km o más; speed20 = mejor velocidad (km/h) en bici en 20 km o más.
    function cardioRecords(sessions) {
        var rec = {};
        (sessions || []).forEach(function (s) {
            if (!s || !s.sport || !(s.duration > 0)) return;
            var r = rec[s.sport] || (rec[s.sport] = {}), min = s.duration / 60, km = Number(s.distance) || 0;
            var better = function (key, v, lower) {
                var cur = r[key];
                if (!cur || (lower ? v < cur.value : v > cur.value)) r[key] = { value: v, date: s.date };
            };
            better('min', Math.round(min), false);
            if (km > 0) {
                better('km', Math.round(km * 100) / 100, false);
                if (s.sport === 'running' && km >= 5) better('pace5', Math.round(min / km * 100) / 100, true);
                if (s.sport === 'running' && km >= 10) better('pace10', Math.round(min / km * 100) / 100, true);
                if (s.sport === 'cycling' && km >= 20) better('speed20', Math.round(km / (min / 60) * 10) / 10, false);
            }
        });
        return rec;
    }

    // ── Planes de running guiados ─────────────────────────────────────────
    // Cada sesión: calentamiento (warm) + `reps` veces un bloque de tramos + vuelta a la calma (cool).
    // Tramo = [tipo, segundos]. MET de cada tipo (Compendio 2024): caminar firme 3,8 (17190), trote
    // suave 7,5 (12020), correr suave 8,5 (12030, ~8 km/h), a ritmo 10,5 (12060), rápido 11,0 (12070).
    var RUN_KIND_MET = { walk: 3.8, jog: 7.5, easy: 8.5, tempo: 10.5, fast: 11.0 };
    var RS = function (warm, reps, block, cool) { return { warm: warm, reps: reps, block: block, cool: cool }; };
    var WALK5 = ['walk', 300];
    // De 0 a 5 km: 8 semanas, 3 sesiones iguales por semana. El tiempo trotando sube de 8 a 30 min
    // sin pasar de +25 % por semana: subir más de ~30 % por semana se asoció a más lesiones en
    // corredores novatos (Nielsen et al., J Orthop Sports Phys Ther 2014).
    var PLAN_5K = [
        RS(WALK5, 8, [['jog', 60], ['walk', 90]], WALK5),     //  8 min trotando
        RS(WALK5, 5, [['jog', 120], ['walk', 120]], WALK5),   // 10
        RS(WALK5, 4, [['jog', 180], ['walk', 90]], WALK5),    // 12
        RS(WALK5, 3, [['jog', 300], ['walk', 120]], WALK5),   // 15
        RS(WALK5, 3, [['jog', 360], ['walk', 90]], WALK5),    // 18
        RS(WALK5, 2, [['jog', 660], ['walk', 120]], WALK5),   // 22
        RS(WALK5, 2, [['jog', 780], ['walk', 90]], WALK5),    // 26
        RS(WALK5, 1, [['jog', 1800]], WALK5)                  // 30 seguidos
    ].map(function (x) { return [x, x, x]; });
    // De 5 a 10 km: 8 semanas, 3 salidas (suave, calidad, larga), la mayor parte suave (como el 80/20
    // de los corredores de fondo, Seiler 2010), semana 4 más liviana y la larga llega a 65 min (~10 km).
    var EASY = function (min) { return RS(null, 1, [['easy', min * 60]], null); };
    var INT = function (reps, fast, rec) { return RS(['easy', 600], reps, [['fast', fast * 60], ['jog', rec * 60]], ['easy', 300]); };
    var TEMPO = function (min) { return RS(['easy', 600], 1, [['tempo', min * 60]], ['easy', 300]); };
    var PLAN_10K = [
        [EASY(25), INT(4, 2, 2), EASY(35)],
        [EASY(28), INT(5, 2, 2), EASY(40)],
        [EASY(30), INT(4, 3, 2), EASY(45)],
        [EASY(25), INT(3, 3, 2), EASY(40)],   // más liviana
        [EASY(30), INT(5, 3, 2), EASY(50)],
        [EASY(32), TEMPO(15), EASY(55)],
        [EASY(35), TEMPO(20), EASY(60)],
        [EASY(30), INT(4, 3, 2), EASY(65)]
    ];
    var RUN_PLANS = { '5k': { id: '5k', weeks: PLAN_5K, next: '10k' }, '10k': { id: '10k', weeks: PLAN_10K } };

    // Tramos de una sesión, en orden: [[tipo, segundos], ...]
    function runSegments(sess) {
        var out = [];
        if (!sess) return out;
        if (sess.warm) out.push(sess.warm);
        for (var r = 0; r < (sess.reps || 1); r++) (sess.block || []).forEach(function (b) { out.push(b); });
        if (sess.cool) out.push(sess.cool);
        return out;
    }
    function runSessionSec(sess) { return runSegments(sess).reduce(function (a, x) { return a + x[1]; }, 0); }
    // Segundos corriendo (todo lo que no es caminar)
    function runSessionRunSec(sess) { return runSegments(sess).reduce(function (a, x) { return a + (x[0] === 'walk' ? 0 : x[1]); }, 0); }
    // MET promedio de la sesión, ponderado por tiempo (para las kcal: mezcla trote y caminata)
    function runSessionMet(sess) {
        var tot = runSessionSec(sess);
        if (!tot) return 0;
        var w = runSegments(sess).reduce(function (a, x) { return a + (RUN_KIND_MET[x[0]] || 0) * x[1]; }, 0);
        return Math.round(w / tot * 10) / 10;
    }
    // En qué tramo va a los `elapsed` segundos: { idx, left (s que le quedan), done }
    function runSegmentAt(segs, elapsed) {
        var t0 = 0, e = Math.max(0, Number(elapsed) || 0);
        for (var i = 0; i < (segs || []).length; i++) {
            if (e < t0 + segs[i][1]) return { idx: i, left: t0 + segs[i][1] - e, done: false };
            t0 += segs[i][1];
        }
        return { idx: (segs || []).length, left: 0, done: true };
    }
    // Próxima sesión del plan (la primera que no está hecha): { week, day } desde 1, o null si terminó.
    // done: ['1-1', '1-2', ...] (semana-sesión).
    function runPlanNext(planId, done) {
        var plan = RUN_PLANS[planId], set = {};
        if (!plan) return null;
        (done || []).forEach(function (k) { set[k] = true; });
        for (var w = 0; w < plan.weeks.length; w++) {
            for (var d = 0; d < plan.weeks[w].length; d++) {
                if (!set[(w + 1) + '-' + (d + 1)]) return { week: w + 1, day: d + 1 };
            }
        }
        return null;
    }
    function runPlanSession(planId, week, day) {
        var plan = RUN_PLANS[planId];
        return plan && plan.weeks[week - 1] ? plan.weeks[week - 1][day - 1] || null : null;
    }

    // ── Importar entrenamientos (archivos GPX / TCX de Strava, Garmin y otros relojes) ──
    function isPos(p) { return p && isFinite(p.lat) && isFinite(p.lon) && p.lat !== null && p.lon !== null && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180; }
    function haversineM(a, b) {
        var R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
        var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
    }
    // Resumen de un recorrido. points: [{ t (ms), lat, lon, hr, d (metros acumulados del reloj, opcional) }].
    // Tiempo en movimiento como las apps: suma los tramos de hasta 30 s que van a 0,5 m/s o más (las
    // paradas no cuentan). Sin posición ni distancia (cinta), todo el tiempo cuenta. Pulso promedio
    // ponderado por tiempo. Devuelve { km, elapsedSec, movingSec, hrAvg, hrMax, start } o null.
    function trackSummary(points) {
        var pts = (points || []).filter(function (p) { return p && p.t > 0; }).sort(function (a, b) { return a.t - b.t; });
        if (pts.length < 2) return null;
        var hasD = pts.some(function (p) { return p.d >= 0 && p.d !== null; }), hasPos = pts.some(isPos);
        var dist = 0, moving = 0, hrSum = 0, hrT = 0, hrMax = pts[0].hr > 0 ? pts[0].hr : 0;
        for (var i = 1; i < pts.length; i++) {
            var a = pts[i - 1], b = pts[i], dt = (b.t - a.t) / 1000;
            var dd = (hasD && a.d >= 0 && b.d >= 0 && a.d !== null && b.d !== null) ? Math.max(0, b.d - a.d) : (isPos(a) && isPos(b) ? haversineM(a, b) : 0);
            dist += dd;
            if (dt > 0 && dt <= 30 && (!(hasD || hasPos) || dd / dt >= 0.5)) moving += dt;
            if (b.hr > 0 && dt > 0 && dt <= 30) { hrSum += b.hr * dt; hrT += dt; }
            if (b.hr > hrMax) hrMax = b.hr;
        }
        return {
            km: Math.round(dist / 10) / 100, elapsedSec: Math.round((pts[pts.length - 1].t - pts[0].t) / 1000),
            movingSec: Math.round(moving), hrAvg: hrT ? Math.round(hrSum / hrT) : null, hrMax: hrMax || null, start: pts[0].t
        };
    }
    // Deporte del archivo: por el tipo que trae (Strava: 9 correr, 1 bici, 10 caminar; TCX: Running,
    // Biking) o, si no dice, por la velocidad promedio.
    function importSport(type, kmh) {
        var x = String(type || '').toLowerCase().trim();
        if (/run|corr|trail|^9$/.test(x)) return 'running';
        if (/bik|cycl|ride|bici|^1$/.test(x)) return 'cycling';
        if (/walk|camin|^10$/.test(x)) return 'walking';
        if (/hik|sender/.test(x)) return 'hiking';
        if (/swim|nata/.test(x)) return 'swimming';
        if (/row|remo/.test(x)) return 'rowing';
        var v = Number(kmh) || 0;
        return v >= 16 ? 'cycling' : (v >= 7 ? 'running' : 'walking');
    }

    // ── Oracle: el diagnóstico lo calcula la app; la IA solo lo explica ──────────
    // Auditoría del 19-nov-2026: con datos sueltos la IA confundía el mantenimiento con el objetivo,
    // inventaba desbalances, tomaba registros incompletos como reales y no veía la fatiga. Acá se
    // decide QUÉ decir con las reglas de la app; el Worker le pide a la IA que lo cuente.
    // o = { user, sessions, cardio, food, weights, today, wantsNutrition }.
    // Devuelve hasta 5 hallazgos { code, sev: 'warn'|'info'|'good', facts }, los importantes primero.
    var ORACLE_ORDER = ['fast_load', 'deficit_too_big', 'fatigue', 'no_deficit', 'below_maint_gain', 'loss_fast', 'volume_high',
        'adherence_low', 'protein_low', 'food_incomplete', 'food_none', 'stalled', 'imbalance', 'volume_low', 'weight_flat', 'cardio_short',
        'progress', 'holding_strength', 'deficit_ok', 'loss_ok', 'surplus_ok', 'adherence_good', 'cardio_done'];
    function oracleFindings(o) {
        var u = (o && o.user) || {}, today = o && o.today;
        if (!today) return [];
        var t = dayNum(today), goal = u.goal || 'muscle', age = Number(u.age) || 0, bw = Number(u.weight) || 0;
        var all = [], add = function (code, sev, facts) { all.push({ code: code, sev: sev, facts: facts || {} }); };
        var sessions = ((o && o.sessions) || []).filter(function (x) { return x && x.date && dayNum(x.date) <= t; });
        var win = sessions.filter(function (x) { return t - dayNum(x.date) < 28; });
        var r1 = function (x) { return Math.round(x * 10) / 10; };

        // Constancia: semanas completas (lunes a domingo) antes de la actual, desde la primera sesión
        var monday = t - ((t + 2) % 7), planned = Math.max(1, Math.min(7, Number(u.days) || 3));
        var first = sessions.reduce(function (m, x) { return Math.min(m, dayNum(x.date)); }, Infinity);
        var done = 0, weeks = 0;
        for (var w = 1; w <= 4; w++) {
            var ws = monday - 7 * w, we = ws + 6;
            if (we < first) break;
            weeks++;
            var days = {};
            sessions.forEach(function (x) { var n = dayNum(x.date); if (n >= ws && n <= we) days[x.date] = true; });
            done += Math.min(planned, Object.keys(days).length);
        }
        if (weeks >= 2) {
            var ratio = done / (planned * weeks);
            if (ratio < 0.7) add('adherence_low', 'warn', { done: done, planned: planned * weeks, weeks: weeks });
            else if (ratio >= 0.9) add('adherence_good', 'good', { done: done, planned: planned * weeks, weeks: weeks });
        }

        // Ejercicios: 1RM estimado (peso y repeticiones) de las 2 primeras semanas contra las 2 últimas
        var perf = performanceSignals(sessions, today);
        var fatigued = {};
        perf.fatigued.forEach(function (n) { fatigued[n.toLowerCase()] = true; });
        var byEx = {};
        win.forEach(function (x) {
            var d = t - dayNum(x.date);
            (x.exercises || []).forEach(function (e) {
                var name = String((e && (e.exercise || e.name)) || '').trim(), pf = name && sessionPerf(e.sets);
                if (!pf) return;
                var k = name.toLowerCase(), r = byEx[k] || (byEx[k] = { name: name, n: 0, a: null, b: null, kind: pf.kind });
                if (pf.kind !== r.kind) return;
                r.n++;
                if (d >= 14) r.a = Math.max(r.a || 0, pf.value); else r.b = Math.max(r.b || 0, pf.value);
            });
        });
        var lifts = Object.keys(byEx).map(function (k) { return byEx[k]; })
            .filter(function (r) { return r.n >= 3 && r.a > 0 && r.b > 0; })
            .sort(function (x, y) { return y.n - x.n; }).slice(0, 6)
            .map(function (r) { return { name: r.name, pct: Math.round((r.b / r.a - 1) * 100), fatigued: !!fatigued[r.name.toLowerCase()] }; });
        var fast = lifts.filter(function (l) { return l.pct >= 15; }).sort(function (x, y) { return y.pct - x.pct; })[0];
        if (age >= 60 && fast) add('fast_load', 'warn', { ex: fast.name, pct: fast.pct, age: age });
        if (perf.fatigued.length >= 2) add('fatigue', 'warn', { exs: perf.fatigued.slice(0, 3) });
        var up = lifts.filter(function (l) { return l.pct >= 3; }).slice(0, 3);
        // Con el aviso de prudencia (60+ subiendo rápido) no se festeja la misma suba
        if (up.length && !(age >= 60 && fast)) add('progress', 'good', { exs: up.map(function (l) { return l.name; }), pct: up[0].pct });
        var flat = lifts.filter(function (l) { return l.pct < 1 && !l.fatigued; }).map(function (l) { return l.name; });
        // "Mantener" (con déficit o en resistencia): ni sube ni baja más de un 3 %
        var held = lifts.filter(function (l) { return l.pct > -3 && l.pct < 3 && !l.fatigued; }).map(function (l) { return l.name; });

        // Volumen por semana de cada músculo (series fraccionales, como el mapa del cuerpo)
        var span = win.length ? Math.max(1, Math.min(4, Math.ceil((t - win.reduce(function (m, x) { return Math.min(m, dayNum(x.date)); }, t) + 1) / 7))) : 1;
        var ms = muscleSets(win), perWeek = {};
        MUSCLES.forEach(function (m) { perWeek[m] = r1(ms[m] / span); });
        var high = MUSCLES.filter(function (m) { return perWeek[m] > 22; });
        if (win.length >= 4 && high.length) add('volume_high', 'warn', { muscles: high.slice(0, 3), sets: Math.round(Math.max.apply(null, high.map(function (m) { return perWeek[m]; }))) });
        if (win.length >= 4 && span >= 2) {
            var pairs = [['chest', 'lats', 1.6], ['quads', 'hamstrings', 2.5]];
            for (var i = 0; i < pairs.length; i++) {
                var a = perWeek[pairs[i][0]], b = perWeek[pairs[i][1]];
                if (a >= 6 && a / Math.max(b, 0.5) >= pairs[i][2]) { add('imbalance', 'info', { a: pairs[i][0], aSets: Math.round(a), b: pairs[i][1], bSets: Math.round(b) }); break; }
            }
            if ((goal === 'muscle' || goal === 'recomp') && !high.length && !all.some(function (f) { return f.code === 'adherence_low'; })) {   // con poca constancia, lo que falta es ir más seguido
                var low = ['chest', 'lats', 'quads', 'glutes', 'shoulders'].filter(function (m) { return perWeek[m] < 4; });
                if (low.length >= 2) add('volume_low', 'info', { muscles: low.slice(0, 3) });
            }
        }

        // Comida: los 7 días anteriores a hoy, solo los registrados en serio (800 kcal o más)
        var nutrition = o.wantsNutrition !== false;
        var deficit = false;
        if (nutrition) {
            var foodDays = {};
            ((o && o.food) || []).forEach(function (e) {
                if (!e || !e.date) return;
                var d = t - dayNum(e.date);
                if (d < 1 || d > 7) return;
                var r = foodDays[e.date] || (foodDays[e.date] = { kcal: 0, prot: 0 });
                r.kcal += Number(e.kcal) || 0; r.prot += Number(e.protein) || 0;
            });
            var logged = Object.keys(foodDays).map(function (k) { return foodDays[k]; }).filter(function (r) { return r.kcal >= 800; });
            var anyFood = ((o && o.food) || []).length > 0;
            if (!logged.length) add(anyFood ? 'food_incomplete' : 'food_none', 'info', { days: 0 });
            else if (logged.length < 4) add('food_incomplete', 'info', { days: logged.length });
            else {
                var kcal = Math.round(logged.reduce(function (s2, r) { return s2 + r.kcal; }, 0) / logged.length);
                var prot = Math.round(logged.reduce(function (s2, r) { return s2 + r.prot; }, 0) / logged.length);
                var maint = maintenanceOf(u), mac = calcMacros(u), diff = kcal - maint;
                var floor = u.sex === 'F' ? 1200 : 1500;
                if (diff < -1000 || kcal < floor) { add('deficit_too_big', 'warn', { kcal: kcal, maint: maint }); deficit = true; }
                else if (goal === 'fat_loss') {
                    if (diff > -100) add('no_deficit', 'warn', { kcal: kcal, maint: maint, target: mac.targetCals });
                    else { add('deficit_ok', 'good', { kcal: kcal, maint: maint }); deficit = true; }
                } else if (goal === 'muscle' || goal === 'strength') {
                    if (diff < -100) { add('below_maint_gain', 'warn', { kcal: kcal, maint: maint, target: mac.targetCals }); deficit = true; }
                    else if (diff <= 700) add('surplus_ok', 'good', { kcal: kcal, maint: maint });
                }
                if (bw > 0 && prot < mac.protein * 0.8) add('protein_low', 'warn', { prot: prot, perKg: r1(prot / bw), target: mac.protein });
            }
        }

        // Peso de tendencia (si hay al menos 4 pesadas en 14 días o más del último mes)
        var tr = weightTrend(((o && o.weights) || []).filter(function (x) { return x && x.date && t - dayNum(x.date) < 28 && dayNum(x.date) <= t; }));
        if (tr.length >= 4) {
            var daysW = dayNum(tr[tr.length - 1].date) - dayNum(tr[0].date);
            if (daysW >= 14 && bw > 0) {
                var rate = (tr[tr.length - 1].trend - tr[0].trend) / daysW * 7, pctW = rate / bw * 100;
                if (goal === 'fat_loss') {
                    if (pctW < -1) add('loss_fast', 'warn', { rate: r1(rate) });
                    else if (pctW <= -0.2) { add('loss_ok', 'good', { rate: r1(rate) }); deficit = true; }
                    else if (!all.some(function (f) { return f.code === 'no_deficit'; })) add('weight_flat', 'info', { rate: r1(rate) });
                }
            }
        }
        // Estancados: con déficit (o en resistencia) mantener la fuerza ya es un buen resultado
        if ((goal === 'fat_loss' && deficit) || goal === 'endurance') {
            if (held.length >= 2) add('holding_strength', 'good', { exs: held.slice(0, 3) });
        } else if (flat.length >= 2 && !up.length && perf.fatigued.length < 2) add('stalled', 'info', { exs: flat.slice(0, 3) });   // si algo sube, los accesorios quietos no son un problema

        // Cardio de la semana pasada contra la meta (perder grasa y resistencia)
        if (goal === 'fat_loss' || goal === 'endurance') {
            var sun = monday - 1, cw = cardioWeek((o && o.cardio) || [], isoOfDay(sun), { weightOf: function (x) { return Number(x && x.met) > 0 ? cardioMinuteWeight(x.met) : 1; } });
            if (cw.minutes >= cw.target) add('cardio_done', 'good', { min: cw.minutes, target: cw.target });
            else if (cw.minutes < cw.target * 0.6) add('cardio_short', 'info', { min: cw.minutes, target: cw.target });
        }

        // Orden: lo que pide atención primero; como mucho 2 cosas buenas y 5 en total
        all.sort(function (x, y) { return ORACLE_ORDER.indexOf(x.code) - ORACLE_ORDER.indexOf(y.code); });
        var bad = all.filter(function (f) { return f.sev !== 'good'; }), good = all.filter(function (f) { return f.sev === 'good'; });
        // Con 0 o 1 aviso entran hasta 3 cosas buenas (si todo va bien, que se diga qué)
        var pick = bad.slice(0, good.length ? 4 : 5);
        return pick.concat(good.slice(0, Math.min(bad.length >= 2 ? 2 : 3, 5 - pick.length)));
    }

    // Frecuencia cardíaca máxima estimada (Tanaka, Monahan y Seals 2001): 208 − 0,7 × edad.
    // Menos sesgada que 220 − edad, que se queda corta en mayores; las dos erran ±7-12 lpm,
    // por eso el usuario puede poner la suya.
    function maxHrEstimate(age) {
        var a = Number(age) > 0 ? Number(age) : 30;
        return Math.round(208 - 0.7 * a);
    }

    // ── El día del alumno desde su link: lo que ya mandó ↔ las tarjetas del plan ──
    // Un ejercicio que está dos veces en el día le llega al coach de dos formas: una entrada por tarjeta (desde
    // el link) o una sola con todas las series en orden (desde la app). El servidor guarda hasta 12 series por
    // entrada y corta el nombre en 60 letras.
    var LOG_SETS_MAX = 12, LOG_EX_MAX = 20;
    function logKey(e) { return (e && e.kind === 'cardio' ? 'c|' : 's|') + String((e && e.name) || '').trim().slice(0, 60).trim().toLowerCase(); }
    function plannedSets(ex) { return Math.min(Math.max(parseInt(ex && ex.sets, 10) || 3, 1), LOG_SETS_MAX); }
    // Las entradas de un ejercicio. Una llena y la que le sigue son una sola, partida para que entre (logLimit).
    function logFound(log, key) {
        var found = [];
        log.forEach(function (e, j) {
            if (logKey(e) !== key) return;
            var prev = log[j - 1];
            if (prev && prev.sets && prev.sets.length >= LOG_SETS_MAX && logKey(prev) === key) found[found.length - 1].push(j);
            else found.push([j]);
        });
        return found;
    }

    // Qué le toca a cada tarjeta. Con tantas entradas como tarjetas (o más), una con una; con menos, las series se
    // reparten según el plan. Lo que sobra va a la última, para que se vea; un cardio de más no tiene dónde ir y
    // queda como está. from: de qué entradas salió y cuántas series de cada una, para volver a guardarlas en el
    // mismo lugar. own: cuántas son suyas, sin las que sobran. null = sin anotar.
    function logRows(plan, logged) {
        var cards = plan || [], log = logged || [];
        return cards.map(function (ex, i) {
            var key = logKey(ex), before = [], found = logFound(log, key), count = 0, from = {};
            cards.forEach(function (x, j) { if (logKey(x) === key) { count++; if (j < i) before.push(x); } });
            var k = before.length, last = k === count - 1;
            if (ex.kind === 'cardio') {
                if (found[k] === undefined) return null;
                var c = found[k][0];
                from[c] = 1;
                return { from: from, min: log[c].min, km: log[c].km };
            }
            var sets = [], own, add = function (part) { part.forEach(function (j) { (log[j].sets || []).forEach(function (s) { sets.push({ kg: s.kg, reps: s.reps, from: j }); }); }); };
            if (found.length >= count) {
                add(found[k]); own = sets.length;
                if (last) found.slice(k + 1).forEach(add);
            } else {
                found.forEach(add);
                var start = before.reduce(function (a, x) { return a + plannedSets(x); }, 0);
                sets = sets.slice(start, last ? undefined : start + plannedSets(ex));
            }
            sets.forEach(function (s) { from[s.from] = (from[s.from] || 0) + 1; });
            return sets.length ? { from: from, sets: sets, own: own || sets.length } : null;
        });
    }

    // Lo mandado, con lo que quedó en las tarjetas: cada serie en su entrada y en su orden; lo que no está en el
    // plan, intacto; lo que se anotó ahora por primera vez, aparte y en el orden del plan. Las tarjetas vacías no
    // van. Si dos tarjetas compartían una entrada y cambió cuántas series tiene la primera (o ya no entran juntas),
    // va una entrada por tarjeta: al volver a abrir, cada serie sigue donde se anotó.
    function logMerge(logged, rows) {
        var log = logged || [], shown = {}, fresh = {}, at = -1, out = [];
        (rows || []).forEach(function (r) {
            var from = Object.keys(r.from || {}).map(Number);
            from.forEach(function (j) { (shown[j] = shown[j] || []).push(r); });
            if (from.length) at = from[from.length - 1]; else (fresh[at] = fresh[at] || []).push(r);
        });
        var cardio = function (name, c) {
            var x = { name: name, kind: 'cardio' };
            if (Number(c.min) > 0) x.min = c.min;
            if (Number(c.km) > 0) x.km = c.km;
            if (x.min || x.km) out.push(x);
        };
        var done = function (sets, j) {
            return (sets || []).filter(function (s) { return Number(s.reps) > 0 && (j === undefined || s.from === j); }).map(function (s) { return { kg: s.kg, reps: s.reps }; });
        };
        var put = function (name, sets) { if (sets.length) out.push({ name: name, sets: sets }); };
        var added = function (j) { (fresh[j] || []).forEach(function (r) { if (r.kind === 'cardio') cardio(r.name, r); else put(r.name, done(r.sets)); }); };
        added(-1);
        log.forEach(function (e, j) {
            var own = shown[j];
            if (e.kind === 'cardio') cardio(e.name, own ? own[0] : e);
            else if (!own) put(e.name, done(e.sets));
            else {
                var parts = own.map(function (r) { return done(r.sets, j); }), all = [].concat.apply([], parts);
                var apart = parts.length > 1 && (all.length > LOG_SETS_MAX || parts.slice(0, -1).some(function (p, n) { return p.length !== own[n].from[j]; }));
                (apart ? parts : [all]).forEach(function (sets) { put(e.name, sets); });
            }
            added(j);
        });
        return out;
    }

    // Más de 12 series en una entrada no entran: las que sobran van en otra igual, para que no se corten.
    // El servidor guarda hasta 20 entradas: si partir una dejara afuera a otro ejercicio, queda entera.
    function logLimit(list) {
        var out = [], room = LOG_EX_MAX - (list || []).length;
        (list || []).forEach(function (e) {
            for (var rest = e; rest.sets && rest.sets.length > LOG_SETS_MAX && room > 0; room--) {
                out.push({ name: e.name, sets: rest.sets.slice(0, LOG_SETS_MAX) });
                rest = { name: e.name, sets: rest.sets.slice(LOG_SETS_MAX) };
            }
            out.push(rest);
        });
        return out;
    }

    // Las series de un ejercicio (o los renglones de un cardio), juntando sus entradas. Se comparan como las redondea el servidor.
    function logSets(list, key) {
        return (list || []).reduce(function (a, e) { return logKey(e) === key ? a.concat(e.kind === 'cardio' ? [e] : e.sets || []) : a; }, []);
    }
    function setSig(r) { return [r.kg, r.reps, r.min, r.km].map(function (n) { return Math.round((Number(n) || 0) * 10); }).join(); }
    function sameSets(a, b) { return a.length === b.length && a.every(function (r, i) { return setSig(r) === setSig(b[i]); }); }
    // Las de a que no están en b
    function lessSets(a, b) {
        var left = b.map(setSig);
        return a.filter(function (r) { var i = left.indexOf(setSig(r)); if (i >= 0) left.splice(i, 1); return i < 0; });
    }

    // Qué tiene un registro del día (mine) que no está en otro (theirs), ejercicio por ejercicio. same: los dos son del mismo
    // día de la rutina; ahí, si el otro tiene tantas series como este, o más, no le falta nada: pueden estar corregidas.
    function logMissing(theirs, mine, same) {
        var out = [], seen = {};
        (mine || []).forEach(function (e) {
            var key = logKey(e), all = logSets(mine, key), has = logSets(theirs, key);
            if (seen[key]) return;
            seen[key] = true;
            if (same && has.length >= all.length) return;
            var miss = lessSets(all, has);
            if (e.kind === 'cardio') out = out.concat(miss); else if (miss.length) out.push({ name: e.name, sets: miss });
        });
        return out;
    }

    // Lo registrado, como lo guarda el servidor (cleanSessionExercises), para comparar
    function logClean(list) {
        var n = function (v, max) { v = Number(v) || 0; return v >= 0 && v <= max ? Math.round(v * 10) / 10 : 0; };
        return (list || []).slice(0, LOG_EX_MAX).map(function (e) {
            var x = { name: String((e && e.name) || '').trim().slice(0, 60) };
            if (e && e.kind === 'cardio') {
                x.kind = 'cardio';
                if (n(e.min, 600)) x.min = n(e.min, 600);
                if (n(e.km, 500)) x.km = n(e.km, 500);
                return x.name && (x.min || x.km) ? x : null;
            }
            x.sets = ((e && e.sets) || []).slice(0, LOG_SETS_MAX).map(function (s) { return { kg: n(s && s.kg, 1000), reps: n(s && s.reps, Number(s && s.kg) ? 200 : 3600) }; }).filter(function (s) { return s.reps > 0; });
            return x.name && x.sets.length ? x : null;
        }).filter(Boolean);
    }

    // Un día, como llega: las series que pasan de 12 van en otra entrada
    function logRound(day) { return logClean(logLimit(day && day.exercises)); }

    // Dos días de la rutina hechos en la misma fecha viajan juntos: "Día A + Día B". El servidor corta el nombre en 60
    // letras, así que si no entran se acorta cada uno por igual.
    function joinDayNames(names) {
        var l = names.map(function (n) { return String(n || '').trim(); }).filter(function (n, i, all) { return n && all.indexOf(n) === i; }).slice(0, 3), full = l.join(' + ');
        return full.length <= 60 ? full : l.map(function (n) { return n.slice(0, l.length > 2 ? 18 : 28).trim(); }).join(' + ');
    }
    // Cómo puede haber quedado un nombre: entero, o acortado
    function dayForms(name) { return [name].concat([60, 28, 18].map(function (n) { return name.slice(0, n).trim(); })); }
    function hasDayName(full, name) {
        var f = String(full || ''), n = String(name || '').trim();
        return f === n || (!!n && dayForms(n).some(function (x) { return (' + ' + f + ' + ').indexOf(' + ' + x + ' + ') >= 0; }));
    }
    // Los días que hay en un nombre junto, en orden. known: los de la rutina, porque uno puede tener un + propio ("Pecho + Bíceps")
    function splitDayNames(full, known) {
        var l = (known || []).map(function (n) { return String(n || '').trim(); }).filter(Boolean).sort(function (a, b) { return b.length - a.length; });
        var s = l.reduce(function (s, n, i) {
            var x = dayForms(n).filter(function (x) { return s.indexOf(' + ' + x + ' + ') >= 0; })[0];
            return x ? s.replace(' + ' + x + ' + ', function () { return ' + \n' + i + ' + '; }) : s;
        }, ' + ' + String(full || '').trim() + ' + ');
        return s.split(' + ').filter(Boolean).map(function (x) { return x.charAt(0) === '\n' ? l[x.slice(1)] : x; });
    }

    // ── Lo que se le manda al coach de un día que cambió ──
    // El servidor guarda una sesión por fecha y se queda con la última, y el mismo día se puede cargar desde la app y desde
    // el link. Por eso cada envío lleva cómo estaba el día acá antes del cambio (was), y antes de mandar se mira cómo lo
    // tiene el coach: así va lo que cambió acá, también lo borrado, y queda lo que vino del otro lado.
    //
    // Un ejercicio. a: antes del cambio · m: cómo quedó · c: cómo lo tiene el coach · same: lo nuevo de los dos lados es del
    // mismo día de la rutina · link: el cambio se hizo en el link. Si los dos cambiaron lo mismo vale lo de la app.
    function applySets(a, m, c, same, link) {
        if (!a.length && !same) return c.concat(m);                    // de dos días distintos: van los dos
        if (!c.length) return link && sameSets(a, m) ? c : m;          // el coach no lo tiene: se le repone (desde el link, si lo tocó)
        if (sameSets(c, m) || sameSets(a, m)) return c;                // ya está, o acá no se tocó
        if (sameSets(c, a)) return m;                                  // lo tiene como estaba: va lo de acá, con lo borrado
        var top = link ? c : m, low = link ? m : c;
        if (!a.length) return low.length > top.length ? top.concat(lessSets(low, top).slice(top.length - low.length)) : top;
        if (a.length === m.length && a.length === c.length) return top.map(function (r, i) { return setSig(r) === setSig(a[i]) ? low[i] : r; });
        var out = top.slice(), more = lessSets(low, a);                // lo que el otro lado sumó, y lo que corrigió o sacó
        lessSets(a, low).forEach(function (g) {
            var i = out.map(setSig).indexOf(setSig(g));
            if (i < 0) more.shift(); else if (more.length) out[i] = more.shift(); else out.splice(i, 1);
        });
        return out.concat(more);
    }
    // ¿Llegó un envío del que no volvió la respuesta (tried)? El día viaja entero: si se ve algo de lo que cambiaba, llegó todo
    function logArrived(was, tried, his, known) {
        if (!tried || !his) return false;
        var days = function (d) { return splitDayNames(d && d.day_name, known); }, has = days(his), sent = days(tried), a = logRound(was), m = logRound(tried), c = his.exercises;
        var inside = function (x, y) { return !lessSets(x, y).length; };
        if (!sent.every(function (n) { return has.indexOf(n) >= 0; })) return false;
        var news = m.concat(a).filter(function (e) { return !sameSets(logSets(a, logKey(e)), logSets(m, logKey(e))); });
        // No cambiaba ninguna serie de las que guarda el servidor: lo dice el día nuevo, con su esfuerzo y su nota
        if (!news.length) return sent.some(function (n) { return days(was).indexOf(n) < 0; }) && ['rpe', 'note'].every(function (f) { var v = function (d) { return (d && d[f]) || ''; }; return v(tried) === v(was) || v(tried) === v(his); });
        return news.some(function (e) {
            var k = logKey(e), x = logSets(a, k), y = logSets(m, k), z = logSets(c, k), up = lessSets(y, x), down = lessSets(x, y);
            if (!up.length && !down.length) return sameSets(z, y);   // cambió solo el orden
            return inside(up, lessSets(z, x)) && inside(down, lessSets(x, z));
        });
    }
    // El día entero. was: cómo estaba antes del cambio (falta la primera vez) · mine: cómo quedó · his: cómo lo tiene el coach ·
    // o: { tried, link, known (los días de la rutina) }. Devuelve send, lo que hay que mandar (null: el coach ya lo tiene así),
    // y was, lo que se sabe que le había llegado de este lado.
    function applyDay(was, mine, his, o) {
        if (logArrived(was, o.tried, his, o.known)) was = o.tried;
        if (!his) return { send: mine, was: was || null };
        var days = function (d) { return splitDayNames(d && d.day_name, o.known); }, not = function (l) { return function (n) { return l.indexOf(n) < 0; }; };
        var A = days(was), M = days(mine), C = days(his);
        if (A.length && A.every(not(C))) { was = null; A = []; }       // no tiene ninguno de esos días: nunca le llegó, o se lo pisaron
        var newM = M.filter(not(A)), newC = C.filter(not(A)), same = newM.length || newC.length ? !newM.every(not(newC)) : true;
        var a = logRound(was), m = logRound(mine), c = his.exercises || [], out = [], seen = {};
        if (!o.link && was && !A.length && !a.length) same = false;    // de lo de acá no quedaba nada (se había borrado): lo que hay se sumó desde el link
        var calm = !!was && !newC.length && A.every(function (n) { return C.indexOf(n) >= 0; });   // del otro lado no se tocó nada
        c.concat(m, a).forEach(function (e) {
            var k = logKey(e);
            if (seen[k]) return;
            seen[k] = true;
            var x = logSets(a, k), z = logSets(c, k), rows = applySets(x, logSets(m, k), z, same, o.link);
            if (!sameSets(x, z)) calm = false;
            if (sameSets(rows, z)) c.forEach(function (e) { if (logKey(e) === k) out.push(e); });   // sin cambios: sus entradas, como están
            else if (e.kind === 'cardio') rows.forEach(function (r) { out.push(Object.assign({ name: e.name, kind: 'cardio' }, r.min ? { min: r.min } : {}, r.km ? { km: r.km } : {})); });
            else if (rows.length) out.push({ name: e.name, sets: rows.map(function (r) { return { kg: r.kg, reps: r.reps }; }) });
        });
        var gone = A.filter(not(M)), add = M.filter(not(C)), day = his.day_name;
        if (add.length || !C.every(not(gone))) day = joinDayNames(C.filter(not(gone)).concat(add));
        var r = { date: mine.date, day_name: calm ? mine.day_name : day, exercises: calm ? mine.exercises || [] : out };
        // El esfuerzo y la nota se anotan solo en el link: desde la app quedan los que hay
        ['rpe', 'note'].forEach(function (f) { var v = o.link && (mine[f] || '') !== ((was && was[f]) || '') ? mine[f] : his[f]; if (v) r[f] = v; });
        var sig = function (d) { return JSON.stringify([d.day_name || '', logRound(d).map(function (e) { return [logKey(e), logSets([e], logKey(e)).map(setSig)]; }), d.rpe || 0, d.note || '']); };
        return { send: sig(r) === sig(his) || (!o.link && m.length && !logClean(r.exercises).length) ? null : r, was: was || null };
    }

    // ── La cola de envíos al coach, y los días que se quedaron sin nada ──
    // out: un envío por link y fecha { token, payload (cómo quedó el día), was (cómo estaba antes de lo que falta mandar),
    //   tried (el último envío sin respuesta), at (cuándo entró), old (vino en una copia restaurada), maybe (con la app abierta en dos
    //   lados: lo que estuvo en la cola desde was y quizás mandó la otra, de lo más nuevo a lo más viejo) }.
    // gone: los días que el alumno borró o vació, y cómo los tiene el coach { token, date, was, tried, maybe, at (cuándo se borró), off
    //   (ya se vio qué hacer del lado del coach: goneNext) }. Si se vuelve a cargar, ese es el "antes". Va aparte de la cola: una
    //   versión anterior mandaría el día vacío.
    // born, en las dos: cuándo se cargó acá lo primero de ese día.
    var GONE_MAX = 30, GONE_DAYS = 60;   // el coach ve los últimos 30 entrenos: unas 8 semanas de quien entrena 4 días
    // ¿Hay algo anotado ese día? Cuenta también lo que el servidor no guarda (0 repeticiones, o más de 200 con peso): el día le llega igual
    function hasSets(day) { return !!day && (day.exercises || []).some(function (e) { return e.kind === 'cardio' || (e.sets || []).length > 0; }); }
    function dayOf(token, date) { return function (x) { return !!x && x.token === token && (x.payload || x).date === date; }; }
    function other(is) { return function (x) { return !is(x); }; }
    function emptyDay(date) { return { date: date, day_name: '', exercises: [] }; }
    // Cambió un día. before y after: cómo estaba y cómo quedó, para ese coach. Con varios cambios sin mandar vale el primer "antes".
    // o.born: cuándo se cargó acá lo primero de ese día · o.twin: la app está abierta también en otro lado, que puede estar mandando justo
    // ahora lo que había en la cola · o.mine: lo que esta copia había anotado de ese día (boxNote)
    function boxChange(box, token, before, after, now, o) {
        o = o || {};
        if (o.twin && o.mine) { box = boxMine(box, o.mine, before || o.mine.payload, now); if (!hasSets(before) && !box.out.concat(box.gone).some(dayOf(token, after.date))) before = o.mine.was; }
        var is = dayOf(token, after.date), p = box.out.filter(is)[0], g = box.gone.filter(is)[0] || {};
        var from = p ? { old: p.old, was: p.was || (p.old ? p.payload : undefined), tried: p.tried, maybe: o.twin ? boxSeen(p.payload, p.maybe) : p.maybe } : hasSets(before) ? { was: before } : { was: g.was, tried: g.tried, maybe: g.maybe };
        var out = box.out.filter(other(is)), gone = box.gone.filter(other(is)), first = Math.min.apply(null, [(p || g).born, o.born].filter(Boolean));
        if (isFinite(first)) from.born = first;
        if (hasSets(after)) out.push(Object.assign({ token: token, payload: after, at: now }, from));
        else if (from.was || from.tried || from.maybe) gone.push(Object.assign({ token: token, date: after.date, at: now }, from, { old: undefined }));
        return { out: out, gone: boxGone(gone, now) };
    }
    function boxGone(gone, now) { return gone.filter(function (x) { return x && now - x.at < GONE_DAYS * 864e5; }).slice(-GONE_MAX); }
    // Está por salir: se anota antes, por si la app se cierra en el medio o la respuesta no vuelve
    function boxTry(box, it, was) {
        var sent = JSON.stringify(it.payload), is = dayOf(it.token, it.payload.date);
        return { out: box.out.map(function (x) { return is(x) && JSON.stringify(x.payload) === sent ? Object.assign({}, x, { was: was || undefined, tried: it.payload, maybe: undefined }) : x; }), gone: box.gone };
    }
    // El servidor contestó que no lo guardó: ese intento no cuenta
    function boxBack(box, it) {
        var sent = JSON.stringify(it.payload), is = dayOf(it.token, it.payload.date);
        var back = function (x) { return is(x) && JSON.stringify(x.tried) === sent ? Object.assign({}, x, { was: it.was || (it.old ? it.payload : undefined), tried: it.tried, maybe: it.maybe }) : x; };
        return { out: box.out.map(function (x) { return is(x) && JSON.stringify(x.payload) === sent ? it : back(x); }), gone: box.gone.map(back) };
    }
    // Le llegó: sale de la cola. Si mientras tanto el día volvió a cambiar, lo que sigue parte de lo que le llegó
    function boxSent(box, it) {
        var sent = JSON.stringify(it.payload), is = dayOf(it.token, it.payload.date), got = { was: it.payload, tried: undefined, old: undefined, maybe: undefined };
        return {
            out: box.out.filter(function (x) { return !is(x) || JSON.stringify(x.payload) !== sent; }).map(function (x) { return is(x) ? Object.assign({}, x, got) : x; }),
            gone: box.gone.map(function (x) { return is(x) ? Object.assign({}, x, got) : x; })
        };
    }
    function boxSeen() {
        var seen = {}, l = Array.prototype.concat.apply([], arguments).filter(function (d) { var k = JSON.stringify(d), n = hasSets(d) && !seen[k]; seen[k] = true; return n; }).slice(0, 6);
        return l.length ? l : undefined;
    }
    // Con la app abierta en dos lados la cola es una sola, y cada copia la escribe entera: si escriben las dos en el mismo instante,
    // queda lo de una. Por eso cada copia anota aparte cada día que dejó en la cola o que mandó (boxNote: payload, cómo lo dejó, y was,
    // lo que se sabe que le llegó). Antes de mandar o de volver a cambiarlo, si el día ya no está así (day: cómo está ahora) y en la cola
    // no figura, boxMine lo pone. Si la otra ya lo mandó no se repite: se mira qué tiene el coach. Que un día falte no dice que se borró:
    // eso lo repone solo la copia donde se borró
    function boxNote(box, token, day, now, sent) {
        var it = box.out.concat(box.gone).filter(dayOf(token, day.date))[0] || {};
        return Object.assign({ token: token, payload: day, at: now }, sent ? { was: sent } : { was: it.was, tried: it.tried, old: it.old, maybe: it.maybe }, { born: it.born });
    }
    function boxMine(box, mine, day, now) {
        var is = dayOf(mine.token, day.date), it = box.out.filter(is)[0], sig = JSON.stringify, from = { was: mine.was, tried: mine.tried, born: mine.born }, had = [mine.payload].concat(mine.maybe || []);
        if (!it && sig(day) === sig(mine.was)) return box;
        if (it) {
            var knows = it.tried || sig(it.was) === sig(mine.was) || (it.maybe || []).some(function (v) { return sig(v) === sig(mine.payload); });
            if (knows || !hasSets(day)) return sig(it.payload) === sig(day) ? box : boxChange(box, mine.token, null, day, now, { twin: true });
            had = [it.payload, it.was].concat(it.maybe || [], had);
        }
        if (hasSets(day)) return { out: box.out.filter(other(is)).concat(Object.assign({ token: mine.token, payload: day, at: now, old: mine.old, maybe: boxSeen(day, had) }, from)), gone: box.gone.filter(other(is)) };
        if (hasSets(mine.payload) || box.gone.some(is) || !(mine.was || mine.tried || mine.maybe)) return box;
        return { out: box.out, gone: boxGone(box.gone.concat(Object.assign({ token: mine.token, date: day.date, at: mine.at, maybe: mine.maybe }, from)), now) };
    }
    // Cuál de esas versiones le llegó: la más parecida a lo que tiene el coach, y si da lo mismo, la más vieja. Esa es el "antes". La de
    // ahora, solo si el coach la tiene entera: si le falta algo, es lo que hay que mandar.
    function boxSure(it, his, known) {
        if (!his || !it.maybe) return it;
        var days = function (d) { return splitDayNames(d && d.day_name, known); }, c = logRound(his), C = days(his), best, min = Infinity;
        [it.was].concat(it.tried || [], it.maybe.slice().reverse()).forEach(function (v) {
            var a = logRound(v), A = days(v), less = A.filter(function (x) { return C.indexOf(x) < 0; }).length, more = C.filter(function (x) { return A.indexOf(x) < 0; }).length;
            a.concat(c).map(logKey).filter(function (k, i, all) { return all.indexOf(k) === i; }).forEach(function (k) { var x = logSets(a, k), y = logSets(c, k); less += lessSets(x, y).length; more += lessSets(y, x).length; });
            if (less + more < min && !(less && JSON.stringify(v) === JSON.stringify(it.payload))) { min = less + more; best = v; }
        });
        return Object.assign({}, it, { was: best, tried: undefined, old: undefined, maybe: undefined });
    }
    // Lo que el coach tiene y lo que falta de un día guardado en una copia: ahí no se sabe qué le llegó después
    function logUnion(his, mine) {
        var same = hasDayName(his.day_name, mine.day_name), more = logMissing(his.exercises, logRound(mine), same);
        return more.length ? Object.assign({}, mine, his, { day_name: same ? his.day_name : joinDayNames([his.day_name, mine.day_name]), exercises: (his.exercises || []).concat(more) }) : his;
    }
    // ¿Un día más viejo que los que muestra el link (list: los últimos 30 entrenos, del más nuevo al más viejo)?
    function dayFar(list, date) { return list.length >= 30 && date < list[list.length - 1].date; }
    // Un día mirado suelto (one: { session, total }). De los más viejos el servidor ya no guarda qué se hizo: solo total, el volumen y las
    // series. Si alguno de estos (days, cómo estaba en este teléfono) da lo mismo, el día era ese. undefined: no se puede saber
    function dayWhole(one, days) {
        if (!one.total || (one.session && one.session.exercises)) return one.session;
        var it = days.filter(function (d) {
            var sets = logRound(d).reduce(function (a, e) { return a.concat(e.sets || []); }, []), kg = sets.reduce(function (a, s) { return a + s.kg * s.reps; }, 0);
            return !!d && sets.length === one.total[1] && Math.abs(kg - one.total[0]) <= 1;
        })[0];
        return it && Object.assign({ date: it.date, day_name: it.day_name || '' }, one.session, { exercises: logRound(it) });
    }
    // Qué hacer con un envío, visto lo que tiene el coach (list, y one si ese día se miró suelto): send y was, como applyDay, y at, la
    // versión que se vio; o none: ese día no se ve, y no se va a poder saber nunca cómo está. Uno de una copia espera (wait).
    function boxNext(it, list, known, one) {
        var day = it.payload, seen = one ? one.session : list.filter(function (s) { return s.date === day.date; })[0], his = seen, at = (seen && seen.at) || null;
        if (dayFar(list, day.date)) his = one ? dayWhole(one, [it.was, it.tried, day]) : undefined;
        if (his === undefined && dayFar(list, day.date)) return it.old ? { wait: true } : { none: true };
        it = boxSure(it, his, known);
        var got = logArrived(it.was, it.tried, his, known), was = got ? it.tried : it.was, base = it.old && his && !got ? logUnion(his, was || day) : his;
        var r = it.old && !was ? { send: his ? base : day, was: null } : applyDay(was, day, base, { tried: it.tried, known: known });
        if (base !== his && !r.send) r.send = base;
        return { send: r.send === his ? null : r.send, was: r.was, at: at };
    }

    // ── Un día que acá se borró o se vació: su coach deja de verlo ──
    // Sale solo de gone, que nace de lo que el alumno borró (boxChange); nunca de que un día falte. De lo que tiene el coach se saca lo
    // que le había llegado de este teléfono: si no queda nada, se borra (erase), y si queda algo del link se manda eso (send). Si no:
    //   drop: el coach no tiene nada, se olvida · wait: hay un envío sin respuesta que todavía puede llegar.
    //   keep: no se toca, y se sigue recordando por si se vuelve a cargar. Es así si del otro lado se guardó después de borrarlo, si
    //   estaba desde antes de que acá se cargara (born: lo cargó otro teléfono), si nada de lo que hay es de este teléfono, o si el
    //   servidor ya no guarda qué se hizo ese día y el total no es el de lo que se borró (dayWhole).
    // clock: { now: la hora del teléfono, skew: cuánto adelanta a la del servidor }
    var SLACK = 60e3, LATE = 36e5;
    function goneNext(g, list, known, one, clock) {
        var seen = one ? one.session && dayWhole(one, [g.was, g.tried]) : list.filter(function (s) { return s.date === g.date; })[0], flying = (hasSets(g.tried) || g.maybe) && clock.now - g.at <= LATE;
        if (!seen && !(one && one.total)) return flying ? { wait: true } : { drop: true };
        var at = seen ? Date.parse(seen.at) + clock.skew : 0;
        if (!seen || at > g.at + SLACK || (g.born && at < g.born - SLACK)) return { keep: true };
        g = boxSure(g, seen, known);
        var r = applyDay(g.was, emptyDay(g.date), seen, { tried: g.tried, known: known }), left = r.send, rest = !!left && (logRound(left).length || left.rpe || left.note);
        if (rest) left.day_name = left.day_name || seen.day_name;
        // ¿Salió algo de lo que había? Un día sin ninguna serie de las que guarda el servidor (0 repeticiones, o más de 200 con peso) se conoce por el nombre
        var same = !!left && JSON.stringify(logRound(left)) === JSON.stringify(logRound(seen));
        if (!left || same && (logRound(r.was).length || rest && left.day_name === seen.day_name)) return flying ? { wait: true } : { keep: true };
        return Object.assign({ was: r.was, at: seen.at || null }, rest ? { send: left } : { erase: true });
    }
    // Está por salir (try), el servidor contestó que cambió en el medio y no lo hizo (back), o quedó resuelto (done): how, 'keep' o 'rest'
    // (el coach se quedó solo con lo del link); si no, el coach no tiene nada de ese día y se olvida
    function goneTry(box, g, was) { return goneMap(box, g, { was: was || undefined, tried: emptyDay(g.date), maybe: undefined }); }
    function goneBack(box, g) { return goneMap(box, g, { was: g.was, tried: g.tried, maybe: g.maybe }); }
    function goneDone(box, g, how) { return how ? goneMap(box, g, Object.assign({ off: true }, how === 'rest' ? { was: emptyDay(g.date), tried: undefined, maybe: undefined } : {})) : { out: box.out, gone: box.gone.filter(other(sameGone(g))) }; }
    function sameGone(g) { var is = dayOf(g.token, g.date); return function (x) { return is(x) && x.at === g.at; }; }   // si se vació de nuevo, es otro
    function goneMap(box, g, with_) { return { out: box.out, gone: box.gone.map(function (x) { return sameGone(g)(x) ? Object.assign({}, x, with_) : x; }) }; }

    // Series para precargar al registrar: las de la última vez que hizo ese
    // ejercicio o, si nunca lo registró, las del plan (series × reps @ kg; '8-12' → 8).
    // day e i: el día completo y cuál de sus tarjetas es, para el ejercicio que está repetido.
    function prefillSets(name, sessions, plan, day, i) {
        var list = sessions || [], cards = day || [{ name: name, sets: plan && plan.sets }];
        for (var j = 0; j < list.length; j++) {
            var row = logRows(cards, list[j] && list[j].exercises)[i || 0];
            if (!row) continue;
            // De una vez con más entradas que tarjetas, solo la suya
            return row.sets.slice(0, row.own).map(function (s) { return { kg: Number(s.kg) || 0, reps: Number(s.reps) || 0 }; });
        }
        var n = plannedSets(plan);
        var m = String((plan && plan.reps) || '').match(/\d+/);
        var reps = m ? parseInt(m[0], 10) : 0, kg = Number(plan && plan.kg) || 0;
        var out = [];
        for (var k = 0; k < n; k++) out.push({ kg: kg, reps: reps });
        return out;
    }

    // Un .zip sin comprimir, para bajar varias fotos juntas (ya vienen comprimidas). files: [{ name, date, bytes }], con
    // nombres sin acentos. Devuelve los pedazos en orden: el encabezado de cada una, sus bytes, y el índice al final.
    function zipParts(files) {
        var out = [], index = [], at = 0;
        function num(n, len) { var b = []; for (; len--; n = Math.floor(n / 256)) b.push(n % 256); return b; }
        files.forEach(function (f) {
            var name = f.name.split('').map(function (ch) { return ch.charCodeAt(0); }), d = String(f.date).split('-'), size = f.bytes.length;
            // Versión, opciones, sin comprimir, hora (12:00), fecha, control, tamaños y largo del nombre: van en los dos lados
            var head = [].concat(num(20, 2), num(0, 2), num(0, 2), num(12 << 11, 2), num(((d[0] - 1980) << 9) | (d[1] << 5) | d[2], 2), num(crc32(f.bytes), 4), num(size, 4), num(size, 4), num(name.length, 2), num(0, 2));
            var local = num(0x04034b50, 4).concat(head, name);
            out.push(new Uint8Array(local), f.bytes);
            index = index.concat(num(0x02014b50, 4), num(20, 2), head, num(0, 10), num(at, 4), name);
            at += local.length + size;
        });
        out.push(new Uint8Array(index.concat(num(0x06054b50, 4), num(0, 4), num(files.length, 2), num(files.length, 2), num(index.length, 4), num(at, 4), num(0, 2))));
        return out;
    }
    var CRC_TABLE = [];
    function crc32(bytes) {
        for (var n = CRC_TABLE.length; n < 256; n++) {
            var c = n;
            for (var k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
            CRC_TABLE.push(c);
        }
        var x = -1;
        for (var i = 0; i < bytes.length; i++) x = (x >>> 8) ^ CRC_TABLE[(x ^ bytes[i]) & 255];
        return (x ^ -1) >>> 0;
    }

    // ── Lo guardado y lo que está en pantalla ──
    // Con qué se reconoce cada elemento de una lista: su id (o lo que diga key) y, si se repite, qué repetición
    // es. Lo que no tiene id se reconoce por su contenido. Con key = true, por su posición.
    function listKeys(list, key) {
        var seen = Object.create(null);
        return (list || []).map(function (x, i) {
            if (key === true) return 'p' + i;
            var k = key ? key(x) : x && x.id;
            k = k === undefined || k === null || k === '' ? 'j' + JSON.stringify(x) : 'k' + k;
            seen[k] = (seen[k] || 0) + 1;
            return seen[k] > 1 ? k + '\n' + seen[k] : k;
        });
    }

    // Deja a igual que b sin cambiar de objeto: las ventanas abiertas siguen apuntando a lo mismo.
    // key vale para la primera lista; con true (por posición), también para las de adentro.
    function graft(a, b, key) {
        if (a === b || !a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return b;
        var old = Object.create(null), deep = key === true ? true : undefined;
        if (Array.isArray(b)) {
            listKeys(a, key).forEach(function (k, i) { old[k] = a[i]; });
            var next = listKeys(b, key).map(function (k, i) { return graft(old[k], b[i], deep); });
            a.length = 0;
            next.forEach(function (x) { a.push(x); });
            return a;
        }
        Object.keys(a).forEach(function (k) { old[k] = a[k]; delete a[k]; });
        Object.keys(b).forEach(function (k) { a[k] = graft(old[k], b[k], deep); });
        return a;
    }

    // ── La app abierta en dos lados ──
    // Une una lista que cambió en dos copias de la app. base: lo último que las dos tenían igual; mine: lo de esta
    // copia; disk: lo que guardó la otra. De cada elemento vale lo mío si lo cambié acá, y si no lo del disco.
    // Lo que falta en el disco se va solo si gone(clave) dice que se borró a propósito: si no, lo pisó una versión
    // anterior de la app, que no une. Y lo borrado a propósito no vuelve porque esa versión lo reponga.
    // Una clave que empieza con = o ~ es un nombre y no un id: puede volver a usarse, así que nunca se descarta. Con
    // ~ dos cosas distintas pueden llamarse igual: si cada copia agregó la suya, quedan las dos.
    function mergeList(base, mine, disk, key, gone) {
        var str = JSON.stringify, was = Object.create(null), have = Object.create(null), kept = Object.create(null);
        var mk = listKeys(mine, key), out = [], keys = [];
        listKeys(base, key).forEach(function (k, i) { was[k] = str(base[i]); });
        mk.forEach(function (k, i) { have[k] = i; });
        listKeys(disk, key).forEach(function (k, i) {
            var x = disk[i], m = mine[have[k]];
            if (have[k] === undefined) {
                if (was[k] !== undefined || (!/^(j|k[=~])/.test(k) && gone(k))) return;   // se borró acá
            } else if (str(m) !== was[k] && str(m) !== str(x)) {
                if (was[k] === undefined && k.charAt(1) === '~') { out.push(x); keys.push(''); return; }
                x = m;
            }
            kept[k] = 1; out.push(x); keys.push(k);
        });
        // Lo que está solo acá, en su lugar: antes de lo que le sigue y, entre lo nuevo de los dos lados, lo último primero
        for (var i = mk.length - 1, next = null; i >= 0; i--) {
            var k = mk[i];
            if (!kept[k]) {
                if (str(mine[i]) === was[k] && gone(k)) continue;   // lo borró la otra copia
                var at = next === null ? out.length : keys.indexOf(next), id = Number((mine[i] || {}).id);
                while (at > 0 && have[keys[at - 1]] === undefined && Number((out[at - 1] || {}).id) < id) at--;
                out.splice(at, 0, mine[i]); keys.splice(at, 0, k);
            }
            next = k;
        }
        return out;
    }

    // Lo mismo con un objeto, campo por campo: si las dos copias cambiaron el mismo, vale el mío, que es el último.
    // Las listas de adentro valen enteras; con live (un entreno en curso) van por posición, y un campo vacío que
    // nadie tocó no tapa lo anotado en la otra. Con soft, el disco lo escribió una versión anterior de la app: lo
    // que ahí está vacío no borra lo de acá.
    function merge3(base, mine, disk, live, soft) {
        var str = JSON.stringify, obj = function (x) { return !!x && typeof x === 'object'; };
        var none = function (x) { return x === undefined || x === null || x === '' || x === false; };
        if (soft && none(disk)) return mine;
        var same = str(mine) === str(base) || (live && base === undefined && none(mine)), list = Array.isArray(mine);
        if (!obj(mine) || !obj(disk) || list !== Array.isArray(disk) || (list && !live) || (same && !soft)) return same ? disk : mine;
        var out = list ? [] : {};
        Object.keys(disk).concat(Object.keys(mine).filter(function (k) { return !(k in disk); })).forEach(function (k) {
            var v = merge3(obj(base) ? base[k] : undefined, mine[k], disk[k], live, soft);
            if (v === undefined) return;
            if (list) out.push(v); else out[k] = v;
        });
        return out;
    }

    // ── Registro del período (opcional, solo mujeres; los datos quedan en el teléfono) ──
    // No cambia el entrenamiento: entrenar según la fase no dio ventaja en músculo ni
    // fuerza (D'Souza…Phillips, MSSE 2026; Colenso-Semple 2023). Sirve para la salud:
    // que el período falte 3 meses o más (amenorrea) es señal de comer poco para lo que se
    // entrena (consenso REDs del COI, 2023), y ciclos de más de 35 días también se
    // consultan. starts: fechas 'YYYY-MM-DD' de inicio. Devuelve null sin datos o
    // { last, daysSince, avg, lastLen, next, missing, long }.
    var CYCLE_MISSING_DAYS = 90, CYCLE_LONG_DAYS = 35;
    function cycleStatus(starts, today) {
        var seen = {}, list = [];
        (starts || []).forEach(function (s) {
            if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(dayNum(s)) || seen[s]) return;
            seen[s] = 1; list.push(s);
        });
        var t = dayNum(today);
        list = list.filter(function (s) { return dayNum(s) <= t; }).sort().reverse();
        if (!list.length) return null;
        var lens = [];
        for (var i = 0; i + 1 < list.length && lens.length < 6; i++) lens.push(dayNum(list[i]) - dayNum(list[i + 1]));
        // Para el promedio, solo ciclos plausibles (un período sin registrar duplica el largo)
        var ok = lens.filter(function (n) { return n >= 15 && n <= 60; });
        var avg = ok.length ? Math.round(ok.reduce(function (a, b) { return a + b; }, 0) / ok.length) : null;
        var daysSince = t - dayNum(list[0]);
        var next = null;
        if (avg) { var d = new Date(Date.parse(list[0] + 'T12:00:00Z') + avg * DAY_MS); next = d.toISOString().slice(0, 10); }
        return {
            last: list[0], daysSince: daysSince, avg: avg, lastLen: lens.length ? lens[0] : null, next: next,
            missing: daysSince >= CYCLE_MISSING_DAYS,
            long: lens.length > 0 && lens[0] > CYCLE_LONG_DAYS && lens[0] < CYCLE_MISSING_DAYS
        };
    }

    return {
        cycleStatus: cycleStatus,
        localDateStr: localDateStr,
        isoWeek: isoWeek,
        topSet: topSet,
        exerciseTrend: exerciseTrend,
        prefillSets: prefillSets,
        plannedSets: plannedSets,
        logRows: logRows,
        logMerge: logMerge,
        logLimit: logLimit,
        logMissing: logMissing,
        logClean: logClean,
        joinDayNames: joinDayNames,
        hasDayName: hasDayName,
        splitDayNames: splitDayNames,
        applyDay: applyDay,
        boxChange: boxChange,
        boxGone: boxGone,
        boxTry: boxTry,
        boxBack: boxBack,
        boxSent: boxSent,
        boxMine: boxMine,
        boxNote: boxNote,
        dayFar: dayFar,
        dayWhole: dayWhole,
        boxNext: boxNext,
        emptyDay: emptyDay,
        goneNext: goneNext,
        goneTry: goneTry,
        goneBack: goneBack,
        goneDone: goneDone,
        listKeys: listKeys,
        graft: graft,
        mergeList: mergeList,
        merge3: merge3,
        cardioWeek: cardioWeek,
        cardioMinuteWeight: cardioMinuteWeight,
        cardioDailyAvg: cardioDailyAvg,
        maxHrEstimate: maxHrEstimate,
        cardioMetFromSpeed: cardioMetFromSpeed,
        sessionRpe: sessionRpe,
        sessionLoad: sessionLoad,
        cardioTotals: cardioTotals,
        cardioWeeks: cardioWeeks,
        cardioMonths: cardioMonths,
        cardioLoadTrend: cardioLoadTrend,
        cardioRecords: cardioRecords,
        RUN_PLANS: RUN_PLANS,
        RUN_KIND_MET: RUN_KIND_MET,
        runSegments: runSegments,
        runSessionSec: runSessionSec,
        runSessionRunSec: runSessionRunSec,
        runSessionMet: runSessionMet,
        runSegmentAt: runSegmentAt,
        runPlanNext: runPlanNext,
        runPlanSession: runPlanSession,
        trackSummary: trackSummary,
        oracleFindings: oracleFindings,
        ORACLE_ORDER: ORACLE_ORDER,
        importSport: importSport,
        sessionPerf: sessionPerf,
        performanceSignals: performanceSignals,
        planMuscleSets: planMuscleSets,
        adjustMuscleVolume: adjustMuscleVolume,
        MUSCLES: MUSCLES,
        muscleTargets: muscleTargets,
        muscleSets: muscleSets,
        maintenanceOf: maintenanceOf,
        weightTrend: weightTrend,
        adaptiveTDEE: adaptiveTDEE,
        platesPerSide: platesPerSide,
        warmupSets: warmupSets,
        exerciseGear: exerciseGear,
        workingWeight: workingWeight,
        lastExerciseEntry: lastExerciseEntry,
        dumbbellGrid: dumbbellGrid,
        seenStep: seenStep,
        loadStep: loadStep,
        nextLoad: nextLoad,
        pushLoad: pushLoad,
        effectiveWeeks: effectiveWeeks,
        daysAgo: daysAgo,
        inLastDays: inLastDays,
        decimalText: decimalText,
        amountValue: amountValue,
        decimalValue: decimalValue,
        convertLoad: convertLoad,
        convertSessionsUnit: convertSessionsUnit,
        typedLoad: typedLoad,
        setTypedLoad: setTypedLoad,
        commaSuspects: commaSuspects,
        validBarcode: validBarcode,
        offToFood: offToFood,
        calcTDEE: calcTDEE,
        calcMacros: calcMacros,
        proteinWeight: proteinWeight,
        formatPortion: formatPortion,
        calcDailyBalance: calcDailyBalance,
        calc1RM: calc1RM,
        cardioKcal: cardioKcal,
        strengthKcal: strengthKcal,
        workedMinutes: workedMinutes,
        zipParts: zipParts
    };
});
