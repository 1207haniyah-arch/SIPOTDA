window.SIPOTDA_VERSI = "v68";
/* ===========================================================================
   SIPOTDA v68 -- PENGAJUAN NJAB (menu Alat Berat)
   ---------------------------------------------------------------------------
   - Impor Excel daftar pengajuan NJAB (blok "5" di Alat Berat > Impor Data).
   - Diimpor berulang boleh: hari ini 10, besok 20 dengan 10 pertama sama ->
     hasilnya 20, bukan 30. Pengajuan dikenali lewat kunci (No. Pengajuan,
     kalau tidak ada No. Registrasi, kalau tidak ada gabungan perusahaan+jenis+
     merk/type+tahun+rangka+mesin). Kunci yang dipakai ditampilkan di pratinjau.
   - SEMUA kolom di Excel disimpan apa adanya, jadi rincian menampilkan isi
     baris seperti di berkas, walau nama kolomnya tak dikenali.
   - Sumber kebenaran = Supabase (supabase_njab_pengajuan.sql); localStorage
     hanya cache. Menulis hanya admin. Bila server menolak/putus, tampilan tidak
     diubah dan tidak ada simpan-diam-diam ke lokal.
   - Pengajuan yang hilang dari berkas berikutnya TIDAK dihapus otomatis; hanya
     ditandai "tidak di impor terakhir".
   =========================================================================== */
(function () {
'use strict';
const ROOT = (typeof window !== 'undefined') ? window : globalThis;
ROOT.V_NJAB_API = ROOT.V_NJAB_API || {};
const KEY = 'sipotda_njab_v1', LOKALKEY = KEY + '_lokal', BATCH = 500;

const T = v => String(v === null || v === undefined ? '' : v).trim();
const norm = v => T(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const hn = v => T(v).toLowerCase().replace(/[^a-z0-9]+/g, '');

/* ---------------------------------------------------------------------------
   1. PEMBACA EXCEL (lentur terhadap nama kolom)
   --------------------------------------------------------------------------- */
const FIELDS = [   /* urutan = prioritas pemetaan */
  ['noPengajuan', 'No. Pengajuan', ['nopengajuan', 'nomorpengajuan', 'nopermohonan', 'nomorpermohonan', 'noberkas', 'nomorberkas', 'idpengajuan', 'notiket', 'nousulan', 'nomorusulan'], /^(no|nomor|id|kode)(pengajuan|permohonan|berkas|tiket|usulan)/],
  ['noReg', 'No. Registrasi', ['noregistrasi', 'nomorregistrasi', 'noreg', 'nomorreg', 'registrasi'], /^(no|nomor)(registrasi|reg)/],
  ['perusahaan', 'Perusahaan', ['namaperusahaan', 'perusahaan', 'wajibpajak', 'namawp', 'namawajibpajak', 'namapemilik', 'pemilik', 'pemohon', 'namapemohon', 'namapt', 'nama'], null],
  ['jenis', 'Jenis', ['jenis', 'jenisalatberat', 'jenisalat', 'jenisunit', 'jenisab'], null],
  ['merkType', 'Merk/Type', ['merktype', 'merektype', 'merkatautype', 'merekatautype', 'merkdantype', 'merekdantype'], null],
  ['merk', 'Merk', ['merk', 'merek'], null],
  ['type', 'Type', ['type', 'tipe', 'model'], null],
  ['tahun', 'Tahun', ['tahun', 'tahunpembuatan', 'tahunbuat', 'thnbuat', 'thnpembuatan', 'tahunpembuat', 'tahunrakit'], null],
  ['rangka', 'No. Rangka', ['norangka', 'nomorrangka', 'rangka', 'noserirangka', 'nochassis', 'chassis'], null],
  ['mesin', 'No. Mesin', ['nomesin', 'nomormesin', 'mesin', 'engine', 'noseri'], null],
  ['tglPengajuan', 'Tgl Pengajuan', ['tanggalpengajuan', 'tglpengajuan', 'tanggalpermohonan', 'tglpermohonan', 'tanggalusulan', 'tglusulan', 'tanggal', 'tgl'], null],
  ['status', 'Status', ['status', 'statuspengajuan', 'statuspermohonan', 'statusproses'], null],
  ['njab', 'NJAB diajukan', ['njab', 'njabdiajukan', 'nilainjab', 'njabusulan', 'njabpengajuan', 'njabyangdiajukan'], null]
];
const LABEL = {}; FIELDS.forEach(f => { LABEL[f[0]] = f[1]; });

function petakan(headerRow) {
  const hs = headerRow.map(hn), used = new Set(), map = {};
  FIELDS.forEach(([f, , exact, re]) => {
    let idx = hs.findIndex((h, i) => !used.has(i) && h && exact.indexOf(h) >= 0);
    if (idx < 0 && re) idx = hs.findIndex((h, i) => !used.has(i) && h && re.test(h));
    if (idx >= 0) { used.add(idx); map[f] = idx; }
  });
  return map;
}
const ID_BULAN = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 };
const p2 = n => String(n).padStart(2, '0');
function tglIso(v) {          /* sama semantiknya dengan V_parseTglFleks di aplikasi */
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) { const t = V_tglSheetjs(v); return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/)) && ID_BULAN[m[2].toLowerCase()]) return m[3] + '-' + p2(ID_BULAN[m[2].toLowerCase()]) + '-' + p2(m[1]);
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) return m[3] + '-' + p2(m[2]) + '-' + p2(m[1]);
  if (/^\d{4,6}$/.test(s) && +s > 20000 && +s < 80000) { const b = new Date(Date.UTC(1899, 11, 30)); b.setUTCDate(b.getUTCDate() + (+s)); return b.getUTCFullYear() + '-' + p2(b.getUTCMonth() + 1) + '-' + p2(b.getUTCDate()); }
  return null;
}
function numOf(v) {
  if (typeof v === 'number') return v;
  let s = T(v).replace(/[Rr]p\.?/g, '').replace(/\s/g, ''); if (!s) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');      /* 1.500.000 atau 1.500.000,50 (format Indonesia) */
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');                    /* 1,500,000 atau 1,500,000.50 */
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');                                       /* 12,5 */
  else s = s.replace(/,/g, '');
  const n = parseFloat(s); return isNaN(n) ? null : n;
}
function cell(v) { if (v instanceof Date && !isNaN(v)) return tglIso(v); return typeof v === 'number' ? v : T(v).replace(/\s+/g, ' '); }

/* baris mentah (array of array) -> {header, headerRow, map} atau null */
function cariHeader(raw) {
  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const r = raw[i] || [], map = petakan(r.map(x => T(x)));
    if (Object.keys(map).length >= 2) return { i, map, headers: r.map(x => T(x).replace(/\s+/g, ' ')) };
  }
  return null;
}
function kunciBaris(f) {
  if (f.noPengajuan) return 'P|' + norm(f.noPengajuan);
  if (f.noReg) return 'R|' + norm(f.noReg);
  const mt = f.merkType || [f.merk, f.type].filter(Boolean).join(' ');
  const ciri = [f.jenis, mt, f.rangka, f.mesin].some(x => T(x));
  if (!T(f.perusahaan) || !ciri) return null;
  return 'K|' + [norm(f.perusahaan), norm(f.jenis), norm(mt), T(f.tahun), norm(f.rangka), norm(f.mesin)].join('|');
}
const TIPE_KUNCI = { P: 'No. Pengajuan', R: 'No. Registrasi', K: 'perusahaan + jenis + merk/type + tahun + rangka + mesin' };

