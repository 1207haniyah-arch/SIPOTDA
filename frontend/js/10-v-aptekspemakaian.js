/* ============================================================================
   MODUL AIR PERMUKAAN -- PERBAIKAN TAHAP 2 (respons atas review pengguna)
   ----------------------------------------------------------------------------
   1. Tabel histori pemakaian TIDAK lagi dipisah jadi tabel baru -- balik
      memakai SATU tabel "Rincian per Bulan" yang sudah ada, cuma isinya
      difilter supaya mulai dari Desember 2025 saja.
   2. Kartu KPI "Potensi Perlu Verifikasi" di Dashboard sekarang bisa diklik,
      langsung pindah ke Daftar WP dan scroll ke bagian Potensi Subjek Pajak.
   3. Bug kolom "Pemakaian" tampil sebagai teks tanggal mentah (mis. "Fri Feb
      28 2025 23:59:24 GMT+0800...") -- terjadi karena beberapa sel di file
      sumber diformat sebagai TANGGAL oleh Excel, bukan teks "Bulan Tahun".
      Diperbaiki di importer (utk impor berikutnya) + dibersihkan otomatis
      utk data yang sudah kadung tersimpan.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   3a. Bantuan format "Pemakaian" -- kalau selnya berupa objek Date (karena
       diformat tanggal di Excel), ubah jadi "NamaBulan Tahun" yang konsisten
       dengan format teks yang dipakai sel-sel lain di file yang sama.
   --------------------------------------------------------------------------- */
function V_apTeksPemakaian(v) {
  if (v instanceof Date && !isNaN(v)) {
    const t = V_tglSheetjs(v), bln = t.getMonth() + 1;
    return (ID_BULAN_NM[bln] || '') + ' ' + t.getFullYear();
  }
  return String(v || '').trim();
}

/* ---------------------------------------------------------------------------
   3b. Override importer -- SAMA PERSIS logika parsing aslinya, cuma baris
       "pemakaian" dilewatkan ke V_apTeksPemakaian() dulu.
   --------------------------------------------------------------------------- */
/* v134: pembacaan laporan realisasi AP dipindah ke V134_importAPX (blok v134 di akhir berkas) */
function V_importAPX(file) { return V134_importAPX(file); }

/* ---------------------------------------------------------------------------
   3c. Perbaiki data yang sudah kadung tersimpan dgn "pemakaian" berupa
       string hasil toString() Date (pola khas: "Fri Feb 28 2025 23:59:24
       GMT+0800 (...)"). Jalan otomatis sekali saat aplikasi dibuka.
   --------------------------------------------------------------------------- */
function V_apPerbaikiPemakaianRusak() {
  let ada = false;
  Object.values(V_APX.tx).forEach(r => {
    if (typeof r.pemakaian === 'string' && /^[A-Za-z]{3} [A-Za-z]{3} \d{1,2} \d{4} \d{2}:\d{2}:\d{2} GMT/.test(r.pemakaian)) {
      const d = new Date(r.pemakaian);
      if (!isNaN(d)) { r.pemakaian = V_apTeksPemakaian(d); ada = true; }
    }
  });
  if (ada) { V_saveAPX(); if (typeof renderAPDetail === 'function' && V_APSel) renderAPList(); }
}
/* v3-fix: juga dijadikan lazy -- lihat pemicu gabungan di akhir berkas
   (dulu jalan otomatis 400ms setelah startup, sekarang baru jalan begitu
   tab Air Permukaan benar-benar dibuka, biar tidak ikut membebani startup). */

/* ---------------------------------------------------------------------------
   1. RINCIAN AIR PERMUKAAN -- kembali ke SATU tabel "Rincian per Bulan",
      isinya difilter mulai Desember 2025 (bukan tabel terpisah).
   --------------------------------------------------------------------------- */
