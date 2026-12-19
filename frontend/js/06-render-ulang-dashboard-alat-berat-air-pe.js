/* ============================================================================
   RENDER ULANG DASHBOARD ALAT BERAT & AIR PERMUKAAN
   ----------------------------------------------------------------------------
   Menimpa renderABDash/renderABList/renderABDetail/renderABImp dan
   renderAPDash/renderAPList/renderAPDetail/renderAPImp dari modul sebelumnya
   supaya memakai Database Wajib Pajak (identitas) + SPOPD sebagai sumber
   utama daftar wajib pajak, bukan cuma hasil transaksi.
   ============================================================================ */

function V_abKepRata(keys, tahun) {
  const lp = [], by = [];
  keys.forEach(k => { const p = V_abProfil(k, tahun); if (p.kepLapor !== null) lp.push(p.kepLapor); if (p.kepBayar !== null) by.push(p.kepBayar); });
  return {
    lapor: lp.length ? Math.round(lp.reduce((s, x) => s + x, 0) / lp.length) : null,
    bayar: by.length ? Math.round(by.reduce((s, x) => s + x, 0) / by.length) : null
  };
}
function V_apKepRata(keys, tahun) {
  const lp = [], by = [];
  keys.forEach(k => { const p = V_apProfil(k, tahun); if (p.kepLapor !== null) lp.push(p.kepLapor); if (p.kepBayar !== null) by.push(p.kepBayar); });
  return {
    lapor: lp.length ? Math.round(lp.reduce((s, x) => s + x, 0) / lp.length) : null,
    bayar: by.length ? Math.round(by.reduce((s, x) => s + x, 0) / by.length) : null
  };
}
function V_kepColor(p) { if (p === null) return ''; return p >= 80 ? 'g' : (p >= 50 ? 'a' : 'r'); }
function V_kepTag(p) { if (p === null) return '<span class="tag" style="background:#94A3B8">Tidak ada data</span>'; return `<span class="tag ${p >= 80 ? 'ok' : (p >= 50 ? 'soon' : 'late')}">${p}%</span>`; }
const V_HINT_SCROLL = `<div style="font-size:10.5px;color:var(--muted);margin-bottom:6px">↔ Kalau layar sempit, geser tabel di bawah ke kanan untuk lihat kolom lainnya.</div>`;

/* ---------------------------------------------------------------------------
   PANEL GABUNG NAMA PERUSAHAAN (dipakai di tab Impor Data, AB & AP)
   --------------------------------------------------------------------------- */
