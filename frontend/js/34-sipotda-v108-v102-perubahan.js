window.SIPOTDA_VERSI = "v130";
/* ===========================================================================
   SIPOTDA v108 (v102 + perubahan)
   0e. Impor Alat Berat (Database WP, Realisasi PAB, SPOPD, Penetapan) menormalkan nama perusahaan:
      PT/CV dibuang dari nama walau penulisannya tidak baku ("P.T.", "P T", "Pt.", "PT.MAJU", "CV,", ", PT").
      Pencocokan kunci perusahaan tidak lagi peduli PT/CV: nama yang sama setelah PT/CV dibuang dianggap
      perusahaan yang sama dan memakai kunci lama yang sudah ada. Ada tombol "Tambah WP / Calon manual".
   0d. Nama perusahaan yang ditautkan ke menu Perusahaan mengikuti format aplikasi: nama saja di kolom
      Nama, "PT"/"CV" di kolom Badan Usaha. Sebelum menambah, dicek apakah perusahaannya sudah ada:
      sama persis setelah PT/CV/titik dibuang -> dipakai yang ada; pola mirip (mis. "KTC COAL MINING"
      vs "PT KTC COAL MINING ENERGY") -> TIDAK ditambahkan, dimunculkan sebagai kandidat untuk
      dikonfirmasi manual (tombol "Sama" memakai Gabungkan Nama yang sudah ada). Tidak ada penggabungan otomatis.
   0c. Impor Pergub NJAB dipindah ke Alat Berat > Impor Data (blok 6). Disimpan di Supabase
      (supabase_v104_pergub_njab.sql). Pengajuan NJAB dicocokkan ke Pergub lewat
      Jenis + Merk/Type + Tahun Buat; hasil pencocokan dihitung saat ditampilkan, baris
      Pengajuan NJAB tidak diubah. Perusahaan yang punya pengajuan didaftarkan sebagai WP:
      NJAB belum lengkap -> nonaktif "menunggu NJAB" (daftar di Database WP); begitu semua
      unitnya cocok Pergub -> otomatis aktif. Hanya menyentuh WP yang dibuat dari pengajuan.
   0. Menu "Pengajuan NJAB" yang berdiri sendiri (v100) dihapus; yang dipakai
      adalah Pengajuan NJAB di Impor Data. Perusahaan yang punya pengajuan NJAB
      tetap didaftarkan otomatis di menu Perusahaan dan Pendataan Lapangan (laporan
      penanda "Otomatis", tidak dihitung sebagai kunjungan). Hanya jalan saat admin login.
   0b. Dashboard Eksekutif: kartu "Total Tunggakan PKB" (yang ada dendanya) dihapus,
      tinggal "Kendaraan Menunggak".
   1. Dashboard Alat Berat & Air Permukaan: kartu TARGET (bisa diatur admin)
      dan REALISASI (Rupiah + persen) di kanan atas judul, per tahun.
      Realisasi = seluruh baris realisasi tahun itu (pokok + denda), bukan
      hanya WP aktif. Target disimpan di browser (cache) dan di Supabase
      lewat supabase_v102_target.sql; kalau server belum siap, tetap jalan
      lokal dan diberi catatan.
   2. Alur Alat Berat:
        Pendataan Lapangan (ada alat berat)  -> Calon Wajib Pajak (menu Alat Berat)
        Calon yang sudah diajukan NJAB       -> Database Wajib Pajak (bukan calon lagi)
        WP Alat Berat yang sudah ada          -> menu Perusahaan (tertaut) + Data Unit
      - Simpan Pendataan Lapangan: perusahaan beralat berat langsung jadi Calon WP.
      - Laporan lama & WP lama TIDAK diubah diam-diam: ada panel Sinkronisasi di
        Dashboard Alat Berat yang menampilkan hitungan dulu, lalu minta konfirmasi.
      - Pencocokan nama selalu lewat V_resolveKey (persis setelah titik/spasi/alias
        dinormalkan). Tidak ada tebak-tebakan nama.
   3. Dashboard Eksekutif > Data Unit: unit alat berat terdata per tahun dari
      hasil lapangan, Data WP (SPOPD), dan Form Matriks; total per perusahaan
      diambil angka terbesar antar sumber supaya tidak terhitung ganda.
   4. Daftar dropdown Tahun selalu memuat tahun berjalan (sebelumnya kosong
      kalau belum ada data).
   Semua lewat pembungkus (wrap) fungsi yang sudah ada, pola sama dengan v98/v100.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;
const ROOT = window;

const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('id-ID');
const rpFull = n => 'Rp ' + Math.round(+n || 0).toLocaleString('id-ID');
const srvOn = () => (typeof V_srvAktif === 'function') && V_srvAktif();
const thisYear = () => new Date().getFullYear();

/* ---------------------------------------------------------------------------
   0. GAYA
   --------------------------------------------------------------------------- */
(function () {
  const st = document.createElement('style');
  st.textContent = `
.tgt-card{margin-left:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:9px 14px 10px;min-width:310px;max-width:100%;box-shadow:0 1px 4px rgba(14,51,46,.05)}
.tgt-row{display:flex;gap:20px;align-items:flex-end;flex-wrap:wrap}
.tgt-c .tl{font-size:9.5px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.tgt-c .tv{font-size:15px;font-weight:800;color:var(--ink);font-variant-numeric:tabular-nums;white-space:nowrap}
.tgt-c .tv.mut{color:var(--muted);font-weight:700;font-size:13px}
.tgt-pct .tv{font-size:21px;line-height:1.05}
.tgt-bar{height:7px;background:var(--line);border-radius:99px;margin-top:8px;overflow:hidden}
.tgt-bar>i{display:block;height:100%;background:var(--ink2);border-radius:99px}
.tgt-bar.full>i{background:#0B9160}
.tgt-ed{border:0;background:none;cursor:pointer;font-size:12px;padding:0 3px;color:var(--muted)}
.tgt-ed:hover{color:var(--ink)}
.tgt-in{font:inherit;font-size:13px;padding:5px 8px;border:1px solid var(--line);border-radius:8px;width:190px}
.tgt-b{font:inherit;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:8px;cursor:pointer;border:1px solid var(--ink);background:#fff;color:var(--ink)}
.tgt-b.pri{background:var(--ink);color:#fff}
.tgt-note{font-size:10px;color:var(--muted);margin-top:5px;line-height:1.4}
.tgt-note.w{color:#B45309}
.tgt-err{font-size:10.5px;color:#B01441;margin-top:4px}
@media(max-width:820px){.tgt-card{margin-left:0;width:100%;min-width:0}}
.v102-sync .r{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--line2,var(--line));font-size:12px}
.v102-sync .r:first-of-type{border-top:0}
.v102-sync .r .t{flex:1 1 320px}
.v102-sync .ok{color:#0B9160;font-weight:700}
.v102-sync .mut{color:var(--muted);font-size:11px}
.v102-toast{position:fixed;right:16px;bottom:44px;z-index:99999;max-width:360px;background:#0E2E52;color:#fff;padding:10px 14px;border-radius:10px;font-size:12.5px;line-height:1.45;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.v102-sub{font-size:12px;font-weight:800;color:var(--ink);margin:14px 0 4px}
`;
  document.head.appendChild(st);
})();

function toast(msg) {
  let t = document.getElementById('v102_toast');
  if (!t) { t = document.createElement('div'); t.id = 'v102_toast'; t.className = 'v102-toast'; document.body.appendChild(t); }
  t.innerHTML = msg; t.style.display = 'block';
  clearTimeout(toast._h); toast._h = setTimeout(() => { t.style.display = 'none'; }, 7000);
}

/* ---------------------------------------------------------------------------
   1. TARGET & REALISASI
   --------------------------------------------------------------------------- */
const TKEY = 'sipotda_target_v1';
const T = (function () {
  try { const j = JSON.parse(localStorage.getItem(TKEY)); if (j && typeof j === 'object') return { ab: j.ab || {}, ap: j.ap || {} }; } catch (e) {}
  return { ab: {}, ap: {} };
})();
const TSRV = { at: 0, busy: false, err: '' };
const EDIT = { ab: null, ap: null };
const tSimpanLokal = () => { try { localStorage.setItem(TKEY, JSON.stringify(T)); } catch (e) {} };
function tGet(m, y) { const v = T[m] && T[m][y]; return (v === undefined || v === null || v === '') ? null : +v; }

function realisasi(m, y) {
  const rows = m === 'ab' ? V_pabRows() : V_apxRows();
  let rp = 0, n = 0;
  rows.forEach(r => { if (+r.tahun === +y) { rp += (+r.pokok || 0); n++; } });
  return { rp, n };
}

/* "2.500.000.000" | "2500000000" | "2,5 M" | "2.5 miliar" | "500 jt" | "Rp 1,2 T" -> angka */
function parseRp(txt) {
  let s = String(txt || '').trim().toLowerCase().replace(/^rp\.?\s*/, '').replace(/\s+/g, '');
  if (!s) return null;
  let mult = 1;
  const mm = s.match(/^([\d.,]+)(triliun|t|miliar|milyar|m|juta|jt)$/);
  if (mm) { s = mm[1]; mult = { triliun: 1e12, t: 1e12, miliar: 1e9, milyar: 1e9, m: 1e9, juta: 1e6, jt: 1e6 }[mm[2]]; }
  let num;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) num = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) num = parseFloat(s.replace(/,/g, ''));
  else if (/^\d+([.,]\d+)?$/.test(s)) num = parseFloat(s.replace(',', '.'));
  else return NaN;
  const v = num * mult;
  return isFinite(v) ? Math.round(v) : NaN;
}

async function tMuat(force) {
  if (!srvOn() || TSRV.busy) return;
  if (!force && Date.now() - TSRV.at < 30000) return;
  TSRV.busy = true;
  try {
    const r = await V_apRPC('target_muat', {});
    TSRV.at = Date.now();
    const errLama = TSRV.err;
    if (r && typeof r === 'object' && !Array.isArray(r)) {
      TSRV.err = '';
      let beda = false;
      Object.keys(r).forEach(k => {
        const p = k.split(':'); if (p.length !== 2 || !T[p[0]]) return;
        const v = +r[k]; if (T[p[0]][p[1]] !== v) { T[p[0]][p[1]] = v; beda = true; }
      });
      if (beda) { tSimpanLokal(); pasangWidget('ab'); pasangWidget('ap'); }
    } else TSRV.err = 'Fungsi target belum ada di Supabase. Jalankan supabase_v102_target.sql di SQL Editor.';
    if (errLama !== TSRV.err) { pasangWidget('ab'); pasangWidget('ap'); }
  } catch (e) { TSRV.err = 'Gagal memuat target dari server.'; }
  TSRV.busy = false;
}

async function tSimpan(m, y, nilai) {
  if (nilai === null) delete T[m][y]; else T[m][y] = nilai;
  tSimpanLokal();
  if (srvOn()) {
    const r = await V_apRPC('target_simpan', { p_modul: m, p_tahun: +y, p_nilai: nilai });
    TSRV.err = r ? '' : 'Target baru tersimpan di browser ini saja: server belum siap atau menolak (jalankan supabase_v102_target.sql; hanya admin yang boleh menyimpan).';
  }
  EDIT[m] = null; pasangWidget(m);
}

