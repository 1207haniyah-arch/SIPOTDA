window.SIPOTDA_VERSI = "v89";
/* ===========================================================================
   SIPOTDA v85 -- tampilkan jumlah UNIT per kategori (Tepat Waktu/Telat/
   Tunggakan) di kartu "Pembayaran per Bulan", bukan cuma rupiahnya.
   Sumber: field unit_tepat_waktu/unit_telat/unit_tunggakan/unit_tidak_diketahui
   dari ringkasan_transaksi_bulanan_v2() (lihat supabase_v85_unit_per_kategori.sql).
   Cara kerja: ganti isi <tbody> tabel itu SENDIRI (bukan seluruh #bayarwrap),
   dibangun ulang dari V_BAYARTW.data yang sudah ada di memori -- tidak perlu
   fetch ulang, tidak mengganggu dropdown tahun/tombol Segarkan di kartu lain.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;

function tampilkanUnitKategori() {
  if (typeof V_BAYARTW === 'undefined' || !V_BAYARTW.siap || !Array.isArray(V_BAYARTW.data)) return;
  const wrap = document.getElementById('bayarwrap');
  if (!wrap) return;
  const secs = wrap.querySelectorAll('.sec');
  let target = null;
  secs.forEach(s => { if (!target && /Tepat Waktu \/ Telat \/ Tunggakan|Tepat Waktu vs Tunggakan Terbayar/.test(s.querySelector('h3') ? s.querySelector('h3').textContent : '')) target = s; });
  if (!target) return;

  const namaBulan = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const un = n => `<div style="font-size:10px;color:var(--muted);font-weight:400">${V_fmt(n || 0)} unit</div>`;

  /* v96: kartu & kolom "Tidak Diketahui" (dari v89) dicabut lagi -- sudah
     tidak ada transaksi tanpa awal_pkb lagi, jadi kartunya cuma jadi
     penuh angka nol yang gak berguna. Dibersihkan kalau kebetulan masih
     ada dari render sebelumnya. */
  const kpiLama = target.querySelector('.kpis .kpi.tidaktahu-v89');
  if (kpiLama) kpiLama.remove();
  const thLama = target.querySelector('table.vtable thead .th-tidaktahu-v89');
  if (thLama) thLama.remove();

  const tbody = target.querySelector('table.vtable tbody');
  if (!tbody) return;
  const rows = V_BAYARTW.data.map(r => `<tr>
      <td><b>${namaBulan[r.bulan] || r.bulan}</b></td>
      <td style="text-align:right">${V_fmt(r.unit)}</td>
      <td style="text-align:right">${V_rpS(r.total_tepat_waktu)}${un(r.unit_tepat_waktu)}</td>
      <td style="text-align:right">${V_rpS(r.total_pokok_dgn_tunggakan)}${un(r.unit_telat)}</td>
      <td style="text-align:right;${r.total_tunggakan_terbayar > 0 ? 'font-weight:700;color:var(--red)' : ''}">${V_rpS(r.total_tunggakan_terbayar)}${un(r.unit_tunggakan)}</td>
      <td style="text-align:right">${V_rpS(r.total_denda)}</td>
    </tr>`).join('');
  tbody.innerHTML = rows;
}

if (typeof renderBayarBulan === 'function') {
  const _rbb3 = renderBayarBulan;
  renderBayarBulan = function () {
    const r = _rbb3.apply(this, arguments);
    try { tampilkanUnitKategori(); } catch (e) { console.error('v85 unit per kategori gagal', e); }
    return r;
  };
}
})();
