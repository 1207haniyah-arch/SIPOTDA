/* ============================================================================
   ROMBAK BESAR — PEMISAHAN DATABASE WP vs POTENSI SUBJEK PAJAK,
   STATUS AKTIF/NON-AKTIF (HISTORI TERJAGA), GRAFIK TREN DIPERBAIKI
   ----------------------------------------------------------------------------
   Masalah sebelumnya: "Daftar Wajib Pajak" mencampur (union) Database WP
   dengan SEMUA variasi nama dari transaksi realisasi, jadi kelihatan
   membengkak dan Perumdam pecah jadi beberapa baris. Sekarang dipisah tegas:
     - "Database Wajib Pajak" = HANYA dari file Database WP yang diimpor
       (deduplikasi via V_resolveKey), dengan status Aktif/Non-Aktif.
     - "Potensi Subjek Pajak (Perlu Verifikasi)" = perusahaan yang muncul di
       transaksi/SPOPD/Data Potensi tapi BELUM ada di Database WP -- daftar
       kandidat untuk dicek, bukan otomatis dianggap wajib pajak terdaftar.
   Semua tetap live lewat localStorage (tidak ada yang ditempel di HTML).
   ============================================================================ */

/* ---------------------------------------------------------------------------
   STATUS AKTIF / NON-AKTIF (histori disimpan per record, tidak dihapus)
   --------------------------------------------------------------------------- */
function V_statusWPAP(key) { return (V_WPAP.m[key] && V_WPAP.m[key].status) || 'aktif'; }
function V_statusWPAB(key) { return (V_WPAB.m[key] && V_WPAB.m[key].status) || 'aktif'; }
function V_toggleStatusWPAP(key) {
  const rec = V_WPAP.m[key]; if (!rec) return;
  rec.status = (rec.status === 'nonaktif') ? 'aktif' : 'nonaktif';
  rec.riwayatStatus = rec.riwayatStatus || []; rec.riwayatStatus.push({ ts: todayStr(), status: rec.status });
  V_saveWPAP();
}
function V_toggleStatusWPAB(key) {
  const rec = V_WPAB.m[key]; if (!rec) return;
  rec.status = (rec.status === 'nonaktif') ? 'aktif' : 'nonaktif';
  rec.riwayatStatus = rec.riwayatStatus || []; rec.riwayatStatus.push({ ts: todayStr(), status: rec.status });
  V_saveWPAB();
}
function V_daftarkanWPAP(key, nama) {
  V_WPAP.m[key] = V_WPAP.m[key] || { perusahaan: nama, metode: '', kontak: [], status: 'aktif' };
  V_WPAP.m[key].status = 'aktif'; V_saveWPAP();
}
function V_daftarkanWPAB(key, nama) {
  V_WPAB.m[key] = V_WPAB.m[key] || { perusahaan: nama, alamat: [], kontak: [], terdaftar: null, status: 'aktif' };
  V_WPAB.m[key].status = 'aktif'; V_saveWPAB();
}

/* ---------------------------------------------------------------------------
   KANDIDAT "POTENSI SUBJEK PAJAK" -- muncul di transaksi/SPOPD/Data Potensi
   tapi belum ada di Database WP yang diimpor.
   --------------------------------------------------------------------------- */
