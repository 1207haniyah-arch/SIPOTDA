/* ============================================================================
   MODUL LANJUTAN — DATABASE WAJIB PAJAK (identitas) + SPOPD ALAT BERAT +
   RASIO KEPATUHAN LAPOR/BAYAR
   ----------------------------------------------------------------------------
   Sama seperti modul sebelumnya: TIDAK ADA DATA YANG DITEMPEL DI HTML.
   Tiga sumber baru yang diakomodasi di sini, semuanya lewat impor Excel dan
   tersimpan di localStorage (upsert per baris, aman diimpor ulang):
     1. Database_Wajib_PAP.xlsx        -> identitas wajib pajak Air Permukaan
        (nama, metode ukur, kontak) -- BUKAN transaksi.
     2. DATA_BASE_WP_ALBER.xlsx        -> identitas wajib pajak Alat Berat
        (nama, alamat, kontak, tahun terdaftar) + daftar "Calon Objek Baru".
     3. Data_SPOPD_Wajib_Pajak_Alat_2026.xlsx (sheet "DATA WP") -> pendaftaran
        SPOPD per unit alat berat (Tanggal SPOPD = lapor, NJAB, PAB ditetapkan
        saat pendaftaran) -- ini sumber "jumlah dilaporkan via SPOPD" yang
        sebelumnya kosong.
   Catatan soal SQL: ketiga sumber ini disimpan di localStorage, SAMA seperti
   modul Alat Berat/Air Permukaan sebelumnya dan seperti Database Potensi
   Perusahaan versi awal -- jadi TIDAK ADA skema SQL/Supabase yang perlu
   diupdate untuk fitur ini. Kalau nanti kamu mau ini ikut live lintas
   perangkat lewat Supabase (disinkron semua pengguna, bukan cuma per-browser),
   itu perlu tabel & fungsi RPC baru di server -- baru saat itu ada SQL yang
   perlu ditulis/diupdate. Belum saya buatkan di sini karena saya tidak punya
   akses skema database kamu; tinggal bilang kalau mau dibuatkan skemanya.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1. PENYIMPANAN
   --------------------------------------------------------------------------- */
const V_WPAPKEY = 'sipotda_wpap_v1';
const V_WPABKEY = 'sipotda_wpab_v1';
const V_SPOPDKEY = 'sipotda_spopd_pab_v1';

let V_WPAP = (function () { try { return JSON.parse(localStorage.getItem(V_WPAPKEY)) || { m: {}, riwayat: [] }; } catch (e) { return { m: {}, riwayat: [] }; } })();
let V_WPAB = (function () { try { return JSON.parse(localStorage.getItem(V_WPABKEY)) || { m: {}, calon: [], riwayat: [] }; } catch (e) { return { m: {}, calon: [], riwayat: [] }; } })();
let V_SPOPD = (function () { try { return JSON.parse(localStorage.getItem(V_SPOPDKEY)) || { tx: {}, riwayat: [] }; } catch (e) { return { tx: {}, riwayat: [] }; } })();
function V_saveWPAP() { try { localStorage.setItem(V_WPAPKEY, JSON.stringify(V_WPAP)); } catch (e) {} }
function V_saveWPAB() { try { localStorage.setItem(V_WPABKEY, JSON.stringify(V_WPAB)); } catch (e) {} }
function V_saveSPOPD() { try { localStorage.setItem(V_SPOPDKEY, JSON.stringify(V_SPOPD)); } catch (e) {} }

/* ---------------------------------------------------------------------------
   2. UTIL TANGGAL & HARI KERJA (aturan AP: lapor pemakaian bulan X paling
   lambat tgl 10 bulan X+1; bayar paling lambat 15 hari kerja setelah
   Tanggal Penetapan)
   --------------------------------------------------------------------------- */
