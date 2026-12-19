/* ============================================================================
   MODUL BARU — DASHBOARD ALAT BERAT (PAB) & AIR PERMUKAAN (AP)
   ----------------------------------------------------------------------------
   Prinsip kerja modul ini SAMA seperti "Database Potensi Perusahaan" yang
   sudah ada: TIDAK ADA DATA YANG DITEMPEL DI HTML. Semua angka datang dari
   Excel yang diimpor lewat tombol di tab "Impor Data" masing-masing dashboard,
   disimpan di localStorage browser (persis seperti POT/REPORTS), dan LANGSUNG
   dipakai ulang setiap kali file baru diimpor (upsert per baris, bukan tumpuk
   duplikat). Kalau nanti mau benar-benar live lintas-perangkat lewat Supabase,
   modul ini tinggal ditambah pemanggilan RPC dengan pola yang sama seperti
   savePot()/V_simpanPotLive() -- tidak dibuat di sini karena skema tabel
   servernya belum ada.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1. PENYIMPANAN (localStorage, live-update lewat impor ulang)
   --------------------------------------------------------------------------- */
const V_PABKEY = 'sipotda_pab_tx_v1';
const V_APXKEY = 'sipotda_apx_tx_v1';

let V_PAB = (function () {
  try { return JSON.parse(localStorage.getItem(V_PABKEY)) || { tx: {}, riwayat: [] }; }
  catch (e) { return { tx: {}, riwayat: [] }; }
})();
let V_APX = (function () {
  try { return JSON.parse(localStorage.getItem(V_APXKEY)) || { tx: {}, riwayat: [] }; }
  catch (e) { return { tx: {}, riwayat: [] }; }
})();
function V_savePAB() { try { localStorage.setItem(V_PABKEY, JSON.stringify(V_PAB)); } catch (e) {} }
function V_saveAPX() { try { localStorage.setItem(V_APXKEY, JSON.stringify(V_APX)); } catch (e) {} }

/* tx disimpan sebagai OBJECT {key: record} supaya impor ulang otomatis
   meng-UPSERT baris yang sama (bukan menumpuk dobel) */

/* ---------------------------------------------------------------------------
   2. UTILITAS BACA EXCEL — deteksi header presisi + pencocokan kolom eksklusif
   (pola yang sama dengan perbaikan importir Database Potensi sebelumnya)
   --------------------------------------------------------------------------- */
function V_cariBarisHeader(raw, wajibSemua, maxScan) {
  maxScan = maxScan || 12;
  for (let i = 0; i < Math.min(raw.length, maxScan); i++) {
    const r0 = raw[i] || [];
    const teks = r0.map(c => String(c || '').toLowerCase()).join(' | ');
    if (wajibSemua.every(w => teks.includes(w))) return i;
  }
  return -1;
}
function V_buatColMatcher(headerRow) {
  const keys = headerRow.map((h, i) => [i, String(h || '').toLowerCase().trim()]);
  const used = new Set();
  return function col(...cands) {
    for (const [idx, low] of keys) { if (used.has(idx)) continue; if (cands.includes(low)) { used.add(idx); return idx; } }
    for (const [idx, low] of keys) { if (used.has(idx)) continue; for (const c of cands) { if (low.includes(c)) { used.add(idx); return idx; } } }
    return -1;
  };
}
const ID_BULAN = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 };
const ID_BULAN_NM = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/* SheetJS (cellDates) menghasilkan Date beberapa menit SEBELUM tengah malam di zona seperti WITA (selisih LMT),
   sehingga getDate() mundur sehari. Ditambah 12 jam agar hari yang terbaca = hari di sel Excel. */
