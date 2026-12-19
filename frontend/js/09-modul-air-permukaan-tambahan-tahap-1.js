/* ============================================================================
   MODUL AIR PERMUKAAN -- TAMBAHAN TAHAP 1
   ----------------------------------------------------------------------------
   Blok ini MENIMPA (override) sebagian fungsi Air Permukaan yang dideklarasikan
   sebelumnya di berkas ini -- pola yang sama yang sudah dipakai di modul lain
   (lihat komentar "MODUL SUMBER DATA SUPABASE" di atas). Kode asli TIDAK
   dihapus/diubah -- fungsi lama tetap ada, cuma tidak lagi dipanggil karena
   deklarasi function di JS memakai binding terakhir untuk nama yang sama.

   Isi tambahan:
   1. Sinkron LIVE ke Supabase utk V_WPAP / V_APX / V_VERIF_AP / V_ALIAS
      (localStorage tetap dipakai sbg cache/offline fallback, BUKAN lagi
      sumber utama -- sumber utama adalah Supabase begitu tersambung).
   2. Field "Jenis Usaha" pada identitas WP Air Permukaan (ambil dari
      Database Potensi Perusahaan dan/atau hasil impor realisasi).
   3. Histori pemakaian bulanan yang mulai dihitung dari Desember 2025.
   4. Search + sort A-Z pada Daftar WP dan Daftar Potensi Subjek Pajak.
   5. Daftar Calon Objek Pajak Air Permukaan (hasil verifikasi lapangan
      "Ya" tapi belum ada realisasi/SKPD -- otomatis keluar dari daftar
      ini begitu realisasi pertamanya diimpor).
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1. SINKRON LIVE KE SUPABASE
   --------------------------------------------------------------------------- */
let V_AP_LIVE = false;

async function V_apRPC(nama, badan) {
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return null;
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), {
      method: 'POST', headers: V_sbHead(), body: JSON.stringify(badan || {})
    });
    if (!res.ok) { console.error(nama, 'gagal:', await res.text().catch(() => '')); return null; }
    return await res.json().catch(() => true);
  } catch (e) { console.error(nama, 'error', e); return null; }
}

function V_potong(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }

/* muat semua data AP dari Supabase & gabungkan -- SERVER menang atas cache
   lokal untuk kunci yang sama, supaya perubahan dari perangkat lain selalu
   ketimpa ke sini begitu dibuka lagi. Entri yang HANYA ada secara lokal
   (belum sempat sinkron, mis. sedang offline) tetap dipertahankan. */
async function V_muatAPLive() {
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return false;
  const data = await V_apRPC('ap_muat_semua', {});
  if (!data) return false;
  try {
    V_ALIAS.alias = { ...(V_ALIAS.alias || {}), ...(data.alias || {}) };
    V_ALIAS.nama = { ...(V_ALIAS.nama || {}), ...(data.namaKanonik || {}) };
    Object.keys(data.wp || {}).forEach(k => {
      const srv = data.wp[k] || {};
      V_WPAP.m[k] = { ...(V_WPAP.m[k] || {}), ...srv, kontak: (srv.kontak && srv.kontak.length ? srv.kontak : (V_WPAP.m[k] && V_WPAP.m[k].kontak) || []) };
    });
    (data.realisasi || []).forEach(r => {
      const key = r.id || (normName(r.perusahaanAsli) + '|' + r.tgl_terima + '|' + r.pokok + '|' + r.npa);
      V_APX.tx[key] = { ...(V_APX.tx[key] || {}), ...r };
    });
    Object.keys(data.verifNegatif || {}).forEach(k => { V_VERIF_AP.neg[k] = { ...(V_VERIF_AP.neg[k] || {}), ...data.verifNegatif[k] }; });
    V_AP_LIVE = true;
    try { localStorage.setItem(V_ALIASKEY, JSON.stringify(V_ALIAS)); } catch (e) {}
    try { localStorage.setItem(V_WPAPKEY, JSON.stringify(V_WPAP)); } catch (e) {}
    try { localStorage.setItem(V_APXKEY, JSON.stringify(V_APX)); } catch (e) {}
    try { localStorage.setItem(V_VERIFAPKEY, JSON.stringify(V_VERIF_AP)); } catch (e) {}
    if (typeof renderAPDash === 'function') renderAPDash();
    if (typeof renderAPList === 'function') renderAPList();
    return true;
  } catch (e) { console.error('gagal gabungkan data AP live', e); return false; }
}
/* v3-fix: TIDAK lagi dipanggil otomatis 80ms setelah halaman dibuka --
   itu menambah beban ke koneksi Supabase yang sedang dipakai berat oleh
   Dashboard Kendaraan Bermotor (banyak RPC paralel), sehingga banner
   "memuat data live" kendaraan jadi lama muncul. Sekarang V_muatAPLive()
   baru dipanggil saat pengguna benar-benar membuka tab Air Permukaan
   (lihat pemicu lazy di akhir berkas). */

