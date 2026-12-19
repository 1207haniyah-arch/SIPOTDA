window.SIPOTDA_VERSI = "v74";
/* ===========================================================================
   SIPOTDA v73 -- (1) label kartu "Pembayaran per Bulan" disamakan dengan
   logic baru di refresh_realisasi_pkb_cache/ringkasan_transaksi_bulanan_v2
   (lihat supabase_v73_kelurahan_kecamatan_realisasi.sql), dan
   (2) panel baru "Cocokkan Kelurahan (dari alamat)" di halaman Impor Data,
   pola sama seperti panel "Lengkapi Kecamatan (dari kode pos)" di atas.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;

/* ---------------------------------------------------------------------
   1. Relabel kartu kedua "Pembayaran per Bulan" -- HANYA subtree kartu
      itu sendiri (bukan wrap.innerHTML secara utuh), supaya select#bayar_thn
      dan button#bayar_refresh di kartu pertama tidak kehilangan event
      handler-nya. Angka/perhitungannya TIDAK diubah di sini -- itu berubah
      lewat SQL, ini cuma menyamakan kata-katanya. */
function relabelKartuBayarTW() {
  const wrap = document.getElementById('bayarwrap');
  if (!wrap) return;
  const secs = wrap.querySelectorAll('.sec');
  let target = null;
  secs.forEach(s => { if (!target && /Tepat Waktu vs Tunggakan Terbayar/.test(s.querySelector('h3') ? s.querySelector('h3').textContent : '')) target = s; });
  if (!target) return;

  let h = target.innerHTML;
  h = h.replace('Pembayaran per Bulan — Tepat Waktu vs Tunggakan Terbayar',
                'Pembayaran per Bulan — Tepat Waktu / Telat / Tunggakan');
  h = h.replace(/Pecahan ISI TRANSAKSI[\s\S]*?ikut terhitung di sini\.\s*/,
    'Pecahan berdasar selisih <b>tgl_bayar − awal_pkb</b> (sama seperti kartu "Realisasi Pembayaran" di halaman depan): '
    + 'Tepat Waktu = bayar pada/sebelum jatuh tempo · Telat = 1 hari s/d &lt;10 bln · Tunggakan = ≥10 bln. '
    + '<b>Total PKB</b> tiap transaksi = pkb_pokok + bea_pkb_tgk1 s.d. tgk4 (bukan pokok saja). '
    + '⚠ Transaksi yang diimpor SEBELUM v73 belum menghitung bea_pkb_tgk1 di totalnya — impor ulang dari filenya '
    + 'supaya ikut terhitung penuh di sini.');
  h = h.replace(/Tepat Waktu \(murni\)/g, 'Tepat Waktu');
  h = h.replace('tidak ada tunggakan dalam transaksi', 'bayar pada/sebelum jatuh tempo');
  h = h.replace(/Pokok \(dgn Tunggakan\)/g, 'Telat');
  h = h.replace('pokok pada transaksi yang jg bayar tunggakan', '1 hari s/d &lt;10 bln');
  h = h.replace(/Tunggakan Terbayar/g, 'Tunggakan');
  h = h.replace('tgk2+tgk3+tgk4 yang ikut dilunasi', '≥10 bln');
  target.innerHTML = h;
}

/* ---------------------------------------------------------------------
   1b. (v74) Relabel kartu depan "Realisasi Pembayaran — Tepat Waktu /
       Telat / Tunggakan" (V_potCardHTML, dalam #potcard_box) -- teks
       aslinya masih menyebut "1 th 10 bln", padahal ambang yang benar
       (dan sekarang dipakai refresh_realisasi_pkb_cache sejak v74) adalah
       10 bulan. Sama seperti di atas: cuma text-replace di dalam .sec-nya
       sendiri, tidak menimpa innerHTML #potcard_box secara utuh. */
function relabelKartuRealisasiDepan() {
  const box = document.getElementById('potcard_box');
  if (!box) return;
  const secs = box.querySelectorAll('.sec');
  let target = null;
  secs.forEach(s => { if (!target && /Realisasi Pembayaran — Tepat Waktu \/ Telat \/ Tunggakan/.test(s.querySelector('h3') ? s.querySelector('h3').textContent : '')) target = s; });
  if (!target) return;
  let h2 = target.innerHTML;
  h2 = h2.replace(/1 hari s\/d &lt;1 th 10 bln/g, '1 hari s/d &lt;10 bln');
  h2 = h2.replace(/≥1 th 10 bln/g, '≥10 bln');
  target.innerHTML = h2;
}
if (typeof renderVehDash === 'function') {
  const _rvd = renderVehDash;
  renderVehDash = function () {
    const r = _rvd.apply(this, arguments);
    try { relabelKartuRealisasiDepan(); } catch (e) { console.error('v74 relabel realisasi depan gagal', e); }
    return r;
  };
}

if (typeof renderBayarBulan === 'function') {
  const _rbb = renderBayarBulan;
  renderBayarBulan = function () {
    const r = _rbb.apply(this, arguments);
    try { relabelKartuBayarTW(); } catch (e) { console.error('v73 relabel bayarTW gagal', e); }
    return r;
  };
}

