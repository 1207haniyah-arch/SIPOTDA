window.SIPOTDA_VERSI = "v75";
/* ===========================================================================
   SIPOTDA v75 -- (1) panel "Keluarkan Nopol Tidak Valid" (huruf X di akhir)
   di halaman Impor Data, pola sama seperti panel kecamatan/kelurahan; dan
   (2) KPI baru "Unit Keluar" di Dashboard Kendaraan.
   Lihat supabase_v75_keluarkan_nopol_x.sql -- BACA catatan foreign key di
   berkas itu SEBELUM menekan tombol "Keluarkan" di panel ini.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof V_fmt === 'function') ? V_fmt(n) : Number(n).toLocaleString('id-ID');

/* ---------------------------------------------------------------------
   1. Panel "Keluarkan Nopol Tidak Valid" di halaman Impor Data
   --------------------------------------------------------------------- */
async function rpcX(nama, body) {
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(body || {}) });
    if (!res.ok) return { ok: false, status: res.status, teks: (await res.text().catch(() => '')).slice(0, 200) };
    return { ok: true, data: await res.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, teks: String(e.message || e) }; }
}
function ketX(r) {
  if (r.status === 404 || /PGRST202|Could not find the function/.test(r.teks || '')) return 'Fungsi belum ada/belum versi terbaru. Jalankan berkas supabase_v84_backlog_x_batch.sql di Supabase SQL Editor.';
  if (r.status === 401 || r.status === 403 || /Hanya admin/.test(r.teks || '')) return 'Hanya admin yang boleh mengeluarkan nopol.';
  if (/foreign key|violates/.test(r.teks || '')) return 'Gagal karena ada tabel lain (kemungkinan transaksi_pkb) yang masih mengacu ke nopol ini. Baca catatan foreign key di supabase_v75_keluarkan_nopol_x.sql, putuskan dulu perlakuan transaksinya sebelum coba lagi.';
  if (r.status === 0 || /timeout|timed out|57014/i.test(r.teks || '')) return 'Masih timeout walau per-batch. Kemungkinan besar database lagi berat (cek soal storage/index yang dibahas sebelumnya) -- coba lagi setelah itu dibereskan, atau kabari saya, ukuran batch bisa diperkecil lagi.';
  return 'HTTP ' + r.status + (r.teks ? ' — ' + r.teks : '');
}
function hasilXHTML(r, terapkan) {
  const contoh = (r.contoh || []).join(', ');
  return `<div class="notebox" style="margin-top:8px">
    <div>${terapkan ? `✅ <b>Diproses batch ini:</b> ${fmt(r.diproses_batch_ini)} kendaraan (diarsipkan dulu ke kendaraan_dikeluarkan_log). Sisa: ${fmt(r.sisa)}.` : `🔍 <b>Akan dikeluarkan (belum ada yang dihapus):</b> ${fmt(r.jumlah)} kendaraan`}</div>
    ${contoh ? `<div style="font-size:11px;color:var(--muted);margin-top:4px">Contoh: ${esc(contoh)}${r.jumlah > (r.contoh || []).length ? ', …' : ''}</div>` : ''}
  </div>`;
}
function panelXHTML() {
  return `<h3>🚫 Bersihkan Backlog Nopol Tidak Valid (huruf X di akhir)</h3>
   <div class="d">Sejak v77, nopol berpola ini (mis. KTBBB3167X) <b>otomatis</b> tidak pernah masuk ke tabel kendaraan lagi setiap kali impor —
    panel ini HANYA untuk membereskan yang sudah kadung tersimpan SEBELUM v77 (backlog lama, ~619 nopol). Kalau angkanya sudah 0, panel ini
    tidak perlu dipakai lagi. Diproses per <b>100 nopol per batch</b> (bukan sekaligus) supaya tidak gampang timeout kalau database lagi berat —
    tombol "Keluarkan" otomatis mengulang sampai habis, progresnya kelihatan di bawah. Datanya diarsipkan ke <b>kendaraan_dikeluarkan_log</b>
    sebelum dihapus permanen dari tabel kendaraan.</div>
   <div class="vbar" style="margin-top:8px">
     <button class="fbtn sec" id="klx_cek">🔍 Cek dulu</button>
     <button class="fbtn pri" id="klx_isi" disabled style="opacity:.5;cursor:not-allowed">🚫 Keluarkan Permanen (per batch)</button>
   </div>
   <div id="klx_hasil"></div>`;
}
async function jalankanX(terapkan) {
  const box = document.getElementById('klx_hasil'), btnCek = document.getElementById('klx_cek'), btnIsi = document.getElementById('klx_isi');
  if (terapkan) {
    const n = btnIsi.dataset.n || '0';
    if (!confirm(`Yakin keluarkan PERMANEN ${fmt(+n)} kendaraan ini dari tabel kendaraan?\n\nDiproses 100 per batch (otomatis diulang sampai habis). Datanya diarsipkan dulu ke kendaraan_dikeluarkan_log, tapi baris di tabel kendaraan betul-betul dihapus dan tidak lagi kehitung di mana pun.`)) return;
    btnCek.disabled = true; btnIsi.disabled = true;
    let totalDiproses = 0, putaran = 0;
    while (true) {
      putaran++;
      box.innerHTML = `<div class="nj-mini" style="font-size:11px;margin-top:8px">Mengeluarkan batch ke-${putaran} (sudah ${fmt(totalDiproses)} terproses)…</div>`;
      const r = await rpcX('kendaraan_keluarkan_nopol_x', { p_batas: 100 });
      if (!r.ok) { box.innerHTML = `<div class="notebox" style="margin-top:8px;border-color:var(--red)">🔴 ${esc(ketX(r))}<br><span style="font-size:11px;color:var(--muted)">Sudah terlanjur diproses sebelum error ini: ${fmt(totalDiproses)} kendaraan (aman, tidak hilang -- tinggal lanjut lagi nanti).</span></div>`; btnCek.disabled = false; return; }
      totalDiproses += r.data.diproses_batch_ini || 0;
      box.innerHTML = hasilXHTML(Object.assign({}, r.data, { diproses_batch_ini: totalDiproses }), true);
      if (!r.data.sisa || r.data.sisa === 0) break;
    }
    btnIsi.disabled = true; btnIsi.style.opacity = '.5'; btnIsi.style.cursor = 'not-allowed';
    V_KELUAR_CACHE = null;
    btnCek.disabled = false; btnCek.textContent = '🔍 Cek ulang';
    return;
  }
  btnCek.disabled = true; btnIsi.disabled = true;
  box.innerHTML = `<div class="nj-mini" style="font-size:11px;margin-top:8px">Menghitung…</div>`;
  const r = await rpcX('kendaraan_keluarkan_nopol_x_cek');
  if (!r.ok) { box.innerHTML = `<div class="notebox" style="margin-top:8px;border-color:var(--red)">🔴 ${esc(ketX(r))}</div>`; btnCek.disabled = false; return; }
  box.innerHTML = hasilXHTML(r.data, false);
  btnCek.disabled = false; btnCek.textContent = '🔍 Cek ulang';
  btnIsi.dataset.n = r.data.jumlah;
  btnIsi.disabled = r.data.jumlah === 0;
  btnIsi.style.opacity = r.data.jumlah === 0 ? '.5' : '';
  btnIsi.style.cursor = r.data.jumlah === 0 ? 'not-allowed' : '';
}
function pasangPanelX() {
  const host = document.getElementById('impwrap'); if (!host || document.getElementById('klx_panel')) return;
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'klx_panel'; sec.innerHTML = panelXHTML();
  const anchor = document.getElementById('kel_panel') || document.getElementById('kec_panel') || document.getElementById('imp_storage');
  if (anchor) anchor.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  sec.querySelector('#klx_cek').onclick = () => jalankanX(false);
  sec.querySelector('#klx_isi').onclick = () => jalankanX(true);
}
if (typeof renderImpor === 'function') {
  const _ri3 = renderImpor;
  renderImpor = function () { const r = _ri3.apply(this, arguments); try { pasangPanelX(); } catch (e) { console.error('v75 panel keluarkan nopol gagal', e); } return r; };
}

