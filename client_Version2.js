// client.js — Wong Dourip POS (client-side)
// Paste ini ke repo kamu (mis: web/client.js)
// Note: file ini akan dijalankan di halaman Apps Script sidebar/webapp,
// sehingga google.script.run tersedia.

let state = {
  settings: {},
  products: [],
  cart: []
};

function q(sel){ return document.querySelector(sel); }
function qsAll(sel){ return document.querySelectorAll(sel); }

function init() {
  // load initial data
  google.script.run.withSuccessHandler(initUI).getInitialData();
  // bind events
  q('#searchInput').addEventListener('input', debounce(onSearch, 250));
  q('#searchInput').addEventListener('keydown', function(e){ if (e.key === 'Enter') onSearch(); });
  q('#clearSearch').addEventListener('click', () => { q('#searchInput').value=''; onSearch(); });
  q('#checkoutBtn').addEventListener('click', onCheckout);
  q('#clearCart').addEventListener('click', () => { state.cart = []; renderCart(); });
  q('#closeModal').addEventListener('click', () => { q('#overlay').classList.add('hidden'); });
  q('#printBtn').addEventListener('click', printLastReceipt);
}

function initUI(data) {
  state.settings = data.settings || {};
  state.products = data.products || [];
  q('#storeInfo').textContent = state.settings.store_name || '';
  renderProducts(state.products.slice(0, 60));
  renderCart();
}

function renderProducts(list) {
  const wrap = q('#productList');
  wrap.innerHTML = '';
  if (!list || list.length === 0) {
    wrap.innerHTML = '<div style="padding:12px;color:#666">Tidak ada produk</div>';
    return;
  }
  list.forEach(p => {
    const div = document.createElement('div');
    div.className = 'product';
    div.innerHTML = '<h4>' + escapeHtml(p.name) + '</h4>'
      + '<div class="meta">Rp ' + formatMoney(p.price) + ' • Stok: ' + (p.stock || 0) + '</div>'
      + '<div><button data-id="' + escapeHtml(p.product_id) + '" data-barcode="' + escapeHtml(p.barcode) + '">Tambah</button></div>';
    const btn = div.querySelector('button');
    btn.addEventListener('click', () => addToCart(p));
    wrap.appendChild(div);
  });
}

function onSearch() {
  const qv = q('#searchInput').value.trim();
  if (!qv) {
    renderProducts(state.products.slice(0,60));
    return;
  }
  // server side search
  google.script.run.withSuccessHandler(renderProducts).searchProducts(qv);
}

function addToCart(product) {
  const existing = state.cart.find(c => c.product_id === product.product_id);
  if (existing) {
    existing.qty = Number(existing.qty) + 1;
  } else {
    state.cart.push({
      product_id: product.product_id,
      barcode: product.barcode,
      name: product.name,
      price: Number(product.price || 0),
      qty: 1
    });
  }
  renderCart();
}

function renderCart() {
  const tbody = q('#cartBody');
  tbody.innerHTML = '';
  let total = 0;
  state.cart.forEach((it, idx) => {
    const tr = document.createElement('tr');
    const subtotal = Number(it.price) * Number(it.qty);
    total += subtotal;
    tr.innerHTML = '<td>' + escapeHtml(it.name) + '</td>'
      + '<td><input type="number" min="1" value="' + it.qty + '" data-idx="' + idx + '" class="qtyInput" style="width:60px"></td>'
      + '<td>Rp ' + formatMoney(it.price) + '</td>'
      + '<td>Rp ' + formatMoney(subtotal) + '</td>'
      + '<td><button data-idx="' + idx + '" class="removeBtn">×</button></td>';
    tbody.appendChild(tr);
  });
  q('#totalAmount').textContent = 'Rp ' + formatMoney(total);
  // bind qty change and remove
  qsAll('.qtyInput').forEach(inp => {
    inp.addEventListener('change', (e) => {
      const idx = Number(e.target.getAttribute('data-idx'));
      const v = Math.max(1, Number(e.target.value));
      state.cart[idx].qty = v;
      renderCart();
    });
  });
  qsAll('.removeBtn').forEach(b => {
    b.addEventListener('click', (e) => {
      const idx = Number(e.target.getAttribute('data-idx'));
      state.cart.splice(idx,1);
      renderCart();
    });
  });
}

function onCheckout() {
  if (!state.cart || state.cart.length === 0) return alert('Keranjang kosong');
  const payment = q('#paymentMethod').value;
  const cashier = q('#cashier').value || 'Kasir';
  const total = state.cart.reduce((s,it) => s + (Number(it.qty) * Number(it.price)), 0);
  const payload = { cart: state.cart, total: total, payment_method: payment, cashier: cashier };
  q('#checkoutBtn').disabled = true;
  google.script.run.withSuccessHandler(onCheckoutSuccess).withFailureHandler(err => {
    alert('Checkout gagal: ' + err.message);
    q('#checkoutBtn').disabled = false;
  }).addSale(payload);
}

let lastReceipt = null;
function onCheckoutSuccess(res) {
  q('#checkoutBtn').disabled = false;
  state.cart = [];
  renderCart();
  lastReceipt = res;
  q('#overlay').classList.remove('hidden');
}

function printLastReceipt() {
  if (!lastReceipt) return alert('Tidak ada data struk');
  // Build simple HTML for receipt
  const win = window.open('', '_blank');
  const html = buildReceiptHtml(lastReceipt);
  win.document.write(html);
  win.document.close();
  win.print();
}

function buildReceiptHtml(data) {
  const store = state.settings.store_name || 'Wong Dourip';
  const addr = state.settings.address || '';
  let itemsHtml = '';
  (data.items || []).forEach(it => {
    itemsHtml += '<tr><td>' + escapeHtml(it.name) + '</td><td style="text-align:right">' + it.qty + ' x</td><td style="text-align:right">Rp ' + formatMoney(it.price) + '</td></tr>';
  });
  const total = Number(data.total || 0);
  const html = '<!doctype html><html><head><meta charset="utf-8"><title>Struk</title>'
    + '<style>body{font-family:monospace;font-size:12px}table{width:100%}td{padding:4px}</style>'
    + '</head><body>'
    + '<h2 style="text-align:center">' + escapeHtml(store) + '</h2>'
    + (addr ? ('<div style="text-align:center;font-size:11px">' + escapeHtml(addr) + '</div>') : '')
    + '<hr>'
    + '<table>' + itemsHtml + '</table>'
    + '<hr>'
    + '<div style="text-align:right;font-weight:bold">Total: Rp ' + formatMoney(total) + '</div>'
    + '<div style="margin-top:8px;font-size:11px">Terima kasih — ' + new Date().toLocaleString() + '</div>'
    + '</body></html>';
  return html;
}

// helpers
function formatMoney(v) {
  return Number(v || 0).toLocaleString('id-ID');
}
function escapeHtml(s){ return String(s||'').replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];}); }
function debounce(fn, t){ let timer; return function(){ clearTimeout(timer); timer = setTimeout(()=>fn.apply(this, arguments), t); }; }

// init when loaded
document.addEventListener('DOMContentLoaded', init);