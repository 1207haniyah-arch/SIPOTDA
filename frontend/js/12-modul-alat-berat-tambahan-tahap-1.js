/* ============================================================================
   MODUL ALAT BERAT -- TAMBAHAN TAHAP 1
   ----------------------------------------------------------------------------
   Pola sama persis dengan Air Permukaan: override (bukan hapus/ubah) fungsi
   yang sudah ada di berkas ini. Isi tambahan:
   1. Sinkron LIVE ke Supabase (V_WPAB / V_PAB / V_SPOPD / V_VERIF_AB /
      V_PENETAP baru).
   2. Fitur baru "Penetapan Alat Berat" -- import terpisah + tabel rincian,
      status "Menunggu NJAB" / "Sudah ditetapkan" berdasar NJAB.
   3. Merk/Type & Tahun ditambahkan ke Rincian Realisasi Pembayaran.
   4. Search + sort A-Z pada Daftar WP & Daftar Potensi Subjek Pajak.
   5. Daftar Calon Objek Pajak Alat Berat (hasil verifikasi "Ya" yang belum
      punya SPOPD/realisasi sama sekali).
   6. Aksi Verifikasi -- form Jumlah Unit + Status (Milik Sendiri/Sewa)
      dengan tombol "+ Tambah" utk beberapa alat berat sekaligus.
   7. Kartu "Objek Pajak Terdaftar" (KB/AB/Air) di rincian Database
      Perusahaan/Potensi Perusahaan.
   (Jumlah Dilaporkan/SPOPD sudah dihitung per Nomor Registrasi di kode
   asli -- tidak perlu diubah.)
   ============================================================================ */

/* ---------------------------------------------------------------------------
   2a. STORE BARU -- PENETAPAN ALAT BERAT (1 baris = 1 unit, kunci No
       Registrasi). Terpisah dari SPOPD (pendaftaran mandiri) dan dari
       Realisasi PAB (pembayaran), supaya bisa diimpor begitu SKPD terbit
       walau data lain belum lengkap.
   --------------------------------------------------------------------------- */
const V_PENETAPKEY = 'sipotda_penetapan_ab_v1';
let V_PENETAP = (function () { try { return JSON.parse(localStorage.getItem(V_PENETAPKEY)) || { tx: {}, riwayat: [] }; } catch (e) { return { tx: {}, riwayat: [] }; } })();
function V_penetapRows() { return Object.values(V_PENETAP.tx); }
function V_penetapRowsWP() { return V_penetapRows().map(r => ({ ...r, wpkey: r.perusahaan_key || (r.perusahaan_asli ? V_resolveKey(r.perusahaan_asli) : '') })); }
function V_cocokkanUnitPerusahaan(reg) {
  const s = V_spopdRows().find(r => r.no_registrasi === reg);
  if (s) return s.perusahaan;
  const p = V_pabRowsWP().find(r => r.no_registrasi === reg);
  if (p) return p.wpkey;
  return '';
}
function V_penetapStatus(njab) { return (njab && njab > 0) ? 'Sudah ditetapkan' : 'Menunggu NJAB'; }

/* ---------------------------------------------------------------------------
   1. SINKRON LIVE KE SUPABASE -- reuse V_apRPC/V_potong dari patch AP.
   --------------------------------------------------------------------------- */
let V_AB_LIVE = false;

