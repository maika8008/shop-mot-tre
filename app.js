// =========================================================================
// CẤU HÌNH BẮT BUỘC: Dán 2 thông tin của bạn vào đây trước khi đưa lên GitHub
const API_URL = "https://script.google.com/macros/s/AKfycbyLtG3aqV3pnXPaAzpp0iiEdD4xE06hnKohqUfyWeJ67s4v66cqTQEFZSsHG-R-pd_J/exec";
const GOOGLE_CLIENT_ID = "811194689800-u3qsj9cau2mguarp1vn2cj7em2bao7tf.apps.googleusercontent.com";
// =========================================================================

const VCB_BANK = "VCB";
const VCB_ACC = "1064106879";
const SHOP_NAME = "SHOP MOT TRE";
const SHOE_SIZES = ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44"];
const CLOTH_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "Freesize"];
const DEFAULT_BIZ_INFO = {
  name: "HỘ KINH DOANH SHOP MOT TRE",
  address: "",
  mst: "",
  location: "SHOP MOT TRE"
};

let currentUser = JSON.parse(localStorage.getItem("SMT_USER") || "null");
let bizInfo = JSON.parse(localStorage.getItem("SMT_BIZ_INFO") || "null") || { ...DEFAULT_BIZ_INFO };
let isEditingBiz = false;

let products = [];
let orders = [];
let hasMoreOrders = false;
let khoHistory = [];
let cart = [];
let paymentMethod = "Tiền mặt";
let invFilter = "all";
let orderPeriod = "today";
let khoPeriod = "today";
let revStatsMode = "daily";
let currentCheckoutReqId = "";

let html5QrCode = null;
let isScannerOpening = false;
let scannerCancelRequested = false;
let scannerMode = "pos";
let scannerTargetIndex = null;
let exchangeCtx = { order: null, newItems: [] };

// Chuẩn hóa tiền Việt Nam: làm tròn hàng đơn vị (Math.round), dấu phân cách hàng ngàn là dấu chấm (.)
const formatMoneyNum = (n) => {
  const rounded = Math.round(Number(n) || 0);
  const sign = rounded < 0 ? "-" : "";
  const absStr = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return sign + absStr;
};
const formatVND = (n) => formatMoneyNum(n) + "đ";

// Chuẩn hóa hiển thị Lãi / Lỗ (nếu âm: "Lỗ 20.000đ" không dấu trừ, màu đỏ đậm / nâu sậm)
function getProfitDisplay(val) {
  const rounded = Math.round(Number(val) || 0);
  if (rounded < 0) {
    return {
      isLoss: true,
      label: "Lỗ",
      amountText: formatVND(Math.abs(rounded)),
      fullText: `Lỗ ${formatVND(Math.abs(rounded))}`,
      colorClass: "text-red-800 font-semibold"
    };
  }
  return {
    isLoss: false,
    label: "Lãi",
    amountText: formatVND(rounded),
    fullText: `Lãi: ${formatVND(rounded)}`,
    colorClass: "text-green-600"
  };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
const isOwner = () => currentUser?.vaiTro === "CHU_SHOP";

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("opacity-0");
  setTimeout(() => t.classList.add("opacity-0"), 2600);
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.type = "sine"; osc.frequency.setValueAtTime(1000, ctx.currentTime);
    osc.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.08);
  } catch (e) {}
}

// ==================== KHỞI CHẠY & ĐĂNG NHẬP GOOGLE ====================
window.addEventListener("DOMContentLoaded", () => {
  lucide.createIcons();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

  if (currentUser && currentUser.token) {
    showAppShell();
    loadData();
  } else {
    initGoogleButton();
  }
});

function initGoogleButton() {
  if (GOOGLE_CLIENT_ID.startsWith("DAN_")) {
    document.getElementById("auth-status").textContent = "Chưa cấu hình GOOGLE_CLIENT_ID trong app.js";
    return;
  }
  const timer = setInterval(() => {
    if (window.google && google.accounts && google.accounts.id) {
      clearInterval(timer);
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false
      });
      // size: "medium" tắt Personalized Button để không tự hiện tên/email chủ shop
      google.accounts.id.renderButton(document.getElementById("google-signin-btn"), {
        theme: "outline",
        size: "medium",
        text: "signin_with",
        locale: "vi"
      });
    }
  }, 200);
}

async function handleGoogleCredential(response) {
  const errEl = document.getElementById("auth-error");
  const stEl = document.getElementById("auth-status");
  errEl.classList.add("hidden");
  stEl.textContent = "Đang xác thực tài khoản Google...";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "loginWithGoogle", idToken: response.credential })
    });
    const data = await res.json();
    if (data.status === "success") {
      currentUser = data.user;
      localStorage.setItem("SMT_USER", JSON.stringify(currentUser));
      showAppShell();
      loadData();
    } else {
      stEl.textContent = "";
      errEl.textContent = data.message;
      errEl.classList.remove("hidden");
    }
  } catch (e) {
    stEl.textContent = "";
    errEl.textContent = "Lỗi kết nối máy chủ Google Apps Script!";
    errEl.classList.remove("hidden");
  }
}

function showAppShell() {
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  document.getElementById("user-badge").textContent = isOwner() ? "Chủ shop" : "Nhân viên";
  document.getElementById("set-user-email").textContent = currentUser.email;
  document.getElementById("set-user-role").textContent = `${currentUser.ten} (${isOwner() ? "Chủ shop" : "Nhân viên"})`;
  document.getElementById("btn-add-product").classList.toggle("hidden", !isOwner());
  document.getElementById("profit-card").classList.toggle("hidden", !isOwner());
  if (!isOwner()) isEditingBiz = false;
  applyBizInfoUI();
}

function logout() {
  localStorage.removeItem("SMT_USER");
  currentUser = null;
  location.reload();
}

async function apiPost(payload) {
  payload.token = currentUser?.token;
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (data.status === "unauthorized") {
    alert(data.message);
    logout();
    throw new Error("Unauthorized");
  }
  return data;
}

async function loadData() {
  const st = document.getElementById("sync-status");
  const icon = document.getElementById("sync-icon");
  st.textContent = "Đang đồng bộ...";
  icon.classList.add("animate-spin");

  try {
    const data = await apiPost({ action: "getAll", limitOrders: 300 });
    if (data.status === "success") {
      currentUser.vaiTro = data.user.vaiTro;
      currentUser.ten = data.user.ten;
      localStorage.setItem("SMT_USER", JSON.stringify(currentUser));

      if (data.bizInfo) {
        bizInfo = { ...DEFAULT_BIZ_INFO, ...data.bizInfo };
        localStorage.setItem("SMT_BIZ_INFO", JSON.stringify(bizInfo));
      }

      showAppShell();

      products = data.products || [];
      orders = data.orders || [];
      hasMoreOrders = !!data.hasMoreOrders;
      khoHistory = data.khoHistory || [];

      updateFiltersAndDatalists();
      renderPOS();
      renderInventory();
      renderKhoHistory();
      renderOrders();
      st.textContent = `Đã đồng bộ (${products.length} size SP)`;
    }
  } catch (e) {
    st.textContent = "Lỗi đồng bộ!";
    showToast("Không thể tải dữ liệu");
  } finally {
    icon.classList.remove("animate-spin");
  }
}

function updateFiltersAndDatalists() {
  const catSel = document.getElementById("pos-filter-cat");
  const cats = [...new Set(products.map(p => p.DanhMuc).filter(Boolean))];
  catSel.innerHTML = `<option value="">Tất cả</option>` + cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

  const shelves = [...new Set(products.map(p => p.ViTri).filter(Boolean))];
  document.getElementById("shelf-datalist").innerHTML = shelves.map(s => `<option value="${esc(s)}">`).join("");
}

function switchTab(tab) {
  ["pos", "inventory", "orders", "settings"].forEach(t => document.getElementById(`tab-${t}`).classList.toggle("hidden", t !== tab));
  document.querySelectorAll(".nav-btn").forEach(b => {
    const act = b.dataset.tab === tab;
    b.classList.toggle("text-blue-600", act);
    b.classList.toggle("text-slate-400", !act);
  });
  const titles = { pos: "Bán hàng (POS)", inventory: "Kho & Nhập Xuất Tồn", orders: "Đơn hàng & Doanh thu", settings: "Cài đặt" };
  document.getElementById("header-title").textContent = titles[tab];
  updateCartUI();
}

