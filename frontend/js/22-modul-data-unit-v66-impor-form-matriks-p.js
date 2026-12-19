/* ============================================================================
   MODUL DATA UNIT (v66) -- impor "Form Matriks Pendataan Pajak"
   ----------------------------------------------------------------------------
   Form Matriks diisi perusahaan: SATU BARIS = SATU UNIT (kendaraan / dump truck
   / alat berat), nama perusahaan diulang di tiap baris. Karena itu datanya TIDAK
   ditaruh sebagai kolom di Database Potensi Perusahaan (yang satu baris per
   perusahaan), melainkan di penyimpanan sendiri dan dihubungkan lewat nama.

   Prinsip:
   - Excel dibaca di dalam kode; yang disimpan hanya nilai kolom yang dipakai.
     File Excel dan baris mentahnya TIDAK disimpan.
   - Penyimpanan ringkas: baris = array pendek (urutan kolom dari SPEC), nama
     perusahaan disimpan sekali di tabel nama.
   - Gagal simpan (kuota penuh) selalu diberitahukan dan perubahan dibatalkan,
     tidak ditelan diam-diam.
   - Kolom PKB, PAB, dan tanggal pembayaran sengaja DIABAIKAN (permintaan).
   - Nama perusahaan tidak ditebak: hanya cocok bila persis sama (setelah titik,
     spasi, dan awalan PT/CV/UD... dinormalkan). Sisanya masuk daftar "belum
     cocok" untuk diputuskan petugas.
   - Kunci baris (supaya impor ulang tidak dobel):
       PKB              -> NOPOL
       Dump truck/Alber -> perusahaan + model + tahun + nomor kemunculan,
                           model = gabungan JENIS, MERK, TYPE yang terisi.
     Nomor rangka/lambung/invoice disimpan sebagai data, bukan kunci; dipakai
     hanya untuk memberi peringatan "kemungkinan unit ganda".
   ============================================================================ */
