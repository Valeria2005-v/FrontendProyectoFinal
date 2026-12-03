(function () {
    'use strict';
    var N = window.NW, h = N.h, SIZE = 12, page = 1;
    N.renderNav();
    var user = N.Session.user();
    var grid = document.getElementById('grid'), pager = document.getElementById('pager');
    var input = document.getElementById('q'), btnBuscar = document.getElementById('btnBuscar'),
        estado = document.getElementById('estado');

    function addToCart(p, qty) {
        qty = parseInt(qty, 10);
        if (!Number.isInteger(qty) || qty < 1 || qty > 100) { N.notify('La cantidad debe estar entre 1 y 100.', 'error'); return; }

        var stock = p.stock !== undefined ? p.stock : p.unitsInStock; 
        var cart = N.Cart.load();
        var line = cart.find(function (i) { return i.productId === p.id; });
        var enCarrito = line ? line.quantity : 0;

        // Si se pasa del stock, mensaje y no se agrega
        if (stock !== undefined && enCarrito + qty > stock) {
            var disponibles = Math.max(0, stock - enCarrito);
            N.notify("No hay esa cantidad de '" + p.name + "'. Solo quedan " + disponibles + " disponible(s).", 'error');
            return;
        }

        if (line) { line.quantity = Math.min(100, line.quantity + qty); line.price = p.price; }
        else cart.push({ productId: p.id, name: p.name, price: p.price, quantity: qty });
        N.Cart.save(cart);
        N.notify("'" + p.name + "' agregado al carrito.", 'ok');
    }

    function card(p) {
        var qty = h('input', { type: 'number', value: '1', min: '1', max: '100', 'aria-label': 'Cantidad' });
        var action = null;
        if (!p.inStock) action = h('p', { 'class': 'ayuda' }, 'Agotado');
        else if (user && user.role === 'Customer')
            action = h('div', { 'class': 'agregar' }, qty,
                h('button', { 'class': 'boton chico', on: { click: function () { addToCart(p, qty.value); } } }, 'Agregar'));
        return h('article', { 'class': 'producto' },
            h('h3', {}, p.name), h('p', { 'class': 'ayuda' }, p.quantityPerUnit || ''),
            h('p', { 'class': 'precio' }, N.money(p.price)), action);
    }

    // --- Modo normal: catálogo completo con paginación Anterior/Siguiente ---
    async function loadNormal() {
        var r = await N.api('/api/products?page=' + page + '&pageSize=' + SIZE);
        if (!r.ok) { N.notify(r.message, 'error'); return; }
        grid.replaceChildren.apply(grid, r.data.map(card));
        N.pager(pager, page, r.data.length, SIZE, function (p) { page = p; loadNormal(); window.scrollTo(0, 0); });
        estado.textContent = '';
    }

    // --- Modo filtrado: solo productos que concuerdan, misma paginación ---
    var fpage = 1, termino = '';

    function cardFiltro(p) {           // adapta el shape del DTO de filtrado al de card
        return card({
            id: p.productId, name: p.productName, price: p.unitPrice,
            quantityPerUnit: p.category || p.supplier || '',
            inStock: (p.unitsInStock || 0) > 0,
            stock: p.unitsInStock 
        });
    }

    async function loadFiltro() {
        var path = '/api/products/filtrar?p=' + fpage + (termino ? '&q=' + encodeURIComponent(termino) : '');
        var r = await N.api(path);
        if (!r.ok) { N.notify(r.message || 'Error al buscar productos.', 'error'); estado.textContent = ''; return; }

        var data = r.data;
        grid.replaceChildren.apply(grid, data.items.map(cardFiltro));
        N.pager(pager, fpage, data.items.length, SIZE, function (p) { fpage = p; loadFiltro(); window.scrollTo(0, 0); });

        estado.textContent = data.total === 0
            ? 'Sin resultados por "' + termino + '".'
            : (data.total + ' producto(s) encontrados por "' + termino + '"' +
               ' — página ' + data.page + ' de ' + data.totalPages);
    }

    function buscar() {
        termino = (input.value || '').trim();
        if (termino) { fpage = 1; loadFiltro(); }
        else { page = 1; loadNormal(); }   // búsqueda vacía vuelve al modo normal
    }

    btnBuscar.addEventListener('click', buscar);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') buscar(); });

    loadNormal();   // arranque: catálogo normal con paginación Anterior/Siguiente
})();