/* dorong SEMUA record WP AP saat ini ke Supabase (dataset kecil -- puluhan
   s/d ratusan perusahaan -- aman dikirim sekaligus lewat 1 RPC batch). */
async function V_pushWPAPLive() {
  const rows = Object.keys(V_WPAP.m).map(k => ({ kunci: k, ...V_WPAP.m[k] }));
  if (!rows.length) return;
  for (const chunk of V_potong(rows, 200)) await V_apRPC('ap_simpan_wp_batch', { p_rows: chunk });
}
async function V_pushVerifAPLive() {
  const rows = Object.keys(V_VERIF_AP.neg).map(k => ({ kunci: k, ...V_VERIF_AP.neg[k] }));
  if (!rows.length) return;
  await V_apRPC('ap_simpan_verif_negatif_batch', { p_rows: rows });
}
/* dorong seluruh baris realisasi -- dipanggil setelah impor / hapus data.
   Di-chunk 300 baris/permintaan supaya tidak membuat browser/])request hang
   pada impor besar. */
async function V_pushAPXLive() {
  const rows = V_apxRows();
  if (!rows.length) return;
  for (const chunk of V_potong(rows, 300)) {
    const payload = chunk.map(r => {
      const id = r.id || (normName(r.perusahaanAsli) + '|' + r.tgl_terima + '|' + r.pokok + '|' + r.npa);
      const ym = V_apPakaiYM(r.pemakaian);
      return { ...r, id, tahun_pakai: ym ? ym.y : null, bulan_pakai: ym ? ym.m : null };
    });
    await V_apRPC('ap_simpan_realisasi_batch', { p_rows: payload });
  }
}

/* --- override titik simpan: tetap tulis localStorage (cache/offline),
   TAMBAH kirim live ke Supabase kalau tersambung. --- */
function V_saveWPAP() {
  try { localStorage.setItem(V_WPAPKEY, JSON.stringify(V_WPAP)); } catch (e) {}
  V_pushWPAPLive();
  V_apBackfillJenisUsahaKePerusahaan();
}
function V_saveAPX() {
  try { localStorage.setItem(V_APXKEY, JSON.stringify(V_APX)); } catch (e) {}
  V_pushAPXLive();
  V_apBackfillJenisUsahaKePerusahaan();
  V_apTambahkanPerusahaanBaruKePotensi();
}
function V_saveVerifAP() {
  try { localStorage.setItem(V_VERIFAPKEY, JSON.stringify(V_VERIF_AP)); } catch (e) {}
  V_pushVerifAPLive();
}

/* --- override gabung/batal alias: sama seperti sebelumnya di localStorage,
   ditambah kirim ke sipotda_gabung_alias / sipotda_hapus_alias. Nama asli
   variasi (bukan cuma kunci) dikirim di sini karena hanya di titik panggilan
   ini nama string aslinya masih tersedia. --- */
