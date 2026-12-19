/* ============================================================================
   SIPOTDA v134
   1. Kosongkan impor PER JENIS, benar-benar menghapus di Supabase
      (Alat Berat: Database WP, SPOPD, SKPD/Penetapan, Realisasi;
       Air Permukaan: Database WP, Realisasi). Perangkat lain ikut bersih
      lewat penanda pengosongan (sipotda_reset_muat).
   2. Pembacaan laporan realisasi:
      - tanggal sel Excel tidak lagi mundur sehari di zona WITA (V_tglSheetjs)
      - Air Permukaan: sheet tersembunyi/bantu dilewati, sheet bulanan yang
        berisi data kumulatif tidak dihitung dobel, baris BELUM BAYAR tidak
        dihitung sebagai realisasi, kunci data sama antara lokal dan server
      - pencocokan otomatis dengan sheet rekap bulanan di berkas
   3. Peta Potensi layar penuh di tablet.
   ============================================================================ */
window.SIPOTDA_VERSI = "v135";
(function () {
const fmt = n => (typeof V_fmt === 'function') ? V_fmt(n) : String(n);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rpS = n => (typeof V_rpS === 'function') ? V_rpS(n) : 'Rp ' + fmt(Math.round(n));
const online = () => typeof V_srvAktif === 'function' && V_srvAktif();

/* ------------------------------------------------------------------ 1. KOSONGKAN */
const SPEC = {
  ab_wp:        { modul: 'ab', jenis: 'wp',        label: 'Database', judul: 'Database WP Alat Berat', satuan: 'WP', input: 'ab_wp_file',
                  n: () => Object.keys(V_WPAB.m || {}).length + (V_WPAB.calon || []).length,
                  reset: () => { V_WPAB.m = {}; V_WPAB.calon = []; V_WPAB.riwayat = []; },
                  simpan: () => localStorage.setItem(V_WPABKEY, JSON.stringify(V_WPAB)) },
  ab_spopd:     { modul: 'ab', jenis: 'spopd',     label: 'SPOPD', judul: 'SPOPD Alat Berat', satuan: 'baris', input: 'ab_spopd_file',
                  n: () => Object.keys(V_SPOPD.tx || {}).length,
                  reset: () => { V_SPOPD.tx = {}; V_SPOPD.riwayat = []; },
                  simpan: () => localStorage.setItem(V_SPOPDKEY, JSON.stringify(V_SPOPD)) },
  ab_penetapan: { modul: 'ab', jenis: 'penetapan', label: 'SKPD / Penetapan', judul: 'SKPD / Penetapan Alat Berat', satuan: 'baris', input: 'ab_penetap_file',
                  n: () => Object.keys(V_PENETAP.tx || {}).length,
                  reset: () => { V_PENETAP.tx = {}; V_PENETAP.riwayat = []; },
                  simpan: () => localStorage.setItem(V_PENETAPKEY, JSON.stringify(V_PENETAP)) },
  ab_realisasi: { modul: 'ab', jenis: 'realisasi', label: 'Realisasi', judul: 'Realisasi PAB (Alat Berat)', satuan: 'baris', input: 'ab_imp_file',
                  n: () => Object.keys(V_PAB.tx || {}).length,
                  reset: () => { V_PAB.tx = {}; V_PAB.riwayat = []; },
                  simpan: () => localStorage.setItem(V_PABKEY, JSON.stringify(V_PAB)) },
  ap_wp:        { modul: 'ap', jenis: 'wp',        label: 'Database', judul: 'Database WP Air Permukaan', satuan: 'WP', input: 'ap_wp_file',
                  n: () => Object.keys(V_WPAP.m || {}).length,
                  reset: () => { V_WPAP.m = {}; V_WPAP.riwayat = []; },
                  simpan: () => localStorage.setItem(V_WPAPKEY, JSON.stringify(V_WPAP)) },
  ap_realisasi: { modul: 'ap', jenis: 'realisasi', label: 'Realisasi', judul: 'Realisasi Air Permukaan', satuan: 'baris', input: 'ap_imp_file',
                  n: () => Object.keys(V_APX.tx || {}).length,
                  reset: () => { V_APX.tx = {}; V_APX.riwayat = []; },
                  simpan: () => localStorage.setItem(V_APXKEY, JSON.stringify(V_APX)) }
};
const KUNCI_AB = ['ab_wp', 'ab_spopd', 'ab_penetapan', 'ab_realisasi'], KUNCI_AP = ['ap_wp', 'ap_realisasi'];
Object.keys(SPEC).forEach(k => { SPEC[k].kunci = k; });

async function rpcPost(nama, badan) {
  const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(badan || {}) });
  const txt = await res.text().catch(() => '');
  let data = null; try { data = JSON.parse(txt); } catch (e) {}
  return { ok: res.ok, status: res.status, data, txt };
}
function pesanGalat(r, s) {
  const msg = (r.data && (r.data.message || r.data.hint)) || r.txt || '';
  if (r.status === 404 || /PGRST202|42883|Could not find the function/i.test(r.txt)) return 'Fungsi pengosongan belum ada di Supabase.\n\nJalankan berkas supabase_v134_kosongkan.sql di SQL Editor Supabase (cukup sekali), lalu klik tombol ini lagi.\n\nData TIDAK dihapus.';
  if (/Hanya admin/i.test(msg)) return 'Hanya admin yang boleh mengosongkan data. Data TIDAK dihapus.';
  if (r.status === 401) return 'Sesi login berakhir. Masuk lagi lalu ulangi. Data TIDAK dihapus.';
  if (r.status === 403) return 'Akses ditolak untuk akun ini. Data TIDAK dihapus.';
  return 'Gagal mengosongkan di Supabase (HTTP ' + r.status + '):\n' + String(msg).slice(0, 400) + '\n\nData TIDAK dihapus.';
}