(function () {
'use strict';

const KEY = 'sipotda_unit_v1';
const TYPES = ['pkb', 'dt', 'ab'];

/* ---------------------------------------------------------------------------
   1. SPESIFIKASI KOLOM -- satu-satunya tempat kolom didefinisikan.
      Impor, tabel, dan ekspor semuanya membaca daftar ini.
      t: 's' teks | 'y' tahun | 'n' uang. al: nama header yang dikenali
      (dicocokkan PERSIS setelah dinormalkan, tidak pernah sebagian kata).
   --------------------------------------------------------------------------- */
const SPEC = {
  pkb: {
    label: 'PKB (kendaraan)', short: 'PKB', sheetName: 'REKAP KENDARAAN', title: 'REKAP KENDARAAN',
    hint: ['KENDARAAN'], ids: [],
    cols: [
      { k: 'n',  lbl: 'NAMA PERUSAHAAN', al: ['NAMA PERUSAHAAN', 'NAMA WAJIB PAJAK', 'NAMA'], t: 's' },
      { k: 'ju', lbl: 'JENIS USAHA', al: ['JENIS USAHA'], t: 's', vw: 'Jenis usaha' },
      { k: 'kp', lbl: 'KEPEMILIKAN', al: ['KEPEMILIKAN'], t: 's', vw: 'Kepemilikan' },
      { k: 'np', lbl: 'NOPOL', al: ['NOPOL', 'NO POL', 'NOMOR POLISI', 'NOMOR PLAT', 'NO PLAT'], t: 's', vw: 'NOPOL' },
      { k: 'jk', lbl: 'JENIS KENDARAAN', al: ['JENIS KENDARAAN'], t: 's', vw: 'Jenis kendaraan' },
      { k: 'mk', lbl: 'MERK', al: ['MERK', 'MEREK'], t: 's', vw: 'Merk' },
      { k: 'ty', lbl: 'TYPE', al: ['TYPE', 'TIPE'], t: 's', vw: 'Type' },
      { k: 'th', lbl: 'TAHUN', al: ['TAHUN', 'TAHUN RAKITAN', 'TAHUN PEMBUATAN'], t: 'y', vw: 'Tahun' },
      { k: 'or', lbl: 'ON THE ROAD/OFF THE ROAD', al: ['ON THE ROAD OFF THE ROAD', 'ON THE ROAD', 'OFF THE ROAD'], t: 's', vw: 'On/off road' },
      { k: 'la', lbl: 'LOKASI ASET', al: ['LOKASI ASET', 'LOKASI'], t: 's', vw: 'Lokasi aset' }
    ],
    ignore: ['NO', 'PKB', 'TANGGAL PEMBAYARAN', 'TGL PEMBAYARAN']
  },
  dt: {
    label: 'Dump truck', short: 'Dump truck', sheetName: 'REKAP DUMPTRUCK', title: 'REKAP DUMP TRUCK',
    hint: ['DUMP'], ids: ['lb', 'iv'],
    cols: [
      { k: 'n',  lbl: 'NAMA PERUSAHAAN', al: ['NAMA PERUSAHAAN', 'NAMA WAJIB PAJAK', 'NAMA'], t: 's' },
      { k: 'pl', lbl: 'BERPLAT / NONPLAT', al: ['BERPLAT NONPLAT', 'BERPLAT', 'PLAT NONPLAT'], t: 's', vw: 'Berplat/nonplat' },
      { k: 'pe', lbl: 'PERUNTUKAN', al: ['PERUNTUKAN'], t: 's', vw: 'Peruntukan' },
      { k: 'wo', lbl: 'WILAYAH OPERASIONAL', al: ['WILAYAH OPERASIONAL'], t: 's', vw: 'Wilayah operasional' },
      { k: 'ja', lbl: 'JENIS', al: ['JENIS'], t: 's', vw: 'Jenis' },
      { k: 'mk', lbl: 'MERK', al: ['MERK', 'MEREK'], t: 's', vw: 'Merk' },
      { k: 'ty', lbl: 'TYPE', al: ['TYPE', 'TIPE'], t: 's', vw: 'Type' },
      { k: 'th', lbl: 'TAHUN', al: ['TAHUN', 'TAHUN RAKITAN', 'TAHUN PEMBUATAN'], t: 'y', vw: 'Tahun' },
      { k: 'iv', lbl: 'NOMOR INVOICE', al: ['NOMOR INVOICE', 'NO INVOICE'], t: 's', vw: 'No. invoice' },
      { k: 'hg', lbl: 'HARGA FAKTUR', al: ['HARGA FAKTUR', 'HARGA'], t: 'n', vw: 'Harga faktur' },
      { k: 'lb', lbl: 'NOMOR LAMBUNG', al: ['NOMOR LAMBUNG', 'NO LAMBUNG'], t: 's', vw: 'No. lambung' },
      { k: 'kp', lbl: 'KEPEMILIKAN', al: ['KEPEMILIKAN'], t: 's', vw: 'Kepemilikan' }
    ],
    ignore: ['NO']
  },
  ab: {
    label: 'Alat berat', short: 'Alat berat', sheetName: 'REKAP ALBER', title: 'REKAP ALAT BERAT',
    hint: ['ALBER', 'ALAT BERAT'], ids: ['rk'],
    cols: [
      { k: 'n',  lbl: 'NAMA PERUSAHAAN', al: ['NAMA PERUSAHAAN', 'NAMA WAJIB PAJAK', 'NAMA'], t: 's' },
      { k: 'ju', lbl: 'JENIS USAHA', al: ['JENIS USAHA'], t: 's', vw: 'Jenis usaha' },
      { k: 'lb', lbl: 'NOMOR LAMBUNG', al: ['NOMOR LAMBUNG', 'NO LAMBUNG'], t: 's', vw: 'No. lambung' },
      { k: 'kp', lbl: 'KEPEMILIKAN', al: ['KEPEMILIKAN'], t: 's', vw: 'Kepemilikan' },
      { k: 'wo', lbl: 'WILAYAH OPERASIONAL', al: ['WILAYAH OPERASIONAL'], t: 's', vw: 'Wilayah operasional' },
      { k: 'ja', lbl: 'JENIS ALAT BERAT', al: ['JENIS ALAT BERAT', 'JENIS'], t: 's', vw: 'Jenis alat berat' },
      { k: 'mk', lbl: 'MERK', al: ['MERK', 'MEREK'], t: 's', vw: 'Merk' },
      { k: 'ty', lbl: 'TYPE', al: ['TYPE', 'TIPE'], t: 's', vw: 'Type' },
      { k: 'th', lbl: 'TAHUN', al: ['TAHUN', 'TAHUN RAKITAN', 'TAHUN PEMBUATAN'], t: 'y', vw: 'Tahun' },
      { k: 'rk', lbl: 'NOMOR RANGKA', al: ['NOMOR RANGKA', 'NO RANGKA'], t: 's', vw: 'No. rangka' },
      { k: 'ms', lbl: 'NOMOR MESIN', al: ['NOMOR MESIN', 'NO MESIN'], t: 's', vw: 'No. mesin' },
      { k: 'hg', lbl: 'HARGA ALBER', al: ['HARGA ALBER', 'HARGA ALAT BERAT', 'HARGA'], t: 'n', vw: 'Harga alber' }
    ],
    ignore: ['NO', 'PAB', 'TGL PEMBAYARAN PAB', 'TANGGAL PEMBAYARAN PAB']
  }
};
TYPES.forEach(t => { SPEC[t].f = SPEC[t].cols.filter(c => c.k !== 'n').map(c => c.k); });

/* ---------------------------------------------------------------------------
   2. NORMALISASI
   --------------------------------------------------------------------------- */
/* teks apa adanya, "-" dianggap kosong; angka dipaksa jadi teks */
function T(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return '';
  let s = String(v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^[-\u2013\u2014]+$/.test(s)) return '';
  return s;
}
const hn = s => String(s === null || s === undefined ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/* identitas nama perusahaan: titik/koma jadi spasi, spasi dirapikan */
const NK = s => { const b = (typeof V_namaBersih === 'function' && V_namaBersih(s)) || T(s).toUpperCase(); return b.replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim(); };
/* nama tanpa awalan badan usaha -- sama dengan stripName() di aplikasi */
function strip(s) {
  s = String(s || '').toUpperCase().trim();
  s = s.replace(/^(PT|CV|UD|PD|KOPERASI|FIRMA)[.\s]+/, '');
  s = s.replace(/[.,]/g, '');
  return s.replace(/\s+/g, ' ').trim();
}
const normPlat = s => T(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const normId = s => T(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
function modelOf(o) {
  return [o.ja, o.mk, o.ty].map(T).filter(Boolean).join(' ').toUpperCase()
    .replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
}
/* tahun: 4 digit -> angka; kosong -> ''; selain itu teks apa adanya (ditandai) */
function parseYear(v) {
  const s = T(v);
  if (!s) return '';
  if (/^(19|20)\d{2}$/.test(s)) return +s;
  return s;
}
/* angka gaya Indonesia: "1.250.000", "1.250.000,50", "Rp 1250000"; null = tak terbaca */
function parseIDNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = T(v);
  if (!s) return '';
  s = s.replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return parseFloat(s.replace(/,/g, ''));
  if (/^\d+(,\d+)?$/.test(s)) return parseFloat(s.replace(',', '.'));
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  return null;
}

/* ---------------------------------------------------------------------------
   3. PENYIMPANAN (localStorage, ringkas, gagal-simpan selalu diberitahukan)
   --------------------------------------------------------------------------- */
function fresh() {
  return { names: [], nks: [], nmIdx: new Map(), imp: 0, alias: {}, last: { pkb: {}, dt: {}, ab: {} },
           riwayat: [], pkb: [], dt: [], ab: [], bytes: 0 };
}
function nameIdx(S, raw, nk) {
  let i = S.nmIdx.get(nk);
  if (i === undefined) { i = S.names.length; S.names.push((typeof V_namaBersih === 'function' && V_namaBersih(raw)) || raw); S.nks.push(nk); S.nmIdx.set(nk, i); }
  return i;
}
/* baris tersimpan sebagai array: [ni, nomorKemunculan, idImpor, ...kolom sesuai SPEC.f] */
function deflate(S) {
  const o = { v: 1, names: S.names, imp: S.imp, alias: S.alias, last: S.last, riwayat: S.riwayat };
  TYPES.forEach(t => { o[t] = S[t].map(r => [r.ni, r.o, r.i].concat(SPEC[t].f.map(k => r[k]))); });
  return o;
}
function inflate(j) {
  const S = fresh();
  if (!j || j.v !== 1 || !Array.isArray(j.names)) return S;
  j.names.forEach(raw => { const s = String(raw); nameIdx(S, s, NK(s)); });
  S.imp = +j.imp || 0;
  S.alias = (j.alias && typeof j.alias === 'object') ? j.alias : {};
  S.last = { pkb: {}, dt: {}, ab: {} };
  TYPES.forEach(t => { if (j.last && j.last[t]) S.last[t] = j.last[t]; });
  S.riwayat = Array.isArray(j.riwayat) ? j.riwayat : [];
  TYPES.forEach(t => {
    S[t] = (Array.isArray(j[t]) ? j[t] : []).filter(a => Array.isArray(a) && a[0] >= 0 && a[0] < S.names.length).map(a => {
      const r = { ni: a[0], o: a[1] || 0, i: a[2] || 0 };
      SPEC[t].f.forEach((k, x) => { r[k] = a[3 + x] === undefined || a[3 + x] === null ? '' : a[3 + x]; });
      return r;
    });
  });
  rebuildLast(S);
  return S;
}
/* "impor terakhir yang menyentuh perusahaan ini" diturunkan dari kolom impor_id tiap baris,
   jadi tidak perlu disimpan atau disinkronkan terpisah */
function rebuildLast(S) {
  S.last = { pkb: {}, dt: {}, ab: {} };
  TYPES.forEach(t => S[t].forEach(r => { const nk = S.nks[r.ni]; if ((S.last[t][nk] || 0) < r.i) S.last[t][nk] = r.i; }));
}
const clone = S => inflate(JSON.parse(JSON.stringify(deflate(S))));

/* ---------------------------------------------------------------------------
   4. KUNCI BARIS
   --------------------------------------------------------------------------- */
const thStr = th => (th === '' || th === null || th === undefined) ? '?' : String(th);
function rowKey(S, t, r) {
  if (t === 'pkb') return 'P|' + normPlat(r.np);
  return S.nks[r.ni] + '|' + modelOf(r) + '|' + thStr(r.th) + '#' + (r.o || 1);
}
function indexOf(S, t) {
  const m = new Map();
  S[t].forEach(r => { m.set(rowKey(S, t, r), r); });
  return m;
}

/* ---------------------------------------------------------------------------
   5. MEMBACA WORKBOOK (form yang diisi perusahaan)
   --------------------------------------------------------------------------- */
function parseSheet(t, rows) {
  const sp = SPEC[t];
  const P = { type: t, headerRow: -1, items: [], skipped: [], unknown: [], ignored: [], scanned: 0,
              nks: new Set(), tahunAneh: [], tahunKosong: [], hargaAneh: [], error: '' };
  const alias = new Map();
  sp.cols.forEach(c => c.al.forEach(a => alias.set(hn(a), c.k)));
  const ign = new Set(sp.ignore.map(hn));

  /* judul kolom dicari dari NAMA (bukan nomor baris): baris di 25 teratas yang
     paling banyak mengandung nama kolom yang dikenal, minimal 4 */
  let best = -1, bs = 0;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    let s = 0; const seen = new Set();
    (rows[i] || []).forEach(c => { const k = alias.get(hn(c)); if (k && !seen.has(k)) { seen.add(k); s++; } });
    if (s > bs) { bs = s; best = i; }
  }
  if (bs < 4) { P.error = 'baris judul kolom tidak dikenali (butuh minimal 4 kolom bernama sama seperti di form)'; return P; }
  P.headerRow = best + 1;

  const map = {};
  (rows[best] || []).forEach((c, j) => {
    const h = hn(c); if (!h) return;
    const k = alias.get(h);
    if (k) { if (map[k] === undefined) map[k] = j; else P.unknown.push(T(c) + ' (kolom ganda)'); }
    else if (ign.has(h)) { if (h !== 'NO') P.ignored.push(T(c)); }
    else P.unknown.push(T(c));
  });
  if (map.n === undefined) { P.error = 'kolom NAMA PERUSAHAAN tidak ditemukan'; return P; }

  const occ = new Map(), seenPlat = new Map();
  for (let i = best + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const c0 = T(row[0]);
    if (/^\(\s*\*\s*\)$/.test(c0) || /^TOTAL\b/i.test(c0)) break;   /* petunjuk pengisian / baris total di bawah data */
    if (/^\(\s*[a-z]\s*\)$/i.test(c0)) continue;                     /* baris huruf (a),(b),... */
    const nameRaw = T(row[map.n]);
    if (!nameRaw) continue;
    P.scanned++;
    const rowNo = i + 1;

    const f = {};
    sp.cols.forEach(c => {
      if (c.k === 'n') return;
      const j = map[c.k], v = (j === undefined) ? '' : row[j];
      if (c.t === 'y') f[c.k] = parseYear(v);
      else if (c.t === 'n') {
        const n = parseIDNum(v);
        if (n === '') f[c.k] = '';
        else if (n === null) { f[c.k] = T(v); P.hargaAneh.push(rowNo); }
        else f[c.k] = n;
      } else f[c.k] = T(v);
    });
    const nk = NK(nameRaw);
    let key, o = 0;
    if (t === 'pkb') {
      const np = normPlat(f.np);
      if (!np) { P.skipped.push({ rowNo, why: 'NOPOL kosong' }); continue; }
      key = 'P|' + np;
      if (seenPlat.has(key)) { P.skipped.push({ rowNo, why: 'NOPOL sama dengan baris ' + seenPlat.get(key) }); continue; }
      seenPlat.set(key, rowNo);
    } else {
      const model = modelOf(f);
      if (!model) { P.skipped.push({ rowNo, why: 'jenis, merk, dan type kosong' }); continue; }
      const k0 = nk + '|' + model + '|' + thStr(f.th);
      o = (occ.get(k0) || 0) + 1; occ.set(k0, o);
      key = k0 + '#' + o;
    }
    if (f.th === '') P.tahunKosong.push(rowNo);
    else if (typeof f.th !== 'number') P.tahunAneh.push(rowNo);
    P.nks.add(nk);
    P.items.push({ rowNo, nameRaw, nk, f, key, o });
  }
  return P;
}

function parseWorkbook(XL, wb) {
  const out = { parsed: {}, otherSheets: [], missing: [] };
  const used = new Set();
  TYPES.forEach(t => {
    const sp = SPEC[t];
    const name = wb.SheetNames.find(n => !used.has(n) && sp.hint.some(h => hn(n).indexOf(h) >= 0));
    if (!name) { out.missing.push(t); return; }
    used.add(name);
    const rows = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: true });
    const P = parseSheet(t, rows);
    P.sheetName = name;
    out.parsed[t] = P;
  });
  wb.SheetNames.forEach(n => { if (!used.has(n)) out.otherSheets.push(n); });
  return out;
}

/* ---------------------------------------------------------------------------
   6. HUBUNGAN KE DATABASE PERUSAHAAN -- hanya cocok persis, tidak menebak
   --------------------------------------------------------------------------- */
function makeLinker(S, comps) {
  const byStrip = new Map(), byExact = new Map();
  (comps || []).forEach(c => {
    const s = strip(c.n);
    if (s) { if (!byStrip.has(s)) byStrip.set(s, []); byStrip.get(s).push(c); }
    const e = String(c.n || '').replace(/"/g, '').toUpperCase().trim();
    if (e) { if (!byExact.has(e)) byExact.set(e, []); byExact.get(e).push(c); }
  });
  const link = function (nk) {
    const al = S.alias[nk];
    if (al) {
      const a = byExact.get(String(al).replace(/"/g, '').toUpperCase().trim());
      if (a && a.length === 1) return { c: a[0], via: 'manual' };
      if (a && a.length > 1) return { amb: a, via: 'manual' };
    }
    const s = strip(nk);
    const a = s ? byStrip.get(s) : null;
    if (a && a.length === 1) return { c: a[0], via: 'nama' };
    if (a && a.length > 1) return { amb: a, via: 'nama' };
    return null;
  };
  link.find = label => {
    const a = byExact.get(String(label || '').replace(/"/g, '').toUpperCase().trim());
    return (a && a.length === 1) ? a[0] : null;
  };
  return link;
}

/* ---------------------------------------------------------------------------
   7. RENCANA IMPOR (tanpa mengubah apa pun) DAN PENERAPANNYA
   --------------------------------------------------------------------------- */
function differs(t, ex, it) {
  return SPEC[t].f.some(k => it.f[k] !== '' && it.f[k] !== undefined && String(it.f[k]) !== String(ex[k]));
}
function plan(S, W, link) {
  const rep = {};
  TYPES.forEach(t => {
    const P = W.parsed[t];
    if (!P) return;
    if (P.error) { rep[t] = { error: P.error, sheetName: P.sheetName }; return; }
    const idx = indexOf(S, t);
    const fileKeys = new Set(P.items.map(it => it.key));
    const ids = new Map();
    if (SPEC[t].ids.length) {
      S[t].forEach(row => {
        const k = rowKey(S, t, row);
        SPEC[t].ids.forEach(fk => { const v = normId(row[fk]); if (v) ids.set(S.nks[row.ni] + '|' + fk + '|' + v, k); });
      });
    }
    const r = { sheetName: P.sheetName, headerRow: P.headerRow, scanned: P.scanned, ok: P.items.length,
                baru: 0, timpa: 0, berubah: 0, pindah: [], gone: 0, dupSuspect: [], dupFile: [],
                skipped: P.skipped, unknown: P.unknown, ignored: P.ignored,
                tahunAneh: P.tahunAneh, tahunKosong: P.tahunKosong, hargaAneh: P.hargaAneh,
                names: new Map(), unlinked: [] };
    const idSeen = new Map();
    P.items.forEach(it => {
      r.names.set(it.nk, (r.names.get(it.nk) || 0) + 1);
      const ex = idx.get(it.key);
      if (ex) {
        r.timpa++;
        if (differs(t, ex, it)) r.berubah++;
        if (t === 'pkb' && S.nks[ex.ni] !== it.nk) r.pindah.push({ rowNo: it.rowNo, np: it.f.np, dari: S.names[ex.ni], ke: it.nameRaw });
      } else r.baru++;
      SPEC[t].ids.forEach(fk => {
        const v = normId(it.f[fk]); if (!v) return;
        const ik = it.nk + '|' + fk + '|' + v;
        if (idSeen.has(ik) && idSeen.get(ik) !== it.key) r.dupFile.push({ rowNo: it.rowNo, field: fk, v: it.f[fk] });
        else idSeen.set(ik, it.key);
        const exKey = ids.get(ik);
        if (exKey && exKey !== it.key && !fileKeys.has(exKey)) r.dupSuspect.push({ rowNo: it.rowNo, field: fk, v: it.f[fk] });
      });
    });
    S[t].forEach(row => { if (P.nks.has(S.nks[row.ni]) && !fileKeys.has(rowKey(S, t, row))) r.gone++; });
    if (link) r.unlinked = Array.from(r.names.keys()).filter(nk => { const L = link(nk); return !(L && L.c); });
    rep[t] = r;
  });
  return rep;
}
function apply(S, W, meta) {
  const imp = (meta && meta.imp > 0) ? meta.imp : (S.imp || 0) + 1;
  S.imp = Math.max(S.imp || 0, imp);
  const cnt = {};
  TYPES.forEach(t => {
    const P = W.parsed[t];
    if (!P || P.error) return;
    const idx = indexOf(S, t);
    let baru = 0, timpa = 0;
    P.items.forEach(it => {
      const ni = nameIdx(S, it.nameRaw, it.nk);
      const row = idx.get(it.key);
      if (row) {
        row.i = imp; row.ni = ni;
        SPEC[t].f.forEach(k => { if (it.f[k] !== '' && it.f[k] !== undefined) row[k] = it.f[k]; });
        timpa++;
      } else {
        const nr = { ni, o: it.o || 0, i: imp };
        SPEC[t].f.forEach(k => { nr[k] = it.f[k] === undefined ? '' : it.f[k]; });
        S[t].push(nr); idx.set(it.key, nr); baru++;
      }
    });
    P.nks.forEach(nk => { S.last[t][nk] = imp; });
    cnt[t] = { baru, timpa };
  });
  S.riwayat.push({ i: imp, tgl: (meta && meta.tgl) || '', file: (meta && meta.file) || '', oleh: (meta && meta.oleh) || '', n: cnt });
  S.riwayat = S.riwayat.slice(-30);
  return cnt;
}

/* ---------------------------------------------------------------------------
   8. EKSPOR -- tata letak sama dengan form, jadi bisa diimpor ulang
   --------------------------------------------------------------------------- */
function buildWB(XL, S) {
  const wb = XL.utils.book_new();
  TYPES.forEach(t => {
    const sp = SPEC[t];
    const head = ['NO'].concat(sp.cols.map(c => c.lbl));
    const letters = head.map((_, i) => '(' + String.fromCharCode(97 + i) + ')');
    const body = S[t].map((r, i) => [i + 1].concat(sp.cols.map(c => {
      const v = c.k === 'n' ? S.names[r.ni] : r[c.k];
      return (v === '' || v === undefined || v === null) ? null : v;
    })));
    const ws = XL.utils.aoa_to_sheet([[sp.title], head, letters].concat(body));
    ws['!cols'] = head.map((h, i) => ({ wch: i === 0 ? 5 : Math.min(38, Math.max(12, h.length + 2)) }));
    XL.utils.book_append_sheet(wb, ws, sp.sheetName);
  });
  const info = [
    ['Ekspor Data Unit -- SIPOTDA'],
    ['Tanggal ekspor', new Date().toISOString().slice(0, 10)],
    ['Isi', TYPES.map(t => SPEC[t].short + ': ' + S[t].length + ' unit').join(' | ')],
    ['Catatan', 'Tata letak sama dengan Form Matriks Pendataan Pajak, sehingga file ini bisa diimpor ulang.'],
    ['Catatan', 'Kolom PKB, PAB, dan tanggal pembayaran tidak disimpan di Data Unit, jadi tidak ikut diekspor.']
  ];
  XL.utils.book_append_sheet(wb, XL.utils.aoa_to_sheet(info), 'INFO');
  return wb;
}

/* ---------------------------------------------------------------------------
   8b. FORMAT SERVER (Supabase). Baris dikirim [kunci, nama, nk, o, impor_id, {kolom tak kosong}]
       dan diterima [kunci, nama, o, impor_id, {kolom}].
   --------------------------------------------------------------------------- */
function dOf(t, r) {
  const d = {};
  SPEC[t].f.forEach(k => { const v = r[k]; if (v !== '' && v !== undefined && v !== null) d[k] = v; });
  return d;
}
function toSrvRow(S, t, r) { return [rowKey(S, t, r), S.names[r.ni], S.nks[r.ni], r.o || 0, r.i || 0, dOf(t, r)]; }
function fromSrv(j) {
  const S = fresh();
  if (!j || !j.rows) return S;
  S.selisihKunci = 0;
  TYPES.forEach(t => {
    (Array.isArray(j.rows[t]) ? j.rows[t] : []).forEach(a => {
      const raw = String(a[1] === null || a[1] === undefined ? '' : a[1]);
      if (!raw) return;
      const ni = nameIdx(S, raw, NK(raw));
      const d = (a[4] && typeof a[4] === 'object') ? a[4] : {};
      const r = { ni, o: +a[2] || 0, i: +a[3] || 0 };
      SPEC[t].f.forEach(k => { r[k] = (d[k] === undefined || d[k] === null) ? '' : d[k]; });
      if (rowKey(S, t, r) !== a[0]) S.selisihKunci++;   /* aturan kunci berubah sejak data ditulis */
      S[t].push(r);
    });
  });
  S.alias = (j.alias && typeof j.alias === 'object') ? j.alias : {};
  S.imp = +j.imp || 0;
  S.riwayat = Array.isArray(j.riwayat) ? j.riwayat : [];
  rebuildLast(S);
  return S;
}
/* baris di data lokal yang belum ada di server (dibanding kunci di server) */
function diffLocal(L, X) {
  const out = { n: 0, rows: { pkb: [], dt: [], ab: [] }, alias: {} };
  TYPES.forEach(t => {
    const have = new Set(indexOf(X, t).keys());
    L[t].forEach(r => { if (!have.has(rowKey(L, t, r))) { out.rows[t].push(r); out.n++; } });
  });
  Object.keys(L.alias || {}).forEach(nk => { if (!(X.alias && X.alias[nk])) { out.alias[nk] = L.alias[nk]; out.n++; } });
  return out;
}
const maxImp = S => TYPES.reduce((m, t) => S[t].reduce((a, r) => Math.max(a, r.i || 0), m), 0);

const API = { SPEC, TYPES, T, hn, NK, strip, normPlat, modelOf, parseYear, parseIDNum, fresh, deflate, inflate, clone,
              rowKey, indexOf, parseSheet, parseWorkbook, makeLinker, plan, apply, buildWB, nameIdx,
              rebuildLast, dOf, toSrvRow, fromSrv, diffLocal, maxImp };
const ROOT = (typeof window !== 'undefined') ? window : globalThis;
ROOT.V_UNIT_API = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;


/* ===========================================================================
   9. TAMPILAN + SINKRON SUPABASE (hanya jalan kalau halaman punya #unitview)
   ---------------------------------------------------------------------------
   Sumber kebenaran = Supabase (tabel unit_data lewat fungsi RPC, lihat
   supabase_data_unit.sql). localStorage hanya cache supaya cepat tampil dan
   tetap terbaca saat sambungan putus.

   - Tulis (impor, hapus, tautkan, pulihkan) HANYA lewat server. Kalau server
     menolak atau tidak terjangkau, layar dan cache TIDAK diubah dan pesannya
     ditampilkan. Tidak ada simpan-diam-diam ke lokal saat Supabase aktif.
   - Sesudah menulis, jumlah di server diverifikasi (unit_ringkas) dan hasilnya
     ditampilkan.
   - Data lokal versi sebelumnya yang belum ada di server tidak dibuang dan
     tidak dikirim otomatis: muncul tombol "Kirim ke server" (admin).
   - Kalau Supabase memang tidak aktif (mis. berkas dibuka tanpa konfigurasi),
     modul bekerja lokal seperti biasa.
   =========================================================================== */
if (typeof document === 'undefined' || !document.getElementById('unitview')) return;

const $ = id => document.getElementById(id);
const esc = s => String(s === null || s === undefined ? '' : s)
  .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = n => (typeof n === 'number') ? n.toLocaleString('id-ID') : esc(n);
const fmtI = n => (typeof V_fmt === 'function') ? V_fmt(n) : fmtN(n);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BATCH = 500;
const LOKALKEY = KEY + '_lokal';

let LS_OK = true;
try { localStorage.setItem('__u', '1'); localStorage.removeItem('__u'); } catch (e) { LS_OK = false; }
let MEM = null;

/* ----- cache lokal ----- */
let S = fresh(), LOCAL_RAW = null, LOCAL_UNSYNCED = false;
try {
  const raw = LS_OK ? localStorage.getItem(KEY) : null;
  if (raw) {
    const j = JSON.parse(raw);
    S = inflate(j); S.bytes = raw.length; LOCAL_RAW = raw;
    LOCAL_UNSYNCED = !j.sync && (S.pkb.length + S.dt.length + S.ab.length) > 0;   /* bukan cermin server = data lokal murni */
  }
} catch (e) {
  try { localStorage.setItem(KEY + '_rusak', localStorage.getItem(KEY)); } catch (e2) {}
  setTimeout(() => alert('Data Unit tersimpan di browser ini tidak terbaca (mungkin rusak). Salinannya diamankan di kunci "' + KEY + '_rusak". Data Unit dimulai kosong; jangan impor dulu sebelum salinan itu diperiksa.'), 300);
}
function cacheWrite(X, sync) {
  const o = deflate(X); o.sync = sync ? 1 : 0;
  const json = JSON.stringify(o);
  try { if (LS_OK) localStorage.setItem(KEY, json); else MEM = json; X.bytes = json.length; return true; }
  catch (e) { return false; }
}
/* mode lokal murni (Supabase tidak aktif): perilaku lama, gagal simpan = peringatan + batal */
function commitLocal(mutator) {
  const X = clone(S);
  mutator(X);
  if (!cacheWrite(X, false)) {
    alert('Data Unit gagal disimpan: penyimpanan browser penuh. Perubahan dibatalkan.\n\nUnduh Cadangan dulu, lalu kosongkan sebagian data lain di browser ini (mis. lampiran PDF laporan) dan coba lagi.');
    return false;
  }
  S = X;
  return true;
}

/* ----- Supabase ----- */
const SRV = { ok: false, dimuat: false, memuat: false, sibuk: false, err: '', kode: 0, waktu: 0, verif: null,
              coba: 0, terakhirCoba: 0, lokal: null, prog: '' };
const srvOn = () => (typeof V_srvAktif === 'function') && V_srvAktif();
async function rpc(nama, badan) {
  const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(badan || {}) });
  if (!res.ok) {
    const t = (await res.text().catch(() => '')).slice(0, 300);
    const e = new Error('HTTP ' + res.status + (t ? ' — ' + t : '')); e.status = res.status; e.body = t;
    throw e;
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
  if (s === 404 || /PGRST202|42883|Could not find the function|does not exist/.test(b)) return 'Fungsi Data Unit belum ada di Supabase. Jalankan berkas supabase_data_unit.sql di SQL Editor Supabase, lalu klik "Muat ulang".';
  if (/Hanya admin/.test(b)) return 'Hanya admin yang boleh mengubah Data Unit.';
  if (s === 401) return 'Belum masuk, atau sesi sudah berakhir. Masuk dulu, lalu klik "Muat ulang".';
  if (s === 403) return 'Akses ditolak untuk akun ini.';
  return (e && e.message) || String(e);
}
const bolehTulis = () => {
  if (!srvOn() || SRV.ok) return true;
  alert('Data Unit belum tersambung ke Supabase, jadi perubahan tidak disimpan.\n\n' + (SRV.err || 'Klik "Muat ulang" untuk mencoba menyambung.'));
  return false;
};

let CUR = 'pkb', PENDING = null, MSG = '', MSGERR = '', NAMES_OPEN = null, VIEW = [], IDX = null;
let compCache = { src: null, alias: null, link: null };
function linker() {
  const comps = (typeof COMPANIES !== 'undefined') ? COMPANIES : [];
  if (compCache.src !== comps || compCache.alias !== S.alias) { compCache = { src: comps, alias: S.alias, link: makeLinker(S, comps) }; }
  return compCache.link;
}

async function verifikasi() {
  try {
    const r = await rpc('unit_ringkas', {});
    SRV.verif = { ok: r.pkb === S.pkb.length && r.dt === S.dt.length && r.ab === S.ab.length, r, at: Date.now() };
  } catch (e) { SRV.verif = { ok: false, err: ket(e), at: Date.now() }; }
}
function pendingLocal(X) {
  let raw = LOCAL_UNSYNCED ? LOCAL_RAW : null;
  if (!raw && LS_OK) { try { raw = localStorage.getItem(LOKALKEY); } catch (e) {} }
  SRV.lokal = null;
  if (!raw) return;
  try {
    const L = inflate(JSON.parse(raw));
    const diff = diffLocal(L, X);
    if (diff.n > 0) { SRV.lokal = { S: L, diff }; if (LS_OK) { try { localStorage.setItem(LOKALKEY, raw); } catch (e) {} } }
    else { if (LS_OK) localStorage.removeItem(LOKALKEY); LOCAL_UNSYNCED = false; }
  } catch (e) { if (LS_OK) localStorage.removeItem(LOKALKEY); }
}
async function serverLoad() {
  if (!srvOn() || SRV.memuat) return false;
  SRV.memuat = true; SRV.terakhirCoba = Date.now(); SRV.coba++;
  paintSrv();
  try {
    const X = fromSrv(await rpc('unit_muat_semua', {}));
    pendingLocal(X);
    S = X; cacheWrite(S, true);
    SRV.ok = true; SRV.dimuat = true; SRV.err = ''; SRV.kode = 0; SRV.waktu = Date.now(); SRV.coba = 0;
    SRV.memuat = false;
    await verifikasi();
    refreshViews();
    return true;
  } catch (e) {
    SRV.ok = false; SRV.err = ket(e); SRV.kode = e.status || 0; SRV.memuat = false;
    paintSrv();
    return false;
  }
}
/* dipanggil dari mana pun yang butuh data; mencoba menyambung bila belum, tanpa membanjiri server */
function ensureServer(paksa) {
  if (!srvOn() || SRV.ok || SRV.memuat || SRV.sibuk) return;
  if (typeof V_AUTH !== 'undefined' && typeof V_AUTH.masuk === 'function' && !V_AUTH.masuk()) return;
  if (!paksa && (SRV.coba >= 6 || Date.now() - SRV.terakhirCoba < 6000)) return;
  serverLoad();
}
/* setelah data server datang, gambar ulang layar yang sedang terbuka */
function refreshViews() {
  const v = document.querySelector('.view.active');
  try {
    if (v && v.id === 'unitview') render();
    else if (v && v.id === 'execview' && typeof renderExec === 'function') renderExec();
    else if (v && v.id === 'abdash' && typeof renderABDash === 'function') renderABDash();
    else if (v && v.id === 'ablist' && typeof renderABList === 'function') renderABList();
    const d = document.getElementById('detail');
    if (d && d.classList.contains('open') && typeof curDetail !== 'undefined' && curDetail && typeof showDetail === 'function') showDetail(curDetail);
  } catch (e) { console.error('Data Unit: gagal menyegarkan tampilan', e); }
}

/* ----- CSS ----- */
const css = document.createElement('style');
css.textContent = `
#unitview .dbwrap{overflow:auto}
#unitview .dbtablewrap{flex:none;max-height:58vh;min-height:200px}
#unitview .un-tabs{display:flex;gap:6px;flex:none}
#unitview .un-tabs .fbtn{padding:8px 13px;font-size:12px}
#unitview .un-info{font-size:11.5px;color:var(--muted);margin:2px 0 8px;line-height:1.55}
#unitview .un-info b{color:var(--ink)}
#unitview .un-prev ul{margin:5px 0 0;padding-left:18px}
#unitview .un-prev li{margin:2px 0}
#unitview .un-prev li.w{color:#8F5E0C}
#unitview .un-tag{display:inline-block;font-size:9.5px;font-weight:700;padding:1px 6px;border-radius:4px;color:#fff;white-space:nowrap}
#unitview .un-ok{background:#0B9160}#unitview .un-no{background:#DFA22B}#unitview .un-old{background:#94A3B8}
#unitview .un-names{margin:8px 0;border:1px solid var(--line);border-radius:10px;background:#fff;padding:8px 12px}
#unitview .un-names summary{cursor:pointer;font-weight:700;font-size:12px}
#unitview .un-names input{flex:1 1 200px;min-width:0;font-size:11.5px;padding:5px 8px}
#unitview .un-nrow{padding:9px 0;border-top:1px solid var(--line2,#E6EAF0)}
#unitview .un-nrow .un-tag{margin-left:6px}
#unitview .un-cnt{display:block;font-size:11px;color:var(--muted);margin-top:2px}
#unitview .un-nact{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px;font-size:12px}
#unitview .un-msg{margin:6px 0;padding:8px 12px;border-radius:10px;background:#ECFAF3;border:1px solid #BFE8D3;color:#0B6B47;font-size:12px}
#unitview .un-msg.e{background:#FFF0F4;border-color:#F5C2D0;color:#B01441}
#unitview .un-srv{margin:6px 0;padding:8px 12px;border-radius:10px;font-size:12px;line-height:1.5;border:1px solid var(--line);background:#fff}
#unitview .un-srv.g{background:#ECFAF3;border-color:#BFE8D3;color:#0B6B47}
#unitview .un-srv.e{background:#FFF0F4;border-color:#F5C2D0;color:#B01441}
#unitview .un-srv.w{background:#FFFAEF;border-color:#F6DA9C;color:#7A5A0E}
#unitview .un-srv button{margin-left:6px;padding:3px 10px;font-size:11px}
#unitview .un-x{font:inherit;font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;border:1px solid var(--line);background:#fff;color:var(--red,#B01441);cursor:pointer}
#unitview button:disabled{opacity:.55;cursor:default}
.un-mini{font-size:11px;color:var(--muted)}
.un-tb td,.un-tb th{font-size:11.5px}
@media (max-width:820px){#unitview.view.active{flex-direction:column;overflow-y:auto;display:block}
 #unitview .un-tabs{width:100%}#unitview .un-tabs .fbtn{flex:1}}
`;
document.head.appendChild(css);

/* ----- status sambungan ----- */
function paintSrv() {
  const el = $('un_srv'); if (!el) return;
  let h = '';
  const jam = t => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (!srvOn()) h = `<div class="un-srv">☁️ Supabase tidak aktif di sesi ini, jadi Data Unit hanya disimpan di browser ini (lokal).</div>`;
  else if (SRV.memuat && !SRV.dimuat) h = `<div class="un-srv">☁️ Menghubungi Supabase…</div>`;
  else if (!SRV.ok) h = `<div class="un-srv e"><b>Belum tersambung ke Supabase.</b> ${esc(SRV.err || 'Menunggu masuk atau sambungan.')}<button class="fbtn sec" data-act="reload">Muat ulang</button>` +
        `${SRV.dimuat ? '<div class="un-mini">Yang tampil adalah data terakhir yang berhasil dimuat. Perubahan ditolak sampai tersambung.</div>' : ''}</div>`;
  else {
    const v = SRV.verif, r = v && v.r;
    const ver = !v ? '' : v.ok
      ? ` · ✓ terverifikasi di server: PKB ${fmtN(r.pkb)}, dump truck ${fmtN(r.dt)}, alat berat ${fmtN(r.ab)}`
      : (v.err ? ` · verifikasi gagal: ${esc(v.err)}` : ` · ⚠️ jumlah di server (PKB ${fmtN(r.pkb)}, dump truck ${fmtN(r.dt)}, alat berat ${fmtN(r.ab)}) berbeda dengan di layar. Klik Muat ulang`);
    h = `<div class="un-srv ${v && !v.ok ? 'w' : 'g'}">☁️ <b>Tersimpan di Supabase</b>${ver} · dimuat ${jam(SRV.waktu)}<button class="fbtn sec" data-act="reload">Muat ulang</button></div>`;
  }
  if (SRV.ok && S.selisihKunci) h += `<div class="un-srv w">${S.selisihKunci} baris di server memakai aturan kunci yang berbeda dari versi ini. Impor ulang file terakhir akan merapikannya; sampai itu, unit tersebut bisa terbaca ganda.</div>`;
  if (SRV.ok && SRV.lokal) {
    const n = SRV.lokal.diff.n;
    h += `<div class="un-srv w">Ada <b>${fmtN(n)}</b> unit/tautan di browser ini yang <b>belum ada di server</b> (dari penggunaan sebelum tersambung Supabase). Data itu tidak hilang dan tidak dikirim otomatis.` +
         `<button class="fbtn sec" data-adm="1" data-act="kirimlokal">Kirim ke server</button><button class="fbtn sec" data-adm="1" data-act="buanglokal">Buang</button></div>`;
  }
  if (SRV.prog) h += `<div class="un-srv">⏳ ${esc(SRV.prog)}</div>`;
  el.innerHTML = h;
}
function lockUI(b) { document.querySelectorAll('#unitview .dbbar button, #un_srv button, #un_prev button').forEach(x => { x.disabled = b; }); }
async function sibuk(judul, fn) {
  if (SRV.sibuk) return null;
  SRV.sibuk = true; MSG = ''; MSGERR = ''; SRV.prog = judul + '…'; paintSrv(); lockUI(true);
  try { return await fn(t => { SRV.prog = judul + ' ' + t; paintSrv(); }); }
  catch (e) {
    MSGERR = judul + ' gagal: ' + ket(e);
    alert(MSGERR + '\n\nData di layar dan di cache tidak diubah oleh langkah yang gagal.' + (SRV.ok ? '\nBila sebagian sudah terkirim ke server, impor ulang aman (tidak menggandakan).' : ''));
    await serverLoad();   /* selaraskan tampilan dengan keadaan server sebenarnya */
    if (PENDING && PENDING.W) { try { PENDING.PL = plan(S, PENDING.W, linker()); } catch (e2) {} }   /* pratinjau ikut dihitung ulang */
    return null;
  } finally { SRV.sibuk = false; SRV.prog = ''; lockUI(false); render(); }
}
async function pushRows(t, rows, prog) {
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH);
    await retry(() => rpc('unit_simpan', { p_jenis: t, p_rows: chunk }));
    if (prog) prog(SPEC[t].short + ' ' + fmtN(Math.min(i + BATCH, rows.length)) + '/' + fmtN(rows.length));
  }
}
const emailNow = () => (typeof V_AUTH !== 'undefined' && V_AUTH.email) ? V_AUTH.email : '';
const today = () => new Date().toISOString().slice(0, 10);
const todayId = () => (typeof todayStr === 'function') ? todayStr() : today();

/* ----- info & tab ----- */
function renderInfo() {
  const n = t => S[t].length;
  const kb = Math.max(1, Math.round((S.bytes || 0) / 1024));
  const names = new Set(); TYPES.forEach(t => S[t].forEach(r => names.add(r.ni)));
  const last = S.riwayat && S.riwayat.length ? S.riwayat[S.riwayat.length - 1] : null;
  $('un_info').innerHTML =
    `<b>${fmtN(n('pkb'))}</b> kendaraan · <b>${fmtN(n('dt'))}</b> dump truck · <b>${fmtN(n('ab'))}</b> alat berat dari <b>${names.size}</b> nama perusahaan · ` +
    `cache ${kb} KB${LS_OK ? '' : ' · <span style="color:var(--red)">penyimpanan browser tidak tersedia; unduh Cadangan</span>'}` +
    (last ? `<br>Impor terakhir: ${esc(last.file || '-')}${last.tgl ? ' (' + esc(last.tgl) + ')' : ''}${last.oleh ? ' oleh ' + esc(last.oleh) : ''}` : '') +
    `<br>Baris disimpan ringkas dan file Excel-nya tidak disimpan. Kolom PKB, PAB, dan tanggal pembayaran diabaikan.` +
    (MSG ? `<div class="un-msg">${MSG}</div>` : '') + (MSGERR ? `<div class="un-msg e">${esc(MSGERR)}</div>` : '');
  document.querySelectorAll('#un_tabs button').forEach(b => {
    b.className = 'fbtn ' + (b.dataset.t === CUR ? 'pri' : 'sec');
    b.textContent = SPEC[b.dataset.t].short + ' (' + n(b.dataset.t) + ')';
  });
}

/* ----- pratinjau impor ----- */
function rowsTxt(a, max) {
  const s = a.slice(0, max).map(x => typeof x === 'object' ? ('baris ' + x.rowNo + ': ' + x.why) : x);
  return s.join('; ') + (a.length > max ? '; dst.' : '');
}
function prevHTML() {
  const { file, W, PL } = PENDING;
  let any = false, h = `<div class="notebox un-prev" style="margin:8px 0"><b>Pratinjau impor: ${esc(file)}</b> (belum disimpan)`;
  TYPES.forEach(t => {
    const sp = SPEC[t], r = PL[t];
    if (!r) { h += `<div style="margin-top:8px"><b>${esc(sp.label)}</b>: sheet tidak ditemukan di file ini, dilewati.</div>`; return; }
    if (r.error) { h += `<div style="margin-top:8px"><b>${esc(sp.label)}</b> · sheet "${esc(T(r.sheetName))}" ditemukan, tetapi ${esc(r.error)}.</div>`; return; }
    if (r.ok) any = true;
    h += `<div style="margin-top:8px"><b>${esc(sp.label)}</b> · sheet "${esc(T(r.sheetName))}" · judul kolom di baris ${r.headerRow}<ul>`;
    h += `<li>${r.scanned} baris berisi nama perusahaan: <b>${r.baru} baru</b>, ${r.timpa} menimpa unit yang sudah ada (${r.berubah} di antaranya isinya berubah)</li>`;
    if (r.ignored.length) h += `<li>Kolom diabaikan sesuai aturan: ${esc(r.ignored.join(', '))}</li>`;
    if (r.unknown.length) h += `<li class="w">Kolom tidak dikenali (tidak dibaca): ${esc(r.unknown.join(', '))}</li>`;
    if (r.skipped.length) h += `<li class="w">${r.skipped.length} baris dilewati (${esc(rowsTxt(r.skipped, 6))})</li>`;
    if (r.tahunKosong.length) h += `<li class="w">Tahun kosong di ${r.tahunKosong.length} baris (baris ${esc(r.tahunKosong.slice(0, 8).join(', '))}${r.tahunKosong.length > 8 ? ', dst.' : ''})</li>`;
    if (r.tahunAneh.length) h += `<li class="w">Tahun bukan 4 digit di ${r.tahunAneh.length} baris, disimpan apa adanya (baris ${esc(r.tahunAneh.slice(0, 8).join(', '))})</li>`;
    if (r.hargaAneh.length) h += `<li class="w">Harga tidak terbaca sebagai angka di ${r.hargaAneh.length} baris, disimpan sebagai teks (baris ${esc(r.hargaAneh.slice(0, 8).join(', '))})</li>`;
    if (r.pindah.length) h += `<li class="w">${r.pindah.length} NOPOL pindah perusahaan: ${esc(r.pindah.slice(0, 3).map(x => x.np + ' dari ' + x.dari + ' ke ' + x.ke).join('; '))}${r.pindah.length > 3 ? '; dst.' : ''}</li>`;
    if (r.dupFile.length) h += `<li class="w">Nomor yang sama dipakai lebih dari satu unit dalam file ini: ${r.dupFile.length} kasus (baris ${esc(r.dupFile.slice(0, 6).map(x => x.rowNo).join(', '))})</li>`;
    if (r.dupSuspect.length) h += `<li class="w">Kemungkinan unit ganda: ${r.dupSuspect.length} baris punya nomor rangka/lambung/invoice yang sama dengan unit lama tetapi model atau tahunnya berbeda (baris ${esc(r.dupSuspect.slice(0, 6).map(x => x.rowNo).join(', '))}). Periksa dulu sebelum menyimpan.</li>`;
    if (r.gone) h += `<li>${r.gone} unit lama milik perusahaan ini tidak ada di file. Tidak dihapus; ditandai "tidak di file terbaru".</li>`;
    if (r.unlinked.length) h += `<li>${r.unlinked.length} nama perusahaan belum cocok dengan Database Potensi (bisa ditautkan setelah disimpan).</li>`;
    h += `</ul></div>`;
  });
  if (W.otherSheets.length) h += `<div style="margin-top:8px;color:var(--muted)">Sheet lain tidak dibaca: ${esc(W.otherSheets.join(', '))}</div>`;
  h += `<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">`;
  if (any) h += `<button class="fbtn pri" id="un_ok" data-adm="1">✅ Simpan${srvOn() ? ' ke Supabase' : ' ke Data Unit'}</button>`;
  else h += `<span style="font-weight:700">Tidak ada baris yang bisa disimpan dari file ini.</span>`;
  h += `<button class="fbtn sec" id="un_cancel">${any ? 'Batal' : 'Tutup'}</button></div></div>`;
  return h;
}
function renderPrev() { $('un_prev').innerHTML = PENDING ? prevHTML() : ''; }

/* ----- daftar nama yang belum cocok ----- */
function namesHTML() {
  const L = linker();
  const cnt = S.names.map(() => ({ pkb: 0, dt: 0, ab: 0 }));
  TYPES.forEach(t => S[t].forEach(r => { cnt[r.ni][t]++; }));
  const rows = [];
  S.names.forEach((raw, i) => {
    const nk = S.nks[i], lk = L(nk);
    if (lk && lk.c && lk.via === 'nama') return;
    const tot = cnt[i].pkb + cnt[i].dt + cnt[i].ab;
    if (!tot) return;
    rows.push({ i, raw, nk, lk, c: cnt[i], tot });
  });
  rows.sort((a, b) => b.tot - a.tot);
  const nUn = rows.filter(r => !(r.lk && r.lk.c)).length;
  const isOpen = NAMES_OPEN === null ? nUn > 0 : NAMES_OPEN;   /* terbuka otomatis kalau ada yang belum cocok */
  let h = `<details class="un-names" id="un_namesd" ${isOpen ? 'open' : ''}><summary>Nama perusahaan yang belum cocok atau ditautkan manual (${nUn} belum cocok)</summary>`;
  if (!rows.length) return h + `<div style="margin-top:6px;font-size:12px">Semua nama sudah cocok dengan Database Potensi.</div></details>`;
  h += `<div style="font-size:11.5px;color:var(--muted);margin:6px 0">Nama hanya dianggap cocok bila persis sama dengan nama di Database Potensi (titik, spasi, dan awalan PT/CV/UD diabaikan). Yang lain tidak ditebak: pilih perusahaannya sendiri.</div>`;
  h += `<div style="overflow:auto;max-height:300px">`;
  rows.slice(0, 80).forEach(r => {
    let st, act = '';
    if (r.lk && r.lk.c) { st = `<span class="un-tag un-ok">manual → ${esc(r.lk.c.n)}</span>`; act = `<button class="un-x" data-adm="1" data-act="off" data-nk="${esc(r.nk)}">Lepas tautan</button>`; }
    else if (r.lk && r.lk.amb) { st = `<span class="un-tag un-no">ambigu: ${r.lk.amb.length} perusahaan bernama sama</span>`; }
    else st = `<span class="un-tag un-no">belum cocok</span>`;
    let sug = '';
    if (!(r.lk && r.lk.c) && /^QQ\s+/.test(r.nk)) {
      const b = L(r.nk.replace(/^QQ\s+/, ''));
      if (b && b.c) sug = `<span>Awalan "QQ" (atas nama). Usulan: <b>${esc(b.c.n)}</b></span> <button class="fbtn sec" style="padding:4px 10px;font-size:11px" data-adm="1" data-act="sug" data-nk="${esc(r.nk)}" data-c="${esc(b.c.n)}">Setujui</button>`;
    }
    h += `<div class="un-nrow"><div><b>${esc(r.raw)}</b> ${st}<span class="un-cnt">${r.c.pkb} kendaraan · ${r.c.dt} dump truck · ${r.c.ab} alat berat</span></div>` +
         `<div class="un-nact">${sug}${act}` +
         (r.lk && r.lk.c ? '' : `<input list="complist" placeholder="pilih perusahaan di DB" data-adm="1" data-nk="${esc(r.nk)}"><button class="fbtn sec" style="padding:4px 10px;font-size:11px" data-adm="1" data-act="link" data-nk="${esc(r.nk)}">Tautkan</button>`) +
         `</div></div>`;
  });
  h += `</div>${rows.length > 80 ? `<div style="font-size:11px;color:var(--muted)">Menampilkan 80 dari ${rows.length} nama.</div>` : ''}</details>`;
  return h;
}
function renderNames() { $('un_names').innerHTML = namesHTML(); }

/* ----- tabel ----- */
function renderTable() {
  const sp = SPEC[CUR], L = linker();
  const q = ($('un_q').value || '').trim().toUpperCase();
  const vcols = sp.cols.filter(c => c.vw);
  let list = S[CUR].map((r, i) => ({ r, i, name: S.names[r.ni] }));
  if (q) list = list.filter(x => (x.name + ' ' + vcols.map(c => x.r[c.k]).join(' ')).toUpperCase().indexOf(q) >= 0);
  list.sort((a, b) => a.name.localeCompare(b.name) || a.i - b.i);
  const total = list.length;
  list = list.slice(0, 500);
  VIEW = list.map(x => x.r);
  let h = `<thead><tr><th>Perusahaan (di form)</th><th>Di Database Potensi</th>${vcols.map(c => `<th>${esc(c.vw)}</th>`).join('')}<th></th></tr></thead><tbody>`;
  if (!total) h += `<tr><td colspan="${vcols.length + 3}" style="padding:18px;color:var(--muted)">${S[CUR].length ? 'Tidak ada baris yang cocok dengan pencarian.' : 'Belum ada data. Klik "Impor Excel" lalu pilih Form Matriks yang sudah diisi perusahaan.'}</td></tr>`;
  list.forEach((x, vi) => {
    const r = x.r, lk = L(S.nks[r.ni]);
    const tag = lk && lk.c ? `<span class="un-tag un-ok" title="${esc(lk.c.n)}">${lk.via === 'manual' ? 'manual' : 'cocok'}</span> ${esc(lk.c.n)}`
      : lk && lk.amb ? '<span class="un-tag un-no">ambigu</span>' : '<span class="un-tag un-no">belum cocok</span>';
    const gone = (r.i < (S.last[CUR][S.nks[r.ni]] || 0)) ? ' <span class="un-tag un-old" title="Perusahaan ini diimpor ulang, dan unit ini tidak ada di file terbaru">tidak di file terbaru</span>' : '';
    h += `<tr><td>${esc(x.name)}${gone}</td><td style="font-size:11px">${tag}</td>` +
         vcols.map(c => `<td${c.t === 'n' ? ' class="num"' : ''}>${c.t === 'n' ? fmtN(r[c.k]) : esc(r[c.k])}</td>`).join('') +
         `<td><button class="un-x" data-adm="1" data-vi="${vi}" title="Hapus unit ini">Hapus</button></td></tr>`;
  });
  h += '</tbody>';
  $('un_table').innerHTML = h;
  $('un_count').textContent = total > 500 ? `Menampilkan 500 dari ${total} baris. Persempit dengan pencarian.` : (total + ' baris');
}
function render() { paintSrv(); renderInfo(); renderPrev(); renderNames(); renderTable(); }

/* ----- aksi ----- */
function readFile(f, asText, cb) {
  const r = new FileReader();
  r.onload = () => cb(r.result);
  r.onerror = () => alert('File tidak bisa dibaca: ' + f.name);
  asText ? r.readAsText(f) : r.readAsArrayBuffer(f);
}
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const unduhCadangan = (awalan) => download('sipotda_data_unit_' + (awalan || 'cadangan') + '_' + today() + '.json', new Blob([JSON.stringify(deflate(S))], { type: 'application/json' }));

$('un_imp').onclick = () => $('un_file').click();
$('un_file').addEventListener('change', e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet lalu muat ulang halaman.'); return; }
  readFile(f, false, async buf => {
    try {
      if (srvOn()) {           /* rencana impor harus dibandingkan dengan keadaan server TERKINI */
        SRV.prog = 'Menyegarkan data dari server sebelum membandingkan…'; paintSrv();
        const ok = await serverLoad(); SRV.prog = ''; paintSrv();
        if (!ok) { alert('Tidak bisa membaca keadaan server, jadi impor dibatalkan.\n\n' + SRV.err); return; }
      }
      const wb = XLSX.read(buf, { type: 'array' });
      const W = parseWorkbook(XLSX, wb);
      const PL = plan(S, W, linker());
      MSG = ''; MSGERR = ''; PENDING = { file: f.name, W, PL };
      render();
      $('un_prev').scrollIntoView({ block: 'nearest' });
    } catch (err) { alert('Gagal membaca Excel: ' + err.message); }
  });
});
$('un_prev').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !PENDING) return;
  if (b.id === 'un_cancel') { PENDING = null; render(); return; }
  if (b.id !== 'un_ok') return;
  const { file, W } = PENDING;
  if (!srvOn()) {
    let cnt;
    if (!commitLocal(X => { cnt = apply(X, W, { file, tgl: todayId() }); })) return;
    PENDING = null;
    MSG = `Tersimpan (lokal) dari ${esc(file)}: ` + TYPES.filter(t => cnt[t]).map(t => `${SPEC[t].short} ${cnt[t].baru} baru, ${cnt[t].timpa} menimpa`).join(' · ') + '.';
    render(); return;
  }
  if (!bolehTulis()) return;
  const hasil = await sibuk('Menyimpan ke Supabase', async prog => {
    const impId = await retry(() => rpc('unit_impor_mulai', {}));
    const X = clone(S);
    const cnt = apply(X, W, { file, tgl: todayId(), imp: impId, oleh: emailNow() });
    for (const t of TYPES) {
      if (!cnt[t]) continue;
      await pushRows(t, X[t].filter(r => r.i === impId).map(r => toSrvRow(X, t, r)), prog);
    }
    await retry(() => rpc('unit_riwayat_tambah', { p_item: { i: impId, tgl: todayId(), file, oleh: emailNow(), n: cnt } }));
    S = X; cacheWrite(S, true);
    await verifikasi();
    return cnt;
  });
  if (hasil) {
    PENDING = null;
    MSG = `Tersimpan di Supabase dari ${esc(file)}: ` + TYPES.filter(t => hasil[t]).map(t => `${SPEC[t].short} ${hasil[t].baru} baru, ${hasil[t].timpa} menimpa`).join(' · ') + '.';
    render();
  }
});
$('un_tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  CUR = b.dataset.t; render();
});
$('un_q').addEventListener('input', () => renderTable());
$('un_table').addEventListener('click', async e => {
  const b = e.target.closest('button[data-vi]'); if (!b) return;
  const row = VIEW[+b.dataset.vi]; if (!row) return;
  if (!confirm('Hapus unit ini dari Data Unit?' + (srvOn() ? '\n\nDihapus di SERVER, jadi hilang untuk semua pengguna.' : '') + '\n\n' + S.names[row.ni] + ' · ' + (CUR === 'pkb' ? row.np : (modelOf(row) + ' ' + row.th)))) return;
  const k = rowKey(S, CUR, row), t = CUR;
  const buang = X => { const i = X[t].findIndex(r => rowKey(X, t, r) === k); if (i >= 0) X[t].splice(i, 1); rebuildLast(X); };
  if (!srvOn()) { if (commitLocal(buang)) render(); return; }
  if (!bolehTulis()) return;
  await sibuk('Menghapus unit', async () => {
    await retry(() => rpc('unit_hapus', { p_jenis: t, p_kunci: [k] }));
    const X = clone(S); buang(X); S = X; cacheWrite(S, true);
    await verifikasi();
  });
});
$('un_names').addEventListener('toggle', e => { if (e.target.id === 'un_namesd') NAMES_OPEN = e.target.open; }, true);
$('un_names').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const nk = b.dataset.nk, act = b.dataset.act;
  let name = act === 'off' ? '' : b.dataset.c;
  if (act === 'link') {
    const inp = $('un_names').querySelector(`input[data-nk="${(window.CSS && CSS.escape) ? CSS.escape(nk) : nk}"]`);
    const c = linker().find(inp && inp.value);
    if (!c) { alert('Pilih nama perusahaan dari daftar yang muncul saat mengetik. Nama itu harus persis sama dengan yang ada di Database Potensi (dan hanya ada satu).'); return; }
    name = c.n;
  }
  const ubah = X => { if (name) X.alias[nk] = name; else delete X.alias[nk]; };
  if (!srvOn()) { if (commitLocal(ubah)) render(); return; }
  if (!bolehTulis()) return;
  await sibuk(name ? 'Menautkan' : 'Melepas tautan', async () => {
    await retry(() => rpc('unit_alias_simpan', { p_nk: nk, p_perusahaan: name || '' }));
    const X = clone(S); ubah(X); S = X; cacheWrite(S, true);
    await verifikasi();
  });
});
$('un_srv').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  if (b.dataset.act === 'reload') { SRV.coba = 0; MSG = ''; MSGERR = ''; await serverLoad(); render(); return; }
  if (b.dataset.act === 'buanglokal') {
    if (!confirm('Buang data lokal yang belum ada di server?\n\nData itu tidak bisa dikembalikan setelah dibuang.')) return;
    if (LS_OK) localStorage.removeItem(LOKALKEY);
    LOCAL_UNSYNCED = false; SRV.lokal = null; render(); return;
  }
  if (b.dataset.act === 'kirimlokal') {
    const L = SRV.lokal; if (!L || !bolehTulis()) return;
    if (!confirm(`Kirim ${fmtN(L.diff.n)} unit/tautan dari browser ini ke server?\n\nData di server yang sudah ada tidak dihapus atau ditimpa, kecuali unit dengan kunci yang sama.`)) return;
    const ok = await sibuk('Mengirim data lokal', async prog => {
      await retry(() => rpc('unit_impor_min', { p_min: maxImp(L.S) }));
      for (const t of TYPES) if (L.diff.rows[t].length) await pushRows(t, L.diff.rows[t].map(r => toSrvRow(L.S, t, r)), prog);
      for (const nk of Object.keys(L.diff.alias)) await retry(() => rpc('unit_alias_simpan', { p_nk: nk, p_perusahaan: L.diff.alias[nk] }));
      if (LS_OK) localStorage.removeItem(LOKALKEY);
      LOCAL_UNSYNCED = false; SRV.lokal = null;
      return true;
    });
    if (ok) { await serverLoad(); MSG = 'Data lokal terkirim ke server.'; render(); }
  }
});
$('un_exp').onclick = () => {
  if (typeof XLSX === 'undefined') { alert('Pustaka Excel (SheetJS) belum termuat.'); return; }
  if (!TYPES.some(t => S[t].length)) { alert('Belum ada data untuk diekspor.'); return; }
  XLSX.writeFile(buildWB(XLSX, S), 'sipotda_data_unit_' + today() + '.xlsx');
};
$('un_bak').onclick = () => unduhCadangan('cadangan');
$('un_res').onclick = () => $('un_resf').click();
$('un_resf').addEventListener('change', e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  readFile(f, true, async txt => {
    let X;
    try { X = inflate(JSON.parse(txt)); } catch (err) { alert('File cadangan tidak valid.'); return; }
    const nX = TYPES.reduce((a, t) => a + X[t].length, 0), nS = TYPES.reduce((a, t) => a + S[t].length, 0);
    if (!nX && !X.names.length) { alert('File ini bukan cadangan Data Unit, atau isinya kosong.'); return; }
    if (!srvOn()) {
      if (!confirm(`Ganti SEMUA data unit saat ini (${nS} unit) dengan isi cadangan (${nX} unit)?`)) return;
      if (cacheWrite(X, false)) { S = X; PENDING = null; MSG = `Cadangan dipulihkan: ${nX} unit.`; render(); }
      else alert('Data Unit gagal disimpan: penyimpanan browser penuh. Perubahan dibatalkan.');
      return;
    }
    if (!bolehTulis()) return;
    if (!confirm(`Ganti SEMUA data unit di SERVER (${nS} unit sekarang) dengan isi cadangan (${nX} unit)?\n\nData server dilihat semua pengguna. Sebelum diganti, cadangan data server saat ini diunduh otomatis.`)) return;
    unduhCadangan('sebelum-pulihkan');
    const hasil = await sibuk('Memulihkan cadangan ke Supabase', async prog => {
      for (const t of TYPES) {
        await retry(() => rpc('unit_kosongkan', { p_jenis: t }));
        await pushRows(t, X[t].map(r => toSrvRow(X, t, r)), prog);
      }
      const nkLama = Object.keys(S.alias || {}), nkBaru = Object.keys(X.alias || {});
      for (const nk of nkLama) if (!(nk in X.alias)) await retry(() => rpc('unit_alias_simpan', { p_nk: nk, p_perusahaan: '' }));
      for (const nk of nkBaru) await retry(() => rpc('unit_alias_simpan', { p_nk: nk, p_perusahaan: X.alias[nk] }));
      await retry(() => rpc('unit_impor_min', { p_min: Math.max(maxImp(X), X.imp || 0) }));
      return true;
    });
    if (hasil) { PENDING = null; await serverLoad(); MSG = `Cadangan dipulihkan di server: ${nX} unit.`; render(); }
  });
});
$('un_clear').onclick = async () => {
  const t = CUR, n = S[t].length;
  if (!n) { alert('Tab ini sudah kosong.'); return; }
  if (!confirm(`Hapus SEMUA ${n} unit di tab ${SPEC[t].short}?` + (srvOn() ? '\n\nDihapus di SERVER, jadi hilang untuk semua pengguna. Cadangan diunduh otomatis lebih dulu.' : '\n\nSebaiknya unduh Cadangan dulu.') + '\n\nTindakan ini tidak bisa dibatalkan.')) return;
  const kosong = X => { X[t] = []; rebuildLast(X); };
  if (!srvOn()) { if (commitLocal(kosong)) { MSG = ''; render(); } return; }
  if (!bolehTulis()) return;
  unduhCadangan('sebelum-kosongkan-' + t);
  await sibuk('Mengosongkan tab', async () => {
    await retry(() => rpc('unit_kosongkan', { p_jenis: t }));
    const X = clone(S); kosong(X); S = X; cacheWrite(S, true);
    await verifikasi();
  });
};

