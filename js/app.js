(function () {
    'use strict';
    // Anti-clickjacking de respaldo (la protección real son las cabeceras X-Frame-Options / CSP del hosting)
    // La página ya se crea como oculta por CSS (site.css); solo se muestra si no está dentro de un iframe
    if (window.top === window.self) {
        document.documentElement.classList.add('nw-ok');
    } else {
        try { window.top.location = window.self.location; } catch (e) { /* bloqueado y se queda oculta */ }
    }
    var API = String(window.NW_CONFIG.apiUrl).replace(/\/+$/, '');
    var TOKEN_KEY = 'nw_token', CART_KEY = 'nw_cart', FLASH_KEY = 'nw_flash';

    // ---------- DOM seguro: todo texto entra con createTextNode (nunca innerHTML) ----------
    function append(el, c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
        el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    function h(tag, attrs) {
        var el = document.createElement(tag), a = attrs || {};
        Object.keys(a).forEach(function (k) {
            var v = a[k];
            if (k === 'on') Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
            else if (v === true) el.setAttribute(k, '');
            else if (v !== false && v != null) el.setAttribute(k, v);
        });
        for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
        return el;
    }

    // ---------- Sesión (el JWT vive en sessionStorage: se borra al cerrar la pestaña) ----------
    function parseJwt(t) {
        try {
            var p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            var json = decodeURIComponent(atob(p).split('').map(function (c) {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
            }).join(''));
            return JSON.parse(json);
        } catch (e) { return null; }
    }
    var Cart = {
        load: function () {
            try {
                var c = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
                return Array.isArray(c) ? c.filter(function (i) { return Number.isInteger(i.productId) && Number.isInteger(i.quantity); }) : [];
            } catch (e) { return []; }
        },
        save: function (c) { localStorage.setItem(CART_KEY, JSON.stringify(c)); },
        clear: function () { localStorage.removeItem(CART_KEY); }
    };
    var Session = {
        token: function () { return sessionStorage.getItem(TOKEN_KEY); },
        set: function (t) { sessionStorage.setItem(TOKEN_KEY, t); },
        clear: function () { sessionStorage.removeItem(TOKEN_KEY); Cart.clear(); },
        user: function () {
            var t = this.token(); if (!t) return null;
            var p = parseJwt(t);
            if (!p || p.exp * 1000 < Date.now()) { this.clear(); return null; }
            return { email: p.email, role: p.role, customerId: p.customerId };
        }
    };

    // ---------- Mensajes (un <p id="msg" class="mensaje" hidden> por página) ----------
    function notify(text, type) {
        var box = document.getElementById('msg'); if (!box) return;
        box.textContent = text;
        box.className = 'mensaje ' + (type === 'err' || type === 'error' ? 'error' : 'ok');
        box.hidden = false;
    }
    function flash(text, type) { sessionStorage.setItem(FLASH_KEY, JSON.stringify({ text: text, type: type || 'ok' })); }
    function showFlash() {
        var raw = sessionStorage.getItem(FLASH_KEY); if (!raw) return;
        sessionStorage.removeItem(FLASH_KEY);
        try { var f = JSON.parse(raw); notify(f.text, f.type); } catch (e) { /* nada */ }
    }

    // ---------- Llamadas a la API ----------
    async function api(path, opts) {
        opts = opts || {};
        var token = Session.token();
        var headers = { 'Accept': 'application/json' };
        if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
        if (token) headers['Authorization'] = 'Bearer ' + token;
        var res;
        try {
            res = await fetch(API + path, {
                method: opts.method || 'GET', headers: headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
            });
        } catch (e) {
            return { ok: false, status: 0, data: null, message: 'No se pudo contactar con el servidor. Intenta más tarde.' };
        }
        var data = null, text = await res.text();
        if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
        if (res.status === 401 && token) {
            Session.clear(); flash('Tu sesión expiró. Inicia sesión de nuevo.', 'error'); location.href = 'login.html';
        }
        var message = data && data.message ? data.message : '';
        if (data && data.errors) message = Object.values(data.errors).flat().join(' ') || message;
        if (!res.ok && !message) message = 'No se pudo completar la solicitud (código ' + res.status + ').';
        return { ok: res.ok, status: res.status, data: data, message: message };
    }

    // ---------- Guardas de acceso por URL (UX; la seguridad real la aplica la API) ----------
    function requireRole(roles) {
        var u = Session.user();
        if (!u) { location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop())); return null; }
        if (roles && roles.indexOf(u.role) === -1) { location.replace('denegado.html'); return null; }
        return u;
    }

    function roleName(r) { return r === 'Admin' ? 'Administrador' : r === 'Employee' ? 'Empleado' : 'Cliente'; }
    function money(n) { return '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function fmtDate(d) { return d ? new Date(d).toLocaleDateString('es-MX') : ''; }
    function chip(text, kind) { return h('span', { 'class': 'estado ' + kind }, text); }

    // ---------- Componentes ----------
    function table(headers, rows) {
        return h('div', { 'class': 'tabla-wrap' },
            h('table', { 'class': 'tabla' },
                h('thead', {}, h('tr', {}, headers.map(function (t) { return h('th', {}, t); }))),
                h('tbody', {}, rows)));
    }
    function pager(box, page, count, size, go) {
        box.replaceChildren(
            page > 1 ? h('button', { 'class': 'boton secundario chico', on: { click: function () { go(page - 1); } } }, '« Anterior') : null,
            h('span', {}, 'Página ' + page),
            count >= size ? h('button', { 'class': 'boton secundario chico', on: { click: function () { go(page + 1); } } }, 'Siguiente »') : null);
    }

    function renderNav() {
        var nav = document.getElementById('nav'), u = Session.user();
        var links = [['index.html', 'Catálogo']];
        if (u && u.role === 'Customer') links.push(['cart.html', 'Carrito'], ['orders.html', 'Mis pedidos']);
        if (u && (u.role === 'Admin' || u.role === 'Employee')) links.push(['admin.html', 'Administración']);
        nav.replaceChildren(
            h('a', { 'class': 'marca', href: 'index.html' }, 'Northwind'),
            h('nav', { 'class': 'menu' }, links.map(function (l) { return h('a', { href: l[0] }, l[1]); })),
            h('div', { 'class': 'usuario' }, u ? [
                h('span', {}, u.email + ' · ' + roleName(u.role)),
                h('button', { 'class': 'boton-enlace claro', on: { click: function () { Session.clear(); location.href = 'index.html'; } } }, 'Salir')
            ] : [
                h('a', { href: 'login.html' }, 'Iniciar sesión'),
                h('a', { href: 'register.html' }, 'Registrarse')
            ])
        );
        showFlash();
    }

    window.NW = {
        h: h, api: api, Session: Session, Cart: Cart, requireRole: requireRole, renderNav: renderNav,
        notify: notify, flash: flash, money: money, fmtDate: fmtDate, chip: chip, table: table, pager: pager, roleName: roleName
    };
})();