function V_parseBulanTahun(s) {
  if (!s) return null;
  const t = String(s).trim().toLowerCase();
  const m = t.match(/^([a-z]+)\s+(\d{4})$/);
  if (m) { const bln = ID_BULAN[m[1]]; if (bln) return { y: +m[2], m: bln }; }
  return null;
}
function V_jatuhTempoLaporAP(pemakaianStr) {
  const bt = V_parseBulanTahun(pemakaianStr); if (!bt) return null;
  let y = bt.y, m = bt.m + 1; if (m > 12) { m = 1; y++; }
  return { y, m, d: 10 };
}
function V_tambahHariKerja(y, m, d, n) {
  let dt = new Date(Date.UTC(y, m - 1, d)), added = 0;
  while (added < n) { dt.setUTCDate(dt.getUTCDate() + 1); const dow = dt.getUTCDay(); if (dow !== 0 && dow !== 6) added++; }
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}
function V_cmpTgl(a, b) { if (a.y !== b.y) return a.y - b.y; if (a.m !== b.m) return a.m - b.m; return a.d - b.d; }
function V_iso2ymd(iso) { if (!iso) return null; const p = iso.split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
function V_ymdLabel(o) { return o ? `${String(o.d).padStart(2, '0')}-${String(o.m).padStart(2, '0')}-${o.y}` : '-'; }

/* Kunci pencocokan LONGGAR khusus modul WP/SPOPD ini -- normName() inti
   (dipakai fitur lain di aplikasi) TIDAK diubah supaya tidak mengganggu
   pencocokan Database Potensi yang sudah berjalan. Di sini titik dibuang
   supaya "PT. Sanggar Sarana Baja" dan "PT Sanggar Sarana Baja" (sumber
   Excel berbeda, ejaan beda tipis) dianggap perusahaan yang sama. */
function V_kunciWP(nama) { return normName(nama).replace(/\./g, '').replace(/\s+/g, ' ').trim(); }

/* ---------------------------------------------------------------------------
   2b. ALIAS/GABUNG NAMA PERUSAHAAN -- perbaikan manual untuk kasus seperti
   "Perumdam Tirta Kencana" vs "Perumdam Tirta Kencana Kota Samarinda" vs
   "Perumdam Tirta Kencana Samarinda" yang jelas satu entitas tapi beda ejaan
   di file sumber berbeda (bukan cuma beda titik, jadi tidak bisa otomatis
   digabung tanpa risiko salah gabung perusahaan lain). Tersimpan di
   localStorage, sama seperti data lain -- live & bisa diedit kapan saja.
   --------------------------------------------------------------------------- */
const V_ALIASKEY = 'sipotda_alias_wp_v1';
let V_ALIAS = (function () { try { return JSON.parse(localStorage.getItem(V_ALIASKEY)) || { alias: {}, nama: {}, riwayat: [] }; } catch (e) { return { alias: {}, nama: {}, riwayat: [] }; } })();
function V_saveAlias() { try { localStorage.setItem(V_ALIASKEY, JSON.stringify(V_ALIAS)); } catch (e) {} }

/* kunci akhir setelah ditelusuri lewat alias (kalau ada) */
function V_resolveKey(nama) {
  let k = V_kunciWP(nama), guard = 0;
  while (V_ALIAS.alias[k] && V_ALIAS.alias[k] !== k && guard++ < 20) k = V_ALIAS.alias[k];
  return k;
}
function V_namaKanonik(key) { return V_ALIAS.nama[key] || null; }

/* gabungkan beberapa nama (variasi) menjadi satu kunci kanonik */
function V_gabungkanNama(namaKanonik, daftarVariasi) {
  const kKanon = V_kunciWP(namaKanonik);
  V_ALIAS.nama[kKanon] = namaKanonik.trim();
  daftarVariasi.forEach(v => { const kv = V_kunciWP(v); if (kv && kv !== kKanon) V_ALIAS.alias[kv] = kKanon; });
  V_ALIAS.riwayat.push({ ts: todayStr(), kanonik: namaKanonik.trim(), variasi: daftarVariasi.slice() });
  V_saveAlias();
}
function V_hapusAlias(kKanon) {
  Object.keys(V_ALIAS.alias).forEach(k => { if (V_ALIAS.alias[k] === kKanon) delete V_ALIAS.alias[k]; });
  delete V_ALIAS.nama[kKanon];
  V_saveAlias();
}
/* deteksi kemungkinan duplikat: kelompokkan berdasar 2 kata pertama setelah
   membuang prefiks badan usaha (PT/CV/UD/dst) -- cuma SARAN, tidak otomatis
   digabung, supaya tidak berisiko menyatukan dua perusahaan berbeda. */
function V_kataKunciDupe(nama) {
  let s = V_kunciWP(nama).replace(/^(PT|CV|UD|PD|KOPERASI|FIRMA|PERUMDA|PERUMDAM)\s+/, '');
  return s.split(' ').slice(0, 2).join(' ');
}
function V_saranDuplikat(universeKeys, sumberM) {
  const grp = {};
  universeKeys.forEach(k => {
    const nm = (sumberM && sumberM[k] && sumberM[k].perusahaan) || (byName[k] && byName[k].n) || k;
    const kw = V_kataKunciDupe(nm);
    if (!kw) return;
    (grp[kw] || (grp[kw] = [])).push({ key: k, nama: nm });
  });
  return Object.values(grp).filter(g => g.length > 1);
}

/* status kepatuhan 1 baris transaksi AP: {lapor: true/false/null, bayar: true/false/null} */
function V_apKepatuhanRow(r) {
  const tetap = V_iso2ymd(r.tgl_tetap), terima = V_iso2ymd(r.tgl_terima);
  const dueLapor = V_jatuhTempoLaporAP(r.pemakaian);
  const lapor = (tetap && dueLapor) ? (V_cmpTgl(tetap, dueLapor) <= 0) : null;
  const dueBayar = tetap ? V_tambahHariKerja(tetap.y, tetap.m, tetap.d, 15) : null;
  const bayar = (terima && dueBayar) ? (V_cmpTgl(terima, dueBayar) <= 0) : null;
  return { lapor, bayar, dueLapor, dueBayar };
}
function V_apRasioKepatuhan(rows) {
  const lp = rows.map(r => V_apKepatuhanRow(r));
  const nLapor = lp.filter(x => x.lapor !== null); const nBayar = lp.filter(x => x.bayar !== null);
  return {
    lapor: nLapor.length ? Math.round(nLapor.filter(x => x.lapor).length / nLapor.length * 100) : null,
    bayar: nBayar.length ? Math.round(nBayar.filter(x => x.bayar).length / nBayar.length * 100) : null,
    nLaporTelat: nLapor.filter(x => !x.lapor).length, nBayarTelat: nBayar.filter(x => !x.bayar).length
  };
}

/* ---------------------------------------------------------------------------
   3. IMPOR IDENTITAS WP AIR PERMUKAAN (Database_Wajib_PAP.xlsx)
   Pola forward-fill: baris dengan kolom Perusahaan kosong = kontak tambahan
   untuk perusahaan di baris sebelumnya (bukan baris perusahaan baru).
   --------------------------------------------------------------------------- */
function V_importWPAP(file) {
  const out = document.getElementById('ap_wp_hasil');
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      const hi = V_cariBarisHeader(raw, ['perusahaan', 'metode ukur']);
      if (hi < 0) { out.innerHTML = '<div class="sumstrip est" style="margin-top:12px">Kolom "Perusahaan"/"Metode Ukur" tidak ditemukan.</div>'; return; }
      const headerRow = raw[hi].map(h => String(h || '').trim());
      const col = V_buatColMatcher(headerRow);
      const cnama = col('perusahaan'), cmetode = col('metode ukur', 'metode'), ctel = col('nomor telepon', 'telepon'), ccp = col('contact person', 'person');
      let n = 0, cur = null;
      for (let r = hi + 1; r < raw.length; r++) {
        const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
        const nama = cnama >= 0 ? V_namaBersih(String(row[cnama] || '').trim()) : '';
        const tel = ctel >= 0 ? String(row[ctel] || '').trim() : '';
        const cp = ccp >= 0 ? String(row[ccp] || '').trim() : '';
        if (nama) {
          const key = V_resolveKey(nama);
          cur = V_WPAP.m[key] || { perusahaan: nama, metode: '', kontak: [], status: 'aktif' };
          cur.perusahaan = nama; cur.bu = V_namaBersih.bu || cur.bu || '';
          if (cmetode >= 0 && row[cmetode]) cur.metode = V_rapikanAlatUkur(row[cmetode]);
          cur.kontak = [];
          if (tel || cp) cur.kontak.push({ tel, cp });
          V_WPAP.m[key] = cur; n++;
        } else if (cur && (tel || cp)) {
          cur.kontak.push({ tel, cp });
        }
      }
      V_WPAP.riwayat.push({ ts: todayStr(), file: file.name, n });
      V_saveWPAP();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b><span class="sv" style="color:var(--green)">${V_fmt(n)} perusahaan tersimpan</span></div>`;
      ['renderABDash', 'renderABList', 'renderAPDash', 'renderAPList'].forEach(fn => { if (typeof window[fn] === 'function') window[fn](); });
    } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`; }
  };
  rd.readAsArrayBuffer(file);
}