// ==================== BÁN HÀNG (POS) - GOM NHÓM SIZE ====================
function getGroupedProducts() {
  const map = new Map();
  products.forEach(p => {
    const key = p.NhomSP || `${String(p.TenSP).toLowerCase()}_${String(p.MauSac || "").toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, {
        key, TenSP: p.TenSP, DanhMuc: p.DanhMuc, MauSac: p.MauSac,
        HinhAnh: p.HinhAnh, items: [], totalStock: 0, minPrice: Infinity, maxPrice: 0, locations: new Set()
      });
    }
    const g = map.get(key);
    if (!g.HinhAnh && p.HinhAnh) g.HinhAnh = p.HinhAnh;
    g.items.push(p);
    g.totalStock += Math.round(Number(p.TonKho || 0));
    const pr = Math.round(Number(p.GiaBan || 0));
    if (pr < g.minPrice) g.minPrice = pr;
    if (pr > g.maxPrice) g.maxPrice = pr;
    if (p.ViTri) g.locations.add(p.ViTri);
  });
  return Array.from(map.values());
}

function renderPOS() {
  const q = document.getElementById("pos-search").value.toLowerCase().trim();
  const cat = document.getElementById("pos-filter-cat").value;
  const grid = document.getElementById("pos-grid");
  const groups = getGroupedProducts().filter(g => {
    const matchCat = !cat || g.DanhMuc === cat;
    const searchable = `${g.TenSP} ${g.MauSac} ${g.items.map(i => `${i.Size} ${i.ViTri} ${i.MaVach}`).join(" ")}`.toLowerCase();
    return matchCat && (!q || searchable.includes(q));
  });

  if (!groups.length) {
    grid.innerHTML = `<div class="col-span-2 text-center py-12 text-slate-400 text-sm">Không tìm thấy sản phẩm</div>`;
    return;
  }

  grid.innerHTML = groups.map(g => {
    const out = g.totalStock <= 0;
    const priceTxt = g.minPrice === g.maxPrice ? formatVND(g.minPrice) : `${formatVND(g.minPrice)} - ${formatVND(g.maxPrice)}`;
    const locTxt = g.locations.size === 1 ? [...g.locations][0] : (g.locations.size > 1 ? "Nhiều kệ" : "");
    const imgHtml = g.HinhAnh
      ? `<img src="${esc(g.HinhAnh)}" loading="lazy" referrerpolicy="no-referrer" class="w-full h-28 object-cover rounded-t-xl" onerror="this.outerHTML='<div class=\\'w-full h-28 bg-blue-50 flex items-center justify-center rounded-t-xl text-blue-300\\'>👟</div>'">`
      : `<div class="w-full h-24 bg-blue-50 flex items-center justify-center rounded-t-xl text-3xl">👟</div>`;

    return `
      <div onclick="openSizePicker('${esc(g.key)}')" class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between active:scale-95 transition cursor-pointer ${out ? 'opacity-55' : ''}">
        <div>
          ${imgHtml}
          <div class="p-2.5">
            <h3 class="font-bold text-xs line-clamp-2 leading-snug">${esc(g.TenSP)}</h3>
            <div class="flex flex-wrap gap-1 mt-1">
              ${g.MauSac ? `<span class="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">${esc(g.MauSac)}</span>` : ''}
              ${locTxt ? `<span class="text-[10px] bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded">📍 ${esc(locTxt)}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="px-2.5 pb-2.5 flex items-center justify-between">
          <span class="font-bold text-blue-600 text-xs">${priceTxt}</span>
          <span class="text-[10px] ${out ? 'text-red-500 font-bold' : 'text-slate-500'}">${out ? 'Hết hàng' : `${g.items.length} size (${g.totalStock})`}</span>
        </div>
      </div>`;
  }).join("");
}

function openSizePicker(groupKey) {
  const g = getGroupedProducts().find(x => x.key === groupKey);
  if (!g) return;
  document.getElementById("sp-modal-name").textContent = g.TenSP;
  document.getElementById("sp-modal-meta").textContent = `${g.DanhMuc || "Sản phẩm"}${g.MauSac ? " • Màu: " + g.MauSac : ""}`;
  document.getElementById("sp-modal-sizes").innerHTML = g.items.map(item => {
    const stock = Math.round(Number(item.TonKho || 0));
    return `
      <button onclick="${stock > 0 ? `addToCart('${esc(item.ID)}'); closeModal('size-picker-modal')` : ''}"
              class="w-full flex items-center justify-between p-3 rounded-xl border ${stock > 0 ? 'bg-white hover:bg-blue-50 border-slate-200 active:scale-98' : 'bg-slate-50 opacity-50 cursor-not-allowed'}">
        <div class="text-left">
          <span class="font-bold text-sm">Size ${esc(item.Size)}</span>
          ${item.ViTri ? `<span class="ml-2 text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">📍 ${esc(item.ViTri)}</span>` : ''}
          <p class="text-xs text-slate-500 mt-0.5">Tồn kho: <b>${stock}</b></p>
        </div>
        <div class="text-right">
          <span class="font-bold text-blue-600 text-sm">${formatVND(item.GiaBan)}</span>
          <p class="text-[10px] text-blue-500">${stock > 0 ? '+ Thêm vào giỏ' : 'Hết hàng'}</p>
        </div>
      </button>`;
  }).join("");
  document.getElementById("size-picker-modal").classList.remove("hidden");
}

function addToCart(id) {
  const p = products.find(x => x.ID == id);
  if (!p || Number(p.TonKho) <= 0) return showToast("Sản phẩm đã hết hàng!");
  const ex = cart.find(c => c.ID == id);
  if (ex) {
    if (ex.qty >= Number(p.TonKho)) return showToast("Đã đạt tối đa tồn kho!");
    ex.qty++;
  } else {
    cart.push({ ...p, qty: 1 });
  }
  updateCartUI();
  showToast(`+1 ${p.TenSP} (Size ${p.Size})`);
}

function updateCartUI() {
  const bar = document.getElementById("floating-cart");
  const isPos = !document.getElementById("tab-pos").classList.contains("hidden");
  if (!cart.length || !isPos) return bar.classList.add("hidden");
  bar.classList.remove("hidden");
  document.getElementById("cart-count").textContent = cart.reduce((s, i) => s + i.qty, 0);
  document.getElementById("cart-total").textContent = formatVND(cart.reduce((s, i) => s + i.qty * Math.round(Number(i.GiaBan || 0)), 0));
}

function openCartModal() {
  if (!cart.length) return;
  if (!currentCheckoutReqId) {
    currentCheckoutReqId = "REQ_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }
  document.getElementById("cart-items-list").innerHTML = cart.map((item, idx) => `
    <div class="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl">
      <div class="flex-1 pr-2">
        <p class="font-bold text-xs">${esc(item.TenSP)}</p>
        <p class="text-[11px] text-slate-500">${item.MauSac ? esc(item.MauSac) + ' • ' : ''}Size ${esc(item.Size)} • ${formatVND(item.GiaBan)}</p>
      </div>
      <div class="flex items-center gap-2">
        <button onclick="changeCartQty(${idx}, -1)" class="w-7 h-7 bg-white border rounded-lg font-bold">-</button>
        <span class="text-xs font-bold w-4 text-center">${item.qty}</span>
        <button onclick="changeCartQty(${idx}, 1)" class="w-7 h-7 bg-white border rounded-lg font-bold">+</button>
      </div>
    </div>`).join("");
  recalcCartTotals();
  document.getElementById("cart-modal").classList.remove("hidden");
}

function changeCartQty(idx, delta) {
  const item = cart[idx];
  const p = products.find(x => x.ID == item.ID);
  if (delta > 0 && item.qty >= Number(p.TonKho)) return showToast("Không đủ tồn kho!");
  item.qty += delta;
  if (item.qty <= 0) cart.splice(idx, 1);
  if (!cart.length) {
    cancelCheckout(true);
  } else {
    openCartModal();
    updateCartUI();
  }
}

// Hủy / Thoát trạng thái thanh toán: tắt camera (nếu đang bật), reset giỏ hàng & currentCheckoutReqId
function cancelCheckout(silent = false) {
  closeScanner();
  cart = [];
  currentCheckoutReqId = "";
  paymentMethod = "Tiền mặt";
  document.getElementById("cust-name").value = "";
  document.getElementById("cust-phone").value = "";
  document.getElementById("cart-discount-val").value = "0";
  document.getElementById("cart-discount-type").value = "vnd";
  document.getElementById("cart-vietqr-box").classList.add("hidden");
  document.getElementById("cart-vietqr-img").src = "";
  setPaymentMethod("Tiền mặt");
  closeModal("size-picker-modal");
  closeModal("cart-modal");
  updateCartUI();
  if (!silent) showToast("Đã hủy thanh toán & làm trống giỏ hàng");
}

function setPaymentMethod(pm) {
  paymentMethod = pm;
  const cashBtn = document.getElementById("pm-cash");
  const bankBtn = document.getElementById("pm-bank");
  cashBtn.className = pm === "Tiền mặt" ? "py-2 rounded-xl border-2 border-blue-600 bg-blue-50 text-blue-700" : "py-2 rounded-xl border border-slate-200 bg-white text-slate-600";
  bankBtn.className = pm === "Chuyển khoản" ? "py-2 rounded-xl border-2 border-blue-600 bg-blue-50 text-blue-700" : "py-2 rounded-xl border border-slate-200 bg-white text-slate-600";
  recalcCartTotals();
}

function recalcCartTotals() {
  const sub = Math.round(cart.reduce((s, i) => s + i.qty * Math.round(Number(i.GiaBan || 0)), 0));
  const discVal = Number(document.getElementById("cart-discount-val").value || 0);
  const discType = document.getElementById("cart-discount-type").value;
  const disc = discType === "pct"
    ? Math.round(sub * Math.min(100, Math.max(0, discVal)) / 100)
    : Math.min(sub, Math.max(0, Math.round(discVal)));
  const finalAmt = Math.max(0, sub - disc);

  document.getElementById("modal-cart-sub").textContent = formatVND(sub);
  document.getElementById("modal-cart-disc").textContent = "-" + formatVND(disc);
  document.getElementById("modal-cart-final").textContent = formatVND(finalAmt);

  if (isOwner()) {
    const totalCost = Math.round(cart.reduce((s, i) => s + i.qty * Math.round(Number(i.GiaNhap || 0)), 0));
    const profit = Math.round(finalAmt - totalCost);
    const pRow = document.getElementById("modal-cart-profit-row");
    const pLbl = document.getElementById("modal-cart-profit-label");
    const pVal = document.getElementById("modal-cart-profit");
    const pd = getProfitDisplay(profit);

    pRow.classList.remove("hidden", "text-green-600", "text-red-800");
    pRow.classList.add(pd.isLoss ? "text-red-800" : "text-green-600");
    pLbl.textContent = pd.isLoss ? "Lỗ dự kiến:" : "Lãi dự kiến:";
    pVal.textContent = pd.amountText;
    document.getElementById("modal-loss-warn").classList.toggle("hidden", profit >= 0);
  } else {
    document.getElementById("modal-cart-profit-row").classList.add("hidden");
    document.getElementById("modal-loss-warn").classList.add("hidden");
  }

  const qrBox = document.getElementById("cart-vietqr-box");
  if (paymentMethod === "Chuyển khoản" && finalAmt > 0) {
    qrBox.classList.remove("hidden");
    document.getElementById("cart-vietqr-img").src = `https://img.vietqr.io/image/${VCB_BANK}-${VCB_ACC}-compact2.svg?amount=${finalAmt}&addInfo=${encodeURIComponent("TT SHOP MOT TRE")}&accountName=${encodeURIComponent(SHOP_NAME)}`;
  } else {
    qrBox.classList.add("hidden");
  }
  return { sub, disc, finalAmt };
}

async function submitOrder() {
  if (!cart.length) return;
  if (!currentCheckoutReqId) {
    currentCheckoutReqId = "REQ_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  }
  const btn = document.getElementById("btn-submit-order");
  btn.disabled = true; btn.textContent = "Đang xử lý...";
  const { sub, disc } = recalcCartTotals();

  try {
    const res = await apiPost({
      action: "createOrder",
      data: {
        KhachHang: document.getElementById("cust-name").value.trim() || "Khách lẻ",
        SDT: document.getElementById("cust-phone").value.trim(),
        PhuongThuc: paymentMethod,
        TamTinh: sub,
        GiamGia: disc,
        items: cart.map(c => ({ ID: c.ID, TenSP: c.TenSP, qty: c.qty })),
        requestId: currentCheckoutReqId
      }
    });
    if (res.status === "success") {
      showToast(`Đã tạo đơn ${res.maDon}!`);
      cancelCheckout(true);
      await loadData();
    } else alert(res.message);
  } catch (e) {
    alert("Lỗi kết nối khi tạo đơn!");
  } finally {
    btn.disabled = false; btn.textContent = "Hoàn tất & Trừ kho";
  }
}

// ==================== KHO HÀNG & NHẬP XUẤT TỒN ====================
function switchInvSub(sub) {
  document.getElementById("inv-sub-list").classList.toggle("hidden", sub !== "list");
  document.getElementById("inv-sub-history").classList.toggle("hidden", sub !== "history");
  document.getElementById("sub-btn-list").className = sub === "list" ? "flex-1 py-1.5 rounded-lg bg-white text-blue-600 shadow-sm" : "flex-1 py-1.5 rounded-lg text-slate-600";
  document.getElementById("sub-btn-history").className = sub === "history" ? "flex-1 py-1.5 rounded-lg bg-white text-blue-600 shadow-sm" : "flex-1 py-1.5 rounded-lg text-slate-600";
}

function setInvFilter(f) {
  invFilter = f;
  ["all", "low", "out"].forEach(k => {
    document.getElementById(`inv-f-${k}`).className = k === f
      ? "px-3 py-1 rounded-full bg-blue-600 text-white font-medium"
      : "px-3 py-1 rounded-full bg-white border text-slate-600 font-medium";
  });
  renderInventory();
}

function renderInventory() {
  const q = document.getElementById("inv-search").value.toLowerCase().trim();
  const list = document.getElementById("inventory-list");
  const filtered = products.filter(p => {
    const stock = Math.round(Number(p.TonKho || 0));
    if (invFilter === "low" && (stock <= 0 || stock > 2)) return false;
    if (invFilter === "out" && stock > 0) return false;
    return `${p.TenSP} ${p.MauSac} ${p.Size} ${p.ViTri} ${p.MaVach}`.toLowerCase().includes(q);
  });

  list.innerHTML = filtered.map(p => {
    const stock = Math.round(Number(p.TonKho || 0));
    return `
      <div class="bg-white p-3 rounded-xl border border-slate-200 shadow-sm space-y-2">
        <div class="flex justify-between items-start gap-2">
          <div class="flex-1">
            <p class="font-bold text-xs">${esc(p.TenSP)} ${p.MauSac ? `(${esc(p.MauSac)})` : ''}</p>
            <div class="flex flex-wrap gap-1.5 mt-1 text-[11px]">
              <span class="bg-slate-100 px-2 py-0.5 rounded font-semibold">Size: ${esc(p.Size)}</span>
              ${p.ViTri ? `<span class="bg-amber-50 text-amber-700 px-2 py-0.5 rounded">📍 ${esc(p.ViTri)}</span>` : ''}
              <span class="text-blue-600 font-bold">${formatVND(p.GiaBan)}</span>
              ${isOwner() ? `<span class="text-slate-400">Vốn: ${formatVND(p.GiaNhap)}</span>` : ''}
            </div>
          </div>
          <span class="px-2 py-1 rounded-lg text-xs font-bold ${stock === 0 ? 'bg-red-100 text-red-600' : (stock <= 2 ? 'bg-orange-100 text-orange-600' : 'bg-green-100 text-green-700')}">
            Tồn: ${stock}
          </span>
        </div>
        <div class="flex items-center justify-end gap-1.5 border-t pt-2 text-[11px]">
          <button onclick="openRestockModal('${esc(p.ID)}')" class="px-2.5 py-1 bg-green-50 text-green-700 rounded-lg font-bold">+ Nhập thêm</button>
          <button onclick="openQRModal('${esc(p.ID)}')" class="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg font-medium">Mã QR</button>
          ${isOwner() ? `
            <button onclick="openDuplicateModelModal('${esc(p.ID)}')" class="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg font-medium">Nhân bản</button>
            <button onclick="openEditProductModal('${esc(p.ID)}')" class="p-1.5 bg-slate-100 rounded-lg text-slate-600"><i data-lucide="edit-2" class="w-3.5 h-3.5"></i></button>
            <button onclick="deleteProduct('${esc(p.ID)}')" class="p-1.5 bg-red-50 rounded-lg text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
          ` : ''}
        </div>
      </div>`;
  }).join("") || `<p class="text-center text-slate-400 text-sm py-8">Không có dữ liệu phù hợp</p>`;
  lucide.createIcons();
}

// ==================== THÊM / SỬA / NHÂN BẢN SẢN PHẨM & NÉN ẢNH ====================
let batchRows = [];
function openAddProductModal() {
  resetProductForm();
  document.getElementById("pm-mode").value = "batch";
  document.getElementById("prod-modal-title").textContent = "Thêm mẫu mới (nhiều size)";
  document.getElementById("pm-single-area").classList.add("hidden");
  document.getElementById("pm-batch-area").classList.remove("hidden");
  batchRows = [];
  switchSizePreset("shoe");
  document.getElementById("product-modal").classList.remove("hidden");
}

function openDuplicateModelModal(id) {
  const p = products.find(x => x.ID == id);
  if (!p) return;
  openAddProductModal();
  document.getElementById("prod-modal-title").textContent = "Nhân bản sang màu/mẫu mới";
  document.getElementById("pm-name").value = p.TenSP;
  document.getElementById("pm-cat").value = p.DanhMuc;
  document.getElementById("pm-color").value = "";
  document.getElementById("pm-loc").value = p.ViTri;
  document.getElementById("pm-cost").value = Math.round(Number(p.GiaNhap || 0));
  document.getElementById("pm-price").value = Math.round(Number(p.GiaBan || 0));
}

function openEditProductModal(id) {
  const p = products.find(x => x.ID == id);
  if (!p) return;
  resetProductForm();
  document.getElementById("pm-mode").value = "edit";
  document.getElementById("pm-edit-id").value = p.ID;
  document.getElementById("prod-modal-title").textContent = "Sửa thông tin sản phẩm";
  document.getElementById("pm-single-area").classList.remove("hidden");
  document.getElementById("pm-batch-area").classList.add("hidden");

  document.getElementById("pm-name").value = p.TenSP;
  document.getElementById("pm-cat").value = p.DanhMuc;
  document.getElementById("pm-color").value = p.MauSac;
  document.getElementById("pm-loc").value = p.ViTri;
  document.getElementById("pm-cost").value = Math.round(Number(p.GiaNhap || 0));
  document.getElementById("pm-price").value = Math.round(Number(p.GiaBan || 0));
  document.getElementById("pm-img-url").value = p.HinhAnh || "";
  if (p.HinhAnh) {
    document.getElementById("pm-img-preview").innerHTML = `<img src="${esc(p.HinhAnh)}" referrerpolicy="no-referrer" class="w-full h-full object-cover">`;
    document.getElementById("pm-img-status").textContent = "Đã có ảnh mẫu";
  }

  document.getElementById("pm-single-size").value = p.Size;
  document.getElementById("pm-single-stock").value = Math.round(Number(p.TonKho || 0));
  document.getElementById("pm-single-barcode").value = p.MaVach || "";
  document.getElementById("product-modal").classList.remove("hidden");
}

function resetProductForm() {
  document.getElementById("product-form").reset();
  const camInp = document.getElementById("pm-img-camera");
  const galInp = document.getElementById("pm-img-gallery");
  if (camInp) camInp.value = "";
  if (galInp) galInp.value = "";
  document.getElementById("pm-img-url").value = "";
  document.getElementById("pm-img-preview").innerHTML = `<i data-lucide="image" class="w-7 h-7"></i>`;
  document.getElementById("pm-img-status").textContent = "Chưa có ảnh (tự dùng icon)";
  lucide.createIcons();
}

function switchSizePreset(type) {
  document.getElementById("preset-shoe").className = type === "shoe" ? "px-2 py-0.5 rounded bg-blue-600 text-white font-semibold" : "px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold";
  document.getElementById("preset-cloth").className = type === "cloth" ? "px-2 py-0.5 rounded bg-blue-600 text-white font-semibold" : "px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold";
  const arr = type === "shoe" ? SHOE_SIZES : CLOTH_SIZES;
  document.getElementById("size-preset-chips").innerHTML = arr.map(s => `
    <button type="button" onclick="toggleBatchSize('${s}')" class="px-2.5 py-1 border rounded-lg text-xs font-bold ${batchRows.some(r => r.Size === s) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700'}">
      ${s}
    </button>`).join("");
}

function toggleBatchSize(size) {
  const idx = batchRows.findIndex(r => r.Size === size);
  if (idx >= 0) batchRows.splice(idx, 1);
  else batchRows.push({ Size: size, TonKho: 1, MaVach: "" });
  renderBatchRows();
  const isShoe = SHOE_SIZES.includes(size);
  switchSizePreset(isShoe ? "shoe" : "cloth");
}

function addCustomSizeRow() {
  const inp = document.getElementById("custom-size-input");
  const sz = inp.value.trim();
  if (!sz) return;
  if (!batchRows.some(r => r.Size.toLowerCase() === sz.toLowerCase())) {
    batchRows.push({ Size: sz, TonKho: 1, MaVach: "" });
    renderBatchRows();
  }
  inp.value = "";
}

function renderBatchRows() {
  document.getElementById("batch-size-rows").innerHTML = batchRows.map((r, idx) => `
    <div class="flex items-center gap-1.5 bg-slate-50 p-2 rounded-lg border text-xs">
      <span class="font-bold w-12 shrink-0">Sz ${esc(r.Size)}</span>
      <input type="number" min="0" value="${r.TonKho}" onchange="batchRows[${idx}].TonKho = this.value" placeholder="SL" class="w-16 p-1.5 border rounded bg-white text-center font-bold">
      <input type="text" value="${esc(r.MaVach)}" onchange="batchRows[${idx}].MaVach = this.value" placeholder="Mã vạch (tùy chọn)" class="flex-1 p-1.5 border rounded bg-white text-xs">
      <button type="button" onclick="openScanner('form_batch', ${idx})" class="p-1.5 bg-white border rounded"><i data-lucide="scan-line" class="w-3.5 h-3.5"></i></button>
      <button type="button" onclick="batchRows.splice(${idx}, 1); renderBatchRows()" class="p-1.5 text-red-500">✕</button>
    </div>`).join("") || `<p class="text-xs text-slate-400 text-center py-2">Chạm vào các nút Size ở trên để chọn</p>`;
  lucide.createIcons();
}

// Nén ảnh & Upload lên Google Drive
async function handleImageUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  const st = document.getElementById("pm-img-status");
  st.textContent = "Đang nén và tải ảnh lên...";

  try {
    const compressedBase64 = await compressImage(file, 500, 0.72);
    document.getElementById("pm-img-preview").innerHTML = `<img src="${compressedBase64}" class="w-full h-full object-cover">`;

    const res = await apiPost({ action: "uploadImage", base64: compressedBase64, mimeType: "image/jpeg", fileName: "sp" });
    if (res.status === "success") {
      document.getElementById("pm-img-url").value = res.url;
      st.textContent = "✓ Đã lưu ảnh lên Drive!";
    } else throw new Error(res.message);
  } catch (err) {
    st.textContent = "Lỗi tải ảnh!";
    showToast("Không tải được ảnh lên Drive");
  } finally {
    event.target.value = "";
  }
}

function compressImage(file, maxSize, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > h && w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; }
        else if (h >= w && h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function saveProductForm(e) {
  e.preventDefault();
  const mode = document.getElementById("pm-mode").value;
  const btn = document.getElementById("btn-save-prod");
  btn.disabled = true; btn.textContent = "Đang lưu...";

  try {
    const common = {
      TenSP: document.getElementById("pm-name").value.trim(),
      DanhMuc: document.getElementById("pm-cat").value.trim() || "Giày dép",
      MauSac: document.getElementById("pm-color").value.trim(),
      ViTri: document.getElementById("pm-loc").value.trim(),
      GiaNhap: Math.round(Number(document.getElementById("pm-cost").value || 0)),
      GiaBan: Math.round(Number(document.getElementById("pm-price").value || 0)),
      HinhAnh: document.getElementById("pm-img-url").value
    };

    let res;
    if (mode === "batch") {
      if (!batchRows.length) { alert("Vui lòng chọn ít nhất 1 Size!"); btn.disabled = false; btn.textContent = "Lưu vào kho"; return; }
      res = await apiPost({ action: "addProductBatch", data: { ...common, sizes: batchRows } });
    } else {
      res = await apiPost({
        action: "updateProduct",
        data: {
          ...common,
          ID: document.getElementById("pm-edit-id").value,
          Size: document.getElementById("pm-single-size").value.trim(),
          TonKho: Math.round(Number(document.getElementById("pm-single-stock").value || 0)),
          MaVach: document.getElementById("pm-single-barcode").value.trim()
        }
      });
    }

    if (res.status === "success") {
      showToast("Đã lưu sản phẩm!");
      closeModal("product-modal");
      await loadData();
    } else alert(res.message);
  } catch (err) {
    alert("Lỗi lưu sản phẩm!");
  } finally {
    btn.disabled = false; btn.textContent = "Lưu vào kho";
  }
}

async function deleteProduct(id) {
  if (!confirm("Xóa dòng sản phẩm/size này khỏi kho?")) return;
  const res = await apiPost({ action: "deleteProduct", id });
  if (res.status === "success") { showToast("Đã xóa!"); loadData(); }
  else alert(res.message);
}

// ==================== NHẬP THÊM HÀNG & QR ====================
function openRestockModal(id) {
  const p = products.find(x => x.ID == id);
  if (!p) return;
  document.getElementById("rs-id").value = p.ID;
  document.getElementById("rs-name").textContent = `${p.TenSP} (${p.MauSac ? p.MauSac + ' • ' : ''}Size ${p.Size}) — Hiện còn: ${p.TonKho}`;
  document.getElementById("rs-qty").value = 1;
  document.getElementById("rs-cost").value = "";
  document.getElementById("rs-note").value = "";
  document.getElementById("rs-cost-box").classList.toggle("hidden", !isOwner());
  document.getElementById("restock-modal").classList.remove("hidden");
}

async function submitRestock() {
  const btn = document.getElementById("btn-submit-restock");
  btn.disabled = true; btn.textContent = "Đang nhập kho...";
  try {
    const rawCost = document.getElementById("rs-cost").value;
    const res = await apiPost({
      action: "restockProduct",
      data: {
        ID: document.getElementById("rs-id").value,
        addQty: Math.round(Number(document.getElementById("rs-qty").value || 0)),
        newCost: rawCost !== "" ? Math.round(Number(rawCost)) : "",
        ghiChu: document.getElementById("rs-note").value.trim()
      }
    });
    if (res.status === "success") {
      showToast("Đã nhập thêm hàng!");
      closeModal("restock-modal");
      await loadData();
    } else alert(res.message);
  } finally {
    btn.disabled = false; btn.textContent = "Xác nhận nhập kho";
  }
}

function openQRModal(id) {
  const p = products.find(x => x.ID == id);
  if (!p) return;
  const code = p.MaVach || p.ID;
  document.getElementById("qr-title").textContent = p.TenSP;
  document.getElementById("qr-sub").textContent = `${p.MauSac ? p.MauSac + ' • ' : ''}Size ${p.Size} • ${formatVND(p.GiaBan)}`;
  document.getElementById("qr-code-text").textContent = code;
  const box = document.getElementById("qr-canvas-box");
  box.innerHTML = "";
  new QRCode(box, { text: String(code), width: 160, height: 160 });
  document.getElementById("qr-modal").classList.remove("hidden");
}

// ==================== LỌC THỜI GIAN & BÁO CÁO KHO / ĐƠN HÀNG ====================
function inPeriod(isoStr, period) {
  if (period === "all") return true;
  const d = new Date(isoStr);
  if (isNaN(d)) return true;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "today") return d >= startToday;
  if (period === "week") {
    const day = now.getDay() || 7;
    const startWeek = new Date(startToday);
    startWeek.setDate(startToday.getDate() - (day - 1));
    return d >= startWeek;
  }
  if (period === "month") return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  return true;
}

function getPeriodLabel(period) {
  const labels = {
    today: "Hôm nay",
    week: "Tuần này",
    month: "Tháng này",
    all: "Tất cả thời gian"
  };
  return labels[period] || "";
}

function setKhoPeriod(p) {
  khoPeriod = p;
  document.querySelectorAll(".kho-period-btn").forEach(b => {
    const act = b.dataset.p === p;
    b.className = act ? "kho-period-btn flex-1 py-1.5 rounded-lg bg-blue-600 text-white font-medium" : "kho-period-btn flex-1 py-1.5 rounded-lg bg-white border text-slate-600 font-medium";
  });
  renderKhoHistory();
}

function renderKhoHistory() {
  const filtered = khoHistory.filter(k => inPeriod(k.TimestampISO, khoPeriod));
  let totalIn = 0, totalOut = 0;
  filtered.forEach(k => {
    const q = Math.round(Number(k.SoLuong || 0));
    if (q > 0) totalIn += q; else totalOut += Math.abs(q);
  });
  document.getElementById("stat-kho-in").textContent = "+" + totalIn;
  document.getElementById("stat-kho-out").textContent = "-" + totalOut;
  document.getElementById("stat-kho-total").textContent = products.reduce((s, p) => s + Math.round(Number(p.TonKho || 0)), 0);

  document.getElementById("kho-history-list").innerHTML = filtered.map(k => {
    const q = Math.round(Number(k.SoLuong || 0));
    return `
      <div class="bg-white p-2.5 rounded-xl border text-xs flex justify-between items-center">
        <div>
          <span class="font-bold ${q > 0 ? 'text-green-600' : 'text-orange-600'}">[${esc(k.Loai)}]</span>
          <span class="font-semibold">${esc(k.TenSP)} (${esc(k.Size)})</span>
          <p class="text-[10px] text-slate-400">${esc(k.ThoiGian)} • ${esc(k.GhiChu)} • ${esc(k.NguoiTao)}</p>
        </div>
        <div class="text-right">
          <span class="font-extrabold text-sm ${q > 0 ? 'text-green-600' : 'text-orange-600'}">${q > 0 ? '+' + q : q}</span>
          <p class="text-[10px] text-slate-400">Tồn sau: ${Math.round(Number(k.TonSau || 0))}</p>
        </div>
      </div>`;
  }).join("") || `<p class="text-center text-slate-400 text-xs py-6">Chưa có biến động kho trong kỳ này</p>`;
}

function setOrderPeriod(p) {
  orderPeriod = p;
  document.querySelectorAll(".ord-period-btn").forEach(b => {
    const act = b.dataset.p === p;
    b.className = act ? "ord-period-btn flex-1 py-1.5 rounded-lg bg-blue-600 text-white font-medium" : "ord-period-btn flex-1 py-1.5 rounded-lg bg-white border text-slate-600 font-medium";
  });
  renderOrders();
}

function renderOrders() {
  const filtered = orders.filter(o => inPeriod(o.TimestampISO, orderPeriod));
  let rev = 0, cash = 0, bank = 0, profit = 0;
  filtered.forEach(o => {
    const tt = Math.round(Number(o.ThanhTien || 0));
    rev += tt;
    if (o.PhuongThuc === "Chuyển khoản") bank += tt; else cash += tt;
    profit += Math.round(Number(o.TienLai || 0));
  });

  document.getElementById("stat-ord-count").textContent = filtered.length;
  document.getElementById("stat-ord-rev").textContent = formatVND(rev);
  document.getElementById("stat-ord-split").textContent = `TM: ${formatVND(cash)} • CK: ${formatVND(bank)}`;

  if (isOwner()) {
    const pd = getProfitDisplay(profit);
    const pLbl = document.getElementById("stat-ord-profit-label");
    const pEl = document.getElementById("stat-ord-profit");
    pLbl.textContent = pd.isLoss ? "Tiền lỗ ước tính" : "Tiền lãi ước tính";
    pEl.textContent = pd.isLoss ? pd.fullText : pd.amountText;
    pEl.className = `text-lg font-bold ${pd.isLoss ? "text-red-800" : "text-green-600"}`;
  }

  document.getElementById("orders-list").innerHTML = filtered.map(o => {
    const pd = getProfitDisplay(o.TienLai);
    return `
    <div class="bg-white p-3 rounded-xl border border-slate-200 shadow-sm space-y-1.5">
      <div class="flex justify-between items-center">
        <span class="font-bold text-xs text-blue-600">${esc(o.MaDon)} • <span class="text-slate-500 font-normal">${esc(o.PhuongThuc)}</span></span>
        <span class="text-[11px] text-slate-400">${esc(o.ThoiGian)}</span>
      </div>
      <p class="text-xs font-medium">${esc(o.KhachHang)} ${o.SDT ? `(${esc(o.SDT)})` : ''} <span class="text-slate-400">• NV: ${esc(o.NguoiTao)}</span></p>
      <p class="text-[11px] text-slate-600 bg-slate-50 p-2 rounded-lg">${esc(o.TomTat)}</p>
      <div class="flex justify-between items-center pt-1">
        <div class="flex items-center gap-1.5">
          <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${o.TrangThai === 'Hoàn thành' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}">${esc(o.TrangThai)}</span>
          <button onclick="openBillModal('${esc(o.MaDon)}')" class="text-[11px] px-2 py-0.5 bg-slate-100 rounded-lg font-semibold">Xem Bill</button>
          ${o.TrangThai === 'Hoàn thành' ? `<button onclick="openExchangeModal('${esc(o.MaDon)}')" class="text-[11px] px-2 py-0.5 bg-orange-50 text-orange-700 rounded-lg font-semibold">Đổi / Trả</button>` : ''}
        </div>
        <div class="text-right">
          <span class="font-bold text-sm ${Number(o.ThanhTien) < 0 ? 'text-red-700' : 'text-slate-800'}">${formatVND(o.ThanhTien)}</span>
          ${isOwner() ? `<p class="text-[10px] ${pd.colorClass}">${pd.fullText}</p>` : ''}
        </div>
      </div>
    </div>`;
  }).join("") || `<p class="text-center text-slate-400 text-sm py-8">Không có đơn hàng nào</p>`;

  document.getElementById("btn-load-more-orders").classList.toggle("hidden", !hasMoreOrders);
}

async function loadMoreOrders() {
  const btn = document.getElementById("btn-load-more-orders");
  btn.textContent = "Đang tải...";
  const res = await apiPost({ action: "loadMoreOrders", offset: orders.length, limit: 200 });
  if (res.status === "success") {
    orders = orders.concat(res.orders || []);
    hasMoreOrders = !!res.hasMoreOrders;
    renderOrders();
  }
  btn.textContent = "Tải thêm đơn cũ hơn...";
}

// ==================== XEM NHANH BẢNG THỐNG KÊ DOANH THU ====================
function openRevenueStatsModal() {
  revStatsMode = "daily";
  setRevStatsMode("daily");
  document.getElementById("revenue-stats-modal").classList.remove("hidden");
  lucide.createIcons();
}

function setRevStatsMode(mode) {
  revStatsMode = mode;
  document.getElementById("rev-mode-daily").className = mode === "daily"
    ? "flex-1 py-1.5 rounded-lg bg-white text-blue-600 shadow-sm"
    : "flex-1 py-1.5 rounded-lg text-slate-600";
  document.getElementById("rev-mode-detail").className = mode === "detail"
    ? "flex-1 py-1.5 rounded-lg bg-white text-blue-600 shadow-sm"
    : "flex-1 py-1.5 rounded-lg text-slate-600";
  renderRevenueStatsTable();
}

function renderRevenueStatsTable() {
  const filtered = orders.filter(o => inPeriod(o.TimestampISO, orderPeriod));
  document.getElementById("rev-stats-subtitle").textContent = `Kỳ: ${getPeriodLabel(orderPeriod)} (${filtered.length} giao dịch)`;

  const wrap = document.getElementById("rev-stats-table-wrap");
  if (!filtered.length) {
    wrap.innerHTML = `<p class="text-center text-slate-400 text-xs py-10">Chưa có dữ liệu doanh thu trong kỳ này</p>`;
    return;
  }

  const owner = isOwner();
  let sumCash = 0, sumBank = 0, sumTotal = 0, sumProfit = 0;
  let rowsHtml = "";

  if (revStatsMode === "daily") {
    const dayMap = new Map();
    filtered.forEach(o => {
      const dateKey = formatDateVN(o.TimestampISO, o.ThoiGian);
      const ts = new Date(o.TimestampISO).getTime() || 0;
      if (!dayMap.has(dateKey)) {
        dayMap.set(dateKey, { date: dateKey, count: 0, cash: 0, bank: 0, profit: 0, maxTs: ts });
      }
      const d = dayMap.get(dateKey);
      d.count++;
      if (ts > d.maxTs) d.maxTs = ts;
      const amt = Math.round(Number(o.ThanhTien || 0));
      if (o.PhuongThuc === "Chuyển khoản") d.bank += amt;
      else d.cash += amt;
      if (owner) d.profit += Math.round(Number(o.TienLai || 0));
    });

    const dayRows = Array.from(dayMap.values()).sort((a, b) => b.maxTs - a.maxTs);
    rowsHtml = dayRows.map(r => {
      const rowTotal = r.cash + r.bank;
      sumCash += r.cash;
      sumBank += r.bank;
      sumTotal += rowTotal;
      sumProfit += r.profit;
      const pd = getProfitDisplay(r.profit);

      return `
        <tr class="border-t border-slate-100">
          <td class="p-2 text-left whitespace-nowrap">
            <div class="font-semibold text-slate-800">${esc(r.date)}</div>
            <div class="text-[10px] text-slate-400">${r.count} đơn</div>
          </td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(r.cash)}</td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(r.bank)}</td>
          <td class="p-2 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">${formatMoneyNum(rowTotal)}</td>
          ${owner ? `<td class="p-2 text-right tabular-nums whitespace-nowrap ${pd.colorClass}">${pd.isLoss ? "Lỗ " + formatMoneyNum(Math.abs(r.profit)) : formatMoneyNum(r.profit)}</td>` : ""}
        </tr>`;
    }).join("");
  } else {
    const sorted = [...filtered].sort((a, b) => new Date(b.TimestampISO) - new Date(a.TimestampISO));
    rowsHtml = sorted.map(o => {
      const amt = Math.round(Number(o.ThanhTien || 0));
      const isBank = o.PhuongThuc === "Chuyển khoản";
      const cash = isBank ? 0 : amt;
      const bank = isBank ? amt : 0;
      const profit = Math.round(Number(o.TienLai || 0));
      sumCash += cash;
      sumBank += bank;
      sumTotal += amt;
      sumProfit += profit;
      const pd = getProfitDisplay(profit);

      return `
        <tr class="border-t border-slate-100">
          <td class="p-2 text-left">
            <div class="font-bold text-blue-600">${esc(o.MaDon)}</div>
            <div class="text-[10px] text-slate-400">${esc(o.ThoiGian)}</div>
          </td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(cash)}</td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(bank)}</td>
          <td class="p-2 text-right font-bold tabular-nums whitespace-nowrap ${amt < 0 ? 'text-red-700' : 'text-slate-800'}">${formatMoneyNum(amt)}</td>
          ${owner ? `<td class="p-2 text-right tabular-nums whitespace-nowrap ${pd.colorClass}">${pd.isLoss ? "Lỗ " + formatMoneyNum(Math.abs(profit)) : formatMoneyNum(profit)}</td>` : ""}
        </tr>`;
    }).join("");
  }

  const totalProfitDisp = getProfitDisplay(sumProfit);

  wrap.innerHTML = `
    <table class="w-full text-[11px] border-collapse">
      <thead class="bg-slate-100 text-slate-700 sticky top-0">
        <tr>
          <th class="p-2 text-left font-bold">${revStatsMode === "daily" ? "Ngày" : "Đơn hàng"}</th>
          <th class="p-2 text-right font-bold">Tiền mặt</th>
          <th class="p-2 text-right font-bold">Chuyển khoản</th>
          <th class="p-2 text-right font-bold">Tổng cộng</th>
          ${owner ? `<th class="p-2 text-right font-bold">Lãi/Lỗ</th>` : ""}
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot class="bg-blue-50 border-t-2 border-blue-200 font-extrabold text-slate-900">
        <tr>
          <td class="p-2 text-left">Tổng cộng</td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(sumCash)}</td>
          <td class="p-2 text-right tabular-nums whitespace-nowrap">${formatMoneyNum(sumBank)}</td>
          <td class="p-2 text-right text-blue-700 tabular-nums whitespace-nowrap">${formatMoneyNum(sumTotal)}</td>
          ${owner ? `<td class="p-2 text-right tabular-nums whitespace-nowrap ${totalProfitDisp.colorClass}">${totalProfitDisp.isLoss ? "Lỗ " + formatMoneyNum(Math.abs(sumProfit)) : formatMoneyNum(sumProfit)}</td>` : ""}
        </tr>
      </tfoot>
    </table>`;
}

// ==================== XEM BILL & ĐỔI SIZE / HOÀN ĐƠN ====================
function openBillModal(maDon) {
  const o = orders.find(x => x.MaDon == maDon);
  if (!o) return;
  let items = [];
  try { items = JSON.parse(o.ChiTietJSON || "[]"); } catch (e) {}

  const itemsHtml = items.length
    ? items.map(i => `<div class="flex justify-between"><span>${esc(i.TenSP)} (${esc(i.Size)}) x${i.qty}</span><b>${formatVND(Math.round(Number(i.GiaBan || 0)) * i.qty)}</b></div>`).join("")
    : `<p>${esc(o.TomTat)}</p>`;

  const qrHtml = (o.PhuongThuc === "Chuyển khoản" && Number(o.ThanhTien) > 0)
    ? `<div class="text-center pt-2"><img src="https://img.vietqr.io/image/${VCB_BANK}-${VCB_ACC}-compact2.svg?amount=${Math.round(Number(o.ThanhTien))}&addInfo=${encodeURIComponent(o.MaDon)}" class="w-36 h-36 mx-auto border rounded-lg p-1"></div>`
    : "";

  document.getElementById("bill-content").innerHTML = `
    <div class="flex justify-between"><span>Mã đơn:</span><b>${esc(o.MaDon)}</b></div>
    <div class="flex justify-between"><span>Thời gian:</span><span>${esc(o.ThoiGian)}</span></div>
    <div class="flex justify-between"><span>Khách hàng:</span><span>${esc(o.KhachHang)} ${o.SDT ? '- ' + esc(o.SDT) : ''}</span></div>
    <div class="flex justify-between"><span>Thu ngân:</span><span>${esc(o.NguoiTao)}</span></div>
    <div class="border-t border-b border-dashed py-2 my-2 space-y-1">${itemsHtml}</div>
    <div class="flex justify-between"><span>Tạm tính:</span><span>${formatVND(o.TamTinh)}</span></div>
    ${Number(o.GiamGia) > 0 ? `<div class="flex justify-between text-red-500"><span>Giảm giá:</span><span>-${formatVND(o.GiamGia)}</span></div>` : ''}
    <div class="flex justify-between text-sm font-extrabold"><span>THANH TOÁN (${esc(o.PhuongThuc)}):</span><span>${formatVND(o.ThanhTien)}</span></div>
    ${qrHtml}`;
  document.getElementById("bill-modal").classList.remove("hidden");
}

function openExchangeModal(maDon) {
  const o = orders.find(x => x.MaDon == maDon);
  if (!o) return;
  let items = [];
  try { items = JSON.parse(o.ChiTietJSON || "[]"); } catch (e) {}
  if (!items.length) return alert("Đơn này không có chi tiết sản phẩm để đổi.");

  const ratio = Number(o.TamTinh) > 0 ? (Number(o.ThanhTien) / Number(o.TamTinh)) : 1;
  exchangeCtx = {
    order: o,
    returnItems: items.map(i => ({ ...i, retQty: 0, netUnitPrice: Math.round(Number(i.GiaBan) * ratio) })),
    newItems: []
  };

  document.getElementById("ex-ma-don").textContent = maDon;
  document.getElementById("ex-disc").value = 0;
  renderExReturnList();
  renderExSearch();
  renderExNewSelected();
  recalcExchange();
  document.getElementById("exchange-modal").classList.remove("hidden");
}

function renderExReturnList() {
  document.getElementById("ex-return-list").innerHTML = exchangeCtx.returnItems.map((it, idx) => `
    <div class="flex items-center justify-between bg-slate-50 p-2 rounded-lg border">
      <div class="flex-1">
        <p class="font-bold">${esc(it.TenSP)} (Sz ${esc(it.Size)})</p>
        <p class="text-[10px] text-slate-500">Mua: ${it.qty} • Giá tính trả: ${formatVND(it.netUnitPrice)}/cái</p>
      </div>
      <div class="flex items-center gap-1.5">
        <span class="text-[10px]">Trả:</span>
        <input type="number" min="0" max="${it.qty}" value="${it.retQty}" onchange="exchangeCtx.returnItems[${idx}].retQty = Math.min(${it.qty}, Math.max(0, Math.round(Number(this.value || 0)))); recalcExchange()" class="w-12 p-1 border rounded text-center font-bold bg-white">
      </div>
    </div>`).join("");
}

function renderExSearch() {
  const q = document.getElementById("ex-search-new").value.toLowerCase().trim();
  const res = products.filter(p => Number(p.TonKho) > 0 && `${p.TenSP} ${p.MauSac} ${p.Size}`.toLowerCase().includes(q)).slice(0, 8);
  document.getElementById("ex-search-results").innerHTML = q ? res.map(p => `
    <div onclick="addExNewItem('${esc(p.ID)}')" class="p-2 bg-white border rounded-lg flex justify-between items-center cursor-pointer hover:bg-blue-50">
      <span><b>${esc(p.TenSP)}</b> (${esc(p.MauSac)} • Sz ${esc(p.Size)}) - Tồn: ${Math.round(Number(p.TonKho || 0))}</span>
      <span class="text-blue-600 font-bold">+ ${formatVND(p.GiaBan)}</span>
    </div>`).join("") : "";
}

function addExNewItem(id) {
  const p = products.find(x => x.ID == id);
  if (!p) return;
  const ex = exchangeCtx.newItems.find(x => x.ID == id);
  if (ex) { if (ex.qty < Number(p.TonKho)) ex.qty++; }
  else exchangeCtx.newItems.push({ ...p, qty: 1 });
  renderExNewSelected();
  recalcExchange();
}

function renderExNewSelected() {
  document.getElementById("ex-new-selected").innerHTML = exchangeCtx.newItems.map((it, idx) => `
    <div class="flex items-center justify-between bg-blue-50 p-2 rounded-lg border border-blue-200">
      <span><b>Mới:</b> ${esc(it.TenSP)} (Sz ${esc(it.Size)}) x${it.qty}</span>
      <div class="flex items-center gap-2">
        <b>${formatVND(Math.round(Number(it.GiaBan || 0)) * it.qty)}</b>
        <button onclick="exchangeCtx.newItems.splice(${idx}, 1); renderExNewSelected(); recalcExchange()" class="text-red-500 font-bold">✕</button>
      </div>
    </div>`).join("");
}

function recalcExchange() {
  const retVal = Math.round(exchangeCtx.returnItems.reduce((s, i) => s + i.retQty * i.netUnitPrice, 0));
  const newVal = Math.round(exchangeCtx.newItems.reduce((s, i) => s + i.qty * Math.round(Number(i.GiaBan || 0)), 0));
  const disc = Math.round(Number(document.getElementById("ex-disc").value || 0));
  const diff = Math.round((newVal - disc) - retVal);

  document.getElementById("ex-ret-val").textContent = formatVND(retVal);
  document.getElementById("ex-new-val").textContent = formatVND(newVal);
  const lbl = document.getElementById("ex-diff-label");
  const valEl = document.getElementById("ex-diff-val");
  if (diff > 0) { lbl.textContent = "Khách trả thêm:"; valEl.textContent = formatVND(diff); valEl.className = "text-blue-600"; }
  else if (diff < 0) { lbl.textContent = "Shop hoàn lại khách:"; valEl.textContent = formatVND(Math.abs(diff)); valEl.className = "text-red-800"; }
  else { lbl.textContent = "Đổi ngang giá:"; valEl.textContent = "0đ"; valEl.className = "text-green-600"; }
}

async function submitExchange() {
  const ret = exchangeCtx.returnItems.filter(i => i.retQty > 0).map(i => ({ ID: i.ID, TenSP: i.TenSP, qty: i.retQty, netUnitPrice: i.netUnitPrice }));
  if (!ret.length) return alert("Vui lòng chọn ít nhất 1 món khách trả lại!");
  const btn = document.getElementById("btn-submit-ex");
  btn.disabled = true; btn.textContent = "Đang xử lý...";

  try {
    const res = await apiPost({
      action: "exchangeOrder",
      data: {
        maDonGoc: exchangeCtx.order.MaDon,
        returnItems: ret,
        newItems: exchangeCtx.newItems.map(n => ({ ID: n.ID, TenSP: n.TenSP, qty: n.qty })),
        giamGiaMoi: Math.round(Number(document.getElementById("ex-disc").value || 0)),
        phuongThuc: document.getElementById("ex-pm").value
      }
    });
    if (res.status === "success") {
      showToast(`Đã tạo phiếu đổi/trả ${res.maDon}`);
      closeModal("exchange-modal");
      await loadData();
    } else alert(res.message);
  } finally {
    btn.disabled = false; btn.textContent = "Xác nhận Đổi / Hoàn đơn";
  }
}

// ==================== CAMERA QUÉT MÃ VẠCH / QR ====================
function openScanner(mode, targetIdx = null) {
  scannerMode = mode;
  scannerTargetIndex = targetIdx;
  scannerCancelRequested = false;
  document.getElementById("scanner-modal").classList.remove("hidden");

  if (html5QrCode) {
    try { html5QrCode.clear(); } catch (e) {}
  }
  html5QrCode = new Html5Qrcode("qr-reader");
  isScannerOpening = true;
  html5QrCode.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: 250, height: 160 } },
    (decodedText) => {
      playBeep();
      closeScanner();
      handleScannedCode(decodedText.trim());
    },
    () => {}
  ).then(() => {
    isScannerOpening = false;
    if (scannerCancelRequested && html5QrCode) {
      const inst = html5QrCode;
      html5QrCode = null;
      inst.stop().then(() => inst.clear()).catch(() => {});
    }
  }).catch(() => {
    isScannerOpening = false;
    if (!scannerCancelRequested) {
      alert("Không mở được Camera (hãy cấp quyền Camera cho trình duyệt).");
    }
    closeScanner();
  });
}