function renderAPDetail(host) {
  const p = V_apProfil(V_APSel, null);
  if (!p.rowsAll.length && !V_WPAP.m[V_APSel]) { V_APSel = null; renderAPList(); return; }
  const tahunList = V_tahunTersedia(p.rowsAll);
  const tYear = tahunList[0] || new Date().getFullYear();
  const rowsTahun = p.rowsAll.filter(r => r.tahun === tYear).sort((a, b) => a.bulan - b.bulan);
  const bulRows = []; for (let m = 1; m <= 12; m++) { const rr = rowsTahun.filter(r => r.bulan === m); const j = rr.reduce((s, r) => s + r.jumlah, 0); bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]}: ${V_rpS(j)}` }); }
  const jenisUsaha = V_apJenisUsaha(V_APSel);

  /* histori pemakaian mulai Desember 2025 (periode pemakaian utk penetapan
     Januari 2026) -- dibaca dari teks kolom "Pemakaian" hasil impor. */
  const rowsHistori = p.rowsAll.filter(r => { const ym = V_apPakaiYM(r.pemakaian); return V_apSejakHistoriMulai(ym ? ym.y : null, ym ? ym.m : null); })
    .sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || ''));

  let h = `<div class="back" id="ap_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${p.nama}</h2><span class="sub">${p.alamat || '-'} · Metode: <span class="tag due">${p.metode}</span>${jenisUsaha ? ' · Jenis Usaha: <b>' + jenisUsaha + '</b>' : ''}</span></div>`;
  if (p.kontak && p.kontak.length) h += `<div style="font-size:12px;margin-bottom:10px">Kontak: ${p.kontak.map(k => `<span class="tag due" style="margin-right:6px">${[k.cp, k.tel].filter(Boolean).join(' · ')}</span>`).join('')}</div>`;
  h += `<div class="kpis">
   ${V_kpi(V_fmt(Math.round(p.rataRataBulanan)), 'Rata-rata Pemakaian/Bulan', 'seluruh histori tercatat', '')}
   ${V_kpi(p.kepLapor === null ? '-' : p.kepLapor + '%', 'Kepatuhan Lapor', p.nLaporTelat + ' kali telat dari histori', V_kepColor(p.kepLapor) || 'a')}
   ${V_kpi(p.kepBayar === null ? '-' : p.kepBayar + '%', 'Kepatuhan Bayar', p.nBayarTelat + ' kali telat dari histori', V_kepColor(p.kepBayar) || 'a')}
  </div>`;
  h += `<div class="sec"><h3>Tren Bulanan ${tYear}</h3>${V_barVert(bulRows)}</div>`;
  h += `<div class="sec"><h3>Rincian per Bulan -- Pemakaian &amp; Kepatuhan <span style="font-weight:400;font-size:11.5px;color:var(--muted)">(mulai Desember 2025)</span></h3>
   <div class="d">Lapor = Tanggal Penetapan vs jatuh tempo tgl 10 bulan berikutnya. Bayar = Tanggal Terima vs 15 hari kerja setelah Tanggal Penetapan.</div>
   <div class="vtablewrap" style="max-height:420px"><table class="vtable">
    <thead><tr><th>Pemakaian</th><th>Tgl Penetapan</th><th>Tgl Terima</th><th>Volume</th><th>Jumlah</th><th>Lapor</th><th>Bayar</th></tr></thead><tbody>
    ${rowsHistori.length ? rowsHistori.map(r => {
      const kk = V_apKepatuhanRow(r);
      return `<tr><td>${r.pemakaian || '-'}</td><td>${r.tgl_tetap || '-'}</td><td>${r.tgl_terima || '-'}</td>
       <td class="num">${V_fmt(r.volume)}</td><td class="num">${r.jumlah ? V_rpS(r.jumlah) : (r.tagihan ? V_rpS(r.tagihan) + ' <span class="tag late">belum bayar</span>' : V_rpS(0))}</td>
       <td>${kk.lapor === null ? '-' : `<span class="tag ${kk.lapor ? 'ok' : 'late'}">${kk.lapor ? 'Tepat Waktu' : 'Telat'}</span>`}</td>
       <td>${kk.bayar === null ? '-' : `<span class="tag ${kk.bayar ? 'ok' : 'late'}">${kk.bayar ? 'Tepat Waktu' : 'Telat'}</span>`}</td></tr>`;
    }).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--muted)">Belum ada data pemakaian sejak Desember 2025</td></tr>'}
    </tbody></table></div></div>`;
  host.innerHTML = h;
  document.getElementById('ap_back').onclick = () => { V_APSel = null; renderAPList(); };
}

/* ---------------------------------------------------------------------------
   2. DASHBOARD -- kartu "Potensi Perlu Verifikasi" jadi tautan ke Daftar
      Potensi Subjek Pajak (pindah tab + scroll ke bagian itu).
   --------------------------------------------------------------------------- */