/* ---------------------------------------------------------------------------
   4. IMPOR IDENTITAS WP ALAT BERAT (DATA_BASE_WP_ALBER.xlsx)
   Sheet "TERDAFTAR" (forward-fill nama/alamat/kontak) + "CALON OBJEK BARU"
   --------------------------------------------------------------------------- */
function V_importWPAB(file) {
  const out = document.getElementById('ab_wp_hasil');
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      let n = 0, nCalon = 0;
      const shTerdaftar = wb.SheetNames.find(s => s.toUpperCase().includes('TERDAFTAR'));
      if (shTerdaftar) {
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[shTerdaftar], { header: 1, raw: true, defval: '' });
        const hi = V_cariBarisHeader(raw, ['perusahaan']);
        if (hi >= 0) {
          const headerRow = raw[hi].map(h => String(h || '').trim());
          const col = V_buatColMatcher(headerRow);
          const cnama = col('perusahaan'), ckontak = col('kontak'), cthn = col('terdaftar'), cperson = col('person'), calamat = col('alamat');
          let cur = null;
          for (let r = hi + 1; r < raw.length; r++) {
            const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
            const nama = cnama >= 0 ? V_namaBersih(String(row[cnama] || '').trim()) : '';
            const kontak = ckontak >= 0 ? String(row[ckontak] || '').trim() : '';
            const person = cperson >= 0 ? String(row[cperson] || '').trim() : '';
            const alamat = calamat >= 0 ? String(row[calamat] || '').trim() : '';
            const thn = cthn >= 0 ? V_num(row[cthn]) : 0;
            if (nama) {
              const key = (typeof V_wpKeyPorInti === 'function' && V_wpKeyPorInti(nama)) || V_resolveKey(nama);
              cur = V_WPAB.m[key] || { perusahaan: nama, alamat: [], kontak: [], terdaftar: thn || null, status: 'aktif' };
              cur.perusahaan = nama; cur.bu = V_namaBersih.bu || cur.bu || ''; cur.verifikasi = Object.assign({}, cur.verifikasi || {}, { terdaftarDB: true }); if (cur.status === 'nonaktif' && cur.verifikasi.alasan_nonaktif === 'menunggu_njab') { cur.status = 'aktif'; delete cur.verifikasi.alasan_nonaktif; }
              if (thn) cur.terdaftar = thn;
              if (alamat) cur.alamat.push(alamat);
              if (kontak || person) cur.kontak.push({ tel: kontak, cp: person });
              V_WPAB.m[key] = cur; n++;
            } else if (cur) {
              if (alamat) cur.alamat.push(alamat);
              if (kontak || person) cur.kontak.push({ tel: kontak, cp: person });
            }
          }
        }
      }
      const shCalon = wb.SheetNames.find(s => s.toUpperCase().includes('CALON'));
      if (shCalon) {
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[shCalon], { header: 1, raw: true, defval: '' });
        const hi = V_cariBarisHeader(raw, ['perusahaan']);
        if (hi >= 0) {
          const headerRow = raw[hi].map(h => String(h || '').trim());
          const col = V_buatColMatcher(headerRow);
          const cnama = col('perusahaan'), ckontak = col('kontak'), cperson = col('person'), calamat = col('alamat');
          V_WPAB.calon = [];
          for (let r = hi + 1; r < raw.length; r++) {
            const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
            const nama = cnama >= 0 ? V_namaBersih(String(row[cnama] || '').trim()) : '';
            if (!nama) continue;
            V_WPAB.calon.push({ perusahaan: nama, kontak: ckontak >= 0 ? String(row[ckontak] || '').trim() : '', cp: cperson >= 0 ? String(row[cperson] || '').trim() : '', alamat: calamat >= 0 ? String(row[calamat] || '').trim() : '' });
            nCalon++;
          }
        }
      }
      V_WPAB.riwayat.push({ ts: todayStr(), file: file.name, n, nCalon });
      V_saveWPAB();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b><span class="sv" style="color:var(--green)">${V_fmt(n)} perusahaan terdaftar</span>${nCalon ? `<span class="sv" style="color:var(--amber)">${V_fmt(nCalon)} calon objek baru</span>` : ''}</div>`;
      ['renderABDash', 'renderABList'].forEach(fn => { if (typeof window[fn] === 'function') window[fn](); });
    } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`; }
  };
  rd.readAsArrayBuffer(file);
}