/* ----- pasang ke navigasi aplikasi ----- */
/* v126: Data Unit ada di menu Alat Berat (bukan di menu Perusahaan) */
if (typeof V_MODEVIEW !== 'undefined' && V_MODEVIEW.ab && V_MODEVIEW.ab.indexOf('unitview') < 0) V_MODEVIEW.ab.push('unitview');
if (typeof switchView === 'function') {
  const _sv = switchView;
  switchView = function (v) {
    _sv(v);
    if (v === 'unitview') { render(); ensureServer(true); if (SRV.ok && Date.now() - SRV.waktu > 30000) serverLoad(); }
  };
}

/* ===========================================================================
   10. INTEGRASI -- detail perusahaan, dashboard Eksekutif, menu Alat Berat.
       Semua lewat pembungkus (wrap) fungsi yang sudah ada; isi fungsi asli
       tidak disentuh. Pencocokan nama selalu persis (tidak menebak).
   =========================================================================== */
function idx() {
  const comps = (typeof COMPANIES !== 'undefined') ? COMPANIES : [];
  if (IDX && IDX.S === S && IDX.comps === comps) return IDX;
  const L = linker();
  const byComp = new Map(), tot = { pkb: 0, dt: 0, ab: 0 }, linkedNi = new Set(), allNi = new Set();
  TYPES.forEach(t => S[t].forEach(r => {
    tot[t]++; allNi.add(r.ni);
    const lk = L(S.nks[r.ni]);
    if (lk && lk.c) {
      linkedNi.add(r.ni);
      let e = byComp.get(lk.c.n);
      if (!e) { e = { c: lk.c, pkb: 0, dt: 0, ab: 0, rows: { pkb: [], dt: [], ab: [] } }; byComp.set(lk.c.n, e); }
      e[t]++; e.rows[t].push(r);
    }
  }));
  IDX = { S, comps, byComp, tot, nNama: allNi.size, nTaut: linkedNi.size };
  return IDX;
}
const jumlahUnit = () => S.pkb.length + S.dt.length + S.ab.length;
function topJenis(rows, key, n) {
  const m = new Map();
  rows.forEach(r => { const k = T(r[key]) || '(tanpa jenis)'; m.set(k, (m.get(k) || 0) + 1); });
  return Array.from(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => esc(k) + ' ' + v).join(' · ');
}
function bukaUnit(nama, tipe) {
  if (typeof switchView === 'function') switchView('unitview');
  if (tipe) CUR = tipe;
  $('un_q').value = nama || '';
  render();
}
window.V_unitBuka = bukaUnit;