function closeScanner() {
  scannerCancelRequested = true;
  document.getElementById("scanner-modal").classList.add("hidden");
  if (html5QrCode && !isScannerOpening) {
    const inst = html5QrCode;
    html5QrCode = null;
    inst.stop().then(() => inst.clear()).catch(() => {});
  }
}

function handleScannedCode(code) {
  if (scannerMode === "form_single") {
    document.getElementById("pm-single-barcode").value = code;
    return showToast("Đã điền mã: " + code);
  }
  if (scannerMode === "form_batch" && scannerTargetIndex !== null) {
    batchRows[scannerTargetIndex].MaVach = code;
    renderBatchRows();
    return showToast("Đã điền mã: " + code);
  }

  const found = products.find(p => String(p.MaVach) === code || String(p.ID) === code);
  if (scannerMode === "pos") {
    if (found) addToCart(found.ID);
    else showToast("Không tìm thấy mã: " + code);
  } else if (scannerMode === "inv_search") {
    if (found) openRestockModal(found.ID);
    else {
      document.getElementById("inv-search").value = code;
      renderInventory();
      showToast("Không có mã này trong kho");
    }
  }
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

// ==================== THÔNG TIN HỘ KINH DOANH (ĐỒNG BỘ SHEET + KHÓA SỬA NHẦM) ====================
function getBizInfo() {
  return {
    name: bizInfo.name || DEFAULT_BIZ_INFO.name,
    address: bizInfo.address || "..................................................",
    mst: bizInfo.mst || "......................",
    location: bizInfo.location || DEFAULT_BIZ_INFO.location
  };
}

function applyBizInfoUI() {
  const fields = [
    ["biz-name", bizInfo.name || ""],
    ["biz-address", bizInfo.address || ""],
    ["biz-mst", bizInfo.mst || ""],
    ["biz-location", bizInfo.location || ""]
  ];

  const owner = isOwner();
  const canType = owner && isEditingBiz;

  fields.forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = val;
    el.readOnly = !canType;
    el.disabled = !owner;
    el.className = canType
      ? "biz-field w-full p-2 border border-blue-400 rounded-lg text-xs mt-0.5 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
      : "biz-field w-full p-2 border border-slate-200 rounded-lg text-xs mt-0.5 bg-slate-100 text-slate-500 cursor-not-allowed";
  });

  const badge = document.getElementById("biz-lock-badge");
  const editBtn = document.getElementById("btn-biz-edit");
  const cancelBtn = document.getElementById("btn-biz-cancel");
  const saveBtn = document.getElementById("btn-biz-save");

  if (!owner) {
    badge.textContent = "Chỉ Chủ shop sửa";
    badge.className = "text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold";
    editBtn.classList.remove("hidden");
    editBtn.disabled = true;
    editBtn.className = "w-full py-2 bg-slate-200 text-slate-400 rounded-lg text-xs font-bold opacity-60 cursor-not-allowed";
    cancelBtn.classList.add("hidden");
    saveBtn.classList.add("hidden");
    return;
  }

  if (canType) {
    badge.textContent = "Đang chỉnh sửa";
    badge.className = "text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold";
    editBtn.classList.add("hidden");
    cancelBtn.classList.remove("hidden");
    saveBtn.classList.remove("hidden");
  } else {
    badge.textContent = "Đã khóa đọc";
    badge.className = "text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold";
    editBtn.classList.remove("hidden");
    editBtn.disabled = false;
    editBtn.className = "w-full py-2 bg-slate-800 text-white rounded-lg text-xs font-bold active:scale-95 transition";
    cancelBtn.classList.add("hidden");
    saveBtn.classList.add("hidden");
  }
}