function V_tglSheetjs(v) { return new Date(v.getTime() + 12 * 3600 * 1000); }
function V_parseTglFleks(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) { const t = V_tglSheetjs(v); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }; }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?!\d)/);
  if (m) { const bln = ID_BULAN[m[2].toLowerCase()]; if (bln) return { y: +m[3], m: bln, d: +m[1] }; }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) return { y: +m[3], m: +m[2], d: +m[1] };
  if (/^\d{4,6}$/.test(s)) { const base = new Date(Date.UTC(1899, 11, 30)); base.setUTCDate(base.getUTCDate() + (+s)); return { y: base.getUTCFullYear(), m: base.getUTCMonth() + 1, d: base.getUTCDate() }; }
  return null;
}
function V_num(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/[Rr]p\.?/g, '').replace(/\s/g, '');
  if (!s) return 0;
  /* dukung "1.234.567,89" (id-ID) & "1234567.89" (default) */
  if (/,\d{1,2}$/.test(s) && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function V_rapikanAlatUkur(v) {
  const t = String(v || '').trim().toUpperCase();
  if (t === 'FLOWMETER') return 'Flowmeter';
  if (t === 'TAKSASI') return 'Taksasi';
  return String(v || '').trim();
}
function V_isBarisTotal(row0) {
  const t = String(row0 || '').toUpperCase().replace(/\s+/g, ' ').trim();
  return t.includes('JUMLAH') || t === '' ? t.includes('JUMLAH') : false;
}

/* ---------------------------------------------------------------------------
   3. IMPOR — PAJAK ALAT BERAT (PAB), multi-sheet per triwulan
   --------------------------------------------------------------------------- */
function V_importPAB(file) {
  const out = document.getElementById('ab_imp_hasil');
  out.innerHTML = '<div class="skel" style="height:16px;margin-top:12px"></div><div class="skel" style="height:16px;width:60%"></div>';
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      let totalBaris = 0, valid = 0, ditolak = 0, sheetDipakai = [];
      wb.SheetNames.forEach(sn => {
        const ws = wb.Sheets[sn];
        const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
        if (!raw.length) return;
        const hi = V_cariBarisHeader(raw, ['nama perusahaan', 'njab', 'horse power']);
        if (hi < 0) return; /* sheet ini bukan sheet transaksi PAB -- dilewati */
        sheetDipakai.push(sn);
        const headerRow = raw[hi].map(h => String(h || '').trim());
        const col = V_buatColMatcher(headerRow);
        const cnama = col('nama perusahaan/wajib pajak', 'nama perusahaan', 'wajib pajak'),
          calamat = col('alamat'),
          ctp = col('tanggal penetapan'),
          ctr = col('tanggal penerimaan pembayaran', 'tanggal penerimaan'),
          cskpd = col('no skpd'),
          creg = col('no registrasi'),
          chp = col('horse power'),
          cmesin = col('no mesin'),
          crangka = col('no rangka'),
          cjenis = col('jenis'),
          cmerk = col('merk'),
          ctype = col('type'),
          cthbuat = col('tahun pembuatan'),
          cnjab = col('njab'),
          cdhnjab = col('dasar hukum njab'),
          ctarif = col('tarif'),
          cmedia = col('media transaksi'),
          cvalid = col('no. validasi setoran / id transaksi', 'no validasi setoran', 'id transaksi'),
          cpokok = col('pokok (rp)', 'pokok'),
          cdenda = col('denda (rp)', 'denda'),
          csanksi = col('sanksi administrasi (rp)', 'sanksi administrasi', 'sanksi'),
          cjumlah = col('jumlah (rp)', 'jumlah'),
          cket = col('keterangan');
        if (cnama < 0) return;
        for (let r = hi + 1; r < raw.length; r++) {
          const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
          totalBaris++;
          const nama = String(row[cnama] || '').trim();
          if (!nama || V_isBarisTotal(nama) || V_isBarisTotal(row[0])) { ditolak++; continue; }
          const tglTerima = ctr >= 0 ? V_parseTglFleks(row[ctr]) : null;
          const tglTetap = ctp >= 0 ? V_parseTglFleks(row[ctp]) : null;
          const tglPakai = tglTerima || tglTetap;
          if (!tglPakai) { ditolak++; continue; }
          const reg = creg >= 0 ? String(row[creg] || '').trim() : '';
          const rec = {
            perusahaan: normName(V_namaBersih(nama)),
            perusahaanAsli: V_namaBersih(nama),
            alamat: calamat >= 0 ? String(row[calamat] || '').trim() : '',
            tgl_tetap: tglTetap ? `${tglTetap.y}-${String(tglTetap.m).padStart(2, '0')}-${String(tglTetap.d).padStart(2, '0')}` : '',
            tgl_terima: tglTerima ? `${tglTerima.y}-${String(tglTerima.m).padStart(2, '0')}-${String(tglTerima.d).padStart(2, '0')}` : '',
            tahun: tglPakai.y,
            no_skpd: cskpd >= 0 ? String(row[cskpd] || '').trim() : '',
            no_registrasi: reg,
            hp: chp >= 0 ? V_num(row[chp]) : 0,
            no_mesin: cmesin >= 0 ? String(row[cmesin] || '').trim() : '',
            no_rangka: crangka >= 0 ? String(row[crangka] || '').trim() : '',
            jenis: cjenis >= 0 ? String(row[cjenis] || '').trim() : '',
            merk: cmerk >= 0 ? String(row[cmerk] || '').trim() : '',
            type: ctype >= 0 ? String(row[ctype] || '').trim() : '',
            tahun_buat: cthbuat >= 0 ? V_num(row[cthbuat]) : 0,
            njab: cnjab >= 0 ? V_num(row[cnjab]) : 0,
            dasar_hukum_njab: cdhnjab >= 0 ? String(row[cdhnjab] || '').trim() : '',
            tarif: ctarif >= 0 ? V_num(row[ctarif]) : 0,
            media: cmedia >= 0 ? String(row[cmedia] || '').trim() : '',
            no_validasi: cvalid >= 0 ? String(row[cvalid] || '').trim() : '',
            pokok: cpokok >= 0 ? V_num(row[cpokok]) : 0,
            denda: cdenda >= 0 ? V_num(row[cdenda]) : 0,
            sanksi: csanksi >= 0 ? V_num(row[csanksi]) : 0,
            jumlah: cjumlah >= 0 ? V_num(row[cjumlah]) : 0,
            keterangan: cket >= 0 ? String(row[cket] || '').trim() : '',
            src_sheet: sn, src_file: file.name
          };
          if (!rec.jumlah) rec.jumlah = rec.pokok + rec.denda + rec.sanksi;
          const key = (reg || (nama + '|' + rec.jenis)) + '|' + rec.tgl_terima + '|' + rec.pokok;
          rec.id = key; V134_pabCatat(key);
          V_PAB.tx[key] = rec;
          valid++;
        }
      });
      V134_pabRapikan();
      V_PAB.riwayat.push({ ts: todayStr(), file: file.name, sheet: sheetDipakai.join(', ') || '-', n: totalBaris, valid, tolak: ditolak });
      V_savePAB();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b>
        <span class="sv">${sheetDipakai.length} sheet terbaca (${sheetDipakai.join(', ') || '-'})</span>
        <span class="sv" style="color:var(--green)">${V_fmt(valid)} baris tersimpan</span>
        ${ditolak ? `<span class="sv" style="color:var(--red)">${V_fmt(ditolak)} baris dilewati</span>` : ''}</div>
        <div class="notebox" style="margin-top:10px">Baris yang sama (No. Registrasi + tanggal terima + pokok) akan MENIMPA data lama, bukan menumpuk dobel -- aman diimpor ulang kapan saja.</div>`;
      if (typeof renderABDash === 'function') renderABDash();
      if (typeof renderABList === 'function') renderABList();
    } catch (err) {
      out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`;
    }
  };
  rd.readAsArrayBuffer(file);
}

/* ---------------------------------------------------------------------------
   4. IMPOR — PAJAK AIR PERMUKAAN (AP), multi-sheet bulanan
   --------------------------------------------------------------------------- */
