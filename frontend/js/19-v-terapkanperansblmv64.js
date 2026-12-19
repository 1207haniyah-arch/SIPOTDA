/* ============================================================================
   PATCH v64 -- 3 perbaikan atas permintaan terbaru (di luar perubahan footer
   "HN" -> "2026 Hani" yang diedit langsung di markup HTML, bukan lewat
   patch script ini):

   1. FIX: badge status di kanan atas ("🔒 belum masuk") tetap menunjukkan
      status lama walau akun sudah berhasil masuk (kelihatan dari email/
      badge ADMIN/tombol Keluar yang sudah tampil benar). Penyebabnya dua
      fungsi ini jalan sendiri-sendiri tanpa saling menunggu:
        - V_terapkanPeran() -> mengisi email/ADMIN/Keluar, dipanggil PERSIS
          saat proses masuk (login/refresh token) selesai.
        - V_pasangStatus() -> mengisi badge "belum masuk"/"admin · tersambung",
          dipanggil sekali lewat setTimeout 300ms terpisah, TIDAK menunggu
          proses masuk di atas selesai.
      Kalau proses masuk (network ke Supabase) lebih lambat dari 300ms,
      badge status kepanggil duluan dengan data lama dan tidak pernah
      diperbarui lagi sesudahnya. Diperbaiki dengan menyambungkan
      V_pasangStatus() supaya ikut jalan tiap kali V_terapkanPeran() jalan,
      jadi keduanya selalu sinkron.

   2. Kolom "Jenis Usaha" pada Database Wajib Pajak Air Permukaan (PAP) --
      datanya sudah ada dari hasil impor Excel (field jenis_usaha), tapi
      belum ditampilkan maupun bisa diedit. Ditambahkan sebagai kolom baru
      di tabel & field baru di form edit (V_editWPAP).

   3. Tombol "Kosongkan Impor" untuk Air Permukaan (PAP) dan Alat Berat
      (PAB) -- sebelumnya baru muncul di bagian riwayat impor DAN hanya
      kalau riwayat tidak kosong. Ditambahkan juga sebagai tombol yang
      SELALU tampil di bagian atas tab Impor Data, supaya gampang dicari,
      tanpa menghapus tombol yang lama di bagian riwayat.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1. Sinkronkan badge status dengan proses masuk.
   --------------------------------------------------------------------------- */
if (typeof V_terapkanPeran === 'function') {
  const V_terapkanPeranSblmV64 = V_terapkanPeran;
  V_terapkanPeran = function () {
    V_terapkanPeranSblmV64.apply(this, arguments);
    if (typeof V_pasangStatus === 'function') { try { V_pasangStatus(); } catch (e) {} }
  };
}
/* jaga-jaga tambahan: cek ulang beberapa saat setelah halaman siap, kalau-kalau
   proses masuk selesai lebih lambat dari yang diantisipasi */
[600, 1500, 3000].forEach(ms => setTimeout(() => { if (typeof V_pasangStatus === 'function') { try { V_pasangStatus(); } catch (e) {} } }, ms));

/* ---------------------------------------------------------------------------
   2. Kolom + form edit "Jenis Usaha" untuk Database WP Air Permukaan.
   --------------------------------------------------------------------------- */
