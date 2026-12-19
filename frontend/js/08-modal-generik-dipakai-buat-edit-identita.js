/* ============================================================================
   MODAL EDIT IDENTITAS + FORM VERIFIKASI KANDIDAT SUBJEK PAJAK
   ----------------------------------------------------------------------------
   - Edit identitas (CP, telepon, alamat, metode) langsung dari Daftar WP.
   - Verifikasi kandidat "Potensi Subjek Pajak": Ya/Tidak pakai Air Permukaan,
     volume pemakaian bulanan, bulan+tahun awal pengambilan. Kalau "Ya",
     otomatis terdaftar jadi Wajib Pajak aktif. Kalau "Tidak", ditandai dan
     tidak muncul lagi di daftar kandidat (histori tersimpan, bisa dibatalkan).
   - Kalau perusahaan itu pernah didata lewat "Pendataan Lapangan" (REPORTS),
     ringkasannya ditampilkan di form verifikasi sebagai bahan pertimbangan.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   PENYIMPANAN HASIL VERIFIKASI "TIDAK" (supaya tidak muncul lagi terus)
   --------------------------------------------------------------------------- */
const V_VERIFAPKEY = 'sipotda_verif_ap_neg_v1';
const V_VERIFABKEY = 'sipotda_verif_ab_neg_v1';
let V_VERIF_AP = (function () { try { return JSON.parse(localStorage.getItem(V_VERIFAPKEY)) || { neg: {} }; } catch (e) { return { neg: {} }; } })();
let V_VERIF_AB = (function () { try { return JSON.parse(localStorage.getItem(V_VERIFABKEY)) || { neg: {} }; } catch (e) { return { neg: {} }; } })();
function V_saveVerifAP() { try { localStorage.setItem(V_VERIFAPKEY, JSON.stringify(V_VERIF_AP)); } catch (e) {} }
function V_saveVerifAB() { try { localStorage.setItem(V_VERIFABKEY, JSON.stringify(V_VERIF_AB)); } catch (e) {} }

/* ---------------------------------------------------------------------------
   MODAL GENERIK (dipakai buat edit identitas & form verifikasi)
   --------------------------------------------------------------------------- */
function V_tutupModal() { const m = document.getElementById('v_modal_overlay'); if (m) m.remove(); }
function V_bukaModal(judul, bodyHtml) {
  V_tutupModal();
  const overlay = document.createElement('div');
  overlay.id = 'v_modal_overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,32,.45);z-index:5000;display:flex;align-items:center;justify-content:center;padding:16px';
  overlay.innerHTML = `<div style="background:#fff;border-radius:14px;max-width:480px;width:100%;max-height:86vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.3)">
    <div style="padding:14px 18px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:#fff;border-radius:14px 14px 0 0">
      <b style="font-size:14.5px">${judul}</b><button id="v_modal_close" style="border:none;background:none;font-size:22px;cursor:pointer;color:var(--muted);line-height:1">×</button>
    </div>
    <div style="padding:16px 18px" id="v_modal_body">${bodyHtml}</div>
  </div>`;
  overlay.onclick = e => { if (e.target === overlay) V_tutupModal(); };
  document.body.appendChild(overlay);
  document.getElementById('v_modal_close').onclick = V_tutupModal;
  return document.getElementById('v_modal_body');
}
const V_FIELD = `style="width:100%;padding:7px 9px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px;margin-top:3px"`;
const V_LABEL = `style="font-size:11px;font-weight:800;color:var(--muted)"`;

/* ---------------------------------------------------------------------------
   EDIT IDENTITAS -- AIR PERMUKAAN
   --------------------------------------------------------------------------- */