/* seluruh workbook -> {rows:[{k,nama,f,c}], sheets:[...], dilewati:[...], skipped:[...], ...}  (rows berurutan seperti di berkas) */
function bacaWorkbook(XLSX, wb) {
  const out = { rows: [], sheets: [], sheetLewat: [], skipped: [], dupFile: [], tipe: { P: 0, R: 0, K: 0 }, dikenali: [], lain: [], tglAneh: 0, error: '' };
  const lihat = new Map();
  wb.SheetNames.forEach(sn => {
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
    const h = cariHeader(raw);
    if (!h) { out.sheetLewat.push(sn); return; }
    let n = 0;
    const dipakai = new Set(Object.values(h.map));
    h.headers.forEach((hd, i) => { if (dipakai.has(i)) { const f = Object.keys(h.map).find(k => h.map[k] === i); out.dikenali.push(LABEL[f] + ' ← "' + hd + '"'); } else if (hd) out.lain.push(hd); });
    for (let r = h.i + 1; r < raw.length; r++) {
      const row = raw[r] || [];
      if (!row.some(x => T(x) !== '')) continue;
      const rowNo = r + 1, f = {}, c = [], seen = {};
      row.forEach((v, ci) => {
        const val = cell(v); if (val === '' || val === null) return;
        let hd = h.headers[ci] || ('Kolom ' + (ci + 1));
        seen[hd] = (seen[hd] || 0) + 1; if (seen[hd] > 1) hd += ' (' + seen[hd] + ')';
        c.push([hd, val]);
      });
      Object.keys(h.map).forEach(fn => {
        const v = row[h.map[fn]]; if (T(v) === '' && !(v instanceof Date)) return;
        if (fn === 'tglPengajuan') { const t = tglIso(v); if (t) f[fn] = t; else { f[fn] = T(v); out.tglAneh++; } }
        else if (fn === 'njab') { const nn = numOf(v); if (nn !== null) f[fn] = nn; }
        else if (fn === 'tahun') { const s = T(v); f[fn] = /^\d{4}$/.test(s) ? +s : s; }
        else f[fn] = T(v).replace(/\s+/g, ' ');
        if (fn === 'tglPengajuan') { const cc = c.find(x => x[0] === (h.headers[h.map[fn]] || ('Kolom ' + (h.map[fn] + 1)))); if (cc && tglIso(v)) cc[1] = tglIso(v); }
      });
      const awal = T(f.perusahaan || (c[0] && c[0][1]));
      if (/^(jumlah|total|grand total)\b/i.test(awal)) { out.skipped.push({ rowNo, sheet: sn, why: 'baris total' }); continue; }
      const k0 = kunciBaris(f);
      if (!k0) { out.skipped.push({ rowNo, sheet: sn, why: 'tidak ada nomor pengajuan/registrasi dan tidak cukup ciri (perusahaan + jenis/merk/type/rangka/mesin)' }); continue; }
      out.tipe[k0[0]]++;
      const nth = (lihat.get(k0) || 0) + 1; lihat.set(k0, nth);
      if (nth > 1) out.dupFile.push({ rowNo, sheet: sn, k: k0 });
      out.rows.push({ k: nth > 1 ? k0 + '#' + nth : k0, nama: (typeof V_namaBersih === 'function' ? V_namaBersih(T(f.perusahaan)) : T(f.perusahaan)), f, c });
      n++;
    }
    out.sheets.push({ nama: sn, headerRow: h.i + 1, n });
  });
  if (!out.rows.length && !out.sheets.length) out.error = 'nohead';
  return out;
}

/* ---------------------------------------------------------------------------
   2. DATA + RENCANA IMPOR + TERAPKAN
   --------------------------------------------------------------------------- */
const kosong = () => ({ rows: [], imp: 0, riwayat: [] });
const sigC = c => JSON.stringify(c.slice().sort((a, b) => a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0)));
function rencana(N, P) {
  const have = new Map(N.rows.map(r => [r.k, r]));
  const out = { baru: 0, sama: 0, berubah: [], tidakDiFile: 0 }, ada = new Set();
  P.rows.forEach(p => {
    ada.add(p.k); const ex = have.get(p.k);
    if (!ex) out.baru++;
    else if (sigC(ex.c) === sigC(p.c)) out.sama++;
    else {
      const a = new Map(ex.c), b = new Map(p.c), kolom = [];
      new Set([...a.keys(), ...b.keys()]).forEach(hd => { if (a.get(hd) !== b.get(hd)) kolom.push(hd); });
      out.berubah.push({ nama: p.nama, k: p.k, kolom });
    }
  });
  N.rows.forEach(r => { if (!ada.has(r.k)) out.tidakDiFile++; });
  return out;
}
/* kembalikan {N2, kirim}: kirim = SEMUA baris di berkas (baru, sama, berubah) karena impor_id (terakhir terlihat) ikut diperbarui */
function terapkan(N, P, imp) {
  const N2 = { rows: N.rows.map(r => Object.assign({}, r)), imp: Math.max(N.imp || 0, imp), riwayat: (N.riwayat || []).slice() };
  const idx = new Map(N2.rows.map((r, i) => [r.k, i])), kirim = [];
  P.rows.forEach(p => {
    const i = idx.get(p.k);
    if (i === undefined) { const r = { k: p.k, nama: p.nama, i: imp, i0: imp, f: p.f, c: p.c }; idx.set(p.k, N2.rows.length); N2.rows.push(r); kirim.push(r); }
    else { const r = N2.rows[i]; r.nama = p.nama; r.f = p.f; r.c = p.c; r.i = imp; kirim.push(r); }
  });
  return { N2, kirim };
}
const toSrv = r => [r.k, r.nama, r.i, r.i0, { f: r.f, c: r.c }];
function fromSrv(j) {
  const N = kosong();
  if (!j) return N;
  (Array.isArray(j.rows) ? j.rows : []).forEach(a => { const d = (a[4] && typeof a[4] === 'object') ? a[4] : {}; N.rows.push({ k: String(a[0]), nama: T(a[1]), i: +a[2] || 0, i0: +a[3] || 0, f: d.f || {}, c: Array.isArray(d.c) ? d.c : [] }); });
  N.imp = +j.imp || 0; N.riwayat = Array.isArray(j.riwayat) ? j.riwayat : [];
  return N;
}
const deflate = N => ({ v: 1, imp: N.imp, riwayat: N.riwayat, rows: N.rows.map(r => [r.k, r.nama, r.i, r.i0, r.f, r.c]) });
function inflate(j) {
  const N = kosong(); if (!j || !Array.isArray(j.rows)) return N;
  N.rows = j.rows.map(a => ({ k: a[0], nama: a[1], i: a[2], i0: a[3], f: a[4] || {}, c: a[5] || [] }));
  N.imp = +j.imp || 0; N.riwayat = Array.isArray(j.riwayat) ? j.riwayat : [];
  return N;
}
const clone = N => inflate(JSON.parse(JSON.stringify(deflate(N))));
const diffLocal = (L, X) => { const have = new Set(X.rows.map(r => r.k)); const rows = L.rows.filter(r => !have.has(r.k)); return { n: rows.length, rows }; };
const maxI = N => N.rows.reduce((m, r) => Math.max(m, r.i || 0, r.i0 || 0), 0);
const terakhirId = N => N.rows.reduce((m, r) => Math.max(m, r.i || 0), 0);