function V_importAPX(file) {
  const out = document.getElementById('ap_imp_hasil');
  out.innerHTML = '<div class="skel" style="height:16px;margin-top:12px"></div><div class="skel" style="height:16px;width:60%"></div>';
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      let totalBaris = 0, valid = 0, ditolak = 0, sheetDipakai = [];
      wb.SheetNames.forEach(sn => {
        const ws = wb.Sheets[sn];
        const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
        if (!raw.length) return;
        const hi = V_cariBarisHeader(raw, ['nama perusahaan', 'alat ukur', 'pokok']);
        if (hi < 0) return; /* sheet rekap/pivot -- dilewati, bukan sheet transaksi per baris */
        sheetDipakai.push(sn);
        const headerRow = raw[hi].map(h => String(h || '').trim());
        const col = V_buatColMatcher(headerRow);
        const cnama = col('nama perusahaan'),
          ctp = col('tanggal penetapan'),
          ctr = col('tanggal penerimaan', 'tanggal pembayaran'),
          cmedia = col('media transaksi'),
          cpakai = col('pemakaian'),
          cdasar = col('dasar hukum'),
          calamat = col('alamat'),
          cjenisusaha = col('jenis usaha'),
          cklas = col('klasifikasi'),
          calat = col('alat ukur'),
          cnpa = col('npa'),
          cvol = col('volume'),
          cpokok = col('pokok (rp)', 'pokok'),
          cdenda = col('denda (rp)', 'denda'),
          cjumlah = col('jumlah (rp)', 'jumlah');
        if (cnama < 0) return;
        for (let r = hi + 1; r < raw.length; r++) {
          const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
          totalBaris++;
          const nama = String(row[cnama] || '').trim();
          if (!nama || V_isBarisTotal(nama)) { ditolak++; continue; }
          const tglTerima = ctr >= 0 ? V_parseTglFleks(row[ctr]) : null;
          const tglTetap = ctp >= 0 ? V_parseTglFleks(row[ctp]) : null;
          const tglPakai = tglTerima || tglTetap;
          if (!tglPakai) { ditolak++; continue; }
          const pokok = cpokok >= 0 ? V_num(row[cpokok]) : 0;
          const denda = cdenda >= 0 ? V_num(row[cdenda]) : 0;
          const rec = {
            perusahaan: normName(V_namaBersih(nama)),
            perusahaanAsli: V_namaBersih(nama),
            tgl_tetap: tglTetap ? `${tglTetap.y}-${String(tglTetap.m).padStart(2, '0')}-${String(tglTetap.d).padStart(2, '0')}` : '',
            tgl_terima: tglTerima ? `${tglTerima.y}-${String(tglTerima.m).padStart(2, '0')}-${String(tglTerima.d).padStart(2, '0')}` : '',
            tahun: tglPakai.y, bulan: tglPakai.m,
            media: cmedia >= 0 ? String(row[cmedia] || '').trim() : '',
            pemakaian: cpakai >= 0 ? String(row[cpakai] || '').trim() : '',
            dasar_hukum: cdasar >= 0 ? String(row[cdasar] || '').trim() : '',
            alamat: calamat >= 0 ? String(row[calamat] || '').trim() : '',
            jenis_usaha: cjenisusaha >= 0 ? String(row[cjenisusaha] || '').trim() : '',
            klasifikasi: cklas >= 0 ? String(row[cklas] || '').trim() : '',
            alat_ukur: calat >= 0 ? V_rapikanAlatUkur(row[calat]) : '',
            npa: cnpa >= 0 ? String(row[cnpa] || '').trim() : '',
            volume: cvol >= 0 ? V_num(row[cvol]) : 0,
            pokok: pokok, denda: denda,
            jumlah: cjumlah >= 0 ? V_num(row[cjumlah]) : (pokok + denda),
            src_sheet: sn, src_file: file.name
          };
          const key = normName(nama) + '|' + rec.tgl_terima + '|' + rec.pokok + '|' + rec.npa;
          V_APX.tx[key] = rec;
          valid++;
        }
      });
      V_APX.riwayat.push({ ts: todayStr(), file: file.name, sheet: sheetDipakai.join(', ') || '-', n: totalBaris, valid, tolak: ditolak });
      V_saveAPX();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b>
        <span class="sv">${sheetDipakai.length} sheet terbaca (${sheetDipakai.join(', ') || '-'})</span>
        <span class="sv" style="color:var(--green)">${V_fmt(valid)} baris tersimpan</span>
        ${ditolak ? `<span class="sv" style="color:var(--red)">${V_fmt(ditolak)} baris dilewati</span>` : ''}</div>
        <div class="notebox" style="margin-top:10px">Baris yang sama (perusahaan + tanggal terima + pokok + NPA) akan MENIMPA data lama, bukan menumpuk dobel -- aman diimpor ulang kapan saja.</div>`;
      if (typeof renderAPDash === 'function') renderAPDash();
      if (typeof renderAPList === 'function') renderAPList();
    } catch (err) {
      out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`;
    }
  };
  rd.readAsArrayBuffer(file);
}

/* ---------------------------------------------------------------------------
   5. AGREGASI & KEPATUHAN
   --------------------------------------------------------------------------- */
function V_pabRows() { return Object.values(V_PAB.tx); }
function V_apxRows() { return Object.values(V_APX.tx); }
function V_tahunTersedia(rows) { const s = new Set(rows.map(r => r.tahun).filter(Boolean)); return Array.from(s).sort((a, b) => b - a); }

let V_ABYear = null, V_APYear = null, V_ABSel = null, V_APSel = null;