/* ---------------------------------------------------------------------
   2. KPI baru "Unit Keluar" di Dashboard Kendaraan (.kpis pertama di
      #vehdashwrap -- dicari lewat wrap.querySelector('.kpis'), sama
      seperti anchor yang dipakai box #potcard_box di patch sebelumnya).
      Nilainya dimuat async dari kendaraan_keluar_hitung() dan disisipkan
      begitu datang -- tidak menunggu/nge-block render KPI lain.
   --------------------------------------------------------------------- */
let V_KELUAR_CACHE = null;
async function V_ambilUnitKeluar() {
  if (V_KELUAR_CACHE !== null) return V_KELUAR_CACHE;
  if (!(typeof V_srvAktif === 'function' && V_srvAktif())) return null;
  const r = await rpcX('kendaraan_keluar_hitung');
  if (!r.ok) return null;
  V_KELUAR_CACHE = (r.data && r.data.unit) || 0;
  return V_KELUAR_CACHE;
}
function pasangKpiUnitKeluar() {
  const wrap = document.getElementById('vehdashwrap');
  if (!wrap) return;
  const kpis = wrap.querySelector('.kpis');
  if (!kpis) return;
  let el = document.getElementById('kpi_unit_keluar');
  if (!el) {
    kpis.insertAdjacentHTML('beforeend', V_kpi('…', 'Unit Keluar', 'dikeluarkan permanen dari master (nopol tidak valid)', ''));
    el = kpis.lastElementChild;
    el.id = 'kpi_unit_keluar';
  }
  V_ambilUnitKeluar().then(n => {
    if (n === null) return;
    const v = el.querySelector('.v');
    if (v) v.textContent = fmt(n);
  });
}
if (typeof renderVehDash === 'function') {
  const _rvd2 = renderVehDash;
  renderVehDash = function () {
    const r = _rvd2.apply(this, arguments);
    try { pasangKpiUnitKeluar(); } catch (e) { console.error('v75 KPI unit keluar gagal', e); }
    return r;
  };
}
})();