function widgetHTML(m, y) {
  const t = tGet(m, y), real = realisasi(m, y);
  const pct = t ? real.rp / t * 100 : null;
  const pctTxt = pct === null ? '—' : pct.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  const editing = EDIT[m] === y, adm = document.body.classList.contains('adm');
  let tv;
  if (editing) {
    tv = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
      <input class="tgt-in" data-tgt-in type="text" inputmode="decimal" placeholder="mis. 2.500.000.000 atau 2,5 M" value="${t ? esc(fmt(t)) : ''}">
      <button class="tgt-b pri" data-tgt-simpan>Simpan</button><button class="tgt-b" data-tgt-batal>Batal</button></div>
      <div class="tgt-err" data-tgt-err style="display:none"></div>`;
  } else if (t) tv = `<div class="tv">${rpFull(t)}</div>`;
  else tv = `<div class="tv mut">Belum diatur</div>`;
  let note = '';
  if (!editing) {
    if (t && real.rp < t) note = `Sisa ke target ${rpFull(t - real.rp)}`;
    else if (t) note = `Target terlampaui ${rpFull(real.rp - t)}`;
    else note = adm ? 'Klik ✏️ untuk mengatur target tahun ini' : 'Target tahun ini belum diatur admin';
    note += ` · ${fmt(real.n)} transaksi realisasi`;
  } else note = 'Kosongkan lalu Simpan untuk menghapus target. Boleh ditulis 2,5 M / 500 jt.';
  const warn = (TSRV.err && srvOn() && adm) ? `<div class="tgt-note w">⚠️ ${esc(TSRV.err)}</div>` : '';
  return `<div class="tgt-row">
    <div class="tgt-c"><div class="tl">Target ${esc(y)} <button class="tgt-ed" data-adm="1" data-tgt-edit title="Atur target">✏️</button></div>${tv}</div>
    <div class="tgt-c"><div class="tl">Realisasi ${esc(y)}</div><div class="tv">${rpFull(real.rp)}</div></div>
    <div class="tgt-c tgt-pct"><div class="tl">Pencapaian</div><div class="tv">${pctTxt}</div></div>
  </div>
  <div class="tgt-bar ${pct !== null && pct >= 100 ? 'full' : ''}"><i style="width:${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%"></i></div>
  <div class="tgt-note">${note}</div>${warn}`;
}

function pasangWidget(m) {
  const host = document.getElementById(m === 'ab' ? 'abdashwrap' : 'apdashwrap'); if (!host) return;
  const head = host.querySelector('.pagehead'); if (!head) return;
  const lama = host.querySelector('.tgt-card'); if (lama) lama.remove();
  const y = m === 'ab' ? V_ABYear : V_APYear; if (!y) return;
  const card = document.createElement('div'); card.className = 'tgt-card'; card.dataset.m = m;
  card.title = 'Realisasi = pokok dari seluruh transaksi realisasi tahun ' + y + ' (tanpa denda/sanksi), termasuk WP non-aktif.';
  card.innerHTML = widgetHTML(m, y);
  head.appendChild(card);
  const ed = card.querySelector('[data-tgt-edit]');
  if (ed) ed.onclick = () => { EDIT[m] = y; pasangWidget(m); const i = document.querySelector('.tgt-card[data-m="' + m + '"] [data-tgt-in]'); if (i) { i.focus(); i.select(); } };
  const inp = card.querySelector('[data-tgt-in]');
  if (inp) {
    const simpan = () => {
      const txt = inp.value.trim(), err = card.querySelector('[data-tgt-err]');
      const v = txt === '' ? null : parseRp(txt);
      if (v !== null && (isNaN(v) || v < 0 || v > 1e15)) { err.textContent = 'Angka tidak terbaca. Contoh: 2.500.000.000 atau 2,5 M'; err.style.display = 'block'; return; }
      tSimpan(m, y, v);
    };
    card.querySelector('[data-tgt-simpan]').onclick = simpan;
    card.querySelector('[data-tgt-batal]').onclick = () => { EDIT[m] = null; pasangWidget(m); };
    inp.onkeydown = e => { if (e.key === 'Enter') simpan(); else if (e.key === 'Escape') { EDIT[m] = null; pasangWidget(m); } };
  }
}

/* dropdown Tahun: selalu ada tahun berjalan */
if (typeof V_tahunTersedia === 'function') {
  const _tt = V_tahunTersedia;
  V_tahunTersedia = function () {
    const l = _tt.apply(this, arguments).slice();
    if (l.indexOf(thisYear()) < 0) l.push(thisYear());
    return l.sort((a, b) => b - a);
  };
}

/* ---------------------------------------------------------------------------
   2. ALUR ALAT BERAT
   --------------------------------------------------------------------------- */
const unitsOf = vf => {
  if (!vf) return 0;
  let n = +vf.totalUnit || 0;
  if (!n && Array.isArray(vf.unitRows)) n = vf.unitRows.reduce((s, u) => s + (+u.jumlah || 0), 0);
  return n;
};
const tahunDariTeks = t => { const p = (typeof V_parseTglFleks === 'function') ? V_parseTglFleks(t) : null; return (p && p.y) ? p.y : 0; };
function tsLaporan(rep) {
  const p = (typeof V_parseTglFleks === 'function') ? V_parseTglFleks(rep.tgl) : null;
  if (p) return Date.UTC(p.y, p.m - 1, p.d);
  const m = String(rep.id || '').match(/^r(\d{10,})$/); return m ? +m[1] : 0;
}
function tahunLaporan(rep) {
  const y = tahunDariTeks(rep.tgl); if (y) return y;
  const m = String(rep.id || '').match(/^r(\d{10,})$/);
  if (m) { const d = new Date(+m[1]); if (!isNaN(d)) return d.getFullYear(); }
  return 0;
}

/* -- 2-. Nama perusahaan: format dan pengenalan pola -- */
const BU_RE = /^(P\s*\.?\s*T|C\s*\.?\s*V|U\s*\.?\s*D|P\s*\.?\s*D|FIRMA|KOPERASI|KOP)(?=[\s.,\-\/]|$)[\s.,\-\/]*/;
const BU_SUFIX_RE = /[,\s]+(P\s*\.?\s*T|C\s*\.?\s*V)\s*\.?$/;
const BU_FIELD = { PT: 'PT', CV: 'CV', KOPERASI: 'Koperasi', UD: 'Perorangan' };
const bu2kode = t => { const x = String(t).replace(/[\s.]/g, ''); return x === 'KOP' ? 'KOPERASI' : x; };
/* ingatan badan usaha: nama yang pernah tertulis dengan PT/CV diingat, supaya kolom Badan Usaha tetap terisi walau namanya sudah dirapikan */
const BUMEMO = (function () { try { return JSON.parse(localStorage.getItem('sipotda_bu_memo_v1')) || {}; } catch (e) { return {}; } })();
let BUMEMO_T = 0;
function ingatBu(nama, kode) {
  const f = BU_FIELD[kode]; if (!f) return;
  const c = String(nama).replace(/[.,]/g, '').replace(/[()\/\-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!c || BUMEMO[c] === f) return; BUMEMO[c] = f;
  clearTimeout(BUMEMO_T); BUMEMO_T = setTimeout(() => { try { localStorage.setItem('sipotda_bu_memo_v1', JSON.stringify(BUMEMO)); } catch (e) {} }, 2000);
}
const buUntuk = nama => { const pn = pecahNama(nama || ''); return BU_FIELD[pn.bu] || BUMEMO[coreKey(nama || '')] || ''; };
/* "PT. Maju Jaya" -> {bu:'PT', nama:'MAJU JAYA'}. Tahan salah tulis: "P.T.", "P T", "Pt.", "PT.MAJU", "CV,", "MAJU JAYA, PT". */
function pecahNama(nama) {
  let s = String(nama || '').toUpperCase().trim().replace(/\s+/g, ' '), bu = '', n = 0, m;
  while (n++ < 2 && (m = s.match(BU_RE)) && s.slice(m[0].length).trim()) {
    if (!bu) bu = bu2kode(m[1]);
    s = s.slice(m[0].length);
  }
  if ((m = s.match(BU_SUFIX_RE)) && s.slice(0, m.index).trim()) { if (!bu) bu = bu2kode(m[1]); s = s.slice(0, m.index); }
  s = s.replace(/^[.,\-\s]+|[.,\-\s]+$/g, '').replace(/\s+/g, ' ');
  if (bu && s) ingatBu(s, bu);
  return { bu, nama: s };
}
/* nama untuk disimpan: tanpa PT/CV, huruf besar (format kolom Nama di menu Perusahaan) */
ROOT.V_namaBersih = nama => { const t = String(nama || '').trim(); if (!t) { ROOT.V_namaBersih.bu = ''; return ''; } const pn = pecahNama(t); ROOT.V_namaBersih.bu = BU_FIELD[pn.bu] || BUMEMO[coreKey(t)] || ''; return pn.nama || t.toUpperCase(); };
const coreKey = nama => pecahNama(nama).nama.replace(/[.,]/g, '').replace(/[()\/\-]/g, ' ').replace(/\s+/g, ' ').trim();

/* ---- kunci perusahaan tidak peduli PT/CV. Kunci lama yang sudah tersimpan tetap dipakai kalau inti namanya sama. ---- */
const _rkAsli = V_resolveKey;
let LK = { at: 0, leg: new Map(), ali: new Map(), comp: new Map(), byFirst: new Map() };
function bangunLK() {
  const leg = new Map(), ali = new Map();
  const tambah = k => { if (!k || typeof k !== 'string') return; const c = coreKey(k); if (c && !leg.has(c)) leg.set(c, k); };
  try { Object.keys(V_WPAB.m).forEach(tambah); } catch (e) {}
  try { if (typeof V_WPAP !== 'undefined') Object.keys(V_WPAP.m).forEach(tambah); } catch (e) {}
  try { _spopd0().forEach(r => tambah(r.perusahaan)); } catch (e) {}
  try { _penetap0().forEach(r => tambah(r.perusahaan_key)); } catch (e) {}
  try { Object.keys(V_ALIAS.alias).forEach(a => { const c = coreKey(a); if (c && !ali.has(c)) ali.set(c, V_ALIAS.alias[a]); }); } catch (e) {}
  const comp = new Map(), byFirst = new Map();
  try { (typeof COMPANIES !== 'undefined' ? COMPANIES : []).forEach(c => { const cc = coreKey(c.n); if (cc && !comp.has(cc)) comp.set(cc, cc); }); } catch (e) {}
  const idx = (core, key) => { const f = core.split(' ')[0]; let a = byFirst.get(f); if (!a) { a = []; byFirst.set(f, a); } a.push({ core, key }); };
  leg.forEach((k, c) => idx(c, k)); comp.forEach((k, c) => { if (!leg.has(c)) idx(c, k); });
  LK = { at: Date.now(), leg, ali, comp, byFirst };
}
V_resolveKey = function (nama) {
  const base = _rkAsli(nama);
  if (base !== V_kunciWP(nama)) return base;                 /* ada alias untuk penulisan persis ini */
  const core = coreKey(nama); if (!core) return base;
  if (Date.now() - LK.at > 2500) bangunLK();
  const a = LK.ali.get(core); if (a) return _rkAsli(a);
  const l = LK.leg.get(core); if (l) return _rkAsli(l);
  const cp = LK.comp.get(core); if (cp) return cp;
  /* pola: "KTC COAL MINING" = "KTC COAL MINING ENERGY" (satu nama awalan dari yang lain). Hanya bila kandidatnya tunggal. */
  const cand = (LK.byFirst.get(core.split(' ')[0]) || []).filter(x => x.core !== core && tokenPrefixMirip(core, x.core));
  const ks = Array.from(new Set(cand.map(x => x.key)));
  return ks.length === 1 ? _rkAsli(ks[0]) : core;
};
ROOT.V_V108_RESET_LK = () => { LK.at = 0; };
ROOT.V_wpKeyPorInti = nama => wpKeyByCore(nama);
/* inti nama = tanpa badan usaha, tanpa tanda baca, sudah lewat alias (Gabungkan Nama) */
const coreOf = nama => V_intiNama(V_resolveKey(nama));
const aliasN = () => (typeof V_ALIAS !== 'undefined' ? Object.keys(V_ALIAS.alias || {}).length : 0);
let CI = { ref: null, n: -1, al: -1, list: [], map: new Map() };
function coreIndex() {
  const list = (typeof COMPANIES !== 'undefined') ? COMPANIES : [], al = aliasN();
  if (CI.ref === list && CI.n === list.length && CI.al === al) return CI;
  const arr = [], mp = new Map();
  list.forEach(c => { const core = coreOf(c.n); if (!core) return; arr.push({ core, c }); if (!mp.has(core)) mp.set(core, c); });
  CI = { ref: list, n: list.length, al, list: arr, map: mp }; return CI;
}
let WC = { sig: '', map: new Map() };
/* kunci WP Alat Berat yang inti namanya sama (PT/CV tidak dipersoalkan) */
function wpKeyByCore(nama) {
  const sig = Object.keys(V_WPAB.m).length + ':' + aliasN();
  if (WC.sig !== sig) {
    const mp = new Map();
    Object.keys(V_WPAB.m).forEach(k => { const c = coreOf(V_namaKanonik(k) || V_WPAB.m[k].perusahaan || k); if (c && !mp.has(c)) mp.set(c, k); });
    WC = { sig, map: mp };
  }
  return WC.map.get(coreOf(nama)) || null;
}
/* "KTC COAL MINING" vs "KTC COAL MINING ENERGY": kata-kata nama yang lebih pendek adalah awalan nama yang lebih panjang */
/* kata pelengkap nama perusahaan yang lazim ditambah/dibuang tanpa mengubah perusahaannya */
const GENERIK = new Set(['ENERGY', 'ENERGI', 'INDONESIA', 'NUSANTARA', 'PERSADA', 'GROUP', 'GRUP', 'TBK', 'RAYA', 'UTAMA', 'PERKASA', 'MANDIRI', 'ABADI', 'SEJAHTERA', 'SENTOSA', 'MAKMUR', 'LESTARI', 'PRATAMA', 'KALTIM', 'KALIMANTAN', 'BORNEO', 'SAMARINDA', 'INTERNASIONAL', 'INTERNATIONAL', 'TRANS', 'CORPORATION', 'CORP', 'COMPANY', 'CO', 'LTD', 'PERSERO', 'UNIVERSAL', 'GLOBAL', 'MULTI', 'TEKNIK', 'KONSTRUKSI', 'KONTRAKTOR', 'LOGISTIK', 'MINING', 'COAL', 'RESOURCES', 'SERVICES', 'SERVICE', 'SOLUSI', 'TEKNOLOGI']);
function tokenPrefixMirip(a, b) {
  const ta = a.split(' '), tb = b.split(' ');
  const k = ta.length <= tb.length ? ta : tb, p = ta.length <= tb.length ? tb : ta;
  if (k.length < 2 || p.length === k.length || p.length - k.length > 2) return false;
  if (V_angkaPembeda(a) !== V_angkaPembeda(b)) return false;
  for (let i = 0; i < k.length; i++) if (k[i] !== p[i]) return false;
  return p.slice(k.length).every(t => GENERIK.has(t));
}
/* {tipe:'sama'|'mirip'|null, c}. 'mirip' hanya saran: TIDAK menggabungkan apa pun. */
function cariSerupa(nama) {
  const core = coreOf(nama); if (!core) return { tipe: null };
  const I = coreIndex(), ex = I.map.get(core);
  if (ex) return { tipe: 'sama', c: ex };
  let ada = null;
  for (const x of I.list) { if (tokenPrefixMirip(core, x.core)) { ada = x.c; break; } }
  if (!ada) for (const x of I.list) { if (V_apMirip(nama, x.c.n)) { ada = x.c; break; } }
  return ada ? { tipe: 'mirip', c: ada } : { tipe: null };
}

/* -- 2a. NJAB diajukan: dari Pengajuan NJAB di Impor Data (v68) -- */
let NJ_CACHE = { sig: '', at: 0, set: new Set() };
function njabRows() {
  try { const N = ROOT.V_NJAB_API && ROOT.V_NJAB_API.getN && ROOT.V_NJAB_API.getN(); return (N && N.rows) ? { rows: N.rows, imp: N.imp || 0 } : { rows: [], imp: 0 }; } catch (e) { return { rows: [], imp: 0 }; }
}
function njabKeys() {
  const N = njabRows();
  const sig = N.rows.length + ':' + N.imp + ':' + (typeof V_ALIAS !== 'undefined' ? Object.keys(V_ALIAS.alias || {}).length : 0);
  if (NJ_CACHE.sig === sig && Date.now() - NJ_CACHE.at < 3000) return NJ_CACHE.set;
  const st = new Set(); N.rows.forEach(r => { if (!r.nama) return; st.add(V_resolveKey(r.nama)); const w = wpKeyByCore(r.nama); if (w) st.add(w); });
  NJ_CACHE = { sig, at: Date.now(), set: st };
  return st;
}
ROOT.V_abDiajukanNJAB = key => njabKeys().has(key);
ROOT.V_abBadgeNJAB = key => !njabKeys().has(key) ? ''
  : (ROOT.V_abMenungguNJAB && ROOT.V_abMenungguNJAB(key) ? ' <span class="tag late" style="font-size:9px;margin-left:6px" title="Sudah mengajukan NJAB; NJAB dari Pergub belum ada untuk sebagian/seluruh unit. Tetap Wajib Pajak aktif.">Menunggu NJAB</span>'
      : ' <span class="tag due" style="font-size:9px;margin-left:6px" title="Pengajuan NJAB sudah masuk dan NJAB-nya lengkap">Diajukan NJAB</span>');

function segarkanAB() {
  try { if (document.getElementById('abdash') && document.getElementById('abdash').classList.contains('active') && typeof renderABDash === 'function') renderABDash(); } catch (e) {}
  try { if (document.getElementById('ablist') && document.getElementById('ablist').classList.contains('active') && typeof renderABList === 'function') renderABList(); } catch (e) {}
}

/* -- 2b. calon WP (definisi sama dengan renderABList + belum diajukan NJAB) -- */
function calonList() {
  const out = [];
  Object.keys(V_WPAB.m).forEach(k => {
    if (ROOT.V_abCalonNJAB(k)) { const o = tahapAll().byKey.get(k); out.push({ key: k, units: o ? o.ada : 0 }); return; }   /* v135: Calon WP dari Pengajuan NJAB */
    const wp = V_WPAB.m[k], vf = wp && wp.verifikasi;
    if (!vf || vf.menggunakan !== 'ya' || vf.terdaftarDB) return;
    if (V_statusWPAB(k) === 'nonaktif') return;
    if (ROOT.V_abAdaData(k)) return;   /* sudah ada SPOPD / SKPD / realisasi = sudah Wajib Pajak */
    if (njabKeys().has(k)) return;
    out.push({ key: k, units: unitsOf(vf) });
  });
  return out;
}

/* -- 2c. Pendataan Lapangan -> Calon WP -- */
function terapkanLaporan(rep) {
  if (!rep || !(+rep.ab > 0)) return { status: 'lewati' };
  const key = wpKeyByCore(rep.nama) || V_resolveKey(rep.nama); if (!key) return { status: 'lewati' };
  const units = +rep.ab, wp = V_WPAB.m[key];
  const tgl = tahunDariTeks(rep.tgl) ? rep.tgl : todayStr();
  const vf = { menggunakan: 'ya', unitRows: [{ jumlah: units, status: 'Belum dirinci' }], totalUnit: units, tglVerifikasi: tgl,
    catatan: 'Otomatis dari Pendataan Lapangan', dariLaporanLapangan: true, sumber: 'pendataan_lapangan' };
  if (!wp) {
    if (typeof V_VERIF_AB !== 'undefined' && V_VERIF_AB.neg && V_VERIF_AB.neg[key]) return { status: 'konflik', key };
    const nb = V_namaBersih(rep.nama);
    V_WPAB.m[key] = { perusahaan: nb, bu: V_namaBersih.bu || '', alamat: rep.alamat ? [rep.alamat] : [], kontak: rep.cp ? [rep.cp] : [], terdaftar: thisYear(), status: 'aktif', verifikasi: vf };
    return { status: 'baru', key, dirty: true };
  }
  if (wp.verifikasi && wp.verifikasi.sumber === 'pendataan_lapangan' && +wp.verifikasi.totalUnit !== units) {
    wp.verifikasi = Object.assign({}, wp.verifikasi, { unitRows: vf.unitRows, totalUnit: units, tglVerifikasi: tgl });
    return { status: 'diperbarui', key, dirty: true };
  }
  return { status: 'sudah', key };
}

/* laporan terbaru per perusahaan yang ada alat beratnya */
function laporanAB() {
  const per = new Map();
  REPORTS.forEach(r => {
    if (r.otomatis || !(+r.ab > 0)) return;
    const k = wpKeyByCore(r.nama) || V_resolveKey(r.nama); if (!k) return;
    const p = per.get(k); if (!p || tsLaporan(r) >= tsLaporan(p)) per.set(k, r);
  });
  return per;
}
function analisisLaporan() {
  const o = { total: 0, baru: [], sudah: 0, konflik: [] };
  laporanAB().forEach((rep, key) => {
    o.total++;
    if (V_WPAB.m[key]) o.sudah++;
    else if (typeof V_VERIF_AB !== 'undefined' && V_VERIF_AB.neg && V_VERIF_AB.neg[key]) o.konflik.push({ key, rep });
    else o.baru.push({ key, rep });
  });
  return o;
}

/* -- 2d. WP Alat Berat -> menu Perusahaan (Database Potensi) -- */
function analisisTautWP() {
  const baru = [], mirip = []; let tertaut = 0;
  Object.keys(V_WPAB.m).forEach(k => {
    const wp = V_WPAB.m[k];
    if (wp.status === 'nonaktif' && wp.verifikasi && wp.verifikasi.alasan_nonaktif === 'keluar') return;   /* sudah keluar: tidak dimasukkan ke Perusahaan */
    const nama = V_namaKanonik(k) || wp.perusahaan || k, sr = cariSerupa(nama);
    if (sr.tipe === 'sama') tertaut++;
    else if (sr.tipe === 'mirip') mirip.push({ key: k, nama, wp, c: sr.c });
    else baru.push({ key: k, nama, wp });
  });
  return { baru, mirip, tertaut };
}
function wpBelumTertaut() { return analisisTautWP().baru; }
/* Menambah ke menu Perusahaan dengan format aplikasi (Nama tanpa PT/CV, Badan Usaha terpisah).
   Yang sudah ada (sama persis inti namanya) atau mirip TIDAK ditulis ulang. */
function tautkanKePerusahaan(items) {
  if (!items.length || typeof POT === 'undefined') return 0;
  const sudah = new Set(); let n = 0;
  items.forEach(it => {
    if (!it.paksa && cariSerupa(it.nama).tipe) return;
    const core = coreOf(it.nama); if (sudah.has(core)) return;
    const pn = pecahNama(it.nama); if (!pn.nama) return;
    sudah.add(core);
    POT.added.push({ n: pn.nama, k: it.kec || '', a: (it.wp.alamat && it.wp.alamat[0]) || '', bu: (it.bu !== undefined ? it.bu : (BU_FIELD[pn.bu] || BUMEMO[coreKey(it.nama)] || '')), su: '', j: '', tel: '', em: '',
      ab: 1, air: 0, bbm: 0, u: 0, det: [], id: 'wpab' + Date.now() + Math.random().toString(36).slice(2, 7), upd: todayStr() });
    n++;
  });
  if (n) { savePot(); buildCompanies(); }
  return n;
}
/* kandidat nama mirip (untuk dikonfirmasi manual) */
function kandidatMirip() {
  const out = [], seen = new Set();
  const tambah = (nama, key, c) => { const ck = coreOf(nama); if (seen.has(ck)) return; seen.add(ck); out.push({ nama, key, c }); };
  analisisTautWP().mirip.forEach(x => tambah(x.nama, x.key, x.c));
  perUsahaNJAB().forEach(o => { const sr = cariSerupa(o.nama); if (sr.tipe === 'mirip') tambah(o.nama, o.key, sr.c); });
  return out.slice(0, 30);
}

/* -- 2d2. Pengajuan NJAB (Impor Data) -> menu Perusahaan + Pendataan Lapangan -- */
const NJD_KEY = 'sipotda_njab_daftar_v103';
let NJD = {}; try { NJD = JSON.parse(localStorage.getItem(NJD_KEY)) || {}; } catch (e) {}
const isAdm = () => document.body.classList.contains('adm');
function pengajuanPerUsaha() { return perUsahaNJAB(); }
function statusNJAB() {
  const per = perUsahaNJAB(), rk = new Set(REPORTS.map(r => coreOf(r.nama)));
  let dp = 0, dr = 0, mn = 0, mr = 0;
  per.forEach(o => { const sr = cariSerupa(o.nama); if (sr.tipe === 'sama') dp++; else if (sr.tipe === 'mirip') mr++; if (rk.has(coreOf(o.nama))) dr++; if (o.belum > 0) mn++; });
  return { total: per.size, diPerusahaan: dp, diLapangan: dr, menunggu: mn, mirip: mr };
}
function sinkronPerusahaanLapangan(per) {
  const rk = new Set(REPORTS.map(r => coreOf(r.nama)));
  const baruP = [], baruR = [], tandai = [];
  per.forEach(o => {
    if (NJD[o.key]) return;
    const sr = cariSerupa(o.nama);
    if (sr.tipe === 'mirip') return;              /* mirip perusahaan yang sudah ada: jangan ditulis ulang, tampil sebagai kandidat */
    let nama;
    if (sr.tipe === 'sama') nama = sr.c.n;        /* sudah ada: pakai nama yang ada */
    else { nama = pecahNama(o.nama).nama; baruP.push({ key: o.key, nama: o.nama, wp: { alamat: [] } }); }
    tandai.push(o.key);
  });
  if (!tandai.length) return { perusahaan: 0, lapangan: 0 };
  const nP = tautkanKePerusahaan(baruP);
  tandai.forEach(k => { NJD[k] = 1; });
  try { localStorage.setItem(NJD_KEY, JSON.stringify(NJD)); } catch (e) {}
  return { perusahaan: nP, lapangan: 0 };   /* v126: tidak lagi membuat laporan Pendataan Lapangan */
}
/* Wajib Pajak dari Pengajuan NJAB. Hanya bekerja bila Pergub sudah termuat (kalau gagal termuat,
   tidak ada status yang diubah). Menyentuh HANYA WP yang belum ada atau yang bertanda "menunggu NJAB". */
function sinkronWP(per) {
  if (!PG.dimuat) return { wpBaru: 0, wpAktif: 0 };
  let dirty = false, baru = 0;
  per.forEach(o => {
    if (V_WPAB.m[o.key] || wpKeyByCore(o.nama)) return;      /* sudah ada di Database WP: tidak dibuat lagi */
    const bersih = V_namaBersih(o.nama), bu = V_namaBersih.bu || '';
    V_WPAB.m[o.key] = { perusahaan: bersih, bu, alamat: [], kontak: [], terdaftar: thisYear(), status: 'aktif', verifikasi: { sumber: 'pengajuan_njab', tglVerifikasi: todayStr() } };
    dirty = true; baru++;
  });
  if (dirty) V_saveWPAB();
  return { wpBaru: baru, wpAktif: 0 };
}
function sinkronNJAB(paksa) {
  if (!isAdm()) return null;
  const per = perUsahaNJAB(); if (!per.size) return null;
  let tot = 0, bel = 0; per.forEach(o => { tot += o.n; bel += o.belum; });
  const sig = per.size + ':' + tot + ':' + bel + ':' + PG.ver + ':' + (PG.dimuat ? 1 : 0) + ':' + Object.keys(V_WPAB.m).length;
  if (!paksa && sinkronNJAB._sig === sig) return null;
  sinkronNJAB._sig = sig;
  const a = sinkronPerusahaanLapangan(per), b = sinkronWP(per);
  const hasil = Object.assign({}, a, b);
  const ubah = a.perusahaan + a.lapangan + b.wpBaru + b.wpAktif;
  sinkronNJAB._sig = per.size + ':' + tot + ':' + bel + ':' + PG.ver + ':' + (PG.dimuat ? 1 : 0) + ':' + Object.keys(V_WPAB.m).length;
  if (!ubah) return null;
  const psn = [];
  if (a.perusahaan) psn.push(`🧾 Pengajuan NJAB: ${fmt(a.perusahaan)} perusahaan ditambahkan ke menu Perusahaan.`);
  if (b.wpBaru) psn.push(`🏢 ${fmt(b.wpBaru)} perusahaan didaftarkan sebagai Wajib Pajak dari Pengajuan NJAB.`);
  if (b.wpAktif) psn.push(`✅ ${fmt(b.wpAktif)} Wajib Pajak menunggu NJAB kini aktif (NJAB semua unitnya sudah ada di Pergub).`);
  toast(psn.join('<br>')); segarkanAB();
  return hasil;
}
/* -- 2d3. Pergub NJAB (Alat Berat > Impor Data, blok 6) -- */
const PGKEY = 'sipotda_pergub_v1';
const PG = { rows: [], dimuat: !srvOn(), err: '', at: 0, busy: false, ver: 0, msg: '' };
try { const j = JSON.parse(localStorage.getItem(PGKEY)); if (Array.isArray(j) && !srvOn()) PG.rows = j; } catch (e) {}
const nrm = v => String(v === null || v === undefined ? '' : v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const cmp = v => nrm(v).replace(/ /g, '');   /* "PC 200" = "PC200" = "pc-200" */
const kunciPergub = r => cmp(r.jenis) + '|' + cmp((r.merek || '') + ' ' + (r.tipe || '')) + '|' + (r.tahun_buat ? String(+r.tahun_buat) : '');
/* v135: pencocokan Pergub <-> unit pengajuan. Huruf besar/kecil, spasi, tanda baca diabaikan.
   Tingkat pencocokan (dipakai berurutan, berhenti di yang pertama ketemu):
   1 tepat      : Jenis + Merk/Type + Tahun Buat (Pergub tanpa tahun berlaku untuk semua tahun)
   2 tanpa jenis: Merk/Type + Tahun Buat, bila hanya ada satu NJAB (Jenis di Pergub/pengajuan beda penulisan)
   3 type saja  : Jenis + Type + Tahun Buat, bila hanya ada satu NJAB (Merk tidak tertulis di salah satu sisi)
   4 urutan kata: Jenis + kata-kata Merk/Type tanpa memperhatikan urutan, bila hanya ada satu NJAB */
const jenisKanon = v => cmp(v).replace(/([A-Z])\1+/g, '$1');          /* BULDOZER = BULLDOZER */
const mtKanon = (merk, tipe) => { const m = cmp(merk), t = cmp(tipe); if (!t) return m; if (!m) return t; return t.indexOf(m) >= 0 ? t : m + t; };   /* TYPE "ATLAS COPCO DM45" + MERK "ATLAS COPCO" tidak digandakan */
const tokKey = s => Array.from(new Set(nrm(s).split(' ').filter(Boolean))).sort().join(' ');
const tahunDari = v => { const m = String(v === null || v === undefined ? '' : v).match(/(?:^|[^0-9])((?:19|20)\d{2})(?![0-9])/); return m ? m[1] : ''; };
function buatIdx(rows) {
  const m = new Map(), X = { a: new Map(), b: new Map(), c: new Map(), d: new Map() };
  const add = (mp, k, v) => { let s = mp.get(k); if (!s) mp.set(k, s = new Set()); s.add(v); };
  rows.forEach(r => {
    const v = +r.njab; if (!(v > 0)) return;
    m.set(kunciPergub(r), v);                                              /* bentuk lama, tetap ada */
    const jk = jenisKanon(r.jenis), mt = mtKanon(r.merek, r.tipe), th = r.tahun_buat ? String(+r.tahun_buat) : '';
    X.a.set(jk + '|' + mt + '|' + th, v);
    add(X.b, mt + '|' + th, v);
    add(X.c, jk + '|' + cmp(r.tipe) + '|' + th, v);
    add(X.d, jk + '|' + tokKey((r.merek || '') + ' ' + (r.tipe || '')) + '|' + th, v);
  });
  m.v135 = X; return m;
}
function cocokNJABInfo(idx, f) {
  const X = idx && idx.v135; if (!X) return null;
  f = f || {};
  const jk = jenisKanon(f.jenis), th = tahunDari(f.tahun);
  const mts = [], tambah = s => { if (s && mts.indexOf(s) < 0) mts.push(s); };
  tambah(mtKanon(f.merk, f.type));
  tambah(mtKanon(f.merk, f.type).replace(/^(.{3,}?)\1/, '$1'));
  if (f.merkType) { tambah(cmp(f.merkType)); tambah(cmp(f.merkType).replace(/^(.{3,}?)\1/, '$1')); if (/[\/|]/.test(String(f.merkType))) { const p = String(f.merkType).split(/[\/|]/); tambah(mtKanon(p[0], p.slice(1).join(' '))); } }
  const unik = s => (s && s.size === 1) ? s.values().next().value : null;
  for (const mt of mts) {                                                  /* 1 tepat */
    if (th) { const v = X.a.get(jk + '|' + mt + '|' + th); if (v > 0) return { njab: v, tier: 'tepat' }; }
    const v0 = X.a.get(jk + '|' + mt + '|'); if (v0 > 0) return { njab: v0, tier: 'tepat' };
  }
  if (th) {
    for (const mt of mts) { const v = unik(X.b.get(mt + '|' + th)); if (v > 0) return { njab: v, tier: 'tanpa jenis' }; }
    const tipe = [cmp(f.type)].concat(mts);
    for (const t of tipe) { if (!t) continue; const v = unik(X.c.get(jk + '|' + t + '|' + th)); if (v > 0) return { njab: v, tier: 'type saja' }; }
    const tk = tokKey(f.merkType || ((f.merk || '') + ' ' + (f.type || '')));
    if (tk) { const v = unik(X.d.get(jk + '|' + tk + '|' + th)); if (v > 0) return { njab: v, tier: 'urutan kata' }; }
  }
  return null;
}
function cocokNJAB(idx, f) { const i = cocokNJABInfo(idx, f); return i ? i.njab : null; }
let PGI = { ver: -1, idx: null };
function pgIdx() { if (PGI.ver !== PG.ver || !PGI.idx) PGI = { ver: PG.ver, idx: buatIdx(PG.rows) }; return PGI.idx; }

let PU_CACHE = { sig: '', m: null };
function perUsahaNJAB() {
  const N = njabRows();
  const sig = N.rows.length + ':' + N.imp + ':' + PG.ver + ':' + (typeof V_ALIAS !== 'undefined' ? Object.keys(V_ALIAS.alias || {}).length : 0);
  if (PU_CACHE.sig === sig && PU_CACHE.m) return PU_CACHE.m;
  const idx = pgIdx(), m = new Map();
  N.rows.forEach(r => {
    if (!r.nama) return; const k = coreOf(r.nama); if (!k) return;
    let o = m.get(k); if (!o) { o = { key: wpKeyByCore(r.nama) || V_resolveKey(r.nama), nama: r.nama, n: 0, belum: 0 }; m.set(k, o); }
    o.n++; if (cocokNJAB(idx, r.f || {}) === null) o.belum++;
  });
  PU_CACHE = { sig, m }; return m;
}
ROOT.V_abInfoNJAB = key => { const wp = V_WPAB.m[key]; return perUsahaNJAB().get(coreOf(V_namaKanonik(key) || (wp && wp.perusahaan) || key)) || { n: 0, belum: 0 }; };
/* ===== v135: tahap Pengajuan NJAB: Menunggu NJAB -> Calon WP (NJAB ada di Pergub) -> Sudah Penetapan ===== */
let PEN_IX = { sig: '', rg: new Map(), ms: new Map() };
function penIx() {
  const tx = (typeof V_PENETAP !== 'undefined' && V_PENETAP.tx) || {}, ks = Object.keys(tx), sig = ks.length + ':' + ((V_PENETAP.riwayat || []).length);
  if (PEN_IX.sig === sig) return PEN_IX;
  const rg = new Map(), ms = new Map();
  ks.forEach(k => { const p = tx[k] || {}; const a = cmp(p.no_rangka), b = cmp(p.no_mesin); if (a.length >= 6) rg.set(a, k); if (b.length >= 6) ms.set(b, k); });
  PEN_IX = { sig, rg, ms }; return PEN_IX;
}
/* Unit pengajuan sudah masuk Penetapan? No. Registrasi persis; kalau tidak ada/tidak ketemu, No. Rangka atau No. Mesin persis (min. 6 karakter). Tidak menebak. */
function penetapanUnit(r) {
  if (typeof V_PENETAP === 'undefined' || !V_PENETAP.tx) return null;
  const f = r.f || {}, tx = V_PENETAP.tx, reg = String(f.noReg === null || f.noReg === undefined ? '' : f.noReg).trim();
  if (reg && tx[reg]) return { p: tx[reg], via: 'No. Registrasi', reg };
  const ix = penIx(), a = cmp(f.rangka), b = cmp(f.mesin);
  if (a.length >= 6 && ix.rg.has(a)) { const k = ix.rg.get(a); return { p: tx[k], via: 'No. Rangka', reg: k }; }
  if (b.length >= 6 && ix.ms.has(b)) { const k = ix.ms.get(b); return { p: tx[k], via: 'No. Mesin', reg: k }; }
  return null;
}
function hitungTahap(idx) {
  const N = njabRows(), u = new Map(), per = new Map();
  N.rows.forEach(r => {
    const info = cocokNJABInfo(idx, r.f || {}), pen = penetapanUnit(r);
    const x = { njab: info ? info.njab : null, tier: info ? info.tier : '', pen: pen ? pen.p : null, via: pen ? pen.via : '', tahap: pen ? 'penetapan' : (info ? 'calon' : 'menunggu') };
    u.set(r.k, x);
    if (!r.nama) return; const c = coreOf(r.nama); if (!c) return;
    let o = per.get(c); if (!o) { o = { core: c, nama: r.nama, key: wpKeyByCore(r.nama) || V_resolveKey(r.nama), n: 0, ada: 0, pen: 0 }; per.set(c, o); }
    o.n++; if (x.njab) o.ada++; if (x.pen) o.pen++;
  });
  const byKey = new Map();
  per.forEach(o => { o.tahap = o.pen > 0 ? (o.pen === o.n ? 'penetapan' : 'sebagian') : (o.ada > 0 ? 'calon' : 'menunggu'); if (o.key) byKey.set(o.key, o); });
  return { u, per, byKey };
}
let TH = { sig: '', H: null };
function tahapSig() {
  const N = njabRows(), vp = (typeof V_PENETAP !== 'undefined' && V_PENETAP.tx) ? V_PENETAP : { tx: {}, riwayat: [] };
  return [N.rows.length, N.imp, PG.ver, Object.keys(vp.tx).length, (vp.riwayat || []).length, (typeof V_ALIAS !== 'undefined' ? Object.keys(V_ALIAS.alias || {}).length : 0)].join(':');
}
function tahapAll() {
  const sig = tahapSig();
  if (TH.sig === sig && TH.H) return TH.H;
  TH = { sig, H: hitungTahap(pgIdx()) }; return TH.H;
}
function ringkasTahap(H) {
  H = H || tahapAll();
  const s = { pgN: PG.rows.length, total: 0, ada: 0, belum: 0, calon: 0, pen: 0, penAda: 0, tier: {}, jenis: new Map(), per: { total: 0, calon: 0, menunggu: 0, penetapan: 0, sebagian: 0, ada: 0 } };
  njabRows().rows.forEach(r => {
    const x = H.u.get(r.k); if (!x) return; s.total++;
    if (x.njab) { s.ada++; s.tier[x.tier] = (s.tier[x.tier] || 0) + 1; } else s.belum++;
    if (x.pen) { s.pen++; if (x.njab) s.penAda++; }
    if (x.tahap === 'calon') s.calon++;
    const jn = (r.f && r.f.jenis) ? String(r.f.jenis).replace(/\s+/g, ' ').trim().toUpperCase() : '(tanpa jenis)';
    let j = s.jenis.get(jn); if (!j) s.jenis.set(jn, j = { n: 0, ada: 0, pen: 0 }); j.n++; if (x.njab) j.ada++; if (x.pen) j.pen++;
  });
  H.per.forEach(o => { s.per.total++; s.per[o.tahap]++; if (o.ada > 0) s.per.ada++; });
  return s;
}
/* Perusahaan dari Pengajuan NJAB yang sudah ada NJAB-nya di Pergub tetapi belum masuk Penetapan = Calon Wajib Pajak.
   Hanya WP yang dibuat otomatis dari pengajuan (sumber "pengajuan_njab") dan belum punya data SPOPD/realisasi/penetapan. */
ROOT.V_abCalonNJAB = key => {
  const wp = V_WPAB.m[key]; if (!wp) return false;
  const vf = wp.verifikasi; if (!vf || vf.sumber !== 'pengajuan_njab' || vf.terdaftarDB) return false;
  if (V_statusWPAB(key) === 'nonaktif') return false;
  const o = tahapAll().byKey.get(key); if (!o || !(o.ada > 0) || o.pen > 0) return false;
  return !ROOT.V_abAdaData(key);
};
ROOT.V_abRincianCalon = key => {
  const o = tahapAll().byKey.get(key); if (!o) return '-';
  return `<b>${fmt(o.ada)}</b> dari ${fmt(o.n)} unit sudah ada NJAB di Pergub${o.ada < o.n ? ' · sisanya menunggu NJAB' : ''}<br><span class="nj-mini">Belum masuk Penetapan</span>`;
};
const LABEL_TAHAP = { menunggu: 'Menunggu NJAB', calon: 'Calon WP', penetapan: 'Sudah Penetapan', sebagian: 'Sebagian sudah Penetapan' };
function persen(a, b) { return b ? (Math.round(a * 1000 / b) / 10).toString().replace('.', ',') + '%' : '-'; }
function tabelPerusahaan(q) {
  const H = tahapAll(), urut = { calon: 0, sebagian: 1, menunggu: 2, penetapan: 3 }, Q = String(q || '').trim().toUpperCase();
  let list = Array.from(H.per.values());
  if (Q) list = list.filter(o => String(o.nama).toUpperCase().indexOf(Q) >= 0);
  list.sort((a, b) => urut[a.tahap] - urut[b.tahap] || String(a.nama).localeCompare(String(b.nama), 'id'));
  const posisi = o => { if (ROOT.V_abCalonNJAB(o.key)) return 'Calon WP'; const wp = V_WPAB.m[o.key]; return wp ? (V_statusWPAB(o.key) === 'nonaktif' ? 'WP nonaktif' : 'Wajib Pajak') : 'Belum masuk daftar'; };
  const warna = { calon: '#2563EB', menunggu: '#B7791F', penetapan: '#0B9160', sebagian: '#0B9160' };
  return `<div class="nj-mini" style="margin:4px 0">${fmt(list.length)} perusahaan. Tahap dihitung dari semua unit pengajuan perusahaan itu: Calon WP = sedikitnya satu unit sudah ada NJAB di Pergub dan belum ada yang masuk Penetapan.</div>
   <div class="vtablewrap" style="max-height:520px"><table class="vtable"><thead><tr><th>Perusahaan</th><th>Unit diajukan</th><th>NJAB ada di Pergub</th><th>Belum ada</th><th>Masuk Penetapan</th><th>Tahap</th><th>Posisi di menu WP</th></tr></thead><tbody>
   ${list.length ? list.map(o => `<tr><td><b>${esc(o.nama)}</b></td><td class="num">${fmt(o.n)}</td><td class="num">${fmt(o.ada)}</td><td class="num">${fmt(o.n - o.ada)}</td><td class="num">${fmt(o.pen)}</td><td><span class="nj-tag" style="background:${warna[o.tahap]}">${LABEL_TAHAP[o.tahap]}${o.tahap === 'calon' && o.ada < o.n ? ' (sebagian unit)' : ''}</span></td><td style="font-size:11.5px">${esc(posisi(o))}</td></tr>`).join('') : '<tr><td colspan="7" style="padding:14px;color:var(--muted)">Tidak ada perusahaan yang cocok.</td></tr>'}
   </tbody></table></div>`;
}
function kembarPanel(sec) {
  const lamaK = sec.querySelector('#pergub_kembar'); if (lamaK) lamaK.remove();
  if (PG.kembar && PG.kembar.length) {
    const k = document.createElement('div'); k.id = 'pergub_kembar'; k.style.marginTop = '10px';
    k.innerHTML = `<details><summary style="cursor:pointer;font-size:11.5px"><b>${fmt(PG.kembar.length)} baris kembar di Pergub yang NJAB-nya berbeda</b> (impor terakhir; dipakai baris yang paling bawah, mohon dicek)</summary><div class="vtablewrap" style="max-height:260px"><table class="vtable"><thead><tr><th>Jenis</th><th>Merk</th><th>Type (atas → bawah)</th><th>Tahun</th><th>NJAB atas</th><th>NJAB bawah (dipakai)</th></tr></thead><tbody>${PG.kembar.slice(0, 60).map(x => `<tr><td>${esc(x.b.jenis)}</td><td>${esc(x.b.merek)}</td><td>${esc(x.a.tipe)} → ${esc(x.b.tipe)}</td><td>${esc(x.b.tahun_buat || '-')}</td><td class="num">${fmt(x.a.njab)}</td><td class="num">${fmt(x.b.njab)}</td></tr>`).join('')}</tbody></table></div>${PG.kembar.length > 60 ? `<div class="nj-mini">60 pertama dari ${fmt(PG.kembar.length)}.</div>` : ''}</details>`;
    sec.appendChild(k);
  }
}
/* Ringkasan di Impor Data > blok 6: pengajuan dikelompokkan menurut ada/tidaknya NJAB di Pergub */
function hasilPanel(sec) {
  const lama = sec.querySelector('#pergub_grup'); if (lama) lama.remove();
  sec.dataset.sig = tahapSig();
  if (!njabRows().rows.length) { kembarPanel(sec); return; }
  const s = ringkasTahap(), div = document.createElement('div'); div.id = 'pergub_grup'; div.style.marginTop = '12px';
  const tier = Object.keys(s.tier).map(k => `${esc(k)} ${fmt(s.tier[k])}`).join(' · ');
  const jenis = Array.from(s.jenis.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, 25);
  div.innerHTML = `<div style="font-size:11.5px;margin-bottom:4px"><b>Pengajuan NJAB menurut Pergub</b>${PG.rows.length ? '' : ' <span style="color:#B7791F">(Pergub belum diimpor, jadi semua masih menunggu NJAB)</span>'}</div>
   <div class="vtablewrap" style="max-height:none"><table class="vtable"><thead><tr><th>Kelompok</th><th>Unit</th><th>Perusahaan</th></tr></thead><tbody>
    <tr><td>Pengajuan NJAB yang diimpor</td><td class="num">${fmt(s.total)}</td><td class="num">${fmt(s.per.total)}</td></tr>
    <tr><td>NJAB sudah ada di Pergub <span class="nj-mini">(${persen(s.ada, s.total)})</span></td><td class="num">${fmt(s.ada)}</td><td class="num">${fmt(s.per.ada)}</td></tr>
    <tr><td>&nbsp;&nbsp;→ Calon Wajib Pajak <span class="nj-mini">(belum Penetapan)</span></td><td class="num">${fmt(s.calon)}</td><td class="num">${fmt(s.per.calon)}</td></tr>
    <tr><td>Belum ada di Pergub <span class="nj-mini">(menunggu NJAB)</span></td><td class="num">${fmt(s.belum)}</td><td class="num">${fmt(s.per.menunggu)}</td></tr>
    <tr><td>Sudah masuk Penetapan <span class="nj-mini">(${persen(s.penAda, s.ada)} dari yang ada NJAB)</span></td><td class="num">${fmt(s.pen)}</td><td class="num">${fmt(s.per.penetapan + s.per.sebagian)}</td></tr>
   </tbody></table></div>
   ${tier ? `<div class="nj-mini" style="margin-top:4px">Cara cocok: ${tier}. "Tepat" = Jenis + Merk/Type + Tahun sama; selebihnya cocok setelah perbedaan penulisan jenis/merk/urutan kata diabaikan (hanya bila hasilnya satu NJAB).</div>` : ''}
   ${jenis.length ? `<div style="margin-top:8px;font-size:11.5px"><b>Per jenis alat</b></div><div class="vtablewrap" style="max-height:260px"><table class="vtable"><thead><tr><th>Jenis</th><th>Diajukan</th><th>Ada di Pergub</th><th>Belum ada</th><th>Masuk Penetapan</th></tr></thead><tbody>${jenis.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${fmt(v.n)}</td><td class="num">${fmt(v.ada)}</td><td class="num">${fmt(v.n - v.ada)}</td><td class="num">${fmt(v.pen)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  sec.appendChild(div);
  kembarPanel(sec);
}
function segarkanPanel() { const sec = document.getElementById('pergub_imp_blk'); if (sec && sec.dataset.sig !== tahapSig()) hasilPanel(sec); }
ROOT.V135 = { segarkanPanel, cocokNJABInfo, penetapanUnit, tahapAll, ringkas: ringkasTahap, hitungTahap, tabelPerusahaan, hasilPanel, persen, LABEL_TAHAP, buatIdx, bacaPergubSheet, mtKanon, jenisKanon };

async function pgMuat(force) {
  if (!srvOn() || PG.busy) return;
  if (!force && Date.now() - PG.at < 30000) return;
  PG.busy = true;
  try {
    const r = await V_apRPC('pergub_njab_muat', {});
    PG.at = Date.now();
    if (Array.isArray(r)) {
      const beda = !PG.dimuat || r.length !== PG.rows.length || JSON.stringify(r) !== JSON.stringify(PG.rows);
      PG.rows = r; PG.dimuat = true; PG.err = '';
      if (beda) { PG.ver++; PU_CACHE.sig = ''; pasangImporPergub(); segarkanAB(); }
    } else if (!PG.err) { PG.err = 'Fungsi Pergub NJAB belum ada di Supabase. Jalankan supabase_v104_pergub_njab.sql di SQL Editor.'; pasangImporPergub(); }
  } catch (e) { PG.err = 'Gagal memuat Pergub NJAB dari server.'; }
  PG.busy = false;
}

/* v135: pembaca Lampiran Pergub berdasarkan pola. Judul kolom dicari dengan mengabaikan huruf/spasi/tanda baca;
   boleh ada beberapa kolom "NJAB FINAL" (dipakai yang paling kanan berisi angka, biasanya yang sudah dibulatkan);
   kolom pembanding ("beda", "selisih", "ada di kepmen") dan rumus diabaikan; teks dirapikan; tahun boleh berupa teks. */
function numPergub(v) {
  if (typeof v === 'number') return v;
  const t = String(v === null || v === undefined ? '' : v).replace(/rp\.?/ig, '').replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'));    /* 1.234.000.000 */
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return parseFloat(t.replace(/,/g, ''));                     /* 1,234,000,000 */
  return V_num(t);
}
function bacaPergubSheet(raw) {
  if (!raw || !raw.length) return null;
  const hk = v => String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const rapi = v => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
  let hi = -1;
  for (let i = 0; i < Math.min(raw.length, 40); i++) {
    const hs0 = (raw[i] || []).map(hk);
    if (hs0.some(h => h.indexOf('jenis') >= 0) && hs0.some(h => h.indexOf('merk') >= 0 || h.indexOf('merek') >= 0) && hs0.some(h => h.indexOf('njab') >= 0)) { hi = i; break; }
  }
  if (hi < 0) return null;
  const asli = raw[hi].map(rapi), hs = asli.map(hk), pakai = new Set();
  const dapat = fn => { const i = hs.findIndex((h, k) => h && !pakai.has(k) && fn(h, k)); if (i >= 0) pakai.add(i); return i; };
  const cj = dapat(h => h.indexOf('jenis') >= 0);
  let cm = dapat(h => h === 'merk' || h === 'merek'); if (cm < 0) cm = dapat(h => h.indexOf('merk') >= 0 || h.indexOf('merek') >= 0);
  let ct = dapat(h => h === 'type' || h === 'tipe' || h === 'model'); if (ct < 0) ct = dapat(h => (h.indexOf('type') >= 0 || h.indexOf('tipe') >= 0) && h.indexOf('merk') < 0 && h.indexOf('merek') < 0);
  const cth = dapat(h => h.indexOf('tahun') >= 0 || h === 'thn' || h.indexOf('thnbuat') >= 0);
  let kn = []; hs.forEach((h, k) => { if (h.indexOf('njab') >= 0 && !pakai.has(k) && !/\b(beda|selisih|kepmen|ada)\b/i.test(asli[k])) kn.push(k); });
  const fin = kn.filter(k => hs[k].indexOf('final') >= 0); if (fin.length) kn = fin;
  if (cj < 0 || cm < 0 || !kn.length) return null;
  let judul = ''; for (let i = 0; i < hi && !judul; i++) { const c = (raw[i] || []).find(x => rapi(x)); if (c) judul = rapi(c); }
  const rows = []; let ditolak = 0;
  for (let r = hi + 1; r < raw.length; r++) {
    const row = raw[r]; if (!row || !row.some(c => rapi(c) !== '')) continue;
    const jenis = rapi(row[cj]), merek = rapi(row[cm]), tipe = ct >= 0 ? rapi(row[ct]) : '';
    if (hk(jenis) === 'jenis') continue;                                   /* judul kolom yang diulang di tengah sheet */
    let njab = 0; for (let k = kn.length - 1; k >= 0 && !(njab > 0); k--) njab = numPergub(row[kn[k]]);
    if (!jenis || (!merek && !tipe) || !(njab > 0)) { ditolak++; continue; }
    const th = cth >= 0 ? +tahunDari(row[cth]) : 0;
    rows.push({ jenis, merek, tipe, tahun_buat: th >= 1900 && th <= 2100 ? th : null, njab: Math.round(njab) });
  }
  const mS = judul.match(/sebelum\s+(?:tahun\s+)?(\d{4})/i), mT = judul.match(/(?:^|\D)(20\d{2})(?!\d)/);
  const rank = mS ? (+mS[1] - 0.5) : (mT ? +mT[1] : 0);                   /* "sebelum 2026" < "tahun 2026": yang lebih baru menimpa */
  return { rows, ditolak, judul, rank };
}
function simulasi(baru) {
  const lama = pgIdx(), idx = buatIdx(PG.rows.concat(baru));
  const per = new Map(); let total = 0, cl = 0, cb = 0;
  njabRows().rows.forEach(r => {
    if (!r.nama) return; const k = coreOf(r.nama); if (!k) return;
    let o = per.get(k); if (!o) { o = { bl: 0, bb: 0 }; per.set(k, o); }
    total++; if (cocokNJAB(lama, r.f || {}) === null) o.bl++; else cl++;
    if (cocokNJAB(idx, r.f || {}) === null) o.bb++; else cb++;
  });
  let selesai = 0; per.forEach(o => { if (o.bl > 0 && o.bb === 0) selesai++; });
  return { total, sebelum: cl, sesudah: cb, selesai };
}
function pilihPergub(file) {
  const out = document.getElementById('pergub_imp_hasil'); if (!out) return;
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet lalu muat ulang halaman.'); return; }
  if (srvOn() && !PG.dimuat) { alert('Data Pergub belum termuat dari Supabase, jadi impor ditunda supaya tidak salah hitung.\n\n' + (PG.err || 'Tunggu beberapa detik lalu coba lagi.')); return; }
  const no = ((document.getElementById('pergub_nomor') || {}).value || '').trim();
  out.innerHTML = '<div class="skel" style="height:16px;margin-top:10px"></div>';
  const rd = new FileReader();
  rd.onload = async ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      const hs = [];
      wb.SheetNames.forEach((sn, i) => { const h = bacaPergubSheet(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' })); if (h && h.rows.length) hs.push(Object.assign(h, { sheet: sn, urut: i })); });
      if (!hs.length) { out.innerHTML = '<div class="sumstrip est" style="margin-top:10px">Tidak ada sheet dengan format Pergub NJAB (butuh kolom Jenis, Merk, NJAB; Type dan Tahun Buat opsional).</div>'; return; }
      hs.sort((a, b) => a.rank - b.rank || a.urut - b.urut);               /* sheet yang lebih baru diproses terakhir, jadi menang kalau nilainya beda */
      const uniq = new Map(), asal = new Map(); let beda = 0, ditolak = 0; const kembar = [];
      hs.forEach(h => { ditolak += h.ditolak; h.rows.forEach(r => {
        const k = kunciPergub(r), lama = uniq.get(k);
        if (lama && lama.njab !== r.njab) { if (asal.get(k) === h.sheet) kembar.push({ sheet: h.sheet, a: lama, b: r }); else beda++; }
        uniq.set(k, r); asal.set(k, h.sheet);
      }); });
      PG.kembar = kembar;
      const baris = Array.from(uniq.values());
      const sebelum = ringkasTahap(tahapAll()), sisaLama = PG.rows.filter(x => !uniq.has(kunciPergub(x)));
      const sesudah = ringkasTahap(hitungTahap(buatIdx(sisaLama.concat(baris))));
      const ket = hs.map(h => `• ${h.sheet}${h.judul ? ' ("' + h.judul.slice(0, 70) + '")' : ''}: ${fmt(h.rows.length)} baris`).join('\n');
      const ok = confirm(`Impor Pergub NJAB${no ? ' "' + no + '"' : ''} dari ${file.name}?\n\nSheet terbaca:\n${ket}\n\n• ${fmt(baris.length)} baris referensi NJAB unik${beda ? ` (${fmt(beda)} nilai berbeda antar sheet, dipakai dari sheet terbaru)` : ''}\n• ${fmt(kembar.length)} baris kembar dalam satu sheet (sama setelah spasi/tanda hubung diabaikan, NJAB berbeda): dipakai baris yang paling bawah, daftarnya ditampilkan setelah impor\n• ${fmt(ditolak)} baris dilewati karena jenis/merk/NJAB kosong\n\nPengajuan NJAB (${fmt(sesudah.total)} unit):\n• Ada NJAB di Pergub: ${fmt(sesudah.ada)} unit (sebelumnya ${fmt(sebelum.ada)})\n• Calon Wajib Pajak: ${fmt(sesudah.per.calon)} perusahaan (sebelumnya ${fmt(sebelum.per.calon)})${sesudah.total ? '' : '\n\n(Belum ada Pengajuan NJAB yang diimpor.)'}`);
      if (!ok) { out.innerHTML = '<div class="nj-mini" style="margin-top:8px">Dibatalkan, tidak ada yang disimpan.</div>'; return; }
      PG.info = `${hs.map(h => esc(h.sheet) + ' ' + fmt(h.rows.length)).join(' + ')} baris dibaca${beda ? ` · ${fmt(beda)} nilai beda antar sheet memakai sheet terbaru` : ''}`;
      await simpanPergub(no, baris, file.name, out);
    } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:10px">Gagal membaca berkas: ${esc(err.message)}</div>`; }
  };
  rd.readAsArrayBuffer(file);
}
async function simpanPergub(no, baris, namaFile, out) {
  const kirim = baris.map(r => Object.assign({}, r, { kunci: kunciPergub(r), src_file: namaFile }));
  let masuk = 0, gagal = 0;
  if (srvOn()) {
    for (let i = 0; i < kirim.length; i += 500) {
      const h = await V_apRPC('pergub_njab_simpan', { p_no_pergub: no, p_rows: kirim.slice(i, i + 500) });
      if (!h) { out.innerHTML = `<div class="sumstrip est" style="margin-top:10px">Gagal menyimpan ke Supabase (${masuk} baris sebelumnya sudah masuk). Kemungkinan fungsi belum ada (jalankan supabase_v104_pergub_njab.sql) atau akun bukan admin.</div>`; await pgMuat(true); return; }
      masuk += h.masuk || 0; gagal += h.gagal || 0;
    }
    await pgMuat(true);
  } else {
    kirim.forEach(r => { PG.rows = PG.rows.filter(x => !(x.no_pergub === no && kunciPergub(x) === r.kunci)); PG.rows.push({ no_pergub: no, jenis: r.jenis, merek: r.merek, tipe: r.tipe, tahun_buat: r.tahun_buat, njab: r.njab }); });
    PG.ver++; PU_CACHE.sig = ''; masuk = kirim.length;
    try { localStorage.setItem(PGKEY, JSON.stringify(PG.rows)); } catch (e) {}
  }
  PG.msg = `<b>${esc(namaFile)}</b> · ${fmt(masuk)} baris referensi tersimpan${gagal ? ` · <span style="color:var(--red)">${fmt(gagal)} gagal</span>` : ''}${no ? ' · ' + esc(no) : ''}${PG.info ? ' · ' + PG.info : ''}`;
  pasangImporPergub(); sinkronNJAB(true); segarkanAB();
}
function pasangImporPergub() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  const lama = document.getElementById('pergub_imp_blk'); if (lama) lama.remove();
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'pergub_imp_blk';
  const N = njabRows().rows, idx = pgIdx(); let total = 0, cocok = 0; const belum = new Map();
  N.forEach(r => {
    total++; const f = r.f || {};
    if (cocokNJAB(idx, f) !== null) { cocok++; return; }
    const mt = f.merkType || [f.merk, f.type].filter(Boolean).join(' '), k = nrm(f.jenis) + '|' + nrm(mt) + '|' + (f.tahun || '');
    let o = belum.get(k); if (!o) { o = { jenis: f.jenis || '-', mt: mt || '-', th: f.tahun || '', n: 0 }; belum.set(k, o); } o.n++;
  });
  const nPergub = new Set(PG.rows.map(r => r.no_pergub || '(tanpa nomor)')).size;
  const menunggu = Array.from(perUsahaNJAB().values()).filter(o => o.belum > 0).length;
  const daftar = Array.from(belum.values()).sort((a, b) => b.n - a.n).slice(0, 15);
  sec.innerHTML = `<h3>6 · Pergub NJAB <span class="tag due" style="font-size:10px">BARU</span></h3>
   <div class="d">Lampiran Pergub (kolom: Jenis, Merk, Type, Tahun Buat, NJAB). NJAB dicocokkan ke Pengajuan NJAB lewat Jenis + Merk/Type + Tahun Buat (huruf besar/kecil, spasi, dan tanda baca diabaikan, jadi "PC 200" sama dengan "PC200"; kalau Pergub tidak mencantumkan tahun, berlaku untuk semua tahun). Berkas dengan beberapa sheet / beberapa kolom "NJAB FINAL" dibaca otomatis (kolom paling kanan yang berisi angka dipakai; sheet terbaru menimpa sheet lama bila nilainya beda). Pengajuan yang NJAB-nya sudah ada di Pergub masuk <b>Calon Wajib Pajak</b> dan dilacak sampai masuk Penetapan (No. Registrasi sama persis); yang belum ada tetap berlabel <b>Menunggu NJAB</b>. Baris Pengajuan NJAB sendiri tidak diubah.</div>
   ${PG.err && srvOn() ? `<div class="nj-msg e">${esc(PG.err)}</div>` : ''}${PG.msg ? `<div class="nj-msg">${PG.msg}</div>` : ''}
   <div class="vbar"><input type="text" id="pergub_nomor" data-adm="1" placeholder="No. Pergub (opsional, mis. Pergub 1/2026)" style="flex:1 1 240px"><input type="file" id="pergub_file" accept=".xlsx,.xls,.csv" data-adm="1" style="flex:1 1 260px"></div>
   <div id="pergub_imp_hasil"></div>
   <div class="nj-mini" style="margin-top:6px">Tersimpan: <b>${fmt(PG.rows.length)}</b> baris referensi dari ${fmt(nPergub)} Pergub · Unit pengajuan yang sudah ada NJAB-nya: <b>${fmt(cocok)}</b> dari ${fmt(total)} · Perusahaan menunggu NJAB: <b>${fmt(menunggu)}</b></div>
   ${daftar.length ? `<div style="margin-top:8px;font-size:11.5px"><b>Unit pengajuan yang belum ketemu di Pergub</b> (15 terbanyak)</div><div class="vtablewrap" style="max-height:220px"><table class="vtable"><thead><tr><th>Jenis</th><th>Merk/Type</th><th>Tahun</th><th>Unit</th></tr></thead><tbody>${daftar.map(o => `<tr><td>${esc(o.jenis)}</td><td>${esc(o.mt)}</td><td>${esc(o.th)}</td><td class="num">${fmt(o.n)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  const blok5 = document.getElementById('njab_imp_blk');
  if (blok5) blok5.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  const f = sec.querySelector('#pergub_file'); if (f) f.onchange = e => { const fl = e.target.files[0]; e.target.value = ''; if (fl) pilihPergub(fl); };
  try { hasilPanel(sec); } catch (e) { console.error('v135: ringkasan Pergub gagal', e); }
}

/* laporan otomatis dari pengajuan bukan hasil kunjungan: tidak ikut hitungan "terdata / dikunjungi" */
if (typeof isTerdata === 'function') {
  const _it = isTerdata;
  isTerdata = function (c) { const r = RIDX[normName(c.n)]; if (r && r.otomatis) return !!histFor(c); return _it.apply(this, arguments); };
}
if (typeof dataLevel === 'function') {
  const _dl = dataLevel;
  dataLevel = function (c) { const r = RIDX[normName(c.n)]; if (r && r.otomatis) return histFor(c) ? 1 : 0; return _dl.apply(this, arguments); };
}
setInterval(() => { try { sinkronNJAB(); } catch (e) { console.error('v103: sinkron pengajuan NJAB gagal', e); } try { segarkanPanel(); } catch (e) { console.error('v135: segarkan ringkasan Pergub gagal', e); } }, 5000);

/* -- 2e. hook: tombol Simpan Laporan (Pendataan Lapangan) -- */
(function () {
  const btn = document.getElementById('f_save');
  if (!btn || typeof btn.onclick !== 'function') return;
  const asli = btn.onclick;
  btn.onclick = function () {
    const sebelum = new Set(REPORTS), dwp = DWP.masuk ? { file: DWP.file, nama: DWP.nama, jumlah: DWP.jumlah } : null;   /* resetForm() membersihkan DWP, jadi diambil dulu */
    const r = asli.apply(this, arguments);
    try {
      const baru = REPORTS.filter(x => !sebelum.has(x)); if (!baru.length) return r;
      rapikanData(true);
      if (dwp) baru.forEach(rep => { if (coreOf(rep.nama) === coreOf(dwp.nama)) rep.dataWP = { file: dwp.file, tgl: todayStr(), unit: dwp.jumlah }; });
      if (baru.some(x => x.dataWP)) { saveReports(); baru.forEach(x => { if (x.dataWP) { try { if (typeof syncSaveReport === 'function') syncSaveReport(x); } catch (e) {} } }); }
      bersihkanLaporanOtomatis();
      let dirty = false; const pesan = [];
      baru.forEach(rep => {
        const h = terapkanLaporan(rep);
        if (h.dirty) dirty = true;
        if (h.status === 'baru') pesan.push(`✅ <b>${esc(rep.nama)}</b> masuk <b>Calon Wajib Pajak</b> Alat Berat (${fmt(rep.ab)} unit).`);
        else if (h.status === 'diperbarui') pesan.push(`🔄 Unit hasil lapangan <b>${esc(rep.nama)}</b> diperbarui jadi ${fmt(rep.ab)}.`);
        else if (h.status === 'sudah') pesan.push(`ℹ️ <b>${esc(rep.nama)}</b> sudah tercatat di menu Alat Berat, datanya tidak diubah.`);
        else if (h.status === 'konflik') pesan.push(`⚠️ <b>${esc(rep.nama)}</b> pernah diverifikasi "tidak memakai alat berat". Tidak dimasukkan otomatis, cek manual di menu Alat Berat.`);
      });
      if (dirty) { V_saveWPAB(); tautkanKePerusahaan(wpBelumTertaut().filter(x => baru.some(rep => (wpKeyByCore(rep.nama) || V_resolveKey(rep.nama)) === x.key))); segarkanAB(); }
      if (pesan.length) toast(pesan.join('<br>'));
    } catch (e) { console.error('v102: gagal memasukkan laporan lapangan ke Calon WP', e); }
    return r;
  };
})();

/* -- 2f. panel sinkronisasi di Dashboard Alat Berat -- */
function daftarNama(arr, f) {
  const nm = arr.slice(0, 10).map(x => '• ' + f(x)).join('\n');
  return nm + (arr.length > 10 ? '\n… dan ' + (arr.length - 10) + ' lainnya' : '');
}
function pasangPanelSinkron() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const lama = host.querySelector('#ab_sync_sec'); if (lama) lama.remove();
  const kp = host.querySelector('.kpis'); if (!kp) return;
  const A = analisisLaporan(), TW = analisisTautWP(), W = TW.baru;
  const totalWP = Object.keys(V_WPAB.m).length;
  const SN = statusNJAB();
  if (!A.total && !totalWP && !SN.total) return;
  const sec = document.createElement('div'); sec.className = 'sec v102-sync'; sec.id = 'ab_sync_sec';
  let h = `<h3>🔗 Alur Alat Berat</h3><div class="mut" style="margin-bottom:4px">Pendataan Lapangan → Calon Wajib Pajak → (diajukan NJAB) → Database Wajib Pajak, dan semua WP Alat Berat tertaut ke menu Perusahaan &amp; Data Unit (Dashboard Eksekutif).</div>`;
  h += `<div class="r"><div class="t">📝 <b>${fmt(A.total)}</b> perusahaan beralat berat di Pendataan Lapangan · ${fmt(A.sudah)} sudah tercatat di menu Alat Berat${A.baru.length ? ` · <b>${fmt(A.baru.length)} belum</b>` : ''}${A.konflik.length ? `<div class="mut">⚠️ ${fmt(A.konflik.length)} pernah diverifikasi "tidak memakai alat berat", tidak ikut dimasukkan (cek manual).</div>` : ''}</div>
    ${A.baru.length ? `<button class="fbtn pri" data-adm="1" data-v102-lap style="padding:6px 12px;font-size:12px">Masukkan ${fmt(A.baru.length)} ke Calon WP</button>` : '<span class="ok">✓ semua sudah masuk</span>'}</div>`;
  h += `<div class="r"><div class="t">🏢 <b>${fmt(totalWP)}</b> WP/Calon Alat Berat · ${fmt(TW.tertaut)} sudah tertaut ke menu Perusahaan${W.length ? ` · <b>${fmt(W.length)} belum</b>` : ''}</div>
    ${W.length ? `<button class="fbtn pri" data-adm="1" data-v102-tautkan style="padding:6px 12px;font-size:12px">Tautkan ${fmt(W.length)} ke Perusahaan</button>` : '<span class="ok">✓ semua tertaut</span>'}</div>`;
  if (SN.total) h += `<div class="r"><div class="t">🧾 <b>${fmt(SN.total)}</b> perusahaan punya Pengajuan NJAB · ${fmt(SN.menunggu)} menunggu NJAB (belum ada Pergub) · ${fmt(SN.diPerusahaan)} sudah di menu Perusahaan · ${fmt(SN.diLapangan)} sudah di Pendataan Lapangan<div class="mut">Yang belum didaftarkan otomatis saat admin login.</div></div></div>`;
  const M = kandidatMirip();
  if (M.length) h += `<div class="r"><div class="t">🔎 <b>${fmt(M.length)}</b> nama mirip dengan perusahaan yang sudah ada, jadi <b>tidak ditambahkan</b> (supaya tidak dobel). Kalau memang perusahaan yang sama, klik "Sama":
    ${M.map((x, i) => `<div class="mut" style="margin-top:4px">${esc(x.nama)} ↔ <b>${esc((x.c.bu ? x.c.bu + ' ' : '') + x.c.n)}</b> <button class="fbtn sec" data-adm="1" data-v102-sama="${i}" style="padding:2px 9px;font-size:10.5px">Sama</button></div>`).join('')}</div></div>`;
  sec.innerHTML = h; kp.insertAdjacentElement('afterend', sec);
  sec.querySelectorAll('[data-v102-sama]').forEach(b => { b.onclick = () => {
    const x = M[+b.dataset.v102Sama]; if (!x) return;
    if (!confirm(`Jadikan "${x.nama}" sama dengan perusahaan "${(x.c.bu ? x.c.bu + ' ' : '') + x.c.n}"?\n\nSetelah ini keduanya dianggap SATU perusahaan di seluruh aplikasi. Bisa dibatalkan lewat menu Gabungkan Nama.`)) return;
    V_gabungkanNama(x.c.n, [x.nama]); NJ_CACHE.sig = ''; PU_CACHE.sig = ''; CI.ref = null; WC.sig = '';
    toast(`✅ "${esc(x.nama)}" digabung dengan ${esc(x.c.n)}.`); sinkronNJAB(true); segarkanAB();
  }; });
  const bl = sec.querySelector('[data-v102-lap]');
  if (bl) bl.onclick = () => {
    const a = analisisLaporan();
    if (!a.baru.length) return;
    if (!confirm(`Masukkan ${a.baru.length} perusahaan hasil Pendataan Lapangan ke Calon Wajib Pajak Alat Berat?\n\n${daftarNama(a.baru, x => x.rep.nama + ' (' + fmt(x.rep.ab) + ' unit)')}\n\nYang sudah tercatat sebagai WP tidak diubah. Perusahaan yang belum ada di menu Perusahaan ikut ditambahkan.`)) return;
    let dirty = false; const keys = new Set();
    a.baru.forEach(x => { const h2 = terapkanLaporan(x.rep); if (h2.dirty) { dirty = true; keys.add(h2.key); } });
    if (dirty) { V_saveWPAB(); tautkanKePerusahaan(wpBelumTertaut().filter(x => keys.has(x.key))); }
    toast(`✅ ${fmt(keys.size)} perusahaan masuk Calon Wajib Pajak Alat Berat.`); segarkanAB();
  };
  const bt = sec.querySelector('[data-v102-tautkan]');
  if (bt) bt.onclick = () => {
    const w = wpBelumTertaut(); if (!w.length) return;
    if (!confirm(`Tambahkan ${w.length} WP/Calon Alat Berat ke menu Perusahaan (Database Potensi)?\n\n${daftarNama(w, x => x.nama)}\n\nPerusahaan yang sudah ada (nama sama setelah titik/spasi/alias dinormalkan) tidak ditambah lagi, dan tidak ada yang digabung otomatis.`)) return;
    const n = tautkanKePerusahaan(w);
    toast(`✅ ${fmt(n)} WP Alat Berat kini tertaut di menu Perusahaan.`); segarkanAB();
  };
}

/* -- 2g. KPI dashboard: Aktif tidak lagi menghitung calon; kartu Calon WP -- */
const kpiByLabel = (host, label) => Array.from(host.querySelectorAll('.kpi')).find(k => ((k.querySelector('.l') || {}).textContent || '').trim() === label);
function sesuaikanKPI() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const kAktif = kpiByLabel(host, 'Wajib Pajak Terdaftar (Aktif)'); if (!kAktif) return;
  const calon = calonList(), units = calon.reduce((s, c) => s + c.units, 0);
  const aktif = Object.keys(V_WPAB.m).filter(k => V_statusWPAB(k) !== 'nonaktif').length;
  const v = kAktif.querySelector('.v'), x = kAktif.querySelector('.x');
  if (v) v.textContent = fmt(aktif - calon.length);
  if (x) x.textContent = 'dari Database WP Alat Berat' + (calon.length ? ' · belum termasuk ' + fmt(calon.length) + ' calon' : '');
  const wrap = document.createElement('div'); wrap.id = 'ab_kpi_calon'; wrap.style.cursor = 'pointer'; wrap.title = 'Klik untuk melihat Calon Wajib Pajak';
  wrap.innerHTML = V_kpi(fmt(calon.length), 'Calon Wajib Pajak', calon.length ? fmt(units) + ' unit · belum SPOPD / Penetapan' : 'dari Pendataan Lapangan / Pengajuan NJAB', 'a');
  kAktif.insertAdjacentElement('afterend', wrap);
  wrap.onclick = () => { switchView('ablist'); setTimeout(() => { const s = document.getElementById('ab_calon_sec'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80); };
}

/* -- 2g2. Tambah WP / Calon manual (halaman Database WP) -- */
function tutupFormManual() { const o = document.getElementById('ab_manual_ov'); if (o) o.remove(); }
function pasangTombolManual() {
  const host = document.getElementById('ablistwrap'); if (!host) return;
  const lama = document.getElementById('ab_manual_bar'); if (lama) lama.remove();
  if (typeof V_ABSel !== 'undefined' && V_ABSel) return;
  if (!host.children.length) return;
  const bar = document.createElement('div'); bar.id = 'ab_manual_bar'; bar.style.cssText = 'margin:0 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap';
  bar.innerHTML = '<button class="fbtn pri" data-adm="1" id="ab_tambah_manual" style="padding:7px 14px;font-size:12px">➕ Tambah WP / Calon manual</button><span style="font-size:11px;color:var(--muted)">Nama otomatis dirapikan: PT/CV dipisah ke Badan Usaha.</span>';
  host.insertAdjacentElement('afterbegin', bar);
  bar.querySelector('#ab_tambah_manual').onclick = bukaFormManual;
}
function bukaFormManual() {
  tutupFormManual();
  const ov = document.createElement('div'); ov.id = 'ab_manual_ov';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(14,46,82,.45);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px';
  const lab = 'display:block;font-size:11px;font-weight:700;color:var(--muted);margin:9px 0 3px', inp = 'width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px';
  ov.innerHTML = `<div style="background:var(--panel,#fff);border-radius:14px;max-width:520px;width:100%;padding:18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.3);max-height:92vh;overflow:auto">
    <h3 style="margin:0 0 4px">➕ Tambah Wajib Pajak / Calon Alat Berat</h3>
    <div style="font-size:11px;color:var(--muted)">Ketik nama apa adanya, misalnya "PT. Maju Jaya". Disimpan tanpa PT/CV; badan usahanya terpisah.</div>
    <label style="${lab}">Nama perusahaan *</label><input id="mn_nama" type="text" style="${inp}" autocomplete="off">
    <div id="mn_prev" style="font-size:11px;color:var(--muted);margin-top:4px"></div>
    <label style="${lab}">Badan usaha</label>
    <select id="mn_bu" style="${inp}"><option value="auto">Otomatis dari nama</option><option value="PT">PT</option><option value="CV">CV</option><option value="Koperasi">Koperasi</option><option value="Perorangan">Perorangan</option><option value="">Lainnya / tidak ada</option></select>
    <label style="${lab}">Kecamatan (supaya tampil di Peta Potensi)</label>
    <select id="mn_kec" style="${inp}"><option value="">Belum diketahui, isi nanti</option>${(typeof KECLIST !== 'undefined' ? KECLIST : []).map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}</select>
    <label style="${lab}">Alamat</label><input id="mn_alamat" type="text" style="${inp}">
    <label style="${lab}">Kontak (telepon / HP)</label><input id="mn_kontak" type="text" style="${inp}">
    <label style="${lab}">Status</label>
    <select id="mn_status" style="${inp}"><option value="wp">Wajib Pajak (masuk Database WP, aktif)</option><option value="calon">Calon Wajib Pajak (baru diketahui punya alat berat)</option></select>
    <div id="mn_unit_row" style="display:none"><label style="${lab}">Jumlah unit alat berat *</label><input id="mn_unit" type="number" min="1" style="${inp}"></div>
    <label style="${lab}">Tahun terdaftar (opsional)</label><input id="mn_thn" type="number" min="1990" max="2100" style="${inp}">
    <div id="mn_err" style="display:none;color:#B01441;font-size:12px;margin-top:10px"></div>
    <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end"><button class="fbtn sec" id="mn_batal">Batal</button><button class="fbtn pri" id="mn_simpan">Simpan</button></div></div>`;
  document.body.appendChild(ov);
  const q = id => ov.querySelector('#' + id), val = id => (q(id).value || '').trim();
  const prev = () => { const t = val('mn_nama'), pn = pecahNama(t); q('mn_prev').innerHTML = t ? `Akan disimpan sebagai: <b>${esc(pn.nama || t.toUpperCase())}</b>${pn.bu ? ' · badan usaha ' + esc(pn.bu) : ''}` : ''; };
  q('mn_nama').oninput = prev;
  q('mn_status').onchange = () => { q('mn_unit_row').style.display = val('mn_status') === 'calon' ? 'block' : 'none'; };
  q('mn_batal').onclick = tutupFormManual;
  ov.onclick = e => { if (e.target === ov) tutupFormManual(); };
  const err = m => { const e = q('mn_err'); e.textContent = m; e.style.display = 'block'; };
  q('mn_simpan').onclick = () => {
    const pn = pecahNama(val('mn_nama')), nama = pn.nama;
    if (!nama) return err('Nama perusahaan wajib diisi.');
    const key = V_resolveKey(nama), ada = V_WPAB.m[key] ? key : wpKeyByCore(nama);
    if (ada) return err('Sudah ada di Database WP: ' + (V_namaKanonik(ada) || (V_WPAB.m[ada] && V_WPAB.m[ada].perusahaan) || ada) + '. Cari di daftar, jangan ditambah lagi.');
    const calon = val('mn_status') === 'calon', unit = Math.round(+val('mn_unit'));
    if (calon && !(unit > 0)) return err('Isi jumlah unit alat berat (minimal 1) untuk Calon Wajib Pajak.');
    const sr = cariSerupa(nama);
    if (sr.tipe === 'mirip' && !confirm(`Nama ini mirip dengan perusahaan yang sudah ada: "${(sr.c.bu ? sr.c.bu + ' ' : '') + sr.c.n}".\n\nKalau itu perusahaan yang sama, batalkan, lalu pakai "Gabungkan Nama" atau cari yang sudah ada.\n\nTetap tambahkan sebagai perusahaan BARU?`)) return;
    const buSel = val('mn_bu'), bu = buSel === 'auto' ? (BU_FIELD[pn.bu] || '') : buSel, alamat = val('mn_alamat'), kec = val('mn_kec'), kontak = val('mn_kontak'), thn = Math.round(+val('mn_thn')) || thisYear();
    const vf = calon
      ? { menggunakan: 'ya', unitRows: [{ jumlah: unit, status: 'Belum dirinci' }], totalUnit: unit, tglVerifikasi: todayStr(), catatan: 'Ditambah manual', sumber: 'manual' }
      : { sumber: 'manual', tglVerifikasi: todayStr(), catatan: 'Ditambah manual' };
    V_WPAB.m[key] = { perusahaan: nama, alamat: alamat ? [alamat] : [], kontak: kontak ? [kontak] : [], terdaftar: thn, status: 'aktif', verifikasi: vf };
    V_saveWPAB();
    let psn = `✅ <b>${esc(nama)}</b> ditambahkan sebagai ${calon ? 'Calon Wajib Pajak (' + unit + ' unit)' : 'Wajib Pajak'}.`;
    if (!sr.tipe || sr.tipe === 'mirip') { tautkanKePerusahaan([{ key, nama, bu, kec, paksa: true, wp: { alamat: alamat ? [alamat] : [] } }]); psn += ' Juga masuk ke menu Perusahaan' + (kec ? ' (' + esc(kec) + ').' : ', tapi kecamatan masih kosong sehingga belum tampil di peta.'); }
    else psn += ' Sudah ada di menu Perusahaan, jadi tidak ditulis ulang.';
    tutupFormManual(); toast(psn); segarkanAB();
  };
  q('mn_nama').focus();
}

/* -- 2h. Perusahaan > detail: status di menu Alat Berat + tombol buka -- */
function tambahDetailAB(c) {
  const body = document.getElementById('dbody'); if (!body || !c) return;
  const lama = document.getElementById('ab_detail_link_blk'); if (lama) lama.remove();
  const k0 = V_resolveKey(c.n), key = V_WPAB.m[k0] ? k0 : (wpKeyByCore(c.n) || k0), wp = V_WPAB.m[key]; if (!wp) return;
  const p = V_abProfil(key, null), vf = wp.verifikasi, uLap = unitsOf(vf && vf.menggunakan === 'ya' ? vf : null);
  const diajukan = njabKeys().has(key);
  let st;
  if (wp.status === 'nonaktif') st = (vf && vf.alasan_nonaktif === 'menunggu_njab') ? 'Non-aktif · menunggu NJAB' : 'Non-aktif';
  else if (ROOT.V_abCalonNJAB(key)) { const o = tahapAll().byKey.get(key); st = 'Calon Wajib Pajak · NJAB ' + o.ada + ' dari ' + o.n + ' unit sudah ada di Pergub, belum Penetapan'; }
  else if (p.unitSpopd === 0 && p.unitDitetapkan === 0 && vf && vf.menggunakan === 'ya' && !diajukan) st = 'Calon Wajib Pajak';
  else st = 'Wajib Pajak Alat Berat' + (diajukan ? ' · diajukan NJAB' : '');
  const div = document.createElement('div'); div.id = 'ab_detail_link_blk';
  div.innerHTML = `<div style="font-size:11px;color:var(--ink);margin-top:12px;font-weight:800">🚜 ALAT BERAT (MENU ALAT BERAT)</div>
    <div style="font-size:11.5px;margin:4px 0 6px"><b>${esc(st)}</b><br>
    <span style="color:var(--muted);font-size:10.5px">${uLap ? fmt(uLap) + ' unit hasil lapangan · ' : ''}${fmt(p.unitSpopd)} unit SPOPD · ${fmt(p.unitDitetapkan)} unit ditetapkan</span></div>
    <button class="fbtn sec" style="padding:5px 10px;font-size:11px" data-ab-buka="1">Buka di menu Alat Berat</button>`;
  body.appendChild(div);
  div.querySelector('[data-ab-buka]').onclick = () => { V_ABSel = key; switchView('ablist'); };
}
if (typeof showDetail === 'function') {
  const _sd = showDetail;
  showDetail = function (c) {
    const r = _sd.apply(this, arguments);
    try { tambahDetailAB(c); } catch (e) { console.error('v102: gagal menambah blok Alat Berat di detail perusahaan', e); }
    return r;
  };
}

/* ---------------------------------------------------------------------------
   3. DASHBOARD EKSEKUTIF > DATA UNIT: unit alat berat terdata per tahun
   --------------------------------------------------------------------------- */
function kumpulUnitAB() {
  const M = new Map();
  const get = (key, y) => { let a = M.get(key); if (!a) { a = new Map(); M.set(key, a); } let o = a.get(y); if (!o) { o = { lap: 0, kb: 0, fm: 0, sp: 0 }; a.set(y, o); } return o; };
  /* hasil lapangan: laporan Pendataan Lapangan + verifikasi di WP. Beberapa laporan/verifikasi di tahun yang sama tidak dijumlah, diambil yang terbesar. */
  REPORTS.forEach(r => {
    if (r.otomatis) return;
    const key = coreOf(r.nama); if (!key) return;
    const o = get(key, tahunLaporan(r));
    if (+r.ab > 0) o.lap = Math.max(o.lap, +r.ab);
    if (+r.kb > 0) o.kb = Math.max(o.kb, +r.kb);
  });
  Object.keys(V_WPAB.m).forEach(k => {
    const vf = V_WPAB.m[k].verifikasi; if (!vf || vf.menggunakan !== 'ya') return;
    const n = unitsOf(vf); if (!(n > 0)) return;
    const o = get(coreOf(V_namaKanonik(k) || V_WPAB.m[k].perusahaan || k), tahunDariTeks(vf.tglVerifikasi)); o.lap = Math.max(o.lap, n);
  });
  /* SPOPD: unit unik (No. Registrasi) per perusahaan per tahun lapor */
  const sp = new Map();
  V_spopdRows().forEach(r => {
    const reg = r.no_registrasi; if (!reg || !r.perusahaan) return;
    if (kategoriUnit(r.jenis) === 'dt') return;   /* dump truck bukan alat berat */
    const y = r.tgl_spopd ? (+String(r.tgl_spopd).slice(0, 4) || 0) : 0, id = coreOf(r.perusahaan) + '|' + y;
    let s = sp.get(id); if (!s) { s = new Set(); sp.set(id, s); } s.add(reg);
  });
  sp.forEach((s, id) => { const i = id.lastIndexOf('|'); get(id.slice(0, i), +id.slice(i + 1)).sp = s.size; });
  /* Form Matriks (Data Unit): tahun = tahun impor */
  try {
    const U = ROOT.V_UNIT_API, S = U && U.getS && U.getS();
    if (S && S.ab && S.ab.length) {
      const tglOf = new Map((S.riwayat || []).map(x => [x.i, x.tgl])), pt = U.abPeta();
      S.ab.forEach(r => { if (kategoriUnit(r.ja) === 'dt') return; const key = coreOf(pt.nmKey.get(r.ni) || S.nks[r.ni]); get(key, tahunDariTeks(tglOf.get(r.i))).fm++; });
    }
  } catch (e) { console.error('v102: Form Matriks tidak terbaca untuk ringkasan per tahun', e); }
  const Y = new Map();
  M.forEach(byY => byY.forEach((o, y) => {
    let a = Y.get(y); if (!a) { a = { y, lap: 0, lapCo: 0, sp: 0, spCo: 0, fm: 0, fmCo: 0, tot: 0, totCo: 0, kb: 0, kbCo: 0 }; Y.set(y, a); }
    if (o.lap > 0) { a.lap += o.lap; a.lapCo++; }
    if (o.sp > 0) { a.sp += o.sp; a.spCo++; }
    if (o.fm > 0) { a.fm += o.fm; a.fmCo++; }
    if (o.kb > 0) { a.kb += o.kb; a.kbCo++; }
    const mx = Math.max(o.lap, o.sp, o.fm); if (mx > 0) { a.tot += mx; a.totCo++; }
  }));
  return Array.from(Y.values()).filter(a => a.lap || a.sp || a.fm || a.kb).sort((a, b) => (a.y === 0) - (b.y === 0) || b.y - a.y);
}
function tambahDataUnitAB() {
  const wrap = document.getElementById('execwrap'); if (!wrap) return;
  if (typeof V_execTab !== 'undefined' && V_execTab !== 'perusahaan') return;
  ['ab_unit_terdata', 'ab_unit_sub'].forEach(id => { const o = document.getElementById(id); if (o) o.remove(); });
  const rows = kumpulUnitAB(); if (!rows.length) return;
  let sec = document.getElementById('un_exec_sec');
  if (!sec) { sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'un_exec_sec'; sec.innerHTML = '<h3>📦 Data Unit</h3>'; wrap.appendChild(sec); }
  const terbaru = rows.find(r => r.y > 0) || rows[0], calon = calonList();
  const aktif = Object.keys(V_WPAB.m).filter(k => V_statusWPAB(k) !== 'nonaktif').length - calon.length;
  const sel = (u, c) => `<b>${fmt(u)}</b> <span class="un-mini">${fmt(c)} usaha</span>`;
  const label = y => y ? y : 'Tanpa tahun';
  let h = `<div id="ab_unit_terdata"><div class="v102-sub" style="margin-top:2px">🚜 Alat berat yang sudah didata, per tahun</div>
   <div class="kpis">
    ${V_kpi(fmt(terbaru.tot), 'Unit alat berat terdata', 'tahun ' + label(terbaru.y) + ' · ' + fmt(terbaru.totCo) + ' perusahaan', 'b')}
    ${V_kpi(fmt(calon.length), 'Calon Wajib Pajak', fmt(calon.reduce((s, c) => s + c.units, 0)) + ' unit hasil lapangan', 'a')}
    ${V_kpi(fmt(aktif), 'Wajib Pajak Alat Berat', 'sudah di Database WP (aktif)', 'g')}
   </div>
   <div class="vtablewrap" style="max-height:none"><table class="vtable un-tb"><thead><tr><th>Tahun</th><th>Hasil lapangan<br><span class="un-mini" style="color:#fff">pendataan + verifikasi</span></th><th>Data WP (SPOPD)<br><span class="un-mini" style="color:#fff">unit dilaporkan</span></th><th>Form Matriks</th><th>Total terdata*</th><th>Kendaraan<br><span class="un-mini" style="color:#fff">pendataan lapangan</span></th></tr></thead><tbody>` +
   rows.map(a => `<tr><td><b>${esc(label(a.y))}</b></td><td class="num">${sel(a.lap, a.lapCo)}</td><td class="num">${sel(a.sp, a.spCo)}</td><td class="num">${sel(a.fm, a.fmCo)}</td><td class="num">${sel(a.tot, a.totCo)}</td><td class="num">${sel(a.kb, a.kbCo)}</td></tr>`).join('') +
   `</tbody></table></div>
   <div class="un-mini" style="margin-top:4px">* Total per tahun = per perusahaan diambil angka terbesar di antara hasil lapangan, SPOPD, dan Form Matriks, lalu dijumlahkan, jadi unit yang sama tidak dihitung dua kali. Nama perusahaan dicocokkan persis; Form Matriks yang namanya belum tertaut dihitung sebagai perusahaan tersendiri. Tahun hasil lapangan = tanggal pendataan/verifikasi; SPOPD = tanggal SPOPD; Form Matriks = tahun impor.</div></div>
   <div class="v102-sub" id="ab_unit_sub">📋 Form Matriks Pendataan</div>`;
  const h3 = sec.querySelector('h3');
  if (h3) { h3.textContent = '📦 Data Unit'; h3.insertAdjacentHTML('afterend', h); } else sec.insertAdjacentHTML('afterbegin', h);
}
if (typeof renderExec === 'function') {
  const _re = renderExec;
  renderExec = function () {
    const r = _re.apply(this, arguments);
    try { tambahDataUnitAB(); } catch (e) { console.error('v102: gagal menambah ringkasan unit alat berat di Dashboard Eksekutif', e); }
    try { const w = document.getElementById('execwrap'), k = w && kpiByLabel(w, 'Total Tunggakan PKB'); if (k) k.remove(); } catch (e) {}
    return r;
  };
}

/* ---------------------------------------------------------------------------
   4. PEMBUNGKUS RENDER DASHBOARD
   --------------------------------------------------------------------------- */
if (typeof renderABDash === 'function') {
  const _rd = renderABDash;
  renderABDash = function () {
    const r = _rd.apply(this, arguments);
    try { pasangWidget('ab'); sesuaikanKPI(); pasangPanelSinkron(); tMuat(false); pgMuat(false); sinkronNJAB(); } catch (e) { console.error('v102: gagal memasang tambahan Dashboard Alat Berat', e); }
    return r;
  };
}
if (typeof renderAPDash === 'function') {
  const _rp = renderAPDash;
  renderAPDash = function () {
    const r = _rp.apply(this, arguments);
    try { pasangWidget('ap'); tMuat(false); } catch (e) { console.error('v102: gagal memasang tambahan Dashboard Air Permukaan', e); }
    return r;
  };
}
if (typeof renderABList === 'function') {
  const _rl = renderABList;
  renderABList = function () {
    const r = _rl.apply(this, arguments);
    try { pgMuat(false); sinkronNJAB(); pasangTombolManual(); pasangEditDetailAB(); } catch (e) {}
    return r;
  };
}

if (typeof renderABImp === 'function') {
  const _ri = renderABImp;
  renderABImp = function () {
    const r = _ri.apply(this, arguments);
    try { pasangImporPergub(); pasangImporRegisterK3(); pgMuat(false); const rk = document.getElementById('ab_penetap_hasil'); if (rk && !document.getElementById('ab_rekap_note')) rk.insertAdjacentHTML('beforebegin', '<div class="d" id="ab_rekap_note">Berkas SKPD yang punya sheet <b>REKAP SKPD</b> juga terbaca: nama, masa pajak, tanggal penetapan, dan unitnya.</div>'); } catch (e) { console.error('v104: gagal menambah blok Pergub NJAB di Impor Data', e); }
    return r;
  };
}

/* ---------------------------------------------------------------------------
   7. v110: SKPD rekap, edit detail Alat Berat, ringkasan impor WP, Monitoring AB & AP
   --------------------------------------------------------------------------- */
const NBLN = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const pad2 = n => String(n).padStart(2, '0');
const isoOf = o => o ? o.y + '-' + pad2(o.m) + '-' + pad2(o.d) : '';
const parseISO = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
const dayNum = o => Math.floor(Date.UTC(o.y, o.m - 1, o.d) / 86400000);
const fromDay = n => { const d = new Date(n * 86400000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const addDays = (o, n) => fromDay(dayNum(o) + n);
const addMonths = (o, n) => { const t = o.y * 12 + (o.m - 1) + n, y = Math.floor(t / 12), m = t % 12 + 1, last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return { y, m, d: Math.min(o.d, last) }; };
const cmpT = (a, b) => dayNum(a) - dayNum(b);
const labelT = o => o ? o.d + ' ' + NBLN[o.m] + ' ' + o.y : '-';
const labelBln = o => o ? NBLN[o.m] + ' ' + o.y : '-';
const hariIni = () => { if (ROOT.V_MON_HARIINI) return ROOT.V_MON_HARIINI; const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; };
const toYMD = v => {
  if (v instanceof Date && !isNaN(v)) { const d = new Date(v.getTime() + 12 * 3600 * 1000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  if (v === '' || v === null || v === undefined) return null;
  const p = (typeof V_parseTglFleks === 'function') ? V_parseTglFleks(v) : null; return p ? { y: p.y, m: p.m, d: p.d } : null;
};
const tagS = (cls, t) => `<span class="tag ${cls}">${esc(t)}</span>`;

/* -- 7a. Penetapan: baca sheet "REKAP SKPD" (nama, masa pajak, tanggal penetapan, unit) -- */
function bacaRekapSKPD(raw) {
  const txt = v => (v instanceof Date) ? '' : String(v === null || v === undefined ? '' : v).trim();
  const bloks = []; let cur = null, kol = null, dlm = false;
  const sesudah = (row, i) => { for (let j = i + 1; j < row.length; j++) { if (row[j] instanceof Date) return row[j]; const t = txt(row[j]); if (t && t !== ':') return row[j]; } return ''; };
  raw.forEach(row => {
    const cells = row.map(txt), low = cells.map(c => c.toLowerCase().replace(/\s+/g, ' '));
    let i = low.indexOf('nama');
    if (i >= 0 && low.indexOf('nomor registrasi') < 0) { cur = { nama: txt(sesudah(row, i)), alamat: '', masa: null, tgl: null, units: [] }; bloks.push(cur); kol = null; dlm = false; return; }
    if (!cur) return;
    if (!dlm && (i = low.indexOf('alamat')) >= 0) { cur.alamat = txt(sesudah(row, i)); return; }
    if (!dlm && (i = low.indexOf('masa pajak')) >= 0) {
      const v = sesudah(row, i), s = txt(v), p = s.split(/\s*(?:s\/d|s\.d\.?|sampai(?: dengan)?)\s*/i);
      const A = toYMD(v instanceof Date ? v : p[0]), B = p.length > 1 ? toYMD(p[1]) : null;
      if (A) cur.masa = { mulai: A, akhir: B || addMonths(A, 12) };
      return;
    }
    if (low.indexOf('nomor registrasi') >= 0 && low.indexOf('njab') >= 0) {
      const f = (...n) => { for (const x of n) { const j = low.findIndex(c => c === x || c.startsWith(x)); if (j >= 0) return j; } return -1; };
      kol = { reg: f('nomor registrasi'), jenis: f('jenis'), merk: f('merk'), tahun: f('tahun'), hp: f('hourse power', 'horse power'), mesin: f('no. mesin', 'no mesin'), rangka: f('no. rangka', 'no rangka'), njab: f('njab'), pab: f('pab') };
      dlm = true; return;
    }
    if (dlm && kol) {
      if (low.some(c => c === 'jumlah')) { dlm = false; return; }
      const reg = txt(row[kol.reg]);
      if (reg && !/^\d{1,3}$/.test(reg)) {
        const g = j => j >= 0 ? txt(row[j]) : '', n = j => j >= 0 ? V_num(row[j]) : 0;
        cur.units.push({ reg, jenis: g(kol.jenis), merk: g(kol.merk), tahun: n(kol.tahun), hp: n(kol.hp), mesin: g(kol.mesin), rangka: g(kol.rangka), njab: n(kol.njab), pab: n(kol.pab) });
        return;
      }
    }
    for (const c of cells) { const m = /^[A-Za-z .]+,\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*$/.exec(c); if (m) { const t = toYMD(m[1]); if (t) cur.tgl = t; } }
  });
  return bloks.filter(b => b.units.length);
}
function imporRekapSKPD(wb, sheets, file, out) {
  let nBlok = 0, nUnit = 0, nLama = 0; const baris = [];
  sheets.forEach(sn => {
    bacaRekapSKPD(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' })).forEach(b => {
      nBlok++; const key = V_resolveKey(b.nama), nm = V_namaBersih(b.nama), tgl = isoOf(b.tgl);
      b.units.forEach(u => {
        const ex = V_PENETAP.tx[u.reg];
        if (ex && ex.tgl_skpd && tgl && ex.tgl_skpd > tgl) { nLama++; return; }   /* jangan menimpa penetapan yang lebih baru dengan berkas lama */
        V_PENETAP.tx[u.reg] = { no_registrasi: u.reg, perusahaan_key: key, perusahaan_asli: nm, tgl_skpd: tgl, masa_mulai: isoOf(b.masa && b.masa.mulai), masa_akhir: isoOf(b.masa && b.masa.akhir),
          jenis: u.jenis, merk_type: u.merk, tahun: u.tahun, njab: u.njab, pab: u.pab, hp: u.hp, no_mesin: u.mesin, no_rangka: u.rangka, src_sheet: sn, src_file: file.name };
        nUnit++;
      });
      baris.push(`<tr><td><b>${esc(nm)}</b></td><td class="num">${fmt(b.units.length)}</td><td>${labelT(b.tgl)}</td><td>${b.masa ? labelT(b.masa.mulai) + ' s/d ' + labelT(b.masa.akhir) : '-'}</td></tr>`);
    });
  });
  V_PENETAP.riwayat.push({ ts: todayStr(), file: file.name, sheet: sheets.join(', '), n: nUnit + nLama, valid: nUnit, tolak: 0 });
  V_savePenetap();
  out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${esc(file.name)}</b><span class="sv">sheet ${esc(sheets.join(', '))} terbaca</span><span class="sv" style="color:var(--green)">${fmt(nUnit)} unit tersimpan dari ${fmt(nBlok)} perusahaan</span>${nLama ? `<span class="sv" style="color:var(--red)">${fmt(nLama)} unit dilewati (sudah ada penetapan yang lebih baru)</span>` : ''}</div>
    <div class="vtablewrap" style="max-height:none;margin-top:8px"><table class="vtable"><thead><tr><th>Perusahaan</th><th>Unit</th><th>Tanggal penetapan</th><th>Masa pajak</th></tr></thead><tbody>${baris.join('')}</tbody></table></div>
    <div class="notebox" style="margin-top:10px">Tanggal penetapan dan masa pajak dipakai menu Monitoring (batas penetapan berikutnya dan jatuh tempo bayar 30 hari).</div>`;
  segarkanAB();
}
if (typeof V_importPenetapanAB === 'function') {
  const _ip = V_importPenetapanAB;
  V_importPenetapanAB = function (file) {
    const out = document.getElementById('ab_penetap_hasil'), rd = new FileReader();
    rd.onload = ev => {
      let wb = null; try { wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true }); } catch (e) {}
      const rekap = wb ? wb.SheetNames.filter(n => /rekap\s*skpd/i.test(n)) : [];
      if (!rekap.length || !out) { _ip(file); return; }
      try { imporRekapSKPD(wb, rekap, file, out); } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca sheet REKAP SKPD: ${esc(err.message)}</div>`; }
    };
    rd.readAsArrayBuffer(file);
  };
}

/* -- 7b. Impor Database WP: ringkasan ke mana saja perusahaan di sheet TERDAFTAR masuk -- */
function ringkasWPAB(nama, out) {
  if (!out || !nama.length) return;
  const calon = new Set(calonList().map(c => c.key)), g = { aktif: [], calon: [], nonaktif: [], hilang: [] };
  nama.forEach(n => {
    const k = V_resolveKey(n), wp = V_WPAB.m[k];
    if (!wp) g.hilang.push(n); else if (V_statusWPAB(k) === 'nonaktif') g.nonaktif.push(n); else if (calon.has(k)) g.calon.push(n); else g.aktif.push(n);
  });
  const daftar = a => a.slice(0, 8).map(esc).join(', ') + (a.length > 8 ? ', …' : '');
  const bag = [];
  if (g.calon.length) bag.push(`<b>${fmt(g.calon.length)}</b> ada di <i>Calon Objek Pajak</i> (${daftar(g.calon)})`);
  if (g.nonaktif.length) bag.push(`<b>${fmt(g.nonaktif.length)}</b> berstatus <i>Non-Aktif</i> karena dinonaktifkan sebelumnya (${daftar(g.nonaktif)})`);
  if (g.hilang.length) bag.push(`<b>${fmt(g.hilang.length)}</b> tidak tersimpan (${daftar(g.hilang)})`);
  out.insertAdjacentHTML('beforeend', `<div class="notebox" style="margin-top:10px">Dari <b>${fmt(nama.length)}</b> perusahaan di sheet TERDAFTAR: <b>${fmt(g.aktif.length)}</b> tampil di Database Wajib Pajak — Aktif${bag.length ? ', ' + bag.join(', ') + '.' : '. Semuanya masuk.'}</div>`);
}
if (typeof V_importWPAB === 'function') {
  const _iw = V_importWPAB;
  V_importWPAB = function (file) {
    const n0 = (V_WPAB.riwayat || []).length; _iw(file);
    const rd = new FileReader();
    rd.onload = ev => {
      let nama = [];
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true }), sh = wb.SheetNames.find(s => s.toUpperCase().includes('TERDAFTAR'));
        if (sh) {
          const raw = XLSX.utils.sheet_to_json(wb.Sheets[sh], { header: 1, raw: true, defval: '' }), hi = V_cariBarisHeader(raw, ['perusahaan']);
          if (hi >= 0) { const c = V_buatColMatcher(raw[hi].map(h => String(h || '').trim()))('perusahaan'); for (let r = hi + 1; r < raw.length; r++) { const t = String((raw[r] || [])[c] || '').trim(); if (t) nama.push(V_namaBersih(t)); } }
        }
      } catch (e) {}
      let n = 0; const t = setInterval(() => { if ((V_WPAB.riwayat || []).length > n0 || ++n > 30) { clearInterval(t); try { ringkasWPAB(nama, document.getElementById('ab_wp_hasil')); } catch (e) { console.error('v110: ringkasan impor WP gagal', e); } } }, 200);
    };
    rd.readAsArrayBuffer(file);
  };
}