if (typeof V_editWPAP === 'function') {
  V_editWPAP = function (key) {
    const rec = V_WPAP.m[key]; if (!rec) return;
    const k0 = (rec.kontak && rec.kontak[0]) || { tel: '', cp: '' };
    const esc = s => String(s || '').replace(/"/g, '&quot;');
    const body = V_bukaModal('✏️ Edit Identitas Wajib Pajak', `
     <div style="display:flex;flex-direction:column;gap:11px">
      <div><label ${V_LABEL}>Nama Perusahaan</label><input id="em_nama" type="text" value="${esc(rec.perusahaan)}" ${V_FIELD}></div>
      <div><label ${V_LABEL}>Jenis Usaha</label><input id="em_jenis" type="text" value="${esc(rec.jenis_usaha)}" ${V_FIELD} placeholder="mis. Industri Air Minum Isi Ulang"></div>
      <div><label ${V_LABEL}>Metode Ukur</label><select id="em_metode" ${V_FIELD}>
        <option value="Taksasi" ${rec.metode === 'Taksasi' ? 'selected' : ''}>Taksasi</option>
        <option value="Flowmeter" ${rec.metode === 'Flowmeter' ? 'selected' : ''}>Flowmeter</option></select></div>
      <div><label ${V_LABEL}>Contact Person</label><input id="em_cp" type="text" value="${esc(k0.cp)}" ${V_FIELD}></div>
      <div><label ${V_LABEL}>Nomor Telepon</label><input id="em_tel" type="text" value="${esc(k0.tel)}" ${V_FIELD}></div>
      <button class="fbtn pri" id="em_save" style="margin-top:6px">💾 Simpan Perubahan</button>
     </div>`);
    document.getElementById('em_save').onclick = () => {
      rec.perusahaan = document.getElementById('em_nama').value.trim() || rec.perusahaan;
      rec.jenis_usaha = document.getElementById('em_jenis').value.trim();
      rec.metode = document.getElementById('em_metode').value;
      rec.kontak = [{ tel: document.getElementById('em_tel').value.trim(), cp: document.getElementById('em_cp').value.trim() }];
      V_saveWPAP(); V_tutupModal(); renderAPList(); renderAPDash();
    };
  };
}

if (typeof renderAPList === 'function') {
  renderAPList = function () {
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
     <thead><tr><th>Nama Perusahaan</th><th>Jenis Usaha</th><th>Metode</th><th>Realisasi ${V_APYear}</th><th>Kep. Lapor</th><th>Kep. Bayar</th><th></th></tr></thead><tbody>
     ${aktif.map(({ key, p }) => {
      const rec = V_WPAP.m[key] || {};
      return `<tr><td class="drill" data-key="${key}" style="cursor:pointer"><b>${p.nama}</b></td>
      <td style="font-size:10.5px">${rec.jenis_usaha ? rec.jenis_usaha : '<span style="color:var(--muted)">-</span>'}</td>
      <td><span class="tag due">${p.metode}</span></td>
      <td class="num">${V_rpS(p.rows.reduce((s, r) => s + r.jumlah, 0))}</td>
      <td>${V_kepTag(p.kepLapor)}</td><td>${V_kepTag(p.kepBayar)}</td><td>${V_barisAksiWPAP(key, true)}</td></tr>`;
    }).join('')}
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
  };
}

/* Catatan: field jenis_usaha ikut tersalin otomatis saat sinkron live dari
   Supabase karena V_muatAPLive menggabungkan seluruh objek record WP apa
   adanya (spread ...srv) -- tidak perlu penyesuaian tambahan di situ. */

/* ---------------------------------------------------------------------------
   3. Tombol "Kosongkan Impor" -- ditambahkan permanen di ATAS tab Impor
      Data (selain tombol lama di bagian riwayat yang tetap dibiarkan ada).
   --------------------------------------------------------------------------- */
if (typeof renderAPImp === 'function') {
  const V_renderAPImpSblmV64 = renderAPImp;
  renderAPImp = function () {
    V_renderAPImpSblmV64.apply(this, arguments);
    const host = document.getElementById('apimpwrap'); if (!host) return;
    const head = host.querySelector('.pagehead'); if (!head || document.getElementById('ap_imp_clear_top')) return;
    const ada = Object.keys(V_WPAP.m).length || V_APX.riwayat.length;
    const btn = document.createElement('button');
    btn.id = 'ap_imp_clear_top'; btn.className = 'fbtn sec';
    btn.style.cssText = 'margin-top:8px;color:var(--red)' + (ada ? '' : ';opacity:.55');
    btn.textContent = '🗑️ Kosongkan Impor Air Permukaan';
    btn.title = ada ? 'Hapus seluruh data WP dan realisasi Air Permukaan yang sudah diimpor' : 'Belum ada data impor untuk dikosongkan';
    btn.onclick = () => {
      if (!(Object.keys(V_WPAP.m).length || V_APX.riwayat.length)) { alert('Belum ada data impor Air Permukaan.'); return; }
      if (confirm('Hapus SEMUA data Air Permukaan (Database WP dan realisasi)?')) {
        V_APX = { tx: {}, riwayat: [] }; V_WPAP = { m: {}, riwayat: [] };
        V_saveAPX(); V_saveWPAP(); renderAPImp(); renderAPDash(); renderAPList();
      }
    };
    head.insertAdjacentElement('afterend', btn);
  };
}

if (typeof renderABImp === 'function') {
  const V_renderABImpSblmV64 = renderABImp;
  renderABImp = function () {
    V_renderABImpSblmV64.apply(this, arguments);
    const host = document.getElementById('abimpwrap'); if (!host) return;
    const head = host.querySelector('.pagehead'); if (!head || document.getElementById('ab_imp_clear_top')) return;
    const ada = Object.keys(V_WPAB.m).length || Object.keys(V_SPOPD.tx).length || Object.keys(V_PENETAP.tx).length || Object.keys(V_PAB.tx).length;
    const btn = document.createElement('button');
    btn.id = 'ab_imp_clear_top'; btn.className = 'fbtn sec';
    btn.style.cssText = 'margin-top:8px;color:var(--red)' + (ada ? '' : ';opacity:.55');
    btn.textContent = '🗑️ Kosongkan Impor Alat Berat';
    btn.title = ada ? 'Hapus seluruh data WP, SPOPD, Penetapan, dan realisasi Alat Berat yang sudah diimpor' : 'Belum ada data impor untuk dikosongkan';
    btn.onclick = () => {
      if (!(Object.keys(V_WPAB.m).length || Object.keys(V_SPOPD.tx).length || Object.keys(V_PENETAP.tx).length || Object.keys(V_PAB.tx).length)) { alert('Belum ada data impor Alat Berat.'); return; }
      if (confirm('Hapus SEMUA data Alat Berat (Database WP, SPOPD, Penetapan, dan realisasi)?')) {
        V_PAB = { tx: {}, riwayat: [] }; V_WPAB = { m: {}, calon: [], riwayat: [] }; V_SPOPD = { tx: {}, riwayat: [] }; V_PENETAP = { tx: {}, riwayat: [] };
        V_savePAB(); V_saveWPAB(); V_saveSPOPD(); V_savePenetap();
        renderABImp(); renderABDash(); renderABList();
      }
    };
    head.insertAdjacentElement('afterend', btn);
  };
}

/* render ulang tab impor kalau sedang terbuka, supaya tombol baru langsung
   kelihatan tanpa perlu pindah tab dulu */
(function () {
  const vActive = document.querySelector('.view.active');
  if (vActive && vActive.id === 'apimp' && typeof renderAPImp === 'function') renderAPImp();
  if (vActive && vActive.id === 'abimp' && typeof renderABImp === 'function') renderABImp();
})();