function startEditBizInfo() {
  if (!isOwner()) return;
  isEditingBiz = true;
  applyBizInfoUI();
  document.getElementById("biz-name").focus();
}

function cancelEditBizInfo() {
  isEditingBiz = false;
  applyBizInfoUI();
  showToast("Đã hủy chỉnh sửa & khóa lại");
}

async function saveBizInfo() {
  if (!isOwner()) return;
  const saveBtn = document.getElementById("btn-biz-save");
  const newInfo = {
    name: document.getElementById("biz-name").value.trim(),
    address: document.getElementById("biz-address").value.trim(),
    mst: document.getElementById("biz-mst").value.trim(),
    location: document.getElementById("biz-location").value.trim()
  };

  saveBtn.disabled = true;
  saveBtn.textContent = "Đang lưu...";
  try {
    const res = await apiPost({ action: "saveBizInfo", data: newInfo });
    if (res.status === "success") {
      bizInfo = { ...DEFAULT_BIZ_INFO, ...(res.bizInfo || newInfo) };
      localStorage.setItem("SMT_BIZ_INFO", JSON.stringify(bizInfo));
      isEditingBiz = false;
      applyBizInfoUI();
      showToast("Đã lưu & đồng bộ thông tin Hộ KD!");
    } else {
      alert(res.message || "Không lưu được thông tin Hộ kinh doanh.");
    }
  } catch (e) {
    alert("Lỗi kết nối khi lưu thông tin Hộ kinh doanh!");
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "💾 Lưu thông tin";
  }
}

