/* Métricas anónimas de las guías, igual que la landing: sin cookies, sin IP, sin
   identificadores (ver privacy.html §2). Cuenta la visita y los toques de botón por
   origen (?ref=tiktok, o el sitio de donde viniste). No corre en local. */
(function () {
    try {
        var API = 'https://berserkermod-api.berserkermod.workers.dev';
        var clean = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32); };
        var q = new URLSearchParams(location.search);
        var ref = clean(q.get('ref') || q.get('utm_source'));
        if (!ref && document.referrer) {
            try { var h = new URL(document.referrer).hostname.replace(/^www\./, ''); if (h && h !== location.hostname) ref = clean(h); } catch (e) { }
        }
        try { if (ref) sessionStorage.setItem('bm-ref', ref); else ref = sessionStorage.getItem('bm-ref') || ''; } catch (e) { }
        ref = ref || 'direct';
        if (location.protocol === 'file:' || /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname)) return;
        var send = function (e, n) {
            try {
                var body = JSON.stringify({ e: e, n: n || '', p: location.pathname, r: ref });
                if (!(navigator.sendBeacon && navigator.sendBeacon(API + '/api/e', body))) fetch(API + '/api/e', { method: 'POST', body: body, keepalive: true });
            } catch (x) { }
        };
        send('view', 'guia');
        document.addEventListener('click', function (ev) {
            var el = ev.target.closest && ev.target.closest('[data-cta]');
            if (el) send('cta', el.getAttribute('data-cta'));
        }, true);
    } catch (e) { }
})();