const ACK = 'sipotda_reset_ack_v1';
const ackGet = () => { try { return JSON.parse(localStorage.getItem(ACK) || '{}') || {}; } catch (e) { return {}; } };
const ackSet = (k, v) => { const a = ackGet(); a[k] = v; try { localStorage.setItem(ACK, JSON.stringify(a)); } catch (e) {} };

function segarkanTampilan(modul) {
  const fn = modul === 'ab' ? ['renderABImp', 'renderABDash', 'renderABList'] : ['renderAPImp', 'renderAPDash', 'renderAPList'];
  fn.forEach(f => { try { if (typeof window[f] === 'function') window[f](); } catch (e) { console.error(f, e); } });
}

async function kosongkan(key, tombol, ket) {
  const s = SPEC[key], n = s.n(), srv = online();
  if (!n && !srv) { alert('Belum ada data ' + s.judul + ' untuk dikosongkan.'); return; }
  if (srv && !(typeof V_AUTH !== 'undefined' && V_AUTH.admin())) { alert('Hanya admin yang boleh mengosongkan data di server.'); return; }
  const m = 'Kosongkan impor ' + s.judul + '?\n\n'
    + (n ? fmt(n) + ' ' + s.satuan + ' di perangkat ini' : 'Tidak ada data di perangkat ini')
    + (srv ? ' DAN seluruh data jenis ini di Supabase (server).\nData hilang untuk semua pengguna; perangkat lain ikut bersih saat aplikasi dibuka lagi.'
           : ' (server tidak tersambung, jadi hanya perangkat ini).')
    + '\n\nJenis impor lain TIDAK disentuh. Tindakan ini tidak bisa dibatalkan.';
  if (!confirm(m)) return;
  tombol.disabled = true; ket.className = 'ket'; ket.textContent = 'Mengosongkan…';
  let dihapusServer = null;
  try {
    if (srv) {
      const r = await rpcPost(s.modul + '_kosongkan', { p_jenis: s.jenis });
      if (!r.ok) { ket.className = 'ket err'; ket.textContent = 'Gagal, data tidak dihapus.'; alert(pesanGalat(r, s)); return; }
      dihapusServer = r.data && r.data.dihapus;
      if (r.data && r.data.waktu) ackSet(s.kunci, +r.data.waktu);
    }
    s.reset();
    try { s.simpan(); } catch (e) { console.error(e); }
    segarkanTampilan(s.modul);
    const box = document.querySelector('[data-v134k="' + key + '"]');
    const ket2 = box && box.parentElement.querySelector('.ket');
    if (ket2) { ket2.className = 'ket ok'; ket2.textContent = '✔ Dikosongkan' + (dihapusServer !== null ? ' · ' + fmt(dihapusServer) + ' baris dihapus di server' : ' (hanya perangkat ini)') + '. Silakan impor ulang berkasnya.'; }
  } catch (e) {
    console.error(e); ket.className = 'ket err'; ket.textContent = 'Gagal: ' + (e.message || e);
  } finally { tombol.disabled = false; }
}