/* -- 7c. Detail Alat Berat bisa diedit -- */
function unitModal(judul, rows, simpan) {
  V_bukaModal(judul, `<div style="display:flex;flex-direction:column;gap:11px">${rows.map(([id, lab, val, tipe, ro]) => `<div><label ${V_LABEL}>${lab}</label><input id="${id}" type="${tipe || 'text'}" value="${esc(val)}" ${ro ? 'disabled' : ''} ${V_FIELD}></div>`).join('')}<button class="fbtn pri" id="ue_save" style="margin-top:6px">💾 Simpan Perubahan</button></div>`);
  document.getElementById('ue_save').onclick = () => simpan(id => document.getElementById(id).value.trim());
}
function editPenetapan(reg) {
  const ex = reg ? V_PENETAP.tx[reg] : null;
  unitModal(ex ? '✏️ Edit Penetapan — ' + reg : '➕ Tambah Penetapan Unit', [
    ['pe_reg', 'No Registrasi', ex ? ex.no_registrasi : '', 'text', !!ex], ['pe_tgl', 'Tanggal SKPD / penetapan (mis. 29 Juni 2026)', ex ? ex.tgl_skpd : ''],
    ['pe_mulai', 'Masa pajak mulai', ex ? ex.masa_mulai : ''], ['pe_akhir', 'Masa pajak sampai', ex ? ex.masa_akhir : ''], ['pe_jenis', 'Jenis', ex ? ex.jenis : ''],
    ['pe_merk', 'Merk / Type', ex ? ex.merk_type : ''], ['pe_thn', 'Tahun pembuatan', ex ? ex.tahun : '', 'number'], ['pe_njab', 'NJAB (Rp)', ex ? ex.njab : '', 'number'],
    ['pe_pab', 'Pajak terutang / PAB (Rp), kosongkan bila belum ada', ex ? ex.pab : '', 'number']], val => {
    const rg = ex ? ex.no_registrasi : val('pe_reg'); if (!rg) return alert('No Registrasi wajib diisi.');
    const tgl = {}; for (const [id, k] of [['pe_tgl', 'tgl'], ['pe_mulai', 'mulai'], ['pe_akhir', 'akhir']]) { const t = val(id); tgl[k] = t ? toYMD(t) : null; if (t && !tgl[k]) return alert('Tanggal tidak terbaca. Contoh: 29 Juni 2026 atau 2026-06-29.'); }
    V_PENETAP.tx[rg] = Object.assign({}, ex || {}, { no_registrasi: rg, perusahaan_key: (ex && ex.perusahaan_key) || V_ABSel, perusahaan_asli: (ex && ex.perusahaan_asli) || (V_namaKanonik(V_ABSel) || (V_WPAB.m[V_ABSel] && V_WPAB.m[V_ABSel].perusahaan) || V_ABSel),
      tgl_skpd: isoOf(tgl.tgl), masa_mulai: isoOf(tgl.mulai), masa_akhir: isoOf(tgl.akhir), jenis: val('pe_jenis'), merk_type: val('pe_merk'), tahun: +val('pe_thn') || 0, njab: +val('pe_njab') || 0, pab: +val('pe_pab') || 0 });
    V_savePenetap(); V_tutupModal(); renderABList();
  });
}
function editSPOPD(reg) {
  const k = Object.keys(V_SPOPD.tx).find(x => { const r = V_SPOPD.tx[x]; return r.no_registrasi === reg && (r.perusahaan === V_ABSel || V_resolveKey(r.perusahaanAsli || '') === V_ABSel); });
  const r = k && V_SPOPD.tx[k]; if (!r) return alert('Baris SPOPD tidak ditemukan.');
  unitModal('✏️ Edit SPOPD — ' + reg, [['sp_tgl', 'Tanggal SPOPD', r.tgl_spopd], ['sp_jenis', 'Jenis', r.jenis], ['sp_merek', 'Merek', r.merek], ['sp_type', 'Type', r.type], ['sp_njab', 'NJAB (Rp)', r.njab, 'number'], ['sp_pab', 'PAB ditetapkan (SPOPD) (Rp)', r.pab_spopd, 'number']], val => {
    const t = val('sp_tgl'), y = t ? toYMD(t) : null; if (t && !y) return alert('Tanggal tidak terbaca. Contoh: 29 Juni 2026 atau 2026-06-29.');
    Object.assign(r, { tgl_spopd: isoOf(y), jenis: val('sp_jenis'), merek: val('sp_merek'), type: val('sp_type'), njab: +val('sp_njab') || 0, pab_spopd: +val('sp_pab') || 0 });
    V_saveSPOPD(); V_tutupModal(); renderABList();
  });
}
function pasangEditDetailAB() {
  const host = document.getElementById('ablistwrap'); if (!host || typeof V_ABSel === 'undefined' || !V_ABSel || !host.querySelector('#ab_back') || host.querySelector('#ab_edit_marker')) return;
  host.insertAdjacentHTML('afterbegin', '<span id="ab_edit_marker" style="display:none"></span>');
  const ph = host.querySelector('.pagehead');
  if (ph) { const b = document.createElement('button'); b.className = 'fbtn sec'; b.dataset.adm = '1'; b.style.cssText = 'padding:5px 12px;font-size:12px;margin-left:auto'; b.textContent = '✏️ Edit identitas'; b.onclick = () => V_editWPAB(V_ABSel); ph.appendChild(b); }
  host.querySelectorAll('.sec').forEach(sec => {
    const h3 = (sec.querySelector('h3') || {}).textContent || '', jenis = /Rincian Penetapan/.test(h3) ? 'pen' : (/Rincian SPOPD per Unit/.test(h3) ? 'spopd' : null); if (!jenis) return;
    const tbl = sec.querySelector('table');
    if (tbl) {
      const hr = tbl.querySelector('thead tr'); if (hr) hr.insertAdjacentHTML('beforeend', '<th></th>');
      tbl.querySelectorAll('tbody tr').forEach(tr => {
        const reg = ((tr.children[1] || {}).textContent || '').trim(), td = document.createElement('td');
        td.innerHTML = '<button class="fbtn sec" data-adm="1" style="padding:2px 9px;font-size:11px">✏️ Edit</button>';
        td.firstChild.onclick = () => jenis === 'pen' ? editPenetapan(reg) : editSPOPD(reg); tr.appendChild(td);
      });
    }
    if (jenis === 'pen') { const b = document.createElement('button'); b.className = 'fbtn sec'; b.dataset.adm = '1'; b.style.cssText = 'padding:4px 11px;font-size:11px;margin:6px 0'; b.textContent = '➕ Tambah unit penetapan'; b.onclick = () => editPenetapan(''); sec.querySelector('h3').insertAdjacentElement('afterend', b); }
  });
}