/* -- (a) panel detail perusahaan -- */
function tambahDetail(c) {
  const body = document.getElementById('dbody');
  if (!body || !c) return;
  const lama = document.getElementById('un_detail_blk'); if (lama) lama.remove();
  if (!jumlahUnit()) return;                     /* Data Unit masih kosong: tidak menambah apa pun */
  const e = idx().byComp.get(c.n);
  const div = document.createElement('div'); div.id = 'un_detail_blk';
  if (!e) {
    div.style.cssText = 'margin-top:12px;font-size:10.5px;color:var(--muted)';
    div.textContent = '📦 Data Unit: belum ada Form Matriks dari perusahaan ini.';
    body.appendChild(div); return;
  }
  const baris = [];
  if (e.pkb) baris.push('Kendaraan: ' + topJenis(e.rows.pkb, 'jk', 3));
  if (e.dt) baris.push('Dump truck: ' + topJenis(e.rows.dt, 'ja', 3));
  if (e.ab) baris.push('Alat berat: ' + topJenis(e.rows.ab, 'ja', 4));
  const tipe = e.ab ? 'ab' : (e.dt ? 'dt' : 'pkb');
  div.innerHTML = `<div style="font-size:11px;color:var(--ink);margin-top:12px;font-weight:800">📦 DATA UNIT (FORM MATRIKS)</div>
    <div style="font-size:9.5px;color:var(--muted);margin-bottom:4px">Unit yang dilaporkan perusahaan di Form Matriks Pendataan Pajak.</div>
    <div class="pot" style="grid-template-columns:1fr 1fr 1fr">
      <div class="potc"><b>${fmtI(e.pkb)}</b><span>KEND. BERMOTOR</span></div>
      <div class="potc"><b>${fmtI(e.dt)}</b><span>DUMP TRUCK</span></div>
      <div class="potc"><b>${fmtI(e.ab)}</b><span>ALAT BERAT</span></div>
    </div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:6px;line-height:1.5">${baris.join('<br>')}</div>
    <button class="fbtn sec" style="padding:5px 10px;font-size:11px;margin-top:6px" data-un-buka="1">Lihat rincian unit</button>`;
  body.appendChild(div);
  div.querySelector('[data-un-buka]').onclick = () => bukaUnit(c.n, tipe);
}
if (typeof showDetail === 'function') {
  const _sd = showDetail;
  showDetail = function (c) {
    _sd.apply(this, arguments);
    try { tambahDetail(c); } catch (err) { console.error('Data Unit: gagal menambah blok di detail', err); }
    ensureServer();
  };
}