Object.assign(ROOT.V_NJAB_API, { numOf, bacaWorkbook, rencana, terapkan, toSrv, fromSrv, deflate, inflate, kunciBaris, cariHeader, petakan, tglIso, kosong, diffLocal, norm });
if (typeof module !== 'undefined' && module.exports) module.exports = ROOT.V_NJAB_API;

/* ===========================================================================
   3. TAMPILAN + SINKRON SUPABASE
   =========================================================================== */
if (typeof document === 'undefined' || !document.getElementById('abdashwrap')) return;

const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtI = n => (typeof V_fmt === 'function') ? V_fmt(n) : Number(n).toLocaleString('id-ID');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let LS_OK = true; try { localStorage.setItem('__n', '1'); localStorage.removeItem('__n'); } catch (e) { LS_OK = false; }

let N = kosong(), LOCAL_RAW = null, LOCAL_UNSYNCED = false;
try {
  const raw = LS_OK ? localStorage.getItem(KEY) : null;
  if (raw) { const j = JSON.parse(raw); N = inflate(j); LOCAL_RAW = raw; LOCAL_UNSYNCED = !j.sync && N.rows.length > 0; }
} catch (e) { try { localStorage.setItem(KEY + '_rusak', localStorage.getItem(KEY)); } catch (e2) {} }
function cacheWrite(X, sync) {
  const o = deflate(X); o.sync = sync ? 1 : 0;
  try { if (LS_OK) localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; }
}
function commitLocal(X) {
  if (!cacheWrite(X, false)) { alert('Data Pengajuan NJAB gagal disimpan: penyimpanan browser penuh. Perubahan dibatalkan.'); return false; }
  N = X; return true;
}

const SRV = { ok: false, dimuat: false, memuat: false, sibuk: false, err: '', waktu: 0, verif: null, coba: 0, terakhirCoba: 0, lokal: null, prog: '' };
const srvOn = () => (typeof V_srvAktif === 'function') && V_srvAktif();
async function rpc(nama, badan) {
  const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(badan || {}) });
  if (!res.ok) {
    const t = (await res.text().catch(() => '')).slice(0, 300);
    const e = new Error('HTTP ' + res.status + (t ? ' — ' + t : '')); e.status = res.status; e.body = t; throw e;
  }
  return res.json().catch(() => null);
}
async function retry(fn, n) {
  let last;
  for (let k = 1; k <= (n || 3); k++) {
    try { return await fn(); }
    catch (e) { last = e; if (e.status && e.status >= 400 && e.status < 500) throw e; if (k < (n || 3)) await sleep(800 * k); }
  }
  throw last;
}
function ket(e) {
  const s = e && e.status, b = (e && e.body) || '';
  if (s === 404 || /PGRST202|42883|Could not find the function|does not exist/.test(b)) return 'Fungsi Pengajuan NJAB belum ada di Supabase. Jalankan berkas supabase_njab_pengajuan.sql di SQL Editor Supabase, lalu klik "Muat ulang".';
  if (/Hanya admin/.test(b)) return 'Hanya admin yang boleh mengubah data Pengajuan NJAB.';
  if (s === 401) return 'Belum masuk, atau sesi sudah berakhir. Masuk dulu, lalu klik "Muat ulang".';
  if (s === 403) return 'Akses ditolak untuk akun ini.';
  return (e && e.message) || String(e);
}
const bolehTulis = () => {
  if (!srvOn() || SRV.ok) return true;
  alert('Data Pengajuan NJAB belum tersambung ke Supabase, jadi perubahan tidak disimpan.\n\n' + (SRV.err || 'Klik "Muat ulang" untuk mencoba menyambung.'));
  return false;
};
async function verifikasi() {
  try { const r = await rpc('njab_ringkas', {}); SRV.verif = { ok: r.n === N.rows.length, r, at: Date.now() }; }
  catch (e) { SRV.verif = { ok: false, err: ket(e), at: Date.now() }; }
}
function pendingLocal(X) {
  let raw = LOCAL_UNSYNCED ? LOCAL_RAW : null;
  if (!raw && LS_OK) { try { raw = localStorage.getItem(LOKALKEY); } catch (e) {} }
  SRV.lokal = null; if (!raw) return;
  try {
    const L = inflate(JSON.parse(raw)), diff = diffLocal(L, X);
    if (diff.n > 0) { SRV.lokal = { N: L, diff }; if (LS_OK) { try { localStorage.setItem(LOKALKEY, raw); } catch (e) {} } }
    else { if (LS_OK) localStorage.removeItem(LOKALKEY); LOCAL_UNSYNCED = false; }
  } catch (e) { if (LS_OK) localStorage.removeItem(LOKALKEY); }
}
async function serverLoad() {
  if (!srvOn() || SRV.memuat) return false;
  SRV.memuat = true; SRV.terakhirCoba = Date.now(); SRV.coba++; paintSrv();
  try {
    const X = fromSrv(await rpc('njab_muat_semua', {}));
    pendingLocal(X); N = X; cacheWrite(N, true);
    SRV.ok = true; SRV.dimuat = true; SRV.err = ''; SRV.waktu = Date.now(); SRV.coba = 0; SRV.memuat = false;
    await verifikasi(); refreshViews(); return true;
  } catch (e) { SRV.ok = false; SRV.err = ket(e); SRV.memuat = false; paintSrv(); return false; }
}
function ensureServer(paksa) {
  if (!srvOn() || SRV.ok || SRV.memuat || SRV.sibuk) return;
  if (typeof V_AUTH !== 'undefined' && typeof V_AUTH.masuk === 'function' && !V_AUTH.masuk()) return;
  if (!paksa && (SRV.coba >= 6 || Date.now() - SRV.terakhirCoba < 6000)) return;
  serverLoad();
}
function refreshViews() {
  const v = document.querySelector('.view.active');
  try {
    if (v && v.id === 'abdash' && typeof renderABDash === 'function') renderABDash();
    else if (v && v.id === 'abimp' && typeof renderABImp === 'function') renderABImp();
  } catch (e) { console.error('Pengajuan NJAB: gagal menyegarkan tampilan', e); }
}
const emailNow = () => (typeof V_AUTH !== 'undefined' && V_AUTH.email) ? V_AUTH.email : '';
const todayIso = () => new Date().toISOString().slice(0, 10);
const todayId = () => (typeof todayStr === 'function') ? todayStr() : todayIso();