function pasangTombolKosongkan(keys) {
  keys.forEach(key => {
    const s = SPEC[key], inp = document.getElementById(s.input); if (!inp) return;
    const sec = inp.closest('.sec'); if (!sec || sec.querySelector('[data-v134k="' + key + '"]')) return;
    const box = document.createElement('div'); box.className = 'v134-kosong';
    const b = document.createElement('button'); b.className = 'fbtn sec'; b.type = 'button'; b.setAttribute('data-v134k', key); b.setAttribute('data-adm', '1');
    const n = s.n();
    b.textContent = '🗑️ Kosongkan Impor ' + s.label + (n ? ' (' + fmt(n) + ')' : '');
    b.title = 'Hapus data ' + s.judul + ' dari perangkat ini dan dari Supabase. Jenis lain tidak ikut terhapus.';
    const ket = document.createElement('span'); ket.className = 'ket';
    b.onclick = () => kosongkan(key, b, ket);
    box.appendChild(b); box.appendChild(ket);
    const vbar = inp.closest('.vbar'); (vbar || inp).insertAdjacentElement('afterend', box);
  });
  ['ab_imp_clear_top', 'ap_imp_clear_top', 'ab_imp_clear', 'ap_imp_clear'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
}
if (typeof renderABImp === 'function') { const _o = renderABImp; renderABImp = function () { const r = _o.apply(this, arguments); try { pasangTombolKosongkan(KUNCI_AB); } catch (e) { console.error('v134 tombol AB', e); } return r; }; }
if (typeof renderAPImp === 'function') { const _o = renderAPImp; renderAPImp = function () { const r = _o.apply(this, arguments); try { pasangTombolKosongkan(KUNCI_AP); } catch (e) { console.error('v134 tombol AP', e); } return r; }; }

/* perangkat lain: bila server sudah dikosongkan setelah terakhir perangkat ini sinkron, buang salinan lokalnya
   SEBELUM data server digabung, supaya data lama tidak naik lagi ke server. */
async function terapkanPenandaKosong(keys) {
  if (!online()) return false;
  let r; try { r = await rpcPost('sipotda_reset_muat', {}); } catch (e) { return false; }
  if (!r || !r.ok || !r.data || typeof r.data !== 'object') return false;
  const a = ackGet(); let ada = false;
  keys.forEach(k => {
    const w = +r.data[k] || 0;
    if (w && w > (+a[k] || 0)) { try { SPEC[k].reset(); SPEC[k].simpan(); ada = true; } catch (e) {} ackSet(k, w); }
  });
  return ada;
}
if (typeof V_muatAPLive === 'function') {
  const _o = V_muatAPLive;
  V_muatAPLive = async function () {
    try { await terapkanPenandaKosong(KUNCI_AP); } catch (e) {}
    const r = await _o.apply(this, arguments);
    try { if (V134_rapikanAP()) { if (typeof renderAPDash === 'function') renderAPDash(); if (typeof renderAPList === 'function') renderAPList(); } } catch (e) { console.error('v134 rapikan AP', e); }
    return r;
  };
}
if (typeof V_muatABLive === 'function') {
  const _o = V_muatABLive;
  V_muatABLive = async function () {
    try { await terapkanPenandaKosong(KUNCI_AB); } catch (e) {}
    return _o.apply(this, arguments);
  };
}

/* ------------------------------------------------------------------ 2. BACA LAPORAN REALISASI */
Object.assign(ID_BULAN, { january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, august: 8, october: 10, december: 12 });

const hidden = (wb, sn) => { try { const i = wb.SheetNames.indexOf(sn), s = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i]; return !!(s && s.Hidden); } catch (e) { return false; } };
const pakaiNorm = s => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
const apBase = r => [normName(r.perusahaanAsli || r.perusahaan || ''), String(r.npa || '').trim(), pakaiNorm(r.pemakaian), r.tgl_tetap || '', +r.volume || 0].join('|');
const iso = t => t ? t.y + '-' + String(t.m).padStart(2, '0') + '-' + String(t.d).padStart(2, '0') : '';