function V_gabungkanNama(namaKanonik, daftarVariasi) {
  const kKanon = V_kunciWP(namaKanonik);
  V_ALIAS.nama[kKanon] = namaKanonik.trim();
  daftarVariasi.forEach(v => { const kv = V_kunciWP(v); if (kv && kv !== kKanon) V_ALIAS.alias[kv] = kKanon; });
  V_ALIAS.riwayat.push({ ts: todayStr(), kanonik: namaKanonik.trim(), variasi: daftarVariasi.slice() });
  V_saveAlias();
  V_apRPC('sipotda_gabung_alias', { p_nama_kanonik: namaKanonik, p_variasi: daftarVariasi });
}
function V_hapusAlias(kKanon) {
  Object.keys(V_ALIAS.alias).forEach(k => { if (V_ALIAS.alias[k] === kKanon) delete V_ALIAS.alias[k]; });
  delete V_ALIAS.nama[kKanon];
  V_saveAlias();
  V_apRPC('sipotda_hapus_alias', { p_kunci_kanonik: kKanon });
}

/* ---------------------------------------------------------------------------
   2. JENIS USAHA -- ambil dari WP sendiri, lalu Database Potensi Perusahaan,
      lalu (fallback) dari baris realisasi paling baru yang membawa kolom
      "Jenis Usaha". Kalau perusahaan sudah ada di Database Potensi tapi
      field jenis usahanya kosong, dilengkapi otomatis dari hasil impor
      realisasi (TIDAK menimpa kalau sudah pernah diisi manual).
   --------------------------------------------------------------------------- */
function V_apJenisUsaha(key) {
  const wp = V_WPAP.m[key];
  if (wp && wp.jenis_usaha) return wp.jenis_usaha;
  const nama = (wp && wp.perusahaan) || V_namaKanonik(key) || key;
  const c = (typeof byName !== 'undefined') ? byName[normName(nama)] : null;
  if (c && c.j) return c.j;
  const rows = V_apxRowsWP().filter(r => r.wpkey === key && r.jenis_usaha)
    .sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || ''));
  return (rows[0] && rows[0].jenis_usaha) || '';
}

let V_AP_JU_TERPROSES = {};
try { V_AP_JU_TERPROSES = JSON.parse(localStorage.getItem('sipotda_ap_ju_backfill_v1')) || {}; } catch (e) {}
function V_apBackfillJenisUsahaKePerusahaan() {
  if (typeof POT === 'undefined' || typeof byName === 'undefined') return;
  let ada = false;
  V_apxRows().forEach(r => {
    if (!r.jenis_usaha) return;
    const key = V_resolveKey(r.perusahaanAsli);
    if (V_AP_JU_TERPROSES[key]) return;
    const c = byName[normName(r.perusahaanAsli)] || byName[V_namaKanonik(key) ? normName(V_namaKanonik(key)) : ''];
    if (!c) return; /* perusahaan belum ada di Database Potensi -- ditangani V_apTambahkanPerusahaanBaruKePotensi */
    if (!c.j) {
      if (c.origin === 'base') POT.edits[c.id] = { ...(POT.edits[c.id] || {}), j: r.jenis_usaha };
      else { const a = POT.added.find(x => x.id === c.id); if (a) a.j = r.jenis_usaha; }
      ada = true;
    }
    V_AP_JU_TERPROSES[key] = true;
  });
  if (ada) { try { if (typeof savePot === 'function') savePot(); if (typeof buildCompanies === 'function') buildCompanies(); } catch (e) {} }
  try { localStorage.setItem('sipotda_ap_ju_backfill_v1', JSON.stringify(V_AP_JU_TERPROSES)); } catch (e) {}
}

/* perusahaan yang muncul di realisasi Air Permukaan tapi BELUM ada sama
   sekali di Database Potensi Perusahaan -> dimasukkan sbg entri baru
   SETELAH dinormalisasi/di-resolve lewat alias, supaya "PT ABC" dan
   "PT. ABC" yang sudah pernah digabungkan tidak dobel jadi 2 entri baru. */
