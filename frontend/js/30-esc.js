window.SIPOTDA_VERSI = "v80";
/* ===========================================================================
   SIPOTDA v80 -- kartu "BBN1 & PKB Pokok dari BBN1 per Bulan" di menu
   Pembayaran per Bulan. Perubahan dari v79: fetch SEMUA tahun sekaligus
   ternyata bikin loading halaman ini lambat (nambah full-scan transaksi_pkb
   di atas 2 RPC lain yang sudah jalan). Dibalik jadi fetch PER TAHUN yang
   dipilih (dicache per tahun supaya gonta-ganti tahun yang sama tidak
   fetch ulang), default ke tahun berjalan. "Semua tahun" tetap tersedia
   di dropdown tapi harus dipilih sengaja (bukan default), dan hasilnya
   dicache juga.
   Kolom "PKB Denda dari BBN1" tetap dihapus (lihat catatan v79 -- field
   itu tidak pernah dikembalikan RPC, selalu 0).
   Sumber: RPC bbn1_per_bulan() (lihat supabase_v76_bbn1_per_bulan.sql).
   Untuk performa, jalankan juga supabase_v80_index_identitas.sql (index
   pada transaksi_pkb.tgl_bayar dan transaksi_pkb.bea_bbn1_pokok).
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const V_BBN1BLN_DEFAULT_TAHUN = String(new Date().getFullYear());
const V_BBN1BLN = { cache: {}, memuat: false, err: '', tahunPilih: V_BBN1BLN_DEFAULT_TAHUN };

async function V_ambilBBN1PerBulan(tahun) {
  const key = tahun || '';
  if (V_BBN1BLN.cache[key]) return true;   /* sudah pernah ditarik, tidak fetch ulang */
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())) { V_BBN1BLN.err = 'offline'; return false; }
  V_BBN1BLN.memuat = true;
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/bbn1_per_bulan'), {
      method: 'POST', headers: V_sbHead(),
      body: JSON.stringify({ p_tahun: key || null })
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 180);
      throw new Error(res.status === 404
        ? 'fungsi bbn1_per_bulan() belum ada — jalankan supabase_v76_bbn1_per_bulan.sql lebih dulu'
        : 'HTTP ' + res.status + ' — ' + t);
    }
    const j = await res.json();
    V_BBN1BLN.cache[key] = (j && j.bulanan) || [];
    V_BBN1BLN.err = '';
  } catch (err) {
    V_BBN1BLN.err = err.message || String(err);
    V_BBN1BLN.memuat = false;
    return false;
  }
  V_BBN1BLN.memuat = false;
  return true;
}

const BLN80 = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function bulanID80(ym) { const [y, m] = ym.split('-'); return (BLN80[+m] || m) + ' ' + y; }

function V_svgBarTunggal80(rows, ambil, warna, judulSumbu) {
  const W = Math.max(560, rows.length * 62), H = 190, padL = 54, padB = 34, padT = 14, padR = 14;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const nilai = rows.map(ambil);
  const maks = Math.max(1, ...nilai);
  const bw = innerW / rows.length;
  const yTicks = 4;
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block" xmlns="http://www.w3.org/2000/svg" role="img">`;
  for (let i = 0; i <= yTicks; i++) {
    const v = maks * i / yTicks;
    const y = padT + innerH - (innerH * i / yTicks);
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e6e2dc" stroke-width="1"/>`;
    svg += `<text x="${padL - 6}" y="${y + 3}" font-size="9" text-anchor="end" fill="#8a8378">${judulSumbu(v)}</text>`;
  }
  rows.forEach((r, i) => {
    const v = nilai[i];
    const bh = innerH * (v / maks);
    const x = padL + i * bw + bw * 0.18;
    const y = padT + innerH - bh;
    svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${warna}"><title>${esc(bulanID80(r.bulan))}: ${esc(judulSumbu(v))}</title></rect>`;
    svg += `<text x="${(x + bw * 0.32).toFixed(1)}" y="${H - padB + 14}" font-size="9" text-anchor="middle" fill="#5b564d">${esc(bulanID80(r.bulan).replace(' ', ''))}</text>`;
  });
  svg += `</svg>`;
  return svg;
}
function V_svgBarGanda80(rows, ambilA, warnaA, labelA, ambilB, warnaB, labelB, judulSumbu) {
  const W = Math.max(620, rows.length * 78), H = 210, padL = 60, padB = 34, padT = 14, padR = 14;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const nilaiA = rows.map(ambilA), nilaiB = rows.map(ambilB);
  const maks = Math.max(1, ...nilaiA, ...nilaiB);
  const bw = innerW / rows.length;
  const yTicks = 4;
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block" xmlns="http://www.w3.org/2000/svg" role="img">`;
  for (let i = 0; i <= yTicks; i++) {
    const v = maks * i / yTicks;
    const y = padT + innerH - (innerH * i / yTicks);
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e6e2dc" stroke-width="1"/>`;
    svg += `<text x="${padL - 6}" y="${y + 3}" font-size="9" text-anchor="end" fill="#8a8378">${judulSumbu(v)}</text>`;
  }
  rows.forEach((r, i) => {
    const vA = nilaiA[i], vB = nilaiB[i];
    const bhA = innerH * (vA / maks), bhB = innerH * (vB / maks);
    const gx = padL + i * bw;
    const bw2 = bw * 0.34;
    const xA = gx + bw * 0.14, xB = gx + bw * 0.52;
    svg += `<rect x="${xA.toFixed(1)}" y="${(padT + innerH - bhA).toFixed(1)}" width="${bw2.toFixed(1)}" height="${bhA.toFixed(1)}" rx="2" fill="${warnaA}"><title>${esc(bulanID80(r.bulan))} · ${esc(labelA)}: ${esc(judulSumbu(vA))}</title></rect>`;
    svg += `<rect x="${xB.toFixed(1)}" y="${(padT + innerH - bhB).toFixed(1)}" width="${bw2.toFixed(1)}" height="${bhB.toFixed(1)}" rx="2" fill="${warnaB}"><title>${esc(bulanID80(r.bulan))} · ${esc(labelB)}: ${esc(judulSumbu(vB))}</title></rect>`;
    svg += `<text x="${(gx + bw * 0.5).toFixed(1)}" y="${H - padB + 14}" font-size="9" text-anchor="middle" fill="#5b564d">${esc(bulanID80(r.bulan).replace(' ', ''))}</text>`;
  });
  svg += `</svg>`;
  return svg;
}

