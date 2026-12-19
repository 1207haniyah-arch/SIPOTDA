window.SIPOTDA_VERSI = "v71";
/* ===========================================================================
   SIPOTDA v71 -- LENGKAPI KECAMATAN (dari kode_pos)
   ---------------------------------------------------------------------------
   Tidak perlu unggah berkas -- ini murni operasi database: mengisi kolom
   kecamatan kendaraan yang MASIH KOSONG memakai kode_pos yang SUDAH ada di
   tabel, lewat pemetaan 10 kode pos yang diverifikasi terhadap isi tabel
   kendaraan-mu sendiri (lihat supabase_lengkapi_kecamatan.sql untuk daftar
   dan persentase dominasinya). Kode pos yang hasilnya campur (mis. 75000,
   76100) SENGAJA tidak dipakai. kelurahan tidak disentuh.
   =========================================================================== */
(function () {
'use strict';
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof V_fmt === 'function') ? V_fmt(n) : Number(n).toLocaleString('id-ID');
if (typeof document === 'undefined' || typeof V_sbUrl !== 'function') return;

async function rpcKec(nama) {
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: '{}' });
    if (!res.ok) return { ok: false, status: res.status, teks: (await res.text().catch(() => '')).slice(0, 200) };
    return { ok: true, data: await res.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, teks: String(e.message || e) }; }
}
function ketKec(r) {
  if (r.status === 404 || /PGRST202|Could not find the function/.test(r.teks || '')) return 'Fungsi belum ada. Jalankan berkas supabase_lengkapi_kecamatan.sql di Supabase SQL Editor.';
  if (r.status === 401 || r.status === 403 || /Hanya admin/.test(r.teks || '')) return 'Hanya admin yang boleh mengisi kecamatan.';
  return 'HTTP ' + r.status + (r.teks ? ' — ' + r.teks : '');
}
function hasilHTML(r, terapkan) {
  const per = (r.per_kecamatan || []).map(x => `${esc(x.kecamatan)} ${fmt(x.n)}`).join(' · ');
  return `<div class="notebox" style="margin-top:8px">
    <div>${terapkan ? '✅ <b>Terisi:</b>' : '🔍 <b>Akan terisi (belum ada yang diubah):</b>'} ${fmt(r.akan_terisi)} kendaraan${per ? '<br><span style="font-size:11px;color:var(--muted)">' + per + '</span>' : ''}</div>
    <div style="font-size:11px;color:var(--muted);margin-top:4px">Sisa tanpa kecamatan sesudah ini: ${fmt(r.tanpa_kecamatan_sesudah)} (termasuk kode pos yang tidak dipetakan, mis. 75000/76100, dan kendaraan tanpa kode pos sama sekali).</div>
  </div>`;
}
function panelHTML() {
  return `<h3>🧭 Lengkapi Kecamatan (dari kode pos)</h3>
   <div class="d">Mengisi kolom kecamatan yang masih kosong memakai 10 kode pos yang dominasinya sudah diverifikasi terhadap isi tabel kendaraan-mu sendiri (lihat catatan di supabase_lengkapi_kecamatan.sql). Kode pos yang hasilnya campur dilewati, bukan ditebak. Tidak perlu unggah berkas -- kolom kode_pos yang dipakai sudah ada di tabel. kelurahan tidak disentuh.</div>
   <div class="vbar" style="margin-top:8px">
     <button class="fbtn sec" id="kec_cek">🔍 Cek dulu</button>
     <button class="fbtn pri" id="kec_isi" disabled style="opacity:.5;cursor:not-allowed">🧭 Isi Kecamatan</button>
   </div>
   <div id="kec_hasil"></div>`;
}
async function jalankanKec(terapkan) {
  const box = document.getElementById('kec_hasil'), btnCek = document.getElementById('kec_cek'), btnIsi = document.getElementById('kec_isi');
  btnCek.disabled = true; btnIsi.disabled = true;
  box.innerHTML = `<div class="nj-mini" style="font-size:11px;margin-top:8px">${terapkan ? 'Mengisi…' : 'Menghitung…'}</div>`;
  const r = await rpcKec(terapkan ? 'kecamatan_dari_kodepos' : 'kecamatan_dari_kodepos_cek');
  if (!r.ok) { box.innerHTML = `<div class="notebox" style="margin-top:8px;border-color:var(--red)">🔴 ${esc(ketKec(r))}</div>`; btnCek.disabled = false; return; }
  box.innerHTML = hasilHTML(r.data, terapkan);
  btnCek.disabled = false; btnCek.textContent = '🔍 Cek ulang';
  if (!terapkan) { btnIsi.disabled = r.data.akan_terisi === 0; btnIsi.style.opacity = r.data.akan_terisi === 0 ? '.5' : ''; btnIsi.style.cursor = r.data.akan_terisi === 0 ? 'not-allowed' : ''; }
}
function pasangPanel() {
  const host = document.getElementById('impwrap'); if (!host || document.getElementById('kec_panel')) return;
  const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'kec_panel'; sec.innerHTML = panelHTML();
  const anchor = document.getElementById('imp_storage');
  if (anchor) anchor.insertAdjacentElement('afterend', sec); else host.appendChild(sec);
  sec.querySelector('#kec_cek').onclick = () => jalankanKec(false);
  sec.querySelector('#kec_isi').onclick = () => jalankanKec(true);
}
if (typeof renderImpor === 'function') {
  const _ri = renderImpor;
  renderImpor = function () { const r = _ri.apply(this, arguments); try { pasangPanel(); } catch (e) { console.error('Lengkapi kecamatan: gagal memasang panel', e); } return r; };
}
})();