function V_kandidatAP() {
  const map = new Map();
  V_apxRowsWP().forEach(r => {
    if (V_WPAP.m[r.wpkey]) return;
    const o = map.get(r.wpkey) || { key: r.wpkey, nama: r.perusahaanAsli, n: 0, jumlah: 0 };
    o.n++; o.jumlah += r.jumlah; map.set(r.wpkey, o);
  });
  return Array.from(map.values()).sort((a, b) => b.jumlah - a.jumlah);
}
function V_kandidatAB() {
  const map = new Map();
  const tambah = (key, nama, sumber) => {
    if (!key || V_WPAB.m[key]) return;
    const o = map.get(key) || { key, nama, sumber: new Set() };
    o.sumber.add(sumber); map.set(key, o);
  };
  V_spopdRows().forEach(r => tambah(r.perusahaan, r.perusahaanAsli, 'SPOPD'));
  V_pabRowsWP().forEach(r => tambah(r.wpkey, r.perusahaanAsli, 'Realisasi'));
  (typeof COMPANIES !== 'undefined' ? COMPANIES : []).filter(c => (c.ab || 0) > 0).forEach(c => tambah(V_resolveKey(c.n), c.n, 'Data Potensi'));
  return Array.from(map.values()).map(o => ({ key: o.key, nama: o.nama, sumber: Array.from(o.sumber).join(', ') }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
}

/* ---------------------------------------------------------------------------
   GRAFIK BATANG VERTIKAL -- versi diperbaiki: angka di atas batang + label
   bulan/tahun jelas di bawah + garis referensi nilai maksimum, supaya tidak
   perlu hover buat tahu isinya.
   --------------------------------------------------------------------------- */
function V_barVert(rows, opt) {
  opt = opt || {};
  const W = 1000, H = 220, padTop = 34, padBottom = 34, bw = (W - 40) / rows.length;
  const max = Math.max(1, ...rows.map(r => r.v));
  let bars = '', labs = '', vals = '';
  rows.forEach((r, i) => {
    const hMax = H - padTop - padBottom;
    const h = max ? (r.v / max) * hMax : 0;
    const x = 20 + i * bw, y = H - padBottom - h;
    let prevV = i > 0 ? rows[i - 1].v : null;
    const col = r.c || (prevV === null ? '#2563EB' : (r.v > prevV ? '#0B9160' : (r.v < prevV ? '#D81E4A' : '#94A3B8')));
    bars += `<rect x="${x + 2}" y="${y}" width="${Math.max(3, bw - 4)}" height="${Math.max(1, h)}" rx="3" fill="${col}">
      <title>${r.lab || r.nm + ': ' + V_fmt(r.v)}</title></rect>`;
    const labelAtas = r.labSingkat !== undefined ? r.labSingkat : V_fmtSingkat(r.v);
    if (labelAtas) vals += `<text x="${x + bw / 2}" y="${Math.max(12, y - 6)}" text-anchor="middle" font-size="10.5" fill="#1A1206" font-weight="800">${labelAtas}</text>`;
    labs += `<text x="${x + bw / 2}" y="${H - padBottom + 16}" text-anchor="middle" font-size="10.5" fill="#5A6E68" font-weight="700">${r.nm}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:220px;margin-top:8px;display:block">
    <line x1="20" y1="${H - padBottom}" x2="${W - 20}" y2="${H - padBottom}" stroke="#DAE4E1" stroke-width="1"/>
    <text x="20" y="16" font-size="10" fill="#94A3B8" font-weight="700">maks: ${V_fmtSingkat(max)}</text>
    ${bars}${vals}${labs}</svg>`;
}
/* singkatan angka besar (1,2 jt / 850 rb) supaya label di atas batang muat */
function V_fmtSingkat(v) {
  v = +v || 0; const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + ' M';
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + ' jt';
  if (a >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + ' rb';
  return V_fmt(v);
}

/* ---------------------------------------------------------------------------
   DASHBOARD ALAT BERAT -- KPI dihitung dari Database WP aktif, bukan union
   --------------------------------------------------------------------------- */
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
  aktifKeys.forEach(k => { const p = V_abProfil(k, V_ABYear);
    totSpopdUnit += p.unitSpopd; totSpopdRp += p.pabSpopdTotal;
    totDitetapUnit += p.unitDitetapkan; totDitetapRp += p.ditetapkanTotal;
    totBayarUnit += p.unitDibayar; totBayarRp += p.dibayarTotal; });
  const kep = V_abKepRata(aktifKeys, V_ABYear);
  const potensiDB = (typeof COMPANIES !== 'undefined' ? COMPANIES : []).reduce((s, c) => s + (c.ab || 0), 0);

  h += `<div class="kpis">
    ${V_kpi(V_fmt(aktifKeys.length), 'Wajib Pajak Terdaftar (Aktif)', 'dari Database WP Alat Berat', 'b')}
    ${V_kpi(V_fmt(nonaktifKeys.length), 'Non-Aktif', 'histori tetap tersimpan', '')}
    ${V_kpi(V_fmt(kandidat.length), 'Potensi Perlu Verifikasi', 'muncul di transaksi/SPOPD/Data Potensi, belum di Database WP', 'a')}
    ${V_kpi(kep.lapor === null ? '-' : kep.lapor + '%', 'Rata-rata Kepatuhan Lapor', 'SPOPD -> ditetapkan', V_kepColor(kep.lapor) || 'a')}
    ${V_kpi(kep.bayar === null ? '-' : kep.bayar + '%', 'Rata-rata Kepatuhan Bayar', 'lunas ≤ 30 hari sejak SKPD', V_kepColor(kep.bayar) || 'a')}
    ${V_kpi(V_fmt(potensiDB), 'Potensi (Data Pembanding)', 'Database Potensi Perusahaan', '')}
  </div>`;

  h += `<div class="sec"><h3>Funnel ${V_ABYear}: Dilaporkan (SPOPD) → Ditetapkan → Dibayar</h3>
   <div class="d">Dihitung dari wajib pajak AKTIF saja. Dilaporkan = unit SPOPD. Ditetapkan = unit dengan SKPD terbit. Dibayar = unit lunas.</div>
   <div class="buckets">
    <div class="bkt belum"><div class="bn">Dilaporkan (SPOPD)</div><div class="bv">${V_fmt(totSpopdUnit)}</div><div class="bp">unit · ${V_rpS(totSpopdRp)}</div></div>
    <div class="bkt jtb"><div class="bn">Ditetapkan</div><div class="bv">${V_fmt(totDitetapUnit)}</div><div class="bp">unit · ${V_rpS(totDitetapRp)}</div></div>
    <div class="bkt t1"><div class="bn">Dibayar (Lunas)</div><div class="bv">${V_fmt(totBayarUnit)}</div><div class="bp">unit · ${V_rpS(totBayarRp)}</div></div>
   </div></div>`;

  const trenRows = tahunList.slice().sort((a, b) => a - b).map(y => {
    const t = aktifKeys.reduce((s, k) => s + V_abProfil(k, y).dibayarTotal, 0);
    return { nm: String(y), v: t, lab: `${y}: ${V_rpS(t)} dibayar` };
  });
  h += `<div class="sec"><h3>Tren Realisasi per Tahun</h3>${V_barVert(trenRows)}</div>`;

  if (V_WPAB.calon && V_WPAB.calon.length) {
    h += `<div class="sec"><h3>Calon Objek Baru (dari Database WP)</h3>
     <div class="vtablewrap" style="max-height:none"><table class="vtable"><thead><tr><th>Perusahaan</th><th>Kontak</th><th>Alamat</th></tr></thead><tbody>
     ${V_WPAB.calon.map(c => `<tr><td><b>${c.perusahaan}</b></td><td style="font-size:11px">${[c.kontak, c.cp].filter(Boolean).join(' · ') || '-'}</td><td style="font-size:11px">${c.alamat || '-'}</td></tr>`).join('')}
     </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  const sel = document.getElementById('ab_year'); if (sel) sel.onchange = e => { V_ABYear = +e.target.value; renderABDash(); };
}

function V_barisAksiWPAB(key, aktif) {
  return `<button class="fbtn sec" data-toggle-wpab="${key}" style="padding:2px 10px;font-size:11px">${aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>`;
}
function V_barisAksiWPAP(key, aktif) {
  return `<button class="fbtn sec" data-toggle-wpap="${key}" style="padding:2px 10px;font-size:11px">${aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>`;
}

function renderABList() {
  const host = document.getElementById('ablistwrap'); if (!host) return;
  if (V_ABSel) { renderABDetail(host); return; }
  if (!V_ABYear) V_ABYear = new Date().getFullYear();
  const semuaWP = Object.keys(V_WPAB.m);
  const aktif = semuaWP.filter(k => V_statusWPAB(k) !== 'nonaktif').map(k => ({ key: k, p: V_abProfil(k, V_ABYear) })).sort((a, b) => b.p.dibayarTotal - a.p.dibayarTotal);
  const nonaktif = semuaWP.filter(k => V_statusWPAB(k) === 'nonaktif').map(k => ({ key: k, p: V_abProfil(k, V_ABYear) }));
  const kandidat = V_kandidatAB();

  if (!semuaWP.length && !kandidat.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Alat Berat / SPOPD / realisasi PAB dulu di tab Impor Data.</div>'; return; }

  let h = `<div class="pagehead"><h2>Wajib Pajak Alat Berat</h2><span class="sub">Tahun ${V_ABYear}</span></div>`;
  h += `<div class="sec"><h3>📋 Database Wajib Pajak -- Aktif (${aktif.length})</h3>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Terdaftar</th><th>SPOPD</th><th>Ditetapkan</th><th>Dibayar</th><th>Kep. Lapor</th><th>Kep. Bayar</th><th></th></tr></thead><tbody>
   ${aktif.map(({ key, p }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td><td class="num">${p.terdaftar || '-'}</td>
     <td class="num">${V_fmt(p.unitSpopd)}</td><td class="num">${V_fmt(p.unitDitetapkan)}</td><td class="num">${V_fmt(p.unitDibayar)}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td><td>${V_barisAksiWPAB(key, true)}</td></tr>`).join('')}
   </tbody></table></div></div>`;

  if (nonaktif.length) {
    h += `<div class="sec"><h3>🗄️ Non-Aktif / Histori (${nonaktif.length})</h3>
     <div class="d">Datanya tetap tersimpan -- tinggal aktifkan lagi kapan saja.</div>
     <div class="vtablewrap" style="max-height:300px"><table class="vtable">
      <thead><tr><th>Nama Perusahaan</th><th>Total Pernah Dibayar</th><th></th></tr></thead><tbody>
      ${nonaktif.map(({ key, p }) => `<tr><td>${p.nama}</td><td class="num">${V_rpS(V_abProfil(key, null).dibayarTotal)}</td><td>${V_barisAksiWPAB(key, false)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  if (kandidat.length) {
    h += `<div class="sec"><h3>🔍 Potensi Subjek Pajak -- Perlu Verifikasi (${kandidat.length})</h3>
     <div class="d">Muncul di SPOPD/realisasi/Data Potensi tapi belum ada di Database WP. Cek dulu -- kalau ternyata sama dengan yang sudah terdaftar (beda ejaan), pakai <b>Gabungkan Nama</b> di tab Impor Data. Kalau memang baru, daftarkan di sini.</div>
     <div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari sumber)</th><th>Sumber</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td style="font-size:11px">${c.sumber}</td>
       <td><button class="fbtn pri" data-daftar-wpab="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">Daftarkan</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_ABSel = el.dataset.key; renderABList(); });
  host.querySelectorAll('[data-toggle-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_toggleStatusWPAB(b.dataset.toggleWpab); renderABList(); renderABDash(); });
  host.querySelectorAll('[data-daftar-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_daftarkanWPAB(b.dataset.daftarWpab, b.dataset.nama); renderABList(); renderABDash(); });
}

/* ---------------------------------------------------------------------------
   DASHBOARD & DAFTAR AIR PERMUKAAN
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
    ${V_kpi(V_fmt(kandidat.length), 'Potensi Perlu Verifikasi', 'muncul di realisasi, belum di Database WP', 'a')}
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
}

function renderAPList() {
  const host = document.getElementById('aplistwrap'); if (!host) return;
  if (V_APSel) { renderAPDetail(host); return; }
  if (!V_APYear) V_APYear = new Date().getFullYear();
  const semuaWP = Object.keys(V_WPAP.m);
  const aktif = semuaWP.filter(k => V_statusWPAP(k) !== 'nonaktif').map(k => ({ key: k, p: V_apProfil(k, V_APYear) })).sort((a, b) => b.p.rows.reduce((s, r) => s + r.jumlah, 0) - a.p.rows.reduce((s, r) => s + r.jumlah, 0));
  const nonaktif = semuaWP.filter(k => V_statusWPAP(k) === 'nonaktif').map(k => ({ key: k, p: V_apProfil(k, null) }));
  const kandidat = V_kandidatAP();

  if (!semuaWP.length && !kandidat.length) { host.innerHTML = '<div class="notebox">Belum ada data. Impor Database WP Air Permukaan / realisasi dulu di tab Impor Data.</div>'; return; }

  let h = `<div class="pagehead"><h2>Wajib Pajak Air Permukaan</h2><span class="sub">Tahun ${V_APYear}</span></div>`;
  h += `<div class="sec"><h3>📋 Database Wajib Pajak -- Aktif (${aktif.length})</h3>`;
  h += V_HINT_SCROLL;
  h += `<div class="vtablewrap" style="max-height:none"><table class="vtable">
   <thead><tr><th>Nama Perusahaan</th><th>Metode</th><th>Realisasi ${V_APYear}</th><th>Kep. Lapor</th><th>Kep. Bayar</th><th></th></tr></thead><tbody>
   ${aktif.map(({ key, p }) => `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td><td><span class="tag due">${p.metode}</span></td>
     <td class="num">${V_rpS(p.rows.reduce((s, r) => s + r.jumlah, 0))}</td>
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td><td>${V_barisAksiWPAP(key, true)}</td></tr>`).join('')}
   </tbody></table></div></div>`;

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
     <div class="d">Muncul di realisasi tapi belum ada di Database WP. Kalau ternyata cuma beda ejaan dari yang sudah terdaftar, pakai <b>Gabungkan Nama</b> di tab Impor Data. Kalau memang baru, daftarkan di sini.</div>
     <div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari transaksi)</th><th>Jml Transaksi</th><th>Total Realisasi</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td class="num">${V_fmt(c.n)}</td><td class="num">${V_rpS(c.jumlah)}</td>
       <td><button class="fbtn pri" data-daftar-wpap="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">Daftarkan</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_APSel = el.dataset.key; renderAPList(); });
  host.querySelectorAll('[data-toggle-wpap]').forEach(b => b.onclick = e => { e.stopPropagation(); V_toggleStatusWPAP(b.dataset.toggleWpap); renderAPList(); renderAPDash(); });
  host.querySelectorAll('[data-daftar-wpap]').forEach(b => b.onclick = e => { e.stopPropagation(); V_daftarkanWPAP(b.dataset.daftarWpap, b.dataset.nama); renderAPList(); renderAPDash(); });
}