/* ---------------------------------------------------------------------
   2. Panel "Cocokkan Kelurahan (dari alamat)" -- panggil
      kelurahan_dari_alamat_cek()/kelurahan_dari_alamat() (lihat berkas SQL).
      Butuh kolom kendaraan.alamat terisi -- untuk kendaraan yang selama ini
      cuma masuk lewat jalur "Transaksi PKB", ini baru mulai terisi sejak
      v73 (lihat perubahan upsert_transaksi di berkas SQL yang sama).
      Kelurahan yang SUDAH ADA tidak pernah ditimpa.
   --------------------------------------------------------------------- */
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof V_fmt === 'function') ? V_fmt(n) : Number(n).toLocaleString('id-ID');

async function rpcKel(nama) {
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: '{}' });
    if (!res.ok) return { ok: false, status: res.status, teks: (await res.text().catch(() => '')).slice(0, 200) };
    return { ok: true, data: await res.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, teks: String(e.message || e) }; }
}
function ketKel(r) {
  if (r.status === 404 || /PGRST202|Could not find the function/.test(r.teks || '')) return 'Fungsi belum ada. Jalankan berkas supabase_v73_kelurahan_kecamatan_realisasi.sql di Supabase SQL Editor.';
  if (r.status === 401 || r.status === 403 || /Hanya admin/.test(r.teks || '')) return 'Hanya admin yang boleh mengisi kelurahan.';
  return 'HTTP ' + r.status + (r.teks ? ' — ' + r.teks : '');
}
function hasilKelHTML(r, terapkan) {
  const per = (r.per_kelurahan || []).slice(0, 12).map(x => `${esc(x.kelurahan)} ${fmt(x.n)}`).join(' · ');
  return `<div class="notebox" style="margin-top:8px">
    <div>${terapkan ? '✅ <b>Terisi:</b>' : '🔍 <b>Akan terisi (belum ada yang diubah):</b>'} ${fmt(r.akan_terisi)} kendaraan${per ? '<br><span style="font-size:11px;color:var(--muted)">' + per + (((r.per_kelurahan || []).length > 12) ? ' · …' : '') + '</span>' : ''}</div>
    <div style="font-size:11px;color:var(--muted);margin-top:4px">Sisa tanpa kelurahan sesudah ini: ${fmt(r.tanpa_kelurahan_sesudah)} (termasuk kendaraan tanpa alamat sama sekali, dan yang skor kecocokannya di bawah ambang).</div>
  </div>`;
}
function panelKelHTML() {
  return `<h3>🏘️ Cocokkan Kelurahan (dari alamat)</h3>
   <div class="d">Mencocokkan kelurahan yang masih kosong dengan alamat kendaraan (kolom <b>KEL.</b> pada teks alamat), dibandingkan terhadap daftar 59 kelurahan resmi Samarinda lewat kemiripan teks. Cocokan yang skornya rendah dilewati, bukan ditebak. Kelurahan yang sudah terisi tidak pernah ditimpa. Kecamatan ikut terisi dari kelurahan yang cocok HANYA kalau kecamatan kendaraan itu masih kosong.</div>
   <div class="vbar" style="margin-top:8px">
     <button class="fbtn sec" id="kel_cek">🔍 Cek dulu</button>
     <button class="fbtn pri" id="kel_isi" disabled style="opacity:.5;cursor:not-allowed">🏘️ Isi Kelurahan</button>
   </div>
   <div id="kel_hasil"></div>`;
}
async function jalankanKel(terapkan) {
  const box = document.getElementById('kel_hasil'), btnCek = document.getElementById('kel_cek'), btnIsi = document.getElementById('kel_isi');
  btnCek.disabled = true; btnIsi.disabled = true;
  box.innerHTML = `<div class="nj-mini" style="font-size:11px;margin-top:8px">${terapkan ? 'Mengisi…' : 'Menghitung…'}</div>`;
  const r = await rpcKel(terapkan ? 'kelurahan_dari_alamat' : 'kelurahan_dari_alamat_cek');
  if (!r.ok) { box.innerHTML = `<div class="notebox" style="margin-top:8px;border-color:var(--red)">🔴 ${esc(ketKel(r))}</div>`; btnCek.disabled = false; return; }
  box.innerHTML = hasilKelHTML(r.data, terapkan);
  btnCek.disabled = false; btnCek.textContent = '🔍 Cek ulang';
  if (!terapkan) { btnIsi.disabled = r.data.akan_terisi === 0; btnIsi.style.opacity = r.data.akan_terisi === 0 ? '.5' : ''; btnIsi.style.cursor = r.data.akan_terisi === 0 ? 'not-allowed' : ''; }
}
function pasangPanelKel() {
  const host = document.getElementById('impwrap'); if (!host || document.getElementById('kel_panel')) return;
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'kel_panel'; sec.innerHTML = panelKelHTML();
  /* ditaruh setelah panel "Lengkapi Kecamatan" kalau sudah terpasang, kalau belum setelah imp_storage */
  const anchor = document.getElementById('kec_panel') || document.getElementById('imp_storage');
  if (anchor) anchor.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  sec.querySelector('#kel_cek').onclick = () => jalankanKel(false);
  sec.querySelector('#kel_isi').onclick = () => jalankanKel(true);
}
if (typeof renderImpor === 'function') {
  const _ri2 = renderImpor;
  renderImpor = function () { const r = _ri2.apply(this, arguments); try { pasangPanelKel(); } catch (e) { console.error('v73 panel kelurahan gagal', e); } return r; };
}
})();