function V_editWPAP(key) {
  const rec = V_WPAP.m[key]; if (!rec) return;
  const k0 = (rec.kontak && rec.kontak[0]) || { tel: '', cp: '' };
  const esc = s => String(s || '').replace(/"/g, '&quot;');
  const body = V_bukaModal('✏️ Edit Identitas Wajib Pajak', `
   <div style="display:flex;flex-direction:column;gap:11px">
    <div><label ${V_LABEL}>Nama Perusahaan</label><input id="em_nama" type="text" value="${esc(rec.perusahaan)}" ${V_FIELD}></div>
    <div><label ${V_LABEL}>Metode Ukur</label><select id="em_metode" ${V_FIELD}>
      <option value="Taksasi" ${rec.metode === 'Taksasi' ? 'selected' : ''}>Taksasi</option>
      <option value="Flowmeter" ${rec.metode === 'Flowmeter' ? 'selected' : ''}>Flowmeter</option></select></div>
    <div><label ${V_LABEL}>Contact Person</label><input id="em_cp" type="text" value="${esc(k0.cp)}" ${V_FIELD}></div>
    <div><label ${V_LABEL}>Nomor Telepon</label><input id="em_tel" type="text" value="${esc(k0.tel)}" ${V_FIELD}></div>
    <button class="fbtn pri" id="em_save" style="margin-top:6px">💾 Simpan Perubahan</button>
   </div>`);
  document.getElementById('em_save').onclick = () => {
    rec.perusahaan = document.getElementById('em_nama').value.trim() || rec.perusahaan;
    rec.metode = document.getElementById('em_metode').value;
    rec.kontak = [{ tel: document.getElementById('em_tel').value.trim(), cp: document.getElementById('em_cp').value.trim() }];
    V_saveWPAP(); V_tutupModal(); renderAPList(); renderAPDash();
  };
}

/* ---------------------------------------------------------------------------
   EDIT IDENTITAS -- ALAT BERAT
   --------------------------------------------------------------------------- */
function V_editWPAB(key) {
  const rec = V_WPAB.m[key]; if (!rec) return;
  const k0 = (rec.kontak && rec.kontak[0]) || { tel: '', cp: '' };
  const esc = s => String(s || '').replace(/"/g, '&quot;');
  const body = V_bukaModal('✏️ Edit Identitas Wajib Pajak', `
   <div style="display:flex;flex-direction:column;gap:11px">
    <div><label ${V_LABEL}>Nama Perusahaan</label><input id="em_nama" type="text" value="${esc(rec.perusahaan)}" ${V_FIELD}></div>
    <div><label ${V_LABEL}>Alamat</label><textarea id="em_alamat" rows="2" ${V_FIELD}>${esc((rec.alamat && rec.alamat[0]) || '')}</textarea></div>
    <div><label ${V_LABEL}>Contact Person</label><input id="em_cp" type="text" value="${esc(k0.cp)}" ${V_FIELD}></div>
    <div><label ${V_LABEL}>Nomor Telepon</label><input id="em_tel" type="text" value="${esc(k0.tel)}" ${V_FIELD}></div>
    <div><label ${V_LABEL}>Terdaftar Sejak (tahun)</label><input id="em_thn" type="number" value="${rec.terdaftar || ''}" ${V_FIELD}></div>
    <button class="fbtn pri" id="em_save" style="margin-top:6px">💾 Simpan Perubahan</button>
   </div>`);
  document.getElementById('em_save').onclick = () => {
    rec.perusahaan = document.getElementById('em_nama').value.trim() || rec.perusahaan;
    rec.alamat = [document.getElementById('em_alamat').value.trim()];
    rec.kontak = [{ tel: document.getElementById('em_tel').value.trim(), cp: document.getElementById('em_cp').value.trim() }];
    rec.terdaftar = +document.getElementById('em_thn').value || null;
    V_saveWPAB(); V_tutupModal(); renderABList(); renderABDash();
  };
}

/* ---------------------------------------------------------------------------
   VERIFIKASI KANDIDAT -- AIR PERMUKAAN
   Ya/Tidak, volume pemakaian bulanan, bulan+tahun awal pengambilan.
   Nyambung ke laporan Pendataan Lapangan (REPORTS/RIDX) kalau ada.
   --------------------------------------------------------------------------- */
function V_verifikasiAP(key, namaAwal) {
  const rep = (typeof RIDX !== 'undefined') ? RIDX[normName(namaAwal)] : null;
  const bulanOpt = ID_BULAN_NM.slice(1).map((b, i) => `<option value="${i + 1}">${b}</option>`).join('');
  const body = V_bukaModal('🔍 Verifikasi Air Permukaan -- ' + namaAwal, `
   ${rep ? `<div class="notebox" style="margin-bottom:12px">📋 <b>Pernah didata lewat Pendataan Lapangan</b>${rep.tgl ? ' pada ' + rep.tgl : ''}${rep.petugas ? ' oleh ' + rep.petugas : ''}.
     Indikasi Air Permukaan dari laporan lapangan: <b>${rep.air || 0}</b>.${rep.alamat ? ' Alamat: ' + rep.alamat + '.' : ''}</div>`
      : `<div class="notebox" style="margin-bottom:12px">Belum ada laporan Pendataan Lapangan untuk perusahaan ini.</div>`}
   <div style="display:flex;flex-direction:column;gap:11px">
    <div><label ${V_LABEL}>Menggunakan Air Permukaan?</label>
     <div style="display:flex;gap:16px;margin-top:5px">
      <label style="font-size:13px"><input type="radio" name="vf_pakai" value="ya" checked> Ya</label>
      <label style="font-size:13px"><input type="radio" name="vf_pakai" value="tidak"> Tidak</label>
     </div></div>
    <div id="vf_detail">
     <div><label ${V_LABEL}>Volume Pemakaian Bulanan (m³)</label><input id="vf_volume" type="number" min="0" step="any" ${V_FIELD}></div>
     <div style="display:flex;gap:10px;margin-top:9px">
      <div style="flex:1"><label ${V_LABEL}>Bulan Awal Pengambilan</label><select id="vf_bulan" ${V_FIELD}>${bulanOpt}</select></div>
      <div style="flex:1"><label ${V_LABEL}>Tahun Awal</label><input id="vf_tahun" type="number" value="${new Date().getFullYear()}" ${V_FIELD}></div>
     </div>
    </div>
    <div><label ${V_LABEL}>Catatan (opsional)</label><textarea id="vf_catatan" rows="2" ${V_FIELD}></textarea></div>
    <button class="fbtn pri" id="vf_save" style="margin-top:6px">✅ Simpan Hasil Verifikasi</button>
   </div>`);
  document.querySelectorAll('input[name="vf_pakai"]').forEach(r => r.onchange = e => {
    document.getElementById('vf_detail').style.display = e.target.value === 'ya' ? '' : 'none';
  });
  document.getElementById('vf_save').onclick = () => {
    const pakai = document.querySelector('input[name="vf_pakai"]:checked').value;
    const catatan = document.getElementById('vf_catatan').value.trim();
    if (pakai === 'ya') {
      const volume = +document.getElementById('vf_volume').value || 0;
      const bulan = +document.getElementById('vf_bulan').value;
      const tahun = +document.getElementById('vf_tahun').value;
      V_WPAP.m[key] = V_WPAP.m[key] || { perusahaan: namaAwal, metode: (rep && rep.air ? 'Taksasi' : ''), kontak: [], status: 'aktif' };
      V_WPAP.m[key].status = 'aktif';
      V_WPAP.m[key].verifikasi = { menggunakan: 'ya', volumeBulanan: volume, bulanAwal: bulan, tahunAwal: tahun, tglVerifikasi: todayStr(), catatan, dariLaporanLapangan: !!rep };
      V_saveWPAP();
    } else {
      V_VERIF_AP.neg[key] = { ts: todayStr(), catatan, nama: namaAwal };
      V_saveVerifAP();
    }
    V_tutupModal(); renderAPList(); renderAPDash();
  };
}

/* ---------------------------------------------------------------------------
   VERIFIKASI KANDIDAT -- ALAT BERAT (lebih sederhana: ya/tidak + catatan,
   karena satuannya unit -- rincian unit sudah ada lewat SPOPD kalau ada)
   --------------------------------------------------------------------------- */
function V_verifikasiAB(key, namaAwal) {
  const rep = (typeof RIDX !== 'undefined') ? RIDX[normName(namaAwal)] : null;
  const body = V_bukaModal('🔍 Verifikasi Alat Berat -- ' + namaAwal, `
   ${rep ? `<div class="notebox" style="margin-bottom:12px">📋 <b>Pernah didata lewat Pendataan Lapangan</b>${rep.tgl ? ' pada ' + rep.tgl : ''}${rep.petugas ? ' oleh ' + rep.petugas : ''}.
     Indikasi Alat Berat dari laporan lapangan: <b>${rep.ab || 0}</b> unit.${rep.alamat ? ' Alamat: ' + rep.alamat + '.' : ''}</div>`
      : `<div class="notebox" style="margin-bottom:12px">Belum ada laporan Pendataan Lapangan untuk perusahaan ini.</div>`}
   <div style="display:flex;flex-direction:column;gap:11px">
    <div><label ${V_LABEL}>Punya/Menggunakan Alat Berat Kena Pajak?</label>
     <div style="display:flex;gap:16px;margin-top:5px">
      <label style="font-size:13px"><input type="radio" name="vfab_pakai" value="ya" checked> Ya</label>
      <label style="font-size:13px"><input type="radio" name="vfab_pakai" value="tidak"> Tidak</label>
     </div></div>
    <div><label ${V_LABEL}>Catatan (opsional)</label><textarea id="vfab_catatan" rows="2" ${V_FIELD}></textarea></div>
    <button class="fbtn pri" id="vfab_save" style="margin-top:6px">✅ Simpan Hasil Verifikasi</button>
   </div>`);
  document.getElementById('vfab_save').onclick = () => {
    const pakai = document.querySelector('input[name="vfab_pakai"]:checked').value;
    const catatan = document.getElementById('vfab_catatan').value.trim();
    if (pakai === 'ya') {
      V_WPAB.m[key] = V_WPAB.m[key] || { perusahaan: namaAwal, alamat: [], kontak: [], terdaftar: new Date().getFullYear(), status: 'aktif' };
      V_WPAB.m[key].status = 'aktif';
      V_WPAB.m[key].verifikasi = { menggunakan: 'ya', tglVerifikasi: todayStr(), catatan, dariLaporanLapangan: !!rep };
      V_saveWPAB();
    } else {
      V_VERIF_AB.neg[key] = { ts: todayStr(), catatan, nama: namaAwal };
      V_saveVerifAB();
    }
    V_tutupModal(); renderABList(); renderABDash();
  };
}

/* ---------------------------------------------------------------------------
   KANDIDAT DIPERBARUI -- sekarang termasuk sumber "Data Potensi" (field
   c.air/c.ab di Database Potensi Perusahaan) DAN kecualikan yang sudah
   diverifikasi "Tidak".
   --------------------------------------------------------------------------- */
function V_kandidatAP() {
  const map = new Map();
  const tambah = (key, nama, sumber) => {
    if (!key || V_WPAP.m[key] || V_VERIF_AP.neg[key]) return;
    const o = map.get(key) || { key, nama, n: 0, jumlah: 0, sumber: new Set() };
    o.sumber.add(sumber); map.set(key, o);
    return o;
  };
  V_apxRowsWP().forEach(r => { const o = tambah(r.wpkey, r.perusahaanAsli, 'Transaksi Realisasi'); if (o) { o.n++; o.jumlah += r.jumlah; } });
  (typeof COMPANIES !== 'undefined' ? COMPANIES : []).filter(c => (c.air || 0) > 0).forEach(c => tambah(V_resolveKey(c.n), c.n, 'Data Potensi'));
  return Array.from(map.values()).map(o => ({ key: o.key, nama: o.nama, n: o.n, jumlah: o.jumlah, sumber: Array.from(o.sumber).join(', ') })).sort((a, b) => b.jumlah - a.jumlah);
}
function V_kandidatAB() {
  const map = new Map();
  const tambah = (key, nama, sumber) => {
    if (!key || V_WPAB.m[key] || V_VERIF_AB.neg[key]) return;
    const o = map.get(key) || { key, nama, sumber: new Set() };
    o.sumber.add(sumber); map.set(key, o);
  };
  V_spopdRows().forEach(r => tambah(r.perusahaan, r.perusahaanAsli, 'SPOPD'));
  V_pabRowsWP().forEach(r => tambah(r.wpkey, r.perusahaanAsli, 'Realisasi'));
  (typeof COMPANIES !== 'undefined' ? COMPANIES : []).filter(c => (c.ab || 0) > 0).forEach(c => tambah(V_resolveKey(c.n), c.n, 'Data Potensi'));
  return Array.from(map.values()).map(o => ({ key: o.key, nama: o.nama, sumber: Array.from(o.sumber).join(', ') })).sort((a, b) => a.nama.localeCompare(b.nama));
}

/* ---------------------------------------------------------------------------
   RENDER ULANG DAFTAR -- tambah tombol Edit di baris WP, ganti "Daftarkan"
   jadi "Verifikasi" di baris kandidat.
   --------------------------------------------------------------------------- */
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
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td>
     <td style="white-space:nowrap">${V_barisAksiWPAB(key, true)} <button class="fbtn sec" data-edit-wpab="${key}" style="padding:2px 10px;font-size:11px">✏️ Edit</button></td></tr>`).join('')}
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
     <div class="d">Muncul di SPOPD/realisasi/Data Potensi tapi belum ada di Database WP. Kalau ternyata cuma variasi ejaan dari yang sudah terdaftar, pakai <b>Gabungkan Nama</b> di tab Impor Data. Kalau memang perlu dicek, klik Verifikasi.</div>
     <div class="vtablewrap" style="max-height:340px"><table class="vtable">
      <thead><tr><th>Nama (dari sumber)</th><th>Sumber</th><th></th></tr></thead><tbody>
      ${kandidat.map(c => `<tr><td class="drill" data-key="${c.key}" style="cursor:pointer">${c.nama}</td><td style="font-size:11px">${c.sumber}</td>
       <td><button class="fbtn pri" data-verif-ab="${c.key}" data-nama="${c.nama.replace(/"/g, '&quot;')}" style="padding:2px 10px;font-size:11px">🔍 Verifikasi</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  host.innerHTML = h;
  host.querySelectorAll('[data-key]').forEach(el => el.onclick = () => { V_ABSel = el.dataset.key; renderABList(); });
  host.querySelectorAll('[data-toggle-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_toggleStatusWPAB(b.dataset.toggleWpab); renderABList(); renderABDash(); });
  host.querySelectorAll('[data-edit-wpab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_editWPAB(b.dataset.editWpab); });
  host.querySelectorAll('[data-verif-ab]').forEach(b => b.onclick = e => { e.stopPropagation(); V_verifikasiAB(b.dataset.verifAb, b.dataset.nama); });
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
     <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td>
     <td style="white-space:nowrap">${V_barisAksiWPAP(key, true)} <button class="fbtn sec" data-edit-wpap="${key}" style="padding:2px 10px;font-size:11px">✏️ Edit</button></td></tr>`).join('')}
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
     <div class="d">Muncul di transaksi realisasi atau di Database Potensi (indikasi dinas lain/pendataan lapangan) tapi belum ada di Database WP. Klik <b>Verifikasi</b> untuk cek apakah benar-benar pakai Air Permukaan -- kalau Ya, langsung terdaftar jadi wajib pajak aktif.</div>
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
}