function V_optsTahunBBN1() {
  const thnNow = new Date().getFullYear();
  const opsi = [];
  for (let y = thnNow; y >= thnNow - 4; y--) opsi.push(String(y));
  return opsi;
}

function kartuBBN1HTML() {
  const dropdownTahun = `<div class="vbar" style="margin-top:2px">
     <select id="bbn1_thn">
       ${V_optsTahunBBN1().map(t => `<option value="${t}" ${t === V_BBN1BLN.tahunPilih ? 'selected' : ''}>${t}</option>`).join('')}
       <option value="" ${V_BBN1BLN.tahunPilih === '' ? 'selected' : ''}>Semua tahun (lebih lambat)</option>
     </select>
    </div>`;

  if (V_BBN1BLN.err) {
    return `<div class="sec"><h3>BBN1 &amp; PKB Pokok dari BBN1 per Bulan</h3>
      ${dropdownTahun}
      <div class="notebox" style="border-color:var(--red);margin-top:8px">⚠ ${esc(V_BBN1BLN.err)}</div></div>`;
  }
  const rows = V_BBN1BLN.cache[V_BBN1BLN.tahunPilih];
  if (!rows) return '';  /* masih dimuat, ditunggu pemanggil */

  if (!rows.length) {
    return `<div class="sec"><h3>BBN1 &amp; PKB Pokok dari BBN1 per Bulan</h3>
      ${dropdownTahun}
      <div class="notebox" style="margin-top:10px">Belum ada transaksi dengan BBN1 (bea_bbn1_pokok &gt; 0) tercatat untuk cakupan ini.</div></div>`;
  }

  const totUnit = rows.reduce((a, r) => a + (r.unit || 0), 0);
  const totBbn1 = rows.reduce((a, r) => a + (+r.bbn1_pokok || 0), 0);
  const totPkb = rows.reduce((a, r) => a + (+r.pkb_pokok_bbn1 || 0), 0);
  const urutKronologis = rows.slice().sort((a, b) => a.bulan < b.bulan ? -1 : 1);

  const tabel = rows.slice().reverse().map(r => `<tr>
      <td><b>${bulanID80(r.bulan)}</b></td>
      <td class="num">${V_fmt(r.unit)}</td>
      <td class="num">${V_rpS(+r.bbn1_pokok || 0)}</td>
      <td class="num">${V_rpS(+r.pkb_pokok_bbn1 || 0)}</td>
      <td class="num"><b>${V_rpS((+r.bbn1_pokok || 0) + (+r.pkb_pokok_bbn1 || 0))}</b></td>
    </tr>`).join('');

  return `<div class="sec"><h3>BBN1 &amp; PKB Pokok dari BBN1 per Bulan</h3>
    <div class="d">Tren kendaraan yang membayar BBN1 (pendaftaran baru/balik nama pertama) tiap bulan, dari kolom
     <code>bea_bbn1_pokok</code> pada transaksi yang nilainya &gt; 0. <b>PKB Pokok dari BBN1</b> = kolom
     <code>pkb_pokok</code> pada baris transaksi BBN1 yang SAMA itu (PKB tahun pertama yang dibayar bersamaan) —
     unit-nya sama untuk dua metrik karena berasal dari baris transaksi yang sama.</div>
    ${dropdownTahun}
    <div class="kpis" style="margin-top:10px">
     ${V_kpi(V_fmt(totUnit), 'Total Unit BBN1', 'transaksi dengan bea_bbn1_pokok > 0', 'b')}
     ${V_kpi(V_rpS(totBbn1), 'Total BBN1 Pokok', 'bea_bbn1_pokok terkumpul', 'a')}
     ${V_kpi(V_rpS(totPkb), 'Total PKB Pokok dari BBN1', 'pkb_pokok pada transaksi BBN1', 'g')}
    </div>

    <div style="margin-top:16px;font-weight:700;font-size:12.5px;color:var(--muted)">Tren Unit per Bulan</div>
    <div style="overflow-x:auto;margin-top:4px">${V_svgBarTunggal80(urutKronologis, r => r.unit, '#1e5fbf', v => V_fmt(Math.round(v)))}</div>

    <div style="margin-top:16px;font-weight:700;font-size:12.5px;color:var(--muted)">Tren Rupiah per Bulan
      <span style="font-weight:400"><span style="display:inline-block;width:9px;height:9px;background:#c98a1e;border-radius:2px;margin-left:8px;margin-right:3px"></span>BBN1 Pokok
      <span style="display:inline-block;width:9px;height:9px;background:#1c8a5e;border-radius:2px;margin-left:10px;margin-right:3px"></span>PKB Pokok dari BBN1</span></div>
    <div style="overflow-x:auto;margin-top:4px">${V_svgBarGanda80(urutKronologis, r => +r.bbn1_pokok || 0, '#c98a1e', 'BBN1 Pokok', r => +r.pkb_pokok_bbn1 || 0, '#1c8a5e', 'PKB Pokok dari BBN1', v => V_rpS(v))}</div>

    <div class="vtablewrap" style="max-height:420px;margin-top:16px"><table class="vtable">
     <thead><tr><th>Bulan</th><th>Unit</th><th>BBN1 Pokok</th><th>PKB Pokok dari BBN1</th><th>Total</th></tr></thead>
     <tbody>${tabel}
     <tr style="font-weight:800;border-top:2px solid var(--line)">
       <td>TOTAL</td><td class="num">${V_fmt(totUnit)}</td><td class="num">${V_rpS(totBbn1)}</td>
       <td class="num">${V_rpS(totPkb)}</td><td class="num">${V_rpS(totBbn1 + totPkb)}</td></tr>
     </tbody></table></div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:9px">Sumber: tabel <b>transaksi_pkb</b> lewat fungsi <b>bbn1_per_bulan()</b>. Dropdown tahun di kartu ini terpisah dari kartu "Pembayaran per Bulan" di atas.</div>
   </div>`;
}