function V_pabAggPerusahaan(tahun) {
  const rows = V_pabRows().filter(r => !tahun || r.tahun === tahun);
  const m = {};
  rows.forEach(r => {
    const k = r.perusahaan;
    const o = m[k] || (m[k] = { nama: r.perusahaanAsli, unit: new Set(), pokok: 0, denda: 0, sanksi: 0, jumlah: 0, alamat: r.alamat, jenisSet: new Set() });
    o.unit.add(r.no_registrasi || (r.no_mesin + r.no_rangka));
    o.pokok += r.pokok; o.denda += r.denda; o.sanksi += r.sanksi; o.jumlah += r.jumlah;
    if (r.jenis) o.jenisSet.add(r.jenis);
    if (r.alamat) o.alamat = r.alamat;
  });
  return Object.entries(m).map(([k, o]) => ({ key: k, nama: o.nama, unit: o.unit.size, pokok: o.pokok, denda: o.denda, sanksi: o.sanksi, jumlah: o.jumlah, alamat: o.alamat, jenis: Array.from(o.jenisSet).join(', ') }));
}
function V_apxAggPerusahaan(tahun) {
  const rows = V_apxRows().filter(r => !tahun || r.tahun === tahun);
  const m = {};
  rows.forEach(r => {
    const k = r.perusahaan;
    const o = m[k] || (m[k] = { nama: r.perusahaanAsli, pokok: 0, denda: 0, jumlah: 0, volume: 0, alamat: r.alamat, kec: '', alatSet: new Set(), n: 0 });
    o.pokok += r.pokok; o.denda += r.denda; o.jumlah += r.jumlah; o.volume += r.volume; o.n++;
    if (r.alat_ukur) o.alatSet.add(r.alat_ukur);
    if (r.alamat) o.alamat = r.alamat;
  });
  return Object.entries(m).map(([k, o]) => ({ key: k, nama: o.nama, n: o.n, pokok: o.pokok, denda: o.denda, jumlah: o.jumlah, volume: o.volume, alamat: o.alamat, metode: Array.from(o.alatSet).join(' & ') || '-' }));
}
/* kepatuhan: wajib pajak = perusahaan berpotensi (DB Potensi field ab/air > 0) ATAU pernah punya transaksi.
   patuh tahun berjalan = ada transaksi di tahun terpilih. */
function V_kepatuhan(jenis, tahun) {
  const potensiSet = new Set();
  (typeof COMPANIES !== 'undefined' ? COMPANIES : []).forEach(c => { if ((jenis === 'ab' ? c.ab : c.air) > 0) potensiSet.add(normName(c.n)); });
  const semuaTx = jenis === 'ab' ? V_pabRows() : V_apxRows();
  const universe = new Set(potensiSet); semuaTx.forEach(r => universe.add(r.perusahaan));
  const realisasiTahunIni = new Set(semuaTx.filter(r => r.tahun === tahun).map(r => r.perusahaan));
  const patuh = Array.from(universe).filter(k => realisasiTahunIni.has(k)).length;
  const belum = Array.from(universe).filter(k => !realisasiTahunIni.has(k));
  return { universe: universe.size, patuh, persen: universe.size ? Math.round(patuh / universe.size * 100) : 0, belumNama: belum.map(k => (byName[k] ? byName[k].n : k)) };
}

/* ---------------------------------------------------------------------------
   6. GRAFIK BATANG VERTIKAL GENERIK (dipakai tren bulanan AP & tren tahunan PAB)
   --------------------------------------------------------------------------- */
