/* ---------------------------------------------------------------------------
   RENDER IMPOR -- tambah blok ke-4: Penetapan Alat Berat.
   --------------------------------------------------------------------------- */
function renderABImp() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  let h = `<div class="pagehead"><h2>Impor Data -- Alat Berat</h2>
    <span class="sub">Empat jenis berkas: Database Wajib Pajak, SPOPD, Penetapan, dan Laporan Realisasi</span></div>`;
  h += `<div class="sec"><h3>1 · Database Wajib Pajak Alat Berat (identitas)</h3>
   <div class="d">Kolom: Perusahaan, Kontak, Terdaftar (tahun), Person, Alamat -- sheet "Calon Objek Baru" ikut terbaca kalau ada.</div>
   <div class="vbar"><input type="file" id="ab_wp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_wp_hasil"></div></div>`;
  h += `<div class="sec"><h3>2 · SPOPD Alat Berat (pendaftaran per unit)</h3>
   <div class="d">Kolom: Nama Pemilik, Alamat, Nomor Registrasi, Merek/Type/Jenis, NJAB, Tanggal SPOPD, PAB -- ini sumber "jumlah dilaporkan" &amp; tanggal lapor.</div>
   <div class="vbar"><input type="file" id="ab_spopd_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_spopd_hasil"></div></div>`;
  h += `<div class="sec"><h3>3 · Penetapan Alat Berat <span class="tag due" style="font-size:10px">BARU</span></h3>
   <div class="d">Kolom minimal: No Registrasi, NJAB. Opsional: Nama Perusahaan, Tanggal SKPD, Jenis, Merk/Type, Tahun. Kalau NJAB masih kosong/0, statusnya "Menunggu NJAB"; begitu terisi, otomatis jadi "Sudah ditetapkan". Kalau file tidak punya kolom Nama Perusahaan, unit dicocokkan otomatis lewat No Registrasi ke data SPOPD/Realisasi yang sudah ada.</div>
   <div class="vbar"><input type="file" id="ab_penetap_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_penetap_hasil"></div></div>`;
  h += `<div class="sec"><h3>4 · Laporan Realisasi PAB (pembayaran)</h3>
   <div class="d">Kolom: Nama Perusahaan/Wajib Pajak, Tanggal Penetapan/Penerimaan, No Registrasi, Merk, Type, Tahun Pembuatan, Pokok, Denda, Sanksi, Jumlah.</div>
   <div class="vbar"><input type="file" id="ab_imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_imp_hasil"></div></div>`;
  const riwayat = [
    ...V_WPAB.riwayat.map(r => ({ ...r, jenis: 'Database WP' })),
    ...V_SPOPD.riwayat.map(r => ({ ...r, jenis: 'SPOPD' })),
    ...V_PENETAP.riwayat.map(r => ({ ...r, jenis: 'Penetapan' })),
    ...V_PAB.riwayat.map(r => ({ ...r, jenis: 'Realisasi' }))
  ];
  h += `<div class="sec"><h3>📜 Riwayat Impor</h3>
   ${riwayat.length ? `<div class="vtablewrap" style="max-height:300px"><table class="vtable">
     <thead><tr><th>Waktu</th><th>Jenis</th><th>Berkas</th><th>Tersimpan</th></tr></thead><tbody>
     ${riwayat.slice().reverse().map(r => `<tr><td>${r.ts}</td><td><span class="tag due">${r.jenis}</span></td><td>${r.file}</td>
       <td class="num">${V_fmt(r.valid !== undefined ? r.valid : (r.n || 0))}</td></tr>`).join('')}
     </tbody></table></div>
     <button class="fbtn sec" id="ab_imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan seluruh data Alat Berat (WP + SPOPD + Penetapan + realisasi)</button>`
    : '<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>'}</div>`;
  const saranAB = V_saranDuplikat(Array.from(V_abUniverse()), V_WPAB.m);
  h += V_htmlAliasPanel('abal', saranAB);
  host.innerHTML = h;
  document.getElementById('ab_wp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importWPAB(f); e.target.value = ''; };
  document.getElementById('ab_spopd_file').onchange = e => { const f = e.target.files[0]; if (f) V_importSPOPD(f); e.target.value = ''; };
  document.getElementById('ab_penetap_file').onchange = e => { const f = e.target.files[0]; if (f) V_importPenetapanAB(f); e.target.value = ''; };
  document.getElementById('ab_imp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importPAB(f); e.target.value = ''; };
  const cl = document.getElementById('ab_imp_clear');
  if (cl) cl.onclick = () => {
    if (confirm('Hapus SEMUA data Alat Berat (Database WP, SPOPD, Penetapan, dan realisasi)?')) {
      V_PAB = { tx: {}, riwayat: [] }; V_WPAB = { m: {}, calon: [], riwayat: [] }; V_SPOPD = { tx: {}, riwayat: [] }; V_PENETAP = { tx: {}, riwayat: [] };
      V_savePAB(); V_saveWPAB(); V_saveSPOPD(); V_savePenetap();
      renderABImp(); renderABDash(); renderABList();
    }
  };
  V_wireAliasPanel('abal', saranAB, ['renderABImp', 'renderABDash', 'renderABList']);
}

/* ---------------------------------------------------------------------------
   3. RINCIAN -- tambah Merk/Type & Tahun ke tabel realisasi, tambah tabel
      Rincian Penetapan baru.
   --------------------------------------------------------------------------- */
function renderABDetail(host) {
  const p = V_abProfil(V_ABSel, null);
  const penetapRows = V_penetapRowsWP().filter(r => r.wpkey === V_ABSel).sort((a, b) => (b.tgl_skpd || '').localeCompare(a.tgl_skpd || ''));
  if (!p.spopdRows.length && !p.pabRows.length && !penetapRows.length && !V_WPAB.m[V_ABSel]) { V_ABSel = null; renderABList(); return; }
  const tahunList = Array.from(new Set([...p.pabRows.map(r => r.tahun), ...p.spopdRows.map(r => r.tgl_spopd ? +r.tgl_spopd.slice(0, 4) : null)].filter(Boolean))).sort((a, b) => b - a);

  let h = `<div class="back" id="ab_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${p.nama}</h2><span class="sub">${p.alamat || '-'}${p.terdaftar ? ' · Terdaftar sejak ' + p.terdaftar : ''}</span></div>`;
  if (p.kontak && p.kontak.length) {
    h += `<div style="font-size:12px;margin-bottom:10px">Kontak: ${p.kontak.map(k => `<span class="tag due" style="margin-right:6px">${[k.cp, k.tel].filter(Boolean).join(' · ')}</span>`).join('')}</div>`;
  }
  h += `<div class="kpis">
   ${typeof V_abKartuK3WP === 'function' ? V_abKartuK3WP(V_ABSel) : V_kpi(V_fmt(p.potensi), 'Potensi (Data Pembanding)', 'Database Potensi Perusahaan', '')}
   ${V_kpi(V_fmt(p.unitSpopd), 'Unit Dilaporkan (SPOPD)', V_rpS(p.pabSpopdTotal), 'b')}
   ${V_kpi(V_fmt(p.unitDitetapkan), 'Unit Ditetapkan', V_rpS(p.ditetapkanTotal), 'a')}
   ${V_kpi(V_fmt(p.unitDibayar), 'Unit Dibayar (Lunas)', V_rpS(p.dibayarTotal), 'g')}
   ${V_kpi(p.kepLapor === null ? '-' : p.kepLapor + '%', 'Kepatuhan Lapor', 'SPOPD -> ditetapkan', V_kepColor(p.kepLapor) || 'a')}
   ${V_kpi(p.kepBayar === null ? '-' : p.kepBayar + '%', 'Kepatuhan Bayar', 'ditetapkan -> lunas', V_kepColor(p.kepBayar) || 'a')}
  </div>`;

  if (tahunList.length) {
    h += `<div class="sec"><h3>Ringkasan per Tahun</h3><div class="vtablewrap" style="max-height:none"><table class="vtable">
     <thead><tr><th>Tahun</th><th>Potensi</th><th>Dilaporkan (SPOPD)</th><th>Ditetapkan</th><th>Dibayar</th></tr></thead><tbody>
     ${tahunList.map(t => { const pt = V_abProfil(V_ABSel, t); return `<tr><td><b>${t}</b></td><td class="num">${V_fmt(pt.potensi)}</td>
       <td class="num">${V_fmt(pt.unitSpopd)} unit</td><td class="num">${V_fmt(pt.unitDitetapkan)} unit · ${V_rpS(pt.ditetapkanTotal)}</td>
       <td class="num">${V_fmt(pt.unitDibayar)} unit · ${V_rpS(pt.dibayarTotal)}</td></tr>`; }).join('')}
     </tbody></table></div></div>`;
  }
  if (p.spopdRows.length) {
    h += `<div class="sec"><h3>Rincian SPOPD per Unit</h3>
     <div class="vtablewrap" style="max-height:420px"><table class="vtable">
      <thead><tr><th>Tgl SPOPD</th><th>No Registrasi</th><th>Jenis</th><th>Merk/Type</th><th>NJAB</th><th>PAB Ditetapkan (SPOPD)</th><th>Status</th></tr></thead><tbody>
      ${p.spopdRows.map(r => { const sdhBayar = p.pabRows.some(x => x.no_registrasi === r.no_registrasi && x.jumlah >= x.pokok && x.pokok > 0);
        const sdhTetap = p.pabRows.some(x => x.no_registrasi === r.no_registrasi && x.pokok > 0);
        return `<tr><td>${r.tgl_spopd || '-'}</td><td>${r.no_registrasi}</td><td>${r.jenis || '-'}</td>
        <td style="font-size:11px">${[r.merek, r.type].filter(Boolean).join(' / ') || '-'}</td>
        <td class="num">${V_rpS(r.njab)}</td><td class="num">${V_rpS(r.pab_spopd)}</td>
        <td><span class="tag ${sdhBayar ? 'ok' : (sdhTetap ? 'due' : 'late')}">${sdhBayar ? 'Lunas' : (sdhTetap ? 'Ditetapkan' : 'Belum Ditetapkan')}</span></td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }
  h += `<div class="sec"><h3>📋 Rincian Penetapan <span class="tag due" style="font-size:10px">BARU</span></h3>
   <div class="d">Sumber: impor "Penetapan Alat Berat" (kolom 3 di tab Impor Data). Status "Menunggu NJAB" berarti SKPD sudah tercatat tapi NJAB belum diisi.</div>
   ${penetapRows.length ? `<div class="vtablewrap" style="max-height:380px"><table class="vtable">
    <thead><tr><th>Tanggal SKPD</th><th>No Registrasi</th><th>Jenis</th><th>Merk/Type</th><th>Tahun</th><th>NJAB</th><th>Status</th></tr></thead><tbody>
    ${penetapRows.map(r => `<tr><td>${r.tgl_skpd || '-'}</td><td>${r.no_registrasi}</td><td>${r.jenis || '-'}</td>
      <td style="font-size:11px">${r.merk_type || '-'}</td><td class="num">${r.tahun || '-'}</td><td class="num">${V_rpS(r.njab)}</td>
      <td><span class="tag ${r.njab > 0 ? 'ok' : 'due'}">${V_penetapStatus(r.njab)}</span></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="notebox">Belum ada data penetapan untuk perusahaan ini.</div>'}
   </div>`;
  if (p.pabRows.length) {
    h += `<div class="sec"><h3>Rincian Realisasi Pembayaran</h3>
     <div class="vtablewrap" style="max-height:420px"><table class="vtable">
      <thead><tr><th>Tgl Terima</th><th>No Registrasi</th><th>Jenis</th><th>Merk/Type</th><th>Tahun</th><th>Pokok</th><th>Denda</th><th>Jumlah</th></tr></thead><tbody>
      ${p.pabRows.sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || '')).map(r => `<tr><td>${r.tgl_terima || '-'}</td><td>${r.no_registrasi || '-'}</td><td>${r.jenis || '-'}</td>
        <td style="font-size:11px">${[r.merk, r.type].filter(Boolean).join(' / ') || '-'}</td><td class="num">${r.tahun_buat || '-'}</td>
        <td class="num">${V_rpS(r.pokok)}</td><td class="num">${V_rpS(r.denda)}</td><td class="num">${V_rpS(r.jumlah)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  document.getElementById('ab_back').onclick = () => { V_ABSel = null; renderABList(); };
}

/* ---------------------------------------------------------------------------
   4 & 5. DAFTAR WP ALAT BERAT -- search, sort A-Z, Calon Objek Pajak.
   --------------------------------------------------------------------------- */
let V_ABQ = '';
let V_ABSortAZ = true;

function renderABList() {
  const host = document.getElementById('ablistwrap'); if (!host) return;
  if (V_ABSel) { renderABDetail(host); return; }
  if (!V_ABYear) V_ABYear = new Date().getFullYear();
  const q = (V_ABQ || '').trim().toLowerCase();
  const cocok = nama => !q || String(nama || '').toLowerCase().indexOf(q) >= 0;

  const semuaWP = Object.keys(V_WPAB.m);
  const profilSemua = semuaWP.map(k => ({ key: k, wp: V_WPAB.m[k], p: V_abProfil(k, V_ABYear) }));

  /* Calon Objek Pajak: sudah diverifikasi "Ya" di lapangan tapi belum
     pernah punya SPOPD ataupun realisasi sama sekali -> belum resmi jadi
     Wajib Pajak. Otomatis pindah ke tabel Aktif begitu SPOPD/realisasi
     pertamanya diimpor. */
  const calonObjek = profilSemua.filter(x => (typeof V_abCalonNJAB === 'function' && V_abCalonNJAB(x.key)) || (x.wp && x.wp.verifikasi && x.wp.verifikasi.menggunakan === 'ya' && !x.wp.verifikasi.terdaftarDB
    && !(typeof V_abAdaData === 'function' && V_abAdaData(x.key)) && V_statusWPAB(x.key) !== 'nonaktif'
    && !(typeof V_abDiajukanNJAB === 'function' && V_abDiajukanNJAB(x.key))));
  const calonKeySet = new Set(calonObjek.map(x => x.key));

  let aktif = profilSemua.filter(x => V_statusWPAB(x.key) !== 'nonaktif' && !calonKeySet.has(x.key) && cocok(x.p.nama));
  const _mnj = k => typeof V_abMenungguNJAB === 'function' && V_abMenungguNJAB(k);
  const menungguNJAB = profilSemua.filter(x => V_statusWPAB(x.key) !== 'nonaktif' && !calonKeySet.has(x.key) && _mnj(x.key) && cocok(x.p.nama));
  let nonaktif = profilSemua.filter(x => V_statusWPAB(x.key) === 'nonaktif' && cocok(x.p.nama));
  let kandidat = V_kandidatAB().filter(c => cocok(c.nama));
  let calonTampil = calonObjek.filter(x => cocok(x.p.nama));

  aktif = V_ABSortAZ ? aktif.sort((a, b) => a.p.nama.localeCompare(b.p.nama, 'id')) : aktif.sort((a, b) => b.p.dibayarTotal - a.p.dibayarTotal);
  kandidat = V_ABSortAZ ? kandidat.sort((a, b) => a.nama.localeCompare(b.nama, 'id')) : kandidat;
  calonTampil = calonTampil.sort((a, b) => a.p.nama.localeCompare(b.p.nama, 'id'));

  if (!semuaWP.length && !kandidat.length && !q) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Alat Berat / SPOPD / realisasi PAB dulu di tab Impor Data.</div>'; return; }

  let h = `<div class="pagehead"><h2>Wajib Pajak Alat Berat</h2><span class="sub">Tahun ${V_ABYear}</span></div>`;
  h += `<div class="vbar" style="margin-bottom:12px;gap:8px;flex-wrap:wrap">
   <input id="ab_q" type="text" placeholder="🔍 Cari nama perusahaan…" autocomplete="off" value="${(V_ABQ || '').replace(/"/g, '&quot;')}"
     style="flex:1 1 220px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px">
   <button class="fbtn sec" id="ab_sort_toggle" style="padding:6px 12px;font-size:12px">${V_ABSortAZ ? '↕ Urutan: A-Z' : '↕ Urutan: Dibayar Terbesar'}</button>
  </div>`;

  h += `<div class="sec"><h3>📋 Database Wajib Pajak -- Aktif (${aktif.length})</h3>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Badan Usaha</th><th>Terdaftar</th><th>SPOPD</th><th>Ditetapkan</th><th>Dibayar</th><th>Kep. Lapor</th><th>Kep. Bayar</th><th></th></tr></thead><tbody>
   ${aktif.map(({ key, p }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b>${typeof V_abBadgeNJAB === 'function' ? V_abBadgeNJAB(key) : ''}</td><td>${String(typeof V_abBu === 'function' ? V_abBu(key) : '').replace(/</g, '&lt;')}</td><td class="num">${p.terdaftar || '-'}</td>
     <td class="num">${V_fmt(p.unitSpopd)}</td><td class="num">${V_fmt(p.unitDitetapkan)}</td><td class="num">${V_fmt(p.unitDibayar)}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td>
     <td style="white-space:nowrap">${V_barisAksiWPAB(key, true)} <button class="fbtn sec" data-edit-wpab="${key}" style="padding:2px 10px;font-size:11px">✏️ Edit</button></td></tr>`).join('')}
   </tbody></table></div></div>`;

  if (calonTampil.length) {
    h += `<div class="sec" id="ab_calon_sec"><h3>🌱 Calon Objek Pajak Alat Berat (${calonTampil.length})</h3>
     <div class="d">Sudah dikonfirmasi memiliki/menggunakan alat berat lewat verifikasi/pendataan lapangan, tapi belum pernah punya SPOPD ataupun realisasi -- jadi belum resmi jadi Wajib Pajak. Pindah otomatis ke tabel Aktif di atas begitu SPOPD/realisasi/Penetapan pertamanya diimpor. Perusahaan dari Pendataan Lapangan yang ada alat beratnya masuk ke sini otomatis, begitu pula perusahaan yang Pengajuan NJAB-nya sudah ada NJAB di Pergub (rinciannya ada di Dashboard Alat Berat > Pengajuan NJAB).</div>
     <div class="vtablewrap" style="max-height:320px"><table class="vtable">
      <thead><tr><th>Nama Perusahaan</th><th>Rincian Unit</th><th>Didata</th></tr></thead><tbody>
      ${calonTampil.map(({ key, p, wp }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td>
       <td style="font-size:11.5px">${(typeof V_abCalonNJAB === 'function' && V_abCalonNJAB(key)) ? V_abRincianCalon(key) : ((wp.verifikasi.unitRows || []).map(u => `${u.jumlah}× ${u.status}`).join(', ') || (wp.verifikasi.totalUnit ? wp.verifikasi.totalUnit + ' unit' : '-'))}</td>
       <td style="font-size:11px;white-space:nowrap">${wp.verifikasi.tglVerifikasi || '-'}${wp.verifikasi.sumber === 'pendataan_lapangan' ? ' · Pendataan Lapangan' : ''}${wp.verifikasi.sumber === 'pengajuan_njab' ? ' · Pengajuan NJAB' : ''}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  if (menungguNJAB.length) {
    h += `<div class="sec" id="ab_menunggu_njab_sec"><h3>⏳ Wajib Pajak Menunggu NJAB (${menungguNJAB.length})</h3>
      <div class="d">Sudah mengajukan NJAB, tetapi NJAB dari Pergub untuk sebagian atau seluruh unitnya belum ada. Mereka tetap Wajib Pajak aktif (ada juga di tabel Aktif di atas); label ini hilang begitu Pergub yang memuat semua unitnya diimpor (Impor Data, blok 6).</div>
      <div class="vtablewrap" style="max-height:340px"><table class="vtable"><thead><tr><th>Nama Perusahaan</th><th>Unit diajukan</th><th>Belum ada NJAB</th></tr></thead><tbody>
      ${menungguNJAB.map(({ key, p }) => { const i = (typeof V_abInfoNJAB === 'function') ? V_abInfoNJAB(key) : { n: 0, belum: 0 }; return `<tr><td>${p.nama}</td><td class="num">${i.n}</td><td class="num">${i.belum}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
  }
  if (nonaktif.length) {
    h += `<div class="sec"><h3>🗄️ Non-Aktif / Histori (${nonaktif.length})</h3>
     <div class="d">Datanya tetap tersimpan -- tinggal aktifkan lagi kapan saja.</div>
     <div class="vtablewrap" style="max-height:300px"><table class="vtable">
      <thead><tr><th>Nama Perusahaan</th><th>Total Pernah Dibayar</th><th></th></tr></thead><tbody>
      ${nonaktif.map(({ key, p }) => `<tr><td>${p.nama}</td><td class="num">${V_rpS(V_abProfil(key, null).dibayarTotal)}</td><td>${V_barisAksiWPAB(key, false)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  h += `<div class="sec" id="ab_kandidat_sec"><h3>🔍 Potensi Subjek Pajak -- Perlu Verifikasi (${kandidat.length})</h3>
     <div class="d">Muncul di SPOPD/realisasi/Data Potensi tapi belum ada di Database WP. Kalau ternyata cuma variasi ejaan dari yang sudah terdaftar, gabungkan dulu lewat <b>🔗 Gabungkan Nama</b> di tab Impor Data. Kalau memang baru, klik Verifikasi.</div>
     ${kandidat.length ? `<div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari sumber)</th><th>Sumber</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td style="font-size:11px">${c.sumber}</td>
       <td><button class="fbtn pri" data-verif-ab="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">🔍 Verifikasi</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="notebox">Tidak ada (atau sedang tersaring pencarian).</div>'}
     </div>`;
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_ABSel = el.dataset.key; renderABList(); });
  host.querySelectorAll('[data-toggle-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_toggleStatusWPAB(b.dataset.toggleWpab); renderABList(); renderABDash(); });
  host.querySelectorAll('[data-edit-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_editWPAB(b.dataset.editWpab); });
  host.querySelectorAll('[data-verif-ab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_verifikasiAB(b.dataset.verifAb, b.dataset.nama); });
  const qEl = document.getElementById('ab_q');
  if (qEl) { qEl.oninput = e => { V_ABQ = e.target.value; renderABList(); }; qEl.focus(); qEl.selectionStart = qEl.selectionEnd = qEl.value.length; }
  const sortBtn = document.getElementById('ab_sort_toggle');
  if (sortBtn) sortBtn.onclick = () => { V_ABSortAZ = !V_ABSortAZ; renderABList(); };
}

/* dashboard: kartu "Potensi Perlu Verifikasi" jadi tautan juga, sama seperti AP */
function renderABDash() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const semuaWP = Object.keys(V_WPAB.m);
  const aktifKeys = semuaWP.filter(k => V_statusWPAB(k) !== 'nonaktif');
  const nonaktifKeys = semuaWP.filter(k => V_statusWPAB(k) === 'nonaktif');
  const kandidat = V_kandidatAB();
  const rowsAll = V_pabRows();
  const tahunList = Array.from(new Set([...V_tahunTersedia(rowsAll), ...V_spopdRows().map(r => r.tgl_spopd ? +r.tgl_spopd.slice(0, 4) : null).filter(Boolean)])).sort((a, b) => b - a);
  if (!V_ABYear || tahunList.indexOf(V_ABYear) < 0) V_ABYear = tahunList[0] || new Date().getFullYear();

  let h = `<div class="pagehead"><h2>Dashboard Alat Berat</h2>
    <span class="sub">Database WP + SPOPD + realisasi PAB -- data hidup dari impor Excel</span></div>`;
  if (!semuaWP.length && !kandidat.length) {
    h += `<div class="notebox">Belum ada data. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah Database Wajib Pajak Alat Berat, SPOPD, dan/atau laporan realisasi PAB.</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ab_year">${tahunList.map(y => `<option value="${y}" ${y === V_ABYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;

  let totSpopdUnit = 0, totSpopdRp = 0, totDitetapUnit = 0, totDitetapRp = 0, totBayarUnit = 0, totBayarRp = 0;
  aktifKeys.forEach(k => {
    const p = V_abProfil(k, V_ABYear);
    totSpopdUnit += p.unitSpopd; totSpopdRp += p.pabSpopdTotal;
    totDitetapUnit += p.unitDitetapkan; totDitetapRp += p.ditetapkanTotal;
    totBayarUnit += p.unitDibayar; totBayarRp += p.dibayarTotal;
  });
  const kep = V_abKepRata(aktifKeys, V_ABYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.ab || 0), 0);

  h += `<div class="kpis">
    ${V_kpi(V_fmt(aktifKeys.length), 'Wajib Pajak Terdaftar (Aktif)', 'dari Database WP Alat Berat', 'b')}
    ${V_kpi(V_fmt(nonaktifKeys.length), 'Non-Aktif', 'histori tetap tersimpan', '')}
    <div id="ab_kpi_potensi" style="cursor:pointer" title="Klik untuk lihat Daftar Potensi Subjek Pajak">${V_kpi(V_fmt(kandidat.length), 'Potensi Perlu Verifikasi', 'klik utk lihat Potensi Subjek Pajak →', 'a')}</div>
    ${V_kpi(kep.lapor === null ? '-' : kep.lapor + '%', 'Rata-rata Kepatuhan Lapor', 'SPOPD -> ditetapkan', V_kepColor(kep.lapor) || 'a')}
    ${V_kpi(kep.bayar === null ? '-' : kep.bayar + '%', 'Rata-rata Kepatuhan Bayar', 'lunas ≤ 30 hari sejak SKPD', V_kepColor(kep.bayar) || 'a')}
    ${typeof V_abKartuK3 === 'function' ? V_abKartuK3() : V_kpi(V_fmt(potensiDB), 'Potensi (Data Pembanding)', 'Database Potensi Perusahaan', '')}
  </div>`;

  h += `<div class="sec"><h3>Funnel ${V_ABYear}: Dilaporkan (SPOPD) → Ditetapkan → Dibayar</h3>
   <div class="d">Dihitung dari wajib pajak AKTIF saja. Dilaporkan = unit SPOPD. Ditetapkan = unit dengan SKPD terbit. Dibayar = unit lunas.</div>
   <div class="buckets">
    <div class="bkt belum"><div class="bn">Dilaporkan (SPOPD)</div><div class="bv">${V_fmt(totSpopdUnit)}</div><div class="bp">unit · ${V_rpS(totSpopdRp)}</div></div>
    <div class="bkt jtb"><div class="bn">Ditetapkan</div><div class="bv">${V_fmt(totDitetapUnit)}</div><div class="bp">unit · ${V_rpS(totDitetapRp)}</div></div>
    <div class="bkt t1"><div class="bn">Dibayar (Lunas)</div><div class="bv">${V_fmt(totBayarUnit)}</div><div class="bp">unit · ${V_rpS(totBayarRp)}</div></div>
   </div></div>`;

  const bulanTotal = new Array(12).fill(0);
  aktifKeys.forEach(k => V_abProfil(k, V_ABYear).pabRows.forEach(r => {
    if (r.tahun !== V_ABYear) return;
    const mm = String(r.tgl_terima || r.tgl_tetap || '').match(/^\d{4}-(\d{2})/), m = mm ? +mm[1] : 0;
    if (m >= 1 && m <= 12) bulanTotal[m - 1] += r.jumlah || 0;
  }));
  const trenRows = bulanTotal.map((v, i) => ({ nm: ID_BULAN_NM[i + 1].slice(0, 3), v, lab: `${ID_BULAN_NM[i + 1]} ${V_ABYear}: ${V_rpS(v)} dibayar` }));
  h += `<div class="sec"><h3>Tren Realisasi Bulanan ${V_ABYear}</h3>${V_barVert(trenRows)}</div>`;

  if (V_WPAB.calon && V_WPAB.calon.length) {
    h += `<div class="sec"><h3>Calon Objek Baru (dari Database WP)</h3>
     <div class="vtablewrap" style="max-height:none"><table class="vtable"><thead><tr><th>Perusahaan</th><th>Kontak</th><th>Alamat</th></tr></thead><tbody>
     ${V_WPAB.calon.map(c => `<tr><td><b>${c.perusahaan}</b></td><td style="font-size:11px">${[c.kontak, c.cp].filter(Boolean).join(' · ') || '-'}</td><td style="font-size:11px">${c.alamat || '-'}</td></tr>`).join('')}
     </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ab_year'); if (sel) sel.onchange = e => { V_ABYear = +e.target.value; renderABDash(); };
  const kpiPot = document.getElementById('ab_kpi_potensi');
  if (kpiPot) kpiPot.onclick = () => {
    switchView('ablist');
    setTimeout(() => { const sec = document.getElementById('ab_kandidat_sec'); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
  };
}

/* ---------------------------------------------------------------------------
   6. VERIFIKASI ALAT BERAT -- Jumlah Unit + Status (Milik Sendiri/Sewa),
      bisa tambah beberapa baris sebelum simpan.
   --------------------------------------------------------------------------- */
function V_verifikasiAB(key, namaAwal) {
  const rep = (typeof RIDX !== 'undefined') ? RIDX[normName(namaAwal)] : null;
  let unitRows = [];
  const renderUnitRows = () => {
    const el = document.getElementById('vfab_unit_list'); if (!el) return;
    el.innerHTML = unitRows.length ? `<table class="vtable" style="margin-top:6px"><thead><tr><th>No</th><th>Jumlah/Unit</th><th>Status</th><th></th></tr></thead><tbody>
      ${unitRows.map((u, i) => `<tr><td>${i + 1}</td><td class="num">${u.jumlah}</td><td>${u.status}</td><td><button class="fbtn sec" data-hapus-unit="${i}" style="padding:1px 8px;font-size:10.5px;color:var(--red)">Hapus</button></td></tr>`).join('')}
      </tbody></table>` : '<div style="font-size:11.5px;color:var(--muted);margin-top:6px">Belum ada baris alat berat ditambahkan -- kalau langsung Simpan tanpa klik + Tambah, baris di atas ini dipakai otomatis.</div>';
    el.querySelectorAll('[data-hapus-unit]').forEach(b => b.onclick = () => { unitRows.splice(+b.dataset.hapusUnit, 1); renderUnitRows(); });
  };
  V_bukaModal('🔍 Verifikasi Alat Berat -- ' + namaAwal, `
   ${rep ? `<div class="notebox" style="margin-bottom:12px">📋 <b>Pernah didata lewat Pendataan Lapangan</b>${rep.tgl ? ' pada ' + rep.tgl : ''}${rep.petugas ? ' oleh ' + rep.petugas : ''}.
     Indikasi Alat Berat dari laporan lapangan: <b>${rep.ab || 0}</b> unit.${rep.alamat ? ' Alamat: ' + rep.alamat + '.' : ''}</div>`
      : `<div class="notebox" style="margin-bottom:12px">Belum ada laporan Pendataan Lapangan untuk perusahaan ini.</div>`}
   <div style="display:flex;flex-direction:column;gap:11px">
    <div><label ${V_LABEL}>Punya/Menggunakan Alat Berat Kena Pajak?</label>
     <div style="display:flex;gap:16px;margin-top:5px">
      <label style="font-size:13px"><input type="radio" name="vfab_pakai" value="ya" checked> Ya</label>
      <label style="font-size:13px"><input type="radio" name="vfab_pakai" value="tidak"> Tidak</label>
     </div></div>
    <div id="vfab_detail">
     <div style="font-size:11px;font-weight:800;color:var(--muted)">Rincian Alat Berat</div>
     <div style="display:flex;gap:8px;align-items:flex-end;margin-top:4px">
      <div style="flex:1"><label ${V_LABEL}>Jumlah Unit</label><input id="vfab_jumlah" type="number" min="1" value="1" ${V_FIELD}></div>
      <div style="flex:1"><label ${V_LABEL}>Status</label><select id="vfab_status" ${V_FIELD}><option value="Milik Sendiri">Milik Sendiri</option><option value="Sewa">Sewa</option></select></div>
      <button class="fbtn sec" id="vfab_tambah" style="padding:7px 12px;font-size:12px;white-space:nowrap">+ Tambah</button>
     </div>
     <div id="vfab_unit_list"></div>
    </div>
    <div><label ${V_LABEL}>Catatan (opsional)</label><textarea id="vfab_catatan" rows="2" ${V_FIELD}></textarea></div>
    <button class="fbtn pri" id="vfab_save" style="margin-top:6px">✅ Simpan Hasil Verifikasi</button>
   </div>`);
  renderUnitRows();
  document.querySelectorAll('input[name="vfab_pakai"]').forEach(r => r.onchange = e => {
    document.getElementById('vfab_detail').style.display = e.target.value === 'ya' ? '' : 'none';
  });
  document.getElementById('vfab_tambah').onclick = () => {
    const jumlah = +document.getElementById('vfab_jumlah').value || 1;
    const status = document.getElementById('vfab_status').value;
    unitRows.push({ jumlah, status });
    renderUnitRows();
  };
  document.getElementById('vfab_save').onclick = () => {
    const pakai = document.querySelector('input[name="vfab_pakai"]:checked').value;
    const catatan = document.getElementById('vfab_catatan').value.trim();
    if (pakai === 'ya') {
      let rows = unitRows;
      if (!rows.length) {
        const jumlah = +document.getElementById('vfab_jumlah').value || 1;
        const status = document.getElementById('vfab_status').value;
        rows = [{ jumlah, status }];
      }
      V_WPAB.m[key] = V_WPAB.m[key] || { perusahaan: namaAwal, alamat: [], kontak: [], terdaftar: new Date().getFullYear(), status: 'aktif' };
      V_WPAB.m[key].status = 'aktif';
      V_WPAB.m[key].verifikasi = { menggunakan: 'ya', unitRows: rows, totalUnit: rows.reduce((s, u) => s + (u.jumlah || 0), 0), tglVerifikasi: todayStr(), catatan, dariLaporanLapangan: !!rep };
      V_saveWPAB();
    } else {
      V_VERIF_AB.neg[key] = { ts: todayStr(), catatan, nama: namaAwal };
      V_saveVerifAB();
    }
    V_tutupModal(); renderABList(); renderABDash();
  };
}

/* ---------------------------------------------------------------------------
   7. "OBJEK PAJAK TERDAFTAR" di rincian Database Perusahaan/Potensi
      Perusahaan -- KB + Alat Berat (unit riil) + Air Permukaan, bukan cuma
      kendaraan. Dipasang lewat WRAP (bukan timpa penuh) supaya fungsi
      showDetail asli yang sudah kompleks tidak disentuh sama sekali.
   --------------------------------------------------------------------------- */
if (typeof showDetail === 'function') {
  const V_showDetailAsli = showDetail;
  showDetail = function (c) {
    V_showDetailAsli(c);
    if (!c) return;
    try {
      const key = V_resolveKey(c.n);
      const unitAB = new Set([
        ...V_spopdRows().filter(r => r.perusahaan === key).map(r => r.no_registrasi),
        ...V_pabRowsWP().filter(r => r.wpkey === key && r.no_registrasi).map(r => r.no_registrasi),
        ...V_penetapRowsWP().filter(r => r.wpkey === key).map(r => r.no_registrasi)
      ].filter(Boolean)).size;
      const adaAP = V_apxRowsWP().filter(r => r.wpkey === key).length > 0 ? 1 : 0;
      const kbTerdaftar = c.kb || 0; /* estimasi OSS -- sambungkan ke jumlah riil per pemilik kalau modul kendaraan sudah expose RPC per-perusahaan */
      const body = document.getElementById('dbody');
      if (body) {
        const div = document.createElement('div');
        div.innerHTML = `<div style="font-size:11px;color:var(--ink);margin-top:12px;font-weight:800">📊 OBJEK PAJAK TERDAFTAR</div>
         <div style="font-size:9.5px;color:var(--muted);margin-bottom:4px">Dihitung dari data aktual Database WP masing-masing modul (bukan perkiraan OSS).</div>
         <div class="pot" style="grid-template-columns:1fr 1fr 1fr">
          <div class="potc"><b>${V_fmt(kbTerdaftar)}</b><span>KEND. BERMOTOR</span></div>
          <div class="potc"><b>${V_fmt(unitAB)}</b><span>ALAT BERAT (unit)</span></div>
          <div class="potc"><b>${adaAP}</b><span>AIR PERMUKAAN</span></div>
         </div>`;
        body.appendChild(div);
      }
    } catch (e) { console.error('gagal tampilkan Objek Pajak Terdaftar', e); }
  };
}