/* -- 7d. Monitoring Alat Berat -- */
const MON = { abOfs: 0, apTahun: 0, apBulan: 0 };
const AP_HARI_BAYAR = 15;   /* batas bayar Air Permukaan: 15 hari kerja sejak SKPD terbit */
function unitPantauAB() {
  const anchor = new Map();   /* tanggal & bulan masa pajak per perusahaan (selalu sama tiap tahun) */
  const terdekat = (T, a) => { let best = null, bd = Infinity; [T.y - 1, T.y, T.y + 1].forEach(y => { const c = { y, m: a.m, d: Math.min(a.d, new Date(Date.UTC(y, a.m, 0)).getUTCDate()) }, df = Math.abs(dayNum(c) - dayNum(T)); if (df < bd) { bd = df; best = c; } }); return best; };
  const U = new Map(), get = reg => { let u = U.get(reg); if (!u) { u = { reg, key: '', nama: '', jenis: '', merk: '', njab: 0, tetap: null, masaMulai: null, masaAkhir: null, pab: 0, bayar: [], spopd: null }; U.set(reg, u); } return u; };
  V_spopdRows().forEach(r => { if (!r.no_registrasi) return; const u = get(r.no_registrasi); if (!u.key) u.key = r.perusahaan || ''; u.jenis = u.jenis || r.jenis || ''; u.merk = u.merk || [r.merek, r.type].filter(Boolean).join(' / '); u.njab = u.njab || +r.njab || 0; const t = parseISO(r.tgl_spopd); if (t && (!u.spopd || cmpT(t, u.spopd) > 0)) u.spopd = t; });
  V_penetapRowsWP().forEach(r => { if (!r.no_registrasi) return; const u = get(r.no_registrasi); if (r.wpkey) u.key = r.wpkey; u.jenis = r.jenis || u.jenis; u.merk = r.merk_type || u.merk; if (+r.njab) u.njab = +r.njab;
    const t = parseISO(r.tgl_skpd); if (t && (!u.tetap || cmpT(t, u.tetap) >= 0)) { u.tetap = t; u.masaMulai = parseISO(r.masa_mulai); u.masaAkhir = parseISO(r.masa_akhir); u.pab = +r.pab || 0; }
    const mm = parseISO(r.masa_mulai) || parseISO(r.masa_akhir), pa = r.wpkey && anchor.get(r.wpkey);
    if (mm && r.wpkey && (!pa || (r.tgl_skpd || '') >= pa.tgl)) anchor.set(r.wpkey, { m: mm.m, d: mm.d, tgl: r.tgl_skpd || '' }); });
  V_pabRowsWP().forEach(r => { const reg = r.no_registrasi; if (!reg) return; const u = get(reg); if (!u.key) u.key = r.wpkey || ''; u.jenis = u.jenis || r.jenis || ''; u.merk = u.merk || [r.merk, r.type].filter(Boolean).join(' / ');
    const t = parseISO(r.tgl_tetap); if (t && (!u.tetap || cmpT(t, u.tetap) > 0)) { u.tetap = t; u.masaMulai = null; u.masaAkhir = null; u.pab = +r.pokok || 0; }
    const tr = parseISO(r.tgl_terima); if (tr) u.bayar.push({ tgl: tr, jumlah: +r.jumlah || 0 }); });
  const out = [];
  U.forEach(u => {
    if (!u.key || V_statusWPAB(u.key) === 'nonaktif') return;
    u.nama = V_namaKanonik(u.key) || (V_WPAB.m[u.key] && V_WPAB.m[u.key].perusahaan) || u.key;
    if (u.tetap) {
      const anc = anchor.get(u.key), mulai = u.masaMulai || (anc ? terdekat(u.tetap, anc) : u.tetap);
      u.mulaiBerikut = addMonths(mulai, 12); u.batas = addMonths(u.mulaiBerikut, -1); u.jatuhTempo = addDays(u.tetap, 30);
      u.lunas = u.bayar.some(b => cmpT(b.tgl, u.tetap) >= 0); u.pokok = u.pab || Math.round((u.njab || 0) * 0.002);
    }
    out.push(u);
  });
  return out;
}
/* penetapan harus 1 bulan sebelum masa pajak (masa pajak = 1 tahun sejak tanggal SKPD tahun lalu); bayar paling lambat 30 hari sejak penetapan */
function hitungMonAB(now, ofs) {
  now = now || hariIni();
  const awal = { y: now.y, m: now.m, d: 1 }, target = addMonths(awal, ofs || 0), akhirT = addMonths(target, 1);
  const r = { now, target, harusTetap: [], terlambat: [], belumPernah: [], jatuhTempo: [], menunggak: [] };
  unitPantauAB().forEach(u => {
    if (!u.tetap) { if (u.spopd) r.belumPernah.push(u); return; }
    if (cmpT(u.batas, target) >= 0 && cmpT(u.batas, akhirT) < 0) r.harusTetap.push(u); else if (cmpT(u.batas, awal) < 0) r.terlambat.push(u);
    if (!u.lunas) { const sisa = dayNum(u.jatuhTempo) - dayNum(now); (sisa >= 0 ? r.jatuhTempo : r.menunggak).push(Object.assign({ sisa }, u)); }
  });
  return r;
}
function grupPerUsaha(list) { const m = new Map(); list.forEach(u => { let g = m.get(u.key); if (!g) { g = { key: u.key, nama: u.nama, units: [] }; m.set(u.key, g); } g.units.push(u); }); return Array.from(m.values()); }
const unitRinci = us => `<details><summary style="cursor:pointer;font-size:11px">${fmt(us.length)} unit</summary><div style="font-size:11px;margin-top:4px;color:var(--muted)">${us.map(u => esc(u.reg) + ' · ' + esc([u.jenis, u.merk].filter(Boolean).join(' ') || '-')).join('<br>')}</div></details>`;
const namaLink = g => `<td class="drill" data-mon-key="${esc(g.key)}" style="cursor:pointer"><b>${esc(g.nama)}</b></td>`;
const tblMon = (heads, rows, kosong) => rows.length ? `<div class="vtablewrap" style="max-height:none"><table class="vtable"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<div class="notebox">${kosong}</div>`;
const minT = (us, f) => us.map(f).reduce((a, b) => (!a || (b && cmpT(b, a) < 0)) ? b : a, null);
function renderMonAB() {
  const host = document.getElementById('abmonwrap'); if (!host) return;
  const ofs = MON.abOfs || 0, now = hariIni(), d = hitungMonAB(now, ofs), sisaTxt = n => n === 0 ? 'hari ini' : 'H-' + n;
  const gHarus = grupPerUsaha(d.harusTetap).sort((a, b) => cmpT(minT(a.units, u => u.batas), minT(b.units, u => u.batas))), gTerl = grupPerUsaha(d.terlambat).sort((a, b) => cmpT(minT(b.units, u => u.batas), minT(a.units, u => u.batas)));
  const gJt = grupPerUsaha(d.jatuhTempo).sort((a, b) => cmpT(minT(a.units, u => u.jatuhTempo), minT(b.units, u => u.jatuhTempo))), gTg = grupPerUsaha(d.menunggak).sort((a, b) => cmpT(minT(a.units, u => u.jatuhTempo), minT(b.units, u => u.jatuhTempo)));
  const gBp = grupPerUsaha(d.belumPernah), sumPokok = us => us.reduce((s, u) => s + (u.pokok || 0), 0), dekat = d.jatuhTempo.filter(u => u.sisa <= 7);
  let opsi = ''; for (let i = 0; i < 7; i++) { const t = addMonths({ y: now.y, m: now.m, d: 1 }, i); opsi += `<option value="${i}" ${i === ofs ? 'selected' : ''}>${labelBln(t)}${i === 0 ? ' (bulan ini)' : ''}</option>`; }
  let h = `<div class="pagehead"><h2>Monitoring Alat Berat</h2><span class="sub">Per ${labelT(now)} · penetapan paling lambat 1 bulan sebelum masa pajak · bayar paling lambat 30 hari sejak penetapan</span></div>
   <div class="kpis">${V_kpi(fmt(gHarus.length), 'Harus ditetapkan ' + labelBln(d.target), fmt(d.harusTetap.length) + ' unit', 'a')}${V_kpi(fmt(gTerl.length), 'Terlambat ditetapkan', fmt(d.terlambat.length) + ' unit lewat batas', gTerl.length ? 'r' : 'g')}
   ${V_kpi(fmt(dekat.length), 'Jatuh tempo bayar ≤ 7 hari', fmt(grupPerUsaha(dekat).length) + ' perusahaan', dekat.length ? 'a' : 'g')}${V_kpi(fmt(gTg.length), 'Menunggak', fmt(d.menunggak.length) + ' unit · ' + V_rpS(sumPokok(d.menunggak)), gTg.length ? 'r' : 'g')}</div>`;
  h += `<div class="sec"><h3>🔔 Harus ditetapkan bulan <select id="mon_ab_bln" style="font:inherit;padding:3px 8px;border:1px solid var(--line);border-radius:8px">${opsi}</select></h3>
   <div class="d">Masa pajak berikutnya = 1 tahun sejak tanggal SKPD (atau masa pajak berakhir bila tercatat). Batas penetapan = 1 bulan sebelum masa pajak dimulai. Begitu SKPD baru diimpor, perusahaan hilang dari daftar ini.</div>
   ${tblMon(['Perusahaan', 'Unit', 'Masa pajak berikutnya', 'Batas penetapan', 'Status'], gHarus.map(g => { const b = minT(g.units, u => u.batas), m = minT(g.units, u => u.mulaiBerikut), n = dayNum(b) - dayNum(now); return `<tr>${namaLink(g)}<td>${unitRinci(g.units)}</td><td>${labelT(m)}</td><td>${labelT(b)}</td><td>${n < 0 ? tagS('late', 'lewat ' + (-n) + ' hari') : tagS('due', n === 0 ? 'hari ini' : n + ' hari lagi')}</td></tr>`; }), 'Tidak ada unit yang batas penetapannya jatuh di bulan ini.')}</div>`;
  h += `<div class="sec"><h3>⛔ Terlambat ditetapkan (${fmt(gTerl.length)})</h3><div class="d">Batas penetapan sudah lewat sebelum bulan ini dan belum ada SKPD baru.</div>
   ${tblMon(['Perusahaan', 'Unit', 'SKPD terakhir', 'Batas penetapan', 'Terlambat'], gTerl.map(g => { const b = minT(g.units, u => u.batas), t = minT(g.units, u => u.tetap); return `<tr>${namaLink(g)}<td>${unitRinci(g.units)}</td><td>${labelT(t)}</td><td>${labelT(b)}</td><td>${tagS('late', (dayNum(now) - dayNum(b)) + ' hari')}</td></tr>`; }), 'Tidak ada.')}</div>`;
  h += `<div class="sec"><h3>⏰ Jatuh tempo pembayaran (${fmt(gJt.length)})</h3><div class="d">SKPD yang belum dibayar dan belum lewat 30 hari sejak tanggal penetapan.</div>
   ${tblMon(['Perusahaan', 'Unit', 'Tanggal penetapan', 'Jatuh tempo', 'Sisa', 'Pajak terutang'], gJt.map(g => { const t = minT(g.units, u => u.tetap), j = minT(g.units, u => u.jatuhTempo), n = dayNum(j) - dayNum(now); return `<tr>${namaLink(g)}<td>${unitRinci(g.units)}</td><td>${labelT(t)}</td><td>${labelT(j)}</td><td>${tagS(n <= 7 ? 'late' : 'due', sisaTxt(n))}</td><td class="num">${V_rpS(sumPokok(g.units))}</td></tr>`; }), 'Tidak ada SKPD yang menunggu pembayaran.')}</div>`;
  h += `<div class="sec"><h3>⚠️ Menunggak (${fmt(gTg.length)})</h3><div class="d">SKPD yang sudah lewat 30 hari sejak penetapan dan belum ada pembayaran (dicocokkan lewat No Registrasi dengan data Realisasi PAB).</div>
   ${tblMon(['Perusahaan', 'Unit', 'Pajak terutang', 'Jatuh tempo', 'Menunggak sejak', 'Lama'], gTg.map(g => { const j = minT(g.units, u => u.jatuhTempo); return `<tr>${namaLink(g)}<td>${unitRinci(g.units)}</td><td class="num">${V_rpS(sumPokok(g.units))}</td><td>${labelT(j)}</td><td>${labelBln(j)}</td><td>${tagS('late', (dayNum(now) - dayNum(j)) + ' hari')}</td></tr>`; }), 'Tidak ada yang menunggak.')}</div>`;
  if (gBp.length) h += `<div class="sec"><h3>🆕 Belum pernah ditetapkan (${fmt(gBp.length)})</h3><div class="d">Sudah melapor SPOPD, tetapi belum ada SKPD untuk unitnya.</div>${tblMon(['Perusahaan', 'Unit', 'SPOPD terakhir'], gBp.map(g => `<tr>${namaLink(g)}<td>${unitRinci(g.units)}</td><td>${labelT(minT(g.units, u => u.spopd))}</td></tr>`), '')}</div>`;
  host.innerHTML = h;
  host.querySelector('#mon_ab_bln').onchange = e => { MON.abOfs = +e.target.value; renderMonAB(); };
  host.querySelectorAll('[data-mon-key]').forEach(td => td.onclick = () => { V_ABSel = td.dataset.monKey; switchView('ablist'); });
}