let PENDING = null, MSG = '', MSGERR = '', NJAB_OPEN = false, Q = '', FILTER = 'semua', OPEN = new Set(), VIEWROWS = [];

/* ---- CSS ---- */
const css = document.createElement('style');
css.textContent = `
.nj-srv{margin:6px 0;padding:8px 12px;border-radius:10px;font-size:12px;line-height:1.5;border:1px solid var(--line);background:#fff}
.nj-srv.g{background:#ECFAF3;border-color:#BFE8D3;color:#0B6B47}.nj-srv.e{background:#FFF0F4;border-color:#F5C2D0;color:#B01441}.nj-srv.w{background:#FFFAEF;border-color:#F6DA9C;color:#7A5A0E}
.nj-srv button{margin-left:6px;padding:3px 10px;font-size:11px}
.nj-msg{margin:6px 0;padding:8px 12px;border-radius:10px;background:#ECFAF3;border:1px solid #BFE8D3;color:#0B6B47;font-size:12px}
.nj-msg.e{background:#FFF0F4;border-color:#F5C2D0;color:#B01441}
.nj-prev ul{margin:5px 0 0;padding-left:18px}.nj-prev li{margin:2px 0}.nj-prev li.w{color:#8F5E0C}
.nj-mini{font-size:11px;color:var(--muted)}
.nj-chip{display:inline-block;padding:5px 11px;border-radius:999px;border:1px solid var(--line);background:#fff;font-size:11.5px;font-weight:700;cursor:pointer;margin:0 6px 6px 0}
.nj-chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.nj-tb tr.nj-r{cursor:pointer}.nj-tb tr.nj-r:hover{background:#F3F7FC}
.nj-det{background:#F8FAFD}.nj-det .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px 14px;margin:4px 0 8px}
.nj-det .g div{font-size:11.5px}.nj-det .g b{display:block;font-size:9.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.3px}
.nj-tag{display:inline-block;font-size:9.5px;font-weight:700;padding:1px 6px;border-radius:4px;color:#fff;white-space:nowrap}
.nj-ok{background:#0B9160}.nj-old{background:#94A3B8}.nj-new{background:#2563EB}.nj-calon{background:#2563EB}.nj-tunggu{background:#B7791F}
#njab_kpi{cursor:pointer}#njab_kpi:hover .kpi{box-shadow:0 0 0 2px var(--ink) inset}
`;
document.head.appendChild(css);

/* ---- status sambungan ---- */
function srvHTML() {
  let h = '';
  const jam = t => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (!srvOn()) h = `<div class="nj-srv">☁️ Supabase tidak aktif di sesi ini, jadi data hanya disimpan di browser ini (lokal).</div>`;
  else if (SRV.memuat && !SRV.dimuat) h = `<div class="nj-srv">☁️ Menghubungi Supabase…</div>`;
  else if (!SRV.ok) h = `<div class="nj-srv e"><b>Belum tersambung ke Supabase.</b> ${esc(SRV.err || 'Menunggu masuk atau sambungan.')}<button class="fbtn sec" data-njact="reload">Muat ulang</button>${SRV.dimuat ? '<div class="nj-mini">Yang tampil adalah data terakhir yang berhasil dimuat. Perubahan ditolak sampai tersambung.</div>' : ''}</div>`;
  else {
    const v = SRV.verif, r = v && v.r;
    const ver = !v ? '' : v.ok ? ` · ✓ terverifikasi di server: ${fmtI(r.n)} pengajuan` : (v.err ? ` · verifikasi gagal: ${esc(v.err)}` : ` · ⚠️ jumlah di server (${fmtI(r.n)}) berbeda dengan di layar. Klik Muat ulang`);
    h = `<div class="nj-srv ${v && !v.ok ? 'w' : 'g'}">☁️ <b>Tersimpan di Supabase</b>${ver} · dimuat ${jam(SRV.waktu)}<button class="fbtn sec" data-njact="reload">Muat ulang</button></div>`;
  }
  if (SRV.ok && SRV.lokal) h += `<div class="nj-srv w">Ada <b>${fmtI(SRV.lokal.diff.n)}</b> pengajuan di browser ini yang <b>belum ada di server</b> (dari penggunaan sebelum tersambung Supabase). Tidak hilang dan tidak dikirim otomatis.<button class="fbtn sec" data-adm="1" data-njact="kirimlokal">Kirim ke server</button><button class="fbtn sec" data-adm="1" data-njact="buanglokal">Buang</button></div>`;
  if (SRV.prog) h += `<div class="nj-srv">⏳ ${esc(SRV.prog)}</div>`;
  return h;
}
function paintSrv() { const el = document.getElementById('njab_srv'); if (el) el.innerHTML = srvHTML(); }
function lockUI(b) { document.querySelectorAll('#njab_imp_blk button, #njab_imp_blk input').forEach(x => { x.disabled = b; }); }
async function sibuk(judul, fn) {
  if (SRV.sibuk) return null;
  SRV.sibuk = true; MSG = ''; MSGERR = ''; SRV.prog = judul + '…'; paintSrv(); lockUI(true);
  try { return await fn(t => { SRV.prog = judul + ' ' + t; paintSrv(); }); }
  catch (e) {
    MSGERR = judul + ' gagal: ' + ket(e);
    alert(MSGERR + '\n\nData di layar dan di cache tidak diubah oleh langkah yang gagal.' + (SRV.ok ? '\nBila sebagian sudah terkirim ke server, impor ulang aman (tidak menggandakan).' : ''));
    await serverLoad();
    if (PENDING && PENDING.P) PENDING.R = rencana(N, PENDING.P);   /* pratinjau harus mengikuti keadaan server yang baru */
    return null;
  } finally { SRV.sibuk = false; SRV.prog = ''; lockUI(false); renderImp(); refreshViews(); }
}
async function pushRows(rows, prog) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH).map(toSrv);
    await retry(() => rpc('njab_simpan', { p_rows: chunk }));
    if (prog) prog(fmtI(Math.min(i + BATCH, rows.length)) + '/' + fmtI(rows.length));
  }
}

/* ---- turunan tampilan ---- */
function terbitDi(r) {          /* unit sudah masuk Penetapan? No. Registrasi persis (atau No. Rangka / No. Mesin persis), tidak menebak */
  const x = ROOT.V135 && ROOT.V135.penetapanUnit(r); return x ? x.p : null;
}
const nomorTampil = r => T(r.f.noPengajuan) || T(r.f.noReg) || '-';
const merkTampil = r => T(r.f.merkType) || [r.f.merk, r.f.type].filter(Boolean).join(' / ') || '-';
function statistik() {
  const last = terakhirId(N);
  let dilihat = 0, terbit = 0, adaSebelumnya = false;
  N.rows.forEach(r => { if (r.i === last) dilihat++; if (terbitDi(r)) terbit++; if (r.i0 < last) adaSebelumnya = true; });
  const s = ROOT.V135 ? ROOT.V135.ringkas() : null;
  return { total: N.rows.length, dilihat, terbit, last, adaSebelumnya, s };
}