/* ---------------------------------------------------------------------------
   5. IMPOR SPOPD ALAT BERAT (Data_SPOPD_Wajib_Pajak_Alat_2026.xlsx, sheet
   "DATA WP") -- inilah sumber "jumlah dilaporkan via SPOPD" yang sebelumnya
   kosong di dashboard.
   --------------------------------------------------------------------------- */
function V_importSPOPD(file) {
  const out = document.getElementById('ab_spopd_hasil');
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      let totalBaris = 0, valid = 0, ditolak = 0, sheetDipakai = [];
      wb.SheetNames.forEach(sn => {
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
        if (!raw.length) return;
        const hi = V_cariBarisHeader(raw, ['nama pemilik', 'nomor registrasi']);
        if (hi < 0) return;
        sheetDipakai.push(sn);
        const headerRow = raw[hi].map(h => String(h || '').trim());
        const col = V_buatColMatcher(headerRow);
        const cnama = col('nama pemilik'), calamat = col('alamat'), ctel = col('nomor telepon'),
          creg = col('nomor registrasi'), cnodaftar = col('no pendaftaran'),
          cmerek = col('merek'), ctype = col('type'), cjenis = col('jenis'),
          cthbuat = col('tahun pembuatan / rakitan', 'tahun pembuatan'),
          chp = col('hourse power', 'horse power'), cmesin = col('no. mesin', 'no mesin'), crangka = col('no. rangka', 'no rangka'),
          cbbm = col('bahan bakar'), ctglfiskal = col('tanggal fiskal'), ctglspopd = col('tanggal spopd'),
          cnjab = col('njab'), cpab = col('pab');
        if (cnama < 0 || creg < 0) return;
        for (let r = hi + 1; r < raw.length; r++) {
          const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
          totalBaris++;
          const nama = String(row[cnama] || '').trim();
          const reg = String(row[creg] || '').trim();
          if (!nama || !reg || (typeof V_regAneh === 'function' && V_regAneh(reg))) { ditolak++; continue; }
          const tglSpopd = ctglspopd >= 0 ? V_parseTglFleks(row[ctglspopd]) : null;
          const rec = {
            perusahaan: V_resolveKey(nama), perusahaanAsli: V_namaBersih(nama),
            alamat: calamat >= 0 ? String(row[calamat] || '').trim() : '',
            telepon: ctel >= 0 ? String(row[ctel] || '').trim() : '',
            no_registrasi: reg, no_pendaftaran: cnodaftar >= 0 ? String(row[cnodaftar] || '').trim() : '',
            merek: cmerek >= 0 ? String(row[cmerek] || '').trim() : '',
            type: ctype >= 0 ? String(row[ctype] || '').trim() : '',
            jenis: cjenis >= 0 ? String(row[cjenis] || '').trim() : '',
            tahun_buat: cthbuat >= 0 ? V_num(row[cthbuat]) : 0,
            hp: chp >= 0 ? V_num(row[chp]) : 0,
            no_mesin: cmesin >= 0 ? String(row[cmesin] || '').trim() : '',
            no_rangka: crangka >= 0 ? String(row[crangka] || '').trim() : '',
            bahan_bakar: cbbm >= 0 ? String(row[cbbm] || '').trim() : '',
            tgl_spopd: tglSpopd ? `${tglSpopd.y}-${String(tglSpopd.m).padStart(2, '0')}-${String(tglSpopd.d).padStart(2, '0')}` : '',
            njab: cnjab >= 0 ? V_num(row[cnjab]) : 0,
            pab_spopd: cpab >= 0 ? V_num(row[cpab]) : 0,
            src_sheet: sn, src_file: file.name
          };
          const key = reg + '|' + sn;
          V_SPOPD.tx[key] = rec; valid++;
        }
      });
      V_SPOPD.riwayat.push({ ts: todayStr(), file: file.name, sheet: sheetDipakai.join(', ') || '-', n: totalBaris, valid, tolak: ditolak });
      V_saveSPOPD();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b>
        <span class="sv">${sheetDipakai.length} sheet terbaca (${sheetDipakai.join(', ') || '-'})</span>
        <span class="sv" style="color:var(--green)">${V_fmt(valid)} unit tersimpan</span>
        ${ditolak ? `<span class="sv" style="color:var(--red)">${V_fmt(ditolak)} baris dilewati (tanpa nama/no registrasi)</span>` : ''}</div>`;
      ['renderABDash', 'renderABList'].forEach(fn => { if (typeof window[fn] === 'function') window[fn](); });
    } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`; }
  };
  rd.readAsArrayBuffer(file);
}