/* satu transaksi AP = satu kunci, apa pun asalnya (impor lokal, id server lama, id baru) */
window.V134_rapikanAP = function () {
  const ent = Object.entries(V_APX.tx || {}); if (!ent.length) return false;
  const grup = new Map();
  ent.forEach(([k, r]) => { const b = apBase(r); let g = grup.get(b); if (!g) { g = []; grup.set(b, g); } g.push([k, r]); });
  let berubah = false; const baru = {};
  grup.forEach((g, b) => {
    const kanon = g.filter(([k]) => k === b || (k.startsWith(b + '#') && /^\d+$/.test(k.slice(b.length + 1))));
    const urut = k => k === b ? 1 : parseInt(k.slice(b.length + 1), 10);
    let pilih;
    if (kanon.length) pilih = kanon.sort((x, y) => urut(x[0]) - urut(y[0]));
    else {
      const sv = g.find(([k, r]) => k === normName(r.perusahaanAsli) + '|' + r.tgl_terima + '|' + r.pokok + '|' + r.npa);
      pilih = [sv || g[0]];
    }
    if (pilih.length !== g.length) berubah = true;
    pilih.forEach(([k, r], i) => { const nk = i === 0 ? b : b + '#' + (i + 1); if (nk !== k || r.id !== nk) berubah = true; r.id = nk; baru[nk] = r; });
  });
  if (berubah) { V_APX.tx = baru; try { localStorage.setItem(V_APXKEY, JSON.stringify(V_APX)); } catch (e) {} }
  return berubah;
};

/* sheet rekap bulanan di berkas (untuk dicocokkan dengan hasil baca) */
function bacaRekap(wb) {
  const BL = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 };
  for (const sn of wb.SheetNames) {
    if (hidden(wb, sn)) continue;
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
    for (let i = 0; i < Math.min(raw.length, 15); i++) {
      const row = (raw[i] || []).map(c => String(c === null || c === undefined ? '' : c).toLowerCase().replace(/\s+/g, ' ').trim());
      const ib = row.indexOf('bulan'), ip = row.findIndex(c => c.startsWith('pokok')), id = row.findIndex(c => c.startsWith('denda'));
      if (ib < 0 || ip < 0 || id < 0) continue;
      const it = row.findIndex(c => c.startsWith('jml transaksi') || c.startsWith('jumlah transaksi'));
      const bulan = {};
      for (let j = i + 1; j < raw.length; j++) {
        const nm = String(raw[j][ib] === undefined ? '' : raw[j][ib]).toLowerCase().trim(), m = BL[nm];
        if (!m) { if (Object.keys(bulan).length && /total|jumlah/.test(nm)) break; continue; }
        if (bulan[m]) break;
        bulan[m] = { pokok: V_num(raw[j][ip]), denda: V_num(raw[j][id]), n: it >= 0 ? V_num(raw[j][it]) : null };
      }
      if (Object.keys(bulan).length >= 3) return { sheet: sn, bulan };
    }
  }
  return null;
}
function htmlBanding(rekap, rows) {
  if (!rekap) return '';
  const thn = {}; rows.forEach(r => { if (r.tgl_terima) { const y = r.tgl_terima.slice(0, 4); thn[y] = (thn[y] || 0) + 1; } });
  const y = Object.keys(thn).sort((a, b) => thn[b] - thn[a])[0]; if (!y) return '';
  const per = Array.from({ length: 13 }, () => ({ pokok: 0, denda: 0, n: 0 }));
  rows.forEach(r => { if (r.tgl_terima && r.tgl_terima.slice(0, 4) === y) { const m = +r.tgl_terima.slice(5, 7); per[m].pokok += +r.pokok || 0; per[m].denda += +r.denda || 0; per[m].n++; } });
  let baris = '', semuaCocok = true, tp = 0, td = 0, rp = 0, rd = 0;
  for (let m = 1; m <= 12; m++) {
    const rk = rekap.bulan[m] || { pokok: 0, denda: 0, n: null }, a = per[m];
    if (!rk.pokok && !rk.denda && !a.pokok && !a.denda) continue;
    const dP = a.pokok - rk.pokok, dD = a.denda - rk.denda, dN = rk.n === null ? 0 : a.n - rk.n;
    const cocok = Math.abs(dP) < 1 && Math.abs(dD) < 1 && dN === 0; if (!cocok) semuaCocok = false;
    tp += a.pokok; td += a.denda; rp += rk.pokok; rd += rk.denda;
    baris += `<tr><td>${ID_BULAN_NM[m]}</td><td>${rpS(rk.pokok)}</td><td>${rpS(a.pokok)}</td><td>${rpS(rk.denda)}</td><td>${rpS(a.denda)}</td>
      <td class="${cocok ? 'ok' : 'bad'}">${cocok ? '✔ cocok' : '⚠ selisih ' + (Math.abs(dP) >= 1 ? 'pokok ' + rpS(dP) : '') + (Math.abs(dD) >= 1 ? ' denda ' + rpS(dD) : '') + (dN ? ' · ' + dN + ' transaksi' : '')}</td></tr>`;
  }
  baris += `<tr><th>Total ${y}</th><th>${rpS(rp)}</th><th>${rpS(tp)}</th><th>${rpS(rd)}</th><th>${rpS(td)}</th><th>${semuaCocok ? '✔' : '⚠'}</th></tr>`;
  return `<div class="v134-rekap"><b style="font-size:12px">Pencocokan dengan sheet rekap "${esc(rekap.sheet)}" di berkas</b>
    <div class="vtablewrap" style="max-height:none;margin-top:6px"><table><thead><tr><th>Bulan</th><th>Pokok rekap</th><th>Pokok terbaca</th><th>Denda rekap</th><th>Denda terbaca</th><th>Status</th></tr></thead><tbody>${baris}</tbody></table></div>
    <div style="font-size:11px;color:var(--muted);margin-top:4px">${semuaCocok ? 'Semua bulan sama dengan rekap di berkas.' : 'Ada selisih: periksa baris pada bulan yang bertanda ⚠ di berkas sumber (mis. tanggal bayar salah ketik).'}</div></div>`;
}