async function V_muatABLive() {
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return false;
  const data = await V_apRPC('ab_muat_semua', {});
  if (!data) return false;
  try {
    V_ALIAS.alias = { ...(V_ALIAS.alias || {}), ...(data.alias || {}) };
    V_ALIAS.nama = { ...(V_ALIAS.nama || {}), ...(data.namaKanonik || {}) };
    Object.keys(data.wp || {}).forEach(k => {
      const srv = data.wp[k] || {};
      V_WPAB.m[k] = {
        ...(V_WPAB.m[k] || {}), ...srv,
        kontak: (srv.kontak && srv.kontak.length ? srv.kontak : (V_WPAB.m[k] && V_WPAB.m[k].kontak) || []),
        alamat: (srv.alamat && srv.alamat.length ? srv.alamat : (V_WPAB.m[k] && V_WPAB.m[k].alamat) || [])
      };
    });
    (data.spopd || []).forEach(r => { const key = r.id || (r.no_registrasi + '|' + r.src_sheet); V_SPOPD.tx[key] = { ...(V_SPOPD.tx[key] || {}), ...r }; });
    (data.realisasi || []).forEach(r => { const key = r.id || ((r.no_registrasi || r.perusahaan) + '|' + r.tgl_terima + '|' + r.pokok); V_PAB.tx[key] = { ...(V_PAB.tx[key] || {}), ...r }; });
    (data.penetapan || []).forEach(r => { if (r.no_registrasi) V_PENETAP.tx[r.no_registrasi] = { ...(V_PENETAP.tx[r.no_registrasi] || {}), ...r }; });
    Object.keys(data.verifNegatif || {}).forEach(k => { V_VERIF_AB.neg[k] = { ...(V_VERIF_AB.neg[k] || {}), ...data.verifNegatif[k] }; });
    V_AB_LIVE = true;
    try { localStorage.setItem(V_WPABKEY, JSON.stringify(V_WPAB)); } catch (e) {}
    try { localStorage.setItem(V_PABKEY, JSON.stringify(V_PAB)); } catch (e) {}
    try { localStorage.setItem(V_SPOPDKEY, JSON.stringify(V_SPOPD)); } catch (e) {}
    try { localStorage.setItem(V_PENETAPKEY, JSON.stringify(V_PENETAP)); } catch (e) {}
    try { localStorage.setItem(V_VERIFABKEY, JSON.stringify(V_VERIF_AB)); } catch (e) {}
    try { localStorage.setItem(V_ALIASKEY, JSON.stringify(V_ALIAS)); } catch (e) {}
    if (typeof renderABDash === 'function') renderABDash();
    if (typeof renderABList === 'function') renderABList();
    return true;
  } catch (e) { console.error('gagal gabungkan data Alat Berat live', e); return false; }
}
/* v3-fix: sama seperti AP -- tidak lagi otomatis dipanggil saat startup,
   supaya tidak menambah beban ke koneksi Supabase saat Dashboard Kendaraan
   Bermotor sedang memuat datanya sendiri. Dipanggil lazy saat tab Alat
   Berat dibuka (lihat pemicu di akhir berkas). */

async function V_pushWPABLive() {
  const rows = Object.keys(V_WPAB.m).map(k => ({ kunci: k, ...V_WPAB.m[k] }));
  if (!rows.length) return;
  for (const c of V_potong(rows, 200)) await V_apRPC('ab_simpan_wp_batch', { p_rows: c });
}
async function V_pushSPOPDLive() {
  const rows = Object.values(V_SPOPD.tx);
  if (!rows.length) return;
  for (const c of V_potong(rows, 300)) {
    const payload = c.map(r => ({ ...r, id: r.no_registrasi + '|' + r.src_sheet, perusahaanAsli: r.perusahaanAsli }));
    await V_apRPC('ab_simpan_spopd_batch', { p_rows: payload });
  }
}
async function V_pushPABLive() {
  const rows = Object.values(V_PAB.tx);
  if (!rows.length) return;
  for (const c of V_potong(rows, 300)) {
    const payload = c.map(r => ({ ...r, id: r.id || ((r.no_registrasi || r.perusahaan) + '|' + r.tgl_terima + '|' + r.pokok), perusahaan_key: V_resolveKey(r.perusahaanAsli) }));
    await V_apRPC('ab_simpan_realisasi_batch', { p_rows: payload });
  }
}
async function V_pushPenetapLive() {
  const rows = Object.values(V_PENETAP.tx);
  if (!rows.length) return;
  for (const c of V_potong(rows, 300)) await V_apRPC('ab_simpan_penetapan_batch', { p_rows: c });
}
async function V_pushVerifABLive() {
  const rows = Object.keys(V_VERIF_AB.neg).map(k => ({ kunci: k, ...V_VERIF_AB.neg[k] }));
  if (!rows.length) return;
  await V_apRPC('ab_simpan_verif_negatif_batch', { p_rows: rows });
}

function V_saveWPAB() { try { localStorage.setItem(V_WPABKEY, JSON.stringify(V_WPAB)); } catch (e) {} V_pushWPABLive(); }
function V_saveSPOPD() { try { localStorage.setItem(V_SPOPDKEY, JSON.stringify(V_SPOPD)); } catch (e) {} V_pushSPOPDLive(); }
function V_savePAB() { try { localStorage.setItem(V_PABKEY, JSON.stringify(V_PAB)); } catch (e) {} V_pushPABLive(); }
function V_saveVerifAB() { try { localStorage.setItem(V_VERIFABKEY, JSON.stringify(V_VERIF_AB)); } catch (e) {} V_pushVerifABLive(); }
function V_savePenetap() { try { localStorage.setItem(V_PENETAPKEY, JSON.stringify(V_PENETAP)); } catch (e) {} V_pushPenetapLive(); }