/* -- 7e. Monitoring Air Permukaan -- */
/* SKPD Jabatan = ditetapkan setelah tanggal 10 (tidak lapor tepat waktu) */
function hitungMonAP(tahun, now) {
  now = now || hariIni();
  const rows = V_apxRowsWP().filter(r => V_statusWPAP(r.wpkey) !== 'nonaktif'), bln = Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, total: 0, jabatan: 0 })), jab = [], tg = new Map(), tahunAda = new Set();
  rows.forEach(r => {
    const t = parseISO(r.tgl_tetap); if (!t) return; tahunAda.add(t.y);
    const nama = V_namaKanonik(r.wpkey) || r.perusahaanAsli;
    if (t.y === tahun) { const b = bln[t.m - 1]; b.total++; if (t.d > 10) { b.jabatan++; jab.push({ key: r.wpkey, nama, bulan: t.m, pemakaian: r.pemakaian || '', tetap: t, terima: parseISO(r.tgl_terima), jumlah: +r.jumlah || +r.tagihan || 0 }); } }
    if (!r.tgl_terima) {
      const due = V_tambahHariKerja(t.y, t.m, t.d, AP_HARI_BAYAR);
      if (cmpT(due, now) < 0) { let g = tg.get(r.wpkey); if (!g) { g = { key: r.wpkey, nama, item: [] }; tg.set(r.wpkey, g); } g.item.push({ pemakaian: r.pemakaian || '', tetap: t, due, jumlah: +r.jumlah || (+r.pokok || 0) + (+r.denda || 0) || +r.tagihan || 0 }); }
    }
  });
  return { bln, jab, menunggak: Array.from(tg.values()), tahunAda: Array.from(tahunAda).sort((a, b) => b - a) };
}
function renderMonAP() {
  const host = document.getElementById('apmonwrap'); if (!host) return;
  const now = hariIni(); if (!MON.apTahun) MON.apTahun = (typeof V_APYear !== 'undefined' && V_APYear) || now.y;
  let d = hitungMonAP(MON.apTahun, now); const tahunList = Array.from(new Set([now.y, MON.apTahun].concat(d.tahunAda))).sort((a, b) => b - a);
  const totJ = d.bln.reduce((s, b) => s + b.jabatan, 0), totAll = d.bln.reduce((s, b) => s + b.total, 0), bulanIni = (MON.apTahun === now.y ? d.bln[now.m - 1] : null);
  const jabF = MON.apBulan ? d.jab.filter(x => x.bulan === MON.apBulan) : d.jab, sumJ = a => a.reduce((s, x) => s + x.jumlah, 0);
  const gt = d.menunggak.map(g => Object.assign(g, { sejak: minT(g.item, i => i.due), total: sumJ(g.item) })).sort((a, b) => cmpT(a.sejak, b.sejak));
  let h = `<div class="pagehead"><h2>Monitoring Air Permukaan</h2><span class="sub">Per ${labelT(now)} · SKPD Jabatan = ditetapkan setelah tanggal 10 (tidak lapor tepat waktu)</span>
    <select id="mon_ap_thn" style="font:inherit;padding:5px 10px;border:1px solid var(--line);border-radius:8px;margin-left:auto">${tahunList.map(t => `<option ${t === MON.apTahun ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
   <div class="kpis">${V_kpi(fmt(totJ), 'SKPD Jabatan ' + MON.apTahun, totAll ? Math.round(totJ / totAll * 100) + '% dari ' + fmt(totAll) + ' ketetapan' : 'belum ada ketetapan', totJ ? 'a' : 'g')}
   ${V_kpi(bulanIni ? fmt(bulanIni.jabatan) : '-', 'SKPD Jabatan ' + NBLN[now.m], bulanIni ? 'dari ' + fmt(bulanIni.total) + ' ketetapan bulan ini' : 'pilih tahun berjalan', 'a')}
   ${V_kpi(fmt(gt.length), 'Perusahaan menunggak', V_rpS(gt.reduce((s, g) => s + g.total, 0)), gt.length ? 'r' : 'g')}</div>`;
  h += `<div class="sec"><h3>📈 Tren SKPD Jabatan per bulan ${MON.apTahun}</h3>${V_chart(d.bln.map(b => ({ nm: NBLN[b.bulan].slice(0, 3), v: b.jabatan, lab: b.jabatan + ' dari ' + b.total })))}</div>`;
  h += `<div class="sec"><h3>📋 Ditetapkan melalui SKPD Jabatan <select id="mon_ap_bln" style="font:inherit;padding:3px 8px;border:1px solid var(--line);border-radius:8px"><option value="0">Semua bulan</option>${NBLN.slice(1).map((n, i) => `<option value="${i + 1}" ${MON.apBulan === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select> (${fmt(jabF.length)})</h3>
   ${tblMon(['Perusahaan', 'Bulan tetap', 'Pemakaian', 'Tanggal tetap', 'Jumlah', 'Pembayaran'], jabF.sort((a, b) => cmpT(b.tetap, a.tetap)).map(x => `<tr><td><b>${esc(x.nama)}</b></td><td>${NBLN[x.bulan]}</td><td>${esc(x.pemakaian || '-')}</td><td>${labelT(x.tetap)}</td><td class="num">${V_rpS(x.jumlah)}</td><td>${x.terima ? tagS('ok', 'Dibayar ' + labelT(x.terima)) : tagS('late', 'Belum dibayar')}</td></tr>`), 'Tidak ada SKPD Jabatan pada periode ini.')}</div>`;
  h += `<div class="sec"><h3>⚠️ Menunggak (${fmt(gt.length)})</h3><div class="d">Ketetapan yang belum ada tanggal terima dan sudah lewat batas bayar 15 hari kerja sejak tanggal tetap (SKPD terbit).</div>
   ${tblMon(['Perusahaan', 'Menunggak sejak', 'Jumlah bulan', 'Total', 'Rincian'], gt.map(g => `<tr><td><b>${esc(g.nama)}</b></td><td>${labelBln(g.sejak)}</td><td class="num">${fmt(g.item.length)}</td><td class="num">${V_rpS(g.total)}</td><td><details><summary style="cursor:pointer;font-size:11px">lihat</summary><div style="font-size:11px;color:var(--muted);margin-top:4px">${g.item.sort((a, b) => cmpT(a.due, b.due)).map(i => esc(i.pemakaian || labelBln(i.tetap)) + ' · tetap ' + labelT(i.tetap) + ' · ' + V_rpS(i.jumlah)).join('<br>')}</div></details></td></tr>`), 'Tidak ada yang menunggak.')}</div>`;
  host.innerHTML = h;
  host.querySelector('#mon_ap_thn').onchange = e => { MON.apTahun = +e.target.value; MON.apBulan = 0; renderMonAP(); };
  host.querySelector('#mon_ap_bln').onchange = e => { MON.apBulan = +e.target.value; renderMonAP(); };
}
function pasangTabMon(mode, viewId, wrapId, label) {
  const tabs = document.getElementById(mode === 'ab' ? 'tabsAB' : 'tabsAP');
  if (tabs && !tabs.querySelector('[data-v="' + viewId + '"]')) { const b = document.createElement('button'); b.className = 'tab'; b.dataset.v = viewId; b.textContent = label; b.onclick = () => switchView(viewId); tabs.appendChild(b); }
  const main = document.querySelector('main');
  if (main && !document.getElementById(viewId)) {
    const sec = document.createElement('section'); sec.id = viewId; sec.className = 'view'; const page = document.createElement('div'); page.className = 'page'; const wrap = document.createElement('div'); wrap.className = 'wrap'; wrap.id = wrapId;
    page.appendChild(wrap); sec.appendChild(page); main.appendChild(sec);
  }
  if (typeof V_MODEVIEW !== 'undefined' && V_MODEVIEW[mode] && V_MODEVIEW[mode].indexOf(viewId) < 0) V_MODEVIEW[mode].push(viewId);
}
pasangTabMon('ab', 'abmon', 'abmonwrap', '🔔 Monitoring');
pasangTabMon('ap', 'apmon', 'apmonwrap', '🔔 Monitoring');
if (typeof switchView === 'function') {
  const _sv = switchView;
  switchView = function (v) {
    const r = _sv.apply(this, arguments);
    try { if (v === 'abmon') renderMonAB(); else if (v === 'apmon') renderMonAP(); } catch (e) { console.error('v110: gagal menampilkan Monitoring', e); }
    return r;
  };
}

/* ---------------------------------------------------------------------------
   8. v112: nama seragam di semua data, status WP, calon otomatis keluar, Data Unit Alat Berat
   --------------------------------------------------------------------------- */
const getUnitS = () => { try { return ROOT.V_UNIT_API && ROOT.V_UNIT_API.getS && ROOT.V_UNIT_API.getS(); } catch (e) { return null; } };

/* Ada data SPOPD / penetapan / realisasi untuk perusahaan ini? Kalau ya, ia sudah Wajib Pajak, bukan calon. */
let DK = { at: 0, set: new Set() };
ROOT.V_abAdaData = key => {
  if (Date.now() - DK.at > 1500) {
    const s = new Set();
    try { V_spopdRows().forEach(r => { if (r.perusahaan) s.add(r.perusahaan); }); V_penetapRowsWP().forEach(r => { if (r.wpkey) s.add(r.wpkey); }); V_pabRowsWP().forEach(r => { if (r.wpkey) s.add(r.wpkey); }); } catch (e) {}
    DK = { at: Date.now(), set: s };
  }
  return DK.set.has(key);
};
/* Badan usaha WP: dari kolom yang tercatat, kalau kosong dari menu Perusahaan */
ROOT.V_abBu = key => {
  const w = V_WPAB.m[key]; if (w && w.bu) return w.bu;
  const n = V_namaKanonik(key) || (w && w.perusahaan) || key, sr = cariSerupa(n); return (sr.c && sr.c.bu) || BUMEMO[coreKey(n)] || '';
};

/* kelompokkan entri yang sama: inti nama persis sama, atau pola awalan+kata pelengkap lazim (hanya bila pasangannya tunggal di kedua arah) */
function kelompokKembar(items) {
  const byCore = new Map(); items.forEach(it => { let a = byCore.get(it.core); if (!a) byCore.set(it.core, a = []); a.push(it.id); });
  const cores = Array.from(byCore.keys()), par = new Map(cores.map(c => [c, c])), find = c => { while (par.get(c) !== c) c = par.get(c); return c; };
  const ext = new Map(), pre = new Map(), tam = (m, k, v) => { let s = m.get(k); if (!s) m.set(k, s = new Set()); s.add(v); };
  for (let i = 0; i < cores.length; i++) for (let j = i + 1; j < cores.length; j++) {
    const a = cores[i], b = cores[j]; if (!tokenPrefixMirip(a, b)) continue;
    const [s, l] = a.split(' ').length < b.split(' ').length ? [a, b] : [b, a]; tam(ext, s, l); tam(pre, l, s);
  }
  ext.forEach((ls, s) => { if (ls.size === 1) { const l = Array.from(ls)[0]; if (pre.get(l).size === 1) par.set(find(l), find(s)); } });
  const out = new Map(); cores.forEach(c => { const r = find(c); let a = out.get(r); if (!a) out.set(r, a = []); byCore.get(c).forEach(id => a.push(id)); });
  return Array.from(out.values());
}
/* satu perusahaan = satu entri WP. Entri kembar (inti nama sama persis setelah PT/CV dibuang) digabung ke yang punya data. */
function gabungWPKembar(st, punyaData) {
  let n = 0;
  const grup = kelompokKembar(Object.keys(st.m).map(k => ({ id: k, core: coreKey((st.m[k] && st.m[k].perusahaan) || k) || coreKey(k) })).filter(x => x.core));
  grup.forEach(keys => {
    if (keys.length < 2) return;
    const skor = k => (punyaData(k) ? 100 : 0) + (st.m[k].verifikasi ? 5 : 0) + (((st.m[k].alamat || []).length) ? 1 : 0) + (/^(PT|CV|UD|PD)[ .]/.test(k) ? 0.5 : 0);
    keys.sort((a, b) => skor(b) - skor(a));
    const u = st.m[keys[0]];
    keys.slice(1).forEach(k => {
      const w = st.m[k];
      u.alamat = Array.from(new Set([].concat(u.alamat || [], w.alamat || []).filter(Boolean)));
      const seen = new Set((u.kontak || []).map(x => JSON.stringify(x))); u.kontak = (u.kontak || []).slice();
      (w.kontak || []).forEach(x => { const j = JSON.stringify(x); if (!seen.has(j)) { seen.add(j); u.kontak.push(x); } });
      if (w.terdaftar && (!u.terdaftar || w.terdaftar < u.terdaftar)) u.terdaftar = w.terdaftar;
      if (!u.bu && w.bu) u.bu = w.bu;
      if (!u.verifikasi && w.verifikasi) u.verifikasi = w.verifikasi; else if (u.verifikasi && w.verifikasi && w.verifikasi.terdaftarDB) u.verifikasi = Object.assign({}, u.verifikasi, { terdaftarDB: true });
      if (u.status === 'nonaktif' && w.status !== 'nonaktif' && (!u.verifikasi || u.verifikasi.alasan_nonaktif === 'menunggu_njab')) u.status = 'aktif';
      delete st.m[k]; n++;
    });
  });
  return n;
}
/* -- 8a. Rapikan semua data: nama tanpa PT/CV (badan usaha di kolomnya), kunci seragam, status, calon -- */
const RP = { sig: '', jalan: false };
function rapikanData(paksa) {
  if (RP.jalan) return null; RP.jalan = true;
  const hasil = { pot: 0, lap: 0, wp: 0, baris: 0, aktif: 0, calon: 0 };
  try {
    const sig = [POT.added.length, REPORTS.length, Object.keys(V_WPAB.m).length, Object.keys(V_WPAP.m).length, Object.keys(V_SPOPD.tx).length, Object.keys(V_PAB.tx).length, Object.keys(V_PENETAP.tx).length, Object.keys(V_APX.tx).length, (V_WPAB.calon || []).length, aliasN()].join(':');
    if (!paksa && RP.sig === sig) { RP.jalan = false; return null; }
    const memo = new Map(), pn = t => { let x = memo.get(t); if (!x) { x = pecahNama(t); memo.set(t, x); } return x; };
    const punya = t => { const x = pn(t || ''); return !!(x.bu && x.nama); };
    const admin = isAdm();
    /* Perusahaan tambahan (menu Perusahaan): Nama saja, badan usaha di kolomnya; duplikat persis dibuang */
    try {
      const baseCores = BASE.map(c => coreKey(c.n)), seen = new Set(baseCores), kept = []; let ubah = false;
      POT.added.forEach(a => {
        const x = pn(a.n || ''); let n = a.n, bu = a.bu || '';
        if (x.bu && x.nama) { n = x.nama; if (!bu) bu = BU_FIELD[x.bu] || ''; ubah = true; }
        const c = coreKey(n); if (c && seen.has(c)) { ubah = true; hasil.pot++; return; }
        if (c && c.indexOf(' ') > 0 && baseCores.filter(b => tokenPrefixMirip(c, b)).length === 1) { ubah = true; hasil.pot++; return; }   /* pola sama dengan satu perusahaan yang sudah ada */
        if (!bu && BUMEMO[c]) { bu = BUMEMO[c]; ubah = true; }
        if (c) seen.add(c); kept.push(n === a.n && bu === (a.bu || '') ? a : Object.assign({}, a, { n, bu }));
      });
      if (ubah) { hasil.pot += 0; POT.added = kept; if (admin || !ROOT.V_srvAktif) { savePot(); } buildCompanies(); KP_CACHE0(); }
    } catch (e) { console.error('v112: rapikan Perusahaan gagal', e); }
    /* Laporan Pendataan Lapangan */
    try {
      const ubah = [];
      REPORTS.forEach(r => { const x = pn(r.nama || ''); if (x.bu && x.nama) { r.nama = x.nama; ubah.push(r); } });
      if (ubah.length) { hasil.lap = ubah.length; saveReports(); RIDX = reportIndex(); if (admin) ubah.forEach(r => { try { if (typeof syncSaveReport === 'function') syncSaveReport(r); } catch (e) {} }); }
    } catch (e) { console.error('v112: rapikan laporan gagal', e); }
    /* Wajib Pajak Alat Berat & Air Permukaan */
    let wpSimpan = false;
    [V_WPAB, V_WPAP].forEach(st => Object.keys(st.m).forEach(k => {
      const w = st.m[k], x = pn(w.perusahaan || '');
      if (x.bu && x.nama) { w.perusahaan = x.nama; if (!w.bu) w.bu = BU_FIELD[x.bu] || ''; hasil.wp++; }
      if (st === V_WPAB && w.status === 'nonaktif' && w.verifikasi && w.verifikasi.alasan_nonaktif === 'menunggu_njab') {   /* status buatan sistem, bukan keputusan petugas */
        w.status = 'aktif'; const v = Object.assign({}, w.verifikasi); delete v.alasan_nonaktif; w.verifikasi = v; hasil.aktif++; wpSimpan = true;
      }
    }));
    /* entri WP kembar digabung (mis. 'PT MITRA X' dan 'MITRA X') */
    try {
      ROOT.V_V108_RESET_LK(); DK.at = 0;
      const nAB = gabungWPKembar(V_WPAB, k => ROOT.V_abAdaData(k));
      const kunciAP = new Set(V_apxRowsWP().map(r => r.wpkey)), nAP = gabungWPKembar(V_WPAP, k => kunciAP.has(k));
      if (nAB + nAP) { hasil.wp += nAB + nAP; wpSimpan = true; ROOT.V_V108_RESET_LK(); DK.at = 0; WC.sig = ''; }
    } catch (e) { console.error('v114: gabung WP kembar gagal', e); }
    /* baris SPOPD / realisasi / penetapan / air: nama asli tanpa PT/CV */
    const rapiRows = (rows, f) => rows.forEach(r => { const t = r[f]; if (t && punya(t)) { r[f] = pn(t).nama; hasil.baris++; } });
    rapiRows(_spopd0(), 'perusahaanAsli'); rapiRows(_pab0(), 'perusahaanAsli'); rapiRows(_penetap0(), 'perusahaan_asli'); rapiRows(V_apxRows(), 'perusahaanAsli');
    ROOT.V_V108_RESET_LK();
    /* kunci SPOPD & penetapan diseragamkan: satu perusahaan tidak lagi tercatat sebagai beberapa perusahaan */
    _spopd0().forEach(r => { const k = V_resolveKey(r.perusahaanAsli || r.perusahaan); if (k && r.perusahaan !== k) { r.perusahaan = k; hasil.baris++; } });
    _penetap0().forEach(r => { const k = V_resolveKey(r.perusahaan_asli || r.perusahaan_key); if (k && r.perusahaan_key !== k) { r.perusahaan_key = k; hasil.baris++; } });
    ROOT.V_V108_RESET_LK(); DK.at = 0; ROOT.V_V115_RESET_UNIT();
    /* Data Unit (Form Matriks) dan Pengajuan NJAB: nama tampilan */
    const S = getUnitS(); if (S && S.names) S.names.forEach((t, i) => { if (punya(t)) S.names[i] = pn(t).nama; });
    njabRows().rows.forEach(r => { if (r.nama && punya(r.nama)) r.nama = pn(r.nama).nama; });
    /* Calon yang sudah punya SPOPD / SKPD / realisasi = sudah Wajib Pajak: keluar dari calon */
    if (V_WPAB.calon && V_WPAB.calon.length) {
      const sisa = V_WPAB.calon.filter(c => { const k = V_resolveKey(c.perusahaan || ''); return !(V_WPAB.m[k] || wpKeyByCore(c.perusahaan || '') || ROOT.V_abAdaData(k)); });
      if (sisa.length !== V_WPAB.calon.length) { hasil.calon = V_WPAB.calon.length - sisa.length; V_WPAB.calon = sisa; wpSimpan = true; }
    }
    Object.keys(V_WPAB.m).forEach(k => { const v = V_WPAB.m[k].verifikasi; if (v && v.menggunakan === 'ya' && ROOT.V_abAdaData(k) && !v.jadiWP) { V_WPAB.m[k].verifikasi = Object.assign({}, v, { jadiWP: true }); hasil.calon++; wpSimpan = true; } });
    if (wpSimpan && admin) { try { V_saveWPAB(); } catch (e) {} }
    RP.sig = [POT.added.length, REPORTS.length, Object.keys(V_WPAB.m).length, Object.keys(V_WPAP.m).length, Object.keys(V_SPOPD.tx).length, Object.keys(V_PAB.tx).length, Object.keys(V_PENETAP.tx).length, Object.keys(V_APX.tx).length, (V_WPAB.calon || []).length, aliasN()].join(':');
    if (hasil.pot + hasil.lap + hasil.wp + hasil.baris + hasil.aktif + hasil.calon) segarkanAB();
  } catch (e) { console.error('v112: rapikan data gagal', e); }
  RP.jalan = false; return hasil;
}
function KP_CACHE0() { CI.ref = null; WC.sig = ''; PU_CACHE.sig = ''; NJ_CACHE.sig = ''; }

/* -- 8b. Data Unit > tab Alat berat: semua unit yang sudah terdata (No. Registrasi, jenis, merk, tipe, tahun, lokasi) -- */
const kosongFisik = t => { const x = String(t || '').trim(); return !x || x === '0' || x === '-'; };
function bangunRegister() {
  const S = getUnitS(), R = new Map(), get = reg => { let r = R.get(reg); if (!r) { r = { reg, jenis: '', merk: '', tipe: '', tahun: '', lokasi: '', key: '', nama: '', rangka: '', mesin: '', sumber: new Set() }; R.set(reg, r); } return r; };
  V_spopdRows().forEach(x => { if (!x.no_registrasi) return; const r = get(x.no_registrasi); r.key = r.key || x.perusahaan || ''; r.jenis = r.jenis || x.jenis || ''; r.merk = r.merk || x.merek || ''; r.tipe = r.tipe || x.type || ''; r.tahun = r.tahun || x.tahun_buat || ''; r.lokasi = r.lokasi || x.alamat || ''; r.rangka = r.rangka || x.no_rangka || ''; r.mesin = r.mesin || x.no_mesin || ''; r.sumber.add('SPOPD'); });
  V_penetapRowsWP().forEach(x => { if (!x.no_registrasi) return; const r = get(x.no_registrasi); r.key = x.wpkey || r.key; r.jenis = r.jenis || x.jenis || ''; const mt = String(x.merk_type || '').split('/').map(t => t.trim()); r.merk = r.merk || mt[0] || ''; r.tipe = r.tipe || mt.slice(1).join(' / '); r.tahun = r.tahun || x.tahun || ''; r.rangka = r.rangka || x.no_rangka || ''; r.mesin = r.mesin || x.no_mesin || ''; r.sumber.add('SKPD'); });
  V_pabRowsWP().forEach(x => { if (!x.no_registrasi) return; const r = get(x.no_registrasi); r.key = r.key || x.wpkey || ''; r.jenis = r.jenis || x.jenis || ''; r.merk = r.merk || x.merk || ''; r.tipe = r.tipe || x.type || ''; r.tahun = r.tahun || x.tahun_buat || ''; r.lokasi = r.lokasi || x.alamat || ''; r.rangka = r.rangka || x.no_rangka || ''; r.mesin = r.mesin || x.no_mesin || ''; r.sumber.add('Realisasi'); });
  const fis = new Map(); R.forEach(r => { if (!kosongFisik(r.rangka)) fis.set('R|' + r.rangka.toUpperCase(), r); if (!kosongFisik(r.mesin)) fis.set('M|' + r.mesin.toUpperCase(), r); });
  const rows = []; let nFM = 0;
  R.forEach(r => { r.nama = V_namaKanonik(r.key) || (V_WPAB.m[r.key] && V_WPAB.m[r.key].perusahaan) || r.key || '(perusahaan belum diketahui, SPOPD belum diimpor)'; });
  /* v126: SATU UNIT = SATU STATUS.
     SPOPD, SKPD, dan Realisasi = status SPOPD (SKPD/realisasi seharusnya sudah punya SPOPD).
     Data pendataan (Form Matriks / Data Wajib Pajak dari Pendataan Lapangan) dan Pengajuan NJAB ditempelkan ke unit yang sama:
     no. rangka / no. mesin sama, atau perusahaan + jenis + merk + tipe (+ tahun kalau ada di dua sisi) sama, satu-satu menurut jumlah.
     Urutan prioritas: SPOPD > Menunggu NJAB > Hasil Pendataan. Unit yang sudah SPOPD otomatis hilang dari Hasil Pendataan / Menunggu NJAB. */
  const up = t => String(t || '').toUpperCase();
  const adaFis = v => { const t = String(v === null || v === undefined ? '' : v).trim(); return !kosongFisik(t) && t.length >= 4 && !/^(N ?\/ ?A|TIDAK ADA|BELUM ADA|NIHIL|TANPA)$/i.test(t); };
  const LP = 'Form Matriks / Data WP', LN = 'Pengajuan NJAB';
  const units = [], byFis = new Map(), byCo = new Map();
  const daftar = u => {
    units.push(u);
    if (adaFis(u.rangka)) { const k = 'R|' + up(u.rangka); if (!byFis.has(k)) byFis.set(k, u); }
    if (adaFis(u.mesin)) { const k = 'M|' + up(u.mesin); if (!byFis.has(k)) byFis.set(k, u); }
    const c = coreOf(u.nama); let a = byCo.get(c); if (!a) byCo.set(c, a = []); a.push(u);
  };
  R.forEach(r => { r.status = ST_SP; daftar(r); });
  const jenisSama = (a, b) => { a = nkA(a); b = nkA(b); return !!a && !!b && (a === b || (a.length >= 4 && b.length >= 4 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0))); };
  const attrSkor = (u, c) => {
    if (!jenisSama(u.jenis, c.jenis)) return 0;
    const ug = nkA(u.merk) + nkA(u.tipe), cg = nkA(c.merk) + nkA(c.tipe);
    if (!ug || !cg || ug !== cg) return 0;
    const ut = +u.tahun || 0, ct = +c.tahun || 0;
    if (ut && ct && ut !== ct) return 0;
    return ut && ct ? 2 : 1;
  };
  const cari = (c, boleh) => {
    let u = null;
    if (adaFis(c.rangka)) u = byFis.get('R|' + up(c.rangka));
    if (!u && adaFis(c.mesin)) u = byFis.get('M|' + up(c.mesin));
    if (u) return { u, fisik: true };
    let best = null, bs = 0;
    (byCo.get(coreOf(c.nama)) || []).forEach(v => { if (v.sumber.has(c.lbl) || !boleh(v)) return; const sk = attrSkor(v, c); if (sk > bs) { best = v; bs = sk; } });
    return best ? { u: best, fisik: false } : null;
  };
  const tempel = (u, c) => {
    u.sumber.add(c.lbl);
    ['jenis', 'merk', 'tipe', 'tahun', 'rangka', 'mesin'].forEach(f => { if (!u[f] && c[f]) u[f] = c[f]; });
    if (c.lokasi && (!u.lokasi || c.lbl === LP)) u.lokasi = c.lokasi;
    if ((!u.reg || u.reg === '-') && c.reg) u.reg = c.reg;
  };
  const baru = (c, status) => ({ reg: c.reg || '-', jenis: c.jenis || '', merk: c.merk || '', tipe: c.tipe || '', tahun: c.tahun || '', lokasi: c.lokasi || '', key: '', nama: c.nama, rangka: c.rangka || '', mesin: c.mesin || '', sumber: new Set([c.lbl]), status, asal: c.asal || '' });
  let nDobel = 0, nDobelN = 0, nNJTanpaNama = 0;
  const recP = [], recN = [];
  if (S) ['ab', 'dt'].forEach(t => (S[t] || []).forEach(x => {
    const nama = V_namaBersih(S.names[x.ni]) || S.names[x.ni];
    recP.push({ lbl: LP, asal: t, nama, jenis: x.ja || '', merk: x.mk || '', tipe: x.ty || '', tahun: x.th || '', rangka: x.rk || '', mesin: x.ms || '', lokasi: x.wo || '',
      reg: REGMAP['R|' + up(x.rk || '')] || REGMAP['M|' + up(x.ms || '')] || '' });
  }));
  try {
    const idxPG = pgIdx();
    njabRows().rows.forEach(r => {
      if (!r.nama) { nNJTanpaNama++; return; } const f = r.f || {};
      let merk = f.merk || '', tipe = f.type || '';
      if (!merk && !tipe && f.merkType) { const mt = String(f.merkType).split('/'); merk = mt[0].trim(); tipe = mt.slice(1).join(' / ').trim(); }
      recN.push({ lbl: LN, asal: 'ab', nama: V_namaBersih(r.nama) || r.nama, jenis: f.jenis || '', merk, tipe, tahun: f.tahun || '', rangka: f.rangka || '', mesin: f.mesin || '', lokasi: '', reg: f.noReg || '', belum: cocokNJAB(idxPG, f) === null });
    });
  } catch (e) { console.error('v126: Pengajuan NJAB tidak terbaca untuk Data Unit', e); }
  /* 1) pendataan -> unit yang sudah SPOPD */
  const sisaP = [], sisaN = [];
  recP.forEach(c => {
    const m = cari(c, v => v.status === ST_SP);
    if (!m) return sisaP.push(c);
    if (m.u.sumber.has(LP)) { nDobel++; return; }
    tempel(m.u, c);
  });
  /* 2) pengajuan NJAB -> unit yang sudah SPOPD (tetap SPOPD) */
  recN.forEach(c => {
    const m = cari(c, v => v.status === ST_SP);
    if (!m) return sisaN.push(c);
    if (m.u.sumber.has(LN)) { nDobel++; nDobelN++; return; }
    tempel(m.u, c); c.unit = m.u;
  });
  /* 3) sisa pendataan = unit sendiri (Hasil Pendataan) */
  sisaP.forEach(c => {
    const m = cari(c, () => false);
    if (m && m.u.sumber.has(LP)) { nDobel++; return; }
    daftar(baru(c, ST_HP));
  });
  /* 4) sisa pengajuan NJAB: menempel ke unit hasil pendataan yang sama (jadi Menunggu NJAB), atau unit baru */
  sisaN.forEach(c => {
    const m = cari(c, v => v.status !== ST_SP);
    if (m) {
      if (m.u.sumber.has(LN) || m.u.status === ST_SP) { nDobel++; nDobelN++; return; }
      tempel(m.u, c); c.unit = m.u; if (c.belum) m.u.status = ST_NJ; return;
    }
    const nu = baru(c, c.belum ? ST_NJ : ST_HP); c.unit = nu; daftar(nu);
  });
  units.forEach(u => {
    u.kat = kategoriUnit(u.jenis, u.asal);
    /* v127: unit milik WP yang dicatat NON-AKTIF di Database WP Alat Berat -> digolongkan non-aktif (tabel terpisah) */
    const wk = u.key || wpKeyByCore(u.nama) || V_resolveKey(u.nama);
    u.nonaktif = u.kat === 'ab' && !!(wk && V_WPAB.m[wk] && V_statusWPAB(wk) === 'nonaktif');
    nFM += (u.status === ST_SP ? 0 : 1); rows.push(u);
  });
  /* rekonsiliasi Pengajuan NJAB: setiap baris pengajuan masuk tepat satu golongan */
  const rekapN = { total: recN.length + nNJTanpaNama, nj: 0, sp: 0, lengkap: 0, dt: 0, nonaktif: 0, dobel: nDobelN, tanpaNama: nNJTanpaNama };
  recN.forEach(c => { const u = c.unit; if (!u) return; if (u.status === ST_SP) rekapN.sp++; else if (u.kat === 'dt') rekapN.dt++; else if (u.nonaktif) rekapN.nonaktif++; else if (u.status === ST_NJ) rekapN.nj++; else rekapN.lengkap++; });
  rows.sort((a, b) => String(a.nama).localeCompare(String(b.nama)) || String(a.reg).localeCompare(String(b.reg)));
  let nAnomali = 0; R.forEach(r => { if (r.sumber.size === 1 && r.sumber.has('Realisasi')) nAnomali++; });
  /* baris di data Penetapan/SPOPD yang isi kolom registrasinya bukan nomor registrasi: diabaikan, tapi sumbernya dicatat */
  const aneh = new Map(), anehRows = []; [Object.values(V_PENETAP.tx).map(r => ['Penetapan', r]), Object.values(V_SPOPD.tx).map(r => ['SPOPD', r])].forEach(l => l.forEach(([j, r]) => { if (!regAneh(r.no_registrasi)) return; const k = j + ' · ' + (r.src_file || 'berkas ?') + ' › sheet ' + (r.src_sheet || '?'); aneh.set(k, (aneh.get(k) || 0) + 1); anehRows.push({ asal: k, reg: r.no_registrasi, jenis: r.jenis || '', merk: r.merk_type || [r.merek, r.type].filter(Boolean).join(' / '), tahun: r.tahun || r.tahun_buat || '' }); }));
  return { rows, semua: rows, cnt: hitungStatus(rows), rekapN, nDobel, nObjek: R.size, nFM, nAnomali, aneh: Array.from(aneh, ([k, n]) => k + ' (' + n + ' baris)'), anehRows, nAneh: Array.from(aneh.values()).reduce((s, x) => s + x, 0) };
}
const ST_HP = 'Hasil Pendataan', ST_NJ = 'Menunggu NJAB', ST_SP = 'SPOPD';
const ST_WARNA = { [ST_HP]: '#2563EB', [ST_NJ]: '#C98512', [ST_SP]: '#0B9160' };
/* alat berat dan dump truck TIDAK digabung: jenis dump truck -> Dump Truck; hanya heavy dump truck yang masuk Alat Berat */
function kategoriUnit(jenis, asal) {
  const t = nkU(jenis);
  const heavy = /HEAVY|(^| )HDT( |$)|(^| )HD( |$)/.test(t);
  if (asal === 'dt') return heavy ? 'ab' : 'dt';
  const dump = /(^| )DUMP( |$)|DUMP ?TRUCK|(^| )DT( |$)|(^| )HDT( |$)/.test(t);
  return dump && !heavy ? 'dt' : 'ab';
}
ROOT.V_kategoriUnit = kategoriUnit;
function hitungStatus(rows) {
  const o = { ab: { [ST_HP]: 0, [ST_NJ]: 0, [ST_SP]: 0 }, dt: { [ST_HP]: 0, [ST_NJ]: 0, [ST_SP]: 0 } };
  rows.forEach(r => { o[r.kat || 'ab'][r.status]++; });
  return o;
}
let UREG = { sig: '', at: 0, d: null };
function unitRegister() {
  const S = getUnitS(), N = njabRows();
  const sig = [Object.keys(V_SPOPD.tx).length, Object.keys(V_PENETAP.tx).length, Object.keys(V_PAB.tx).length, N.rows.length, N.imp, PG.ver, S ? S.ab.length + ':' + S.dt.length + ':' + (S.imp || 0) : 0].join('|');
  if (UREG.d && UREG.sig === sig && Date.now() - UREG.at < 1500) return UREG.d;
  const d = bangunRegister(); UREG = { sig, at: Date.now(), d }; return d;
}
ROOT.V_V126_RESET_REG = () => { UREG.at = 0; UREG.d = null; };
ROOT.V_unitRegister = unitRegister;
/* daftar unit satu kategori ('ab' atau 'dt'); setiap unit tepat satu baris dengan tepat satu status */
function unitTerdataAB(kat) {
  const d = unitRegister(); kat = kat || 'ab';
  return Object.assign({}, d, { rows: d.semua.filter(r => r.kat === kat) });
}
let UNST = '';
function tampilUnitAB(kat) {
  kat = kat || 'ab';
  const tbl = document.getElementById('un_table'); if (!tbl) return;
  const d = unitTerdataAB(kat), q = ((document.getElementById('un_q') || {}).value || '').trim().toUpperCase();
  const aktifAll = d.rows.filter(r => !r.nonaktif), nonAll = d.rows.filter(r => r.nonaktif);
  const cn = hitungStatus(aktifAll)[kat];
  const saring = L => { if (UNST) L = L.filter(r => r.status === UNST); if (q) L = L.filter(r => [r.reg, r.jenis, r.merk, r.tipe, r.tahun, r.lokasi, r.nama, r.status, Array.from(r.sumber).join(' ')].join(' ').toUpperCase().indexOf(q) >= 0); return L; };
  let list = saring(aktifAll);
  const total = list.length; list = list.slice(0, 800);
  const th = t => `<th>${t}</th>`, nama = kat === 'dt' ? 'dump truck' : 'alat berat';
  const kepala = `<thead><tr>${['Status', 'No. Registrasi', 'Jenis', 'Merk', 'Tipe', 'Tahun', 'Lokasi', 'Perusahaan', 'Sumber'].map(th).join('')}</tr></thead>`;
  const baris = r => `<tr><td><span class="un-tag" style="background:${ST_WARNA[r.status]}">${esc(r.status)}</span></td><td><b>${esc(r.reg)}</b></td><td>${esc(r.jenis || '-')}</td><td>${esc(r.merk || '-')}</td><td>${esc(r.tipe || '-')}</td><td class="num">${esc(r.tahun || '-')}</td><td style="font-size:11px">${esc(r.lokasi || '-')}</td><td>${esc(r.nama)}</td><td style="font-size:11px">${esc(Array.from(r.sumber).join(' + '))}</td></tr>`;
  tbl.innerHTML = kepala + '<tbody>' + (list.length ? list.map(baris).join('')
      : `<tr><td colspan="9" style="padding:18px;color:var(--muted)">Belum ada unit ${nama}${UNST ? ' berstatus ' + esc(UNST) : ''}. Unit muncul dari SPOPD, SKPD/penetapan, Realisasi PAB, Pengajuan NJAB, dan data yang disampaikan wajib pajak (Form Matriks atau Data Wajib Pajak di Pendataan Lapangan).</td></tr>`) + '</tbody>';
  const cnt = document.getElementById('un_count');
  if (cnt) cnt.textContent = (total > 800 ? `Menampilkan 800 dari ${fmt(total)} baris. Persempit dengan pencarian.` : fmt(total) + ' baris') + ` · ${fmt(aktifAll.length)} unit ${nama} milik WP aktif, tiap unit satu status` + (nonAll.length ? ` · ${fmt(nonAll.length)} unit milik WP non-aktif (tabel di bawah)` : '') + (d.nDobel ? ` · ${fmt(d.nDobel)} baris dobel digabung` : '') + (kat === 'ab' && d.nAnomali ? ` · ⚠️ ${fmt(d.nAnomali)} unit hanya ada di Realisasi (tidak ada SPOPD/SKPD), periksa datanya` : '') + (kat === 'ab' && d.nAneh ? ` · ⚠️ ${fmt(d.nAneh)} baris di data yang diimpor isi kolom registrasinya bukan nomor registrasi (mis. nama perusahaan atau angka urut), diabaikan. Asal: ${d.aneh.join('; ')}` : '');
  let sb = document.getElementById('un_stat');
  if (!sb && cnt) {
    sb = document.createElement('div'); sb.id = 'un_stat'; sb.style.cssText = 'margin:6px 0 8px'; cnt.parentNode.insertBefore(sb, cnt);
    sb.addEventListener('click', e => { const b = e.target.closest('button[data-st]'); if (!b) return; UNST = b.dataset.st; const t = document.querySelector('#un_tabs button.pri'); if (t && (t.dataset.t === 'ab' || t.dataset.t === 'dt')) tampilUnitAB(t.dataset.t); });
  }
  if (sb) {
    const chip = (st, lbl, n) => `<button type="button" data-st="${st}" class="fbtn ${UNST === st ? 'pri' : 'sec'}" style="padding:6px 11px;font-size:11.5px;margin:0 6px 6px 0">${lbl} (${fmt(n)})</button>`;
    const rn = d.rekapN, bagian = [];
    if (rn && rn.total) {
      [[rn.nj, 'Menunggu NJAB'], [rn.sp, 'sudah SPOPD'], [rn.lengkap, 'NJAB sudah ada di Pergub (jadi Hasil Pendataan)'], [rn.dt, 'dump truck (tab Dump truck)'], [rn.nonaktif, 'milik WP non-aktif'], [rn.dobel, 'dobel digabung'], [rn.tanpaNama, 'tanpa nama perusahaan']].forEach(([n, t]) => { if (n) bagian.push(`<b>${fmt(n)}</b> ${t}`); });
    }
    sb.innerHTML = chip('', 'Semua', aktifAll.length) + chip(ST_HP, ST_HP, cn[ST_HP]) + chip(ST_NJ, ST_NJ, cn[ST_NJ]) + chip(ST_SP, ST_SP, cn[ST_SP]) +
      `<div class="un-mini" style="font-size:10.5px;color:var(--muted)">Satu unit satu status (dicek dari jenis, merk, tipe, tahun, no. rangka/mesin): <b>SPOPD</b> (sudah ada SPOPD/SKPD/realisasi) › <b>Menunggu NJAB</b> (diajukan NJAB, belum ada di Pergub) › <b>Hasil Pendataan</b>. Yang sudah SPOPD otomatis hilang dari dua status lainnya. Unit milik WP yang dicatat non-aktif dipisah ke tabel sendiri.</div>` +
      (bagian.length ? `<div class="un-mini" style="font-size:10.5px;color:var(--muted);margin-top:3px">Pengajuan NJAB <b>${fmt(rn.total)}</b> unit = ${bagian.join(' + ')}</div>` : '');
  }
  /* tabel terpisah: unit milik WP non-aktif (alat berat) */
  let box = document.getElementById('un_nonaktif'); const wrap = tbl.parentNode;
  if (!box && wrap && wrap.parentNode) { box = document.createElement('div'); box.id = 'un_nonaktif'; wrap.parentNode.insertBefore(box, wrap.nextSibling); }
  if (box) {
    const ln = saring(nonAll);
    box.innerHTML = nonAll.length ? `<h4 style="margin:14px 0 6px;font-size:13px">🚫 Unit milik Wajib Pajak non-aktif (${fmt(nonAll.length)})</h4><div class="un-mini" style="font-size:10.5px;color:var(--muted);margin-bottom:6px">Wajib Pajak ini dicatat non-aktif di Database WP Alat Berat, jadi unitnya tidak dihitung di tabel utama. Status unit tetap ditampilkan.</div><div class="dbtablewrap"><table class="dbtable">${kepala}<tbody>${ln.length ? ln.slice(0, 400).map(baris).join('') : '<tr><td colspan="9" style="padding:14px;color:var(--muted)">Tidak ada yang cocok dengan filter/pencarian.</td></tr>'}</tbody></table></div>` : '';
  }
  tandaiTabUnit(d);
}
/* v128: ekspor SEMUA Data Unit (alat berat + dump truck) ke satu file Excel, satu sheet per status */
function eksporUnitPerStatus() {
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel belum termuat. Periksa koneksi internet lalu coba lagi.'); return; }
  const d = unitRegister(), semua = d.semua;
  if (!semua.length) { alert('Belum ada unit untuk diekspor.'); return; }
  const kepala = ['Status', 'Kategori', 'WP non-aktif', 'No. Registrasi', 'Jenis', 'Merk', 'Tipe', 'Tahun', 'No. Rangka', 'No. Mesin', 'Lokasi', 'Perusahaan', 'Sumber'];
  const baris = u => [u.status, u.kat === 'dt' ? 'Dump Truck' : 'Alat Berat', u.nonaktif ? 'Ya' : '', u.reg === '-' ? '' : u.reg, u.jenis || '', u.merk || '', u.tipe || '', u.tahun || '', u.rangka || '', u.mesin || '', u.lokasi || '', u.nama || '', Array.from(u.sumber).join(' + ')];
  const urut = (a, b) => String(a.nama).localeCompare(String(b.nama)) || String(a.reg).localeCompare(String(b.reg));
  const wb = XLSX.utils.book_new();
  const tambah = (nama, list) => {
    const ws = XLSX.utils.aoa_to_sheet([kepala].concat(list.slice().sort(urut).map(baris)));
    ws['!cols'] = kepala.map((h, i) => ({ wch: [16, 11, 10, 15, 18, 14, 16, 7, 18, 18, 22, 34, 34][i] }));
    XLSX.utils.book_append_sheet(wb, ws, nama.slice(0, 31));
  };
  const ringkas = [['Ekspor Data Unit per status -- SIPOTDA'], ['Tanggal ekspor', new Date().toISOString().slice(0, 10)], [],
    ['Kategori', 'Golongan', 'Jumlah unit']];
  const gol = [['ab', 'Alat Berat'], ['dt', 'Dump Truck']];
  const sheets = [];
  gol.forEach(([k, kn]) => {
    const isi = semua.filter(u => u.kat === k), aktif = isi.filter(u => !u.nonaktif), non = isi.filter(u => u.nonaktif);
    [ST_HP, ST_NJ, ST_SP].forEach(st => { const l = aktif.filter(u => u.status === st); ringkas.push([kn, st + ' (WP aktif)', l.length]); sheets.push([(k === 'ab' ? 'AB ' : 'DT ') + st, l]); });
    if (non.length) { ringkas.push([kn, 'Milik WP non-aktif', non.length]); sheets.push([(k === 'ab' ? 'AB ' : 'DT ') + 'Non-aktif', non]); }
    ringkas.push([kn, 'Total', isi.length]);
  });
  const rn = d.rekapN;
  if (rn && rn.total) {
    ringkas.push([], ['Rincian Pengajuan NJAB', 'Golongan', 'Jumlah baris'], ['', 'Total baris pengajuan', rn.total], ['', 'Menunggu NJAB', rn.nj], ['', 'Sudah SPOPD', rn.sp], ['', 'NJAB sudah ada di Pergub (Hasil Pendataan)', rn.lengkap],
      ['', 'Dump truck', rn.dt], ['', 'Milik WP non-aktif', rn.nonaktif], ['', 'Dobel digabung', rn.dobel], ['', 'Tanpa nama perusahaan', rn.tanpaNama]);
  }
  ringkas.push([], ['Catatan', 'Satu unit satu status (SPOPD > Menunggu NJAB > Hasil Pendataan), dicocokkan lewat jenis, merk, tipe, tahun, no. rangka/mesin.']);
  const w0 = XLSX.utils.aoa_to_sheet(ringkas); w0['!cols'] = [{ wch: 26 }, { wch: 44 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, w0, 'Ringkasan');
  tambah('Semua unit', semua);
  sheets.forEach(([n, l]) => tambah(n, l));
  XLSX.writeFile(wb, 'sipotda_data_unit_per_status_' + new Date().toISOString().slice(0, 10) + '.xlsx');
  toast(`📊 ${fmt(semua.length)} unit diekspor, ${fmt(sheets.length)} sheet per status.`);
}
{ const bt = document.getElementById('un_exp_st'); if (bt) bt.onclick = () => { try { eksporUnitPerStatus(); } catch (e) { console.error('v128: ekspor per status gagal', e); alert('Ekspor gagal: ' + e.message); } }; }
function tandaiTabUnit(d) {
  d = d || unitRegister();
  const n = k => d.semua.filter(r => r.kat === k).length;
  const ab = document.querySelector('#un_tabs button[data-t="ab"]'), dt = document.querySelector('#un_tabs button[data-t="dt"]');
  if (ab) ab.textContent = 'Alat berat (' + fmt(n('ab')) + ')';
  if (dt) dt.textContent = 'Dump truck (' + fmt(n('dt')) + ')';
}
function pasangUnitAB() {
  const tbl = document.getElementById('un_table'); if (!tbl || tbl._v112) return; tbl._v112 = true;
  let sibuk = false;
  const cek = () => {
    if (sibuk) return;
    const b = document.querySelector('#un_tabs button.pri'), t = b && b.dataset.t;
    if (t !== 'ab' && t !== 'dt') {
      const bx = document.getElementById('un_aneh'); if (bx) bx.innerHTML = '';
      const sb = document.getElementById('un_stat'); if (sb) sb.innerHTML = '';
      const nb = document.getElementById('un_nonaktif'); if (nb) nb.innerHTML = '';
      return;
    }
    sibuk = true; try { tampilUnitAB(t); } catch (e) { console.error('v126: gagal menampilkan daftar unit', e); } setTimeout(() => { sibuk = false; }, 0);
  };
  new MutationObserver(cek).observe(tbl, { childList: true });
  const tabs = document.getElementById('un_tabs'); if (tabs) tabs.addEventListener('click', () => setTimeout(cek, 0));
  ROOT.V_V112_TAMPIL_AB = cek; cek();
}

/* -- 8c. Impor Form Matriks (Data Unit) -> menu Perusahaan dan Alat Berat --
   v125: Data Unit TIDAK lagi membuat laporan di Pendataan Lapangan. Tautan hanya satu arah:
   Pendataan Lapangan -> Data Unit. Laporan placeholder "Otomatis (Form Matriks)" buatan versi lama dibuang. */
/* laporan yang BUKAN dari form Pendataan Lapangan: penanda otomatis (Form Matriks, Pengajuan NJAB), atau (kalau penanda hilang
   di server) petugas + uraian placeholder dan tidak ada isian lain sama sekali */
function laporanDariDataUnit(r) {
  if (r.otomatis) return true;
  return /^Otomatis \((Form Matriks|Pengajuan NJAB)\)$/i.test(String(r.petugas || '').trim())
    && /^Dibuat otomatis dari (Data Unit|Pengajuan NJAB)/i.test(String(r.kondisi || '').trim())
    && !String(r.alamat || '').trim() && !String(r.kecamatan || '').trim() && !String(r.pj || '').trim() && !String(r.cp || '').trim()
    && !r.izin_sda && !r.izin_iup && !r.izin_lain;
}
let _lepasSibuk = false;
async function lepasLaporanDariDataUnit() {
  if (_lepasSibuk) return 0;
  const buang = REPORTS.filter(laporanDariDataUnit);
  if (!buang.length) return 0;
  _lepasSibuk = true;
  try {
    /* disembunyikan dari daftar untuk siapa pun yang membuka; penghapusan di server hanya oleh admin */
    const id = new Set(buang.map(r => r.id)); REPORTS = REPORTS.filter(r => !id.has(r.id)); saveReports(); RIDX = reportIndex();
    try { refreshAll(); } catch (e) {}
    if (!isAdm()) return buang.length;
    let gagal = 0;
    for (const r of buang) {
      try { if (typeof syncDeleteReport === 'function') await syncDeleteReport(r.id); } catch (e) {}
      if (typeof V_srvAktif === 'function' && V_srvAktif()) {
        try { const res = await fetch(V_sbUrl('/rest/v1/rpc/laporan_hapus'), { method: 'POST', headers: V_sbHead(), body: JSON.stringify({ p_id: r.id }) }); if (!res.ok) { gagal++; console.error('v125: laporan_hapus gagal', r.id, await res.text()); } }
        catch (e) { gagal++; console.error('v125: laporan_hapus error', r.id, e); }
      }
    }
    toast(gagal ? `⚠️ ${fmt(buang.length)} laporan otomatis (bukan dari Pendataan Lapangan) dibuang di layar, tapi ${fmt(gagal)} gagal dihapus di server (akan muncul lagi saat dibuka ulang). Cek Console.` : `🧹 ${fmt(buang.length)} laporan otomatis (bukan dari Pendataan Lapangan) dibuang.`);
  } finally { _lepasSibuk = false; }
  return buang.length;
}
ROOT.V_lepasLaporanDataUnit = lepasLaporanDariDataUnit;
/* jalan sendiri, tidak ikut rantai rapikanData/sinkronFormMatriks supaya tidak terhambat error di sana */
setInterval(() => { lepasLaporanDariDataUnit().catch(e => console.error('v125: lepas laporan Data Unit gagal', e)); }, 3000);
function sinkronFormMatriks(paksa) {
  if (!isAdm()) return null;
  lepasLaporanDariDataUnit().catch(e => console.error('v125: lepas laporan Data Unit gagal', e));
  const S = getUnitS(); if (!S || !S.ab || !S.ab.length) return null;
  const sig = S.imp + ':' + S.ab.length + ':' + Object.keys(V_WPAB.m).length + ':' + COMPANIES.length;
  if (!paksa && sinkronFormMatriks._sig === sig) return null;
  const per = new Map();
  S.ab.forEach(x => { if (kategoriUnit(x.ja) === 'dt') return; const raw = S.names[x.ni], core = coreKey(raw); if (!core) return; let g = per.get(core); if (!g) { g = { nama: raw, n: 0, jenis: new Map() }; per.set(core, g); } g.n++; const j = x.ja || 'Belum dirinci'; g.jenis.set(j, (g.jenis.get(j) || 0) + 1); });
  const baruP = []; let baruW = 0, ubahW = false;
  per.forEach((g, core) => {
    const sr = cariSerupa(g.nama); let nm;
    if (sr.tipe === 'sama') nm = sr.c.n; else { nm = pecahNama(g.nama).nama; baruP.push({ key: V_resolveKey(g.nama), nama: g.nama, bu: buUntuk(g.nama), wp: { alamat: [] } }); }
    const key = wpKeyByCore(g.nama) || V_resolveKey(g.nama);
    if (!V_WPAB.m[key] && !ROOT.V_abAdaData(key)) {
      const bersih = V_namaBersih(g.nama), bu = V_namaBersih.bu || buUntuk(g.nama);
      V_WPAB.m[key] = { perusahaan: bersih, bu, alamat: [], kontak: [], terdaftar: thisYear(), status: 'aktif',
        verifikasi: { menggunakan: 'ya', unitRows: Array.from(g.jenis, ([j, c]) => ({ jumlah: c, status: j })), totalUnit: g.n, tglVerifikasi: todayStr(), catatan: 'Otomatis dari Data Unit (Form Matriks)', sumber: 'form_matriks' } };
      baruW++;
    } else {
      const w = V_WPAB.m[key], v = w && w.verifikasi;
      if (v && v.menggunakan === 'ya' && (v.sumber === 'pendataan_lapangan' || v.sumber === 'form_matriks') && !ROOT.V_abAdaData(key) && g.n >= (+v.totalUnit || 0) && (+v.totalUnit !== g.n || v.sumber !== 'form_matriks')) {
        w.verifikasi = Object.assign({}, v, { unitRows: Array.from(g.jenis, ([j, c]) => ({ jumlah: c, status: j })), totalUnit: g.n, catatan: (v.catatan || '') + ' · rincian unit dari Data Unit' }); baruW += 0; ubahW = true;
      }
    }
  });
  sinkronFormMatriks._sig = sig;
  const nP = tautkanKePerusahaan(baruP);
  if (baruW || ubahW) V_saveWPAB();
  if (nP || baruW) { toast(`📦 Data Unit: ${fmt(nP)} perusahaan ditambahkan ke menu Perusahaan, ${fmt(baruW)} jadi Calon Wajib Pajak Alat Berat.`); segarkanAB(); }
  return { perusahaan: nP, lapangan: 0, calon: baruW };
}
ROOT.V_abMenungguNJAB = key => { const wp = V_WPAB.m[key]; if (!wp || V_statusWPAB(key) === 'nonaktif') return false; return ROOT.V_abInfoNJAB(key).belum > 0; };
setInterval(() => { try { rapikanData(); sinkronFormMatriks(); pasangUnitAB(); } catch (e) { console.error('v112: siklus rapikan gagal', e); } }, 4000);
setTimeout(() => { try { rapikanData(true); pasangUnitAB(); } catch (e) {} }, 1200);

/* ---------------------------------------------------------------------------
   9. v113: Pendataan Lapangan > "Data Wajib Pajak" (unggah Excel/PDF yang disampaikan wajib pajak)
      -> dibaca -> masuk Data Unit (Alat berat) -> tertaut ke Perusahaan, Pendataan Lapangan, dan Alat Berat
   --------------------------------------------------------------------------- */
const nkU = t => String(t === null || t === undefined ? '' : t).toUpperCase().replace(/[^A-Z0-9\/ ]+/g, ' ').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
const ALIAS_U = {
  reg: ['NOMOR REGISTRASI', 'NO REGISTRASI', 'NO REG', 'NOMOR REG', 'REGISTRASI'],
  jenis: ['JENIS ALAT BERAT', 'JENIS ALAT', 'JENIS UNIT', 'JENIS ALBER', 'JENIS'],
  merktipe: ['MERK/TYPE', 'MERK/TIPE', 'MEREK/TYPE', 'MEREK/TIPE', 'MERK TYPE', 'MERK TIPE', 'MEREK TIPE'],
  merk: ['MERK', 'MEREK', 'MERK ALAT BERAT'],
  tipe: ['TYPE', 'TIPE', 'MODEL', 'TYPE ALAT BERAT'],
  tahun: ['TAHUN PEMBUATAN', 'TAHUN RAKITAN', 'TAHUN BUAT', 'TAHUN PERAKITAN', 'TAHUN'],
  rangka: ['NOMOR RANGKA', 'NO RANGKA', 'NO CHASIS', 'NOMOR CHASIS', 'NO CHASSIS', 'RANGKA', 'CHASIS', 'CHASSIS'],
  mesin: ['NOMOR MESIN', 'NO MESIN', 'MESIN', 'ENGINE', 'NO ENGINE'],
  lokasi: ['LOKASI ASET', 'LOKASI OPERASIONAL', 'WILAYAH OPERASIONAL', 'LOKASI KERJA', 'LOKASI', 'SITE'],
  hp: ['HOURSE POWER', 'HORSE POWER', 'HP'],
  njab: ['NJAB'],
  nama: ['NAMA PERUSAHAAN', 'NAMA WAJIB PAJAK', 'PERUSAHAAN', 'NAMA PEMILIK', 'PEMILIK']
};
const ALIAS_IDX = (() => { const m = new Map(); Object.keys(ALIAS_U).forEach(k => ALIAS_U[k].forEach(a => m.set(nkU(a), k))); return m; })();
const kunciKolomU = c => { const t = nkU(c); return t ? (ALIAS_IDX.get(t) || null) : null; };
function cariHeaderUnit(rows) {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const row = rows[i] || [], col = {}; let n = 0;
    row.forEach((c, j) => { const k = kunciKolomU(c); if (k && col[k] === undefined) { col[k] = j; n++; } });
    if (col.jenis !== undefined && (col.merk !== undefined || col.merktipe !== undefined || col.tahun !== undefined || col.rangka !== undefined || col.mesin !== undefined || col.reg !== undefined) && n >= 3) return { i, col };
  }
  return null;
}
/* sheets: [{nama, rows:[[..]]}] -> {units, sheet[], namaFile[]} */
function bacaUnitWP(sheets) {
  const units = [], sheetOk = [], namaFile = new Set();
  sheets.forEach(sh => {
    const h = cariHeaderUnit(sh.rows || []); if (!h) return; sheetOk.push(sh.nama);
    for (let r = h.i + 1; r < sh.rows.length; r++) {
      const row = sh.rows[r] || [], cell = k => h.col[k] === undefined ? '' : String(row[h.col[k]] === null || row[h.col[k]] === undefined ? '' : row[h.col[k]]).trim();
      if (!row.some(c => String(c === null || c === undefined ? '' : c).trim() !== '')) continue;
      if (row.some(c => /^(JUMLAH|TOTAL|GRAND TOTAL)\b/i.test(String(c === null || c === undefined ? '' : c).trim()))) continue;
      let jenis = cell('jenis'), merk = cell('merk'), tipe = cell('tipe');
      if (h.col.merktipe !== undefined) { const mt = cell('merktipe').split('/').map(x => x.trim()); if (!merk) merk = mt[0] || ''; if (!tipe) tipe = mt.slice(1).join(' / '); }
      if (/^\d{1,3}$/.test(jenis)) continue;                            /* baris penomoran kolom */
      if (!jenis && !merk && !tipe) continue;
      const th = String(cell('tahun')).match(/(19|20)\d{2}/), nm = cell('nama'); if (nm) namaFile.add(nm);
      units.push({ reg: cell('reg'), jenis, merk, tipe, tahun: th ? +th[0] : '', rangka: cell('rangka'), mesin: cell('mesin'), lokasi: cell('lokasi'), hp: cell('hp'), njab: cell('njab'), nama: nm, sheet: sh.nama });
    }
  });
  return { units, sheet: sheetOk, namaFile: Array.from(namaFile) };
}

/* -- PDF: teks berposisi -> baris -> kolom mengikuti posisi judul kolom -- */
function muatPdfJs() {
  if (ROOT.pdfjsLib) return Promise.resolve(ROOT.pdfjsLib);
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => { try { ROOT.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; } catch (e) {} res(ROOT.pdfjsLib); };
    s.onerror = () => rej(new Error('Pustaka pembaca PDF (pdf.js) tidak bisa dimuat. Periksa koneksi internet, atau pakai berkas Excel.'));
    document.head.appendChild(s);
  });
}
/* pages: [ [ {s,x,y,w}, ... ] ]  (hasil getTextContent) -> {units, catatan} */
function pisahJudul(teks, x, w) {
  const kata = nkU(teks).split(' '), hasil = [], total = kata.join(' ').length || 1; let i = 0, off = 0;
  while (i < kata.length) {
    let ketemu = false;
    for (let L = Math.min(4, kata.length - i); L >= 1 && !ketemu; L--) {
      const frasa = kata.slice(i, i + L).join(' '), k = ALIAS_IDX.get(frasa);
      if (k) { hasil.push({ k, x: x + (w || 0) * (off / total) - (off > 0 ? 10 : 0) }); off += frasa.length + 1; i += L; ketemu = true; }
    }
    if (!ketemu) { off += kata[i].length + 1; i++; }
  }
  return hasil;
}
function unitDariItemPdf(pages) {
  const semua = [];   /* tiap baris: item mentah {s,x,w} terurut menurut x */
  pages.forEach(items => {
    const its = items.filter(i => i && String(i.s).trim()).map(i => ({ s: String(i.s).trim(), x: i.x, y: i.y, w: i.w || 0 })).sort((a, b) => b.y - a.y || a.x - b.x), lines = [];
    its.forEach(it => { const ln = lines.find(l => Math.abs(l.y - it.y) <= 3); if (ln) ln.items.push(it); else lines.push({ y: it.y, items: [it] }); });
    lines.sort((a, b) => b.y - a.y).forEach(l => { l.items.sort((a, b) => a.x - b.x); semua.push(l.items); });
  });
  if (!semua.length) return { units: [], catatan: 'kosong' };
  /* sel = item yang bersambung (jarak kecil, kata dalam satu judul) */
  const sel = items => { const cells = []; items.forEach(it => { const c = cells[cells.length - 1], gap = c ? it.x - (c.x + c.w) : 99; if (c && gap >= -1 && gap < 4) { c.s += (gap > 1 ? ' ' : '') + it.s; c.w = it.x + it.w - c.x; } else cells.push({ s: it.s, x: it.x, w: it.w }); }); return cells; };
  /* judul kolom: satu baris, atau dua baris berurutan yang digabung */
  let hdr = null;
  for (let i = 0; i < Math.min(semua.length, 80); i++) {
    let terbaik = null;
    for (const gab of [1, 2]) {
      if (i + gab > semua.length) continue;
      const cells = gab === 1 ? sel(semua[i]) : sel(semua[i]).concat(sel(semua[i + 1])).sort((a, b) => a.x - b.x);
      const kol = [], dipakai = new Set(), merged = [];
      cells.forEach(c => { const p = merged[merged.length - 1]; if (gab === 2 && p && Math.abs(c.x - p.x) < 25) { p.s += ' ' + c.s; p.w = Math.max(p.w || 0, c.w || 0); } else merged.push({ s: c.s, x: c.x, w: c.w }); });
      merged.forEach(c => { const k = kunciKolomU(c.s); if (k) { if (!dipakai.has(k)) { dipakai.add(k); kol.push({ k, x: c.x }); } } else if (/\s/.test(c.s)) pisahJudul(c.s, c.x, c.w).forEach(p => { if (!dipakai.has(p.k)) { dipakai.add(p.k); kol.push(p); } }); });
      if (dipakai.has('jenis') && kol.length >= 3 && (!terbaik || kol.length > terbaik.kol.length)) terbaik = { i: i + gab - 1, kol: kol.sort((a, b) => a.x - b.x) };   /* judul dua baris menang bila mengenali lebih banyak kolom */
    }
    if (terbaik && (!hdr || terbaik.kol.length > hdr.kol.length)) hdr = terbaik;   /* pilih kandidat yang mengenali kolom terbanyak */
  }
  if (!hdr) return unitDariTeksPdf(semua.map(sel));
  const judul = { reg: 'NOMOR REGISTRASI', jenis: 'JENIS', merktipe: 'MERK/TYPE', merk: 'MERK', tipe: 'TYPE', tahun: 'TAHUN', rangka: 'NOMOR RANGKA', mesin: 'NOMOR MESIN', lokasi: 'LOKASI', hp: 'HP', njab: 'NJAB', nama: 'NAMA PERUSAHAAN' };
  const rows = [hdr.kol.map(c => judul[c.k])];
  for (let i = hdr.i + 1; i < semua.length; i++) {
    const out = hdr.kol.map(() => '');
    semua[i].forEach(it => { let j = -1; hdr.kol.forEach((k, idx) => { if (k.x <= it.x + 6) j = idx; }); if (j < 0) return; out[j] = out[j] ? out[j] + ' ' + it.s : it.s; });   /* yang di kiri kolom pertama (mis. nomor urut) dibuang */
    rows.push(out);
  }
  const r = bacaUnitWP([{ nama: 'PDF', rows }]);
  return { units: r.units, catatan: r.units.length ? '' : 'kolom terbaca tetapi tidak ada baris unit', namaFile: r.namaFile, kolom: hdr.kol.map(c => c.k + '@' + Math.round(c.x)).join(' ') };
}
/* tanpa judul kolom yang jelas: cari baris yang memuat jenis alat berat + tahun, sebagai perkiraan */
const JENIS_ALBER = ['EXCAVATOR', 'BULLDOZER', 'DOZER', 'WHEEL LOADER', 'LOADER', 'MOTOR GRADER', 'GRADER', 'CRANE', 'ROLLER', 'COMPACTOR', 'FORKLIFT', 'BACKHOE', 'DUMP TRUCK', 'ARTICULATED', 'TRACTOR', 'PAVER', 'CONCRETE PUMP', 'BREAKER', 'GENSET', 'DRILL', 'SKID STEER'];
function unitDariTeksPdf(semua) {
  const units = [];
  semua.forEach(cells => {
    const t = cells.map(c => c.s).join(' ').replace(/\s+/g, ' '), up = t.toUpperCase(), jenis = JENIS_ALBER.find(j => up.indexOf(j) >= 0), th = up.match(/\b(19|20)\d{2}\b/);
    if (!jenis || !th) return;
    const iJ = up.indexOf(jenis), iT = up.indexOf(th[0], iJ + jenis.length); if (iT < 0) return;
    const antara = t.slice(iJ + jenis.length, iT).trim().split('/').map(x => x.trim()).filter(Boolean), sisa = t.slice(iT + 4).trim().split(' ').filter(x => /^[A-Z0-9\-]{6,}$/i.test(x) && /\d/.test(x));
    units.push({ reg: '', jenis: t.slice(iJ, iJ + jenis.length).replace(/\b\w/g, c => c.toUpperCase()), merk: antara[0] || '', tipe: antara.slice(1).join(' / '), tahun: +th[0], rangka: sisa[0] || '', mesin: sisa[1] || '', lokasi: '', hp: '', njab: '', nama: '', sheet: 'PDF' });
  });
  return { units, catatan: units.length ? 'judul kolom tidak ditemukan; hasil ini perkiraan, periksa dulu' : 'tidak ada baris unit yang dikenali' };
}
async function bacaPdfWP(buf) {
  const pdfjs = await muatPdfJs(), doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise, pages = [];
  for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); pages.push(tc.items.map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }))); }
  if (!pages.some(p => p.some(i => String(i.s).trim()))) return { units: [], catatan: 'pindaian' };
  return unitDariItemPdf(pages);
}