/* ---------------------------------------------------------------------------
   6. UNIVERSE WAJIB PAJAK GABUNGAN (master WP ∪ SPOPD ∪ transaksi) DAN
   AGREGASI FUNNEL ALAT BERAT: Dilaporkan (SPOPD) -> Ditetapkan -> Dibayar
   --------------------------------------------------------------------------- */
function V_spopdRows() { return Object.values(V_SPOPD.tx); }
/* varian record TX (dari modul realisasi) yang sudah dilabeli ulang dengan
   kunci longgar -- supaya nyambung ke V_WPAP/V_WPAB/V_SPOPD meski ejaan
   "PT." vs "PT" beda tipis antar file sumber. */
function V_pabRowsWP() { return V_pabRows().map(r => ({ ...r, wpkey: V_resolveKey(r.perusahaanAsli) })); }
function V_apxRowsWP() { return V_apxRows().map(r => ({ ...r, wpkey: V_resolveKey(r.perusahaanAsli) })); }

function V_abUniverse() {
  const set = new Set();
  Object.keys(V_WPAB.m).forEach(k => set.add(k));
  V_spopdRows().forEach(r => set.add(r.perusahaan));
  V_pabRowsWP().forEach(r => set.add(r.wpkey));
  return set;
}
function V_apUniverse() {
  const set = new Set();
  Object.keys(V_WPAP.m).forEach(k => set.add(k));
  V_apxRowsWP().forEach(r => set.add(r.wpkey));
  return set;
}
function V_tambahHariKalender(y, m, d, n) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}
/* Aturan PAB: kepatuhan BAYAR = lunas paling lambat 30 hari KALENDER setelah
   Tanggal Penetapan SKPD (beda dari AP yang pakai hari kerja -- PAB memang
   belum ada rujukan hari kerja, jadi dipakai hari kalender sesuai arahan). */
