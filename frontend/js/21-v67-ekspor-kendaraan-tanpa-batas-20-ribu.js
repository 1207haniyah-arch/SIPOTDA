window.SIPOTDA_VERSI = "v67";
/* =====================================================================
   v67 -- EKSPOR KENDARAAN TANPA BATAS 20 RIBU BARIS
   ---------------------------------------------------------------------
   Sebelumnya tiga ekspor berhenti di 20.000 baris tanpa peringatan:
     - Daftar Kendaraan   (hanya baris yang sudah dimuat, maks. 20.000, CSV)
     - Tunggakan per kecamatan  (satu panggilan p_limit 20.000)
     - BBN1 belum bayar per kecamatan (satu panggilan p_limit 20.000)
   Sekarang ketiganya mengambil SEMUA baris halaman demi halaman sampai
   habis, dengan ulang otomatis bila sambungan putus sesaat.

   Pemecahan berkas: satu workbook .xlsx yang terlalu besar bisa mematikan
   tab browser (diukur: 200 rb baris ~0,9 GB, 400 rb ~1,6 GB memori). Karena
   itu satu sheet dibatasi V_SHEET_MAKS baris dan satu berkas V_BERKAS_MAKS
   baris; kalau lebih, hasilnya otomatis dipecah jadi beberapa berkas
   "..._bagian-1-dari-N.xlsx" (kecamatan tidak dipotong di tengah bila muat).
   Angka batas di bawah boleh diubah bila komputer petugas lebih kuat.
   ===================================================================== */
var V_SHEET_MAKS = 50000;      /* baris per sheet */
var V_BERKAS_MAKS = 200000;    /* baris per berkas .xlsx */

function V_namaSheet(nama, dipakai) {
  let n = String(nama || 'Data').replace(/[\[\]:*?\/\\]/g, '-').trim().slice(0, 31) || 'Data';
  let asli = n, i = 2;
  while (dipakai.has(n.toLowerCase())) { const sfx = ' ' + (i++); n = asli.slice(0, 31 - sfx.length) + sfx; }
  dipakai.add(n.toLowerCase());
  return n;
}

/* Ambil SEMUA baris sebuah RPC yang punya p_limit/p_offset. Kembali: array baris, atau null bila gagal
   (pesan sudah ditampilkan). Baris TIDAK dibuang walau kuncinya kembar; kunci yang muncul di dua halaman
   berbeda hanya ditandai (tanda urutan RPC tidak stabil), lalu diberitahukan di akhir. */
async function V_ambilSemuaHalaman(namaRpc, argsDasar, btn, opsi) {
  opsi = opsi || {};
  const PER = opsi.perHalaman || 20000, kunci = opsi.kunci || 'no_polisi';
  const fmt = (typeof V_fmt === 'function') ? V_fmt : String;
  const semua = [], lihat = new Map();
  let offset = 0, halamanKe = 0, lintasHalaman = 0;
  while (true) {
    let halaman = null, galat = null;
    for (let p = 1; p <= 3; p++) {
      try {
        const res = await fetch(V_sbUrl('/rest/v1/rpc/' + namaRpc), {
          method: 'POST', headers: V_sbHead(),
          body: JSON.stringify(Object.assign({}, argsDasar || {}, { p_limit: PER, p_offset: offset }))
        });
        if (!res.ok) {
          const t = (await res.text()).slice(0, 300);
          if (res.status === 404) { alert(opsi.pesan404 || ('Fungsi ' + namaRpc + '() belum ada di database.')); return null; }
          const e = new Error('HTTP ' + res.status + ' — ' + t); e.tetap = (res.status >= 400 && res.status < 500); throw e;
        }
        halaman = await res.json(); galat = null; break;
      } catch (e) {
        galat = e;
        if (e.tetap) break;
        if (p < 3) { if (btn) btn.textContent = '...ulang(' + p + ')'; await new Promise(r => setTimeout(r, 1500 * p)); }
      }
    }
    if (galat) {
      alert('Gagal mengambil data (' + namaRpc + ', mulai baris ke-' + fmt(offset) + '): ' + (galat.message || galat) +
            '\n\nBaru ' + fmt(semua.length) + ' baris terkumpul, dan ekspor DIBATALKAN supaya tidak ada berkas yang tampak lengkap padahal terpotong. Coba lagi, atau persempit filter.');
      return null;
    }
    if (!Array.isArray(halaman) || !halaman.length) break;
    halamanKe++;
    for (const r of halaman) {
      const k = r[kunci];
      if (k !== undefined && k !== null) { const h = lihat.get(k); if (h === undefined) lihat.set(k, halamanKe); else if (h !== halamanKe) lintasHalaman++; }
      semua.push(r);
    }
    if (btn) btn.textContent = '...(' + fmt(semua.length) + ')';
    if (halaman.length < PER) break;                 /* halaman terakhir */
    offset += halaman.length;
  }
  if (lintasHalaman) {
    alert('Peringatan: ' + fmt(lintasHalaman) + ' baris memakai ' + kunci + ' yang sudah muncul di halaman lain. Itu bisa berarti urutan hasil fungsi ' + namaRpc + '() tidak stabil antar halaman, sehingga sebagian baris bisa dobel dan sebagian lain terlewat.\n\nPeriksa ORDER BY pada fungsi tersebut (harus urut tetap, mis. no_polisi) sebelum memakai berkas ini.');
  }
  return semua;
}