function V_htmlAliasPanel(prefix, saran) {
  let h = `<div class="sec"><h3>🔗 Gabungkan Nama Perusahaan yang Sama</h3>
   <div class="d">Kalau satu perusahaan tertulis beda-beda di file sumber (mis. "Perumdam Tirta Kencana" vs "...Kota Samarinda"), gabungkan di sini. Berlaku langsung ke semua dashboard tanpa mengubah file Excel aslinya.</div>`;
  if (saran.length) {
    h += `<div class="notebox" style="margin-bottom:10px"><b>Kemungkinan duplikat terdeteksi -- cek dulu sebelum menggabungkan:</b>
     ${saran.map((g, i) => `<div style="margin-top:8px">${g.map(x => x.nama).join(' <b>≈</b> ')}
       <button class="fbtn sec" data-saran="${i}" style="margin-left:8px;padding:2px 10px;font-size:11px">Gabungkan semua</button></div>`).join('')}
     </div>`;
  }
  h += `<div class="vbar" style="align-items:flex-end;gap:10px">
    <div style="flex:1 1 220px"><label style="font-size:10.5px">Nama Kanonik (yang dipakai)</label><input id="${prefix}_kanon" type="text" placeholder="mis. Perumda Tirta Kencana Samarinda"></div>
    <div style="flex:1 1 260px"><label style="font-size:10.5px">Nama Variasi (pisahkan dengan koma)</label><input id="${prefix}_variasi" type="text" placeholder="Perumdam Tirta Kencana, Perumdam Tirta Kencana Kota Samarinda"></div>
    <button class="fbtn pri" id="${prefix}_gabung">🔗 Gabungkan</button>
   </div>`;
  const daftarAlias = Object.keys(V_ALIAS.nama);
  if (daftarAlias.length) {
    h += `<div class="vtablewrap" style="max-height:240px;margin-top:12px"><table class="vtable">
     <thead><tr><th>Nama Kanonik</th><th>Variasi Digabung</th><th></th></tr></thead><tbody>
     ${daftarAlias.map(k => { const variasi = Object.keys(V_ALIAS.alias).filter(v => V_ALIAS.alias[v] === k);
       return `<tr><td><b>${V_ALIAS.nama[k]}</b></td><td style="font-size:11px">${variasi.join(', ') || '-'}</td>
        <td><button class="fbtn sec" data-hapus-alias="${k}" style="padding:2px 8px;font-size:11px;color:var(--red)">Batalkan</button></td></tr>`; }).join('')}
     </tbody></table></div>`;
  }
  h += `</div>`;
  return h;
}
function V_wireAliasPanel(prefix, saran, rerenderFns) {
  const kanon = document.getElementById(prefix + '_kanon'), variasi = document.getElementById(prefix + '_variasi'), btn = document.getElementById(prefix + '_gabung');
  const jalankanUlang = () => rerenderFns.forEach(fn => { if (typeof window[fn] === 'function') window[fn](); });
  if (btn) btn.onclick = () => {
    const kn = kanon.value.trim(), vs = variasi.value.split(',').map(s => s.trim()).filter(Boolean);
    if (!kn || !vs.length) { alert('Isi nama kanonik dan minimal satu nama variasi (pisahkan dengan koma).'); return; }
    V_gabungkanNama(kn, vs); kanon.value = ''; variasi.value = ''; jalankanUlang();
  };
  document.querySelectorAll('[data-saran]').forEach(b => { b.onclick = () => { const g = saran[+b.dataset.saran]; V_gabungkanNama(g[0].nama, g.slice(1).map(x => x.nama)); jalankanUlang(); }; });
  document.querySelectorAll('[data-hapus-alias]').forEach(b => { b.onclick = () => { V_hapusAlias(b.dataset.hapusAlias); jalankanUlang(); }; });
}

/* ---------------------------------------------------------------------------
   DASHBOARD ALAT BERAT
   --------------------------------------------------------------------------- */