function pasangKartuBBN1() {
  const wrap = document.getElementById('bayarwrap');
  if (!wrap) return;
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())) return;
  let holder = document.getElementById('bbn1bln_holder');
  if (!holder) {
    holder = document.createElement('div');
    holder.id = 'bbn1bln_holder';
    wrap.appendChild(holder);
  }
  if (!V_BBN1BLN.memuat && !V_BBN1BLN.cache[V_BBN1BLN.tahunPilih] && !V_BBN1BLN.err) {
    V_ambilBBN1PerBulan(V_BBN1BLN.tahunPilih).then(() => { try { pasangKartuBBN1(); } catch (e) { console.error('v80 kartu BBN1 gagal', e); } });
  }
  holder.innerHTML = kartuBBN1HTML();
  pasangDropdownBBN1(holder);
}
function pasangDropdownBBN1(holder) {
  const sel = holder.querySelector('#bbn1_thn');
  if (!sel) return;
  sel.onchange = e => {
    V_BBN1BLN.tahunPilih = e.target.value || '';
    V_BBN1BLN.err = '';
    pasangKartuBBN1();
  };
}

if (typeof renderBayarBulan === 'function') {
  const _rbb2 = renderBayarBulan;
  renderBayarBulan = function () {
    const r = _rbb2.apply(this, arguments);
    try { pasangKartuBBN1(); } catch (e) { console.error('v80 kartu BBN1 gagal', e); }
    return r;
  };
}
})();