/* -- (b) pemetaan perusahaan Data Unit -> perusahaan di modul Alat Berat (persis, tidak menebak) -- */
function abPeta() {
  const km = new Map();
  if (typeof V_abUniverse !== 'function') return { byKey: new Map(), nmKey: new Map() };
  const tambah = (nm, key) => { const s = strip(nm); if (!s) return; if (!km.has(s)) km.set(s, new Set()); km.get(s).add(key); };
  V_abUniverse().forEach(key => {
    tambah(key, key);
    try { tambah(V_namaTampil(key, V_WPAB.m), key); } catch (e) {}
    try { const k = V_namaKanonik(key); if (k) tambah(k, key); } catch (e) {}
  });
  const L = linker(), nmKey = new Map();
  S.names.forEach((raw, ni) => {
    const nk = S.nks[ni], cands = new Set([strip(nk)]), lk = L(nk);
    if (lk && lk.c) cands.add(strip(lk.c.n));
    const keys = new Set();
    cands.forEach(cn => { const ks = km.get(cn); if (ks) ks.forEach(k => keys.add(k)); });
    if (keys.size === 1) nmKey.set(ni, Array.from(keys)[0]);   /* tepat satu perusahaan AB yang cocok; selain itu tidak ditautkan */
  });
  const byKey = new Map();
  S.ab.forEach(r => {
    const key = nmKey.get(r.ni); if (!key) return;
    let e = byKey.get(key); if (!e) { e = { rows: [], nis: new Set() }; byKey.set(key, e); }
    e.rows.push(r); e.nis.add(r.ni);
  });
  return { byKey, nmKey };
}
function abSelisih(key, n) {
  let spopd = null;
  try { spopd = V_abProfil(key, null).unitSpopd; } catch (e) {}
  return { form: n, spopd, selisih: spopd === null ? null : n - spopd };
}