function renderAPDash() {
  const host = document.getElementById('apdashwrap'); if (!host) return;
  const semuaWP = Object.keys(V_WPAP.m);
  const aktifKeys = semuaWP.filter(k => V_statusWPAP(k) !== 'nonaktif');
  const nonaktifKeys = semuaWP.filter(k => V_statusWPAP(k) === 'nonaktif');
  const kandidat = V_kandidatAP();
  const rowsAll = V_apxRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_APYear || tahunList.indexOf(V_APYear) < 0) V_APYear = tahunList[0] || new Date().getFullYear();

  let h = `<div class="pagehead"><h2>Dashboard Air Permukaan</h2>
    <span class="sub">Database WP + realisasi bulanan -- data hidup dari impor Excel</span></div>`;
  if (!semuaWP.length && !kandidat.length) {
    h += `<div class="notebox">Belum ada data. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah Database Wajib Pajak Air Permukaan dan/atau laporan realisasi bulanan.</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ap_year">${tahunList.map(y => `<option value="${y}" ${y === V_APYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;

  const agg = aktifKeys.map(k => V_apProfil(k, V_APYear)).filter(p => p.rows.length);
  const totalJumlah = agg.reduce((s, p) => s + p.rows.reduce((ss, r) => ss + r.jumlah, 0), 0);
  const kep = V_apKepRata(aktifKeys, V_APYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.air || 0), 0);
  h += `<div class="kpis">
    ${V_kpi(V_fmt(aktifKeys.length), 'Wajib Pajak Terdaftar (Aktif)', 'dari Database WP Air Permukaan', 'b')}
    ${V_kpi(V_fmt(nonaktifKeys.length), 'Non-Aktif', 'histori tetap tersimpan', '')}
    <div id="ap_kpi_potensi" style="cursor:pointer" title="Klik untuk lihat Daftar Potensi Subjek Pajak">${V_kpi(V_fmt(kandidat.length), 'Potensi Perlu Verifikasi', 'klik utk lihat Potensi Subjek Pajak →', 'a')}</div>
    ${V_kpi(V_rpS(totalJumlah), 'Total Realisasi ' + V_APYear, 'pokok + denda diterima', 'g')}
    ${V_kpi(kep.lapor === null ? '-' : kep.lapor + '%', 'Rata-rata Kepatuhan Lapor', 'maks. tgl 10 tiap bulan', V_kepColor(kep.lapor) || 'a')}
    ${V_kpi(kep.bayar === null ? '-' : kep.bayar + '%', 'Rata-rata Kepatuhan Bayar', '15 hari kerja setelah penetapan', V_kepColor(kep.bayar) || 'a')}
  </div>`;

  const bulRows = [];
  for (let m = 1; m <= 12; m++) {
    const rr = V_apxRows().filter(r => r.tahun === V_APYear && r.bulan === m);
    const j = rr.reduce((s, r) => s + r.jumlah, 0);
    bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]} ${V_APYear}: ${V_rpS(j)}` });
  }
  h += `<div class="sec"><h3>Tren Realisasi Bulanan ${V_APYear}</h3><div class="d">Angka di atas batang = total realisasi bulan itu. Hijau = naik dari bulan sebelumnya, merah = turun.</div>${V_barVert(bulRows)}</div>`;

  host.innerHTML = h;
  const sel = document.getElementById('ap_year'); if (sel) sel.onchange = e => { V_APYear = +e.target.value; renderAPDash(); };
  const kpiPot = document.getElementById('ap_kpi_potensi');
  if (kpiPot) kpiPot.onclick = () => {
    switchView('aplist');
    setTimeout(() => { const sec = document.getElementById('ap_kandidat_sec'); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
  };
}

/* ---------------------------------------------------------------------------
   DAFTAR WP -- sama seperti tahap 1 (search, sort A-Z, Calon Objek Pajak),
   ditambah id="ap_kandidat_sec" pada bagian Potensi Subjek Pajak supaya
   bisa jadi target scroll dari kartu dashboard di atas.
   --------------------------------------------------------------------------- */
function renderAPList() {
  const host = document.getElementById('aplistwrap'); if (!host) return;
  if (V_APSel) { renderAPDetail(host); return; }
  if (!V_APYear) V_APYear = new Date().getFullYear();
  const q = (V_APQ || '').trim().toLowerCase();
  const cocok = nama => !q || String(nama || '').toLowerCase().indexOf(q) >= 0;

  const semuaWP = Object.keys(V_WPAP.m);
  const profilSemua = semuaWP.map(k => ({ key: k, wp: V_WPAP.m[k], p: V_apProfil(k, V_APYear) }));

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
  if (kandidat.length || true) {
    h += `<div class="sec" id="ap_kandidat_sec"><h3>🔍 Potensi Subjek Pajak -- Perlu Verifikasi (${kandidat.length})</h3>
     <div class="d">Muncul di transaksi realisasi atau di Database Potensi (indikasi dinas lain/pendataan lapangan) tapi belum ada di Database WP. Kalau ternyata cuma variasi ejaan dari yang sudah terdaftar, gabungkan dulu lewat <b>🔗 Gabungkan Nama</b> di tab Impor Data supaya tidak dobel. Kalau memang baru, klik <b>Verifikasi</b>.</div>
     ${kandidat.length ? `<div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari sumber)</th><th>Sumber</th><th>Transaksi</th><th>Total Realisasi</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td style="font-size:11px">${c.sumber}</td>
       <td class="num">${c.n ? V_fmt(c.n) : '-'}</td><td class="num">${c.jumlah ? V_rpS(c.jumlah) : '-'}</td>
       <td><button class="fbtn pri" data-verif-ap="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">🔍 Verifikasi</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="notebox">Tidak ada (atau sedang tersaring pencarian).</div>'}
     </div>`;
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
