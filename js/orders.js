(async function () {
    'use strict';
    var N = window.NW, h = N.h;
    N.renderNav();
    if (!N.requireRole(['Customer'])) return;
    var box = document.getElementById('content');
    var r = await N.api('/api/orders/mine');
    if (!r.ok) { N.notify(r.message, 'error'); return; }
    if (r.data.length === 0) {
        box.replaceChildren(h('section', { 'class': 'tarjeta centro' }, h('h2', {}, 'Aún no tienes pedidos'),
            h('a', { 'class': 'boton grande', href: 'index.html' }, 'Ir al catálogo')));
        return;
    }
    box.replaceChildren(h('section', { 'class': 'tarjeta completa' },
        N.table(['#', 'Fecha', 'Estado', 'Productos', 'Total'], r.data.map(function (o) {
            return h('tr', {}, h('td', {}, o.orderId), h('td', {}, N.fmtDate(o.orderDate)),
                h('td', {}, o.shippedDate ? N.chip('Enviado', 'ok') : N.chip('Pendiente de envío', 'pend')),
                h('td', {}, o.items.map(function (i) {
                    return h('div', {}, (i.productName || ('Producto ' + i.productId)) + ' × ' + i.quantity);
                })),
                h('td', {}, N.money(o.total)));
        }))));
})();