/* tulis data (array objek) ke wb sebagai satu atau beberapa sheet (maks V_SHEET_MAKS baris per sheet) */
function V_sheetTerbagi(wb, data, nama, lebar, kolomAngka) {
  const n = Math.max(1, Math.ceil(data.length / V_SHEET_MAKS)), dipakai = new Set(wb.SheetNames.map(s => s.toLowerCase()));
  for (let s = 0; s < n; s++) {
    const potong = n > 1 ? data.slice(s * V_SHEET_MAKS, (s + 1) * V_SHEET_MAKS) : data;
    const ws = XLSX.utils.json_to_sheet(potong);
    ws['!cols'] = lebar;
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = 1; R <= range.e.r; R++) (kolomAngka || []).forEach(col => { const c = ws[col + (R + 1)]; if (c) c.z = '#,##0'; });
    XLSX.utils.book_append_sheet(wb, ws, V_namaSheet(n > 1 ? String(nama).slice(0, 26) + ' ' + (s + 1) : nama, dipakai));
  }
}

/* kelompokkan [[nama, baris[]], ...] menjadi paket berkas, tiap paket <= maks baris */
function V_paketBerkas(grup, maks) {
  const paket = []; let cur = { items: [], total: 0 };
  const tutup = () => { if (cur.items.length) paket.push(cur); cur = { items: [], total: 0 }; };
  for (const [nama, rows] of grup) {
    if (rows.length > maks) {
      tutup();
      for (let i = 0; i < rows.length; i += maks) paket.push({ items: [[nama + ' bag.' + (Math.floor(i / maks) + 1), rows.slice(i, i + maks)]], total: Math.min(maks, rows.length - i) });
      continue;
    }
    if (cur.total + rows.length > maks) tutup();
    cur.items.push([nama, rows]); cur.total += rows.length;
  }
  tutup();
  return paket;
}

/* tulis grup ke satu atau beberapa berkas .xlsx. buatSheet(rows) -> worksheet. Kembali: daftar nama berkas */
async function V_tulisBerkasBanyak(grup, namaFile, buatSheet, opsi) {
  opsi = opsi || {};
  const paket = V_paketBerkas(grup, V_BERKAS_MAKS), n = paket.length, nama = [];
  for (let i = 0; i < n; i++) {
    if (opsi.btn) opsi.btn.textContent = n > 1 ? ('menulis ' + (i + 1) + '/' + n + '…') : 'menulis…';
    await new Promise(r => setTimeout(r, 30));
    let wb = XLSX.utils.book_new();
    const dipakai = new Set();
    for (const [kec, rows] of paket[i].items) {
      const bagian = Math.max(1, Math.ceil(rows.length / V_SHEET_MAKS));
      for (let s = 0; s < bagian; s++) {
        const potong = bagian > 1 ? rows.slice(s * V_SHEET_MAKS, (s + 1) * V_SHEET_MAKS) : rows;
        XLSX.utils.book_append_sheet(wb, buatSheet(potong), V_namaSheet(bagian > 1 ? String(kec).slice(0, 26) + ' ' + (s + 1) : kec, dipakai));
      }
    }
    const fn = n > 1 ? (namaFile + '_bagian-' + (i + 1) + '-dari-' + n + '.xlsx') : (namaFile + '.xlsx');
    XLSX.writeFile(wb, fn); nama.push(fn);
    wb = null;
    if (i < n - 1) await new Promise(r => setTimeout(r, 900));   /* jeda: beri browser waktu melepas memori dan mengunduh */
  }
  return nama;
}

/* ---------- Daftar Kendaraan: SEMUA baris sesuai filter aktif ---------- */
const V_EKSPOR_KEND_HEAD = ['No. Polisi', 'Pemilik', 'Golongan', 'Alamat', 'Kecamatan', 'Kelurahan', 'Jenis',
  'Merek', 'Model', 'Warna TNKB', 'Bahan Bakar', 'Jatuh Tempo', 'Status', 'Aktif', 'PKB Pokok', 'Denda', 'Total'];