function V_barVert(rows, opt) {
  opt = opt || {};
  const W = 1000, H = 170, pad = 26, bw = (W - pad * 2) / rows.length;
  const max = Math.max(1, ...rows.map(r => r.v));
  let bars = '', labs = '';
  rows.forEach((r, i) => {
    const h = (r.v / max) * (H - pad - 20), x = pad + i * bw, y = H - 20 - h;
    let prevV = i > 0 ? rows[i - 1].v : null;
    const col = r.c || (prevV === null ? '#2563EB' : (r.v > prevV ? '#0B9160' : (r.v < prevV ? '#D81E4A' : '#94A3B8')));
    bars += `<rect x="${x + 1.5}" y="${y}" width="${Math.max(2, bw - 3)}" height="${Math.max(1, h)}" rx="2" fill="${col}">
      <title>${r.lab || r.nm + ': ' + V_fmt(r.v)}</title></rect>`;
    labs += `<text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle" font-size="9" fill="#5A6E68" font-weight="600">${r.nm}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:170px;margin-top:8px">
    <line x1="${pad}" y1="${H - 20}" x2="${W - pad}" y2="${H - 20}" stroke="#DAE4E1" stroke-width="1"/>${bars}${labs}</svg>`;
}

/* ---------------------------------------------------------------------------
   7. DASHBOARD ALAT BERAT
   --------------------------------------------------------------------------- */
function renderABDash() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const rowsAll = V_pabRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_ABYear || tahunList.indexOf(V_ABYear) < 0) V_ABYear = tahunList[0] || new Date().getFullYear();
  const agg = V_pabAggPerusahaan(V_ABYear);
  const wp = new Set(rowsAll.map(r => r.perusahaan)).size;
  const ditetapkan = agg.reduce((s, a) => s + a.pokok, 0);
  const dibayar = agg.reduce((s, a) => s + a.jumlah, 0);
  const kep = V_kepatuhan('ab', V_ABYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.ab || 0), 0);

  let h = `<div class="pagehead"><h2>Dashboard Alat Berat</h2>
    <span class="sub">Realisasi Pajak Alat Berat (PAB) -- data hidup dari impor Excel, bukan angka tertanam</span></div>`;
  if (!rowsAll.length) {
    h += `<div class="notebox">Belum ada data realisasi PAB. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah laporan penerimaan Pajak Alat Berat (mis. berkas per triwulan).</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px">
    <label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ab_year">${tahunList.map(y => `<option value="${y}" ${y === V_ABYear ? 'selected' : ''}>${y}</option>`).join('')}</select>
  </div>`;
  h += `<div class="kpis">
    ${V_kpi(V_fmt(wp), 'Wajib Pajak Alat Berat', 'seluruh perusahaan pernah tercatat', 'b')}
    ${V_kpi(V_fmt(agg.length), 'Realisasi Tahun ' + V_ABYear, 'perusahaan membayar tahun ini', 'g')}
    ${V_kpi(V_rpS(ditetapkan), 'Total Ditetapkan ' + V_ABYear, 'jumlah pokok seluruh SKPD', 'b')}
    ${V_kpi(V_rpS(dibayar), 'Total Direalisasikan ' + V_ABYear, 'pokok + denda + sanksi diterima', 'g')}
    ${V_kpi(kep.persen + '%', 'Kepatuhan ' + V_ABYear, kep.patuh + ' dari ' + kep.universe + ' wajib pajak', kep.persen >= 70 ? 'g' : (kep.persen >= 40 ? 'a' : 'r'))}
    ${V_kpi(V_fmt(potensiDB), 'Potensi Objek (Database Potensi)', 'sumber: field Alat Berat per perusahaan', '')}
  </div>`;

  const trenRows = tahunList.slice().sort((a, b) => a - b).map(y => {
    const a = V_pabAggPerusahaan(y);
    return { nm: String(y), v: a.reduce((s, x) => s + x.jumlah, 0), lab: `${y}: ${V_rpS(a.reduce((s, x) => s + x.jumlah, 0))} dibayar` };
  });
  h += `<div class="sec"><h3>Tren Realisasi per Tahun</h3>
    <div class="d">Batang = jumlah dibayar (pokok+denda+sanksi) per tahun. Hijau = naik dari tahun sebelumnya, merah = turun.</div>
    ${V_barVert(trenRows)}</div>`;

  if (kep.belumNama.length) {
    h += `<div class="sec"><h3>Belum Realisasi Tahun ${V_ABYear}</h3>
      <div class="d">${kep.belumNama.length} wajib pajak (dari Database Potensi atau histori PAB) belum tercatat bayar tahun ini.</div>
      <div style="font-size:12px;line-height:1.9">${kep.belumNama.slice(0, 25).map(n => `<span class="tag late" style="margin:2px 4px 2px 0">${n}</span>`).join('')}
      ${kep.belumNama.length > 25 ? `<div style="margin-top:6px;color:var(--muted);font-size:11px">+ ${kep.belumNama.length - 25} lainnya</div>` : ''}</div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ab_year');
  if (sel) sel.onchange = e => { V_ABYear = +e.target.value; renderABDash(); };
}

function renderABList() {
  const host = document.getElementById('ablistwrap'); if (!host) return;
  const rowsAll = V_pabRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_ABYear || tahunList.indexOf(V_ABYear) < 0) V_ABYear = tahunList[0] || new Date().getFullYear();
  if (!rowsAll.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Excel PAB dulu di tab Impor Data.</div>'; return; }

  if (V_ABSel) { renderABDetail(host); return; }

  const agg = V_pabAggPerusahaan(V_ABYear).sort((a, b) => b.jumlah - a.jumlah);
  let h = `<div class="pagehead"><h2>Daftar Wajib Pajak Alat Berat</h2><span class="sub">Tahun ${V_ABYear} -- klik baris untuk rincian per unit &amp; per tahun</span></div>`;
  h += `<div class="vbar" style="margin-bottom:10px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ab_year2">${tahunList.map(y => `<option value="${y}" ${y === V_ABYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
    <thead><tr><th>Nama Perusahaan</th><th>Jml Unit</th><th>Jenis Alat</th><th>Ditetapkan (Pokok)</th><th>Dibayar</th><th>Status</th></tr></thead><tbody>
    ${agg.map(a => `<tr class="drill" data-key="${a.key}" style="cursor:pointer">
      <td><b>${a.nama}</b></td><td class="num">${V_fmt(a.unit)}</td><td style="font-size:11px">${a.jenis || '-'}</td>
      <td class="num">${V_rpS(a.pokok)}</td><td class="num">${V_rpS(a.jumlah)}</td>
      <td><span class="tag ${a.jumlah >= a.pokok ? 'ok' : (a.jumlah > 0 ? 'due' : 'late')}">${a.jumlah >= a.pokok && a.pokok > 0 ? 'Lunas' : (a.jumlah > 0 ? 'Sebagian' : 'Belum')}</span></td></tr>`).join('')}
    </tbody></table></div>`;
  host.innerHTML = h;
  const sel = document.getElementById('ab_year2'); if (sel) sel.onchange = e => { V_ABYear = +e.target.value; renderABList(); };
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_ABSel = el.dataset.key; renderABList(); });
}
function renderABDetail(host) {
  const rows = V_pabRows().filter(r => r.perusahaan === V_ABSel).sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || ''));
  if (!rows.length) { V_ABSel = null; renderABList(); return; }
  const nama = rows[0].perusahaanAsli;
  const c = byName[V_ABSel];
  const potensi = c ? (c.ab || 0) : 0;
  const byTahun = {};
  rows.forEach(r => { const t = r.tahun; const o = byTahun[t] || (byTahun[t] = { pokok: 0, jumlah: 0, unit: new Set() }); o.pokok += r.pokok; o.jumlah += r.jumlah; o.unit.add(r.no_registrasi || r.no_mesin); });
  const tahunSorted = Object.keys(byTahun).sort((a, b) => b - a);

  let h = `<div class="back" id="ab_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${nama}</h2><span class="sub">${rows[0].alamat || '-'}</span></div>`;
  h += `<div class="sec"><h3>Ringkasan per Tahun</h3>
   <div class="d">Potensi objek dari Database Potensi Perusahaan (field Alat Berat): <b>${V_fmt(potensi)}</b> unit. SPOPD dilaporkan sendiri oleh wajib pajak belum ada jalur impor terpisah -- kolom di bawah menunggu data itu.</div>
   <div class="vtablewrap" style="max-height:none"><table class="vtable">
    <thead><tr><th>Tahun</th><th>Potensi (Database Potensi)</th><th>SPOPD Dilaporkan</th><th>Ditetapkan</th><th>Dibayar</th></tr></thead><tbody>
    ${tahunSorted.map(t => `<tr><td><b>${t}</b></td><td class="num">${V_fmt(potensi)}</td><td class="num" style="color:var(--muted)">belum ada data</td>
      <td class="num">${V_rpS(byTahun[t].pokok)}</td><td class="num">${V_rpS(byTahun[t].jumlah)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  h += `<div class="sec"><h3>Rincian per Unit Alat Berat</h3>
   <div class="vtablewrap" style="max-height:420px"><table class="vtable">
    <thead><tr><th>Tgl Terima</th><th>No Registrasi</th><th>Jenis</th><th>Merk/Type</th><th>NJAB</th><th>Pokok</th><th>Denda</th><th>Jumlah</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r.tgl_terima || '-'}</td><td>${r.no_registrasi || '-'}</td><td>${r.jenis || '-'}</td>
      <td style="font-size:11px">${[r.merk, r.type].filter(Boolean).join(' / ') || '-'}</td>
      <td class="num">${V_rpS(r.njab)}</td><td class="num">${V_rpS(r.pokok)}</td><td class="num">${V_rpS(r.denda)}</td><td class="num">${V_rpS(r.jumlah)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  host.innerHTML = h;
  document.getElementById('ab_back').onclick = () => { V_ABSel = null; renderABList(); };
}

function renderABImp() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  let h = `<div class="pagehead"><h2>Impor Data -- Alat Berat</h2>
    <span class="sub">Unggah laporan penerimaan Pajak Alat Berat (boleh berisi beberapa sheet, mis. per triwulan) -- kolom dikenali otomatis</span></div>`;
  h += `<div class="sec"><h3>📥 Unggah berkas</h3>
   <div class="d">Kolom yang dikenali: Nama Perusahaan/Wajib Pajak, Alamat, Tanggal Penetapan/Penerimaan, No Registrasi, Jenis/Merk/Type, NJAB, Tarif, Pokok, Denda, Sanksi, Jumlah. Sheet rekap/pivot yang tidak berbentuk transaksi otomatis dilewati.</div>
   <div class="vbar"><input type="file" id="ab_imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_imp_hasil"></div></div>`;
  h += `<div class="sec"><h3>📜 Riwayat Impor</h3>
   ${V_PAB.riwayat.length ? `<div class="vtablewrap" style="max-height:300px"><table class="vtable">
     <thead><tr><th>Waktu</th><th>Berkas</th><th>Sheet</th><th>Baris</th><th>Tersimpan</th><th>Dilewati</th></tr></thead><tbody>
     ${V_PAB.riwayat.slice().reverse().map(r => `<tr><td>${r.ts}</td><td>${r.file}</td><td style="font-size:11px">${r.sheet}</td>
       <td class="num">${V_fmt(r.n)}</td><td class="num">${V_fmt(r.valid)}</td><td class="num">${V_fmt(r.tolak)}</td></tr>`).join('')}
     </tbody></table></div><button class="fbtn sec" id="ab_imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan seluruh data PAB</button>`
    : '<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>'}
   </div>`;
  host.innerHTML = h;
  document.getElementById('ab_imp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importPAB(f); e.target.value = ''; };
  const cl = document.getElementById('ab_imp_clear');
  if (cl) cl.onclick = () => { if (confirm('Hapus seluruh data realisasi Alat Berat yang sudah diimpor?')) { V_PAB = { tx: {}, riwayat: [] }; V_savePAB(); renderABImp(); renderABDash(); renderABList(); } };
}

/* ---------------------------------------------------------------------------
   8. DASHBOARD AIR PERMUKAAN
   --------------------------------------------------------------------------- */
function renderAPDash() {
  const host = document.getElementById('apdashwrap'); if (!host) return;
  const rowsAll = V_apxRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_APYear || tahunList.indexOf(V_APYear) < 0) V_APYear = tahunList[0] || new Date().getFullYear();
  const agg = V_apxAggPerusahaan(V_APYear);
  const wp = new Set(rowsAll.map(r => r.perusahaan)).size;
  const totalJumlah = agg.reduce((s, a) => s + a.jumlah, 0);
  const kep = V_kepatuhan('air', V_APYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.air || 0), 0);

  let h = `<div class="pagehead"><h2>Dashboard Air Permukaan</h2>
    <span class="sub">Realisasi Pajak Air Permukaan (AP) -- data hidup dari impor Excel, bukan angka tertanam</span></div>`;
  if (!rowsAll.length) {
    h += `<div class="notebox">Belum ada data realisasi AP. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah rekap wajib pajak &amp; realisasi bulanan.</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px">
    <label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ap_year">${tahunList.map(y => `<option value="${y}" ${y === V_APYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;
  h += `<div class="kpis">
    ${V_kpi(V_fmt(wp), 'Wajib Pajak Air Permukaan', 'seluruh perusahaan pernah tercatat', 'b')}
    ${V_kpi(V_fmt(agg.length), 'Realisasi Tahun ' + V_APYear, 'perusahaan membayar tahun ini', 'g')}
    ${V_kpi(V_rpS(totalJumlah), 'Total Realisasi ' + V_APYear, 'pokok + denda diterima', 'g')}
    ${V_kpi(kep.persen + '%', 'Kepatuhan ' + V_APYear, kep.patuh + ' dari ' + kep.universe + ' wajib pajak', kep.persen >= 70 ? 'g' : (kep.persen >= 40 ? 'a' : 'r'))}
    ${V_kpi(V_fmt(potensiDB), 'Potensi Objek (Database Potensi)', 'sumber: field Air Permukaan per perusahaan', '')}
  </div>`;

  const bulRows = [];
  for (let m = 1; m <= 12; m++) {
    const rr = V_apxRows().filter(r => r.tahun === V_APYear && r.bulan === m);
    const j = rr.reduce((s, r) => s + r.jumlah, 0);
    bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]} ${V_APYear}: ${V_rpS(j)}` });
  }
  h += `<div class="sec"><h3>Tren Realisasi Bulanan ${V_APYear}</h3>
    <div class="d">Hijau = naik dari bulan sebelumnya, merah = turun.</div>
    ${V_barVert(bulRows)}</div>`;

  if (kep.belumNama.length) {
    h += `<div class="sec"><h3>Belum Realisasi Tahun ${V_APYear}</h3>
      <div class="d">${kep.belumNama.length} wajib pajak (dari Database Potensi atau histori AP) belum tercatat bayar tahun ini.</div>
      <div style="font-size:12px;line-height:1.9">${kep.belumNama.slice(0, 25).map(n => `<span class="tag late" style="margin:2px 4px 2px 0">${n}</span>`).join('')}
      ${kep.belumNama.length > 25 ? `<div style="margin-top:6px;color:var(--muted);font-size:11px">+ ${kep.belumNama.length - 25} lainnya</div>` : ''}</div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ap_year');
  if (sel) sel.onchange = e => { V_APYear = +e.target.value; renderAPDash(); };
}

