window.SIPOTDA_VERSI = "v94";
/* ===========================================================================
   SIPOTDA v94 -- kartu baru "Realisasi Tunggakan per Pita" di menu
   Pembayaran per Bulan, TERPISAH (bukan nambah kolom) dari tabel Tepat
   Waktu/Telat/Tunggakan yang sudah ada -- ditaruh di bawahnya.
   Sumber: RPC tunggakan_pita_per_bulan() (lihat supabase_v94_tunggakan_pita.sql).
   Dropdown tahun sendiri, terpisah, pola sama seperti kartu BBN1 (v80):
   fetch per-tahun (di-cache), default tahun berjalan.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const V_TGKPITA_DEFAULT_TAHUN = String(new Date().getFullYear());
const V_TGKPITA = { cache: {}, memuat: false, err: '', tahunPilih: V_TGKPITA_DEFAULT_TAHUN };

async function V_ambilTunggakanPita(tahun) {
  const key = tahun || '';
  if (V_TGKPITA.cache[key]) return true;
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())) { V_TGKPITA.err = 'offline'; return false; }
  V_TGKPITA.memuat = true;
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/tunggakan_pita_per_bulan'), {
      method: 'POST', headers: V_sbHead(),
      body: JSON.stringify({ p_tahun: key ? Number(key) : null })
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 180);
      throw new Error(res.status === 404
        ? 'fungsi tunggakan_pita_per_bulan() belum ada — jalankan supabase_v94_tunggakan_pita.sql lebih dulu'
        : 'HTTP ' + res.status + ' — ' + t);
    }
    V_TGKPITA.cache[key] = await res.json();
    V_TGKPITA.err = '';
  } catch (err) {
    V_TGKPITA.err = err.message || String(err);
    V_TGKPITA.memuat = false;
    return false;
  }
  V_TGKPITA.memuat = false;
  return true;
}

const BLN94 = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function V_optsTahunPita() { const t = new Date().getFullYear(); const o = []; for (let y = t; y >= t - 4; y--) o.push(String(y)); return o; }

const PITA_KOL = [
  ['pita1', 'Pita 1', '10bln–1th9bln'],
  ['pita2', 'Pita 2', '1th10bln–2th9bln'],
  ['pita3', 'Pita 3', '2th10bln–3th9bln'],
  ['pita4', 'Pita 4', '3th10bln–4th9bln'],
  ['pita5', 'Pita 5', '4th10bln–5th9bln'],
  ['pita6', 'Pita 6+', '≥5th10bln'],
];

function kartuTunggakanPitaHTML() {
  const dropdownTahun = `<div class="vbar" style="margin-top:2px">
     <select id="tgkpita_thn">
       ${V_optsTahunPita().map(t => `<option value="${t}" ${t === V_TGKPITA.tahunPilih ? 'selected' : ''}>${t}</option>`).join('')}
     </select>
    </div>`;

  if (V_TGKPITA.err) {
    return `<div class="sec"><h3>Realisasi Tunggakan per Pita</h3>
      ${dropdownTahun}
      <div class="notebox" style="border-color:var(--red);margin-top:8px">⚠ ${esc(V_TGKPITA.err)}</div></div>`;
  }
  const rows = V_TGKPITA.cache[V_TGKPITA.tahunPilih];
  if (!rows) return '';

  if (!rows.length) {
    return `<div class="sec"><h3>Realisasi Tunggakan per Pita</h3>
      ${dropdownTahun}
      <div class="notebox" style="margin-top:10px">Tidak ada transaksi kategori Tunggakan (≥10 bulan) untuk cakupan ini.</div></div>`;
  }

  const totPerPita = {};
  PITA_KOL.forEach(([k]) => { totPerPita[k + '_unit'] = 0; totPerPita[k + '_rp'] = 0; });
  let totUnit = 0, totRp = 0;
  rows.forEach(r => {
    totUnit += r.unit_total || 0; totRp += +r.rp_total || 0;
    PITA_KOL.forEach(([k]) => { totPerPita[k + '_unit'] += r['unit_' + k] || 0; totPerPita[k + '_rp'] += +r['rp_' + k] || 0; });
  });

  const tabel = rows.slice().sort((a, b) => a.bulan - b.bulan).reverse().map(r => `<tr>
      <td><b>${BLN94[r.bulan] || r.bulan}</b></td>
      <td style="text-align:right">${V_fmt(r.unit_total)}</td>
      ${PITA_KOL.map(([k]) => `<td style="text-align:right">${V_rpS(+r['rp_' + k] || 0)}<div style="font-size:10px;color:var(--muted);font-weight:400">${V_fmt(r['unit_' + k] || 0)} unit</div></td>`).join('')}
    </tr>`).join('');

  return `<div class="sec"><h3>Realisasi Tunggakan per Pita</h3>
    <div class="d">Pecahan kategori <b>Tunggakan</b> (selisih tgl_bayar − awal_pkb ≥10 bulan) dari kartu di atas, dirinci lagi per pita umur —
     sama pola pita yang dipakai di kartu "Status Kendaraan", tapi ini berbasis REALISASI (kapan transaksi itu dibayar), bukan status belum-bayar saat ini.</div>
    ${dropdownTahun}
    <div class="kpis" style="margin-top:10px">
     ${V_kpi(V_fmt(totUnit), 'Total Unit Tunggakan', 'seluruh pita, tahun ' + V_TGKPITA.tahunPilih, 'r')}
     ${V_kpi(V_rpS(totRp), 'Total Rupiah Tunggakan', 'seluruh pita', 'r')}
    </div>
    <div class="vtablewrap" style="max-height:460px;margin-top:12px"><table class="vtable">
     <thead><tr><th>Bulan</th><th style="text-align:right">Unit</th>
       ${PITA_KOL.map(([k, label, ket]) => `<th style="text-align:right" title="${esc(ket)}">${esc(label)}</th>`).join('')}
     </tr></thead>
     <tbody>${tabel}
     <tr style="font-weight:800;border-top:2px solid var(--line)">
       <td>TOTAL</td><td style="text-align:right">${V_fmt(totUnit)}</td>
       ${PITA_KOL.map(([k]) => `<td style="text-align:right">${V_rpS(totPerPita[k + '_rp'])}<div style="font-size:10px;color:var(--muted);font-weight:400">${V_fmt(totPerPita[k + '_unit'])} unit</div></td>`).join('')}
     </tr>
     </tbody></table></div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:9px">Sumber: tabel <b>transaksi_pkb</b> lewat fungsi <b>tunggakan_pita_per_bulan()</b>. Dropdown tahun di kartu ini terpisah dari kartu-kartu lain di atas.</div>
   </div>`;
}

function pasangKartuTunggakanPita() {
  const wrap = document.getElementById('bayarwrap');
  if (!wrap) return;
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())) return;
  let holder = document.getElementById('tgkpita_holder');
  if (!holder) {
    holder = document.createElement('div');
    holder.id = 'tgkpita_holder';
    /* v95: ditaruh tepat setelah kartu "Tepat Waktu / Telat / Tunggakan",
       BUKAN di ujung paling bawah (yang tadinya kelewat oleh kartu BBN1
       yang nambah dirinya sendiri duluan). Kalau target-nya gak ketemu
       (mis. belum sempat kerender), fallback ke ujung wrap seperti semula. */
    const secs = wrap.querySelectorAll('.sec');
    let target = null;
    secs.forEach(s => { if (!target && /Tepat Waktu \/ Telat \/ Tunggakan|Tepat Waktu vs Tunggakan Terbayar/.test(s.querySelector('h3') ? s.querySelector('h3').textContent : '')) target = s; });
    if (target) target.insertAdjacentElement('afterend', holder); else wrap.appendChild(holder);
  }
  if (!V_TGKPITA.memuat && !V_TGKPITA.cache[V_TGKPITA.tahunPilih] && !V_TGKPITA.err) {
    V_ambilTunggakanPita(V_TGKPITA.tahunPilih).then(() => { try { pasangKartuTunggakanPita(); } catch (e) { console.error('v94 kartu tunggakan pita gagal', e); } });
  }
  holder.innerHTML = kartuTunggakanPitaHTML();
  const sel = holder.querySelector('#tgkpita_thn');
  if (sel) sel.onchange = e => { V_TGKPITA.tahunPilih = e.target.value || ''; V_TGKPITA.err = ''; pasangKartuTunggakanPita(); };
}

if (typeof renderBayarBulan === 'function') {
  const _rbb4 = renderBayarBulan;
  renderBayarBulan = function () {
    const r = _rbb4.apply(this, arguments);
    try { pasangKartuTunggakanPita(); } catch (e) { console.error('v94 kartu tunggakan pita gagal', e); }
    return r;
  };
}
})();