async function V_exportKendaraanSemua(_lokal) {
  if (!V_srvAktif()) return _lokal();
  const btn = document.getElementById('vf_xls');
  const teksAsli = btn ? btn.textContent : '';
  if (btn) btn.disabled = true;
  const fmt = (typeof V_fmt === 'function') ? V_fmt : String;
  try {
    const PER = 5000, MAKS_HALAMAN = 2000;     /* 2000 x 5000 = 10 juta baris, hanya pengaman dari loop tak berujung */
    const grup = new Map(), lihat = new Map();
    let total = 0, offset = 0, halamanKe = 0, lintasHalaman = 0, galat = null;
    while (halamanKe < MAKS_HALAMAN) {
      let data = null; galat = null;
      for (let p = 1; p <= 3; p++) {
        try {
          const res = await fetch(V_sbUrl('/rest/v1/rpc/daftar_kendaraan'), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(V_srvArgs(PER, offset)) });
          if (!res.ok) { const e = new Error('HTTP ' + res.status + ' — ' + (await res.text()).slice(0, 160)); e.tetap = (res.status >= 400 && res.status < 500); throw e; }
          data = await res.json(); galat = null; break;
        } catch (e) {
          galat = e; if (e.tetap) break;
          if (p < 3) { if (btn) btn.textContent = '...ulang(' + p + ')'; await new Promise(r => setTimeout(r, 1500 * p)); }
        }
      }
      if (galat) break;
      if (!Array.isArray(data) || !data.length) break;        /* berhenti hanya saat halaman kosong: total_baris dari RPC bisa dibatasi 5000 */
      halamanKe++;
      data.forEach((o, i) => {
        const r = V_srvRow(o, offset + i);
        if (V_f.own && r.own !== V_f.own) return;             /* filter kepemilikan hanya di sisi klien, sama seperti tabel */
        if (r.nopol) { const h = lihat.get(r.nopol); if (h === undefined) lihat.set(r.nopol, halamanKe); else if (h !== halamanKe) lintasHalaman++; }
        const kec = r.kec || 'Tidak diketahui';
        if (!grup.has(kec)) grup.set(kec, []);
        grup.get(kec).push([r.nopol, r.nama, r.own, r.alamat, r.kec, r.kel, r.jen, r.merek, r.model, r.plat, r.bbm, r.jt || '',
          (V_PITALAB[r.bk] || V_BKLAB[r.bk] || ['-'])[0], V_srvIsAktif(r) ? 'Aktif' : 'Tidak aktif', r.pokok, r.denda, r.pokok + r.denda]);
        total++;
      });
      offset += data.length;
      if (btn) btn.textContent = '...(' + fmt(total) + ')';
    }
    let sebagian = false;
    if (galat) {
      if (!total || !confirm('Gagal mengambil data setelah 3x coba (mulai baris ke-' + fmt(offset) + '): ' + (galat.message || galat) +
          '\n\nBaru ' + fmt(total) + ' baris terkumpul. Unduh yang sudah terkumpul saja? (nama berkas diberi tanda SEBAGIAN)')) {
        if (total) alert('Ekspor dibatalkan.');
        return;
      }
      sebagian = true;
    }
    if (!total) { alert('Tidak ada kendaraan yang cocok dengan filter saat ini.'); return; }

    const namaFile = 'sipotda_kendaraan_' + new Date().toISOString().slice(0, 10) + (sebagian ? '_SEBAGIAN' : '');
    const lebar = [{ wch: 12 }, { wch: 24 }, { wch: 10 }, { wch: 30 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];
    const berkas = await V_tulisBerkasBanyak(Array.from(grup), namaFile, potong => {
      const ws = XLSX.utils.aoa_to_sheet([V_EKSPOR_KEND_HEAD].concat(potong));
      ws['!cols'] = lebar;
      for (let R = 2; R <= potong.length + 1; R++) ['O', 'P', 'Q'].forEach(col => { const c = ws[col + R]; if (c) c.z = '#,##0'; });
      return ws;
    }, { btn });

    const totalLayar = (V_SRV.rk && V_SRV.rk.n !== undefined) ? +V_SRV.rk.n : null;
    let cek = '';
    if (!V_f.own && totalLayar !== null) cek = (total === totalLayar)
      ? '\n✓ Jumlahnya sama dengan ringkasan di layar (' + fmt(totalLayar) + ').'
      : '\n⚠️ Ringkasan di layar menyebut ' + fmt(totalLayar) + ' kendaraan, sedangkan yang terekspor ' + fmt(total) + '. Periksa sebelum dipakai.';
    alert((sebagian ? 'SEBAGIAN: ' : 'Selesai: ') + fmt(total) + ' baris (sesuai filter aktif) ditulis ke ' + berkas.length + ' berkas' +
      (berkas.length > 1 ? ', dipecah otomatis agar tidak melebihi kemampuan browser:\n' + berkas.join('\n') : ':\n' + berkas[0]) + cek +
      (lintasHalaman ? '\n⚠️ ' + fmt(lintasHalaman) + ' nopol muncul di lebih dari satu halaman; periksa ORDER BY fungsi daftar_kendaraan().' : ''));
  } catch (err) {
    alert('Error: ' + (err.message || err));
  } finally {
    if (btn) { btn.textContent = teksAsli; btn.disabled = false; }
  }
}