/* -- 9a. Form Pendataan Lapangan: blok "Data Wajib Pajak" -- */
const DWP = { file: '', nama: '', units: [], catatan: '', masuk: false, jumlah: 0, membaca: false };
const REGMAP = (function () { try { return JSON.parse(localStorage.getItem('sipotda_dwp_reg_v1')) || {}; } catch (e) { return {}; } })();
const $$ = id => document.getElementById(id);
function dwpTampil() {
  const box = $$('f_dwp_prev'); if (!box) return;
  if (!DWP.file) { box.innerHTML = ''; return; }
  if (DWP.membaca) { box.innerHTML = `<div style="font-size:12px;margin:8px 0"><b>${esc(DWP.file)}</b> · membaca berkas…</div>`; return; }
  const u = DWP.units, ok = u.length > 0;
  const kepala = ['No. Registrasi', 'Jenis', 'Merk', 'Tipe', 'Tahun', 'No. Rangka', 'No. Mesin', 'Lokasi'];
  box.innerHTML = `<div style="font-size:12px;margin:8px 0 6px"><b>${esc(DWP.file)}</b> · ${ok ? `<b style="color:#0B9160">${fmt(u.length)} unit terbaca</b>` : '<b style="color:#B01441">tidak ada unit yang terbaca</b>'}${DWP.catatan && DWP.catatan !== 'kosong' ? ` <span style="color:#B45309">(${esc(DWP.catatan)})</span>` : ''}${DWP.namaFile && DWP.namaFile.length ? ` · nama di berkas: ${esc(DWP.namaFile.slice(0, 3).join(', '))}` : ''}</div>` +
    (ok ? `<div class="vtablewrap" style="max-height:220px;overflow:auto"><table class="vtable" style="font-size:11px"><thead><tr>${kepala.map(k => `<th>${k}</th>`).join('')}</tr></thead><tbody>${u.slice(0, 40).map(x => `<tr><td>${esc(x.reg || '-')}</td><td>${esc(x.jenis || '-')}</td><td>${esc(x.merk || '-')}</td><td>${esc(x.tipe || '-')}</td><td>${esc(x.tahun || '-')}</td><td>${esc(x.rangka || '-')}</td><td>${esc(x.mesin || '-')}</td><td>${esc(x.lokasi || '-')}</td></tr>`).join('')}</tbody></table></div>${u.length > 40 ? `<div style="font-size:11px;color:var(--muted)">… dan ${fmt(u.length - 40)} unit lain</div>` : ''}
      <button type="button" class="fbtn pri" id="f_dwp_ok" style="margin-top:8px">📥 Masukkan ${fmt(u.length)} unit ke Data Unit &amp; Alat Berat</button>`
    : `<div style="font-size:11px;color:var(--muted)">Yang dicari: judul kolom Jenis, Merk/Type (atau Merk dan Type), Tahun, No. Rangka, No. Mesin, Lokasi. PDF hasil pindaian (gambar) belum bisa dibaca; pakai Excel atau PDF yang teksnya bisa disalin.</div>`) +
    `<div id="f_dwp_hasil" style="font-size:12px;margin-top:6px"></div>`;
  const b = $$('f_dwp_ok'); if (b) b.onclick = dwpMasukkan;
}
async function dwpBaca(file) {
  DWP.file = file.name; DWP.units = []; DWP.catatan = ''; DWP.masuk = false; DWP.namaFile = []; DWP.membaca = true; dwpTampil();
  try {
    const buf = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Berkas tidak bisa dibaca')); r.readAsArrayBuffer(file); });
    let hasil;
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') hasil = await bacaPdfWP(buf);
    else {
      if (typeof XLSX === 'undefined') throw new Error('Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet lalu muat ulang halaman.');
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      hasil = bacaUnitWP(wb.SheetNames.map(n => ({ nama: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) })));
      if (!hasil.units.length) hasil.catatan = 'judul kolom tidak dikenali';
    }
    DWP.units = hasil.units || []; DWP.catatan = hasil.catatan === 'pindaian' ? 'PDF ini berupa gambar/pindaian, tidak ada teks yang bisa dibaca' : (hasil.catatan || ''); DWP.namaFile = hasil.namaFile || [];
    if (!$$('f_pick').value.trim() && DWP.namaFile.length === 1) $$('f_pick').value = DWP.namaFile[0];
  } catch (e) { DWP.catatan = e.message || String(e); }
  DWP.membaca = false; dwpTampil();
}
const BARIS_FM = ['NAMA PERUSAHAAN', 'JENIS USAHA', 'NOMOR LAMBUNG', 'KEPEMILIKAN', 'WILAYAH OPERASIONAL', 'JENIS ALAT BERAT', 'MERK', 'TYPE', 'TAHUN', 'NOMOR RANGKA', 'NOMOR MESIN', 'HARGA ALBER'];
async function dwpMasukkan() {
  const info = $$('f_dwp_hasil'), say = (t, e) => { if (info) info.innerHTML = e ? `<span style="color:#B01441">${t}</span>` : t; };
  const nama = ($$('f_pick').value || '').trim(); if (!nama) return say('Isi dulu nama perusahaan di atas.', 1);
  if (!isAdm()) return say('Hanya admin yang boleh memasukkan data ke Data Unit.', 1);
  if (typeof XLSX === 'undefined') return say('Pustaka Excel belum termuat.', 1);
  const inp = $$('un_file'); if (!inp) return say('Menu Data Unit tidak ditemukan.', 1);
  const u = DWP.units; if (!u.length) return;
  const wb = XLSX.utils.book_new(), aoa = [BARIS_FM].concat(u.map(x => [x.nama || nama, '', '', '', x.lokasi || '', x.jenis, x.merk, x.tipe, x.tahun, x.rangka, x.mesin, '']));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'REKAP ALBER');
  const isi = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), file = new File([isi], 'Data_WP_' + nama.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40) + '.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  say('Memasukkan ke Data Unit…');
  try { const dt = new DataTransfer(); dt.items.add(file); inp.files = dt.files; } catch (e) { Object.defineProperty(inp, 'files', { value: [file], configurable: true }); }
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  let ok = null;
  for (let i = 0; i < 60 && !ok; i++) { await new Promise(r => setTimeout(r, 150)); ok = document.getElementById('un_ok'); const m = document.querySelector('#un_info .un-msg.e, #un_prev .un-msg.e'); if (m && !ok) return say(esc(m.textContent), 1); }
  if (!ok) return say('Pratinjau Data Unit tidak muncul. Buka menu Data Unit dan cek pesannya.', 1);
  ok.click();
  let sukses = false;
  for (let i = 0; i < 100 && !sukses; i++) { await new Promise(r => setTimeout(r, 150)); const m = document.querySelector('#un_info .un-msg'); if (m && /Tersimpan/.test(m.textContent)) sukses = true; else if (m && m.classList.contains('e')) return say(esc(m.textContent), 1); }
  if (!sukses) return say('Belum ada konfirmasi tersimpan dari Data Unit. Cek menu Data Unit.', 1);
  u.forEach(x => { if (x.reg) { if (x.rangka && !kosongFisik(x.rangka)) REGMAP['R|' + x.rangka.toUpperCase()] = x.reg; if (x.mesin && !kosongFisik(x.mesin)) REGMAP['M|' + x.mesin.toUpperCase()] = x.reg; } });
  try { localStorage.setItem('sipotda_dwp_reg_v1', JSON.stringify(REGMAP)); } catch (e) {}
  DWP.masuk = true; DWP.jumlah = u.length; DWP.nama = nama;
  if (+$$('f_ab').value < u.length) $$('f_ab').value = u.length;
  try { sinkronFormMatriks(true); } catch (e) { console.error('v113: tautan Data Unit gagal', e); }
  say(`✅ ${fmt(u.length)} unit dimasukkan ke <b>Data Unit (Alat berat)</b> dan tertaut ke menu Perusahaan dan Alat Berat. Simpan laporan ini supaya tercatat sebagai Data Wajib Pajak di Pendataan Lapangan.`);
  toast(`📎 ${fmt(u.length)} unit dari Data Wajib Pajak masuk ke Data Unit.`);
}
function pasangFormDWP() {
  const kotak = $$('f_izin_sda') && $$('f_izin_sda').closest('.potbox'); if (!kotak || $$('f_dwp')) return;
  kotak.insertAdjacentHTML('beforebegin', `<div class="potbox" id="f_dwp_box"><h4>Data Wajib Pajak (yang disampaikan wajib pajak)</h4>
    <div class="fg"><label>Unggah Excel atau PDF berisi unit alat berat (jenis, merk/type, tahun, no. rangka, no. mesin, lokasi)</label><input id="f_dwp" type="file" accept=".xlsx,.xls,.csv,.pdf,application/pdf" class="filein"></div>
    <div id="f_dwp_prev"></div></div>`);
  $$('f_dwp').addEventListener('change', e => { const f = e.target.files[0]; if (f) dwpBaca(f); });
}
if (typeof resetForm === 'function') { const _rf = resetForm; resetForm = function () { const r = _rf.apply(this, arguments); DWP.file = ''; DWP.units = []; DWP.masuk = false; const i = $$('f_dwp'); if (i) i.value = ''; dwpTampil(); return r; }; }
/* kartu laporan: label Data WP */
if (typeof renderReports === 'function') {
  const _rr = renderReports;
  renderReports = function () {
    const r = _rr.apply(this, arguments);
    try { document.querySelectorAll('#reportslist .rcard').forEach(c => { const b = c.querySelector('[data-e]'); const rep = b && REPORTS.find(x => x.id === b.dataset.e); if (rep && rep.dataWP && !c.querySelector('.dwp-tag')) { const bd = c.querySelector('.rbadges'); if (bd) bd.insertAdjacentHTML('beforeend', `<span class="mini dwp-tag" style="background:#0B9160" title="${esc(rep.dataWP.file)} · ${esc(rep.dataWP.tgl)}">Data WP ${fmt(rep.dataWP.unit)}</span>`); } if (rep && !c.querySelector('.dwp-exp')) { const ra = c.querySelector('.racts'); if (ra) { ra.insertAdjacentHTML('afterbegin', `<button type="button" class="dwp-exp" data-x="xls" title="Export unit Data Wajib Pajak perusahaan ini ke Excel">⬇️ Export Excel</button><button type="button" class="dwp-exp" data-x="pdf" title="Export unit Data Wajib Pajak perusahaan ini ke PDF">🖨️ Export PDF</button>`); ra.querySelectorAll('.dwp-exp').forEach(bt => { bt.onclick = () => dwpEkspor(bt.dataset.x, dwpPaketTersimpan(rep)); }); } } }); } catch (e) {}
    return r;
  };
}
/* ---------------------------------------------------------------------------
   v129: EKSPOR Excel / PDF untuk data hasil unggahan "Data Wajib Pajak"
   v130: tombol export ada di kartu TIAP perusahaan (Laporan Tersimpan): unit dari Data Wajib Pajak perusahaan itu, sesuai yang kini ada di Data Unit.
   Kalau belum ada yang diimpor, muncul pemberitahuan "belum ada import".
   PDF = jendela cetak browser (pilih "Simpan sebagai PDF"), jadi tidak butuh pustaka tambahan
   --------------------------------------------------------------------------- */