/* ---- blok impor (Alat Berat > Impor Data) ---- */
function prevHTML() {
  const { file, P, R } = PENDING;
  let h = `<div class="notebox nj-prev" style="margin:8px 0"><b>Pratinjau impor: ${esc(file)}</b> (belum disimpan)`;
  if (P.error === 'nohead') {
    h += `<div style="margin-top:8px;color:#B01441">Tidak menemukan baris judul kolom yang dikenali di sheet mana pun. Butuh minimal dua judul dari: Nama Perusahaan, No. Registrasi, No. Pengajuan, Jenis, Merk/Type, Tahun, Tanggal Pengajuan, Status, NJAB.</div>` +
         `${P.sheetLewat.length ? `<div class="nj-mini">Sheet yang dicek: ${esc(P.sheetLewat.join(', '))}</div>` : ''}<div style="margin-top:10px"><button class="fbtn sec" data-njact="batal">Tutup</button></div></div>`;
    return h;
  }
  h += `<ul style="margin-top:8px">`;
  P.sheets.forEach(s => { h += `<li>Sheet "${esc(s.nama)}": judul kolom di baris ${s.headerRow}, ${s.n} baris pengajuan terbaca</li>`; });
  if (P.sheetLewat.length) h += `<li class="w">Sheet dilewati (tidak ada judul kolom yang dikenali): ${esc(P.sheetLewat.join(', '))}</li>`;
  h += `<li>Kolom dikenali: ${P.dikenali.length ? esc(P.dikenali.join('; ')) : '-'}</li>`;
  if (P.lain.length) h += `<li>Kolom lain (tetap disimpan dan tampil di rincian): ${esc(P.lain.join(', '))}</li>`;
  const tk = ['P', 'R', 'K'].filter(x => P.tipe[x]).map(x => `${TIPE_KUNCI[x]} (${P.tipe[x]} baris)`);
  h += `<li><b>Kunci pencocokan (anti-dobel):</b> ${tk.length ? esc(tk.join('; ')) : '-'}</li>`;
  h += `</ul><div style="margin-top:8px"><b>${fmtI(P.rows.length)}</b> pengajuan di berkas → <b style="color:#2563EB">${fmtI(R.baru)} baru</b> · <b>${fmtI(R.sama)} sudah ada dan tidak berubah</b> (tidak ditambah lagi) · <b>${fmtI(R.berubah.length)} sudah ada, isinya berubah</b> (diperbarui, tidak dobel)</div><ul>`;
  if (R.berubah.length) h += `<li>Yang berubah: ${esc(R.berubah.slice(0, 5).map(x => (x.nama || x.k) + ' (' + x.kolom.join(', ') + ')').join('; '))}${R.berubah.length > 5 ? '; dst.' : ''}</li>`;
  if (R.tidakDiFile) h += `<li class="w">${fmtI(R.tidakDiFile)} pengajuan dari impor sebelumnya tidak ada di berkas ini. Tidak dihapus; ditandai "tidak di impor terakhir".</li>`;
  if (P.skipped.length) h += `<li class="w">${P.skipped.length} baris dilewati: ${esc(P.skipped.slice(0, 4).map(x => 'baris ' + x.rowNo + ' (' + x.why + ')').join('; '))}${P.skipped.length > 4 ? '; dst.' : ''}</li>`;
  if (P.dupFile.length) h += `<li class="w">${P.dupFile.length} baris punya kunci yang sama dengan baris lain di berkas ini (baris ${esc(P.dupFile.slice(0, 6).map(x => x.rowNo).join(', '))}). Tetap dihitung terpisah menurut urutan kemunculan; periksa apakah itu memang pengajuan berbeda.</li>`;
  if (P.tglAneh) h += `<li class="w">${P.tglAneh} tanggal pengajuan tidak terbaca sebagai tanggal, disimpan apa adanya.</li>`;
  h += `</ul><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">`;
  if (P.rows.length) h += `<button class="fbtn pri" data-njact="simpan" data-adm="1">✅ Simpan${srvOn() ? ' ke Supabase' : ''}</button>`;
  else h += `<span style="font-weight:700">Tidak ada pengajuan yang bisa disimpan dari berkas ini.</span>`;
  h += `<button class="fbtn sec" data-njact="batal">${P.rows.length ? 'Batal' : 'Tutup'}</button></div></div>`;
  return h;
}
function riwayatHTML() {
  const rw = (N.riwayat || []).slice().reverse();
  if (!rw.length) return '';
  return `<div style="margin-top:10px;font-size:11.5px"><b>Riwayat impor pengajuan NJAB</b></div><div class="vtablewrap" style="max-height:220px"><table class="vtable"><thead><tr><th>#</th><th>Tanggal</th><th>Berkas</th><th>Oleh</th><th>Baru</th><th>Sama</th><th>Berubah</th></tr></thead><tbody>` +
    rw.map(x => `<tr><td>${esc(x.i)}</td><td>${esc(x.tgl || '')}</td><td>${esc(x.file || '')}</td><td>${esc(x.oleh || '')}</td><td class="num">${esc((x.n || {}).baru)}</td><td class="num">${esc((x.n || {}).sama)}</td><td class="num">${esc((x.n || {}).berubah)}</td></tr>`).join('') + `</tbody></table></div>`;
}
function impHTML() {
  const st = statistik();
  return `<h3>5 · Pengajuan NJAB <span class="tag due" style="font-size:10px">BARU</span></h3>
   <div class="d">Daftar pengajuan NJAB yang sedang berjalan. Boleh diimpor berulang: misalnya hari ini 10 pengajuan, besok 20 yang 10 pertamanya sama, hasilnya 20 (bukan 30). Pengajuan dikenali dari No. Pengajuan, atau No. Registrasi, atau gabungan perusahaan + jenis + merk/type + tahun + rangka + mesin. Kolom yang dikenali: Nama Perusahaan, No. Pengajuan, No. Registrasi, Jenis, Merk/Type, Tahun, No. Rangka, No. Mesin, Tgl Pengajuan, Status, NJAB. Kolom lain di Excel tetap disimpan dan tampil di rincian.</div>
   <div id="njab_srv">${srvHTML()}</div>
   ${MSG ? `<div class="nj-msg">${MSG}</div>` : ''}${MSGERR ? `<div class="nj-msg e">${esc(MSGERR)}</div>` : ''}
   <div class="vbar"><input type="file" id="njab_file" accept=".xlsx,.xls,.csv" data-adm="1" style="flex:1 1 260px"></div>
   <div id="njab_prev">${PENDING ? prevHTML() : ''}</div>
   <div class="nj-mini" style="margin-top:6px">Tersimpan: <b>${fmtI(st.total)}</b> pengajuan${st.total ? ` · ${fmtI(st.dilihat)} ada di impor terakhir` : ''}.
     <button class="fbtn sec" data-adm="1" data-njact="kosongkan" style="padding:3px 10px;font-size:11px;color:var(--red)">🗑️ Kosongkan Pengajuan NJAB</button></div>
   ${riwayatHTML()}`;
}
function renderImp() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  const lama = document.getElementById('njab_imp_blk'); if (lama) lama.remove();
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'njab_imp_blk'; sec.innerHTML = impHTML();
  const secs = Array.from(host.querySelectorAll('.sec')).filter(s => !s.id);
  const empat = secs.find(s => /^\s*4\b/.test((s.querySelector('h3') || {}).textContent || ''));
  if (empat) empat.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  const f = sec.querySelector('#njab_file'); if (f) f.onchange = e => { const fl = e.target.files[0]; e.target.value = ''; if (fl) pilihBerkas(fl); };
  sec.addEventListener('click', aksi);
}
function pilihBerkas(f) {
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet lalu muat ulang halaman.'); return; }
  const rd = new FileReader();
  rd.onerror = () => alert('Berkas tidak bisa dibaca: ' + f.name);
  rd.onload = async () => {
    try {
      if (srvOn()) {        /* rencana harus dibandingkan dengan keadaan server TERKINI */
        SRV.prog = 'Menyegarkan data dari server sebelum membandingkan…'; paintSrv();
        const ok = await serverLoad(); SRV.prog = ''; paintSrv();
        if (!ok) { alert('Tidak bisa membaca keadaan server, jadi impor dibatalkan.\n\n' + SRV.err); return; }
      }
      const wb = XLSX.read(rd.result, { type: 'array', cellDates: true });
      const P = bacaWorkbook(XLSX, wb), R = rencana(N, P);
      MSG = ''; MSGERR = ''; PENDING = { file: f.name, P, R }; renderImp();
      const pv = document.getElementById('njab_prev'); if (pv && pv.scrollIntoView) pv.scrollIntoView({ block: 'nearest' });
    } catch (err) { alert('Gagal membaca Excel: ' + err.message); }
  };
  rd.readAsArrayBuffer(f);
}
async function aksi(e) {
  const b = e.target.closest('button[data-njact]'); if (!b) return;
  const a = b.dataset.njact;
  if (a === 'reload') { SRV.coba = 0; MSG = ''; MSGERR = ''; await serverLoad(); renderImp(); return; }
  if (a === 'batal') { PENDING = null; renderImp(); return; }
  if (a === 'buanglokal') {
    if (!confirm('Buang data lokal yang belum ada di server?\n\nData itu tidak bisa dikembalikan setelah dibuang.')) return;
    if (LS_OK) localStorage.removeItem(LOKALKEY); LOCAL_UNSYNCED = false; SRV.lokal = null; renderImp(); return;
  }
  if (a === 'kirimlokal') {
    const L = SRV.lokal; if (!L || !bolehTulis()) return;
    if (!confirm(`Kirim ${fmtI(L.diff.n)} pengajuan dari browser ini ke server?\n\nData di server yang sudah ada tidak dihapus atau ditimpa, kecuali yang kuncinya sama.`)) return;
    const ok = await sibuk('Mengirim data lokal', async prog => {
      await retry(() => rpc('njab_impor_min', { p_min: maxI(L.N) }));
      await pushRows(L.diff.rows, prog);
      if (LS_OK) localStorage.removeItem(LOKALKEY); LOCAL_UNSYNCED = false; SRV.lokal = null; return true;
    });
    if (ok) { await serverLoad(); MSG = 'Data lokal terkirim ke server.'; renderImp(); }
    return;
  }
  if (a === 'kosongkan') {
    if (!N.rows.length) { alert('Belum ada data Pengajuan NJAB.'); return; }
    if (!confirm(`Hapus SEMUA ${fmtI(N.rows.length)} pengajuan NJAB?` + (srvOn() ? '\n\nDihapus di SERVER, jadi hilang untuk semua pengguna.' : '') + '\n\nTindakan ini tidak bisa dibatalkan.')) return;
    if (!srvOn()) { const X = kosong(); X.imp = N.imp; X.riwayat = N.riwayat; if (commitLocal(X)) { MSG = ''; renderImp(); refreshViews(); } return; }
    if (!bolehTulis()) return;
    await sibuk('Mengosongkan', async () => {
      await retry(() => rpc('njab_kosongkan', {}));
      const X = kosong(); X.imp = N.imp; X.riwayat = N.riwayat; N = X; cacheWrite(N, true); await verifikasi();
    });
    return;
  }
  if (a === 'simpan' && PENDING) {
    const { file, P } = PENDING;
    if (!srvOn()) {
      const imp = (N.imp || 0) + 1, R = rencana(N, P), { N2 } = terapkan(N, P, imp);
      N2.riwayat.push({ i: imp, tgl: todayId(), file, oleh: '', n: { baru: R.baru, sama: R.sama, berubah: R.berubah.length } });
      if (!commitLocal(N2)) return;
      PENDING = null; MSG = `Tersimpan (lokal) dari ${esc(file)}: ${R.baru} baru, ${R.sama} sudah ada, ${R.berubah.length} berubah.`; renderImp(); refreshViews(); return;
    }
    if (!bolehTulis()) return;
    const hasil = await sibuk('Menyimpan ke Supabase', async prog => {
      const impId = await retry(() => rpc('njab_impor_mulai', {}));
      const R = rencana(N, P), { N2, kirim } = terapkan(N, P, impId);
      await pushRows(kirim, prog);
      const item = { i: impId, tgl: todayId(), file, oleh: emailNow(), n: { baru: R.baru, sama: R.sama, berubah: R.berubah.length } };
      await retry(() => rpc('njab_riwayat_tambah', { p_item: item }));
      N2.riwayat.push(item); N = N2; cacheWrite(N, true); await verifikasi();
      return R;
    });
    if (hasil) { PENDING = null; MSG = `Tersimpan di Supabase dari ${esc(file)}: ${hasil.baru} baru, ${hasil.sama} sudah ada (tidak ditambah lagi), ${hasil.berubah.length} berubah.`; renderImp(); refreshViews(); }
  }
}