let V_AP_PERUSH_BARU_TERPROSES = {};
try { V_AP_PERUSH_BARU_TERPROSES = JSON.parse(localStorage.getItem('sipotda_ap_perush_baru_v1')) || {}; } catch (e) {}
function V_apTambahkanPerusahaanBaruKePotensi() {
  if (typeof POT === 'undefined' || typeof byName === 'undefined' || typeof savePot !== 'function') return;
  let ada = false;
  const dilihat = new Set();
  V_apxRowsWP().forEach(r => {
    const key = r.wpkey;
    if (!key || dilihat.has(key) || V_AP_PERUSH_BARU_TERPROSES[key]) return;
    dilihat.add(key);
    const namaTampil = V_namaKanonik(key) || r.perusahaanAsli;
    if (byName[normName(namaTampil)] || byName[normName(r.perusahaanAsli)]) { V_AP_PERUSH_BARU_TERPROSES[key] = true; return; }
    /* belum ada sama sekali di Database Potensi Perusahaan -> tambahkan */
    POT.added.push({
      n: namaTampil.toUpperCase(), k: '', a: r.alamat || '', bu: '', su: '', j: r.jenis_usaha || '',
      tel: '', em: '', ab: 0, air: 0, bbm: 0, u: 0, det: [], id: 'ap' + Date.now() + Math.random().toString(36).slice(2, 7)
    });
    V_AP_PERUSH_BARU_TERPROSES[key] = true;
    ada = true;
  });
  if (ada) { try { savePot(); if (typeof buildCompanies === 'function') buildCompanies(); } catch (e) {} }
  try { localStorage.setItem('sipotda_ap_perush_baru_v1', JSON.stringify(V_AP_PERUSH_BARU_TERPROSES)); } catch (e) {}
}

/* ---------------------------------------------------------------------------
   3. HISTORI PEMAKAIAN -- mulai Desember 2025 (periode pemakaian utk
      penetapan Januari 2026). Dihitung dari kolom teks "Pemakaian" yang
      sudah dibaca importer (mis. "Desember 2025"), BUKAN dari tanggal
      penerimaan/penetapan -- supaya tidak ada periode yang tergeser.
   --------------------------------------------------------------------------- */
const V_AP_HISTORI_MULAI = { y: 2025, m: 12 };
function V_apPakaiYM(pemakaianStr) {
  const bt = (typeof V_parseBulanTahun === 'function') ? V_parseBulanTahun(pemakaianStr) : null;
  return bt ? { y: bt.y, m: bt.m } : null;
}
function V_apSejakHistoriMulai(y, m) {
  if (!y || !m) return true; /* periode tak terbaca -> jangan disembunyikan, biar user cek manual */
  if (y !== V_AP_HISTORI_MULAI.y) return y > V_AP_HISTORI_MULAI.y;
  return m >= V_AP_HISTORI_MULAI.m;
}