const DWP_NAMA_BERKAS = nama => 'Data_WP_' + (String(nama || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'perusahaan') + '_' + new Date().toISOString().slice(0, 10);
function dwpPaketTersimpan(rep) {
  const c = coreOf(rep.nama), d = unitRegister();
  const list = d.semua.filter(u => u.sumber && u.sumber.has('Form Matriks / Data WP') && coreOf(u.nama) === c).sort((a, b) => String(a.reg).localeCompare(String(b.reg)) || String(a.jenis).localeCompare(String(b.jenis)));
  return {
    judul: 'DATA UNIT DARI DATA WAJIB PAJAK (SESUAI DATA UNIT)', perusahaan: rep.nama, berkas: (rep.dataWP && rep.dataWP.file) || '', kosongPesan: '⚠️ Belum ada import Data Wajib Pajak untuk ' + rep.nama + '.',
    kolom: [['No', 'no', 5], ['Status', 'status', 16], ['Kategori', 'kategori', 11], ['No. Registrasi', 'reg', 16], ['Jenis', 'jenis', 20], ['Merk', 'merk', 14], ['Tipe', 'tipe', 16], ['Tahun', 'tahun', 7], ['No. Rangka', 'rangka', 22], ['No. Mesin', 'mesin', 22], ['Lokasi', 'lokasi', 26], ['Sumber', 'sumberTeks', 34]],
    rows: list.map((u, i) => ({ no: i + 1, status: u.status + (u.nonaktif ? ' (WP non-aktif)' : ''), kategori: u.kat === 'dt' ? 'Dump Truck' : 'Alat Berat', reg: u.reg === '-' ? '' : u.reg, jenis: u.jenis, merk: u.merk, tipe: u.tipe, tahun: u.tahun, rangka: u.rangka, mesin: u.mesin, lokasi: u.lokasi, sumberTeks: Array.from(u.sumber).join(' + ') }))
  };
}
function dwpEkspor(fmtOut, paket) {
  try {
    if (!paket.rows.length) { toast(paket.kosongPesan || '⚠️ Belum ada import data untuk diekspor.'); return; }
    const tgl = new Date().toISOString().slice(0, 10), nf = DWP_NAMA_BERKAS(paket.perusahaan || paket.berkas.replace(/\.[^.]+$/, ''));
    if (fmtOut === 'xls') {
      if (typeof XLSX === 'undefined') { alert('Pustaka Excel belum termuat. Periksa koneksi internet lalu coba lagi.'); return; }
      const aoa = [paket.kolom.map(k => k[0])].concat(paket.rows.map(r => paket.kolom.map(k => { const v = r[k[1]]; return v === undefined || v === null ? '' : v; })));
      const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = paket.kolom.map(k => ({ wch: k[2] }));
      const info = XLSX.utils.aoa_to_sheet([[paket.judul], ['Perusahaan', paket.perusahaan || '-'], ['Berkas asal', paket.berkas || '-'], ['Tanggal ekspor', tgl], ['Jumlah unit', paket.rows.length]]); info['!cols'] = [{ wch: 16 }, { wch: 50 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Data Unit'); XLSX.utils.book_append_sheet(wb, info, 'Info');
      XLSX.writeFile(wb, nf + '.xlsx'); toast(`📊 ${fmt(paket.rows.length)} unit diekspor ke Excel.`);
      return;
    }
    const pa = document.getElementById('printArea'); if (!pa) { alert('Area cetak tidak ditemukan.'); return; }
    const sel = (r, k) => esc(r[k] === undefined || r[k] === null || r[k] === '' ? '-' : r[k]);
    pa.innerHTML = `<style>.dwpx{width:100%;border-collapse:collapse;font-size:10px}.dwpx th,.dwpx td{border:1px solid #555;padding:3px 5px;text-align:left;vertical-align:top}.dwpx th{background:#e8e8e8}.dwpx thead{display:table-header-group}.dwpx tr{page-break-inside:avoid}</style>
      <div class="p-head"><h2>${esc(paket.judul)}</h2><div>UPTD Pelayanan Pajak dan Retribusi Daerah Wilayah Kota Samarinda</div></div>
      <div style="font-size:11px;margin-bottom:8px">Perusahaan: <b>${esc(paket.perusahaan || '-')}</b> · Berkas: ${esc(paket.berkas || '-')} · Tanggal: ${esc(todayStr())} · Jumlah unit: <b>${fmt(paket.rows.length)}</b></div>
      <table class="dwpx"><thead><tr>${paket.kolom.map(k => `<th>${esc(k[0])}</th>`).join('')}</tr></thead><tbody>${paket.rows.map(r => `<tr>${paket.kolom.map(k => `<td>${sel(r, k[1])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const st = document.createElement('style'); st.id = 'dwp_page'; st.textContent = '@media print{@page{size:A4 landscape;margin:12mm}}'; document.head.appendChild(st);
    const bersih = () => { window.removeEventListener('afterprint', bersih); const x = document.getElementById('dwp_page'); if (x) x.remove(); pa.innerHTML = ''; };
    window.addEventListener('afterprint', bersih); window.print();
  } catch (e) { console.error('v129: ekspor Data WP gagal', e); alert('Ekspor gagal: ' + (e.message || e)); }
}

/* laporan otomatis (placeholder) dibuang begitu ada laporan kunjungan sungguhan untuk perusahaan yang sama */
function bersihkanLaporanOtomatis() {
  const nyata = new Set(REPORTS.filter(r => !r.otomatis).map(r => coreOf(r.nama))), buang = REPORTS.filter(r => r.otomatis && nyata.has(coreOf(r.nama)));
  if (!buang.length) return 0;
  const id = new Set(buang.map(r => r.id)); REPORTS = REPORTS.filter(r => !id.has(r.id)); saveReports(); RIDX = reportIndex();
  buang.forEach(r => { try { if (typeof syncDeleteReport === 'function') syncDeleteReport(r.id); } catch (e) {} });
  return buang.length;
}
pasangFormDWP();

/* ---------------------------------------------------------------------------
   10. v115: satu unit alat berat = satu baris. Nomor registrasi SPOPD, SKPD, dan Realisasi disatukan
       lewat jenis, merk, tipe, tahun, no. rangka, no. mesin (bukan cuma teks registrasinya)
   --------------------------------------------------------------------------- */
/* isi kolom "No. Registrasi" yang jelas bukan nomor registrasi: nama perusahaan (dua kata atau lebih), angka urut 1-2 digit, terlalu panjang */
function regAneh(reg) {
  const t = String(reg === null || reg === undefined ? '' : reg).trim();
  if (!t) return false;
  return /^\d{1,2}$/.test(t) || /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(t) || t.length > 24;
}
ROOT.V_regAneh = regAneh;
const _spopdAsli = V_spopdRows, _penetapAsli = V_penetapRows;
const _spopd0 = () => _spopdAsli().filter(r => !regAneh(r.no_registrasi));
const _penetap0 = () => _penetapAsli().filter(r => !regAneh(r.no_registrasi));
const _pab0 = V_pabRows;
const nkA = t => nkU(t).replace(/[ \/]/g, '');
const idFisik = t => { const x = nkA(t); return (!x || /^0+$/.test(x)) ? '' : x; };
const kodeReg = reg => { const m = /^\d{2}([A-Z]{2,5})\d{2,6}$/.exec(reg || ''); return m ? m[1] : ''; };
let UR = { at: 0, sig: '', peta: null, salinan: {} };
function bangunPetaUnit() {
  const recs = [], add = (row, src, reg, key, jenis, merk, tipe, tahun, rangka, mesin) => recs.push({ row, src, reg, key: key || '', jenis, merk, tipe, tahun, rangka, mesin });
  _spopd0().forEach(r => add(r, 'SPOPD', String(r.no_registrasi || '').trim().toUpperCase(), r.perusahaan || (r.perusahaanAsli ? V_resolveKey(r.perusahaanAsli) : ''), nkA(r.jenis), nkA(r.merek), nkA(r.type), +r.tahun_buat || 0, idFisik(r.no_rangka), idFisik(r.no_mesin)));
  _penetap0().forEach(r => { const mt = String(r.merk_type || '').split('/'); add(r, 'SKPD', String(r.no_registrasi || '').trim().toUpperCase(), r.perusahaan_key || (r.perusahaan_asli ? V_resolveKey(r.perusahaan_asli) : ''), nkA(r.jenis), nkA(mt[0]), nkA(mt.slice(1).join('/')), +r.tahun || 0, idFisik(r.no_rangka), idFisik(r.no_mesin)); });
  _pab0().forEach(r => add(r, 'Realisasi', String(r.no_registrasi || '').trim().toUpperCase(), r.perusahaanAsli ? V_resolveKey(r.perusahaanAsli) : '', nkA(r.jenis), nkA(r.merk), nkA(r.type), +r.tahun_buat || 0, idFisik(r.no_rangka), idFisik(r.no_mesin)));
  const par = recs.map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[b] = a; };
  const okKey = (a, b) => !a || !b || a === b;
  /* 1. registrasi persis */
  const byReg = new Map(); recs.forEach((r, i) => { if (!r.reg) return; const j = byReg.get(r.reg); if (j === undefined) byReg.set(r.reg, i); else uni(j, i); });
  /* 2. no. rangka atau no. mesin sama */
  const byId = new Map();
  recs.forEach((r, i) => { [['R', r.rangka], ['M', r.mesin]].forEach(([t, v]) => { if (!v) return; const k = t + '|' + v, j = byId.get(k); if (j === undefined) byId.set(k, i); else if (okKey(recs[j].key, r.key)) uni(j, i); }); });
  /* ringkasan tiap kelompok */
  const info = () => { const g = new Map(); recs.forEach((r, i) => { const rt = find(i); let c = g.get(rt); if (!c) g.set(rt, c = { rt, regs: new Set(), key: '', jenis: '', merk: '', tipe: '', tahun: 0, src: new Set(), idx: [] }); if (r.reg) c.regs.add(r.reg); if (!c.key && r.key) c.key = r.key; ['jenis', 'merk', 'tipe', 'tahun'].forEach(f => { if (!c[f] && r[f]) c[f] = r[f]; }); c.src.add(r.src); c.idx.push(i); }); return g; };
  const cocokAttr = (a, b) => { let sama = 0; for (const f of ['jenis', 'merk', 'tipe', 'tahun']) { if (a[f] && b[f]) { if (a[f] !== b[f]) return false; sama++; } } return sama >= 2; };
  /* 3. registrasi yang merupakan ujung dari registrasi lain (mis. 0001 dan 01TKS0001) dengan ciri unit yang sama, dan kandidatnya tunggal */
  let g = info(); const gl = Array.from(g.values());
  const semuaReg = []; gl.forEach(c => c.regs.forEach(rg => semuaReg.push({ rg, c })));
  gl.forEach(a => a.regs.forEach(ra => {
    if (ra.length < 3) return;
    const kand = new Set(); semuaReg.forEach(x => { if (x.c !== a && x.rg.length > ra.length && x.rg.endsWith(ra) && okKey(a.key, x.c.key) && cocokAttr(a, x.c)) kand.add(x.c); });
    if (kand.size === 1) { const b = Array.from(kand)[0]; /* dan sebaliknya tunggal */
      let balik = 0; gl.forEach(z => { if (z !== b) z.regs.forEach(rz => { if (rz.length >= 3 && b.regs.size && Array.from(b.regs).some(rb => rb.length > rz.length && rb.endsWith(rz)) && okKey(z.key, b.key) && cocokAttr(z, b)) balik++; }); });
      if (balik <= 1) uni(a.idx[0], b.idx[0]);
    }
  }));
  /* 4. tanpa kesamaan registrasi/rangka: perusahaan + jenis + merk + tipe + tahun sama, dua kelompok dari sumber berbeda */
  g = info(); const bucket = new Map();
  g.forEach(c => { if (!c.key || !c.jenis || !c.merk || !c.tipe || !c.tahun) return; const k = [c.key, c.jenis, c.merk, c.tipe, c.tahun].join('|'); let a = bucket.get(k); if (!a) bucket.set(k, a = []); a.push(c); });
  bucket.forEach(a => { if (a.length === 2 && !Array.from(a[0].src).some(s => a[1].src.has(s))) uni(a[0].idx[0], a[1].idx[0]); });
  /* 5. kelompok tanpa perusahaan: dari kode pada registrasi (01TKS0001 -> TKS) bila semua registrasi berkode itu milik satu perusahaan */
  g = info(); const kodeKey = new Map();
  g.forEach(c => { if (!c.key) return; c.regs.forEach(rg => { const k = kodeReg(rg); if (!k) return; let s = kodeKey.get(k); if (!s) kodeKey.set(k, s = new Set()); s.add(c.key); }); });
  g.forEach(c => { if (c.key) return; const ks = new Set(); c.regs.forEach(rg => { const s = kodeKey.get(kodeReg(rg)); if (s) s.forEach(k => ks.add(k)); }); if (ks.size === 1) c.key = Array.from(ks)[0]; });
  /* hasil: baris asli -> {reg, key} */
  const peta = new Map(), unit = [];
  const pilihReg = regs => Array.from(regs).sort((x, y) => (/^\d{2}[A-Z]+\d+$/.test(y) - /^\d{2}[A-Z]+\d+$/.test(x)) || y.length - x.length)[0] || '';
  g.forEach(c => { const reg = pilihReg(c.regs); unit.push({ reg, key: c.key, src: c.src, n: c.idx.length }); c.idx.forEach(i => peta.set(recs[i].row, { reg: reg || recs[i].reg, key: c.key })); });
  return { peta, unit, at: Date.now() };
}
function petaUnit() {
  if (UR.membangun) return UR.peta || { peta: new Map(), unit: [] };   /* jangan masuk berulang */
  const sig = Object.keys(V_SPOPD.tx).length + ':' + Object.keys(V_PENETAP.tx).length + ':' + Object.keys(V_PAB.tx).length + ':' + aliasN();
  if (!UR.peta || UR.sig !== sig || Date.now() - UR.at > 3000) { UR.membangun = true; let p; try { p = bangunPetaUnit(); } finally { UR.membangun = false; } UR = { at: Date.now(), sig, peta: p, salinan: {} }; }
  return UR.peta;
}
ROOT.V_V115_RESET_UNIT = () => { UR.at = 0; UR.peta = null; UR.salinan = {}; try { K3U.at = 0; } catch (e) {} };
function salinanUnit(src, asal, isi) {
  const p = petaUnit(); if (UR.salinan[src]) return UR.salinan[src];
  const out = asal().map(r => { const x = p.peta.get(r); if (!x) return r; return isi(Object.assign({}, r, { no_registrasi: x.reg, no_registrasi_asli: r.no_registrasi }), x); });
  UR.salinan[src] = out; return out;
}
V_spopdRows = function () { return salinanUnit('SPOPD', _spopd0, (c, x) => { if (x.key) c.perusahaan = x.key; return c; }); };
V_penetapRows = function () { return salinanUnit('SKPD', _penetap0, (c, x) => { if (x.key) c.perusahaan_key = x.key; return c; }); };
V_pabRows = function () { return salinanUnit('Realisasi', _pab0, c => c); };
['V_saveSPOPD', 'V_savePAB', 'V_savePenetap', 'V_saveWPAB'].forEach(nm => { if (typeof ROOT[nm] === 'function') { const o = ROOT[nm]; ROOT[nm] = function () { ROOT.V_V115_RESET_UNIT(); return o.apply(this, arguments); }; } });

/* ---------------------------------------------------------------------------
   11. v118: kartu "Data Pembanding" = alat berat yang jelas jumlahnya (K3 Disnaker), klik -> daftar perusahaan, bisa difilter
   --------------------------------------------------------------------------- */
let K3G = null;
const KEC_SMD_KNOWN = new Set(['SAMARINDA ULU', 'SAMARINDA UTARA', 'SAMARINDA KOTA', 'SAMARINDA SEBERANG', 'SUNGAI KUNJANG', 'PALARAN', 'LOA JANAN ILIR', 'SAMBUTAN', 'SUNGAI PINANG', 'LOA BAKUNG', 'SUNGAI KAPIH', 'SAMARINDA ILIR']);
/* alamat di Samarinda ini diketahui? cek alamat lengkap di menu Perusahaan dulu (paling pasti), baru kecamatan K3 kalau itu bukan "Tidak Teridentifikasi" */
let K3AlamatIdx = { sig: '', map: new Map() };
function alamatIdxCompanies() {
  const sig = (typeof COMPANIES !== 'undefined' ? COMPANIES.length : 0);
  if (K3AlamatIdx.sig === sig) return K3AlamatIdx.map;
  const map = new Map(); try { COMPANIES.forEach(c => { if (c.a) { const k = coreKey(c.n); if (k && !map.has(k)) map.set(k, c.a); } }); } catch (e) {}
  K3AlamatIdx = { sig, map }; return map;
}
function k3DiSamarinda(nama, kecK3) {
  const a = alamatIdxCompanies().get(coreKey(nama));   /* hanya pencocokan inti nama persis: cepat, cukup untuk memutuskan alamat */
  if (a) return nkR(a).indexOf('SAMARINDA') >= 0;
  const k = nkR(kecK3 || ''); if (!k || k === 'TIDAK TERIDENTIFIKASI') return null;    /* null = tidak diketahui */
  return KEC_SMD_KNOWN.has(k);
}
function grupK3() {
  if (K3G) return K3G;
  const idx = (typeof K3IDX !== 'undefined' && K3IDX) ? K3IDX : {}, per = new Map();
  Object.keys(idx).forEach(k => {
    (idx[k] || []).forEach(e => {
      if (!/Pemilik Alat Berat \(K3\)/.test(e.keg || '') || !(+e.unit > 0)) return;
      if (k3DiSamarinda(k, e.kec) !== true) return;   /* tidak diketahui Samarinda atau diketahui BUKAN Samarinda: tidak dimasukkan */
      let a = per.get(k); if (!a) per.set(k, a = []); a.push(e);
    });
  });
  const grup = kelompokKembar(Array.from(per.keys()).map(k => ({ id: k, core: coreKey(k) })).filter(x => x.core));   /* satu perusahaan satu baris, walau tertulis beda di data */
  K3G = grup.map(keys => {
    const es = []; keys.forEach(k => per.get(k).forEach(e => es.push(Object.assign({ _k: k }, e))));
    const unitPer = new Map(); es.forEach(e => unitPer.set(e._k, (unitPer.get(e._k) || 0) + (+e.unit || 0)));
    const nama = keys.slice().sort((a, b) => (unitPer.get(b) || 0) - (unitPer.get(a) || 0) || a.length - b.length)[0];
    const kec = Array.from(new Set(es.map(e => e.kec).filter(x => x && x !== 'Tidak Teridentifikasi'))), src = new Set(), jenis = new Set();
    es.forEach(e => { String(e.src || '').split(',').forEach(t => { t = t.trim(); if (t) src.add(t); }); String(e.sek || '').split(',').forEach(t => { t = t.trim(); if (t) jenis.add(t); }); });
    return { nama, unit: es.reduce((s, e) => s + (+e.unit || 0), 0), kec: kec.length ? kec : ['Tidak Teridentifikasi'], src: Array.from(src), jenis: Array.from(jenis), kontak: (es.find(e => e.kon) || {}).kon || '', entri: es };
  });
  /* kalau perusahaan itu punya data Register Alat K3 (yang diimpor sendiri, per unit, alamat sudah pasti Samarinda),
     angka dari data K3 bawaan (satu total tanpa rincian, kadang mencampur banyak cabang/lokasi) tidak dipakai lagi --
     dipakai angka dari Register saja supaya tidak ada dua angka yang berbeda untuk perusahaan yang sama */
  try {
    const regMap = regPerPerusahaan();
    K3G.forEach(g => {
      const ro = regMap.get(coreOf(g.nama)); if (!ro) return;
      const u = unitDistinctReg(ro.rows); if (!(u.total > 0)) return;
      g.unit = u.total; g.unitAsli = undefined; g.dariRegister = true;
      if (g.src.indexOf('Register K3') < 0) g.src.push('Register K3');
      const jenisReg = u.per.map(x => x.jenis).filter(Boolean); if (jenisReg.length) g.jenis = jenisReg;
    });
  } catch (e) { console.error('v124: gabung unit register gagal', e); }
  try { const sudah = new Set(K3G.map(g => coreOf(g.nama))); grupRegisterSaja(sudah).forEach(g => K3G.push(g)); } catch (e) { console.error('v122: gabung register gagal', e); }
  K3G.sort((a, b) => b.unit - a.unit || a.nama.localeCompare(b.nama));
  return K3G;
}
let K3M = { sig: '', at: 0, byKey: new Map(), st: new Map() };
function petaStatusK3() {
  const sig = Object.keys(V_WPAB.m).length + ':' + aliasN() + ':' + COMPANIES.length;
  if (K3M.sig === sig && Date.now() - K3M.at < 3000) return K3M;
  const byKey = new Map(), st = new Map(), calon = new Set(calonList().map(c => c.key));
  grupK3().forEach(g => {
    const key = wpKeyByCore(g.nama) || V_resolveKey(g.nama); byKey.set(key, g);
    st.set(g, V_WPAB.m[key] ? { s: V_statusWPAB(key) === 'nonaktif' ? 'Wajib Pajak (nonaktif)' : 'Wajib Pajak', key } : { s: calon.has(key) ? 'Calon WP' : 'Belum terdata', key });
  });
  K3M = { sig, at: Date.now(), byKey, st }; return K3M;
}
ROOT.V_abKartuK3 = () => {
  const g = grupK3(), tot = g.reduce((s, x) => s + x.unit, 0);
  return `<div class="kpi k3card" id="ab_k3_kartu" style="cursor:pointer" title="Klik untuk melihat daftar perusahaan"><div class="v">${fmt(tot)}</div><div class="l">Alat Berat Menurut K3 (Data Pembanding)</div><div class="x">${fmt(g.length)} perusahaan · klik untuk daftar ▾</div></div>`;
};
ROOT.V_abKartuK3WP = key => {
  const g = petaStatusK3().byKey.get(key);
  const label = g ? (g.dariRegister ? 'Unit Menurut Register K3 (Data Pembanding)' : 'Unit Menurut K3 (Data Pembanding)') : 'Unit Menurut K3 (Data Pembanding)';
  const ket = g ? (g.dariRegister ? 'Register Alat K3 (uji riksa)' : 'Data K3 Disnaker') + (g.jenis.length ? ' · ' + esc(g.jenis.slice(0, 2).join(', ')) : '') : 'Tidak ada di data K3 / Register';
  return `<div class="kpi"><div class="v">${g ? fmt(g.unit) : '-'}</div><div class="l">${label}</div><div class="x">${ket}</div></div>`;
};
const K3S = { open: false, q: '', kec: '', src: '', st: '', min: 0, urut: 'unit' };
function barisK3() {
  const M = petaStatusK3(), q = K3S.q.trim().toUpperCase();
  let rows = grupK3().map(g => { const s = M.st.get(g); let spopd = 0; if (s.s.indexOf('Wajib Pajak') === 0) { try { spopd = V_abProfil(s.key, null).unitSpopd || 0; } catch (e) {} } return { g, s, spopd, selisih: g.unit - spopd }; });
  rows = rows.filter(r => (!q || (r.g.nama + ' ' + r.g.kontak + ' ' + r.g.jenis.join(' ')).toUpperCase().indexOf(q) >= 0) && (!K3S.kec || r.g.kec.indexOf(K3S.kec) >= 0) && (!K3S.src || r.g.src.indexOf(K3S.src) >= 0)
    && (!K3S.st || (K3S.st === 'wp' ? r.s.s.indexOf('Wajib Pajak') === 0 : K3S.st === 'calon' ? r.s.s === 'Calon WP' : r.s.s === 'Belum terdata')) && r.g.unit >= K3S.min);
  rows.sort(K3S.urut === 'nama' ? (a, b) => a.g.nama.localeCompare(b.g.nama) : K3S.urut === 'selisih' ? (a, b) => b.selisih - a.selisih || a.g.nama.localeCompare(b.g.nama) : (a, b) => b.g.unit - a.g.unit || a.g.nama.localeCompare(b.g.nama));
  return rows;
}
/* ---- tampilan per UNIT: unit yang sudah tercatat di SIPOTDA (lengkap) + sisa unit menurut K3 yang detailnya belum ada ---- */
let K3U = { at: 0, per: null, sig: '' };
function unitSipPerPerusahaan() {
  const sig = Object.keys(V_SPOPD.tx).length + ':' + Object.keys(V_PENETAP.tx).length + ':' + Object.keys(V_PAB.tx).length + ':' + Object.keys(V_WPAB.m).length + ':' + (getUnitS() ? getUnitS().ab.length : 0);
  if (K3U.per && K3U.sig === sig && Date.now() - K3U.at < 2500) return K3U.per;
  const per = new Map(); try { unitTerdataAB().rows.forEach(u => { if (u.unitPL) return; const c = coreOf(u.nama); let a = per.get(c); if (!a) per.set(c, a = []); a.push(u); }); } catch (e) {}
  K3U = { at: Date.now(), per, sig }; return per;
}
function unitK3Expand(r) {
  const g = r.g, sip = (unitSipPerPerusahaan().get(coreOf(g.nama)) || []).slice(), out = [];
  const L = []; (g.entri || []).forEach(e => { for (let i = 0; i < (+e.unit || 0); i++) L.push({ jenis: e.sek || '', kec: e.kec || '', src: e.src || '', kon: e.kon || '', keg: e.keg || '' }); });
  sip.forEach(u => { out.push({ r, jenis: u.jenis, tipeU: 'sip', u }); const a = nkA(u.jenis); let i = a ? L.findIndex(x => { const b = nkA(x.jenis); return b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0); }) : -1; if (i < 0) i = L.findIndex(x => !x.jenis); if (i < 0) i = L.length - 1; if (i >= 0) L.splice(i, 1); });
  L.forEach((x, i) => out.push({ r, tipeU: 'k3', k: x, ke: i + 1, dari: L.length }));
  return out;
}
function bukaDetailUnitK3(x) {
  try {
    const S = v => (v === null || v === undefined || String(v).trim() === '') ? '-' : esc(String(v).trim());
    const baris = (a, b) => `<div style="display:flex;gap:10px;padding:4px 0;border-bottom:1px solid #eef1f6"><div style="flex:0 0 150px;color:#64748b;font-size:12px">${a}</div><div style="flex:1;font-size:13px">${b}</div></div>`;
    let ov = document.getElementById('k3_detail'); if (!ov) { ov = document.createElement('div'); ov.id = 'k3_detail'; ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;justify-content:flex-end'; document.body.appendChild(ov); }
    const tombolPerusahaan = `<button type="button" class="fbtn sec" id="k3_ke_prsh" style="margin:12px 0">‹ Kembali ke ${esc(x.r.g.nama)}</button>`;
    let isi = '';
    if (x.tipeU === 'sip') {
      const u = x.u, reg = u.reg; let sp = null, pn = null, pb = [];
      if (reg && reg !== '-') { try { sp = V_spopdRows().find(r => r.no_registrasi === reg) || null; pn = V_penetapRows().find(r => r.no_registrasi === reg) || null; pb = V_pabRows().filter(r => r.no_registrasi === reg); } catch (e) {} }
      isi = `<div style="font-size:11px;color:#64748b;font-weight:800">UNIT ALAT BERAT · TERCATAT DI SIPOTDA</div><h3 style="margin:2px 0 8px;font-size:18px">${S(reg)}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${Array.from(u.sumber).map(s => `<span class="mini" style="background:#0E7C99">${esc(s)}</span>`).join('')}</div>
        ${baris('Perusahaan', S(u.nama))}${baris('Jenis', S(u.jenis))}${baris('Merk', S(u.merk))}${baris('Tipe', S(u.tipe))}${baris('Tahun pembuatan', S(u.tahun || (sp && sp.tahun_buat)))}${baris('No. rangka', S(u.rangka || (sp && sp.no_rangka)))}${baris('No. mesin', S(u.mesin || (sp && sp.no_mesin)))}${baris('Horse power', S(sp && sp.hp))}${baris('Lokasi / alamat', S(u.lokasi || (sp && sp.alamat)))}
        <div style="font-size:12px;font-weight:800;margin:12px 0 4px">Perjalanan pajak unit ini</div>
        ${baris('SPOPD', sp ? `${S(sp.tgl_spopd)} · NJAB ${S(sp.njab ? V_rpS(sp.njab) : '')}` : 'Belum ada SPOPD')}${baris('SKPD (penetapan)', pn ? `${S(pn.tgl_skpd)} · NJAB ${S(pn.njab ? V_rpS(pn.njab) : '')}` : 'Belum ada SKPD')}${baris('Realisasi', pb.length ? pb.map(p => `${S(p.tgl_terima)} · ${V_rpS(p.jumlah || p.pokok || 0)}`).join('<br>') : 'Belum ada pembayaran')}`;
    } else {
      const k = x.k;
      isi = `<div style="font-size:11px;color:#64748b;font-weight:800">UNIT ALAT BERAT · MENURUT DATA K3</div><h3 style="margin:2px 0 8px;font-size:18px">Unit ${x.ke} dari ${x.dari} yang belum tercatat</h3>
        <div style="background:#fff8f3;border-left:3px solid #E35410;padding:8px 10px;font-size:12px;margin-bottom:8px">Data K3 hanya menyebut <b>jumlah unit</b> per perusahaan (kadang beserta jenis alatnya). Merk, tipe, tahun, no. rangka, dan no. mesin unit ini <b>belum ada</b>; baru terisi kalau unitnya masuk lewat SPOPD, SKPD, atau data wajib pajak.</div>
        ${baris('Perusahaan', S(x.r.g.nama))}${baris('Jenis alat (K3)', S(k.jenis))}${baris('Kegiatan K3', S(k.keg))}${baris('Kecamatan', S(k.kec))}${baris('Sumber', S(k.src))}${baris('Kontak', S(k.kon))}${baris('Merk / tipe / tahun', '-')}${baris('No. rangka / mesin', '-')}`;
    }
    ov.innerHTML = `<div style="background:#fff;color:#1b2a41;width:min(560px,100%);height:100%;overflow:auto;padding:18px 20px;box-shadow:-8px 0 24px rgba(0,0,0,.25)"><div style="text-align:right"><button type="button" id="k3_det_tutup" class="fbtn sec">✕ Tutup</button></div>${isi}${tombolPerusahaan}</div>`;
    const b = document.getElementById('k3_ke_prsh'); if (b) b.onclick = () => bukaDetailK3(x.r);
  } catch (err) { console.error('v120: rincian unit gagal', err); }
}
function isiTabelK3() {
  const tb = document.getElementById('k3_tabel'), rs = document.getElementById('k3_ringkas'); if (!tb) return;
  const rows = barisK3(), tot = rows.reduce((s, r) => s + r.g.unit, 0), tampil = rows.slice(0, 300); K3S.tampil = tampil;
  if (rs) rs.textContent = `${fmt(rows.length)} perusahaan · ${fmt(tot)} unit alat berat` + (rows.length > 300 ? ` · menampilkan 300 pertama, persempit dengan filter` : '');
  const warna = { 'Wajib Pajak': 'ok', 'Calon WP': 'due', 'Belum terdata': 'late' };
  tb.innerHTML = `<thead><tr><th>Perusahaan</th><th>Unit (K3)</th><th>Jenis alat</th><th>Kecamatan</th><th>Sumber</th><th>Di SIPOTDA</th><th>Unit SPOPD</th><th>Selisih</th><th>Kontak</th></tr></thead><tbody>` +
    (tampil.map((r, i) => (r._i = i)) && tampil.length ? tampil.map(r => `<tr data-k3i="${r._i}" style="cursor:pointer" title="Klik untuk melihat rincian"><td><b style="text-decoration:underline dotted">${esc(r.g.nama)}</b></td><td class="num">${fmt(r.g.unit)}</td><td style="font-size:11px">${esc(r.g.jenis.slice(0, 3).join(', ') || '-')}</td><td style="font-size:11px">${esc(r.g.kec.join(', '))}</td><td style="font-size:11px">${esc(r.g.src.join(', '))}</td><td><span class="tag ${warna[r.s.s.replace(' (nonaktif)', '')] || ''}">${esc(r.s.s)}</span></td><td class="num">${r.s.s.indexOf('Wajib Pajak') === 0 ? fmt(r.spopd) : '-'}</td><td class="num" style="${r.selisih > 0 ? 'color:var(--red);font-weight:800' : ''}">${fmt(r.selisih)}</td><td style="font-size:11px">${esc(r.g.kontak || '-')}</td></tr>`).join('')
      : `<tr><td colspan="9" style="padding:16px;color:var(--muted)">Tidak ada perusahaan yang cocok dengan filter.</td></tr>`) + '</tbody>';
}
function pasangPanelK3() {
  const kartu = document.getElementById('ab_k3_kartu'); if (!kartu) return;
  let p = document.getElementById('ab_k3_panel');
  if (!K3S.open) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement('div'); p.id = 'ab_k3_panel'; p.className = 'sec'; const wrap = kartu.closest('.kpis') || kartu.parentNode; wrap.insertAdjacentElement('afterend', p); }
  const g = grupK3(), kec = Array.from(new Set([].concat(...g.map(x => x.kec)))).sort(), src = Array.from(new Set([].concat(...g.map(x => x.src)))).sort();
  const opt = (v, t, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(t)}</option>`;
  p.innerHTML = `<h3>Perusahaan beralat berat menurut data K3 (data pembanding)</h3>
    <div class="d">Satu perusahaan satu baris. Klik baris untuk membuka halaman detail berisi daftar unit alat berat perusahaan itu menurut K3. "Selisih" = unit menurut K3 dikurangi unit yang sudah dilaporkan lewat SPOPD di SIPOTDA (merah = masih ada unit K3 yang belum tercatat).</div>
    <div class="vbar" style="flex-wrap:wrap;gap:8px;margin:8px 0">
      <input id="k3_q" type="text" placeholder="🔍 Cari perusahaan, jenis alat, kontak…" value="${esc(K3S.q)}" style="flex:1 1 240px">
      <select id="k3_kec"><option value="">Semua kecamatan</option>${kec.map(k => opt(k, k, K3S.kec)).join('')}</select>
      <select id="k3_src"><option value="">Semua sumber</option>${src.map(k => opt(k, k, K3S.src)).join('')}</select>
      <select id="k3_st">${opt('', 'Semua status di SIPOTDA', K3S.st)}${opt('wp', 'Sudah Wajib Pajak', K3S.st)}${opt('calon', 'Calon Wajib Pajak', K3S.st)}${opt('belum', 'Belum terdata', K3S.st)}</select>
      <select id="k3_min">${[[0, 'Semua jumlah unit'], [1, '≥ 1 unit'], [5, '≥ 5 unit'], [10, '≥ 10 unit'], [20, '≥ 20 unit'], [50, '≥ 50 unit']].map(([v, t]) => opt(v, t, K3S.min)).join('')}</select>
      <select id="k3_urut">${opt('unit', 'Urut: unit terbanyak', K3S.urut)}${opt('selisih', 'Urut: selisih terbesar', K3S.urut)}${opt('nama', 'Urut: nama A–Z', K3S.urut)}</select>
      <button class="fbtn sec" id="k3_tutup" type="button">Tutup</button></div>
    <div class="dbcount" id="k3_ringkas"></div><div style="font-size:11px;color:var(--muted);margin:0 0 6px">Klik salah satu baris untuk melihat daftar unit alat berat perusahaan itu.</div>
    <div class="vtablewrap" style="max-height:460px"><table class="vtable" id="k3_tabel"></table></div>`;
  isiTabelK3();
}
const vK3 = x => (x === null || x === undefined || String(x).trim() === '') ? '-' : esc(String(x).trim());
function bukaDetailK3(r) {
  try {
    const g = r.g, sr = (() => { try { return cariSerupa(g.nama); } catch (e) { return {}; } })(), c = (sr && sr.c) || null, wp = r.s.s.indexOf('Wajib Pajak') === 0;
    let unitList = []; try { unitList = unitK3Expand(r); } catch (e) { console.error('v121: daftar unit gagal', e); } K3S.unitDet = unitList;
    const kontakK3 = Array.from(new Set((g.entri || []).map(e => e.kon).filter(Boolean)));
    let ov = document.getElementById('k3_detail');
    if (!ov) { ov = document.createElement('div'); ov.id = 'k3_detail'; ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;justify-content:flex-end'; document.body.appendChild(ov); }
    const baris = (a, b) => `<div style="display:flex;gap:10px;padding:4px 0;border-bottom:1px solid #eef1f6"><div style="flex:0 0 140px;color:#64748b;font-size:12px">${a}</div><div style="flex:1;font-size:13px">${b}</div></div>`;
    ov.innerHTML = `<div style="background:#fff;color:#1b2a41;width:min(760px,100%);height:100%;overflow:auto;padding:18px 20px;box-shadow:-8px 0 24px rgba(0,0,0,.25)">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div style="font-size:11px;color:#64748b;font-weight:800">DATA PEMBANDING · K3 DISNAKER</div><h3 style="margin:2px 0 8px;font-size:18px">${esc(g.nama)}</h3></div><button type="button" id="k3_det_tutup" class="fbtn sec">✕ Tutup</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><span class="mini" style="background:#E35410">${fmt(g.unit)} unit menurut ${g.dariRegister ? 'Register K3' : 'K3'}</span><span class="tag ${wp ? 'ok' : (r.s.s === 'Calon WP' ? 'due' : 'late')}">${esc(r.s.s)}</span>${wp ? `<span class="mini" style="background:#0E7C99">${fmt(r.spopd)} unit di SPOPD</span><span class="mini" style="background:${r.selisih > 0 ? '#D81E4A' : '#0B9160'}">selisih ${fmt(r.selisih)}</span>` : ''}</div>
      ${wp ? `<button type="button" class="fbtn pri" data-k3wp="${esc(r.s.key)}" style="margin-bottom:12px">Buka detail Wajib Pajak ›</button>` : ''}
      ${tabelRegisterK3(g.nama)}
      ${(() => {
        const sipList = unitList.filter(x => x.tipeU === 'sip'), k3List = unitList.filter(x => x.tipeU === 'k3');
        const punyaRegister = (regPerPerusahaan().get(coreOf(g.nama)) || null);
        let out = '';
        if (sipList.length) {
          out += `<div style="font-size:12px;font-weight:800;margin:14px 0 4px">Unit yang sudah tercatat di SIPOTDA · ${fmt(sipList.length)}</div>
            <table class="vtable" style="font-size:11px"><thead><tr><th>No. Registrasi</th><th>Jenis</th><th>Merk / Tipe</th><th>Tahun</th><th>Lokasi</th></tr></thead><tbody>${sipList.map((x, i) => `<tr data-k3du="${unitList.indexOf(x)}" style="cursor:pointer"><td><b>${vK3(x.u.reg)}</b></td><td>${vK3(x.u.jenis)}</td><td>${vK3([x.u.merk, x.u.tipe].filter(Boolean).join(' / '))}</td><td>${vK3(x.u.tahun)}</td><td>${vK3(x.u.lokasi)}</td></tr>`).join('')}</tbody></table>`;
        }
        if (k3List.length && !punyaRegister) {   /* register sudah menampilkan rinciannya sendiri; data K3 bawaan cukup ringkasan, bukan diulang jadi baris identik */
          const jenisList = g.jenis.filter(Boolean);
          out += `<div style="font-size:12px;font-weight:800;margin:14px 0 4px">Sisanya menurut data K3 (belum tercatat di SIPOTDA) · ${fmt(k3List.length)} unit</div>
            <div style="background:#fff8f3;border-left:3px solid #E35410;padding:8px 10px;font-size:12px">Data K3 Disnaker untuk perusahaan ini hanya menyebut <b>total ${fmt(k3List.length)} unit</b>${jenisList.length ? `, dengan kategori: ${jenisList.map(esc).join(', ')}` : ''} — tanpa rincian per unit (no. registrasi, merk, tipe, tahun). Rincian per unit akan muncul di sini begitu unitnya masuk lewat SPOPD atau Register Alat K3 (Impor Data › blok 7).</div>`;
        }
        return out || '<div style="font-size:12px;color:#64748b;margin-top:10px">-</div>';
      })()}
      ${g.dariRegister ? '' : `<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;font-weight:800">Catatan K3 asli (${fmt((g.entri || []).length)})</summary>
      ${(g.entri || []).map(e => `<div style="border-left:3px solid #E35410;background:#f8fafc;padding:8px 10px;margin:6px 0;border-radius:4px">
         <div style="font-weight:800;font-size:13px">${fmt(+e.unit || 0)} unit · ${vK3(e.keg)}</div>
         <div style="font-size:12px;margin-top:2px">Jenis alat/komoditas: ${vK3(e.sek)}</div>
         <div style="font-size:12px">Kecamatan: ${vK3(e.kec)} · Sumber: ${vK3(e.src)}</div>
         <div style="font-size:12px">Kontak: ${vK3(e.kon)}</div>
         ${e._k && e._k !== g.nama ? `<div style="font-size:11px;color:#64748b">Tercatat di K3 sebagai: ${esc(e._k)}</div>` : ''}</div>`).join('') || '<div style="color:#64748b;font-size:12px">-</div>'}</details>` }
      <div style="font-size:12px;font-weight:800;margin:14px 0 4px">Data perusahaan${c ? ' (Database Potensi)' : ''}</div>
      ${baris('Badan usaha', vK3(c && c.bu))}${baris('Alamat', vK3((c && c.a) || (regPerPerusahaan().get(coreOf(g.nama)) && (regPerPerusahaan().get(coreOf(g.nama)).rows.find(x => x[RG.A]) || [])[RG.A])))}${baris('Kecamatan', vK3(c && c.k))}${baris('Jenis usaha', vK3(c && c.j))}${baris('Contact person', vK3(c && c.cp))}${baris('Telepon', vK3((c && c.tel) || kontakK3[0]))}${baris('Email', vK3(c && c.em))}
      ${kontakK3.length ? baris('Kontak dari K3', kontakK3.map(esc).join('<br>')) : ''}
      ${!c ? '<div style="font-size:11px;color:#64748b;margin-top:4px">Perusahaan ini belum ada di menu Perusahaan / Database Potensi.</div>' : ''}
    </div>`;
  } catch (err) { console.error('v119: rincian K3 gagal', err); }
}
function tutupDetailK3() { const ov = document.getElementById('k3_detail'); if (ov) ov.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') tutupDetailK3(); });
document.addEventListener('click', e => {
  if (e.target.id === 'k3_det_tutup' || e.target.id === 'k3_detail') { tutupDetailK3(); return; }
  const tu = e.target.closest && e.target.closest('#k3_detail tr[data-k3du]');
  if (tu && K3S.unitDet && K3S.unitDet[+tu.dataset.k3du]) { bukaDetailUnitK3(K3S.unitDet[+tu.dataset.k3du]); return; }
  const tr = e.target.closest && e.target.closest('#k3_tabel tr[data-k3i]');
  if (tr && K3S.tampil && K3S.tampil[+tr.dataset.k3i]) { bukaDetailK3(K3S.tampil[+tr.dataset.k3i]); return; }
  const kartu = e.target.closest && e.target.closest('#ab_k3_kartu');
  if (kartu) { K3S.open = !K3S.open; pasangPanelK3(); const p = document.getElementById('ab_k3_panel'); if (p && K3S.open) p.scrollIntoView({ block: 'nearest' }); return; }
  if (e.target.id === 'k3_tutup') { K3S.open = false; pasangPanelK3(); return; }
  const a = e.target.closest && e.target.closest('[data-k3wp]');
  if (a) { e.preventDefault(); tutupDetailK3(); V_ABSel = a.dataset.k3wp; if (typeof switchView === 'function') switchView('ablist'); if (typeof renderABList === 'function') renderABList(); }
});
const _k3f = { k3_q: 'q', k3_kec: 'kec', k3_src: 'src', k3_st: 'st', k3_min: 'min', k3_urut: 'urut' };
['input', 'change'].forEach(ev => document.addEventListener(ev, e => { const f = e.target && _k3f[e.target.id]; if (!f) return; K3S[f] = f === 'min' ? +e.target.value : e.target.value; isiTabelK3(); }));
if (typeof renderABDash === 'function') { const _rd118 = renderABDash; renderABDash = function () { const r = _rd118.apply(this, arguments); try { if (K3S.open) pasangPanelK3(); } catch (e) { console.error('v118: panel K3 gagal', e); } return r; }; }

/* ---------------------------------------------------------------------------
   12. v122: Register Alat K3 (uji riksa) -> hanya alamat Samarinda -> tampil di detail perusahaan pengguna
   --------------------------------------------------------------------------- */
const K3R = { rows: [], meta: null, err: '', busy: false, at: 0, ver: 0, hasil: null };
const K3R_LS = 'sipotda_k3reg_v1';
try { const j = JSON.parse(localStorage.getItem(K3R_LS) || 'null'); if (j && Array.isArray(j.rows)) { K3R.rows = j.rows; K3R.meta = j.meta || null; } } catch (e) {}
/* baris tersimpan ringkas: [perusahaan pengguna, alamat, alat K3, jenis, pemasang, no seri, tahun pasang, tgl uji riksa, tgl berlaku, wilayah, sheet] */
const RG = { N: 0, A: 1, K: 2, J: 3, P: 4, S: 5, T: 6, U: 7, B: 8, W: 9, Y: 10 };
const BLN = { JANUARI: 1, JAN: 1, JANUARY: 1, FEBRUARI: 2, PEBRUARI: 2, FEB: 2, FEBRUARY: 2, MARET: 3, MAR: 3, MARCH: 3, APRIL: 4, APR: 4, MEI: 5, MAY: 5, JUNI: 6, JUN: 6, JUNE: 6, JULI: 7, JUL: 7, JULY: 7, AGUSTUS: 8, AGU: 8, AGT: 8, AUG: 8, AUGUST: 8, SEPTEMBER: 9, SEP: 9, SEPT: 9, OKTOBER: 10, OKT: 10, OCT: 10, OCTOBER: 10, NOVEMBER: 11, NOPEMBER: 11, NOV: 11, DESEMBER: 12, DES: 12, DEC: 12, DECEMBER: 12 };
const NAMA_BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tglIndo = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${NAMA_BLN[+m[2] - 1]} ${m[1]}` : '-'; };
const isoOK = (y, m, d) => (y >= 2000 && y <= 2035 && m >= 1 && m <= 12 && d >= 1 && d <= 31) ? y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0') : '';
function tglK3(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) { const t = V_tglSheetjs(v); return isoOK(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  if (typeof v === 'number') { if (v < 30000 || v > 60000) return ''; const d = new Date(Math.round((v - 25569) * 86400000)); return isoOK(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
  const s = String(v).toUpperCase().replace(/\s+/g, ' ').trim(); if (!s || s === '-') return '';
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return isoOK(+m[1], +m[2], +m[3]);
  m = /(\d{1,2})\s*[\/.]\s*(\d{1,2})\s*[\/.]\s*(\d{4})/.exec(s); if (m) return isoOK(+m[3], +m[2], +m[1]);
  m = /(\d{1,2})\s*(?:-\s*\d{1,2}\s*)?-?\s*([A-Z]{3,10})\.?\s*-?\s*,?\s*(\d{4})/.exec(s); if (m && BLN[m[2]]) return isoOK(+m[3], BLN[m[2]], +m[1]);
  m = /([A-Z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s); if (m && BLN[m[1]]) return isoOK(+m[3], BLN[m[1]], +m[2]);
  return '';
}
const nkR = t => String(t === null || t === undefined ? '' : t).toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const bersihR = t => { const x = String(t === null || t === undefined ? '' : t).replace(/\s+/g, ' ').trim(); return (x === '-' || /^-+$/.test(x)) ? '' : x; };
function petaKolomReg(row) {
  const col = {};
  row.forEach((c, j) => {
    const x = nkR(c); if (!x) return;
    if (col.n === undefined && x.indexOf('PERUSAHAAN PENGGUNA') === 0) col.n = j;
    else if (col.a === undefined && x === 'ALAMAT') col.a = j;
    else if (col.k === undefined && x === 'ALAT K3') col.k = j;
    else if (col.j === undefined && x === 'JENIS') col.j = j;
    else if (col.p === undefined && x.indexOf('PERUSAHAAN PEMASANG') === 0) col.p = j;
    else if (col.s === undefined && (x.indexOf('NO SERI') === 0 || x.indexOf('NOMOR SERI') === 0)) col.s = j;
    else if (col.t === undefined && x.indexOf('TAHUN PEMASANGAN') === 0) col.t = j;
    else if (col.u === undefined && x.indexOf('TANGGAL UJI RIKSA') === 0) col.u = j;
    else if (col.b === undefined && x.indexOf('TANGGAL BERLAKU') === 0) col.b = j;
    else if (col.w === undefined && x === 'WILAYAH') col.w = j;
  });
  return col;
}
const KEC_SMD = ['SAMARINDA ULU', 'SAMARINDA UTARA', 'SAMARINDA KOTA', 'SAMARINDA SEBERANG', 'SUNGAI KUNJANG', 'PALARAN', 'LOA JANAN ILIR', 'SAMBUTAN', 'SUNGAI PINANG', 'LOA BAKUNG', 'SUNGAI KAPIH'];
const KEC_TEGAS = ['PALARAN', 'SUNGAI KUNJANG', 'LOA JANAN ILIR', 'SAMBUTAN', 'LOA BAKUNG', 'SUNGAI KAPIH'];      /* cukup disebut untuk dianggap di Samarinda */
function alamatSamarinda(a) { const x = nkR(a); if (!x) return 0; if (x.indexOf('SAMARINDA') >= 0) return 1; return KEC_TEGAS.some(k => x.indexOf(k) >= 0) ? 2 : 0; }
function kecDariAlamat(a) { const x = nkR(a); const k = KEC_SMD.find(k => x.indexOf(k) >= 0); return k ? k.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : 'Tidak Teridentifikasi'; }
const HEAVY_RE = /EXCAVATOR|BULLDOZER|\bDOZER\b|LOADER|GRADER|CRANE|ROLLER|COMPACTOR|FORKLIFT|BACKHOE|DUMP TRUCK|TRUCK MIXER|DRILLING RIG|PAVER|FINISHER|TELEHANDLER|CRAWLER|GANTRY|HOIST|WINCH/;
function alberK3(kat, jenis) { const k = nkR(kat); if (k.indexOf('ANGKAT') >= 0 && k.indexOf('BANTU') < 0) return true; return HEAVY_RE.test(nkR(jenis)); }
function bacaRegisterK3(wb, opsi) {
  opsi = opsi || {}; const kept = [], seen = new Set(), st = { sheet: [], baca: 0, samarinda: 0, kecSaja: 0, alber: 0, tanpaTgl: 0, dobel: 0 };
  wb.SheetNames.forEach(sn => {
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }); if (!raw.length) return;
    let hi = -1, col = null;
    for (let i = 0; i < Math.min(raw.length, 12) && hi < 0; i++) { const c = petaKolomReg(raw[i] || []); if (c.n !== undefined && c.j !== undefined) { hi = i; col = c; } }
    if (hi < 0) {   /* lembar tanpa judul kolom (mis. "TIM 1"): urutan kolom tetap */
      const r0 = raw.find(r => r && String(r[1] || '').trim() && tglK3(r[11])); if (!r0) return;
      col = { n: 1, a: 2, j: 3, s: 5, t: 6, p: 7, u: 11, b: 12, w: 13 };
    }
    st.sheet.push(String(sn).trim());
    for (let r = hi + 1; r < raw.length; r++) {
      const row = raw[r]; if (!row) continue;
      const g = k => col[k] === undefined ? '' : row[col[k]];
      const nama = bersihR(g('n')); if (!nama) continue;
      st.baca++;
      const al = alamatSamarinda(g('a')); if (!al) continue;
      st.samarinda++; if (al === 2) st.kecSaja++;
      const kat = bersihR(g('k')), jenis = bersihR(g('j'));
      if (opsi.hanyaAlber && !alberK3(kat, jenis)) continue;
      st.alber++;
      const uji = tglK3(g('u')); if (!uji) st.tanpaTgl++;
      const th = String(g('t')).match(/(19|20)\d{2}/), seri = bersihR(g('s'));
      const rec = [nama, bersihR(g('a')), kat, jenis, bersihR(g('p')), seri, th ? +th[0] : '', uji, tglK3(g('b')), bersihR(g('w')), String(sn).trim()];
      const sr = idSeri(seri);
      if (sr) { const k = nkR(nama) + '|' + nkR(jenis) + '|' + sr + '|' + uji; if (seen.has(k)) { st.dobel++; continue; } seen.add(k); }   /* baris persis sama (seri sama) dibuang; tanpa seri tidak dibuang: itu unit terpisah */
      kept.push(rec);
    }
  });
  return { rows: kept, stat: st };
}
function idSeri(s) { const x = nkR(s).replace(/ /g, ''); return (x.length >= 3 && !/^0+$/.test(x)) ? x : ''; }
/* indeks per perusahaan pengguna (nama ditautkan lewat inti nama, jadi PT/CV/titik/pola nama diabaikan) */
let K3RI = { sig: '', map: new Map() };
function regPerPerusahaan() {
  const sig = K3R.ver + ':' + K3R.rows.length + ':' + aliasN() + ':' + COMPANIES.length;
  if (K3RI.sig === sig) return K3RI.map;
  const per = new Map(), memo = new Map();
  K3R.rows.forEach(r => { let c = memo.get(r[RG.N]); if (c === undefined) { c = coreOf(r[RG.N]) || ''; memo.set(r[RG.N], c); } if (!c) return; let o = per.get(c); if (!o) per.set(c, o = { nama: '', rows: [], nm: new Map() }); o.rows.push(r); o.nm.set(r[RG.N], (o.nm.get(r[RG.N]) || 0) + 1); });
  per.forEach(o => { const top = Array.from(o.nm.keys()).sort((a, b) => o.nm.get(b) - o.nm.get(a))[0]; o.nama = V_namaBersih(top) || top; });
  K3RI = { sig, map: per }; return per;
}
function unitDistinctReg(rows) {
  const byJ = new Map();
  rows.forEach(r => { const j = nkR(r[RG.J]) || '?'; let o = byJ.get(j); if (!o) byJ.set(j, o = { nama: r[RG.J] || 'Alat K3', seri: new Set(), noSeri: new Map() }); const s = idSeri(r[RG.S]); if (s) o.seri.add(s); else { const y = String(r[RG.U] || '').slice(0, 4); o.noSeri.set(y, (o.noSeri.get(y) || 0) + 1); } });
  const per = []; let total = 0;
  byJ.forEach(o => { const n = o.seri.size + (o.noSeri.size ? Math.max.apply(null, Array.from(o.noSeri.values())) : 0); total += n; per.push({ jenis: o.nama, n }); });
  return { total, per };
}
/* kelompok tampilan: jenis alat + tanggal uji riksa -> jumlah alat */
function kelompokReg(rows) {
  const g = new Map();
  rows.forEach(r => { const k = nkR(r[RG.J]) + '|' + r[RG.U]; let o = g.get(k); if (!o) g.set(k, o = { jenis: r[RG.J] || r[RG.K] || '-', uji: r[RG.U] || '', berlaku: r[RG.B] || '', nama: r[RG.N], units: [] }); o.units.push(r); });
  return Array.from(g.values()).sort((a, b) => (b.uji || '').localeCompare(a.uji || '') || a.jenis.localeCompare(b.jenis));
}
function tabelRegisterK3(namaK3) {
  const o = regPerPerusahaan().get(coreOf(namaK3));
  if (!K3R.rows.length) return `<div style="font-size:12px;font-weight:800;margin:14px 0 4px">Register uji riksa K3</div><div style="font-size:12px;color:#64748b">Belum ada data register. Impor berkas register alat K3 di Impor Data › blok 7.</div>`;
  if (!o) return `<div style="font-size:12px;font-weight:800;margin:14px 0 4px">Register uji riksa K3</div><div style="font-size:12px;color:#64748b">Perusahaan ini tidak ada di register (2020–2026) untuk alamat di Samarinda.</div>`;
  const grup = kelompokReg(o.rows), namaTampil = n => esc(V_namaBersih(n) || n), S = v => esc(v === null || v === undefined || String(v).trim() === '' ? '-' : String(v).trim());
  const uniq = unitDistinctReg(o.rows), alamat = (o.rows.find(r => r[RG.A]) || [])[RG.A];
  return `<div style="font-size:12px;font-weight:800;margin:14px 0 4px">Register uji riksa K3 (${S((K3R.meta && K3R.meta.tahun) || '2020–2026')}) · perusahaan pengguna</div>
    <div style="font-size:11px;color:#64748b;margin-bottom:4px">${fmt(o.rows.length)} catatan uji riksa · perkiraan ${fmt(uniq.total)} unit berbeda (alat yang sama diuji ulang tiap periode). Alamat di register: ${S(alamat)}. Klik baris untuk melihat tiap unitnya.</div>
    <table class="vtable" style="font-size:11px"><thead><tr><th>Perusahaan pengguna</th><th>Jenis alat</th><th>Jumlah alat</th><th>Tanggal uji riksa</th></tr></thead><tbody>${grup.map((x, i) => `<tr data-k3reg="${i}" style="cursor:pointer"><td>${namaTampil(x.nama)}</td><td>${S(x.jenis)}</td><td class="num"><b>${fmt(x.units.length)}</b></td><td>${esc(tglIndo(x.uji))}</td></tr>
      <tr class="k3reg-unit" style="display:none"><td colspan="4" style="background:#f8fafc"><table class="vtable" style="font-size:10.5px"><thead><tr><th>No. seri</th><th>Tahun pasang</th><th>Pemasang / merk</th><th>Berlaku sampai</th><th>Alat K3</th></tr></thead><tbody>${x.units.map(u => `<tr><td>${S(u[RG.S])}</td><td>${S(u[RG.T])}</td><td>${S(u[RG.P])}</td><td>${esc(tglIndo(u[RG.B]))}</td><td>${S(u[RG.K])}</td></tr>`).join('')}</tbody></table></td></tr>`).join('')}</tbody></table>`;
}
document.addEventListener('click', e => { const tr = e.target.closest && e.target.closest('tr[data-k3reg]'); if (!tr) return; const nx = tr.nextElementSibling; if (nx && nx.classList.contains('k3reg-unit')) nx.style.display = nx.style.display === 'none' ? '' : 'none'; });
/* perusahaan yang hanya ada di register (belum ada di data K3 bawaan) ikut masuk daftar kartu K3 */
function grupRegisterSaja(sudahCore) {
  const out = [];
  regPerPerusahaan().forEach((o, c) => {
    if (sudahCore.has(c)) return;
    const u = unitDistinctReg(o.rows); if (u.total <= 0) return;
    const alamat = (o.rows.find(r => r[RG.A]) || [])[RG.A] || '', kec = kecDariAlamat(alamat);
    out.push({ nama: o.nama.toUpperCase(), unit: u.total, kec: [kec], src: ['Register K3'], jenis: u.per.map(x => x.jenis).slice(0, 6), kontak: '',
      entri: u.per.map(x => ({ keg: 'Pemilik Alat Berat (K3)', sek: x.jenis, unit: x.n, src: 'Register K3', kec, kon: '' })) });
  });
  return out;
}
/* penyimpanan: lokal + Supabase (supabase_v122_register_k3.sql) */
function simpanLokalReg() { try { localStorage.setItem(K3R_LS, JSON.stringify({ rows: K3R.rows, meta: K3R.meta })); return true; } catch (e) { return false; } }
function hashReg(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
async function k3RegMuat(force) {
  if (!srvOn() || K3R.busy) return;
  if (!force && Date.now() - K3R.at < 60000) return;
  K3R.busy = true;
  try {
    const r = await V_apRPC('k3_register_muat', {}); K3R.at = Date.now();
    if (r && Array.isArray(r.rows) && r.rows.length) { K3R.rows = r.rows; K3R.meta = r.meta || K3R.meta; K3R.ver++; K3G = null; K3M.sig = ''; simpanLokalReg(); pasangImporRegisterK3(); }
  } catch (e) { console.error('v122: muat register K3 gagal', e); }
  K3R.busy = false;
}
async function simpanRegisterK3(hasil, namaFile, tahun) {
  const out = document.getElementById('k3r_hasil'), pesan = t => { if (out) out.innerHTML = t; };
  if (K3R.rows.length && !confirm(`Ganti data register yang sudah ada (${K3R.rows.length} baris) dengan ${hasil.rows.length} baris dari ${namaFile}?`)) return;
  K3R.rows = hasil.rows; K3R.meta = { file: namaFile, tgl: todayStr(), n: hasil.rows.length, tahun: tahun || '', sheet: hasil.stat.sheet.join(', ') }; K3R.ver++; K3G = null; K3M.sig = ''; K3R.err = '';
  const lokal = simpanLokalReg(); let server = 'tidak dipakai';
  if (srvOn()) {
    pesan('Menyimpan ke Supabase…'); let masuk = 0, gagal = false; const hitung = new Map();
    const kirim = hasil.rows.map(r => { const b = r.join('|'), n = (hitung.get(b) || 0) + 1; hitung.set(b, n); return { kunci: hashReg(b) + '-' + n, d: r }; });
    for (let i = 0; i < kirim.length; i += 400) {
      const h = await V_apRPC('k3_register_simpan', { p_rows: kirim.slice(i, i + 400), p_kosongkan: i === 0, p_meta: K3R.meta });
      if (!h) { gagal = true; break; } masuk += kirim.slice(i, i + 400).length;
    }
    server = gagal ? 'gagal' : 'tersimpan'; if (gagal) K3R.err = 'Gagal menyimpan ke Supabase (fungsi belum ada?). Jalankan supabase_v122_register_k3.sql di SQL Editor lalu impor ulang. Data tetap tersimpan di browser ini.';
  }
  pesan(`✅ ${fmt(hasil.rows.length)} baris register disimpan${lokal ? '' : ' (penyimpanan browser penuh)'} · Supabase: ${server}. Buka kartu "Alat Berat Menurut K3", klik perusahaannya untuk melihat register uji riksa.`);
  pasangImporRegisterK3(); segarkanAB();
}
function pilihRegisterK3(file) {
  const out = document.getElementById('k3r_hasil'); if (!out) return;
  if (typeof XLSX === 'undefined') { out.innerHTML = '<div class="nj-msg e">Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet lalu muat ulang halaman.</div>'; return; }
  const opsi = { hanyaAlber: !!(document.getElementById('k3r_alber') || {}).checked };
  out.innerHTML = `<div class="nj-mini">Membaca <b>${esc(file.name)}</b>… (berkas besar, bisa beberapa detik)</div>`;
  const rd = new FileReader();
  rd.onload = () => setTimeout(() => {
    try {
      const wb = XLSX.read(rd.result, { type: 'array' }), hasil = bacaRegisterK3(wb, opsi), st = hasil.stat;
      const per = new Set(); hasil.rows.forEach(r => per.add(coreOf(r[RG.N])));
      const tg = hasil.rows.map(r => r[RG.U]).filter(Boolean).sort(), tahun = tg.length ? tg[0].slice(0, 4) + '–' + tg[tg.length - 1].slice(0, 4) : '';
      K3R.hasil = { hasil, nama: file.name, tahun };
      const contoh = kelompokReg(hasil.rows).slice(0, 6);
      out.innerHTML = `<div class="sumstrip" style="margin-top:10px"><b>${esc(file.name)}</b><span class="sv">${st.sheet.length} sheet terbaca (${esc(st.sheet.join(', '))})</span><span class="sv">${fmt(st.baca)} baris perusahaan pengguna</span>
        <span class="sv">${fmt(st.samarinda)} beralamat Samarinda${st.kecSaja ? ` (${fmt(st.kecSaja)} hanya menyebut kecamatan Samarinda)` : ''}</span>
        <span class="sv" style="color:var(--green)">${fmt(hasil.rows.length)} baris akan disimpan · ${fmt(per.size)} perusahaan${opsi.hanyaAlber ? ' · hanya alat berat' : ' · semua alat K3'}</span>
        ${st.dobel ? `<span class="sv">${fmt(st.dobel)} baris kembar (seri sama) dibuang</span>` : ''}${st.tanpaTgl ? `<span class="sv" style="color:var(--red)">${fmt(st.tanpaTgl)} baris tanggal uji riksanya tidak terbaca</span>` : ''}</div>
        ${contoh.length ? `<div style="font-size:11.5px;margin-top:8px"><b>Contoh tampilan di detail</b></div><table class="vtable" style="font-size:11px"><thead><tr><th>Perusahaan pengguna</th><th>Jenis alat</th><th>Jumlah alat</th><th>Tanggal uji riksa</th></tr></thead><tbody>${contoh.map(x => `<tr><td>${esc(V_namaBersih(x.nama) || x.nama)}</td><td>${esc(x.jenis)}</td><td class="num">${fmt(x.units.length)}</td><td>${esc(tglIndo(x.uji))}</td></tr>`).join('')}</tbody></table>` : ''}
        <button class="fbtn pri" id="k3r_simpan" data-adm="1" style="margin-top:8px"${hasil.rows.length ? '' : ' disabled'}>💾 Simpan ${fmt(hasil.rows.length)} baris</button>`;
      const b = document.getElementById('k3r_simpan'); if (b) b.onclick = () => simpanRegisterK3(K3R.hasil.hasil, K3R.hasil.nama, K3R.hasil.tahun);
    } catch (err) { out.innerHTML = `<div class="nj-msg e">Gagal membaca berkas: ${esc(err.message)}</div>`; }
  }, 60);
  rd.onerror = () => { out.innerHTML = '<div class="nj-msg e">Berkas tidak bisa dibaca.</div>'; };
  rd.readAsArrayBuffer(file);
}
function pasangImporRegisterK3() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  const lama = document.getElementById('k3reg_imp_blk'), hasilLama = lama && document.getElementById('k3r_hasil') ? document.getElementById('k3r_hasil').innerHTML : ''; if (lama) lama.remove();
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'k3reg_imp_blk'; const m = K3R.meta;
  sec.innerHTML = `<h3>7 · Register Alat K3 (uji riksa) <span class="tag due" style="font-size:10px">BARU</span></h3>
    <div class="d">Berkas register alat K3 (sheet per tahun 2020–2026; kolom Perusahaan Pengguna, Alamat, Alat K3, Jenis, No. Seri, Tahun Pemasangan, Tanggal Uji Riksa, dst.). Hanya baris yang <b>alamat perusahaan penggunanya di Samarinda</b> yang disimpan. Hasilnya tampil di detail perusahaan pada kartu "Alat Berat Menurut K3": perusahaan pengguna, jenis alat, jumlah alat, tanggal uji riksa.</div>
    ${K3R.err ? `<div class="nj-msg e">${esc(K3R.err)}</div>` : ''}
    <div class="vbar"><label style="font-size:12px;display:flex;gap:6px;align-items:center"><input type="checkbox" id="k3r_alber" checked data-adm="1"> Hanya alat berat (pesawat angkat-angkut, excavator, bulldozer, crane, forklift, dan sejenisnya)</label><input type="file" id="k3r_file" accept=".xlsx,.xls" data-adm="1" style="flex:1 1 260px"></div>
    <div id="k3r_hasil">${hasilLama}</div>
    <div class="nj-mini" style="margin-top:6px">${m ? `Tersimpan: <b>${fmt(K3R.rows.length)}</b> baris dari <b>${fmt(regPerPerusahaan().size)}</b> perusahaan · ${esc(m.file || '')} (${esc(m.tgl || '')})` : 'Belum ada data register.'}</div>`;
  const b6 = document.getElementById('pergub_imp_blk'); if (b6) b6.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  const f = sec.querySelector('#k3r_file'); if (f) f.onchange = e => { const fl = e.target.files[0]; e.target.value = ''; if (fl) pilihRegisterK3(fl); };
  const b = sec.querySelector('#k3r_simpan'); if (b && K3R.hasil) b.onclick = () => simpanRegisterK3(K3R.hasil.hasil, K3R.hasil.nama, K3R.hasil.tahun);
}
setTimeout(() => { try { k3RegMuat(true); } catch (e) {} }, 3500);

/* setiap daftar perusahaan dibangun ulang, peta pengenalan nama ikut disegarkan (tanpa menunggu) */
if (typeof buildCompanies === 'function') { const _bc = buildCompanies; buildCompanies = function () { const r = _bc.apply(this, arguments); try { ROOT.V_V108_RESET_LK(); KP_CACHE0(); } catch (e) {} return r; }; }
ROOT.V_V102_API = { K3R, bacaRegisterK3, tglK3, alamatSamarinda, regPerPerusahaan, kelompokReg, resetK3: () => { K3G = null; K3M.sig = ''; }, grupK3, petaStatusK3, gabungWPKembar, kunciKolomU, nkU, bacaUnitWP, unitDariItemPdf, dwpBaca, DWP, dwpEkspor, dwpPaketTersimpan, bersihkanLaporanOtomatis, rapikanData, unitTerdataAB, tampilUnitAB, sinkronFormMatriks, unitPantauAB, hitungMonAB, hitungMonAP, renderMonAB, renderMonAP, bacaRekapSKPD, editPenetapan, editSPOPD, bukaFormManual, coreKey, pecahNama, coreOf, cariSerupa, kandidatMirip, analisisTautWP, pgMuat, cocokNJAB, perUsahaNJAB, bacaPergubSheet, pilihPergub, pasangImporPergub, PG, sinkronWP, parseRp, realisasi, tGet, T, terapkanLaporan, analisisLaporan, wpBelumTertaut, tautkanKePerusahaan, calonList, kumpulUnitAB, njabKeys, tahunLaporan, pasangWidget, tSimpan, tambahDataUnitAB, tambahDetailAB, sinkronNJAB, statusNJAB, tMuat };
})();
