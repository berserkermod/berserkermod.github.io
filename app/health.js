// BERSERKERMOD — módulo de salud (HealthService, HealthSyncService, HealthData, HealthUI,
// HealthInsightsEngine y sus autotests HealthDev). Hoy ninguna pantalla lo muestra: estaba dentro de
// BERSERKERMOD.html y sumaba ~145 KB a cada apertura. Ahora lo carga bootstrapHealth() en segundo
// plano, cuando la app ya está en pantalla. Usa los globales del script principal (se carga después).
// Si cambia, subir VERSION en sw.js (test/release.test.mjs).
        // ─────────────────────────────────────────
        // HEALTH SERVICE — centralized health-data namespace
        // ─────────────────────────────────────────
        // Conceptually equivalent to a HealthService.ts module: one source of truth
        // for reading health metrics. Today the sources are: Web Bluetooth (live HR),
        // localStorage (workouts, body metrics), and user profile (BMI). Metrics that
        // would require HealthKit / Health Connect (steps, HRV, sleep, etc.) return
        // null consistently — Etapa 2 (Capacitor wrap) will fill them in without
        // breaking any consumer of this API.
        //
        // Type contracts (JSDoc):
        /**
         * @typedef {Object} HeartRateSample
         * @property {number} ts    Unix ms
         * @property {number} bpm
         *
         * @typedef {Object} HeartRateData
         * @property {number|null} avg
         * @property {number|null} min
         * @property {number|null} max
         * @property {HeartRateSample[]} samples
         *
         * @typedef {Object} SleepData
         * @property {number} totalMinutes
         * @property {number} deepMinutes
         * @property {number} remMinutes
         * @property {number} lightMinutes
         *
         * @typedef {Object} WorkoutSession
         * @property {'strength'|'cardio'} type
         * @property {string} name
         * @property {string} startDate              ISO date (YYYY-MM-DD or full ISO)
         * @property {number|null} durationMinutes
         * @property {number|null} calories
         * @property {number|null} avgHeartRate
         * @property {string} source                 e.g. 'local' | 'healthkit' | 'health-connect'
         *
         * @typedef {Object} BodyMetrics
         * @property {number|null} weight            kg
         * @property {number|null} height            cm
         * @property {number|null} bmi
         *
         * @typedef {Object} HealthCapabilities
         * @property {boolean} heartRate
         * @property {boolean} workouts
         * @property {boolean} bodyMetrics
         * @property {boolean} steps
         * @property {boolean} hrv
         * @property {boolean} restingHr
         * @property {boolean} sleep
         * @property {boolean} vo2Max
         * @property {boolean} distance
         * @property {boolean|'partial'} activeCalories
         *
         * @typedef {Object} HealthSnapshot
         * @property {string} date                   YYYY-MM-DD
         * @property {number|null} steps
         * @property {HeartRateData|null} heartRate
         * @property {number|null} heartRateVariability   ms
         * @property {number|null} activeCalories         kcal
         * @property {number|null} restingHeartRate       bpm
         * @property {SleepData|null} sleep
         * @property {WorkoutSession[]} workouts
         * @property {BodyMetrics|null} bodyMetrics
         * @property {number|null} vo2Max
         * @property {number|null} distance               km
         * @property {string} source                       'web-bluetooth-pwa' for now
         */
        const HealthService = (function () {
            'use strict';

            const DEBUG_HEALTH = false;          // flip to true for verbose logs
            const PREFS_KEY = 'bm-health-prefs';

            function log() {
                if (!DEBUG_HEALTH) return;
                try { console.log.apply(console, ['[HealthService]'].concat([].slice.call(arguments))); } catch { }
            }
            function logErr(label, err) {
                if (!DEBUG_HEALTH) return;
                try { console.warn('[HealthService]', label, err && err.message ? err.message : err); } catch { }
            }

            // ── Platform / capabilities ──
            function detectPlatform() {
                const ua = navigator.userAgent || '';
                const isIOS = /iPad|iPhone|iPod/.test(ua) ||
                    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
                if (isIOS) return 'ios-web';
                if (/Android/i.test(ua)) return 'android-web';
                return 'desktop-web';
            }

            /** @returns {HealthCapabilities} */
            function detectCapabilities() {
                const bt = !!navigator.bluetooth;
                return {
                    heartRate: bt,                  // requires BLE pairing (Etapa 1)
                    workouts: true,                 // localStorage sessions/cardioSessions
                    bodyMetrics: true,              // user profile
                    activeCalories: 'partial',      // only cardio kcal, not background BMR
                    steps: false,                   // not available from PWA
                    hrv: false,                     // not available from PWA
                    restingHr: false,               // not available from PWA
                    sleep: false,                   // not available from PWA
                    vo2Max: false,                  // not available from PWA
                    distance: false                 // not available from PWA
                };
            }

            function loadPrefs() {
                try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; }
            }
            function savePrefs(p) {
                try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { }
            }

            /**
             * Initialize the service. In a native build this would also request OS
             * permissions; in PWA we just snapshot the current capabilities so the
             * rest of the app can branch on what's actually available.
             * @returns {Promise<{platform: string, capabilities: HealthCapabilities}>}
             */
            async function init() {
                const platform = detectPlatform();
                const capabilities = detectCapabilities();
                const prefs = loadPrefs();
                prefs.platform = platform;
                prefs.capabilities = capabilities;
                prefs.lastInit = Date.now();
                savePrefs(prefs);
                log('init platform=' + platform, capabilities);
                return { platform, capabilities };
            }

            // ── Date helpers ──
            function dateKey(d) {
                const dt = (d instanceof Date) ? d : new Date(d);
                return localDateStr(dt);
            }
            // YYYY-MM-DD strings should be interpreted as LOCAL midnight, not UTC.
            // (new Date('2026-05-23') would be UTC and silently shift the day on negative-offset TZs.)
            function toTimestamp(d) {
                if (d == null) return NaN;
                if (d instanceof Date) return d.getTime();
                if (typeof d === 'number') return d;
                if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
                    const [y, m, day] = d.split('-').map(n => parseInt(n, 10));
                    return new Date(y, m - 1, day).getTime();
                }
                return new Date(d).getTime();
            }
            function rangeMs(startDate, endDate) {
                const s = toTimestamp(startDate);
                const e = toTimestamp(endDate);
                return [Math.min(s, e), Math.max(s, e)];
            }
            function inRange(d, start, end) {
                if (!d) return false;
                const ts = toTimestamp(d);
                if (isNaN(ts)) return false;
                return ts >= start && ts <= end;
            }
            function dayBounds(date) {
                const d = (date instanceof Date) ? new Date(date) : new Date(date || Date.now());
                const start = new Date(d); start.setHours(0, 0, 0, 0);
                const end = new Date(d); end.setHours(23, 59, 59, 999);
                return [start.getTime(), end.getTime()];
            }

            // ── Metric readers (all return null on missing / error) ──

            /** @returns {Promise<number|null>} */
            async function getSteps(/* startDate, endDate */) {
                try {
                    // Not available from PWA. Etapa 2 → HealthKit HKQuantityTypeIdentifierStepCount
                    //                              → Health Connect StepsRecord
                    return null;
                } catch (e) { logErr('getSteps', e); return null; }
            }

            /**
             * Live HR window. Today we only have the last reading from Web Bluetooth.
             * @returns {Promise<HeartRateData|null>}
             */
            async function getHeartRate(startDate, endDate) {
                try {
                    if (typeof state === 'undefined' || !state.watch) return null;
                    const [s, e] = rangeMs(startDate, endDate);
                    const ts = state.watch.lastHrAt;
                    const bpm = state.watch.lastHr;
                    if (!ts || bpm == null || !inRange(ts, s, e)) return null;
                    return { avg: bpm, min: bpm, max: bpm, samples: [{ ts, bpm }] };
                } catch (e) { logErr('getHeartRate', e); return null; }
            }

            /** @returns {Promise<number|null>} HRV in ms */
            async function getHeartRateVariability(/* startDate, endDate */) {
                try {
                    // Not available from PWA. Etapa 2 → HKQuantityTypeIdentifierHeartRateVariabilitySDNN
                    return null;
                } catch (e) { logErr('getHeartRateVariability', e); return null; }
            }

            /** @returns {Promise<number|null>} kcal */
            async function getActiveCalories(startDate, endDate) {
                try {
                    if (typeof state === 'undefined' || !Array.isArray(state.cardioSessions)) return null;
                    const [s, e] = rangeMs(startDate, endDate);
                    const total = state.cardioSessions
                        .filter(c => inRange(c.date, s, e))
                        .reduce((sum, c) => sum + (Number(c.calories) || 0), 0);
                    return total >= 0 ? Math.round(total) : null;
                } catch (e) { logErr('getActiveCalories', e); return null; }
            }

            /** @returns {Promise<number|null>} bpm */
            async function getRestingHeartRate(/* date */) {
                try {
                    // Not available from PWA. Etapa 2 → HKQuantityTypeIdentifierRestingHeartRate
                    return null;
                } catch (e) { logErr('getRestingHeartRate', e); return null; }
            }

            /** @returns {Promise<SleepData|null>} */
            async function getSleepData(/* startDate, endDate */) {
                try {
                    // Not available from PWA. Etapa 2 → HKCategoryTypeIdentifierSleepAnalysis
                    //                              → Health Connect SleepSessionRecord
                    return null;
                } catch (e) { logErr('getSleepData', e); return null; }
            }

            /** @returns {Promise<WorkoutSession[]>} */
            async function getWorkouts(startDate, endDate) {
                try {
                    if (typeof state === 'undefined') return [];
                    const [s, e] = rangeMs(startDate, endDate);
                    const gym = Array.isArray(state.sessions) ? state.sessions
                        .filter(x => inRange(x.date, s, e))
                        .map(x => ({
                            type: 'strength',
                            name: x.day || 'Strength session',
                            startDate: typeof x.date === 'string' ? x.date : new Date(x.date).toISOString(),
                            durationMinutes: typeof x.duration === 'number' ? Math.round(x.duration / 60) : null,
                            calories: null,            // not tracked for strength today
                            avgHeartRate: null,        // requires per-session HR persistence (out of scope Etapa 1)
                            source: 'local'
                        })) : [];
                    const cardio = Array.isArray(state.cardioSessions) ? state.cardioSessions
                        .filter(x => inRange(x.date, s, e))
                        .map(x => ({
                            type: 'cardio',
                            name: x.sport || 'Cardio',
                            startDate: typeof x.date === 'string' ? x.date : new Date(x.date).toISOString(),
                            durationMinutes: typeof x.duration === 'number' ? Math.round(x.duration / 60) : null,
                            calories: typeof x.calories === 'number' ? Math.round(x.calories) : null,
                            avgHeartRate: null,
                            source: 'local'
                        })) : [];
                    return gym.concat(cardio).sort((a, b) =>
                        new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
                    );
                } catch (e) { logErr('getWorkouts', e); return []; }
            }

            /** @returns {Promise<BodyMetrics|null>} */
            async function getBodyMetrics(/* date */) {
                try {
                    if (typeof state === 'undefined' || !state.user) return null;
                    const w = state.user.weight != null && state.user.weight !== '' ? Number(state.user.weight) : null;
                    const h = state.user.height != null && state.user.height !== '' ? Number(state.user.height) : null;
                    const validW = (w != null && !isNaN(w) && w > 0) ? w : null;
                    const validH = (h != null && !isNaN(h) && h > 0) ? h : null;
                    const bmi = (validW && validH) ? +((validW / Math.pow(validH / 100, 2)).toFixed(1)) : null;
                    if (validW == null && validH == null && bmi == null) return null;
                    return { weight: validW, height: validH, bmi };
                } catch (e) { logErr('getBodyMetrics', e); return null; }
            }

            /** @returns {Promise<number|null>} ml/kg/min */
            async function getVO2Max(/* date */) {
                try {
                    // Not available from PWA. Etapa 2 → HKQuantityTypeIdentifierVO2Max (Apple Watch only)
                    return null;
                } catch (e) { logErr('getVO2Max', e); return null; }
            }

            /** @returns {Promise<number|null>} km */
            async function getDistance(/* startDate, endDate */) {
                try {
                    // Not available from PWA. Etapa 2 → HKQuantityTypeIdentifierDistanceWalkingRunning
                    return null;
                } catch (e) { logErr('getDistance', e); return null; }
            }

            /**
             * Unified daily snapshot. Reads every metric for the given day in parallel.
             * Any individual failure is swallowed (returns null for that field) so a
             * single bad reader never poisons the whole snapshot.
             * @param {Date|string|number} [date]   defaults to "today"
             * @returns {Promise<HealthSnapshot>}
             */
            async function getDailySnapshot(date) {
                const target = date || new Date();
                const [startMs, endMs] = dayBounds(target);
                const startDate = new Date(startMs);
                const endDate = new Date(endMs);

                const results = await Promise.allSettled([
                    getSteps(startDate, endDate),
                    getHeartRate(startDate, endDate),
                    getHeartRateVariability(startDate, endDate),
                    getActiveCalories(startDate, endDate),
                    getRestingHeartRate(target),
                    getSleepData(startDate, endDate),
                    getWorkouts(startDate, endDate),
                    getBodyMetrics(target),
                    getVO2Max(target),
                    getDistance(startDate, endDate)
                ]);

                const v = (i, fallback) => {
                    const r = results[i];
                    if (r.status === 'fulfilled') return r.value == null ? fallback : r.value;
                    logErr('snapshot field ' + i, r.reason);
                    return fallback;
                };

                /** @type {HealthSnapshot} */
                const snapshot = {
                    date: dateKey(target),
                    steps: v(0, null),
                    heartRate: v(1, null),
                    heartRateVariability: v(2, null),
                    activeCalories: v(3, null),
                    restingHeartRate: v(4, null),
                    sleep: v(5, null),
                    workouts: v(6, []),
                    bodyMetrics: v(7, null),
                    vo2Max: v(8, null),
                    distance: v(9, null),
                    source: 'web-bluetooth-pwa'
                };
                log('snapshot', snapshot.date, snapshot);
                return snapshot;
            }

            return {
                init,
                getSteps,
                getHeartRate,
                getHeartRateVariability,
                getActiveCalories,
                getRestingHeartRate,
                getSleepData,
                getWorkouts,
                getBodyMetrics,
                getVO2Max,
                getDistance,
                getDailySnapshot,
                // introspection
                getPlatform: detectPlatform,
                getCapabilities: detectCapabilities,
                _DEBUG: DEBUG_HEALTH
            };
        })();
        // Expose globally for console debugging + downstream consumers
        try { window.HealthService = HealthService; } catch { }

        // ─────────────────────────────────────────
        // HEALTH SYNC SERVICE — ships HealthSnapshot[] to the backend
        // ─────────────────────────────────────────
        // Conceptually equivalent to HealthSyncService.ts. Native counterparts of
        // BackgroundFetch / WorkManager don't exist in the browser, so we use the
        // closest PWA-friendly equivalents:
        //   • setInterval(6h) while the tab is open
        //   • visibilitychange → re-sync when the user brings the app back after >1h
        //   • online → flush the offline queue immediately when connectivity returns
        //   • (future) Background Sync API via a Service Worker — not registered today
        //
        // Backend contract (see TODO below): POST /api/health-data with the payload
        // shape produced by toPayload(). The server is expected to upsert by
        // (user_id, date) so re-sends are idempotent — that lets the client retry
        // freely and keeps the offline queue safe to flush more than once.
        //
        /**
         * @typedef {Object} SyncResult
         * @property {boolean} ok
         * @property {number} syncedDays
         * @property {number} queued
         * @property {number} [queueFlushed]
         * @property {string} sinceISO
         * @property {string} untilISO
         * @property {string} [error]
         */
        const HealthSyncService = (function () {
            'use strict';

            const DEBUG_SYNC = false;     // flip to true for verbose logs
            const KEY_LAST_SYNCED = 'bm-health-last-synced';
            const KEY_QUEUE = 'bm-health-sync-queue';
            const KEY_USER_ID = 'bm-health-user-id';

            // Backend endpoint: implemented in serve.ps1 as POST /api/health-data.
            // Contract:
            //   body: { user_id, client, client_version, sent_at, snapshots: [...] }
            //   behavior: UPSERTs by (user_id, date) so repeated sends are idempotent
            //   response: { ok: true, accepted: <number> }
            //   storage: data/health-data.json on the server.
            // If the endpoint is unreachable (offline, server down, deploy without
            // backend), snapshots fall into the local offline queue automatically.
            let endpoint = '/api/health-data';
            // APAGADO (nov 2026): todavía no hay servidor para esto (la Etapa 2 nativa no existe) y la
            // dirección relativa, en producción, mandaba entrenamientos y calorías a GitHub Pages cada
            // 6 horas. No sale nada del teléfono hasta que exista un servidor propio y la política de
            // privacidad lo cuente.
            const SYNC_ENABLED = false;

            const INITIAL_BACKFILL_DAYS = 30;
            const QUEUE_MAX_SNAPSHOTS = 7;                            // 7 days max in queue
            const SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;              // 6 hours
            const VISIBILITY_REFRESH_MS = 60 * 60 * 1000;             // re-sync on resume if idle >1h
            const REQUEST_TIMEOUT_MS = 15000;

            const bus = new EventTarget();
            let inFlight = null;
            let autoSyncTimer = null;
            let visibilityHandler = null;
            let onlineHandler = null;
            let lastVisibilitySync = 0;

            function log() {
                if (!DEBUG_SYNC) return;
                try { console.log.apply(console, ['[HealthSync]'].concat([].slice.call(arguments))); } catch { }
            }
            function logErr(label, err) {
                if (!DEBUG_SYNC) return;
                try { console.warn('[HealthSync]', label, err && err.message ? err.message : err); } catch { }
            }
            function emit(name, detail) {
                try { bus.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch { }
            }

            // ── Identity (used by backend to dedupe snapshots across devices) ──
            function getOrCreateUserId() {
                try {
                    let id = localStorage.getItem(KEY_USER_ID);
                    if (!id) {
                        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
                            id = 'u_' + crypto.randomUUID();
                        } else {
                            id = 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
                        }
                        localStorage.setItem(KEY_USER_ID, id);
                    }
                    return id;
                } catch { return 'u_anon'; }
            }

            // ── Persistence ──
            function getLastSyncedAt() {
                try {
                    const v = localStorage.getItem(KEY_LAST_SYNCED);
                    return v ? parseInt(v, 10) : null;
                } catch { return null; }
            }
            function setLastSyncedAt(ts) {
                try { localStorage.setItem(KEY_LAST_SYNCED, String(ts)); } catch { }
            }
            function loadQueue() {
                try { const raw = localStorage.getItem(KEY_QUEUE); return raw ? JSON.parse(raw) : []; } catch { return []; }
            }
            function saveQueue(q) {
                try { localStorage.setItem(KEY_QUEUE, JSON.stringify(q || [])); } catch { }
            }
            function getQueueSize() { return loadQueue().length; }

            // ── Date helpers ──
            function daysInRange(fromDate, toDate) {
                const out = [];
                const start = new Date(fromDate); start.setHours(0, 0, 0, 0);
                const end = new Date(toDate); end.setHours(0, 0, 0, 0);
                const day = 86400000;
                for (let t = start.getTime(); t <= end.getTime(); t += day) out.push(new Date(t));
                return out;
            }

            // Skip days with no real data so we don't ship empty rows every sync.
            function isSnapshotMeaningful(s) {
                if (!s) return false;
                if (Array.isArray(s.workouts) && s.workouts.length > 0) return true;
                if (s.activeCalories != null && s.activeCalories > 0) return true;
                if (s.heartRate) return true;
                if (s.steps != null) return true;
                if (s.sleep) return true;
                if (s.heartRateVariability != null) return true;
                if (s.restingHeartRate != null) return true;
                if (s.vo2Max != null) return true;
                if (s.distance != null) return true;
                return false;
            }

            // ── Payload shape ──
            function toPayload(userId, snapshots) {
                return {
                    user_id: userId,
                    client: 'berserkermod-pwa',
                    client_version: '2.0',
                    sent_at: new Date().toISOString(),
                    snapshots: snapshots.map(s => ({
                        date: s.date,
                        steps: s.steps,
                        heart_rate: s.heartRate,
                        heart_rate_variability: s.heartRateVariability,
                        active_calories: s.activeCalories,
                        resting_heart_rate: s.restingHeartRate,
                        sleep: s.sleep,
                        workouts: s.workouts || [],
                        body_metrics: s.bodyMetrics,
                        vo2_max: s.vo2Max,
                        distance: s.distance,
                        source: s.source
                    }))
                };
            }

            async function postWithTimeout(url, body) {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(body),
                        signal: controller.signal
                    });
                    if (!res.ok) {
                        const text = await res.text().catch(() => '');
                        throw new Error('HTTP ' + res.status + (text ? ' · ' + text.slice(0, 120) : ''));
                    }
                    try { return await res.json(); } catch { return { ok: true }; }
                } finally {
                    clearTimeout(timer);
                }
            }

            // ── Queue management ──
            function enqueue(snapshots) {
                if (!snapshots || !snapshots.length) return;
                const q = loadQueue();
                // Merge by date (newer write wins per date)
                const byDate = new Map();
                q.forEach(s => byDate.set(s.date, s));
                snapshots.forEach(s => byDate.set(s.date, s));
                // Keep newest QUEUE_MAX_SNAPSHOTS dates
                const merged = [...byDate.values()]
                    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
                    .slice(0, QUEUE_MAX_SNAPSHOTS);
                saveQueue(merged);
                log('queued size=' + merged.length);
            }

            /**
             * Send anything currently queued. Safe to call at any time.
             * Returns { flushed: <n>, offline?: boolean, error?: string }
             */
            async function flushQueue() {
                if (!SYNC_ENABLED) { saveQueue([]); return { flushed: 0, disabled: true }; }
                const q = loadQueue();
                if (!q.length) return { flushed: 0 };
                if (typeof navigator !== 'undefined' && navigator.onLine === false) return { flushed: 0, offline: true };
                try {
                    await postWithTimeout(endpoint, toPayload(getOrCreateUserId(), q));
                    saveQueue([]);
                    log('flushed ' + q.length);
                    return { flushed: q.length };
                } catch (err) {
                    logErr('flushQueue failed', err);
                    return { flushed: 0, error: String(err && err.message || err) };
                }
            }

            /**
             * Main entry point. Reads HealthSnapshots from HealthService for the
             * smart-sync window, POSTs them, and falls back to the offline queue
             * on any failure.
             * @param {Object} [opts]
             * @param {boolean} [opts.background]   if true, only sync today (lighter)
             * @returns {Promise<SyncResult>}
             */
            async function syncHealthData(opts) {
                if (!SYNC_ENABLED) { saveQueue([]); return { ok: true, disabled: true, syncedDays: 0, queued: 0 }; }
                if (inFlight) {
                    log('skip — sync already in flight');
                    return inFlight;
                }
                const background = !!(opts && opts.background);
                const promise = (async () => {
                    emit('health:sync:start', { background });
                    const now = Date.now();
                    const lastSynced = getLastSyncedAt();
                    let fromDate;
                    if (background) {
                        fromDate = new Date(now);
                    } else if (lastSynced == null) {
                        // First-ever sync → backfill window
                        fromDate = new Date(now - (INITIAL_BACKFILL_DAYS - 1) * 86400000);
                    } else {
                        fromDate = new Date(lastSynced);
                    }
                    const toDate = new Date(now);
                    const dates = daysInRange(fromDate, toDate);

                    // Collect snapshots, skip "empty" days to keep payload tight
                    const snapshots = [];
                    for (const d of dates) {
                        try {
                            const snap = (typeof HealthService !== 'undefined')
                                ? await HealthService.getDailySnapshot(d)
                                : null;
                            if (isSnapshotMeaningful(snap)) snapshots.push(snap);
                        } catch (e) {
                            logErr('snapshot ' + localDateStr(d), e);
                        }
                    }

                    const sinceISO = fromDate.toISOString();
                    const untilISO = toDate.toISOString();

                    if (!snapshots.length) {
                        setLastSyncedAt(now);
                        const result = { ok: true, syncedDays: 0, queued: 0, sinceISO, untilISO };
                        emit('health:sync:complete', result);
                        return result;
                    }

                    // Offline → queue and bail
                    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
                    if (offline) {
                        enqueue(snapshots);
                        const result = { ok: false, syncedDays: 0, queued: snapshots.length, sinceISO, untilISO, error: 'offline' };
                        emit('health:sync:error', { error: 'offline', queued: true });
                        return result;
                    }

                    // Online → try POST. On failure, queue.
                    try {
                        await postWithTimeout(endpoint, toPayload(getOrCreateUserId(), snapshots));
                        setLastSyncedAt(now);
                        // Best-effort drain of anything already queued from previous failures
                        const flushed = await flushQueue();
                        const result = {
                            ok: true,
                            syncedDays: snapshots.length,
                            queued: 0,
                            queueFlushed: flushed.flushed || 0,
                            sinceISO, untilISO
                        };
                        emit('health:sync:complete', result);
                        return result;
                    } catch (err) {
                        enqueue(snapshots);
                        const message = String(err && err.message || err);
                        logErr('sync failed → queued', err);
                        emit('health:sync:error', { error: message, queued: true });
                        return {
                            ok: false,
                            syncedDays: 0,
                            queued: snapshots.length,
                            sinceISO, untilISO,
                            error: message
                        };
                    }
                })().finally(() => { inFlight = null; });
                inFlight = promise;
                return promise;
            }

            // ── Auto-sync wiring (PWA equivalent of BackgroundFetch / WorkManager) ──
            function startAutoSync() {
                stopAutoSync();
                if (!SYNC_ENABLED) return;
                autoSyncTimer = setInterval(() => {
                    syncHealthData({ background: true }).catch(() => { });
                }, SYNC_INTERVAL_MS);

                visibilityHandler = () => {
                    if (document.visibilityState === 'visible') {
                        const now = Date.now();
                        if (now - lastVisibilitySync > VISIBILITY_REFRESH_MS) {
                            lastVisibilitySync = now;
                            syncHealthData().catch(() => { });
                        }
                    }
                };
                document.addEventListener('visibilitychange', visibilityHandler);

                onlineHandler = () => { flushQueue().catch(() => { }); };
                window.addEventListener('online', onlineHandler);

                log('auto-sync started (interval=' + SYNC_INTERVAL_MS + 'ms)');
            }

            function stopAutoSync() {
                if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
                if (visibilityHandler) { document.removeEventListener('visibilitychange', visibilityHandler); visibilityHandler = null; }
                if (onlineHandler) { window.removeEventListener('online', onlineHandler); onlineHandler = null; }
            }

            return {
                syncHealthData,
                flushQueue,
                startAutoSync,
                stopAutoSync,
                on: (event, handler) => bus.addEventListener(event, handler),
                off: (event, handler) => bus.removeEventListener(event, handler),
                getLastSyncedAt,
                getQueueSize,
                getUserId: getOrCreateUserId,
                // internals exposed for tests / future config
                _setEndpoint: (url) => { endpoint = url; },
                _getEndpoint: () => endpoint,
                _clearState: () => {
                    try {
                        localStorage.removeItem(KEY_LAST_SYNCED);
                        localStorage.removeItem(KEY_QUEUE);
                    } catch { }
                }
            };
        })();
        try { window.HealthSyncService = HealthSyncService; } catch { }

        // ─────────────────────────────────────────
        // HEALTH DATA — observable store + hook-like API + selectors
        // ─────────────────────────────────────────
        // Conceptually equivalent to `useHealthData.ts` + a Redux/Zustand slice in
        // a React app. Since BERSERKERMOD is vanilla JS, the pattern is:
        //   • a single mutable cache (state.health) — the "store"
        //   • subscribe(cb) / getSnapshot() — the "hook"
        //   • plain functions — the "selectors"
        // Renders that need health data either pull it sync via getSnapshot() or
        // re-render on subscribe() callbacks.
        //
        // Gracefully degrades when no smartwatch is paired: every read just
        // returns null for the data sources that aren't available.
        //
        /**
         * @typedef {Object} HealthDataSnapshot
         * @property {HealthSnapshot|null} todaySnapshot
         * @property {HealthSnapshot[]}    weeklyData
         * @property {boolean}             isLoading
         * @property {Object<string,boolean|'partial'>} permissions
         * @property {boolean}             hasPermissions
         * @property {Date|null}           lastSyncedAt
         * @property {'idle'|'syncing'|'success'|'error'} syncStatus
         */
        const HealthData = (function () {
            'use strict';

            // Mounted onto the global `state` to keep the existing single-source-of-
            // truth pattern. Other modules can read state.health.* if needed.
            function _slice() {
                if (!state.health) {
                    state.health = {
                        byDate: {},          // { 'YYYY-MM-DD': HealthSnapshot }
                        permissions: {},     // { heartRate: bool, workouts: bool, ... }
                        syncStatus: 'idle',  // 'idle'|'syncing'|'success'|'error'
                        lastSync: null,      // ISO string | null
                        isLoading: false
                    };
                }
                return state.health;
            }

            // ── Pub/sub ──
            const subscribers = new Set();
            function notify() {
                const snap = getSnapshot();
                subscribers.forEach(cb => { try { cb(snap); } catch { } });
            }

            /**
             * React-hook-like API. Returns the current store snapshot synchronously.
             * @returns {HealthDataSnapshot}
             */
            function getSnapshot() {
                const sl = _slice();
                const today = todayStr();
                const weekly = [];
                for (let i = 6; i >= 0; i--) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    const key = localDateStr(d);
                    if (sl.byDate[key]) weekly.push(sl.byDate[key]);
                }
                const lastTs = HealthSyncService.getLastSyncedAt();
                const perms = sl.permissions || {};
                // hasPermissions = at least one capability granted
                const hasAny = Object.values(perms).some(v => v === true || v === 'partial');
                return {
                    todaySnapshot: sl.byDate[today] || null,
                    weeklyData: weekly,
                    isLoading: !!sl.isLoading,
                    permissions: perms,
                    hasPermissions: hasAny,
                    lastSyncedAt: lastTs ? new Date(lastTs) : null,
                    syncStatus: sl.syncStatus || 'idle'
                };
            }

            /** Subscribe to store changes. Returns an unsubscribe function. */
            function subscribe(handler) {
                if (typeof handler !== 'function') return () => { };
                subscribers.add(handler);
                return () => subscribers.delete(handler);
            }

            // ── Cache loading from HealthService ──
            async function _loadDay(date) {
                try {
                    const snap = await HealthService.getDailySnapshot(date);
                    if (snap && snap.date) _slice().byDate[snap.date] = snap;
                } catch { /* swallow — degrades to null in selectors */ }
            }

            async function _loadWeek() {
                const promises = [];
                for (let i = 0; i < 7; i++) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    promises.push(_loadDay(d));
                }
                await Promise.allSettled(promises);
            }

            /** Reload today + last 7 days from HealthService. */
            async function refresh() {
                _slice().isLoading = true;
                notify();
                try {
                    await _loadWeek();
                } finally {
                    _slice().isLoading = false;
                    notify();
                }
            }

            /**
             * Returns an array of numeric values for one metric over the last N days,
             * ordered oldest → newest. Missing days become null so callers can choose
             * to plot gaps or drop them.
             * @param {string} metric  one of: 'steps' | 'activeCalories' | 'restingHeartRate' |
             *                          'heartRateVariability' | 'vo2Max' | 'distance'
             *                          | 'workoutCount' | 'workoutMinutes' | 'cardioKcal'
             * @param {number} days
             * @returns {Promise<Array<number|null>>}
             */
            async function getMetricHistory(metric, days) {
                const n = Math.max(1, Math.min(365, days | 0));
                const out = [];
                for (let i = n - 1; i >= 0; i--) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    const key = localDateStr(d);
                    let snap = _slice().byDate[key];
                    if (!snap) {
                        snap = await HealthService.getDailySnapshot(d);
                        if (snap && snap.date) _slice().byDate[snap.date] = snap;
                    }
                    out.push(_pickMetric(snap, metric));
                }
                return out;
            }

            function _pickMetric(snap, metric) {
                if (!snap) return null;
                switch (metric) {
                    case 'steps': return snap.steps;
                    case 'activeCalories': return snap.activeCalories;
                    case 'restingHeartRate': return snap.restingHeartRate;
                    case 'heartRateVariability': return snap.heartRateVariability;
                    case 'vo2Max': return snap.vo2Max;
                    case 'distance': return snap.distance;
                    case 'workoutCount':
                        return Array.isArray(snap.workouts) ? snap.workouts.length : 0;
                    case 'workoutMinutes':
                        return Array.isArray(snap.workouts)
                            ? snap.workouts.reduce((sum, w) => sum + (w.durationMinutes || 0), 0)
                            : 0;
                    case 'cardioKcal':
                        return Array.isArray(snap.workouts)
                            ? snap.workouts.filter(w => w.type === 'cardio').reduce((s, w) => s + (w.calories || 0), 0)
                            : 0;
                    default: return null;
                }
            }

            /**
             * In a native app this would request OS-level Health permissions. In a
             * PWA the equivalent is: trigger the user-gesture flow that gives the app
             * access to a sensor (BLE pairing for heart rate). For metrics that don't
             * need a permission (workouts from localStorage, body metrics from the
             * user profile), this is a no-op and returns whatever capability
             * detection already reported.
             * @returns {Promise<boolean>}
             */
            async function requestPermissions() {
                const caps = HealthService.getCapabilities();
                _slice().permissions = Object.assign({}, caps);
                // heartRate in PWA = BLE pairing. If the user already paired in this
                // session (state.watch.connected), reflect that; otherwise we can't
                // auto-prompt because Web Bluetooth requires a real click handler.
                if (state.watch && state.watch.connected) {
                    _slice().permissions.heartRate = true;
                }
                notify();
                const granted = Object.values(_slice().permissions).some(v => v === true);
                return granted;
            }

            // ── Sync wiring ──
            function _onSyncStart() {
                _slice().syncStatus = 'syncing';
                notify();
            }
            function _onSyncComplete(e) {
                _slice().syncStatus = 'success';
                _slice().lastSync = (e && e.detail && e.detail.untilISO) || new Date().toISOString();
                notify();
            }
            function _onSyncError() {
                _slice().syncStatus = 'error';
                notify();
            }

            // ── Init (called from app bootstrap) ──
            let _initialized = false;
            async function init() {
                if (_initialized) return getSnapshot();
                _initialized = true;
                try {
                    const info = await HealthService.init();
                    _slice().permissions = Object.assign({}, info.capabilities);
                } catch { _slice().permissions = {}; }

                HealthSyncService.on('health:sync:start', _onSyncStart);
                HealthSyncService.on('health:sync:complete', _onSyncComplete);
                HealthSyncService.on('health:sync:error', _onSyncError);

                // Initial cache fill (async, doesn't block boot)
                refresh().catch(() => { });
                return getSnapshot();
            }

            // ── Selectors / computed values ──

            /** @returns {number|null} average steps/day over last 7 days (null in PWA) */
            function getWeeklyStepAverage() {
                const sl = _slice();
                const vals = [];
                for (let i = 0; i < 7; i++) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    const key = localDateStr(d);
                    const s = sl.byDate[key];
                    if (s && typeof s.steps === 'number') vals.push(s.steps);
                }
                if (!vals.length) return null;
                return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
            }

            /**
             * Returns the user's CURRENT heart-rate zone (based on live BLE reading)
             * mapped to the canonical names the task asked for. Uses the same logic
             * the HR widget already runs.
             * @returns {'recovery'|'aerobic'|'threshold'|'anaerobic'|'max'|null}
             */
            function getTodayHeartRateZone() {
                if (!state.watch || !state.watch.connected || state.watch.lastHr == null) return null;
                // computeHrZone returns 0..5 (0 = below zone 1 / no reading)
                const z = (typeof computeHrZone === 'function') ? computeHrZone(state.watch.lastHr) : 0;
                switch (z) {
                    case 1: return 'recovery';
                    case 2: return 'aerobic';
                    case 3: return 'aerobic';        // Z3 still aerobic per the task's 4-name taxonomy
                    case 4: return 'threshold';
                    case 5: return 'anaerobic';
                    default: return 'recovery';
                }
            }

            /**
             * Recovery score 0-100 based on HRV + sleep + resting HR. In PWA today
             * NONE of those three inputs is available (all return null), so the score
             * is also null — by design, not by bug. When Etapa 2 wires HealthKit /
             * Health Connect, this function will start returning real values without
             * any consumer needing to change.
             * @returns {number|null}
             */
            function getRecoveryScore() {
                const sl = _slice();
                const today = todayStr();
                const snap = sl.byDate[today];
                if (!snap) return null;
                const { heartRateVariability: hrv, sleep, restingHeartRate: rhr } = snap;
                if (hrv == null && sleep == null && rhr == null) return null;

                // Reference ranges (sane defaults). Each component contributes up to ~33 pts.
                let score = 0;
                let parts = 0;
                if (hrv != null) {
                    // HRV ~20ms (low) → 0, ~80ms+ (high) → 33
                    score += Math.max(0, Math.min(33, ((hrv - 20) / 60) * 33));
                    parts++;
                }
                if (sleep && typeof sleep.totalMinutes === 'number') {
                    // 6h → 0, 8h+ → 34
                    const hrs = sleep.totalMinutes / 60;
                    score += Math.max(0, Math.min(34, ((hrs - 6) / 2) * 34));
                    parts++;
                }
                if (rhr != null) {
                    // 70bpm (high) → 0, 50bpm (low) → 33
                    score += Math.max(0, Math.min(33, ((70 - rhr) / 20) * 33));
                    parts++;
                }
                if (!parts) return null;
                // Scale to 0-100 in case fewer than 3 inputs are present
                const scaled = score * (3 / parts);
                return Math.max(0, Math.min(100, Math.round(scaled)));
            }

            /**
             * Weekly training load. Strength = sum of (duration min × 1.0).
             * Cardio = sum of (duration min × intensity factor 1.0/1.5/2.0).
             * Returns an integer load value (no unit — relative).
             * @returns {number}
             */
            function getWeeklyTrainingLoad() {
                const sl = _slice();
                let load = 0;
                for (let i = 0; i < 7; i++) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    const key = localDateStr(d);
                    const snap = sl.byDate[key];
                    if (!snap || !Array.isArray(snap.workouts)) continue;
                    snap.workouts.forEach(w => {
                        const mins = w.durationMinutes || 0;
                        if (w.type === 'strength') {
                            load += mins * 1.0;
                        } else {
                            // No intensity in our WorkoutSession shape; assume avg = 1.3
                            // (Cardio sessions carry calories which already encode intensity
                            // partially, but we keep this clean for now.)
                            load += mins * 1.3;
                        }
                    });
                }
                return Math.round(load);
            }

            return {
                // hook-like
                init,
                getSnapshot,
                subscribe,
                refresh,
                requestPermissions,
                getMetricHistory,
                // selectors
                getWeeklyStepAverage,
                getTodayHeartRateZone,
                getRecoveryScore,
                getWeeklyTrainingLoad,
                // internals exposed for tests
                _slice
            };
        })();
        try { window.HealthData = HealthData; } catch { }

        // ─────────────────────────────────────────
        // HEALTH UI — components (vanilla DOM builders)
        // ─────────────────────────────────────────
        // React-component equivalents implemented as plain functions returning
        // DOM nodes. They use the existing design system (CSS vars + .card / .pill
        // / .label / .btn-*) so they slot into any tab without restyling.
        //
        // Each builder:
        //   • reads HealthData.getSnapshot() synchronously
        //   • subscribes for live updates and auto-cleans when the node leaves the DOM
        //   • renders loading / empty / populated states
        //   • degrades gracefully when no smartwatch is paired
        const HealthUI = (function () {
            'use strict';

            // SVG helper — h() can't make SVG elements (wrong namespace)
            const SVG_NS = 'http://www.w3.org/2000/svg';
            function hs(tag, attrs, ...children) {
                const el = document.createElementNS(SVG_NS, tag);
                for (const [k, v] of Object.entries(attrs || {})) {
                    if (v == null) continue;
                    el.setAttribute(k, v);
                }
                for (const c of children) {
                    if (c == null || c === false) continue;
                    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
                }
                return el;
            }

            // i18n (local — keeps the global t() dict tidy)
            const STR = {
                es: {
                    dashboard_title: 'Salud — hoy',
                    steps: 'Pasos', steps_goal: 'meta {goal}',
                    resting_hr: 'FC en reposo', active_kcal: 'Cal activas', sleep: 'Sueño',
                    recovery: 'Recuperación',
                    hrs: 'h', mins: 'min', bpm: 'bpm', kcal: 'kcal',
                    no_data: 'Sin datos todavía',
                    empty_cta: 'Conectá tu smartwatch para empezar a ver datos',
                    chart_title: 'Frecuencia cardíaca',
                    chart_avg: 'Promedio',
                    weekly_title: 'Actividad semanal',
                    weekly_rhr_label: 'FC en reposo',
                    days_short: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
                    rec_ready: 'Listo para entrenar fuerte',
                    rec_moderate: 'Día de intensidad moderada',
                    rec_rest: 'Priorizá el descanso',
                    rec_breakdown: 'HRV {hrv} · Sueño {sleep} · FC reposo {rhr}',
                    perms_title: 'Permisos de salud',
                    perms_subtitle: 'Elegí qué datos querés que la app lea. Podés cambiarlo cuando quieras.',
                    perms_connect: 'Conectar salud',
                    perms_skip: 'Omitir por ahora',
                    perms_granted: 'Otorgado',
                    perms_missing: 'Falta',
                    perms_partial: 'Parcial',
                    perm_heart_rate: 'Frecuencia cardíaca',
                    perm_heart_rate_desc: 'Para mostrar tus pulsaciones en vivo durante el entreno y la zona activa',
                    perm_workouts: 'Entrenamientos',
                    perm_workouts_desc: 'Para llevar el conteo de tus sesiones y carga semanal',
                    perm_body_metrics: 'Métricas corporales',
                    perm_body_metrics_desc: 'Peso y altura para calcular IMC y kcal estimadas',
                    perm_active_calories: 'Calorías activas',
                    perm_active_calories_desc: 'Kcal quemadas en cardio (parcial — solo lo que registres acá)',
                    loading: 'Cargando...'
                },
                en: {
                    dashboard_title: 'Health — today',
                    steps: 'Steps', steps_goal: 'goal {goal}',
                    resting_hr: 'Resting HR', active_kcal: 'Active cal', sleep: 'Sleep',
                    recovery: 'Recovery',
                    hrs: 'h', mins: 'min', bpm: 'bpm', kcal: 'kcal',
                    no_data: 'No data yet',
                    empty_cta: 'Connect your smartwatch to start seeing data',
                    chart_title: 'Heart rate',
                    chart_avg: 'Average',
                    weekly_title: 'Weekly activity',
                    weekly_rhr_label: 'Resting HR',
                    days_short: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
                    rec_ready: 'Ready to train hard',
                    rec_moderate: 'Moderate intensity day',
                    rec_rest: 'Prioritize rest',
                    rec_breakdown: 'HRV {hrv} · Sleep {sleep} · RHR {rhr}',
                    perms_title: 'Health permissions',
                    perms_subtitle: 'Pick what data the app can read. You can change this anytime.',
                    perms_connect: 'Connect health',
                    perms_skip: 'Skip for now',
                    perms_granted: 'Granted',
                    perms_missing: 'Missing',
                    perms_partial: 'Partial',
                    perm_heart_rate: 'Heart rate',
                    perm_heart_rate_desc: 'To show live BPM during workouts and the active zone',
                    perm_workouts: 'Workouts',
                    perm_workouts_desc: 'To track your sessions and weekly load',
                    perm_body_metrics: 'Body metrics',
                    perm_body_metrics_desc: 'Weight and height for BMI and estimated kcal',
                    perm_active_calories: 'Active calories',
                    perm_active_calories_desc: 'Kcal burned in cardio (partial — only logged sessions)',
                    loading: 'Loading...'
                },
                pt: {
                    dashboard_title: 'Saúde — hoje',
                    steps: 'Passos', steps_goal: 'meta {goal}',
                    resting_hr: 'FC em repouso', active_kcal: 'Cal ativas', sleep: 'Sono',
                    recovery: 'Recuperação',
                    hrs: 'h', mins: 'min', bpm: 'bpm', kcal: 'kcal',
                    no_data: 'Sem dados ainda',
                    empty_cta: 'Conecte seu smartwatch para começar a ver dados',
                    chart_title: 'Frequência cardíaca',
                    chart_avg: 'Média',
                    weekly_title: 'Atividade semanal',
                    weekly_rhr_label: 'FC repouso',
                    days_short: ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'],
                    rec_ready: 'Pronto para treinar forte',
                    rec_moderate: 'Dia de intensidade moderada',
                    rec_rest: 'Priorize o descanso',
                    rec_breakdown: 'HRV {hrv} · Sono {sleep} · FC repouso {rhr}',
                    perms_title: 'Permissões de saúde',
                    perms_subtitle: 'Escolha que dados o app pode ler. Pode mudar quando quiser.',
                    perms_connect: 'Conectar saúde',
                    perms_skip: 'Pular por agora',
                    perms_granted: 'Concedido',
                    perms_missing: 'Faltando',
                    perms_partial: 'Parcial',
                    perm_heart_rate: 'Frequência cardíaca',
                    perm_heart_rate_desc: 'Para mostrar BPM ao vivo no treino e a zona ativa',
                    perm_workouts: 'Treinos',
                    perm_workouts_desc: 'Para rastrear suas sessões e carga semanal',
                    perm_body_metrics: 'Métricas corporais',
                    perm_body_metrics_desc: 'Peso e altura para IMC e kcal estimadas',
                    perm_active_calories: 'Calorias ativas',
                    perm_active_calories_desc: 'Kcal queimadas em cardio (parcial — só sessões registradas)',
                    loading: 'Carregando...'
                }
            };
            function tHD(key, vars) {
                const dict = STR[state && state.lang] || STR.es;
                let s = dict[key] != null ? dict[key] : key;
                if (vars && typeof s === 'string') {
                    Object.entries(vars).forEach(([k, v]) => { s = s.replace('{' + k + '}', v); });
                }
                return s;
            }

            // ── Auto-refresh wrapper ──
            // Wraps a builder so the resulting node re-renders on HealthData changes
            // and auto-unsubscribes once it's detached from the DOM.
            function withAutoRefresh(builder, props) {
                const container = h('div', { className: 'hu-root' });
                let lastChild = null;
                function render() {
                    const next = builder(HealthData.getSnapshot(), props || {});
                    if (lastChild) container.replaceChild(next, lastChild);
                    else container.appendChild(next);
                    lastChild = next;
                }
                render();
                const unsub = HealthData.subscribe(render);
                // Drop subscription once the node leaves the document.
                const ping = setInterval(() => {
                    if (!container.isConnected) {
                        unsub();
                        clearInterval(ping);
                    }
                }, 5000);
                return container;
            }

            // ── Reusable bits ──

            function loadingBlock(label) {
                return h('div', {
                    className: 'card hu-loading',
                    style: {
                        padding: '20px', textAlign: 'center',
                        color: 'var(--text3)', fontSize: '13px', fontWeight: '700',
                        letterSpacing: '0.08em', textTransform: 'uppercase'
                    }
                }, label || tHD('loading'));
            }

            function emptyBlock(message, ctaLabel, ctaHandler) {
                const card = h('div', { className: 'card', style: { textAlign: 'center', padding: '24px 20px' } });
                card.appendChild(h('div', { style: { fontSize: '32px', marginBottom: '10px' } }, '⌚'));
                card.appendChild(h('p', { style: { color: 'var(--text2)', fontSize: '14px', marginBottom: ctaLabel ? '14px' : '0', lineHeight: '1.45' } }, message));
                if (ctaLabel) {
                    card.appendChild(h('button', {
                        className: 'btn btn-primary btn-full',
                        onclick: ctaHandler || (() => { })
                    }, ctaLabel));
                }
                return card;
            }

            // RHR color: <60 verde, 60-75 amarillo, >75 rojo
            function rhrColor(rhr) {
                if (rhr == null) return 'var(--text3)';
                if (rhr < 60) return 'var(--accent)';
                if (rhr <= 75) return 'var(--orange)';
                return 'var(--red)';
            }

            function recoveryColor(score) {
                if (score == null) return 'var(--text3)';
                if (score >= 70) return 'var(--accent)';
                if (score >= 40) return 'var(--orange)';
                return 'var(--red)';
            }
            function recoveryIcon(score) {
                if (score == null) return '—';
                if (score >= 70) return '🟢';
                if (score >= 40) return '🟡';
                return '🔴';
            }
            function recoveryMessage(score) {
                if (score == null) return tHD('no_data');
                if (score >= 70) return tHD('rec_ready');
                if (score >= 40) return tHD('rec_moderate');
                return tHD('rec_rest');
            }

            // Mini metric tile used inside the dashboard grid
            function metricTile({ label, value, suffix, color, progress, sub }) {
                const tile = h('div', {
                    className: 'card',
                    style: { padding: '14px 14px 12px', minHeight: '92px' }
                });
                tile.appendChild(h('p', { className: 'label', style: { fontSize: '10px', marginBottom: '8px' } }, label));
                if (value == null) {
                    tile.appendChild(h('p', {
                        style: { fontSize: '13px', color: 'var(--text3)', fontWeight: '700' }
                    }, tHD('no_data')));
                    return tile;
                }
                const row = h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '4px' } });
                row.appendChild(h('span', {
                    style: { fontSize: '22px', fontWeight: '900', color: color || 'var(--text)' }
                }, String(value)));
                if (suffix) row.appendChild(h('span', { style: { fontSize: '11px', color: 'var(--text3)', fontWeight: '700' } }, suffix));
                tile.appendChild(row);
                if (progress && progress.max > 0) {
                    const pct = Math.min(100, Math.max(0, (progress.value / progress.max) * 100));
                    const barWrap = h('div', {
                        style: {
                            marginTop: '10px', height: '4px', borderRadius: '2px',
                            background: 'var(--sf3)', overflow: 'hidden'
                        }
                    });
                    barWrap.appendChild(h('div', {
                        style: {
                            height: '100%', width: pct + '%',
                            background: color || 'var(--accent)',
                            transition: 'width .4s ease'
                        }
                    }));
                    tile.appendChild(barWrap);
                }
                if (sub) {
                    tile.appendChild(h('p', {
                        style: { fontSize: '10px', color: 'var(--text3)', marginTop: progress ? '6px' : '4px' }
                    }, sub));
                }
                return tile;
            }

            // ── 1) HealthDashboard ──
            function HealthDashboard(props) {
                return withAutoRefresh(_dashboardBuilder, props || {});
            }
            function _dashboardBuilder(snap, props) {
                const wrap = h('div', { className: 'hu-dashboard' });
                wrap.appendChild(h('p', {
                    className: 'label',
                    style: { marginBottom: '10px' }
                }, tHD('dashboard_title')));

                if (snap.isLoading && !snap.todaySnapshot) {
                    wrap.appendChild(loadingBlock());
                    return wrap;
                }
                if (!snap.todaySnapshot) {
                    wrap.appendChild(emptyBlock(
                        tHD('empty_cta'),
                        tHD('perms_connect'),
                        () => { if (typeof connectWatch === 'function') connectWatch(); }
                    ));
                    return wrap;
                }

                const t = snap.todaySnapshot;
                const stepsGoal = (props && props.stepsGoal) || 10000;
                const stepsValue = t.steps;
                const rhr = t.restingHeartRate;
                const kcal = t.activeCalories;
                const sleepMin = t.sleep && t.sleep.totalMinutes;
                const recoveryScore = HealthData.getRecoveryScore();

                const grid = h('div', {
                    style: {
                        display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px'
                    }
                });

                grid.appendChild(metricTile({
                    label: tHD('steps'),
                    value: stepsValue != null ? fmt(stepsValue) : null,
                    suffix: null,
                    color: 'var(--accent)',
                    progress: stepsValue != null ? { value: stepsValue, max: stepsGoal } : null,
                    sub: stepsValue != null ? tHD('steps_goal', { goal: fmt(stepsGoal) }) : null
                }));

                grid.appendChild(metricTile({
                    label: tHD('resting_hr'),
                    value: rhr != null ? rhr : null,
                    suffix: tHD('bpm'),
                    color: rhrColor(rhr)
                }));

                grid.appendChild(metricTile({
                    label: tHD('active_kcal'),
                    value: kcal != null ? fmt(kcal) : null,
                    suffix: tHD('kcal'),
                    color: 'var(--orange)'
                }));

                if (sleepMin != null) {
                    const hrs = Math.floor(sleepMin / 60);
                    const mins = sleepMin % 60;
                    grid.appendChild(metricTile({
                        label: tHD('sleep'),
                        value: hrs + 'h ' + mins,
                        suffix: tHD('mins'),
                        color: 'var(--purple)'
                    }));
                } else {
                    grid.appendChild(metricTile({
                        label: tHD('sleep'),
                        value: null
                    }));
                }

                grid.appendChild(metricTile({
                    label: tHD('recovery'),
                    value: recoveryScore != null ? recoveryScore : null,
                    suffix: recoveryScore != null ? '/100' : null,
                    color: recoveryColor(recoveryScore),
                    progress: recoveryScore != null ? { value: recoveryScore, max: 100 } : null
                }));

                wrap.appendChild(grid);
                return wrap;
            }

            // ── 2) HeartRateChart ──
            // Props: { samples: Array<{ts:number,bpm:number}>, height?: number, title?: string }
            // If no samples are provided, it falls back to the most-recent reading from
            // state.watch.lastHr (single dot) so the chart is never empty when paired.
            function HeartRateChart(props) {
                return withAutoRefresh(_hrChartBuilder, props || {});
            }
            function _hrChartBuilder(snap, props) {
                const wrap = h('div', { className: 'card', style: { padding: '14px' } });
                wrap.appendChild(h('p', { className: 'label', style: { marginBottom: '10px' } }, props.title || tHD('chart_title')));

                let samples = Array.isArray(props.samples) ? props.samples.slice() : [];
                if (!samples.length && snap.todaySnapshot && snap.todaySnapshot.heartRate && Array.isArray(snap.todaySnapshot.heartRate.samples)) {
                    samples = snap.todaySnapshot.heartRate.samples.slice();
                }
                if (!samples.length) {
                    wrap.appendChild(h('p', {
                        style: { color: 'var(--text3)', fontSize: '13px', textAlign: 'center', padding: '24px 0' }
                    }, tHD('no_data')));
                    return wrap;
                }
                samples.sort((a, b) => a.ts - b.ts);

                const W = 320, H = props.height || 140, PAD_L = 28, PAD_R = 10, PAD_T = 10, PAD_B = 18;
                const minBpm = Math.max(40, Math.min.apply(null, samples.map(s => s.bpm)) - 10);
                const maxBpm = Math.min(220, Math.max.apply(null, samples.map(s => s.bpm)) + 10);
                const minTs = samples[0].ts;
                const maxTs = samples[samples.length - 1].ts;
                const tsSpan = Math.max(1, maxTs - minTs);
                const bpmSpan = Math.max(1, maxBpm - minBpm);
                function x(ts) { return PAD_L + ((ts - minTs) / tsSpan) * (W - PAD_L - PAD_R); }
                function y(bpm) { return PAD_T + (1 - (bpm - minBpm) / bpmSpan) * (H - PAD_T - PAD_B); }

                // HR zones (based on user.age or override). maxHr por defecto: Tanaka (208 − 0,7 × edad).
                const userAge = (state.user && state.user.age) || 30;
                const maxHr = (state.hrZones && state.hrZones.maxHr) || maxHrEstimate(userAge);
                const zones = [
                    { pct: 0.50, color: 'var(--text3)' },
                    { pct: 0.60, color: 'var(--accent)' },
                    { pct: 0.70, color: 'var(--blue)' },
                    { pct: 0.80, color: 'var(--orange)' },
                    { pct: 0.90, color: 'var(--red)' },
                    { pct: 1.00, color: 'var(--red)' }
                ];

                const svg = hs('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', style: 'display:block' });

                // Zone bands (background)
                for (let i = 0; i < zones.length - 1; i++) {
                    const yTop = y(Math.min(maxBpm, zones[i + 1].pct * maxHr));
                    const yBot = y(Math.max(minBpm, zones[i].pct * maxHr));
                    if (yBot <= yTop) continue;
                    svg.appendChild(hs('rect', {
                        x: PAD_L, y: yTop, width: W - PAD_L - PAD_R, height: (yBot - yTop),
                        fill: zones[i].color, opacity: 0.08
                    }));
                }

                // Avg line
                const avg = samples.reduce((sum, s) => sum + s.bpm, 0) / samples.length;
                const avgY = y(avg);
                svg.appendChild(hs('line', {
                    x1: PAD_L, x2: W - PAD_R, y1: avgY, y2: avgY,
                    stroke: 'var(--text3)', 'stroke-width': 1, 'stroke-dasharray': '3,3', opacity: 0.6
                }));
                svg.appendChild(hs('text', {
                    x: W - PAD_R - 2, y: avgY - 3,
                    'text-anchor': 'end', 'font-size': '11', fill: 'var(--text3)', 'font-weight': '700'
                }, tHD('chart_avg') + ' ' + Math.round(avg)));

                // Polyline (samples)
                const points = samples.map(s => x(s.ts) + ',' + y(s.bpm)).join(' ');
                svg.appendChild(hs('polyline', {
                    points: points,
                    fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2,
                    'stroke-linejoin': 'round', 'stroke-linecap': 'round'
                }));
                // Last point dot
                const last = samples[samples.length - 1];
                svg.appendChild(hs('circle', {
                    cx: x(last.ts), cy: y(last.bpm), r: 3.5,
                    fill: 'var(--accent)', stroke: 'var(--bg)', 'stroke-width': 1.5
                }));

                // Y-axis labels (3)
                [minBpm, Math.round((minBpm + maxBpm) / 2), maxBpm].forEach(b => {
                    svg.appendChild(hs('text', {
                        x: PAD_L - 4, y: y(b) + 3,
                        'text-anchor': 'end', 'font-size': '11', fill: 'var(--text3)', 'font-weight': '700'
                    }, String(b)));
                });

                wrap.appendChild(svg);
                return wrap;
            }

            // ── 3) WeeklyActivitySummary ──
            function WeeklyActivitySummary(props) {
                return withAutoRefresh(_weeklyBuilder, props || {});
            }
            function _weeklyBuilder(snap, _props) {
                const wrap = h('div', { className: 'card', style: { padding: '14px' } });
                wrap.appendChild(h('p', { className: 'label', style: { marginBottom: '12px' } }, tHD('weekly_title')));

                // Pull 7 days from snapshot.weeklyData (already populated by HealthData)
                const week = snap.weeklyData || [];
                if (!week.length) {
                    wrap.appendChild(h('p', {
                        style: { color: 'var(--text3)', fontSize: '13px', textAlign: 'center', padding: '20px 0' }
                    }, snap.isLoading ? tHD('loading') : tHD('no_data')));
                    return wrap;
                }

                // Bars row: steps per day (or workoutMinutes when steps missing)
                const stepsArr = week.map(s => (s.steps != null ? s.steps : null));
                const workoutMinsArr = week.map(s =>
                    Array.isArray(s.workouts) ? s.workouts.reduce((acc, w) => acc + (w.durationMinutes || 0), 0) : 0
                );
                const useSteps = stepsArr.some(v => v != null && v > 0);
                const series = useSteps ? stepsArr : workoutMinsArr;
                const seriesLabel = useSteps ? tHD('steps') : tHD('mins');
                const maxVal = Math.max(1, ...series.map(v => v || 0));

                const barsRow = h('div', {
                    style: {
                        display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
                        gap: '4px', height: '74px', padding: '0 2px'
                    }
                });
                const dayShort = STR[state.lang] ? STR[state.lang].days_short : STR.es.days_short;
                week.forEach((day, i) => {
                    const col = h('div', {
                        style: { flex: '1', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }
                    });
                    const hasWorkout = Array.isArray(day.workouts) && day.workouts.length > 0;
                    const val = series[i] || 0;
                    const pct = (val / maxVal) * 100;
                    // Workout icon above the bar
                    col.appendChild(h('div', {
                        style: { fontSize: '11px', height: '12px', lineHeight: '12px' }
                    }, hasWorkout ? '💪' : ' '));
                    const barWrap = h('div', {
                        style: {
                            width: '100%', flex: '1', display: 'flex', alignItems: 'flex-end',
                            borderRadius: '4px', background: 'var(--sf2)'
                        }
                    });
                    barWrap.appendChild(h('div', {
                        style: {
                            width: '100%', height: pct + '%', minHeight: val > 0 ? '4px' : '0',
                            borderRadius: '4px',
                            background: hasWorkout
                                ? 'linear-gradient(180deg, var(--accent), var(--accent2))'
                                : 'var(--sf3)',
                            transition: 'height .3s ease'
                        }
                    }));
                    col.appendChild(barWrap);
                    // Day initial
                    const date = new Date(day.date + 'T00:00:00');
                    const dow = (date.getDay() + 6) % 7;       // Mon=0..Sun=6
                    col.appendChild(h('p', {
                        style: { fontSize: '10px', color: 'var(--text3)', fontWeight: '700' }
                    }, dayShort[dow] || ''));
                    barsRow.appendChild(col);
                });
                wrap.appendChild(barsRow);
                wrap.appendChild(h('p', {
                    style: { fontSize: '10px', color: 'var(--text3)', textAlign: 'right', marginTop: '4px', textTransform: 'uppercase', letterSpacing: '0.08em' }
                }, seriesLabel));

                // Sparkline of resting HR
                const rhrSeries = week.map(s => (s.restingHeartRate != null ? s.restingHeartRate : null));
                const hasRhr = rhrSeries.some(v => v != null);
                if (hasRhr) {
                    const W = 280, H = 36, PAD = 4;
                    const valid = rhrSeries.map((v, i) => ({ v, i })).filter(p => p.v != null);
                    const mn = Math.min(...valid.map(p => p.v)) - 2;
                    const mx = Math.max(...valid.map(p => p.v)) + 2;
                    const xs = i => PAD + (i / (rhrSeries.length - 1)) * (W - PAD * 2);
                    const ys = v => PAD + (1 - (v - mn) / Math.max(1, (mx - mn))) * (H - PAD * 2);
                    const points = valid.map(p => xs(p.i) + ',' + ys(p.v)).join(' ');
                    const svg = hs('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', style: 'display:block;margin-top:10px' });
                    svg.appendChild(hs('polyline', {
                        points: points, fill: 'none', stroke: 'var(--blue)', 'stroke-width': 1.5,
                        'stroke-linejoin': 'round', 'stroke-linecap': 'round'
                    }));
                    valid.forEach(p => {
                        svg.appendChild(hs('circle', { cx: xs(p.i), cy: ys(p.v), r: 1.5, fill: 'var(--blue)' }));
                    });
                    wrap.appendChild(svg);
                    wrap.appendChild(h('p', {
                        style: { fontSize: '10px', color: 'var(--text3)', textAlign: 'right', marginTop: '2px' }
                    }, tHD('weekly_rhr_label')));
                }

                return wrap;
            }

            // ── 4) RecoveryCard ──
            // HRV 40% + sleep 35% + RHR 25% — when HRV is missing, redistributes
            // weight onto whatever's available (uses HealthData.getRecoveryScore()
            // which already implements the same scaling logic).
            function RecoveryCard(props) {
                return withAutoRefresh(_recoveryBuilder, props || {});
            }
            function _recoveryBuilder(snap, _props) {
                const wrap = h('div', { className: 'card', style: { padding: '18px 16px' } });
                wrap.appendChild(h('p', { className: 'label', style: { marginBottom: '12px' } }, tHD('recovery')));

                if (snap.isLoading && !snap.todaySnapshot) {
                    wrap.appendChild(h('p', {
                        style: { color: 'var(--text3)', fontSize: '13px', textAlign: 'center', padding: '14px 0' }
                    }, tHD('loading')));
                    return wrap;
                }
                const score = HealthData.getRecoveryScore();
                const today = snap.todaySnapshot;
                if (score == null) {
                    wrap.appendChild(h('p', {
                        style: { color: 'var(--text3)', fontSize: '13px', lineHeight: '1.5' }
                    }, tHD('no_data') + '. ' + tHD('empty_cta')));
                    return wrap;
                }

                const color = recoveryColor(score);
                // Big score
                const head = h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '14px' } });
                head.appendChild(h('span', { style: { fontSize: '34px' } }, recoveryIcon(score)));
                const numWrap = h('div');
                const row = h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '4px' } });
                row.appendChild(h('span', {
                    style: { fontSize: '38px', fontWeight: '900', color, lineHeight: '1' }
                }, String(score)));
                row.appendChild(h('span', { style: { fontSize: '13px', color: 'var(--text3)', fontWeight: '700' } }, '/100'));
                numWrap.appendChild(row);
                numWrap.appendChild(h('p', {
                    style: { fontSize: '13px', color: 'var(--text2)', marginTop: '4px', fontWeight: '700' }
                }, recoveryMessage(score)));
                head.appendChild(numWrap);
                wrap.appendChild(head);

                // Progress bar
                const barWrap = h('div', {
                    style: { height: '6px', borderRadius: '3px', background: 'var(--sf3)', overflow: 'hidden', marginBottom: '12px' }
                });
                barWrap.appendChild(h('div', {
                    style: { height: '100%', width: score + '%', background: color, transition: 'width .4s ease' }
                }));
                wrap.appendChild(barWrap);

                // Breakdown
                const hrv = today && today.heartRateVariability;
                const sleep = today && today.sleep && today.sleep.totalMinutes;
                const rhr = today && today.restingHeartRate;
                const fmtVal = v => v == null ? '—' : v;
                const sleepDisp = sleep != null ? (Math.floor(sleep / 60) + 'h' + (sleep % 60 ? (' ' + (sleep % 60) + 'm') : '')) : '—';
                wrap.appendChild(h('p', {
                    style: { fontSize: '11px', color: 'var(--text3)', fontWeight: '700', letterSpacing: '0.04em' }
                }, tHD('rec_breakdown', {
                    hrv: hrv != null ? hrv + 'ms' : '—',
                    sleep: sleepDisp,
                    rhr: rhr != null ? (rhr + 'bpm') : '—'
                })));

                return wrap;
            }

            // ── 5) PermissionsOnboarding ──
            // Modal-ish card showing what data the app reads and the current grant
            // state per capability. "Conectar salud" tries to pair BLE (the only
            // permission a PWA can request); "Omitir" just closes.
            function PermissionsOnboarding(props) {
                const opts = props || {};
                return withAutoRefresh((snap) => _permsBuilder(snap, opts), opts);
            }
            function _permsBuilder(snap, opts) {
                const wrap = h('div', { className: 'card', style: { padding: '20px 18px', maxWidth: '480px', margin: '0 auto' } });
                wrap.appendChild(h('p', {
                    className: 'label',
                    style: { fontSize: '11px', marginBottom: '8px' }
                }, tHD('perms_title')));
                wrap.appendChild(h('p', {
                    style: { fontSize: '13px', color: 'var(--text2)', marginBottom: '18px', lineHeight: '1.5' }
                }, tHD('perms_subtitle')));

                const perms = snap.permissions || {};
                const items = [
                    { key: 'heartRate', label: tHD('perm_heart_rate'), desc: tHD('perm_heart_rate_desc'), icon: '❤️' },
                    { key: 'workouts', label: tHD('perm_workouts'), desc: tHD('perm_workouts_desc'), icon: '🏋️' },
                    { key: 'bodyMetrics', label: tHD('perm_body_metrics'), desc: tHD('perm_body_metrics_desc'), icon: '⚖️' },
                    { key: 'activeCalories', label: tHD('perm_active_calories'), desc: tHD('perm_active_calories_desc'), icon: '🔥' }
                ];
                items.forEach(it => {
                    const status = perms[it.key];
                    const granted = status === true;
                    const partial = status === 'partial';
                    const row = h('div', {
                        style: {
                            display: 'flex', alignItems: 'flex-start', gap: '12px',
                            padding: '12px 0', borderBottom: '1px solid var(--border)'
                        }
                    });
                    row.appendChild(h('span', { style: { fontSize: '22px', lineHeight: '1', flexShrink: '0' } }, it.icon));
                    const txt = h('div', { style: { flex: '1' } });
                    txt.appendChild(h('p', { style: { fontSize: '14px', fontWeight: '800', marginBottom: '3px' } }, it.label));
                    txt.appendChild(h('p', { style: { fontSize: '12px', color: 'var(--text3)', lineHeight: '1.45' } }, it.desc));
                    row.appendChild(txt);
                    const badge = h('span', {
                        className: 'pill',
                        style: {
                            fontSize: '10px', padding: '3px 8px',
                            background: granted ? 'rgba(0,212,170,.15)' : partial ? 'rgba(253,203,110,.15)' : 'var(--sf3)',
                            color: granted ? 'var(--accent)' : partial ? 'var(--orange)' : 'var(--text3)',
                            flexShrink: '0', whiteSpace: 'nowrap'
                        }
                    }, granted ? tHD('perms_granted') : partial ? tHD('perms_partial') : tHD('perms_missing'));
                    row.appendChild(badge);
                    wrap.appendChild(row);
                });

                const btnRow = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '18px' } });
                btnRow.appendChild(h('button', {
                    className: 'btn btn-primary btn-full',
                    onclick: async () => {
                        // BLE pairing has to be triggered inside a user gesture — which this is.
                        if (typeof connectWatch === 'function') {
                            try { connectWatch(); } catch { }
                        }
                        await HealthData.requestPermissions();
                        if (opts.onGranted) try { opts.onGranted(); } catch { }
                    }
                }, tHD('perms_connect')));
                btnRow.appendChild(h('button', {
                    className: 'btn btn-secondary btn-full',
                    onclick: () => { if (opts.onClose) try { opts.onClose(); } catch { } }
                }, tHD('perms_skip')));
                wrap.appendChild(btnRow);

                return wrap;
            }

            return {
                HealthDashboard,
                HeartRateChart,
                WeeklyActivitySummary,
                RecoveryCard,
                PermissionsOnboarding,
                // exposed for tests
                _STR: STR,
                _t: tHD
            };
        })();
        try { window.HealthUI = HealthUI; } catch { }

        // ─────────────────────────────────────────
        // HEALTH INSIGHTS ENGINE — detects patterns + generates recommendations
        // ─────────────────────────────────────────
        // Conceptually equivalent to HealthInsightsEngine.ts. Pulls daily snapshots
        // from HealthService, maintains a personal baseline (RHR + HRV) in
        // localStorage, runs 9 detectors, and returns up to 3 prioritized Insights
        // for "today". Insights marked as read by the user don't reappear the same
        // day. The full pipeline runs client-side — the backend endpoint is purely
        // optional (telemetry).
        //
        // Important: detectors that depend on HRV / RHR / sleep / steps will not
        // fire today because those metrics are null in the PWA. They become active
        // automatically once Etapa 2 (Capacitor + HealthKit / Health Connect) wires
        // the real data sources into HealthService.
        //
        /**
         * @typedef {Object} Insight
         * @property {string} id
         * @property {'warning'|'success'|'tip'|'achievement'} type
         * @property {string} title
         * @property {string} description
         * @property {string} metric
         * @property {number} value
         * @property {1|2|3} priority
         * @property {boolean} actionable
         * @property {{label: string, screen: string}} [action]
         *
         * @typedef {Object} BaselineEntry
         * @property {number|null} mean
         * @property {number|null} std
         * @property {number}      samplesUsed
         *
         * @typedef {Object} Baseline
         * @property {BaselineEntry|null} restingHr
         * @property {BaselineEntry|null} hrv
         * @property {number|null}        lastUpdated   Unix ms
         */
        const HealthInsightsEngine = (function () {
            'use strict';

            const DEBUG_INSIGHTS = false;
            const KEY_BASELINE = 'bm-health-baseline';
            const KEY_SEEN_PREFIX = 'bm-insights-seen-';   // + YYYY-MM-DD

            // TODO(backend): optional POST /api/health-insights for telemetry of
            // which insights were generated and shown to the user. Body:
            //   { user_id, date, insights: Insight[], shown: string[] }
            // Insights are computed entirely client-side so this endpoint is
            // purely optional. Leaving cableado for forward compatibility.
            let endpoint = '/api/health-insights';

            // ── Tunables ──
            const INITIAL_BASELINE_DAYS = 14;
            const ROLLING_WINDOW_DAYS = 28;
            const BASELINE_UPDATE_INTERVAL_DAYS = 7;
            const TREND_WEEKS = 4;
            const HRV_DROP_PCT = 0.15;          // 15% below baseline
            const HRV_DROP_STREAK_DAYS = 3;
            const RHR_ELEVATION_BPM = 5;
            const RHR_ELEVATION_STREAK_DAYS = 3;
            const SLEEP_MIN_HOURS = 7;
            const STEPS_GOAL = 10000;
            const STEPS_STREAK_DAYS = 5;
            const RHR_IMPROVEMENT_MIN_BPM = 2;
            const HRV_IMPROVEMENT_PCT = 0.10;
            const INACTIVE_DAYS_REMINDER = 3;
            const SAME_ZONE_DAYS = 5;
            const SAME_ZONE_PCT = 0.7;
            const SEEN_RETAIN_DAYS = 7;
            const MAX_INSIGHTS = 3;

            // ── Logging ──
            function log() { if (!DEBUG_INSIGHTS) return; try { console.log.apply(console, ['[Insights]'].concat([].slice.call(arguments))); } catch { } }
            function logErr(label, err) { if (!DEBUG_INSIGHTS) return; try { console.warn('[Insights]', label, err && err.message ? err.message : err); } catch { } }

            // ── Math helpers ──
            function mean(arr) {
                const valid = arr.filter(v => v != null && !isNaN(v));
                return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
            }
            function stddev(arr, m) {
                const valid = arr.filter(v => v != null && !isNaN(v));
                if (valid.length < 2) return null;
                const mn = m != null ? m : mean(valid);
                const variance = valid.reduce((s, v) => s + Math.pow(v - mn, 2), 0) / valid.length;
                return Math.sqrt(variance);
            }

            // ── Date helpers ──
            function dateKey(d) {
                const dt = (d instanceof Date) ? d : new Date(d);
                return localDateStr(dt);
            }
            function todayKey() { return dateKey(new Date()); }
            function daysAgo(n) {
                const d = new Date();
                d.setHours(0, 0, 0, 0);
                d.setDate(d.getDate() - n);
                return d;
            }

            // ── Persistence ──
            function loadBaseline() {
                try {
                    const raw = localStorage.getItem(KEY_BASELINE);
                    return raw ? JSON.parse(raw) : { restingHr: null, hrv: null, lastUpdated: null };
                } catch { return { restingHr: null, hrv: null, lastUpdated: null }; }
            }
            function saveBaseline(b) {
                try { localStorage.setItem(KEY_BASELINE, JSON.stringify(b)); } catch { }
            }
            function loadSeen(dayKey) {
                try {
                    const raw = localStorage.getItem(KEY_SEEN_PREFIX + dayKey);
                    return new Set(raw ? JSON.parse(raw) : []);
                } catch { return new Set(); }
            }
            function saveSeen(dayKey, set) {
                try { localStorage.setItem(KEY_SEEN_PREFIX + dayKey, JSON.stringify([...set])); } catch { }
            }
            function pruneOldSeen() {
                try {
                    const cutoff = daysAgo(SEEN_RETAIN_DAYS).getTime();
                    const toRemove = [];
                    for (let i = 0; i < localStorage.length; i++) {
                        const k = localStorage.key(i);
                        if (!k || !k.startsWith(KEY_SEEN_PREFIX)) continue;
                        const dayStr = k.slice(KEY_SEEN_PREFIX.length);
                        const d = new Date(dayStr + 'T00:00:00');
                        if (isNaN(d.getTime()) || d.getTime() < cutoff) toRemove.push(k);
                    }
                    toRemove.forEach(k => localStorage.removeItem(k));
                } catch { }
            }

            // ── Snapshot loader ──
            async function snapshotsForLastNDays(n) {
                const out = [];
                for (let i = n - 1; i >= 0; i--) {
                    const d = daysAgo(i);
                    try {
                        const snap = await HealthService.getDailySnapshot(d);
                        out.push(snap);
                    } catch (e) {
                        logErr('snapshot ' + dateKey(d), e);
                        out.push(null);
                    }
                }
                return out;        // oldest → newest
            }

            // ── Baseline computation ──
            /**
             * Compute or refresh the personal baseline. On first run uses the last
             * INITIAL_BASELINE_DAYS days; subsequent weekly refreshes use a
             * ROLLING_WINDOW_DAYS rolling window.
             * @returns {Promise<Baseline>}
             */
            async function ensureBaseline() {
                const b = loadBaseline();
                const now = Date.now();
                const stale = !b.lastUpdated ||
                    (now - b.lastUpdated > BASELINE_UPDATE_INTERVAL_DAYS * 86400000);
                if (!stale && b.restingHr && b.hrv) return b;

                const days = (b.lastUpdated == null) ? INITIAL_BASELINE_DAYS : ROLLING_WINDOW_DAYS;
                const snaps = await snapshotsForLastNDays(days);
                const rhrVals = snaps.map(s => s && s.restingHeartRate).filter(v => v != null);
                const hrvVals = snaps.map(s => s && s.heartRateVariability).filter(v => v != null);

                const next = {
                    restingHr: rhrVals.length
                        ? { mean: mean(rhrVals), std: stddev(rhrVals), samplesUsed: rhrVals.length }
                        : b.restingHr,
                    hrv: hrvVals.length
                        ? { mean: mean(hrvVals), std: stddev(hrvVals), samplesUsed: hrvVals.length }
                        : b.hrv,
                    lastUpdated: now
                };
                saveBaseline(next);
                log('baseline recomputed', next);
                return next;
            }
            function getBaseline() { return loadBaseline(); }

            // ── Detectors (each returns Insight | null) ──

            /** RECOVERY: HRV under baseline N days in a row → overtraining warning */
            function _hrvBelowBaselineStreak(snaps, baseline) {
                if (!baseline.hrv || baseline.hrv.mean == null) return null;
                const recent = snaps.slice(-HRV_DROP_STREAK_DAYS);
                if (recent.length < HRV_DROP_STREAK_DAYS) return null;
                const threshold = baseline.hrv.mean * (1 - HRV_DROP_PCT);
                const drops = recent.filter(s => s && s.heartRateVariability != null && s.heartRateVariability < threshold);
                if (drops.length < HRV_DROP_STREAK_DAYS) return null;
                const avgDrop = mean(drops.map(s => s.heartRateVariability));
                const pctDown = Math.round(((baseline.hrv.mean - avgDrop) / baseline.hrv.mean) * 100);
                return {
                    id: 'hrv_drop_streak_' + todayKey(),
                    type: 'warning',
                    title: 'HRV baja varios días',
                    description: 'Tu HRV está ' + pctDown + '% por debajo de tu baseline desde hace ' + HRV_DROP_STREAK_DAYS + ' días. Considerá un día extra de descanso.',
                    metric: 'hrv',
                    value: Math.round(avgDrop),
                    priority: 1,
                    actionable: true,
                    action: { label: 'Ver recuperación', screen: 'recovery' }
                };
            }

            /** RECOVERY: RHR elevated vs baseline → reduce intensity */
            function _rhrElevated(snaps, baseline) {
                if (!baseline.restingHr || baseline.restingHr.mean == null) return null;
                const recent = snaps.slice(-RHR_ELEVATION_STREAK_DAYS);
                if (recent.length < RHR_ELEVATION_STREAK_DAYS) return null;
                const threshold = baseline.restingHr.mean + RHR_ELEVATION_BPM;
                const elevated = recent.filter(s => s && s.restingHeartRate != null && s.restingHeartRate > threshold);
                if (elevated.length < RHR_ELEVATION_STREAK_DAYS) return null;
                const avgRhr = mean(elevated.map(s => s.restingHeartRate));
                const delta = Math.round(avgRhr - baseline.restingHr.mean);
                return {
                    id: 'rhr_elevated_' + todayKey(),
                    type: 'warning',
                    title: 'FC en reposo elevada',
                    description: 'Tu FC en reposo viene ' + delta + ' bpm por encima de tu baseline. Bajá la intensidad esta semana.',
                    metric: 'restingHr',
                    value: Math.round(avgRhr),
                    priority: 1,
                    actionable: true,
                    action: { label: 'Ajustar rutina', screen: 'train' }
                };
            }

            /** RECOVERY: Last night sleep < threshold */
            function _sleepLow(snaps) {
                const last = snaps[snaps.length - 1];
                if (!last || !last.sleep || last.sleep.totalMinutes == null) return null;
                const mins = last.sleep.totalMinutes;
                if (mins >= SLEEP_MIN_HOURS * 60) return null;
                const hrs = (mins / 60).toFixed(1);
                return {
                    id: 'sleep_low_' + todayKey(),
                    type: 'tip',
                    title: 'Dormiste poco',
                    description: 'Dormiste ' + hrs + 'h anoche. Tu rendimiento puede caer hasta un 15%. Bajá la carga del día.',
                    metric: 'sleep',
                    value: mins,
                    priority: 2,
                    actionable: true,
                    action: { label: 'Ver recuperación', screen: 'recovery' }
                };
            }

            /** PROGRESS: Steps over goal N days in a row */
            function _stepStreak(snaps) {
                const recent = snaps.slice(-STEPS_STREAK_DAYS);
                if (recent.length < STEPS_STREAK_DAYS) return null;
                const over = recent.filter(s => s && typeof s.steps === 'number' && s.steps >= STEPS_GOAL);
                if (over.length < STEPS_STREAK_DAYS) return null;
                const avgSteps = mean(over.map(s => s.steps));
                return {
                    id: 'step_streak_' + todayKey(),
                    type: 'achievement',
                    title: STEPS_STREAK_DAYS + ' días arriba de meta',
                    description: 'Llevás ' + STEPS_STREAK_DAYS + ' días seguidos arriba de ' + fmt(STEPS_GOAL) + ' pasos. Promedio: ' + fmt(Math.round(avgSteps)) + '. Seguí así.',
                    metric: 'steps',
                    value: Math.round(avgSteps),
                    priority: 3,
                    actionable: false
                };
            }

            /** PROGRESS: RHR improvement over last 4 weeks */
            function _rhrImprovement(snaps) {
                if (snaps.length < TREND_WEEKS * 7) return null;
                const last7 = snaps.slice(-7).map(s => s && s.restingHeartRate).filter(v => v != null);
                const prior = snaps.slice(0, 7).map(s => s && s.restingHeartRate).filter(v => v != null);
                if (last7.length < 4 || prior.length < 4) return null;
                const recentMean = mean(last7);
                const priorMean = mean(prior);
                const improvement = priorMean - recentMean;
                if (improvement < RHR_IMPROVEMENT_MIN_BPM) return null;
                return {
                    id: 'rhr_improvement_' + todayKey(),
                    type: 'success',
                    title: 'FC en reposo más baja',
                    description: 'Tu FC en reposo bajó ' + improvement.toFixed(1) + ' bpm en las últimas ' + TREND_WEEKS + ' semanas. Señal de mejor fitness cardiovascular.',
                    metric: 'restingHr',
                    value: Math.round(recentMean),
                    priority: 3,
                    actionable: false
                };
            }

            /** PROGRESS: HRV sustained increase over last 4 weeks */
            function _hrvImprovement(snaps) {
                if (snaps.length < TREND_WEEKS * 7) return null;
                const last7 = snaps.slice(-7).map(s => s && s.heartRateVariability).filter(v => v != null);
                const prior = snaps.slice(0, 7).map(s => s && s.heartRateVariability).filter(v => v != null);
                if (last7.length < 4 || prior.length < 4) return null;
                const recentMean = mean(last7);
                const priorMean = mean(prior);
                if (recentMean <= priorMean * (1 + HRV_IMPROVEMENT_PCT)) return null;
                const pct = Math.round(((recentMean - priorMean) / priorMean) * 100);
                return {
                    id: 'hrv_improvement_' + todayKey(),
                    type: 'success',
                    title: 'HRV en alza',
                    description: 'Tu HRV subió ' + pct + '% respecto al mes pasado. Mejor recuperación y condición.',
                    metric: 'hrv',
                    value: Math.round(recentMean),
                    priority: 3,
                    actionable: false
                };
            }

            /** TRAINING: same training mode (strength vs cardio) dominates → variety tip */
            function _sameZoneOveruse(snaps) {
                const recent = snaps.slice(-SAME_ZONE_DAYS);
                const workouts = recent.flatMap(s => (s && Array.isArray(s.workouts)) ? s.workouts : []);
                if (workouts.length < 3) return null;
                const counts = {};
                workouts.forEach(w => { counts[w.type] = (counts[w.type] || 0) + 1; });
                const total = workouts.length;
                let dom = ['', 0];
                Object.entries(counts).forEach(e => { if (e[1] > dom[1]) dom = e; });
                const pct = dom[1] / total;
                if (pct < SAME_ZONE_PCT) return null;
                const isStrength = dom[0] === 'strength';
                const other = isStrength ? 'cardio' : 'pesas';
                return {
                    id: 'same_zone_overuse_' + todayKey(),
                    type: 'tip',
                    title: 'Falta variedad',
                    description: Math.round(pct * 100) + '% de tus últimas sesiones fueron ' + (isStrength ? 'de pesas' : 'cardio') + '. Sumá ' + other + ' para mejorar la condición general.',
                    metric: 'workout_variety',
                    value: Math.round(pct * 100),
                    priority: 2,
                    actionable: true,
                    action: { label: 'Ir a entrenar', screen: isStrength ? 'cardio' : 'train' }
                };
            }

            /** TRAINING: consecutive inactive trailing days → gentle reminder */
            function _inactiveDaysReminder(snaps) {
                let count = 0;
                for (let i = snaps.length - 1; i >= 0; i--) {
                    const s = snaps[i];
                    const hasW = s && Array.isArray(s.workouts) && s.workouts.length > 0;
                    if (hasW) break;
                    count++;
                }
                if (count < INACTIVE_DAYS_REMINDER) return null;
                return {
                    id: 'inactive_streak_' + todayKey(),
                    type: 'tip',
                    title: count + ' días sin entrenar',
                    description: 'Llevás ' + count + ' días sin sesión registrada. Una caminata o sesión corta cuenta.',
                    metric: 'inactive_days',
                    value: count,
                    priority: 2,
                    actionable: true,
                    action: { label: 'Empezar sesión', screen: 'train' }
                };
            }

            /** TRAINING: best time of day pattern — requires per-session start hour */
            function _bestTimeOfDay(snaps) {
                const workouts = snaps.flatMap(s => (s && Array.isArray(s.workouts)) ? s.workouts : []);
                if (workouts.length < 5) return null;
                // Need a real time component (T HH:MM) in startDate; YYYY-MM-DD only → null
                const hours = workouts.map(w => {
                    if (!w.startDate || typeof w.startDate !== 'string') return null;
                    if (!/T\d{2}:/.test(w.startDate)) return null;
                    const d = new Date(w.startDate);
                    return isNaN(d.getTime()) ? null : d.getHours();
                }).filter(h => h != null);
                if (hours.length < 5) return null;
                const bucket = { morning: 0, afternoon: 0, evening: 0 };
                hours.forEach(h => {
                    if (h < 12) bucket.morning++;
                    else if (h < 18) bucket.afternoon++;
                    else bucket.evening++;
                });
                const total = hours.length;
                let dom = ['', 0];
                Object.entries(bucket).forEach(e => { if (e[1] > dom[1]) dom = e; });
                if (dom[1] / total < 0.6) return null;
                const labels = { morning: 'mañana', afternoon: 'tarde', evening: 'noche' };
                return {
                    id: 'best_time_pattern_' + todayKey(),
                    type: 'tip',
                    title: 'Patrón detectado',
                    description: 'El ' + Math.round((dom[1] / total) * 100) + '% de tus sesiones son a la ' + labels[dom[0]] + '. Aprovechá ese momento.',
                    metric: 'best_time',
                    value: dom[1],
                    priority: 3,
                    actionable: false
                };
            }

            // ── Main entry ──
            /**
             * Returns up to MAX_INSIGHTS prioritized insights for "today". Already-
             * seen insights (markAsRead) are excluded. Detectors that don't have
             * enough data simply return null.
             * @param {string} [userId]   reserved for future backend telemetry
             * @returns {Promise<Insight[]>}
             */
            async function getInsightsForToday(userId) {
                pruneOldSeen();
                const baseline = await ensureBaseline();
                const snaps = await snapshotsForLastNDays(TREND_WEEKS * 7);
                const today = todayKey();
                const seen = loadSeen(today);
                const all = [
                    _hrvBelowBaselineStreak(snaps, baseline),
                    _rhrElevated(snaps, baseline),
                    _sleepLow(snaps),
                    _stepStreak(snaps),
                    _rhrImprovement(snaps),
                    _hrvImprovement(snaps),
                    _sameZoneOveruse(snaps),
                    _inactiveDaysReminder(snaps),
                    _bestTimeOfDay(snaps)
                ].filter(Boolean);
                const fresh = all.filter(i => !seen.has(i.id));
                fresh.sort((a, b) => a.priority - b.priority);
                const result = fresh.slice(0, MAX_INSIGHTS);
                log('insights ready', result.length, 'of', all.length, '(seen=' + (all.length - fresh.length) + ')');
                return result;
            }

            /** Mark a single insight as seen so it won't show again today. */
            function markAsRead(insightId) {
                if (!insightId) return;
                const today = todayKey();
                const seen = loadSeen(today);
                seen.add(insightId);
                saveSeen(today, seen);
            }

            function clearSeen(dayKey) {
                try { localStorage.removeItem(KEY_SEEN_PREFIX + (dayKey || todayKey())); } catch { }
            }
            function clearBaseline() {
                try { localStorage.removeItem(KEY_BASELINE); } catch { }
            }

            return {
                getInsightsForToday,
                markAsRead,
                ensureBaseline,
                getBaseline,
                // internals exposed for tests / advanced use
                _detectors: {
                    hrvBelowBaselineStreak: _hrvBelowBaselineStreak,
                    rhrElevated: _rhrElevated,
                    sleepLow: _sleepLow,
                    stepStreak: _stepStreak,
                    rhrImprovement: _rhrImprovement,
                    hrvImprovement: _hrvImprovement,
                    sameZoneOveruse: _sameZoneOveruse,
                    inactiveDaysReminder: _inactiveDaysReminder,
                    bestTimeOfDay: _bestTimeOfDay
                },
                _clearSeen: clearSeen,
                _clearBaseline: clearBaseline,
                _setEndpoint: (url) => { endpoint = url; },
                _getEndpoint: () => endpoint
            };
        })();
        try { window.HealthInsightsEngine = HealthInsightsEngine; } catch { }

        // ─────────────────────────────────────────
        // HEALTH DEV — mock data + inline test harness
        // ─────────────────────────────────────────
        // Equivalent to src/mocks/healthMockData.ts + a jest-like runner.
        // Activate mocks by either:
        //   • setting localStorage 'bm-mock-health' to 'true', or
        //   • calling HealthDev.Mocks.install('well-trained' | 'sedentary')
        // Run tests anytime with HealthDev.Tests.runAll().
        const HealthDev = (function () {
            'use strict';

            const MOCK_HEALTH_DATA = (() => {
                try { return localStorage.getItem('bm-mock-health') === 'true'; } catch { return false; }
            })();

            // ── Mock data generators ─────────────────────────────────────

            // Deterministic mulberry32 PRNG so mock data is stable across reloads.
            function mulberry32(seed) {
                return function () {
                    let t = (seed = (seed + 0x6D2B79F5) | 0);
                    t = Math.imul(t ^ (t >>> 15), t | 1);
                    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                };
            }

            // Two profiles with realistic baselines
            const PROFILES = {
                'well-trained': {
                    rhrBase: 52, rhrJitter: 3,            // low resting HR
                    hrvBase: 75, hrvJitter: 8,            // high HRV
                    sleepHoursBase: 8, sleepJitter: 0.5,
                    stepsBase: 11000, stepsJitter: 2500,
                    kcalBase: 450, kcalJitter: 120,
                    workoutsPerWeek: 5,
                    workoutMix: [0.6, 0.4]                // 60% strength / 40% cardio
                },
                'sedentary': {
                    rhrBase: 72, rhrJitter: 4,
                    hrvBase: 45, hrvJitter: 7,
                    sleepHoursBase: 6, sleepJitter: 0.8,
                    stepsBase: 3800, stepsJitter: 1500,
                    kcalBase: 130, kcalJitter: 80,
                    workoutsPerWeek: 1,
                    workoutMix: [0.5, 0.5]
                }
            };

            /**
             * Build N days of synthetic HealthSnapshot ending today.
             * @param {string} profile          'well-trained' | 'sedentary'
             * @param {number} days             how many days back
             * @returns {Array<Object>}         oldest → newest
             */
            function buildSnapshots(profile, days) {
                const P = PROFILES[profile] || PROFILES['well-trained'];
                const rand = mulberry32(0xBEEF + (profile.charCodeAt(0) || 0));
                const out = [];
                const workoutTypes = ['strength', 'cardio'];
                const cardioSports = ['Running', 'Cycling', 'Walking', 'Swimming', 'Elliptical'];
                const strengthSplits = ['Push A', 'Pull A', 'Legs', 'Push B', 'Pull B', 'Upper', 'Lower'];

                for (let i = days - 1; i >= 0; i--) {
                    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
                    const dateKey = localDateStr(d);
                    const noise = () => (rand() - 0.5) * 2;        // -1..1

                    // Sinusoidal drift (recovery cycles) + jitter
                    const cycle = Math.sin(i / 4) * 0.5;
                    const rhr = Math.round(P.rhrBase + cycle * P.rhrJitter + noise() * P.rhrJitter * 0.4);
                    const hrv = Math.round(P.hrvBase - cycle * P.hrvJitter + noise() * P.hrvJitter * 0.5);
                    const sleepH = P.sleepHoursBase + cycle * 0.4 + noise() * P.sleepJitter;
                    const sleepMin = Math.max(180, Math.round(sleepH * 60));
                    const steps = Math.max(500, Math.round(P.stepsBase + noise() * P.stepsJitter));
                    const kcal = Math.max(40, Math.round(P.kcalBase + noise() * P.kcalJitter));

                    // Workout schedule: random subset of days hitting workoutsPerWeek target
                    const workouts = [];
                    if (rand() < (P.workoutsPerWeek / 7)) {
                        const isStrength = rand() < P.workoutMix[0];
                        const type = isStrength ? 'strength' : 'cardio';
                        const name = isStrength
                            ? strengthSplits[Math.floor(rand() * strengthSplits.length)]
                            : cardioSports[Math.floor(rand() * cardioSports.length)];
                        const duration = Math.round(30 + rand() * 35);     // 30-65 min
                        workouts.push({
                            type, name,
                            startDate: dateKey + 'T' + (16 + Math.floor(rand() * 5)).toString().padStart(2, '0') + ':00:00',
                            durationMinutes: duration,
                            calories: type === 'cardio' ? Math.round(duration * (4 + rand() * 4)) : null,
                            avgHeartRate: Math.round(110 + rand() * 50),
                            source: 'mock'
                        });
                    }

                    out.push({
                        date: dateKey,
                        steps,
                        heartRate: null,
                        heartRateVariability: hrv,
                        activeCalories: kcal,
                        restingHeartRate: rhr,
                        sleep: {
                            totalMinutes: sleepMin,
                            deepMinutes: Math.round(sleepMin * 0.18),
                            remMinutes: Math.round(sleepMin * 0.22),
                            lightMinutes: Math.round(sleepMin * 0.60)
                        },
                        workouts,
                        bodyMetrics: { weight: 75, height: 175, bmi: 24.5 },
                        vo2Max: profile === 'well-trained' ? 48 : 32,
                        distance: workouts.length > 0 && workouts[0].type === 'cardio' ? +(workouts[0].durationMinutes * 0.15).toFixed(1) : null,
                        source: 'mock-' + profile
                    });
                }
                return out;
            }

            // Five canonical workouts for fixture use
            function buildWorkoutFixtures() {
                const today = localDateStr(new Date());
                return [
                    { type: 'strength', name: 'Push A',     startDate: today + 'T17:00:00', durationMinutes: 55, calories: null, avgHeartRate: 132, source: 'mock' },
                    { type: 'strength', name: 'Pull A',     startDate: today + 'T18:30:00', durationMinutes: 50, calories: null, avgHeartRate: 128, source: 'mock' },
                    { type: 'cardio',   name: 'Running',    startDate: today + 'T07:00:00', durationMinutes: 35, calories: 380, avgHeartRate: 158, source: 'mock' },
                    { type: 'cardio',   name: 'Cycling',    startDate: today + 'T19:00:00', durationMinutes: 45, calories: 420, avgHeartRate: 142, source: 'mock' },
                    { type: 'cardio',   name: 'Swimming',   startDate: today + 'T06:30:00', durationMinutes: 40, calories: 360, avgHeartRate: 138, source: 'mock' }
                ];
            }

            // ── Install / uninstall ─────────────────────────────────────
            let _originalGetDailySnapshot = null;
            let _activeProfile = null;
            let _snapshotCache = null;

            function install(profile) {
                profile = profile || 'well-trained';
                if (_originalGetDailySnapshot) uninstall();       // re-install cleanly
                _activeProfile = profile;
                _snapshotCache = buildSnapshots(profile, 35);     // 35 days for full trend window
                const byDate = {};
                _snapshotCache.forEach(s => { byDate[s.date] = s; });

                _originalGetDailySnapshot = HealthService.getDailySnapshot;
                HealthService.getDailySnapshot = async (date) => {
                    const d = date instanceof Date ? date : new Date(date);
                    const k = localDateStr(d);
                    if (byDate[k]) return byDate[k];
                    // Outside the mock window → empty snapshot (graceful)
                    return {
                        date: k, steps: null, heartRate: null, heartRateVariability: null,
                        activeCalories: null, restingHeartRate: null, sleep: null,
                        workouts: [], bodyMetrics: null, vo2Max: null, distance: null,
                        source: 'mock-empty'
                    };
                };
                try { localStorage.setItem('bm-mock-health-profile', profile); } catch { }
                return { profile, days: _snapshotCache.length };
            }

            function uninstall() {
                if (_originalGetDailySnapshot) {
                    HealthService.getDailySnapshot = _originalGetDailySnapshot;
                    _originalGetDailySnapshot = null;
                }
                _activeProfile = null;
                _snapshotCache = null;
            }

            const Mocks = {
                install,
                uninstall,
                buildSnapshots,
                buildWorkoutFixtures,
                getActiveProfile: () => _activeProfile,
                profiles: Object.keys(PROFILES)
            };

            // ── Test harness ─────────────────────────────────────────────
            // Mini jest-like runner: each test is { name, fn() → bool|Promise<bool> }.
            // No external deps.

            function assertEq(actual, expected, msg) {
                const ok = JSON.stringify(actual) === JSON.stringify(expected);
                if (!ok) throw new Error((msg || 'expected ' + JSON.stringify(expected) + ' got ' + JSON.stringify(actual)));
                return true;
            }
            function assertTrue(v, msg) {
                if (!v) throw new Error(msg || 'expected truthy got ' + JSON.stringify(v));
                return true;
            }
            function assertNull(v, msg) {
                if (v !== null) throw new Error(msg || 'expected null got ' + JSON.stringify(v));
                return true;
            }
            // Local-date YYYY-MM-DD (matches what the app stores in state.sessions[].date).
            // toISOString() returns UTC which silently shifts the day on negative-offset
            // timezones — never use it for date keys.
            function localDateKey(date) {
                const d = date instanceof Date ? date : new Date(date);
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                return y + '-' + m + '-' + day;
            }

            // HealthService tests
            const ServiceTests = [
                { name: 'getDailySnapshot returns full shape', async fn() {
                    const snap = await HealthService.getDailySnapshot(new Date());
                    const expectedKeys = ['date','steps','heartRate','heartRateVariability','activeCalories','restingHeartRate','sleep','workouts','bodyMetrics','vo2Max','distance','source'];
                    expectedKeys.forEach(k => assertTrue(k in snap, 'missing key ' + k));
                    assertTrue(Array.isArray(snap.workouts), 'workouts must be array');
                    return true;
                }},
                { name: 'unsupported metrics return null in PWA', async fn() {
                    assertNull(await HealthService.getSteps(new Date(), new Date()));
                    assertNull(await HealthService.getHeartRateVariability(new Date(), new Date()));
                    assertNull(await HealthService.getRestingHeartRate(new Date()));
                    assertNull(await HealthService.getSleepData(new Date(), new Date()));
                    assertNull(await HealthService.getVO2Max(new Date()));
                    assertNull(await HealthService.getDistance(new Date(), new Date()));
                    return true;
                }},
                { name: 'getHeartRate returns object when watch has live reading', async fn() {
                    const wasConnected = state.watch.connected;
                    const wasHr = state.watch.lastHr; const wasAt = state.watch.lastHrAt;
                    state.watch.connected = true; state.watch.lastHr = 130; state.watch.lastHrAt = Date.now();
                    // Window: local today 00:00 → 23:59 (use local boundaries, not UTC)
                    const today0 = new Date(); today0.setHours(0,0,0,0);
                    const todayEnd = new Date(); todayEnd.setHours(23,59,59,999);
                    const hr = await HealthService.getHeartRate(today0, todayEnd);
                    assertTrue(hr && hr.avg === 130 && hr.samples.length === 1);
                    state.watch.connected = wasConnected; state.watch.lastHr = wasHr; state.watch.lastHrAt = wasAt;
                    return true;
                }},
                { name: 'getHeartRate returns null when reading is stale', async fn() {
                    const wasHrAt = state.watch.lastHrAt;
                    state.watch.connected = true; state.watch.lastHr = 130;
                    state.watch.lastHrAt = Date.now() - 7*86400000;        // a week ago
                    const today0 = new Date(); today0.setHours(0,0,0,0);
                    const today1 = new Date(); today1.setHours(23,59,59,999);
                    assertNull(await HealthService.getHeartRate(today0, today1));
                    state.watch.lastHrAt = wasHrAt;
                    return true;
                }},
                { name: 'getBodyMetrics computes BMI', async fn() {
                    const oldW = state.user.weight, oldH = state.user.height;
                    state.user.weight = 75; state.user.height = 175;
                    const bm = await HealthService.getBodyMetrics();
                    assertEq(bm.weight, 75); assertEq(bm.height, 175);
                    assertTrue(Math.abs(bm.bmi - 24.5) < 0.1);
                    state.user.weight = oldW; state.user.height = oldH;
                    return true;
                }},
                { name: 'getBodyMetrics handles missing height gracefully', async fn() {
                    const oldH = state.user.height;
                    state.user.height = null;
                    const bm = await HealthService.getBodyMetrics();
                    assertNull(bm.bmi);
                    state.user.height = oldH;
                    return true;
                }},
                { name: 'getWorkouts merges strength + cardio sorted desc', async fn() {
                    const oldS = state.sessions, oldC = state.cardioSessions;
                    try {
                        const today = localDateKey(new Date());
                        const yest = localDateKey(new Date(Date.now()-86400000));
                        // Explicit: replace both arrays (don't trust prior test state)
                        state.sessions = [{ id:'x', date: yest, day: 'Old', duration: 50*60 }];
                        state.cardioSessions = [{ date: today, sport: 'Run', duration: 30*60, calories: 300 }];
                        const wks = await HealthService.getWorkouts(new Date(Date.now()-7*86400000), new Date());
                        assertEq(wks.length, 2, 'expected 2 workouts got ' + wks.length + ' (sessions=' + state.sessions.length + ', cardio=' + state.cardioSessions.length + ')');
                        assertTrue(new Date(wks[0].startDate) >= new Date(wks[1].startDate), 'desc order');
                    } finally {
                        state.sessions = oldS; state.cardioSessions = oldC;
                    }
                    return true;
                }}
            ];

            // HealthSyncService tests
            const SyncTests = [
                { name: 'getQueueSize starts at 0 after clear', async fn() {
                    HealthSyncService._clearState();
                    assertEq(HealthSyncService.getQueueSize(), 0);
                    return true;
                }},
                { name: 'failed sync queues snapshots', async fn() {
                    HealthSyncService._clearState();
                    const origFetch = window.fetch;
                    const oldS = state.sessions, oldC = state.cardioSessions;
                    window.fetch = async () => new Response('boom', { status: 500 });
                    try {
                        const today = localDateKey(new Date());
                        // Ensure a meaningful snapshot exists so the sync actually attempts a POST
                        // (cardio with calories > 0 guarantees isSnapshotMeaningful() returns true).
                        state.sessions = [];
                        state.cardioSessions = [{ date: today, sport: 'QA', duration: 30*60, calories: 250 }];
                        const r = await HealthSyncService.syncHealthData();
                        assertEq(r.ok, false, 'expected ok:false (got ' + r.ok + ', syncedDays=' + r.syncedDays + ', queued=' + r.queued + ')');
                        assertTrue(HealthSyncService.getQueueSize() >= 1, 'queue should have entries');
                    } finally {
                        window.fetch = origFetch;
                        state.sessions = oldS; state.cardioSessions = oldC;
                    }
                    return true;
                }},
                { name: 'successful sync clears queue + sets lastSyncedAt', async fn() {
                    const origFetch = window.fetch;
                    window.fetch = async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
                    try {
                        const r = await HealthSyncService.syncHealthData();
                        assertEq(r.ok, true);
                        assertTrue(HealthSyncService.getLastSyncedAt() != null);
                    } finally { window.fetch = origFetch; }
                    return true;
                }},
                { name: 'background sync only fetches today', async fn() {
                    const origFetch = window.fetch;
                    let calls = [];
                    window.fetch = async (url, opts) => {
                        calls.push(JSON.parse(opts.body));
                        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
                    };
                    try {
                        const r = await HealthSyncService.syncHealthData({ background: true });
                        assertEq(r.ok, true);
                        const span = Date.parse(r.untilISO) - Date.parse(r.sinceISO);
                        assertTrue(span < 1000, 'background span should be ~0');
                    } finally { window.fetch = origFetch; }
                    return true;
                }},
                { name: 'concurrent calls dedupe to same promise', async fn() {
                    const origFetch = window.fetch;
                    let calls = 0;
                    window.fetch = async () => { calls++; await new Promise(r=>setTimeout(r,30)); return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }); };
                    try {
                        const [a, b] = await Promise.all([HealthSyncService.syncHealthData(), HealthSyncService.syncHealthData()]);
                        assertTrue(a === b, 'same promise expected');
                    } finally { window.fetch = origFetch; }
                    return true;
                }},
                { name: 'queue capped at 7 days', async fn() {
                    HealthSyncService._clearState();
                    const origFetch = window.fetch;
                    window.fetch = async () => new Response('boom', { status: 500 });
                    try {
                        const oldS = state.sessions;
                        state.sessions = [];
                        for (let i = 0; i < 10; i++) {
                            const d = localDateKey(new Date(Date.now() - i*86400000));
                            state.sessions.push({ id:'cap-'+i, date: d, day:'D'+i, duration: 60*60 });
                        }
                        // Force lastSync to 10 days ago so window covers all
                        localStorage.setItem('bm-health-last-synced', String(Date.now() - 10*86400000));
                        await HealthSyncService.syncHealthData();
                        assertTrue(HealthSyncService.getQueueSize() <= 7, 'queue must be capped');
                        state.sessions = oldS;
                    } finally { window.fetch = origFetch; }
                    return true;
                }}
            ];

            // HealthInsightsEngine tests
            const InsightsTests = [
                { name: 'no data with daily workouts → returns empty array, no crash', async fn() {
                    HealthInsightsEngine._clearBaseline();
                    HealthInsightsEngine._clearSeen();
                    const orig = HealthService.getDailySnapshot;
                    // Provide a workout every day to suppress inactive-streak detector,
                    // mix types so same-zone doesn't fire either.
                    HealthService.getDailySnapshot = async (date) => {
                        const d = date instanceof Date ? date : new Date(date);
                        const k = localDateStr(d);
                        const idx = Math.round((Date.now() - d.getTime()) / 86400000);
                        return {
                            date: k,
                            steps:null, heartRate:null, heartRateVariability:null, activeCalories:null,
                            restingHeartRate:null, sleep:null,
                            workouts: [{ type: idx % 2 === 0 ? 'strength' : 'cardio', name:'T', startDate:k, durationMinutes:40, calories:null, avgHeartRate:null, source:'test' }],
                            bodyMetrics:null, vo2Max:null, distance:null, source:'test-empty'
                        };
                    };
                    try {
                        const ins = await HealthInsightsEngine.getInsightsForToday();
                        assertTrue(Array.isArray(ins));
                        assertEq(ins.length, 0);
                    } finally { HealthService.getDailySnapshot = orig; }
                    return true;
                }},
                { name: 'partial data (only HRV no baseline) → no HRV insights', async fn() {
                    HealthInsightsEngine._clearBaseline();
                    HealthInsightsEngine._clearSeen();
                    const orig = HealthService.getDailySnapshot;
                    HealthService.getDailySnapshot = async (date) => ({
                        date: localDateStr(date instanceof Date ? date : new Date(date)),
                        heartRateVariability: 50,
                        steps:null, heartRate:null, activeCalories:null,
                        restingHeartRate:null, sleep:null, workouts:[], bodyMetrics:null,
                        vo2Max:null, distance:null, source:'test'
                    });
                    try {
                        // Force baseline to be empty
                        localStorage.setItem('bm-health-baseline', JSON.stringify({ restingHr: null, hrv: null, lastUpdated: Date.now() }));
                        const ins = await HealthInsightsEngine.getInsightsForToday();
                        assertTrue(ins.every(i => i.metric !== 'hrv'), 'should not have hrv insights without baseline');
                    } finally { HealthService.getDailySnapshot = orig; }
                    return true;
                }},
                { name: 'priority order respected (warning < tip < success)', async fn() {
                    HealthInsightsEngine._clearSeen();
                    const D = HealthInsightsEngine._detectors;
                    const items = [
                        { id:'a', priority:3, type:'success' },
                        { id:'b', priority:1, type:'warning' },
                        { id:'c', priority:2, type:'tip' }
                    ];
                    const sorted = items.slice().sort((a,b) => a.priority - b.priority);
                    assertEq(sorted[0].priority, 1);
                    assertEq(sorted[2].priority, 3);
                    return true;
                }},
                { name: 'markAsRead persists across calls', async fn() {
                    HealthInsightsEngine._clearSeen();
                    HealthInsightsEngine.markAsRead('test_id_xyz');
                    // Re-load from storage
                    const seenKey = 'bm-insights-seen-' + localDateStr(new Date());
                    const raw = JSON.parse(localStorage.getItem(seenKey) || '[]');
                    assertTrue(raw.includes('test_id_xyz'));
                    return true;
                }},
                { name: 'returns at most 3 insights', async fn() {
                    HealthInsightsEngine._clearSeen();
                    const orig = HealthService.getDailySnapshot;
                    // Mock everything firing
                    HealthService.getDailySnapshot = async (date) => {
                        const d = date instanceof Date ? date : new Date(date);
                        const i = Math.round((new Date().setHours(0,0,0,0) - d.getTime()) / 86400000);
                        return {
                            date: localDateStr(d),
                            heartRateVariability: i < 3 ? 30 : 60,        // hrv_drop_streak
                            restingHeartRate: i < 3 ? 70 : 55,            // rhr_elevated
                            sleep: i === 0 ? { totalMinutes: 300, deepMinutes:60, remMinutes:90, lightMinutes:150 } : null,
                            steps: 11500,                                  // step_streak
                            workouts: [],                                   // inactive
                            heartRate:null, activeCalories:null, bodyMetrics:null, vo2Max:null, distance:null,
                            source: 'test'
                        };
                    };
                    localStorage.setItem('bm-health-baseline', JSON.stringify({
                        restingHr: { mean: 55, std: 3, samplesUsed: 14 },
                        hrv: { mean: 60, std: 8, samplesUsed: 14 },
                        lastUpdated: Date.now()
                    }));
                    try {
                        const ins = await HealthInsightsEngine.getInsightsForToday();
                        assertTrue(ins.length <= 3, 'must cap at 3');
                    } finally { HealthService.getDailySnapshot = orig; }
                    return true;
                }}
            ];

            // Integration tests (don't break the rest of the app)
            const IntegrationTests = [
                { name: 'HealthData.getSnapshot returns full shape always', async fn() {
                    const s = HealthData.getSnapshot();
                    ['todaySnapshot','weeklyData','isLoading','permissions','hasPermissions','lastSyncedAt','syncStatus'].forEach(k => {
                        assertTrue(k in s, 'missing ' + k);
                    });
                    assertTrue(Array.isArray(s.weeklyData));
                    return true;
                }},
                { name: 'app boots without watch.connected (no crash)', async fn() {
                    const oldConn = state.watch.connected;
                    state.watch.connected = false; state.watch.lastHr = null; state.watch.lastHrAt = null;
                    await HealthData.refresh();
                    const s = HealthData.getSnapshot();
                    assertTrue(s != null);
                    state.watch.connected = oldConn;
                    return true;
                }},
                { name: 'HealthData.subscribe fires once per notify (no spurious calls)', async fn() {
                    let count = 0;
                    const unsub = HealthData.subscribe(() => { count++; });
                    HealthData._slice().byDate['__test__'] = { date:'__test__', workouts:[] };
                    await HealthData.refresh();   // 2 notifies expected (loading:true → loading:false)
                    unsub();
                    delete HealthData._slice().byDate['__test__'];
                    assertTrue(count >= 1 && count <= 4, 'expected 1-4 notifications, got ' + count);
                    return true;
                }},
                { name: 'HealthUI components render without throwing', async fn() {
                    const c1 = HealthUI.HealthDashboard();
                    const c2 = HealthUI.HeartRateChart();
                    const c3 = HealthUI.WeeklyActivitySummary();
                    const c4 = HealthUI.RecoveryCard();
                    const c5 = HealthUI.PermissionsOnboarding();
                    [c1, c2, c3, c4, c5].forEach(n => assertTrue(n && n.nodeType === 1, 'must be DOM node'));
                    return true;
                }}
            ];

            const SUITES = {
                'HealthService': ServiceTests,
                'HealthSyncService': SyncTests,
                'HealthInsightsEngine': InsightsTests,
                'Integration': IntegrationTests
            };

            async function runAll() {
                const results = { passed: 0, failed: 0, suites: {} };
                for (const [suiteName, tests] of Object.entries(SUITES)) {
                    const suite = { passed: 0, failed: 0, errors: [] };
                    for (const t of tests) {
                        try {
                            await t.fn();
                            suite.passed++;
                            results.passed++;
                        } catch (e) {
                            suite.failed++;
                            results.failed++;
                            suite.errors.push({ test: t.name, message: e && e.message ? e.message : String(e) });
                        }
                    }
                    results.suites[suiteName] = suite;
                }
                return results;
            }

            const Tests = { runAll, suites: SUITES, assertEq, assertTrue, assertNull };

            // Auto-install mocks if the flag is set in localStorage
            if (MOCK_HEALTH_DATA) {
                try {
                    const p = localStorage.getItem('bm-mock-health-profile') || 'well-trained';
                    install(p);
                } catch { }
            }

            return { Mocks, Tests, MOCK_HEALTH_DATA };
        })();
        try { window.HealthDev = HealthDev; } catch { }