/* ---- dashboard Alat Berat: kartu KPI + rincian yang bisa diklik ---- */
function daftarTerfilter() {
  const st = statistik(), q = Q.trim().toUpperCase();
  let rows = N.rows.map((r, i) => ({ r, i }));
  if (FILTER === 'terakhir') rows = rows.filter(x => x.r.i === st.last);
  else if (FILTER === 'hilang') rows = rows.filter(x => x.r.i !== st.last);
  else if (FILTER === 'terbit') rows = rows.filter(x => terbitDi(x.r));
  else if (FILTER === 'pergub' || FILTER === 'belumpg' || FILTER === 'calon') { const U = ROOT.V135.tahapAll().u; rows = rows.filter(x => { const u = U.get(x.r.k) || {}; return FILTER === 'pergub' ? !!u.njab : FILTER === 'belumpg' ? !u.njab : u.tahap === 'calon'; }); }
  if (q) rows = rows.filter(x => (x.r.c.map(c => c[1]).join(' ') + ' ' + x.r.nama).toUpperCase().indexOf(q) >= 0);
  return { rows, st };
}
function tabelHTML() {
  const { rows, st } = daftarTerfilter();
  if (FILTER === 'perusahaan' && ROOT.V135) return ROOT.V135.tabelPerusahaan(Q);
  const tampil = rows.slice(0, 300); VIEWROWS = tampil.map(x => x.r);
  const U = ROOT.V135 ? ROOT.V135.tahapAll().u : new Map(), rp = n => (typeof V_rpS === 'function') ? V_rpS(n) : fmtI(n);
  let h = `<div class="nj-mini" style="margin:4px 0">${fmtI(rows.length)} pengajuan${rows.length > 300 ? ' (menampilkan 300 pertama, persempit dengan pencarian)' : ''}. Klik baris untuk melihat semua isi pengajuan.</div>`;
  h += `<div class="vtablewrap" style="max-height:520px"><table class="vtable nj-tb"><thead><tr><th></th><th>Perusahaan</th><th>No. Pengajuan / Registrasi</th><th>Jenis</th><th>Merk/Type</th><th>Tahun</th><th>Tgl Pengajuan</th><th>Status</th><th>Tahap / Catatan</th></tr></thead><tbody>`;
  if (!tampil.length) h += `<tr><td colspan="9" style="padding:14px;color:var(--muted)">${N.rows.length ? 'Tidak ada pengajuan yang cocok.' : 'Belum ada pengajuan NJAB. Impor lewat tab Impor Data → 5 · Pengajuan NJAB.'}</td></tr>`;
  tampil.forEach((x, vi) => {
    const r = x.r, buka = OPEN.has(r.k), tb = terbitDi(r), u = U.get(r.k) || {}, baru = st.adaSebelumnya && r.i0 === st.last;
    const tahap = u.tahap === 'penetapan' ? '<span class="nj-tag nj-ok" title="Unit ini sudah ada di data Penetapan">Sudah Penetapan</span>'
      : u.tahap === 'calon' ? '<span class="nj-tag nj-calon" title="NJAB unit ini sudah ada di Pergub; belum masuk Penetapan">Calon WP</span>'
      : '<span class="nj-tag nj-tunggu" title="NJAB unit ini belum ditemukan di Pergub">Menunggu NJAB</span>';
    const cat = [tahap, r.i !== st.last ? '<span class="nj-tag nj-old" title="Tidak ada di berkas impor terakhir">tidak di impor terakhir</span>' : '', baru ? '<span class="nj-tag nj-new" title="Pertama muncul di impor terakhir">baru</span>' : ''].filter(Boolean).join(' ');
    h += `<tr class="nj-r" data-vi="${vi}"><td>${buka ? '▾' : '▸'}</td><td><b>${esc(r.nama || '-')}</b></td><td>${esc(nomorTampil(r))}</td><td>${esc(r.f.jenis || '-')}</td><td style="font-size:11px">${esc(merkTampil(r))}</td><td class="num">${esc(r.f.tahun || '-')}</td><td>${esc(r.f.tglPengajuan || '-')}</td><td>${esc(r.f.status || '-')}</td><td>${cat || ''}</td></tr>`;
    if (buka) {
      const key = (typeof V_resolveKey === 'function' && r.nama) ? V_resolveKey(r.nama) : null;
      const adaAB = key && typeof V_abUniverse === 'function' && V_abUniverse().has(key);
      h += `<tr class="nj-det"><td></td><td colspan="8"><div class="g">` + r.c.map(c => `<div><b>${esc(c[0])}</b>${esc(c[1])}</div>`).join('') + `</div>
        <div class="nj-mini">Pertama tercatat: impor #${r.i0} · terakhir terlihat: impor #${r.i}${r.i !== st.last ? ' (impor terakhir #' + st.last + ' tidak memuat pengajuan ini)' : ''}
        <br>NJAB di Pergub: ${u.njab ? `<b>${rp(u.njab)}</b> (cocok: ${esc(u.tier)})` : '<b>belum ada</b>'}
        ${tb ? `<br>Penetapan (cocok lewat ${esc(u.via)}): No. Registrasi ${esc(tb.no_registrasi || '-')}${tb.tgl_skpd ? ' · SKPD ' + esc(tb.tgl_skpd) : ''} · NJAB <b>${tb.njab > 0 ? rp(tb.njab) : 'belum tercantum'}</b>${tb.njab > 0 && u.njab && tb.njab !== u.njab ? ` <span style="color:#B7791F">(beda dengan Pergub ${rp(u.njab)})</span>` : ''}` : ''}</div>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">${adaAB ? `<button class="fbtn sec" style="padding:4px 10px;font-size:11px" data-njbuka="${vi}">Buka perusahaan di Alat Berat</button>` : ''}
        <button class="fbtn sec" data-adm="1" style="padding:4px 10px;font-size:11px;color:var(--red)" data-njhapus="${vi}">Hapus pengajuan ini</button></div></td></tr>`;
    }
  });
  return h + `</tbody></table></div>`;
}
function detailHTML() {
  const st = statistik(), s = st.s;
  const chip = (id, lab, n) => `<span class="nj-chip ${FILTER === id ? 'on' : ''}" data-njf="${id}">${lab}${n === null ? '' : ' (' + fmtI(n) + ')'}</span>`;
  const pct = ROOT.V135 ? ROOT.V135.persen : () => '-';
  const kot = (judul, besar, kecil, warna) => `<div style="flex:1 1 170px;border:1px solid var(--line);border-left:4px solid ${warna};border-radius:10px;padding:8px 12px;background:#fff"><div style="font-size:10.5px;color:var(--muted);font-weight:700">${judul}</div><div style="font-size:20px;font-weight:800;line-height:1.25">${besar}</div><div class="nj-mini">${kecil}</div></div>`;
  const alur = s ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px">
    ${kot('1 · DIAJUKAN', fmtI(s.total) + ' unit', fmtI(s.per.total) + ' perusahaan', '#64748B')}
    ${kot('2 · NJAB ADA DI PERGUB', fmtI(s.ada) + ' unit', pct(s.ada, s.total) + ' dari diajukan · belum ada: ' + fmtI(s.belum), '#2563EB')}
    ${kot('3 · CALON WAJIB PAJAK', fmtI(s.per.calon) + ' perusahaan', fmtI(s.calon) + ' unit menunggu Penetapan', '#B7791F')}
    ${kot('4 · SUDAH PENETAPAN', fmtI(s.pen) + ' unit', pct(s.penAda, s.ada) + ' dari yang ada NJAB · ' + fmtI(s.per.penetapan + s.per.sebagian) + ' perusahaan', '#0B9160')}
   </div>${s.pgN ? '' : '<div class="nj-mini" style="color:#B7791F;margin-bottom:6px">Pergub NJAB belum diimpor (Impor Data → blok 6), jadi semua pengajuan masih menunggu NJAB. Penetapan dilacak lewat No. Registrasi (atau No. Rangka / No. Mesin) yang persis sama.</div>'}` : '';
  return `<h3>📝 Pengajuan NJAB — rincian</h3>${alur}
   <div style="margin:4px 0 8px">${chip('semua', 'Semua', st.total)}${chip('terakhir', 'Ada di impor terakhir', st.dilihat)}${chip('hilang', 'Tidak di impor terakhir', st.total - st.dilihat)}</div>
   <div style="margin:4px 0 8px">${chip('pergub', 'NJAB ada di Pergub', s ? s.ada : 0)}${chip('belumpg', 'Belum ada di Pergub', s ? s.belum : 0)}${chip('calon', 'Calon WP (belum Penetapan)', s ? s.calon : 0)}${chip('terbit', 'Sudah masuk Penetapan', st.terbit)}${chip('perusahaan', 'Rekap per perusahaan', null)}</div>
   <div class="vbar" style="margin-bottom:6px"><input id="njab_q" type="text" placeholder="🔍 Cari perusahaan, nomor, jenis, status…" value="${esc(Q)}" style="flex:1 1 240px"><button class="fbtn sec" id="njab_xls">⬇️ Ekspor Excel</button></div>
   <div id="njab_tbl">${tabelHTML()}</div>`;
}
function pasangDetail(sec) {
  const tbl = () => { const t = document.getElementById('njab_tbl'); if (t) t.innerHTML = tabelHTML(); };
  sec.querySelectorAll('[data-njf]').forEach(c => c.onclick = () => { FILTER = c.dataset.njf; paintDetail(true); });
  const q = sec.querySelector('#njab_q'); if (q) q.oninput = () => { Q = q.value; tbl(); };
  const x = sec.querySelector('#njab_xls'); if (x) x.onclick = ekspor;
  sec.addEventListener('click', async e => {
    const bh = e.target.closest('[data-njhapus]'), bb = e.target.closest('[data-njbuka]');
    if (bb) { const r = VIEWROWS[+bb.dataset.njbuka]; if (r && typeof switchView === 'function') { V_ABSel = V_resolveKey(r.nama); switchView('ablist'); if (typeof renderABList === 'function') renderABList(); } return; }
    if (bh) { await hapusSatu(VIEWROWS[+bh.dataset.njhapus]); return; }
    const tr = e.target.closest('tr.nj-r'); if (!tr) return;
    const r = VIEWROWS[+tr.dataset.vi]; if (!r) return;
    if (OPEN.has(r.k)) OPEN.delete(r.k); else OPEN.add(r.k);
    tbl();
  });
}
async function hapusSatu(r) {
  if (!r) return;
  if (!confirm('Hapus pengajuan ini dari daftar?' + (srvOn() ? '\n\nDihapus di SERVER, jadi hilang untuk semua pengguna.' : '') + '\n\n' + (r.nama || '') + ' · ' + nomorTampil(r))) return;
  const buang = X => { X.rows = X.rows.filter(x => x.k !== r.k); };
  if (!srvOn()) { const X = clone(N); buang(X); if (commitLocal(X)) refreshViews(); return; }
  if (!bolehTulis()) return;
  await sibuk('Menghapus', async () => { await retry(() => rpc('njab_hapus', { p_kunci: [r.k] })); const X = clone(N); buang(X); N = X; cacheWrite(N, true); await verifikasi(); });
}
function ekspor() {
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel (SheetJS) belum termuat.'); return; }
  if (!N.rows.length) { alert('Belum ada data untuk diekspor.'); return; }
  const { rows, st } = daftarTerfilter();
  const hs = []; rows.forEach(x => x.r.c.forEach(c => { if (hs.indexOf(c[0]) < 0) hs.push(c[0]); }));
  const U = ROOT.V135.tahapAll().u, LB = ROOT.V135.LABEL_TAHAP;
  const head = hs.concat(['Impor pertama', 'Impor terakhir', 'Ada di impor terakhir', 'Tahap', 'NJAB di Pergub', 'Cocok Pergub lewat', 'NJAB di Penetapan', 'Penetapan cocok lewat']);
  const data = rows.map(x => { const m = new Map(x.r.c), u = U.get(x.r.k) || {}; return hs.map(h => m.has(h) ? m.get(h) : '').concat([x.r.i0, x.r.i, x.r.i === st.last ? 'ya' : 'tidak', LB[u.tahap] || '', u.njab || '', u.tier || '', (u.pen && u.pen.njab) || '', u.via || '']); });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head].concat(data)), 'Pengajuan NJAB');
  XLSX.writeFile(wb, 'sipotda_pengajuan_njab_' + todayIso() + '.xlsx');
}
function paintDetail(scroll) {
  const lama = document.getElementById('njab_detail_sec'); if (lama) lama.remove();
  if (!NJAB_OPEN) return;
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'njab_detail_sec'; sec.innerHTML = detailHTML();
  const kp = host.querySelector('.kpis'); if (kp) kp.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  pasangDetail(sec);
  if (scroll && sec.scrollIntoView) sec.scrollIntoView({ block: 'nearest' });
}
function tambahDash() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const lama = document.getElementById('njab_kpi'); if (lama) lama.remove();
  let kp = host.querySelector('.kpis');
  if (!kp) { kp = document.createElement('div'); kp.className = 'kpis'; const ph = host.querySelector('.pagehead'); if (ph) ph.insertAdjacentElement('afterend', kp); else host.prepend(kp); }
  const st = statistik();
  let sub;
  if (srvOn() && !SRV.ok && !SRV.dimuat) sub = SRV.err ? 'belum tersambung ke Supabase' : 'menghubungi Supabase…';
  else if (!st.total) sub = 'belum ada · klik untuk rincian';
  else sub = `${fmtI(st.dilihat)} di impor terakhir` + (st.s && st.s.ada ? ` · ${fmtI(st.s.ada)} ada NJAB di Pergub` : '') + (st.terbit ? ` · ${fmtI(st.terbit)} sudah Penetapan` : '') + ' · klik untuk rincian →';
  const w = document.createElement('div'); w.id = 'njab_kpi'; w.title = 'Klik untuk melihat rincian pengajuan NJAB';
  w.innerHTML = V_kpi(fmtI(st.total), 'Pengajuan NJAB', sub, 'a');
  kp.prepend(w);
  w.onclick = () => { NJAB_OPEN = !NJAB_OPEN; paintDetail(true); };
  paintDetail(false);
}

/* ---- pasang ke fungsi render yang sudah ada (dibungkus, isi aslinya tidak disentuh) ---- */
if (typeof renderABDash === 'function') {
  const _d = renderABDash;
  renderABDash = function () { const r = _d.apply(this, arguments); try { tambahDash(); } catch (e) { console.error('Pengajuan NJAB: gagal menambah kartu di dashboard', e); } ensureServer(); return r; };
}
if (typeof renderABImp === 'function') {
  const _i = renderABImp;
  renderABImp = function () { const r = _i.apply(this, arguments); try { renderImp(); } catch (e) { console.error('Pengajuan NJAB: gagal menambah blok impor', e); } ensureServer(); return r; };
}

Object.assign(ROOT.V_NJAB_API, { srv: SRV, getN: () => N, serverLoad, ensureServer, statistik, tambahDash, renderImp, terbitDi });
setTimeout(() => ensureServer(true), 1500);
setInterval(() => ensureServer(false), 5000);
})();