function V_abKepatuhanBayarRow(r) {
  if (!(r.pokok > 0)) return null; /* belum ditetapkan -> tidak relevan dinilai */
  const tetap = V_iso2ymd(r.tgl_tetap); if (!tetap) return null;
  const due = V_tambahHariKalender(tetap.y, tetap.m, tetap.d, 30);
  const sudahLunas = r.jumlah >= r.pokok;
  const terima = V_iso2ymd(r.tgl_terima);
  const tepat = sudahLunas && terima ? (V_cmpTgl(terima, due) <= 0) : false;
  return { tepat, lunas: sudahLunas, due };
}

function V_namaTampil(key, sumberM) {
  if (sumberM && sumberM[key]) return sumberM[key].perusahaan;
  if (byName[key]) return byName[key].n;
  return key;
}

/* funnel + identitas 1 perusahaan alat berat */
function V_abProfil(key, tahun) {
  const wp = V_WPAB.m[key] || null;
  const spopdRows = V_spopdRows().filter(r => r.perusahaan === key);
  const pabRowsAllRaw = V_pabRowsWP().filter(r => r.wpkey === key);
  const pabRows = pabRowsAllRaw.filter(r => !tahun || r.tahun === tahun);
  const pabRowsAll = pabRowsAllRaw;
  const c = byName[normName((wp && wp.perusahaan) || (pabRowsAll[0] && pabRowsAll[0].perusahaanAsli) || key)];
  const potensi = c ? (c.ab || 0) : 0;
  const unitSpopd = new Set(spopdRows.map(r => r.no_registrasi));
  const unitDitetapkan = new Set(pabRowsAll.filter(r => r.pokok > 0).map(r => r.no_registrasi));
  const unitDibayar = new Set(pabRowsAll.filter(r => r.jumlah >= r.pokok && r.pokok > 0).map(r => r.no_registrasi));
  const pabSpopdTotal = spopdRows.reduce((s, r) => s + r.pab_spopd, 0);
  const ditetapkanTotal = pabRows.reduce((s, r) => s + r.pokok, 0);
  const dibayarTotal = pabRows.reduce((s, r) => s + r.jumlah, 0);
  const kepLapor = unitSpopd.size ? Math.round(Array.from(unitSpopd).filter(u => unitDitetapkan.has(u)).length / unitSpopd.size * 100) : null;
  const barisDinilaiBayar = pabRowsAll.filter(r => r.pokok > 0).map(r => V_abKepatuhanBayarRow(r)).filter(x => x);
  const kepBayar = barisDinilaiBayar.length ? Math.round(barisDinilaiBayar.filter(x => x.tepat).length / barisDinilaiBayar.length * 100) : null;
  const nBayarTelat = barisDinilaiBayar.filter(x => !x.tepat).length;
  return {
    nama: V_namaKanonik(key) || (wp && wp.perusahaan) || (spopdRows[0] && spopdRows[0].perusahaanAsli) || (pabRowsAll[0] && pabRowsAll[0].perusahaanAsli) || key,
    alamat: (wp && wp.alamat && wp.alamat[0]) || (spopdRows[0] && spopdRows[0].alamat) || (pabRowsAll[0] && pabRowsAll[0].alamat) || '',
    kontak: wp ? wp.kontak : [], terdaftar: wp ? wp.terdaftar : null,
    potensi, unitSpopd: unitSpopd.size, unitDitetapkan: unitDitetapkan.size, unitDibayar: unitDibayar.size,
    pabSpopdTotal, ditetapkanTotal, dibayarTotal, kepLapor, kepBayar, nBayarTelat,
    spopdRows, pabRows: pabRowsAll
  };
}
/* identitas + kepatuhan 1 perusahaan air permukaan */
function V_apProfil(key, tahun) {
  const wp = V_WPAP.m[key] || null;
  const rowsAll = V_apxRowsWP().filter(r => r.wpkey === key);
  const rows = tahun ? rowsAll.filter(r => r.tahun === tahun) : rowsAll;
  const kep = V_apRasioKepatuhan(rowsAll);
  const bulanCount = new Set(rowsAll.map(r => r.tahun + '-' + r.bulan)).size;
  const rataRata = bulanCount ? rowsAll.reduce((s, r) => s + r.volume, 0) / bulanCount : 0;
  return {
    nama: V_namaKanonik(key) || (wp && wp.perusahaan) || (rowsAll[0] && rowsAll[0].perusahaanAsli) || key,
    alamat: (rowsAll[0] && rowsAll[0].alamat) || '', metode: (wp && wp.metode) || (rowsAll[0] && rowsAll[0].alat_ukur) || '-',
    kontak: wp ? wp.kontak : [], rataRataBulanan: rataRata, kepLapor: kep.lapor, kepBayar: kep.bayar,
    nLaporTelat: kep.nLaporTelat, nBayarTelat: kep.nBayarTelat, rows, rowsAll
  };
}