/* ---------------------------------------------------------------------------
   2b. IMPORTER -- PENETAPAN ALAT BERAT. Kolom minimal: No Registrasi, NJAB.
       Opsional: Nama Perusahaan, Tanggal SKPD, Jenis, Merk/Type, Tahun.
       Kalau kolom Nama Perusahaan tidak ada di file, dicocokkan otomatis
       lewat No Registrasi ke data SPOPD/Realisasi yang sudah ada.
   --------------------------------------------------------------------------- */
function V_importPenetapanAB(file) {
  const out = document.getElementById('ab_penetap_hasil');
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      let totalBaris = 0, valid = 0, ditolak = 0, sheetDipakai = [];
      wb.SheetNames.forEach(sn => {
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
        if (!raw.length) return;
        let hi = V_cariBarisHeader(raw, ['no registrasi', 'njab']);
        if (hi < 0) hi = V_cariBarisHeader(raw, ['nomor registrasi', 'njab']);
        if (hi < 0) return;
        sheetDipakai.push(sn);
        const headerRow = raw[hi].map(h => String(h || '').trim());
        const col = V_buatColMatcher(headerRow);
        const creg = col('no registrasi', 'nomor registrasi'),
          cnama = col('nama perusahaan', 'nama pemilik', 'wajib pajak'),
          ctgl = col('tanggal skpd', 'tanggal penetapan', 'tgl skpd'),
          cjenis = col('jenis'),
          cmerek = col('merk/type', 'merk', 'merek'),
          ctype = col('type'),
          cthn = col('tahun'),
          cnjab = col('njab');
        if (creg < 0 || cnjab < 0) return;
        for (let r = hi + 1; r < raw.length; r++) {
          const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
          totalBaris++;
          const reg = String(row[creg] || '').trim();
          if (!reg || (typeof V_regAneh === 'function' && V_regAneh(reg))) { ditolak++; continue; }
          const tgl = ctgl >= 0 ? V_parseTglFleks(row[ctgl]) : null;
          const namaKolom = cnama >= 0 ? V_namaBersih(String(row[cnama] || '').trim()) : '';
          const perusahaanKey = namaKolom ? V_resolveKey(namaKolom) : V_cocokkanUnitPerusahaan(reg);
          const merekType = [cmerek >= 0 ? String(row[cmerek] || '').trim() : '', ctype >= 0 ? String(row[ctype] || '').trim() : ''].filter(Boolean).join(' / ');
          const rec = {
            no_registrasi: reg,
            perusahaan_key: perusahaanKey || '',
            perusahaan_asli: namaKolom || (perusahaanKey ? (V_namaKanonik(perusahaanKey) || perusahaanKey) : ''),
            tgl_skpd: tgl ? `${tgl.y}-${String(tgl.m).padStart(2, '0')}-${String(tgl.d).padStart(2, '0')}` : '',
            jenis: cjenis >= 0 ? String(row[cjenis] || '').trim() : '',
            merk_type: merekType,
            tahun: cthn >= 0 ? V_num(row[cthn]) : 0,
            njab: cnjab >= 0 ? V_num(row[cnjab]) : 0,
            src_sheet: sn, src_file: file.name
          };
          V_PENETAP.tx[reg] = rec;
          valid++;
        }
      });
      V_PENETAP.riwayat.push({ ts: todayStr(), file: file.name, sheet: sheetDipakai.join(', ') || '-', n: totalBaris, valid, tolak: ditolak });
      V_savePenetap();
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${file.name}</b>
        <span class="sv">${sheetDipakai.length} sheet terbaca (${sheetDipakai.join(', ') || '-'})</span>
        <span class="sv" style="color:var(--green)">${V_fmt(valid)} unit tersimpan</span>
        ${ditolak ? `<span class="sv" style="color:var(--red)">${V_fmt(ditolak)} baris dilewati (No Registrasi kosong atau bukan nomor registrasi)</span>` : ''}</div>
        <div class="notebox" style="margin-top:10px">Dicocokkan ke perusahaan lewat No Registrasi (data SPOPD/Realisasi yang sudah ada) atau kolom Nama Perusahaan kalau tersedia di file. No Registrasi yang sama akan MENIMPA data lama -- aman diimpor ulang.</div>`;
      if (typeof renderABDash === 'function') renderABDash();
      if (typeof renderABList === 'function') renderABList();
    } catch (err) {
      out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`;
    }
  };
  rd.readAsArrayBuffer(file);
}