function renderAPList() {
  const host = document.getElementById('aplistwrap'); if (!host) return;
  const rowsAll = V_apxRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_APYear || tahunList.indexOf(V_APYear) < 0) V_APYear = tahunList[0] || new Date().getFullYear();
  if (!rowsAll.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Excel AP dulu di tab Impor Data.</div>'; return; }

  if (V_APSel) { renderAPDetail(host); return; }

  const agg = V_apxAggPerusahaan(V_APYear).sort((a, b) => b.jumlah - a.jumlah);
  let h = `<div class="pagehead"><h2>Daftar Wajib Pajak Air Permukaan</h2><span class="sub">Tahun ${V_APYear} -- klik baris untuk rincian bulanan</span></div>`;
  h += `<div class="vbar" style="margin-bottom:10px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ap_year2">${tahunList.map(y => `<option value="${y}" ${y === V_APYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
    <thead><tr><th>Nama Perusahaan</th><th>Metode</th><th>Transaksi</th><th>Pemakaian (Volume)</th><th>Pokok</th><th>Denda</th><th>Jumlah</th></tr></thead><tbody>
    ${agg.map(a => `<tr class="drill" data-key="${a.key}" style="cursor:pointer">
      <td><b>${a.nama}</b></td><td><span class="tag due">${a.metode}</span></td><td class="num">${V_fmt(a.n)}</td>
      <td class="num">${V_fmt(Math.round(a.volume))}</td><td class="num">${V_rpS(a.pokok)}</td><td class="num">${V_rpS(a.denda)}</td><td class="num">${V_rpS(a.jumlah)}</td></tr>`).join('')}
    </tbody></table></div>`;
  host.innerHTML = h;
  const sel = document.getElementById('ap_year2'); if (sel) sel.onchange = e => { V_APYear = +e.target.value; renderAPList(); };
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_APSel = el.dataset.key; renderAPList(); });
}
function renderAPDetail(host) {
  const rows = V_apxRows().filter(r => r.perusahaan === V_APSel).sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || ''));
  if (!rows.length) { V_APSel = null; renderAPList(); return; }
  const nama = rows[0].perusahaanAsli;
  const metode = Array.from(new Set(rows.map(r => r.alat_ukur).filter(Boolean)));
  const tahunList = V_tahunTersedia(rows);
  const tYear = tahunList[0];
  const bulRows = [];
  for (let m = 1; m <= 12; m++) {
    const rr = rows.filter(r => r.tahun === tYear && r.bulan === m);
    const j = rr.reduce((s, r) => s + r.jumlah, 0);
    bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]}: ${V_rpS(j)}` });
  }
  let h = `<div class="back" id="ap_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${nama}</h2><span class="sub">${rows[0].alamat || '-'} · Metode: ${metode.join(' & ') || '-'}</span></div>`;
  h += `<div class="sec"><h3>Tren Bulanan ${tYear}</h3>${V_barVert(bulRows)}</div>`;
  h += `<div class="sec"><h3>Rincian per Transaksi</h3>
   <div class="vtablewrap" style="max-height:420px"><table class="vtable">
    <thead><tr><th>Bulan</th><th>Tgl Terima</th><th>Media</th><th>Alat Ukur</th><th>Pemakaian</th><th>Pokok</th><th>Denda</th><th>Jumlah</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${ID_BULAN_NM[r.bulan] || '-'} ${r.tahun}</td><td>${r.tgl_terima || '-'}</td><td style="font-size:11px">${r.media || '-'}</td>
      <td><span class="tag ${r.alat_ukur === 'Flowmeter' ? 'ok' : 'due'}">${r.alat_ukur || '-'}</span></td>
      <td class="num">${V_fmt(r.volume)}</td><td class="num">${V_rpS(r.pokok)}</td><td class="num">${V_rpS(r.denda)}</td><td class="num">${V_rpS(r.jumlah)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  host.innerHTML = h;
  document.getElementById('ap_back').onclick = () => { V_APSel = null; renderAPList(); };
}

function renderAPImp() {
  const host = document.getElementById('apimpwrap'); if (!host) return;
  let h = `<div class="pagehead"><h2>Impor Data -- Air Permukaan</h2>
    <span class="sub">Unggah data wajib pajak &amp; realisasi (boleh berisi banyak sheet bulanan sekaligus) -- kolom dikenali otomatis</span></div>`;
  h += `<div class="sec"><h3>📥 Unggah berkas</h3>
   <div class="d">Kolom yang dikenali: Nama Perusahaan, Tanggal Penetapan/Penerimaan, Media Transaksi, Pemakaian, Alamat, Jenis Usaha, Klasifikasi, Alat Ukur (Taksasi/Flowmeter), NPA, Volume, Pokok, Denda, Jumlah. Sheet rekap tahunan/pivot otomatis dilewati.</div>
   <div class="vbar"><input type="file" id="ap_imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ap_imp_hasil"></div></div>`;
  h += `<div class="sec"><h3>📜 Riwayat Impor</h3>
   ${V_APX.riwayat.length ? `<div class="vtablewrap" style="max-height:300px"><table class="vtable">
     <thead><tr><th>Waktu</th><th>Berkas</th><th>Sheet</th><th>Baris</th><th>Tersimpan</th><th>Dilewati</th></tr></thead><tbody>
     ${V_APX.riwayat.slice().reverse().map(r => `<tr><td>${r.ts}</td><td>${r.file}</td><td style="font-size:11px">${r.sheet}</td>
       <td class="num">${V_fmt(r.n)}</td><td class="num">${V_fmt(r.valid)}</td><td class="num">${V_fmt(r.tolak)}</td></tr>`).join('')}
     </tbody></table></div><button class="fbtn sec" id="ap_imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan seluruh data AP</button>`
    : '<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>'}
   </div>`;
  host.innerHTML = h;
  document.getElementById('ap_imp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importAPX(f); e.target.value = ''; };
  const cl = document.getElementById('ap_imp_clear');
  if (cl) cl.onclick = () => { if (confirm('Hapus seluruh data realisasi Air Permukaan yang sudah diimpor?')) { V_APX = { tx: {}, riwayat: [] }; V_saveAPX(); renderAPImp(); renderAPDash(); renderAPList(); } };
}

/* ---------------------------------------------------------------------------
   9. PEMASANGAN NAVIGASI (mode baru + tab + section view) -- non-invasif,
   mengikuti pola yang sama dengan "MODE SWITCH" yang sudah ada di berkas ini.
   --------------------------------------------------------------------------- */
(function () {
  const mb = document.getElementById('modebar');
  if (mb) {
    const bAB = document.createElement('button'); bAB.className = 'modebtn'; bAB.dataset.mode = 'ab'; bAB.textContent = '🚜 Alat Berat';
    const bAP = document.createElement('button'); bAP.className = 'modebtn'; bAP.dataset.mode = 'ap'; bAP.textContent = '💧 Air Permukaan';
    mb.appendChild(bAB); mb.appendChild(bAP);
  }
  const header = document.querySelector('header');
  const tabsVeh = document.getElementById('tabsVeh');
  const tabsAB = document.createElement('div'); tabsAB.className = 'tabs'; tabsAB.id = 'tabsAB'; tabsAB.style.display = 'none';
  tabsAB.innerHTML = `<button class="tab active" data-v="abdash">📊 Dashboard Alat Berat</button>
    <button class="tab" data-v="ablist">📋 Daftar Wajib Pajak</button>
    <button class="tab" data-v="unitview">📦 Data Unit</button>
    <button class="tab" data-v="abimp">⬆️ Impor Data</button>`;
  const tabsAP = document.createElement('div'); tabsAP.className = 'tabs'; tabsAP.id = 'tabsAP'; tabsAP.style.display = 'none';
  tabsAP.innerHTML = `<button class="tab active" data-v="apdash">📊 Dashboard Air Permukaan</button>
    <button class="tab" data-v="aplist">📋 Daftar Wajib Pajak</button>
    <button class="tab" data-v="apimp">⬆️ Impor Data</button>`;
  if (header) {
    if (tabsVeh && tabsVeh.parentNode) { tabsVeh.parentNode.insertBefore(tabsAB, tabsVeh.nextSibling); tabsVeh.parentNode.insertBefore(tabsAP, tabsAB.nextSibling); }
    else { header.appendChild(tabsAB); header.appendChild(tabsAP); }
  }
  [tabsAB, tabsAP].forEach(tg => tg.querySelectorAll('.tab').forEach(t => t.onclick = () => switchView(t.dataset.v)));

  const main = document.querySelector('main');
  if (main) {
    [['abdash', 'abdashwrap'], ['ablist', 'ablistwrap'], ['abimp', 'abimpwrap'],
    ['apdash', 'apdashwrap'], ['aplist', 'aplistwrap'], ['apimp', 'apimpwrap']].forEach(([id, wrapid]) => {
      const sec = document.createElement('section'); sec.id = id; sec.className = 'view';
      const page = document.createElement('div'); page.className = 'page';
      const wrap = document.createElement('div'); wrap.className = 'wrap'; wrap.id = wrapid;
      page.appendChild(wrap); sec.appendChild(page); main.appendChild(sec);
    });
  }

  V_MODEVIEW.ab = ['abdash', 'ablist', 'unitview', 'abimp'];
  V_MODEVIEW.ap = ['apdash', 'aplist', 'apimp'];

  const _setModeSebelumnya = V_setMode;
  V_setMode = function (m, view) {
    _setModeSebelumnya(m, view);
    document.getElementById('tabsAB').style.display = (m === 'ab') ? '' : 'none';
    document.getElementById('tabsAP').style.display = (m === 'ap') ? '' : 'none';
  };

  const _switchViewSebelumnya = switchView;
  switchView = function (v) {
    _switchViewSebelumnya(v);
    if (v === 'abdash') renderABDash();
    if (v === 'ablist') renderABList();
    if (v === 'abimp') renderABImp();
    if (v === 'apdash') renderAPDash();
    if (v === 'aplist') renderAPList();
    if (v === 'apimp') renderAPImp();
    for (const m in V_MODEVIEW) { if (V_MODEVIEW[m].indexOf(v) >= 0 && m !== V_mode) V_setMode(m, v); }
  };
})();