/* ---- impor Air Permukaan ---- */
window.V134_importAPX = function (file) {
  const out = document.getElementById('ap_imp_hasil');
  out.innerHTML = '<div class="skel" style="height:16px;margin-top:12px"></div><div class="skel" style="height:16px;width:60%"></div>';
  const rd = new FileReader();
  rd.onload = ev => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
      const kand = [];
      wb.SheetNames.forEach(sn => {
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }); if (!raw.length) return;
        const hi = V_cariBarisHeader(raw, ['nama perusahaan', 'alat ukur', 'pokok']); if (hi < 0) return;
        kand.push({ sn, raw, hi, hid: hidden(wb, sn) });
      });
      const tampak = kand.filter(k => !k.hid), pakai = tampak.length ? tampak : kand, dilewati = tampak.length ? kand.filter(k => k.hid).map(k => k.sn) : [];
      let totalBaris = 0, ditolak = 0, nBayar = 0, nBelum = 0, tagihanBelum = 0, tglRusak = [];
      /* 1) baca tiap sheet ke daftar transaksi (belum disimpan) */
      const parsed = pakai.map(({ sn, raw, hi }) => {
        const P = { sn, recs: [], total: 0, tolak: 0, rusak: [] };
        const col = V_buatColMatcher(raw[hi].map(h => String(h || '').trim()));
        const cnama = col('nama perusahaan'), ctp = col('tanggal penetapan'), ctr = col('tanggal penerimaan', 'tanggal pembayaran'), cmedia = col('media transaksi'),
          cpakai = col('pemakaian'), cdasar = col('dasar hukum'), calamat = col('alamat'), cjenisusaha = col('jenis usaha'), cklas = col('klasifikasi'),
          calat = col('alat ukur'), cnpa = col('npa'), cvol = col('volume'), cpokok = col('pokok (rp)', 'pokok'), cdenda = col('denda (rp)', 'denda'), cjumlah = col('jumlah (rp)', 'jumlah');
        if (cnama < 0) return P;
        const occ = new Map();
        for (let r = hi + 1; r < raw.length; r++) {
          const row = raw[r]; if (!row || !row.some(c => String(c || '').trim() !== '')) continue;
          P.total++;
          const nama = String(row[cnama] || '').trim();
          if (!nama || V_isBarisTotal(nama)) { P.tolak++; continue; }
          const rawTerima = ctr >= 0 ? row[ctr] : '', tglTerima = V_parseTglFleks(rawTerima), tglTetap = ctp >= 0 ? V_parseTglFleks(row[ctp]) : null;
          if (!tglTerima && String(rawTerima || '').trim().length > 2) P.rusak.push(nama + ' → "' + String(rawTerima).trim() + '"');
          const tglPakai = tglTerima || tglTetap; if (!tglPakai) { P.tolak++; continue; }
          const pokokF = cpokok >= 0 ? V_num(row[cpokok]) : 0, dendaF = cdenda >= 0 ? V_num(row[cdenda]) : 0;
          const jumlahF = cjumlah >= 0 && V_num(row[cjumlah]) ? V_num(row[cjumlah]) : pokokF + dendaF;
          const bayar = !!tglTerima;
          const rec = {
            perusahaan: normName(V_namaBersih(nama)), perusahaanAsli: V_namaBersih(nama),
            tgl_tetap: iso(tglTetap), tgl_terima: iso(tglTerima), tahun: tglPakai.y, bulan: tglPakai.m,
            media: cmedia >= 0 ? String(row[cmedia] || '').trim() : '',
            pemakaian: cpakai >= 0 ? V_apTeksPemakaian(row[cpakai]) : '',
            dasar_hukum: cdasar >= 0 ? String(row[cdasar] || '').trim() : '',
            alamat: calamat >= 0 ? String(row[calamat] || '').trim() : '',
            jenis_usaha: cjenisusaha >= 0 ? String(row[cjenisusaha] || '').trim() : '',
            klasifikasi: cklas >= 0 ? String(row[cklas] || '').trim() : '',
            alat_ukur: calat >= 0 ? V_rapikanAlatUkur(row[calat]) : '',
            npa: cnpa >= 0 ? String(row[cnpa] || '').trim() : '',
            volume: cvol >= 0 ? V_num(row[cvol]) : 0,
            /* belum dibayar: nilainya ketetapan (tagihan), BUKAN realisasi */
            pokok: bayar ? pokokF : 0, denda: bayar ? dendaF : 0, jumlah: bayar ? jumlahF : 0,
            tagihan: bayar ? 0 : jumlahF, bayar: bayar ? 1 : 0,
            src_sheet: sn, src_file: file.name
          };
          const base = apBase(rec), n = (occ.get(base) || 0) + 1; occ.set(base, n);
          const key = n === 1 ? base : base + '#' + n; rec.id = key;
          P.recs.push([key, rec]);
        }
        return P;
      });
      /* 2) sheet bulanan yang isinya kumulatif (sheet lebih baru memuat hampir semua baris sheet lama) -> pakai yang terbaru saja */
      const dipakai = [], tercakup = [], U = new Set();
      for (let i = parsed.length - 1; i >= 0; i--) {
        const P = parsed[i]; if (!P.recs.length) { dipakai.unshift(P); continue; }
        const irisan = P.recs.filter(([k]) => U.has(k)).length;
        if (U.size && irisan / P.recs.length >= 0.85) { tercakup.unshift(P.sn); continue; }
        P.recs.forEach(([k]) => U.add(k)); dipakai.unshift(P);
      }
      const baruRun = new Map();
      dipakai.forEach(P => {
        totalBaris += P.total; ditolak += P.tolak; tglRusak = tglRusak.concat(P.rusak);
        P.recs.forEach(([k, rec]) => { V_APX.tx[k] = rec; baruRun.set(k, rec); });
      });
      baruRun.forEach(r => { if (r.bayar) nBayar++; else { nBelum++; tagihanBelum += r.tagihan; } });
      const diganti = (function () { const a = Object.keys(V_APX.tx).length; V134_rapikanAP(); return a - Object.keys(V_APX.tx).length; })();
      const sisaLama = Object.entries(V_APX.tx).filter(([k, r]) => r.src_file === file.name && !baruRun.has(k)).length;
      V_APX.riwayat.push({ ts: todayStr(), file: file.name, sheet: dipakai.map(k => k.sn).join(', ') || '-', n: totalBaris, valid: baruRun.size, tolak: ditolak });
      V_saveAPX();
      const rows = Array.from(baruRun.values());
      out.innerHTML = `<div class="sumstrip" style="margin-top:12px"><b>${esc(file.name)}</b>
        <span class="sv">${dipakai.length} sheet dipakai (${esc(dipakai.map(k => k.sn).join(', ') || '-')})</span>
        <span class="sv" style="color:var(--green)">${fmt(baruRun.size)} transaksi tersimpan</span>
        <span class="sv">${fmt(nBayar)} sudah dibayar</span>
        ${nBelum ? `<span class="sv" style="color:var(--amber)">${fmt(nBelum)} belum dibayar (${rpS(tagihanBelum)}, tidak dihitung sebagai realisasi)</span>` : ''}
        ${ditolak ? `<span class="sv" style="color:var(--red)">${fmt(ditolak)} baris dilewati</span>` : ''}</div>
        ${dilewati.length ? `<div class="notebox" style="margin-top:8px">Sheet tersembunyi/bantu dilewati agar tidak terhitung dobel: ${esc(dilewati.join(', '))}.</div>` : ''}
        ${sisaLama ? `<div class="notebox" style="margin-top:8px;color:var(--red);font-weight:700">Masih ada ${fmt(sisaLama)} baris lama dari impor berkas ini di versi sebelumnya yang tidak ada pada hasil baca sekarang (sisa pembacaan sheet bantu/ganda). Agar total sama dengan laporan: klik "🗑️ Kosongkan Impor Realisasi" di atas, lalu impor berkas ini sekali lagi.</div>` : ''}
        ${tercakup.length ? `<div class="notebox" style="margin-top:8px">Sheet ${esc(tercakup.join(', '))} berisi data kumulatif yang sudah tercakup sheet terbaru, jadi tidak dihitung ulang.</div>` : ''}
        ${diganti > 0 ? `<div class="notebox" style="margin-top:8px">${fmt(diganti)} baris lama yang sama dengan hasil impor ini digabung, tidak dobel.</div>` : ''}
        ${tglRusak.length ? `<div class="notebox" style="margin-top:8px;color:var(--red)">Tanggal pembayaran tidak terbaca pada ${fmt(tglRusak.length)} baris (dianggap belum bayar): ${esc(tglRusak.slice(0, 3).join('; '))}${tglRusak.length > 3 ? ' …' : ''}. Perbaiki di berkas sumber bila perlu.</div>` : ''}
        ${htmlBanding(bacaRekap(wb), rows)}
        <div class="notebox" style="margin-top:10px">Impor ulang aman: transaksi yang sama (perusahaan + NPA + bulan pemakaian + tanggal tetap + volume) ditimpa dengan versi terbaru, tidak menumpuk. Sheet bulanan yang berisi data kumulatif otomatis disatukan.</div>`;
      if (typeof renderAPDash === 'function') renderAPDash();
      if (typeof renderAPList === 'function') renderAPList();
      pasangTombolKosongkan(KUNCI_AP);
    } catch (err) {
      console.error(err);
      out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${esc(err.message)}</div>`;
    }
  };
  rd.readAsArrayBuffer(file);
};

/* ---- PAB: pencocokan dengan sheet rekap, setelah impor asli selesai ---- */
if (typeof V_importPAB === 'function') {
  const _o = V_importPAB;
  V_importPAB = function (file) {
    const sebelum = (V_PAB.riwayat || []).length;
    const r = _o.apply(this, arguments);
    const t0 = Date.now();
    (function tunggu() {
      if ((V_PAB.riwayat || []).length > sebelum) {
        const rd = new FileReader();
        rd.onload = ev => {
          try {
            const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
            const rows = Object.values(V_PAB.tx).filter(x => x.src_file === file.name);
            const h = htmlBanding(bacaRekap(wb), rows), out = document.getElementById('ab_imp_hasil');
            const ganti = window.V134_PAB_GANTI || 0; window.V134_PAB_GANTI = 0;
            if (out) out.insertAdjacentHTML('beforeend', (ganti ? `<div class="notebox" style="margin-top:8px">${fmt(ganti)} baris lama dengan SKPD yang sama diganti hasil impor ini (tanpa dobel).</div>` : '') + h);
          } catch (e) { console.error('v134 rekap PAB', e); }
        };
        rd.readAsArrayBuffer(file);
      } else if (Date.now() - t0 < 20000) setTimeout(tunggu, 250);
    })();
    return r;
  };
}
/* rapikan PAB: SKPD yang sama diganti oleh impor terbaru (kunci lama memuat tanggal terima yang dulu mundur sehari) */
window.V134_PAB_BARU = new Set();
window.V134_pabCatat = function (key) { window.V134_PAB_BARU.add(key); };
window.V134_pabRapikan = function () {
  const idx = new Map();
  Object.entries(V_PAB.tx).forEach(([k, r]) => { if (!r.no_registrasi || !r.no_skpd) return; const b = r.no_registrasi + '|' + r.no_skpd + '|' + r.pokok; let g = idx.get(b); if (!g) { g = []; idx.set(b, g); } g.push(k); });
  let n = 0;
  idx.forEach(g => { if (g.length < 2 || !g.some(k => window.V134_PAB_BARU.has(k))) return; g.forEach(k => { if (!window.V134_PAB_BARU.has(k)) { delete V_PAB.tx[k]; n++; } }); });
  window.V134_PAB_BARU = new Set(); window.V134_PAB_GANTI = n; return n;
};

/* ------------------------------------------------------------------ 3. PETA POTENSI LAYAR PENUH */
(function () {
  const mapEl = () => document.querySelector('#mapview .map-wrap');
  const sizer = () => [60, 360, 900].forEach(ms => setTimeout(() => { try { if (typeof map !== 'undefined') map.invalidateSize(); } catch (e) {} }, ms));
  const mq = window.matchMedia ? window.matchMedia('(min-width:821px) and (max-width:1366px) and (pointer:coarse)') : null;
  const setTab = () => { document.body.classList.toggle('v134-tab', !!(mq && mq.matches)); sizer(); };
  if (mq) { (mq.addEventListener ? mq.addEventListener('change', setTab) : mq.addListener(setTab)); }
  setTab();

  const mv = document.getElementById('mapview');
  const cekAktif = () => { document.body.classList.toggle('v134-mapaktif', !!(mv && mv.classList.contains('active'))); sizer(); };
  if (mv && window.MutationObserver) new MutationObserver(cekAktif).observe(mv, { attributes: true, attributeFilter: ['class'] });
  cekAktif();

  /* laci daftar menutup sendiri begitu satu titik dipilih (seperti di ponsel) */
  const det = document.getElementById('detail'), aside = document.getElementById('mapaside');
  if (det && aside && window.MutationObserver) new MutationObserver(() => {
    if (det.classList.contains('open') && (document.body.classList.contains('v134-tab') || document.body.classList.contains('v134-full'))) aside.classList.remove('show');
  }).observe(det, { attributes: true, attributeFilter: ['class'] });

  const wrap = mapEl();
  if (wrap && !document.getElementById('mapfsbtn')) {
    const b = document.createElement('button'); b.id = 'mapfsbtn'; b.type = 'button'; b.textContent = '⛶ Layar penuh'; wrap.appendChild(b);
    const doc = document, root = doc.documentElement;
    const fsEl = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
    const masuk = () => {
      doc.body.classList.add('v134-full'); b.textContent = '✕ Keluar layar penuh';
      try { const rq = root.requestFullscreen || root.webkitRequestFullscreen; if (rq && !fsEl()) { const p = rq.call(root); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
      sizer();
    };
    const keluar = () => {
      doc.body.classList.remove('v134-full'); b.textContent = '⛶ Layar penuh';
      try { if (fsEl()) { const ex = doc.exitFullscreen || doc.webkitExitFullscreen; const p = ex && ex.call(doc); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
      sizer();
    };
    b.onclick = () => doc.body.classList.contains('v134-full') ? keluar() : masuk();
    const sinkron = () => { if (!fsEl() && doc.body.classList.contains('v134-full') && b.dataset.api === '1') { doc.body.classList.remove('v134-full'); b.textContent = '⛶ Layar penuh'; sizer(); } if (fsEl()) b.dataset.api = '1'; };
    doc.addEventListener('fullscreenchange', sinkron); doc.addEventListener('webkitfullscreenchange', sinkron);
    /* pindah menu lain: keluar dari mode layar penuh agar menu tidak tersembunyi */
    if (typeof switchView === 'function') { const _sv = switchView; switchView = function (v) { if (v !== 'mapview' && doc.body.classList.contains('v134-full')) keluar(); return _sv.apply(this, arguments); }; }
  }
  window.addEventListener('resize', sizer); window.addEventListener('orientationchange', () => setTimeout(sizer, 250));
})();
})();