function renderABDash() {
  const host = document.getElementById('abdashwrap'); if (!host) return;
  const universe = Array.from(V_abUniverse());
  const rowsAll = V_pabRows();
  const tahunList = Array.from(new Set([...V_tahunTersedia(rowsAll), ...V_spopdRows().map(r => r.tgl_spopd ? +r.tgl_spopd.slice(0, 4) : null).filter(Boolean)])).sort((a, b) => b - a);
  if (!V_ABYear || tahunList.indexOf(V_ABYear) < 0) V_ABYear = tahunList[0] || new Date().getFullYear();

  let h = `<div class="pagehead"><h2>Dashboard Alat Berat</h2>
    <span class="sub">Wajib pajak dari Database WP + SPOPD + realisasi PAB -- data hidup dari impor Excel</span></div>`;
  if (!universe.length) {
    h += `<div class="notebox">Belum ada data. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah Database Wajib Pajak Alat Berat, SPOPD, dan/atau laporan realisasi PAB.</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ab_year">${tahunList.map(y => `<option value="${y}" ${y === V_ABYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;

  let totSpopdUnit = 0, totSpopdRp = 0, totDitetapUnit = 0, totDitetapRp = 0, totBayarUnit = 0, totBayarRp = 0;
  universe.forEach(k => { const p = V_abProfil(k, V_ABYear);
    totSpopdUnit += p.unitSpopd; totSpopdRp += p.pabSpopdTotal;
    totDitetapUnit += p.unitDitetapkan; totDitetapRp += p.ditetapkanTotal;
    totBayarUnit += p.unitDibayar; totBayarRp += p.dibayarTotal; });
  const kep = V_abKepRata(universe, V_ABYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.ab || 0), 0);

  h += `<div class="kpis">
    ${V_kpi(V_fmt(universe.length), 'Wajib Pajak Alat Berat', 'Database WP + SPOPD + realisasi', 'b')}
    ${V_kpi(V_fmt(potensiDB), 'Potensi (Data Pembanding)', 'Database Potensi Perusahaan (dinas lain/lapangan)', '')}
    ${V_kpi(kep.lapor === null ? '-' : kep.lapor + '%', 'Rata-rata Kepatuhan Lapor', 'SPOPD -> ditetapkan tepat', V_kepColor(kep.lapor) || 'a')}
    ${V_kpi(kep.bayar === null ? '-' : kep.bayar + '%', 'Rata-rata Kepatuhan Bayar', 'ditetapkan -> lunas', V_kepColor(kep.bayar) || 'a')}
  </div>`;

  h += `<div class="sec"><h3>Funnel ${V_ABYear}: Dilaporkan (SPOPD) → Ditetapkan → Dibayar</h3>
   <div class="d">Dilaporkan = unit terdaftar via SPOPD tahun ${V_ABYear}. Ditetapkan = unit dengan SKPD/pokok pajak terbit (dari realisasi). Dibayar = unit yang sudah lunas.</div>
   <div class="buckets">
    <div class="bkt belum"><div class="bn">Dilaporkan (SPOPD)</div><div class="bv">${V_fmt(totSpopdUnit)}</div><div class="bp">unit · ${V_rpS(totSpopdRp)}</div></div>
    <div class="bkt jtb"><div class="bn">Ditetapkan</div><div class="bv">${V_fmt(totDitetapUnit)}</div><div class="bp">unit · ${V_rpS(totDitetapRp)}</div></div>
    <div class="bkt t1"><div class="bn">Dibayar (Lunas)</div><div class="bv">${V_fmt(totBayarUnit)}</div><div class="bp">unit · ${V_rpS(totBayarRp)}</div></div>
   </div></div>`;

  const trenRows = tahunList.slice().sort((a, b) => a - b).map(y => {
    const t = universe.reduce((s, k) => s + V_abProfil(k, y).dibayarTotal, 0);
    return { nm: String(y), v: t, lab: `${y}: ${V_rpS(t)} dibayar` };
  });
  h += `<div class="sec"><h3>Tren Realisasi per Tahun</h3>${V_barVert(trenRows)}</div>`;

  if (V_WPAB.calon && V_WPAB.calon.length) {
    h += `<div class="sec"><h3>Calon Objek Baru (Belum Terdaftar SPOPD)</h3>
     <div class="d">Dari Database WP Alat Berat, sheet "Calon Objek Baru" -- belum punya SPOPD/realisasi.</div>
     <div class="vtablewrap" style="max-height:none"><table class="vtable"><thead><tr><th>Perusahaan</th><th>Kontak</th><th>Alamat</th></tr></thead><tbody>
     ${V_WPAB.calon.map(c => `<tr><td><b>${c.perusahaan}</b></td><td style="font-size:11px">${[c.kontak, c.cp].filter(Boolean).join(' · ') || '-'}</td><td style="font-size:11px">${c.alamat || '-'}</td></tr>`).join('')}
     </tbody></table></div></div>`;
  }
  const belumSpopd = universe.filter(k => V_abProfil(k, null).unitSpopd === 0);
  if (belumSpopd.length) {
    h += `<div class="sec"><h3>Terdaftar Tapi Belum Ada SPOPD</h3>
     <div class="d">${belumSpopd.length} wajib pajak ada di Database WP tapi belum ditemukan unit SPOPD-nya.</div>
     <div style="font-size:12px;line-height:1.9">${belumSpopd.slice(0, 25).map(k => `<span class="tag late" style="margin:2px 4px 2px 0">${V_abProfil(k, null).nama}</span>`).join('')}</div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ab_year'); if (sel) sel.onchange = e => { V_ABYear = +e.target.value; renderABDash(); };
}

function renderABList() {
  const host = document.getElementById('ablistwrap'); if (!host) return;
  const universe = Array.from(V_abUniverse());
  if (!universe.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Alat Berat / SPOPD / realisasi PAB dulu di tab Impor Data.</div>'; return; }
  if (V_ABSel) { renderABDetail(host); return; }
  if (!V_ABYear) V_ABYear = new Date().getFullYear();

  const rows = universe.map(k => ({ key: k, p: V_abProfil(k, V_ABYear) })).sort((a, b) => b.p.dibayarTotal - a.p.dibayarTotal);
  let h = `<div class="pagehead"><h2>Daftar Wajib Pajak Alat Berat</h2><span class="sub">Tahun ${V_ABYear} -- klik baris untuk profil lengkap</span></div>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Terdaftar</th><th>SPOPD</th><th>Ditetapkan</th><th>Dibayar</th><th>Kep. Lapor</th><th>Kep. Bayar</th></tr></thead><tbody>
   ${rows.map(({ key, p }) => `<tr class="drill" data-key="${key}" style="cursor:pointer">
     <td><b>${p.nama}</b></td><td class="num">${p.terdaftar || '-'}</td>
     <td class="num">${V_fmt(p.unitSpopd)}</td><td class="num">${V_fmt(p.unitDitetapkan)}</td><td class="num">${V_fmt(p.unitDibayar)}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td></tr>`).join('')}
   </tbody></table></div>`;
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_ABSel = el.dataset.key; renderABList(); });
}
function renderABDetail(host) {
  const p = V_abProfil(V_ABSel, null);
  if (!p.spopdRows.length && !p.pabRows.length && !V_WPAB.m[V_ABSel]) { V_ABSel = null; renderABList(); return; }
  const tahunList = Array.from(new Set([...p.pabRows.map(r => r.tahun), ...p.spopdRows.map(r => r.tgl_spopd ? +r.tgl_spopd.slice(0, 4) : null)].filter(Boolean))).sort((a, b) => b - a);

  let h = `<div class="back" id="ab_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${p.nama}</h2><span class="sub">${p.alamat || '-'}${p.terdaftar ? ' · Terdaftar sejak ' + p.terdaftar : ''}</span></div>`;
  if (p.kontak && p.kontak.length) {
    h += `<div style="font-size:12px;margin-bottom:10px">Kontak: ${p.kontak.map(k => `<span class="tag due" style="margin-right:6px">${[k.cp, k.tel].filter(Boolean).join(' · ')}</span>`).join('')}</div>`;
  }
  h += `<div class="kpis">
   ${V_kpi(V_fmt(p.potensi), 'Potensi (Data Pembanding)', 'Database Potensi Perusahaan', '')}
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
  if (p.pabRows.length) {
    h += `<div class="sec"><h3>Rincian Realisasi Pembayaran</h3>
     <div class="vtablewrap" style="max-height:420px"><table class="vtable">
      <thead><tr><th>Tgl Terima</th><th>No Registrasi</th><th>Jenis</th><th>Pokok</th><th>Denda</th><th>Jumlah</th></tr></thead><tbody>
      ${p.pabRows.sort((a, b) => (b.tgl_terima || '').localeCompare(a.tgl_terima || '')).map(r => `<tr><td>${r.tgl_terima || '-'}</td><td>${r.no_registrasi || '-'}</td><td>${r.jenis || '-'}</td>
        <td class="num">${V_rpS(r.pokok)}</td><td class="num">${V_rpS(r.denda)}</td><td class="num">${V_rpS(r.jumlah)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  document.getElementById('ab_back').onclick = () => { V_ABSel = null; renderABList(); };
}

function renderABImp() {
  const host = document.getElementById('abimpwrap'); if (!host) return;
  let h = `<div class="pagehead"><h2>Impor Data -- Alat Berat</h2>
    <span class="sub">Tiga jenis berkas: Database Wajib Pajak (identitas), SPOPD (pendaftaran per unit), dan Laporan Realisasi (pembayaran)</span></div>`;
  h += `<div class="sec"><h3>1 · Database Wajib Pajak Alat Berat (identitas)</h3>
   <div class="d">Kolom: Perusahaan, Kontak, Terdaftar (tahun), Person, Alamat -- sheet "Calon Objek Baru" ikut terbaca kalau ada.</div>
   <div class="vbar"><input type="file" id="ab_wp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_wp_hasil"></div></div>`;
  h += `<div class="sec"><h3>2 · SPOPD Alat Berat (pendaftaran per unit)</h3>
   <div class="d">Kolom: Nama Pemilik, Alamat, Nomor Registrasi, Merek/Type/Jenis, NJAB, Tanggal SPOPD, PAB -- ini sumber "jumlah dilaporkan" &amp; tanggal lapor.</div>
   <div class="vbar"><input type="file" id="ab_spopd_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_spopd_hasil"></div></div>`;
  h += `<div class="sec"><h3>3 · Laporan Realisasi PAB (pembayaran)</h3>
   <div class="d">Kolom: Nama Perusahaan/Wajib Pajak, Tanggal Penetapan/Penerimaan, No Registrasi, Pokok, Denda, Sanksi, Jumlah.</div>
   <div class="vbar"><input type="file" id="ab_imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ab_imp_hasil"></div></div>`;
  const riwayat = [
    ...V_WPAB.riwayat.map(r => ({ ...r, jenis: 'Database WP' })),
    ...V_SPOPD.riwayat.map(r => ({ ...r, jenis: 'SPOPD' })),
    ...V_PAB.riwayat.map(r => ({ ...r, jenis: 'Realisasi' }))
  ];
  h += `<div class="sec"><h3>📜 Riwayat Impor</h3>
   ${riwayat.length ? `<div class="vtablewrap" style="max-height:300px"><table class="vtable">
     <thead><tr><th>Waktu</th><th>Jenis</th><th>Berkas</th><th>Tersimpan</th></tr></thead><tbody>
     ${riwayat.slice().reverse().map(r => `<tr><td>${r.ts}</td><td><span class="tag due">${r.jenis}</span></td><td>${r.file}</td>
       <td class="num">${V_fmt(r.valid !== undefined ? r.valid : (r.n || 0))}</td></tr>`).join('')}
     </tbody></table></div>
     <button class="fbtn sec" id="ab_imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan seluruh data Alat Berat (WP + SPOPD + realisasi)</button>`
    : '<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>'}</div>`;
  const saranAB = V_saranDuplikat(Array.from(V_abUniverse()), V_WPAB.m);
  h += V_htmlAliasPanel('abal', saranAB);
  host.innerHTML = h;
  document.getElementById('ab_wp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importWPAB(f); e.target.value = ''; };
  document.getElementById('ab_spopd_file').onchange = e => { const f = e.target.files[0]; if (f) V_importSPOPD(f); e.target.value = ''; };
  document.getElementById('ab_imp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importPAB(f); e.target.value = ''; };
  const cl = document.getElementById('ab_imp_clear');
  if (cl) cl.onclick = () => { if (confirm('Hapus SEMUA data Alat Berat (Database WP, SPOPD, dan realisasi)?')) { V_PAB = { tx: {}, riwayat: [] }; V_WPAB = { m: {}, calon: [], riwayat: [] }; V_SPOPD = { tx: {}, riwayat: [] }; V_savePAB(); V_saveWPAB(); V_saveSPOPD(); renderABImp(); renderABDash(); renderABList(); } };
  V_wireAliasPanel('abal', saranAB, ['renderABImp', 'renderABDash', 'renderABList']);
}

/* ---------------------------------------------------------------------------
   DASHBOARD AIR PERMUKAAN
   --------------------------------------------------------------------------- */
function renderAPDash() {
  const host = document.getElementById('apdashwrap'); if (!host) return;
  const universe = Array.from(V_apUniverse());
  const rowsAll = V_apxRows();
  const tahunList = V_tahunTersedia(rowsAll);
  if (!V_APYear || tahunList.indexOf(V_APYear) < 0) V_APYear = tahunList[0] || new Date().getFullYear();

  let h = `<div class="pagehead"><h2>Dashboard Air Permukaan</h2>
    <span class="sub">Wajib pajak dari Database WP + realisasi bulanan -- data hidup dari impor Excel</span></div>`;
  if (!universe.length) {
    h += `<div class="notebox">Belum ada data. Buka tab <b>⬆️ Impor Data</b> untuk mengunggah Database Wajib Pajak Air Permukaan dan/atau laporan realisasi bulanan.</div>`;
    host.innerHTML = h; return;
  }
  h += `<div class="vbar" style="margin-bottom:12px"><label style="font-size:11px;font-weight:800;color:var(--muted)">Tahun</label>
    <select id="ap_year">${tahunList.map(y => `<option value="${y}" ${y === V_APYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>`;

  const agg = V_apxAggPerusahaan(V_APYear);
  const totalJumlah = agg.reduce((s, a) => s + a.jumlah, 0);
  const kep = V_apKepRata(universe, V_APYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.air || 0), 0);
  h += `<div class="kpis">
    ${V_kpi(V_fmt(universe.length), 'Wajib Pajak Air Permukaan', 'Database WP + realisasi', 'b')}
    ${V_kpi(V_fmt(agg.length), 'Realisasi Tahun ' + V_APYear, 'perusahaan membayar tahun ini', 'g')}
    ${V_kpi(V_rpS(totalJumlah), 'Total Realisasi ' + V_APYear, 'pokok + denda diterima', 'g')}
    ${V_kpi(kep.lapor === null ? '-' : kep.lapor + '%', 'Rata-rata Kepatuhan Lapor', 'maks. tgl 10 tiap bulan', V_kepColor(kep.lapor) || 'a')}
    ${V_kpi(kep.bayar === null ? '-' : kep.bayar + '%', 'Rata-rata Kepatuhan Bayar', '15 hari kerja setelah penetapan', V_kepColor(kep.bayar) || 'a')}
    ${V_kpi(V_fmt(potensiDB), 'Potensi Objek (Database Potensi)', 'sumber: field Air Permukaan per perusahaan', '')}
  </div>`;

  const bulRows = [];
  for (let m = 1; m <= 12; m++) {
    const rr = V_apxRows().filter(r => r.tahun === V_APYear && r.bulan === m);
    const j = rr.reduce((s, r) => s + r.jumlah, 0);
    bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]} ${V_APYear}: ${V_rpS(j)}` });
  }
  h += `<div class="sec"><h3>Tren Realisasi Bulanan ${V_APYear}</h3><div class="d">Hijau = naik dari bulan sebelumnya, merah = turun.</div>${V_barVert(bulRows)}</div>`;

  const belum = universe.filter(k => { const p = V_apProfil(k, V_APYear); return !p.rows.length; });
  if (belum.length) {
    h += `<div class="sec"><h3>Belum Realisasi Tahun ${V_APYear}</h3>
      <div class="d">${belum.length} wajib pajak (dari Database WP atau histori AP) belum tercatat bayar tahun ini.</div>
      <div style="font-size:12px;line-height:1.9">${belum.slice(0, 25).map(k => `<span class="tag late" style="margin:2px 4px 2px 0">${V_apProfil(k, null).nama}</span>`).join('')}</div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ap_year'); if (sel) sel.onchange = e => { V_APYear = +e.target.value; renderAPDash(); };
}

function renderAPList() {
  const host = document.getElementById('aplistwrap'); if (!host) return;
  const universe = Array.from(V_apUniverse());
  if (!universe.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Air Permukaan / realisasi dulu di tab Impor Data.</div>'; return; }
  if (V_APSel) { renderAPDetail(host); return; }
  if (!V_APYear) V_APYear = new Date().getFullYear();

  const rows = universe.map(k => ({ key: k, p: V_apProfil(k, V_APYear) })).sort((a, b) => b.p.rows.reduce((s, r) => s + r.jumlah, 0) - a.p.rows.reduce((s, r) => s + r.jumlah, 0));
  let h = `<div class="pagehead"><h2>Daftar Wajib Pajak Air Permukaan</h2><span class="sub">Tahun ${V_APYear} -- klik baris untuk profil lengkap</span></div>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Metode</th><th>Rata² Pemakaian/Bulan</th><th>Realisasi ${V_APYear}</th><th>Kep. Lapor</th><th>Kep. Bayar</th></tr></thead><tbody>
   ${rows.map(({ key, p }) => `<tr class="drill" data-key="${key}" style="cursor:pointer">
     <td><b>${p.nama}</b></td><td><span class="tag due">${p.metode}</span></td>
     <td class="num">${V_fmt(Math.round(p.rataRataBulanan))}</td>
     <td class="num">${V_rpS(p.rows.reduce((s, r) => s + r.jumlah, 0))}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td></tr>`).join('')}
   </tbody></table></div>`;
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_APSel = el.dataset.key; renderAPList(); });
}
function renderAPDetail(host) {
  const p = V_apProfil(V_APSel, null);
  if (!p.rowsAll.length && !V_WPAP.m[V_APSel]) { V_APSel = null; renderAPList(); return; }
  const tahunList = V_tahunTersedia(p.rowsAll);
  const tYear = tahunList[0] || new Date().getFullYear();
  const rowsTahun = p.rowsAll.filter(r => r.tahun === tYear).sort((a, b) => a.bulan - b.bulan);
  const bulRows = []; for (let m = 1; m <= 12; m++) { const rr = rowsTahun.filter(r => r.bulan === m); const j = rr.reduce((s, r) => s + r.jumlah, 0); bulRows.push({ nm: ID_BULAN_NM[m].slice(0, 3), v: j, lab: `${ID_BULAN_NM[m]}: ${V_rpS(j)}` }); }

  let h = `<div class="back" id="ap_back">‹ Kembali ke daftar</div>
   <div class="pagehead"><h2>${p.nama}</h2><span class="sub">${p.alamat || '-'} · Metode: <span class="tag due">${p.metode}</span></span></div>`;
  if (p.kontak && p.kontak.length) h += `<div style="font-size:12px;margin-bottom:10px">Kontak: ${p.kontak.map(k => `<span class="tag due" style="margin-right:6px">${[k.cp, k.tel].filter(Boolean).join(' · ')}</span>`).join('')}</div>`;
  h += `<div class="kpis">
   ${V_kpi(V_fmt(Math.round(p.rataRataBulanan)), 'Rata-rata Pemakaian/Bulan', 'seluruh histori tercatat', '')}
   ${V_kpi(p.kepLapor === null ? '-' : p.kepLapor + '%', 'Kepatuhan Lapor', p.nLaporTelat + ' kali telat dari histori', V_kepColor(p.kepLapor) || 'a')}
   ${V_kpi(p.kepBayar === null ? '-' : p.kepBayar + '%', 'Kepatuhan Bayar', p.nBayarTelat + ' kali telat dari histori', V_kepColor(p.kepBayar) || 'a')}
  </div>`;
  h += `<div class="sec"><h3>Tren Bulanan ${tYear}</h3>${V_barVert(bulRows)}</div>`;
  h += `<div class="sec"><h3>Rincian per Bulan -- Pemakaian &amp; Kepatuhan</h3>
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

function renderAPImp() {
  const host = document.getElementById('apimpwrap'); if (!host) return;
  let h = `<div class="pagehead"><h2>Impor Data -- Air Permukaan</h2>
    <span class="sub">Dua jenis berkas: Database Wajib Pajak (identitas &amp; metode ukur) dan laporan realisasi bulanan</span></div>`;
  h += `<div class="sec"><h3>1 · Database Wajib Pajak Air Permukaan (identitas)</h3>
   <div class="d">Kolom: Perusahaan, Metode Ukur (Taksasi/Flowmeter), Nomor Telepon, Contact Person.</div>
   <div class="vbar"><input type="file" id="ap_wp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ap_wp_hasil"></div></div>`;
  h += `<div class="sec"><h3>2 · Laporan Realisasi Bulanan</h3>
   <div class="d">Kolom: Nama Perusahaan, Tanggal Penetapan/Penerimaan, Media Transaksi, Pemakaian, Alat Ukur, Volume, Pokok, Denda, Jumlah.</div>
   <div class="vbar"><input type="file" id="ap_imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px"></div>
   <div id="ap_imp_hasil"></div></div>`;
  const riwayat = [...V_WPAP.riwayat.map(r => ({ ...r, jenis: 'Database WP' })), ...V_APX.riwayat.map(r => ({ ...r, jenis: 'Realisasi' }))];
  h += `<div class="sec"><h3>📜 Riwayat Impor</h3>
   ${riwayat.length ? `<div class="vtablewrap" style="max-height:300px"><table class="vtable">
     <thead><tr><th>Waktu</th><th>Jenis</th><th>Berkas</th><th>Tersimpan</th></tr></thead><tbody>
     ${riwayat.slice().reverse().map(r => `<tr><td>${r.ts}</td><td><span class="tag due">${r.jenis}</span></td><td>${r.file}</td>
       <td class="num">${V_fmt(r.valid !== undefined ? r.valid : (r.n || 0))}</td></tr>`).join('')}
     </tbody></table></div>
     <button class="fbtn sec" id="ap_imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan seluruh data Air Permukaan (WP + realisasi)</button>`
    : '<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>'}</div>`;
  const saranAP = V_saranDuplikat(Array.from(V_apUniverse()), V_WPAP.m);
  h += V_htmlAliasPanel('apal', saranAP);
  host.innerHTML = h;
  document.getElementById('ap_wp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importWPAP(f); e.target.value = ''; };
  document.getElementById('ap_imp_file').onchange = e => { const f = e.target.files[0]; if (f) V_importAPX(f); e.target.value = ''; };
  const cl = document.getElementById('ap_imp_clear');
  if (cl) cl.onclick = () => { if (confirm('Hapus SEMUA data Air Permukaan (Database WP dan realisasi)?')) { V_APX = { tx: {}, riwayat: [] }; V_WPAP = { m: {}, riwayat: [] }; V_saveAPX(); V_saveWPAP(); renderAPImp(); renderAPDash(); renderAPList(); } };
  V_wireAliasPanel('apal', saranAP, ['renderAPImp', 'renderAPDash', 'renderAPList']);
}