// ==================== XUẤT EXCEL MẪU S1a-HKD (TT 152/2025/TT-BTC) ====================
function openExportS1aModal() {
  const now = new Date();
  document.getElementById("s1a-month-picker").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  document.getElementById("export-s1a-modal").classList.remove("hidden");
}

function toggleExportMonthInput() {
  const isMonth = document.getElementById("s1a-period-type").value === "month";
  document.getElementById("s1a-month-picker").classList.toggle("hidden", !isMonth);
}

function formatDateVN(isoStr, fallbackStr) {
  const d = new Date(isoStr);
  if (!isNaN(d)) {
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return String(fallbackStr || "").split(" ")[0];
}

function exportS1aExcel() {
  if (typeof XLSX === "undefined") return alert("Thư viện xuất Excel chưa tải xong, vui lòng thử lại!");

  const mode = document.querySelector('input[name="s1a-mode"]:checked').value; // 'daily' | 'order'
  const periodType = document.getElementById("s1a-period-type").value;
  let targetOrders = [];
  let kyKeKhai = "";

  if (periodType === "month") {
    const val = document.getElementById("s1a-month-picker").value; // YYYY-MM
    if (!val) return alert("Vui lòng chọn tháng!");
    const [yy, mm] = val.split("-").map(Number);
    kyKeKhai = `Tháng ${String(mm).padStart(2, "0")}/${yy}`;
    targetOrders = orders.filter(o => {
      const d = new Date(o.TimestampISO);
      return !isNaN(d) && d.getFullYear() === yy && (d.getMonth() + 1) === mm;
    });
  } else {
    targetOrders = orders.filter(o => inPeriod(o.TimestampISO, orderPeriod));
    const now = new Date();
    const labels = {
      today: `Ngày ${formatDateVN(now.toISOString())}`,
      week: `Tuần này (tính đến ${formatDateVN(now.toISOString())})`,
      month: `Tháng ${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`,
      all: "Toàn bộ kỳ phát sinh"
    };
    kyKeKhai = labels[orderPeriod] || "";
  }

  if (!targetOrders.length) return alert("Không có đơn hàng nào trong kỳ đã chọn!");

  const sorted = [...targetOrders].sort((a, b) => new Date(a.TimestampISO) - new Date(b.TimestampISO));
  const biz = getBizInfo();

  const dataRows = [];
  if (mode === "daily") {
    const dayMap = new Map();
    sorted.forEach(o => {
      const dateKey = formatDateVN(o.TimestampISO, o.ThoiGian);
      if (!dayMap.has(dateKey)) dayMap.set(dateKey, { date: dateKey, count: 0, cash: 0, bank: 0 });
      const entry = dayMap.get(dateKey);
      entry.count++;
      const amt = Math.round(Number(o.ThanhTien || 0));
      if (o.PhuongThuc === "Chuyển khoản") entry.bank += amt;
      else entry.cash += amt;
    });
    dayMap.forEach(d => {
      dataRows.push({
        ngay: d.date,
        dienGiai: `Doanh thu bán hàng hóa ngày ${d.date} (${d.count} giao dịch)`,
        cash: Math.round(d.cash),
        bank: Math.round(d.bank)
      });
    });
  } else {
    sorted.forEach(o => {
      const amt = Math.round(Number(o.ThanhTien || 0));
      const isBank = o.PhuongThuc === "Chuyển khoản";
      dataRows.push({
        ngay: formatDateVN(o.TimestampISO, o.ThoiGian),
        dienGiai: `${o.MaDon} - ${o.KhachHang}: ${o.TomTat}`,
        cash: isBank ? 0 : amt,
        bank: isBank ? amt : 0
      });
    });
  }

  const aoa = [
    [`HỘ, CÁ NHÂN KINH DOANH: ${biz.name || "..."}`, "", "Mẫu số S1a-HKD", "", ""],
    [`Địa chỉ: ${biz.address || "..."}`, "", "(Kèm theo Thông tư số 152/2025/TT-BTC", "", ""],
    [`Mã số thuế: ${biz.mst || "..."}`, "", "ngày 31/12/2025 của Bộ trưởng Bộ Tài chính)", "", ""],
    ["", "", "", "", ""],
    ["SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ", "", "", "", ""],
    [`Địa điểm kinh doanh: ${biz.location || "SHOP MOT TRE"}`, "", "", "", ""],
    [`Kỳ kê khai: ${kyKeKhai}`, "", "", "", ""],
    ["Đơn vị tính: Đồng", "", "", "", ""],
    ["Ngày tháng", "Diễn giải", "Số tiền", "", ""],
    ["A", "B", "Tiền mặt (1)", "Chuyển khoản (2)", "Tổng cộng (3)"]
  ];

  const startDataRow = 11;
  dataRows.forEach((r, idx) => {
    const excelRow = startDataRow + idx;
    const total = Math.round(r.cash + r.bank);
    aoa.push([
      r.ngay,
      r.dienGiai,
      { t: "n", v: Math.round(r.cash), z: "#,##0" },
      { t: "n", v: Math.round(r.bank), z: "#,##0" },
      { t: "n", v: total, f: `C${excelRow}+D${excelRow}`, z: "#,##0" }
    ]);
  });

  const endDataRow = startDataRow + dataRows.length - 1;
  const totalRowNum = endDataRow + 1;
  const sumCash = Math.round(dataRows.reduce((s, r) => s + r.cash, 0));
  const sumBank = Math.round(dataRows.reduce((s, r) => s + r.bank, 0));

  aoa.push([
    "",
    "Tổng cộng",
    { t: "n", v: sumCash, f: `SUM(C${startDataRow}:C${endDataRow})`, z: "#,##0" },
    { t: "n", v: sumBank, f: `SUM(D${startDataRow}:D${endDataRow})`, z: "#,##0" },
    { t: "n", v: sumCash + sumBank, f: `SUM(E${startDataRow}:E${endDataRow})`, z: "#,##0" }
  ]);

  const now = new Date();
  aoa.push(["", "", "", "", ""]);
  aoa.push(["", "", `Ngày ${String(now.getDate()).padStart(2, "0")} tháng ${String(now.getMonth() + 1).padStart(2, "0")} năm ${now.getFullYear()}`, "", ""]);
  aoa.push(["", "", "NGƯỜI ĐẠI DIỆN HỘ KINH DOANH / CÁ NHÂN KINH DOANH", "", ""]);
  aoa.push(["", "", "(Ký, ghi rõ họ tên, đóng dấu (nếu có))", "", ""]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }, { s: { r: 0, c: 2 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }, { s: { r: 1, c: 2 }, e: { r: 1, c: 4 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 1 } }, { s: { r: 2, c: 2 }, e: { r: 2, c: 4 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 4 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 4 } },
    { s: { r: 6, c: 0 }, e: { r: 6, c: 4 } },
    { s: { r: 8, c: 2 }, e: { r: 8, c: 4 } },
    { s: { r: totalRowNum + 1, c: 2 }, e: { r: totalRowNum + 1, c: 4 } },
    { s: { r: totalRowNum + 2, c: 2 }, e: { r: totalRowNum + 2, c: 4 } },
    { s: { r: totalRowNum + 3, c: 2 }, e: { r: totalRowNum + 3, c: 4 } }
  ];

  ws["!cols"] = [{ wch: 14 }, { wch: 46 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];

  const border = {
    top: { style: "thin", color: { rgb: "000000" } },
    bottom: { style: "thin", color: { rgb: "000000" } },
    left: { style: "thin", color: { rgb: "000000" } },
    right: { style: "thin", color: { rgb: "000000" } }
  };

  const setStyle = (r, c, style) => {
    const addr = XLSX.utils.encode_cell({ r, c });
    if (!ws[addr]) ws[addr] = { t: "s", v: "" };
    ws[addr].s = style;
  };

  for (let r = 0; r <= 2; r++) {
    setStyle(r, 0, { font: { name: "Times New Roman", sz: 11, bold: r === 0 } });
    setStyle(r, 2, { font: { name: "Times New Roman", sz: 10, bold: r === 0, italic: r > 0 }, alignment: { horizontal: "center" } });
  }
  setStyle(4, 0, { font: { name: "Times New Roman", sz: 14, bold: true }, alignment: { horizontal: "center" } });
  setStyle(5, 0, { font: { name: "Times New Roman", sz: 11 }, alignment: { horizontal: "center" } });
  setStyle(6, 0, { font: { name: "Times New Roman", sz: 11 }, alignment: { horizontal: "center" } });
  setStyle(7, 0, { font: { name: "Times New Roman", sz: 10, italic: true } });

  for (let r = 8; r <= 9; r++) {
    for (let c = 0; c <= 4; c++) {
      setStyle(r, c, {
        font: { name: "Times New Roman", sz: 11, bold: true },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        fill: { fgColor: { rgb: "F1F5F9" } },
        border
      });
    }
  }

  for (let r = 10; r <= totalRowNum - 1; r++) {
    const isTotal = (r === totalRowNum - 1);
    for (let c = 0; c <= 4; c++) {
      setStyle(r, c, {
        font: { name: "Times New Roman", sz: 11, bold: isTotal },
        alignment: {
          horizontal: c === 0 ? "center" : (c === 1 ? (isTotal ? "center" : "left") : "right"),
          vertical: "center",
          wrapText: true
        },
        border
      });
    }
  }

  setStyle(totalRowNum + 1, 2, { font: { name: "Times New Roman", sz: 11, italic: true }, alignment: { horizontal: "center" } });
  setStyle(totalRowNum + 2, 2, { font: { name: "Times New Roman", sz: 11, bold: true }, alignment: { horizontal: "center" } });
  setStyle(totalRowNum + 3, 2, { font: { name: "Times New Roman", sz: 10, italic: true }, alignment: { horizontal: "center" } });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "So_S1a_HKD");
  const fileName = `So_S1a_HKD_SHOP_MOT_TRE_${mode === "daily" ? "TheoNgay" : "TheoDon"}.xlsx`;
  XLSX.writeFile(wb, fileName);

  closeModal("export-s1a-modal");
  showToast("Đã xuất file Excel S1a-HKD!");
}