function renderAPDetail(host) {
  const p = V_apProfil(V_APSel, null);
  if (!p.rowsAll.length && !V_WPAP.m[V_APSel]) { V_APSel = null; renderAPList(); return; }
  const tahunList = V_tahunTersedia(p.rowsAll);
  const tYear = tahunList[0] || new Date().getFullYear();
  const rowsTahun = p.rowsAll.filter(r => r.tahun === tYear).sort((a, b) => a.bulan - b.bulan);
  const bulRows = []; for (let m = 1; m <= 12; m++) { const rr = rowsTahun.filter(r => r.bulan === m); const j = rr.reduce((s, r) => s + r.jumlah, 0); bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]}: ${V_rpS(j)}` }); }
  const jenisUsaha = V_apJenisUsaha(V_APSel);

  const histori = p.rowsAll.map(r => { const ym = V_apPakaiYM(r.pemakaian); return { r, y: ym ? ym.y : null, m: ym ? ym.m : null }; })
    .filter(x => V_apSejakHistoriMulai(x.y, x.m))
    .sort((a, b) => { const ka = (a.y || 0) * 100 + (a.m || 0), kb = (b.y || 0) * 100 + (b.m || 0); return ka !== kb ? kb - ka : (b.r.tgl_terima || '').localeCompare(a.r.tgl_terima || ''); });
  const rataHistori = histori.length ? histori.reduce((s, x) => s + x.r.volume, 0) / histori.length : 0;

  let h = `<div class="back" id="ap_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${p.nama}</h2><span class="sub">${p.alamat || '-'} · Metode: <span class="tag due">${p.metode}</span>${jenisUsaha ? ' · Jenis Usaha: <b>' + jenisUsaha + '</b>' : ''}</span></div>`;
  if (p.kontak && p.kontak.length) h += `<div style="font-size:12px;margin-bottom:10px">Kontak: ${p.kontak.map(k => `<span class="tag due" style="margin-right:6px">${[k.cp, k.tel].filter(Boolean).join(' · ')}</span>`).join('')}</div>`;
  h += `<div class="kpis">
   ${V_kpi(V_fmt(Math.round(p.rataRataBulanan)), 'Rata-rata Pemakaian/Bulan', 'seluruh histori tercatat', '')}
   ${V_kpi(V_fmt(Math.round(rataHistori)), 'Rata-rata Sejak Des 2025', histori.length + ' periode tercatat', '')}
   ${V_kpi(p.kepLapor === null ? '-' : p.kepLapor + '%', 'Kepatuhan Lapor', p.nLaporTelat + ' kali telat dari histori', V_kepColor(p.kepLapor) || 'a')}
   ${V_kpi(p.kepBayar === null ? '-' : p.kepBayar + '%', 'Kepatuhan Bayar', p.nBayarTelat + ' kali telat dari histori', V_kepColor(p.kepBayar) || 'a')}
  </div>`;
  h += `<div class="sec"><h3>Tren Bulanan ${tYear}</h3>${V_barVert(bulRows)}</div>`;
  h += `<div class="sec"><h3>📅 Histori Pemakaian Air Permukaan <span style="font-weight:400;font-size:11.5px;color:var(--muted)">(mulai Desember 2025 — periode pemakaian untuk penetapan Januari 2026)</span></h3>
   <div class="d">Periode Pemakaian = bulan air benar-benar dipakai. Periode Penetapan = tanggal SKPD terbit atas pemakaian tsb. Baris baru bertambah otomatis tiap ada impor realisasi bulan berikutnya.</div>
   <div class="vtablewrap" style="max-height:380px"><table class="vtable">
    <thead><tr><th>Periode Pemakaian</th><th>Periode Penetapan</th><th>Tgl Terima</th><th>Volume</th><th>Jumlah</th></tr></thead><tbody>
    ${histori.length ? histori.map(x => `<tr><td>${x.y ? (ID_BULAN_NM[x.m] + ' ' + x.y) : (x.r.pemakaian || '-')}</td><td>${x.r.tgl_tetap || '-'}</td><td>${x.r.tgl_terima || '-'}</td>
       <td class="num">${V_fmt(x.r.volume)}</td><td class="num">${V_rpS(x.r.jumlah)}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--muted)">Belum ada data pemakaian sejak Desember 2025</td></tr>'}
    </tbody></table></div></div>`;
  h += `<div class="sec"><h3>Rincian per Bulan -- Pemakaian &amp; Kepatuhan (seluruh histori)</h3>
   <div class="d">Lapor = Tanggal Penetapan vs jatuh tempo tgl 10 bulan berikutnya. Bayar = Tanggal Terima vs 15 hari kerja setelah Tanggal Penetapan.</div>
   <div class="vtablewrap" style="max-height:420px"><table class="vtable">
    <thead><tr><th>Pemakaian</th><th>Tgl Penetapan</th><th>Tgl Terima</th><th>Volume</th><th>Jumlah</th><th>Lapor</th><th>Bayar</th></tr></thead><tbody>
    ${p.rowsAll.slice().sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || '')).map(r => {
      const kk = V_apKepatuhanRow(r);
      return `<tr><td>${r.pemakaian || '-'}</td><td>${r.tgl_tetap || '-'}</td><td>${r.tgl_terima || '-'}</td>
       <td class="num">${V_fmt(r.volume)}</td><td class="num">${V_rpS(r.jumlah)}</td>
       <td>${kk.lapor === null ? '-' : `<span class="tag ${kk.lapor ? 'ok' : 'late'}">${kk.lapor ? 'Tepat Waktu' : 'Telat'}</span>`}</td>
       <td>${kk.bayar === null ? '-' : `<span class="tag ${kk.bayar ? 'ok' : 'late'}">${kk.bayar ? 'Tepat Waktu' : 'Telat'}</span>`}</td></tr>`;
    }).join('')}
    </tbody></table></div></div>`;
  host.innerHTML = h;
  document.getElementById('ap_back').onclick = () => { V_APSel = null; renderAPList(); };
}

/* ---------------------------------------------------------------------------
   4 & 5. DAFTAR WP AIR PERMUKAAN -- search, sort A-Z, dan Daftar Calon
      Objek Pajak (hasil verifikasi "Ya" yang belum punya realisasi).
   --------------------------------------------------------------------------- */
let V_APQ = '';
let V_APSortAZ = true; /* default urut A-Z sesuai ketentuan */

function renderAPList() {
  const host = document.getElementById('aplistwrap'); if (!host) return;
  if (V_APSel) { renderAPDetail(host); return; }
  if (!V_APYear) V_APYear = new Date().getFullYear();
  const q = (V_APQ || '').trim().toLowerCase();
  const cocok = nama => !q || String(nama || '').toLowerCase().indexOf(q) >= 0;

  const semuaWP = Object.keys(V_WPAP.m);
  const profilSemua = semuaWP.map(k => ({ key: k, wp: V_WPAP.m[k], p: V_apProfil(k, V_APYear) }));

  /* Calon Objek Pajak: sudah diverifikasi "Ya" di lapangan, tapi BELUM
     pernah punya baris realisasi (SKPD/pembayaran) sama sekali -> belum
     resmi jadi Wajib Pajak. Begitu realisasi pertamanya diimpor, otomatis
     pindah ke tabel "Wajib Pajak -- Aktif" di bawah & hilang dari sini. */
  const calonObjek = profilSemua.filter(x => x.wp && x.wp.verifikasi && x.wp.verifikasi.menggunakan === 'ya'
    && (!x.p.rowsAll || x.p.rowsAll.length === 0) && V_statusWPAP(x.key) !== 'nonaktif');
  const calonKeySet = new Set(calonObjek.map(x => x.key));

  let aktif = profilSemua.filter(x => V_statusWPAP(x.key) !== 'nonaktif' && !calonKeySet.has(x.key) && cocok(x.p.nama));
  let nonaktif = profilSemua.filter(x => V_statusWPAP(x.key) === 'nonaktif' && cocok(x.p.nama)).map(x => ({ key: x.key, p: V_apProfil(x.key, null) }));
  let kandidat = V_kandidatAP().filter(c => cocok(c.nama));
  let calonTampil = calonObjek.filter(x => cocok(x.p.nama));

  aktif = V_APSortAZ ? aktif.sort((a, b) => a.p.nama.localeCompare(b.p.nama, 'id')) : aktif.sort((a, b) => b.p.rows.reduce((s, r) => s + r.jumlah, 0) - a.p.rows.reduce((s, r) => s + r.jumlah, 0));
  kandidat = V_APSortAZ ? kandidat.sort((a, b) => a.nama.localeCompare(b.nama, 'id')) : kandidat.sort((a, b) => b.jumlah - a.jumlah);
  calonTampil = calonTampil.sort((a, b) => a.p.nama.localeCompare(b.p.nama, 'id'));

  if (!semuaWP.length && !kandidat.length && !q) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Air Permukaan / realisasi dulu di tab Impor Data.</div>'; return; }

  let h = `<div class="pagehead"><h2>Wajib Pajak Air Permukaan</h2><span class="sub">Tahun ${V_APYear}</span></div>`;
  h += `<div class="vbar" style="margin-bottom:12px;gap:8px;flex-wrap:wrap">
   <input id="ap_q" type="text" placeholder="🔍 Cari nama perusahaan…" autocomplete="off" value="${(V_APQ || '').replace(/"/g, '&quot;')}"
     style="flex:1 1 220px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px">
   <button class="fbtn sec" id="ap_sort_toggle" style="padding:6px 12px;font-size:12px">${V_APSortAZ ? '↕ Urutan: A-Z' : '↕ Urutan: Realisasi Terbesar'}</button>
  </div>`;

  h += `<div class="sec"><h3>📋 Database Wajib Pajak -- Aktif (${aktif.length})</h3>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Jenis Usaha</th><th>Metode</th><th>Realisasi ${V_APYear}</th><th>Kep. Lapor</th><th>Kep. Bayar</th><th></th></tr></thead><tbody>
   ${aktif.map(({ key, p }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td><td style="font-size:11.5px">${V_apJenisUsaha(key) || '-'}</td><td><span class="tag due">${p.metode}</span></td>
     <td class="num">${V_rpS(p.rows.reduce((s, r) => s + r.jumlah, 0))}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td>
     <td style="white-space:nowrap">${V_barisAksiWPAP(key, true)} <button class="fbtn sec" data-edit-wpap="${key}" style="padding:2px 10px;font-size:11px">✏️ Edit</button></td></tr>`).join('')}
   </tbody></table></div></div>`;

  if (calonTampil.length) {
    h += `<div class="sec"><h3>🌱 Calon Objek Pajak Air Permukaan (${calonTampil.length})</h3>
     <div class="d">Sudah dikonfirmasi memakai Air Permukaan lewat verifikasi/pendataan lapangan, tapi belum pernah punya realisasi/SKPD -- jadi belum resmi jadi Wajib Pajak. Baris ini pindah otomatis ke tabel Aktif di atas begitu realisasi pertamanya diimpor.</div>
     <div class="vtablewrap" style="max-height:320px"><table class="vtable">
      <thead><tr><th>Nama Perusahaan</th><th>Awal Pengambilan</th><th>Volume (m³)</th></tr></thead><tbody>
      ${calonTampil.map(({ key, p, wp }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td>
       <td>${wp.verifikasi.bulanAwal ? (ID_BULAN_NM[wp.verifikasi.bulanAwal] + ' ' + wp.verifikasi.tahunAwal) : '-'}</td>
       <td class="num">${V_fmt(wp.verifikasi.volumeBulanan || 0)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  if (nonaktif.length) {
    h += `<div class="sec"><h3>🗄️ Non-Aktif / Histori (${nonaktif.length})</h3>
     <div class="d">Datanya tetap tersimpan -- tinggal aktifkan lagi kapan saja.</div>
     <div class="vtablewrap" style="max-height:300px"><table class="vtable">
      <thead><tr><th>Nama Perusahaan</th><th>Total Pernah Direalisasikan</th><th></th></tr></thead><tbody>
      ${nonaktif.map(({ key, p }) => `<tr><td>${p.nama}</td><td class="num">${V_rpS(p.rowsAll.reduce((s, r) => s + r.jumlah, 0))}</td><td>${V_barisAksiWPAP(key, false)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  if (kandidat.length) {
    h += `<div class="sec"><h3>🔍 Potensi Subjek Pajak -- Perlu Verifikasi (${kandidat.length})</h3>
     <div class="d">Muncul di transaksi realisasi atau di Database Potensi (indikasi dinas lain/pendataan lapangan) tapi belum ada di Database WP. Klik <b>Verifikasi</b> untuk cek apakah benar-benar pakai Air Permukaan.</div>
     <div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari sumber)</th><th>Sumber</th><th>Transaksi</th><th>Total Realisasi</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td style="font-size:11px">${c.sumber}</td>
       <td class="num">${c.n ? V_fmt(c.n) : '-'}</td><td class="num">${c.jumlah ? V_rpS(c.jumlah) : '-'}</td>
       <td><button class="fbtn pri" data-verif-ap="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">🔍 Verifikasi</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_APSel = el.dataset.key; renderAPList(); });
  host.querySelectorAll('[data-toggle-wpap]').forEach(b => b.onclick = e => { e.stopPropagation(); V_toggleStatusWPAP(b.dataset.toggleWpap); renderAPList(); renderAPDash(); });
  host.querySelectorAll('[data-edit-wpap]').forEach(b => b.onclick = e => { e.stopPropagation(); V_editWPAP(b.dataset.editWpap); });
  host.querySelectorAll('[data-verif-ap]').forEach(b => b.onclick = e => { e.stopPropagation(); V_verifikasiAP(b.dataset.verifAp, b.dataset.nama); });
  const qEl = document.getElementById('ap_q');
  if (qEl) { qEl.oninput = e => { V_APQ = e.target.value; renderAPList(); }; qEl.focus(); qEl.selectionStart = qEl.selectionEnd = qEl.value.length; }
  const sortBtn = document.getElementById('ap_sort_toggle');
  if (sortBtn) sortBtn.onclick = () => { V_APSortAZ = !V_APSortAZ; renderAPList(); };
}