/* -- (c) dashboard Eksekutif -- */
function tambahExec() {
  const wrap = document.getElementById('execwrap'); if (!wrap) return;
  const lama = document.getElementById('un_exec_sec'); if (lama) lama.remove();
  if (typeof V_execTab !== 'undefined' && V_execTab !== 'perusahaan') return;   /* Data Unit = data per perusahaan; tidak relevan di sub-tab Kendaraan */
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'un_exec_sec';
  const tot = jumlahUnit();
  if (!tot) {
    sec.innerHTML = `<h3>📦 Data Unit — Form Matriks Pendataan</h3><div class="un-mini">Belum ada data. Impor Form Matriks lewat tab Perusahaan → Data Unit.${srvOn() && !SRV.ok && SRV.err ? ' <b>Belum tersambung ke Supabase:</b> ' + esc(SRV.err) : ''}</div>`;
    wrap.appendChild(sec); ensureServer(); return;
  }
  const I = idx();
  const top = Array.from(I.byComp.values()).map(e => ({ n: e.c.n, pkb: e.pkb, dt: e.dt, ab: e.ab, t: e.pkb + e.dt + e.ab })).sort((a, b) => b.t - a.t).slice(0, 10);
  let h = `<h3>📦 Data Unit — Form Matriks Pendataan</h3>
   <div class="kpis">
    ${V_kpi(fmtI(I.tot.pkb), 'Kendaraan (form)', 'unit PKB dilaporkan', 'b')}
    ${V_kpi(fmtI(I.tot.dt), 'Dump truck (form)', 'unit dilaporkan', 'b')}
    ${V_kpi(fmtI(I.tot.ab), 'Alat berat (form)', 'unit dilaporkan', 'b')}
    ${V_kpi(fmtI(I.nNama), 'Perusahaan pelapor', fmtI(I.nTaut) + ' tertaut ke Database Potensi', 'g')}
    ${V_kpi(fmtI(I.nNama - I.nTaut), 'Belum tertaut', 'nama perlu dicocokkan manual', (I.nNama - I.nTaut) ? 'a' : 'g')}
   </div>`;
  if (top.length) {
    h += `<div class="vtablewrap" style="max-height:none;margin-top:8px"><table class="vtable un-tb"><thead><tr><th>10 perusahaan dengan unit terbanyak</th><th>Kendaraan</th><th>Dump truck</th><th>Alat berat</th><th>Total</th></tr></thead><tbody>` +
      top.map(x => `<tr><td>${esc(x.n)}</td><td class="num">${fmtI(x.pkb)}</td><td class="num">${fmtI(x.dt)}</td><td class="num">${fmtI(x.ab)}</td><td class="num"><b>${fmtI(x.t)}</b></td></tr>`).join('') +
      `</tbody></table></div>`;
  }
  const pt = abPeta(), sel = [];
  pt.byKey.forEach((e, key) => { const s = abSelisih(key, e.rows.length); if (s.selisih !== null && s.selisih > 0) sel.push({ key, nama: (typeof V_namaTampil === 'function' ? V_namaTampil(key, V_WPAB.m) : key), ...s }); });
  sel.sort((a, b) => b.selisih - a.selisih);
  if (pt.byKey.size) {
    h += `<div style="margin-top:12px;font-size:12px"><b>Alat berat: unit di form dibanding unit terdaftar SPOPD</b> <span class="un-mini">(indikasi awal, bukan temuan: form dan SPOPD tidak dicocokkan per unit)</span></div>
     <div class="un-mini" style="margin:2px 0 6px">${fmtI(pt.byKey.size)} perusahaan di Data Unit tertaut ke modul Alat Berat; ${fmtI(sel.length)} di antaranya melaporkan lebih banyak unit di form daripada yang terdaftar di SPOPD.</div>`;
    if (sel.length) h += `<div class="vtablewrap" style="max-height:none"><table class="vtable un-tb"><thead><tr><th>Perusahaan</th><th>Unit di form</th><th>Terdaftar SPOPD</th><th>Selisih</th></tr></thead><tbody>` +
      sel.slice(0, 8).map(x => `<tr><td>${esc(x.nama)}</td><td class="num">${fmtI(x.form)}</td><td class="num">${fmtI(x.spopd)}</td><td class="num"><b>+${fmtI(x.selisih)}</b></td></tr>`).join('') + `</tbody></table></div>`;
  } else if (I.tot.ab) {
    h += `<div class="un-mini" style="margin-top:10px">Alat berat: belum ada perusahaan di Data Unit yang tertaut ke modul Alat Berat (nama harus persis sama).</div>`;
  }
  sec.innerHTML = h; wrap.appendChild(sec);
  ensureServer();
}
if (typeof renderExec === 'function') {
  const _re = renderExec;
  renderExec = function () {
    const r = _re.apply(this, arguments);
    try { tambahExec(); } catch (err) { console.error('Data Unit: gagal menambah blok di dashboard Eksekutif', err); }
    return r;
  };
}

/* -- (d) menu Alat Berat -- */
function tambahABDetail(host) {
  if (typeof V_ABSel === 'undefined' || !V_ABSel || !host || !host.querySelector('#ab_back')) return;
  const lama = host.querySelector('#un_ab_blk'); if (lama) lama.remove();
  const kp = host.querySelector('.kpis');
  if (!jumlahUnit()) return;
  const e = abPeta().byKey.get(V_ABSel);
  const blk = document.createElement('div'); blk.id = 'un_ab_blk';
  if (!e) {
    blk.className = 'un-mini'; blk.style.margin = '6px 0 10px';
    blk.textContent = '📦 Data Unit: belum ada unit alat berat dari Form Matriks untuk perusahaan ini (atau namanya belum persis sama).';
    (kp || host.firstElementChild).insertAdjacentElement('afterend', blk); return;
  }
  const s = abSelisih(V_ABSel, e.rows.length);
  const sub = s.selisih === null ? '' : ('SPOPD ' + fmtI(s.spopd) + (s.selisih > 0 ? ' · selisih +' + fmtI(s.selisih) : (s.selisih < 0 ? ' · SPOPD lebih banyak ' + fmtI(-s.selisih) : ' · sama')));
  if (kp) kp.insertAdjacentHTML('beforeend', V_kpi(fmtI(e.rows.length), 'Unit di Form Matriks', sub, s.selisih > 0 ? 'a' : 'b'));
  blk.className = 'sec';
  blk.innerHTML = `<h3>📦 Unit dari Form Matriks (Data Unit)</h3>
    <div class="un-mini" style="margin-bottom:6px">Unit yang dilaporkan perusahaan di form. Tidak dicocokkan per unit dengan SPOPD (form tidak memuat No. Registrasi), jadi selisih jumlah hanya indikasi awal untuk ditelusuri, bukan temuan.</div>
    <div class="vtablewrap" style="max-height:340px"><table class="vtable un-tb"><thead><tr><th>No. lambung</th><th>Jenis</th><th>Merk</th><th>Type</th><th>Tahun</th><th>No. rangka</th><th>No. mesin</th><th>Kepemilikan</th><th>Wilayah operasional</th></tr></thead><tbody>` +
    e.rows.slice(0, 300).map(r => `<tr><td>${esc(r.lb)}</td><td>${esc(r.ja)}</td><td>${esc(r.mk)}</td><td>${esc(r.ty)}</td><td>${esc(r.th)}</td><td>${esc(r.rk)}</td><td>${esc(r.ms)}</td><td>${esc(r.kp)}</td><td>${esc(r.wo)}</td></tr>`).join('') +
    `</tbody></table></div>${e.rows.length > 300 ? `<div class="un-mini">Menampilkan 300 dari ${fmtI(e.rows.length)} unit. Selengkapnya di tab Data Unit.</div>` : ''}`;
  (kp || host.firstElementChild).insertAdjacentElement('afterend', blk);
}
if (typeof renderABDetail === 'function') {
  const _rd = renderABDetail;
  renderABDetail = function (host) {
    const r = _rd.apply(this, arguments);
    try { tambahABDetail(host); } catch (err) { console.error('Data Unit: gagal menambah blok di detail Alat Berat', err); }
    ensureServer();
    return r;
  };
}
function tambahABDash() {
  const host = document.getElementById('abdashwrap'); if (!host || !jumlahUnit()) return;
  const lama = document.getElementById('un_abdash_sec'); if (lama) lama.remove();
  const pt = abPeta(), rows = [];
  pt.byKey.forEach((e, key) => { const s = abSelisih(key, e.rows.length); rows.push({ nama: (typeof V_namaTampil === 'function' ? V_namaTampil(key, V_WPAB.m) : key), ...s }); });
  const lebih = rows.filter(x => x.selisih !== null && x.selisih > 0).sort((a, b) => b.selisih - a.selisih);
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'un_abdash_sec';
  sec.innerHTML = `<h3>📦 Unit dari Form Matriks (Data Unit)</h3>
   <div class="kpis">
    ${V_kpi(fmtI(S.ab.length), 'Unit alat berat di form', 'seluruh Data Unit', 'b')}
    ${V_kpi(fmtI(pt.byKey.size), 'Perusahaan tertaut', 'nama persis sama dengan modul Alat Berat', 'g')}
    ${V_kpi(fmtI(lebih.length), 'Form > SPOPD', 'unit di form lebih banyak dari terdaftar', lebih.length ? 'a' : 'g')}
   </div>
   <div class="un-mini" style="margin:6px 0">Indikasi awal untuk ditelusuri, bukan temuan: form dan SPOPD tidak dicocokkan per unit. ${S.ab.length - S.ab.filter(r => pt.nmKey.has(r.ni)).length ? fmtI(S.ab.length - S.ab.filter(r => pt.nmKey.has(r.ni)).length) + ' unit belum tertaut karena nama perusahaannya belum persis sama.' : ''}</div>` +
   (lebih.length ? `<div class="vtablewrap" style="max-height:none"><table class="vtable un-tb"><thead><tr><th>Perusahaan</th><th>Unit di form</th><th>Terdaftar SPOPD</th><th>Selisih</th></tr></thead><tbody>` +
     lebih.slice(0, 10).map(x => `<tr><td>${esc(x.nama)}</td><td class="num">${fmtI(x.form)}</td><td class="num">${fmtI(x.spopd)}</td><td class="num"><b>+${fmtI(x.selisih)}</b></td></tr>`).join('') + `</tbody></table></div>` : '');
  host.appendChild(sec);
}
if (typeof renderABDash === 'function') {
  const _rda = renderABDash;
  renderABDash = function () {
    const r = _rda.apply(this, arguments);
    try { tambahABDash(); } catch (err) { console.error('Data Unit: gagal menambah blok di dashboard Alat Berat', err); }
    ensureServer();
    return r;
  };
}

/* ----- mulai: tampilkan cache dulu, lalu sambung ke Supabase ----- */
Object.assign(ROOT.V_UNIT_API, { srv: SRV, getS: () => S, render, serverLoad, ensureServer, idx, abPeta, abSelisih, tambahDetail, tambahExec, tambahABDetail, tambahABDash });
render();
setTimeout(() => ensureServer(true), 1200);
setInterval(() => ensureServer(false), 5000);
})();
