/* ===========================================================================
   SIPOTDA v69 -- IMPOR REALISASI BULANAN (Kendaraan > Impor Data)
   ---------------------------------------------------------------------------
   Diuji pada berkas "SMD_Juli_2026.xlsx" (33.163 baris x 89 kolom, 13 MB).

   Perbaikan dibanding sebelumnya:
   1. Pemetaan kolom: "swdkllj" tidak lagi mengena kolom kode "kd_trf_swdkllj"
      (yang terkirim dulu huruf "F", bukan nominal). Nama kolom ber-underscore
      dikenali persis; kolom berawalan kd_ (kode) tidak dipilih untuk isian nominal.
   2. Validasi: angka yang bukan angka dan tanggal yang tidak terbaca membuat
      BARIS itu dikarantina (ditampilkan + bisa diunduh), bukan lolos lalu
      menggagalkan seluruh kiriman di server. Angka berformat "1.500.000" dirapikan.
   3. Pembacaan hemat memori (mode dense + potongan baris): 11 dtk/1,0 GB -> 7 dtk/0,7 GB
      pada berkas di atas, hasil identik.
   4. Kirim bertahap (3.000 baris/permintaan) dengan ulang otomatis, progres,
      dan penjumlahan jawaban server; bukan satu permintaan 17 MB.
   5. Ringkasan periode (bulan tgl_bayar), total nominal untuk dicocokkan dengan
      sumber, peringatan bila periode sudah pernah dikirim.
   6. Storage: tidak ada baris yang disimpan di browser; panel "Penyimpanan
      Supabase" (butuh supabase_storage_ringkas.sql) menampilkan pemakaian nyata,
      perkiraan tambahan dari berkas yang akan dikirim, dan pengecekan jumlah
      baris periode itu di server sesudah kirim.
   Tidak ada data yang dihapus oleh modul ini.
   =========================================================================== */
(function () {
'use strict';
const ROOT = (typeof window !== 'undefined') ? window : globalThis;
const CHUNK = 3000, BACA_POTONG = 4000;
const RE_TGL = /tgl|tanggal|masa_akhir|akhir|awal|tg_/;
const RE_ANGKA = /^(pkb_|bea_|bbn1_)|^(swdkllj|opsen_pokok)$/;
const isTgl = f => RE_TGL.test(f), isAngka = f => RE_ANGKA.test(f);

/* ---------------------------------------------------------------------------
   1. FUNGSI MURNI (diuji di Node tanpa DOM)
   --------------------------------------------------------------------------- */
function angkaBersih(v) {          /* '' bila kosong, string angka bersih, atau null bila BUKAN angka */
  let s = String(v === null || v === undefined ? '' : v).trim();
  if (s === '') return '';
  s = s.replace(/^[Rr]p\.?\s*/, '').replace(/\s/g, '');
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) return s.replace(/\./g, '').replace(',', '.');   /* 1.500.000 (format Indonesia) */
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s)) return s.replace(/,/g, '');                       /* 1,500,000 */
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (/^-?\d+,\d+$/.test(s)) return s.replace(',', '.');
  return null;
}
const p2 = n => String(n).padStart(2, '0');
function isoTgl(v) {               /* sama semantiknya dengan V_toISODate di aplikasi */
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(v)) { const t = V_tglSheetjs(v); return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()); }
  let s = String(v).trim(); if (!s) return '';
  if (/^\d{4,6}$/.test(s)) { const b = new Date(Date.UTC(1899, 11, 30)); b.setUTCDate(b.getUTCDate() + (+s)); return b.toISOString().slice(0, 10); }
  s = s.replace(/[.]/g, '-').replace(/\//g, '-');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]);
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/); if (m) return m[3] + '-' + p2(m[2]) + '-' + p2(m[1]);
  const d = new Date(s); return isNaN(d) ? '' : d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}
/* Pemetaan kolom. Sama dengan V_tebakKolom lama, dengan dua perbaikan:
   (a) pencocokan persis mengabaikan perbedaan "_" dan spasi; (b) pada pencocokan "mengandung",
   kolom berawalan kd_ (kode) tidak dipilih untuk isian yang bukan kode. */
function tebakKolom(headers, spec) {
  const low = headers.map(h => String(h || '').toLowerCase().trim());
  const flat = s => s.replace(/[_\s]+/g, ' ');
  const lowF = low.map(flat);
  const map = {};
  for (const field in spec.kolom) {
    const kand = spec.kolom[field];
    let idx = -1;
    for (const k of kand) { idx = low.findIndex(h => h === k); if (idx >= 0) break; }
    if (idx < 0) for (const k of kand) { const kf = flat(k); idx = lowF.findIndex(h => h === kf); if (idx >= 0) break; }
    if (idx < 0) for (const k of kand) { idx = low.findIndex(h => h.includes(k) && !(/^kd_/.test(h) && !/^kd_/.test(field))); if (idx >= 0) break; }
    if (idx >= 0) map[field] = idx;
  }
  return map;
}
/* Ubah baris mentah menjadi rekaman + validasi. Kembali {rec} atau {tolak:alasan} */
function periksaBaris(row, map, spec, ctx) {
  const rec = {};
  for (const f in map) rec[f] = String(row[map[f]] === undefined || row[map[f]] === null ? '' : row[map[f]]).trim();
  const kurang = spec.wajib.filter(w => !rec[w]);
  if (kurang.length) return { tolak: 'kosong: ' + kurang.join(', '), np: rec.no_polisi || '' };
  for (const f in rec) {
    if (rec[f] === '') continue;
    if (isAngka(f)) {
      const b = angkaBersih(rec[f]);
      if (b === null) return { tolak: f + ' bukan angka (\'' + String(rec[f]).slice(0, 24) + '\'); kolom baris ini kemungkinan bergeser', np: rec.no_polisi || '' };
      rec[f] = b;
    } else if (isTgl(f)) {
      if (!isoTgl(rec[f])) {
        if (spec.wajib.indexOf(f) >= 0) return { tolak: f + ' tidak terbaca sebagai tanggal (\'' + String(rec[f]).slice(0, 24) + '\')', np: rec.no_polisi || '' };
        ctx.tglKosong[f] = (ctx.tglKosong[f] || 0) + 1;
      }
    }
  }
  return { rec };
}
/* Baca seluruh berkas -> ringkasan. XLSX disuntik supaya bisa diuji. */
function bacaBerkas(XLSX, arrayBuffer, spec) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true, dense: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) return { kosong: true };
  const ref = XLSX.utils.decode_range(ws['!ref']);
  const opsi = (r0, r1) => ({ header: 1, raw: false, defval: '', range: { s: { r: r0, c: 0 }, e: { r: r1, c: ref.e.c } } });
  const headers = (XLSX.utils.sheet_to_json(ws, opsi(0, 0))[0] || []).map(x => String(x || ''));
  const map = tebakKolom(headers, spec);
  const hilang = spec.wajib.filter(w => map[w] === undefined);
  const out = { kosong: false, headers, map, hilang, valid: [], tolak: [], n: 0, bulan: {}, jumlah: {}, tglMin: '', tglMax: '', dupKunci: 0, tglKosong: {}, catatan: {} };
  if (hilang.length) return out;
  const ctx = { tglKosong: out.tglKosong }, lihat = new Set();
  const punyaKunci = map.no_polisi !== undefined && map.tgl_bayar !== undefined;
  const angka = Object.keys(map).filter(isAngka);
  for (let s = 1; s <= ref.e.r; s += BACA_POTONG) {
    const e = Math.min(ref.e.r, s + BACA_POTONG - 1);
    const blok = XLSX.utils.sheet_to_json(ws, opsi(s, e));
    for (let i = 0; i < blok.length; i++) {
      const row = blok[i];
      if (!row.some(c => String(c === null || c === undefined ? '' : c).trim() !== '')) continue;
      out.n++;
      const baris = s + i + 1;
      const r = periksaBaris(row, map, spec, ctx);
      if (r.tolak) { out.tolak.push({ baris, alasan: r.tolak, np: r.np }); continue; }
      const rec = r.rec;
      if (typeof spec.olah === 'function') { const o = spec.olah(rec); if (o && o.tolak) { out.tolak.push({ baris, alasan: o.tolak, np: rec.no_polisi || '' }); continue; } if (o && o.catatan) out.catatan[o.catatan] = (out.catatan[o.catatan] || 0) + 1; }
      out.valid.push(rec);
      if (map.tgl_bayar !== undefined) {
        const t = isoTgl(rec.tgl_bayar);
        if (t) { const b = t.slice(0, 7); out.bulan[b] = (out.bulan[b] || 0) + 1; if (!out.tglMin || t < out.tglMin) out.tglMin = t; if (!out.tglMax || t > out.tglMax) out.tglMax = t; }
      }
      angka.forEach(f => { if (rec[f] !== '') out.jumlah[f] = (out.jumlah[f] || 0) + parseFloat(rec[f]); });
      if (punyaKunci) { const k = rec.no_polisi + '|' + isoTgl(rec.tgl_bayar); if (lihat.has(k)) out.dupKunci++; else lihat.add(k); }
    }
  }
  return out;
}
ROOT.V_REALISASI_API = { angkaBersih, isoTgl, tebakKolom, periksaBaris, bacaBerkas, CHUNK };
if (typeof module !== 'undefined' && module.exports) module.exports = ROOT.V_REALISASI_API;
if (typeof document === 'undefined' || typeof V_IMPORT_SPEC === 'undefined') return;

/* ===========================================================================
   2. TAMPILAN (menggantikan V_tebakKolom, V_bacaBerkas, V_kirimImpor yang lama;
      renderImpor dibungkus untuk menambah panel Penyimpanan)
   =========================================================================== */
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof V_fmt === 'function') ? V_fmt(Math.round(n)) : Math.round(n).toLocaleString('id-ID');
const rp = n => 'Rp ' + fmt(n);
const mb = b => (b / 1048576).toFixed(b >= 1e8 ? 0 : 1) + ' MB';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const namaBulan = ym => BLN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
let SENDING = false;

V_tebakKolom = function (headers, spec) { return tebakKolom(headers, spec); };

/* ---- server: storage & hitung periode ---- */
async function rpcS(nama, badan) {
  try {
    const res = await fetch(V_sbUrl('/rest/v1/rpc/' + nama), { method: 'POST', headers: V_sbHead(), body: JSON.stringify(badan || {}) });
    if (!res.ok) return { ok: false, status: res.status, teks: (await res.text().catch(() => '')).slice(0, 200) };
    return { ok: true, data: await res.json().catch(() => null) };
  } catch (e) { return { ok: false, status: 0, teks: String(e.message || e) }; }
}
const LIM_KEY = 'sipotda_batas_storage_mb';
const batasMB = () => { const v = +localStorage.getItem(LIM_KEY); return v > 0 ? v : 500; };
let CACHE_ST = null;
async function ambilStorage(paksa) {
  if (!paksa && CACHE_ST && Date.now() - CACHE_ST.t < 60000) return CACHE_ST.r;
  const r = await rpcS('storage_ringkas', {});
  CACHE_ST = { t: Date.now(), r }; return r;
}
const rataByte = (st, tbl) => { const t = st && st.ok && (st.data.tabel || []).find(x => x.nama === tbl); return t && t.baris >= 100 ? t.total_bytes / t.baris : null; };

/* ---- pratinjau ---- */
function petunjukSudahDikirim(p) {
  const per = Object.keys(p.bulan);
  const ada = (V_IMP.riwayat || []).filter(r => r.jalur === V_impJalur && r.status === 'tersimpan' && ((r.periode && per.indexOf(r.periode) >= 0) || r.file === p.file));
  return ada.length ? ada[ada.length - 1] : null;
}
function previewHTML(p, spec) {
  const kolom = Object.keys(spec.kolom), kolomContoh = kolom.concat(spec.tampilTambahan || []), hilang = p.hilang;
  let h = `<div class="sumstrip ${hilang.length ? 'est' : ''}" style="margin-top:12px"><b>${esc(p.file)}</b><span class="sv">${fmt(p.n)} baris</span>
    <span class="sv" style="color:var(--green)">${fmt(p.valid.length)} valid</span>
    ${p.tolak.length ? `<span class="sv" style="color:var(--red)">${fmt(p.tolak.length)} dikarantina</span>` : ''}
    <span class="sn">${hilang.length ? 'kolom wajib belum terdeteksi' : 'pemetaan kolom otomatis berhasil'}</span></div>`;
  const per = Object.keys(p.bulan).sort();
  if (per.length) {
    h += `<div class="notebox" style="margin-top:10px"><b>Periode (tgl_bayar):</b> ${per.map(b => namaBulan(b) + ' — ' + fmt(p.bulan[b]) + ' baris').join(' · ')}
      <span style="color:var(--muted)">(${esc(p.tglMin)} s/d ${esc(p.tglMax)})</span>
      ${per.length > 1 ? '<div style="color:#8F5E0C;margin-top:4px">⚠️ Berkas memuat lebih dari satu bulan. Pastikan ini memang berkas yang dimaksud.</div>' : ''}</div>`;
    const dulu = petunjukSudahDikirim(p);
    if (dulu) h += `<div class="notebox" style="margin-top:8px;border-color:#F0DCA5">ℹ️ Berkas/periode ini <b>sudah pernah dikirim</b> (${esc(dulu.ts)}${dulu.file ? ', ' + esc(dulu.file) : ''}). Mengirim lagi akan menimpa baris yang sama, bukan menambah baris baru.</div>`;
  }
  const jm = Object.keys(p.jumlah).filter(f => /pokok|denda|_pok$|swdkllj/.test(f));
  if (jm.length) h += `<div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:12px 0 6px">Total dalam berkas yang lolos (cocokkan dengan sumber)</div>
    <div class="vehbox">${jm.map(f => `<div class="vrow"><span>${esc(f)}</span><span class="vv" style="font-size:11px">${rp(p.jumlah[f])}</span></div>`).join('')}</div>`;
  h += `<div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:12px 0 6px">Pemetaan kolom</div>
    <div class="vehbox">${kolom.map(f => `<div class="vrow"><span>${esc(f)}${spec.wajib.includes(f) ? ' <b style="color:var(--red)">*</b>' : ''}</span>
      <span class="vv" style="font-size:11px">${p.map[f] !== undefined ? esc(p.headers[p.map[f]]) : '<span style="color:var(--muted)">— tidak ada —</span>'}</span></div>`).join('')}</div>`;
  if (hilang.length) h += `<div class="notebox" style="margin-top:10px">Kolom wajib <b>${hilang.join(', ')}</b> tidak ditemukan. Periksa judul kolom, atau unduh templat di atas.</div>`;
  if (p.valid.length) h += `<div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:12px 0 6px">Pratinjau 5 baris pertama</div>
    <div class="vtablewrap"><table class="vtable"><thead><tr>${kolomContoh.map(f => `<th>${esc(f)}</th>`).join('')}</tr></thead><tbody>
    ${p.valid.slice(0, 5).map(v => `<tr>${kolomContoh.map(f => `<td>${esc(v[f] || '-')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (p.tolak.length) h += `<div class="notebox" style="margin-top:10px;border-color:var(--red)"><b>${fmt(p.tolak.length)} baris dikarantina (tidak dikirim)</b> supaya tidak menggagalkan seluruh kiriman:
    <ul style="margin:6px 0 0;padding-left:18px">${p.tolak.slice(0, 5).map(t => `<li>baris ${t.baris}${t.np ? ' (' + esc(t.np) + ')' : ''}: ${esc(t.alasan)}</li>`).join('')}${p.tolak.length > 5 ? `<li>dan ${fmt(p.tolak.length - 5)} lainnya</li>` : ''}</ul>
    <button class="fbtn sec" id="imp_tolak_xls" style="margin-top:8px;padding:5px 11px;font-size:11px">⬇️ Unduh baris yang dikarantina (Excel)</button></div>`;
  const opsi = Object.entries(p.tglKosong || {});
  if (opsi.length) h += `<div class="notebox" style="margin-top:8px">Tanggal opsional yang tidak terbaca dikosongkan: ${opsi.map(([f, n]) => esc(f) + ' (' + fmt(n) + ')').join(', ')}.</div>`;
  const cat = Object.entries(p.catatan || {});
  if (cat.length) h += `<div class="notebox" style="margin-top:8px">Catatan: ${cat.map(([k, n]) => esc(k) + ' (' + fmt(n) + ' baris)').join('; ')}.</div>`;
  if (p.dupKunci) h += `<div class="notebox" style="margin-top:8px;border-color:#F0DCA5">⚠️ ${fmt(p.dupKunci)} baris punya no_polisi + tgl_bayar yang sama dengan baris lain di berkas ini. Server hanya menyimpan satu per pasangan.</div>`;
  const perluCek = !!spec.cekRpc;
  if (perluCek) h += `<div class="notebox" style="margin-top:12px;border-color:#F0DCA5"><b>Langkah 1 — cek dulu (tidak mengubah apa pun):</b> berapa kendaraan yang cocok, berapa yang akan terisi per kolom, dan apakah terjemahan kode → label sesuai dengan isi tabelmu.
      <div style="margin-top:8px"><button class="fbtn sec" id="imp_cek" ${(!p.valid.length || hilang.length || !V_SB_ON()) ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}>🔍 Cek dulu</button></div><div id="imp_cek_hasil" style="margin-top:8px"></div></div>`;
  h += `<div id="imp_server" style="margin-top:10px"></div>
    <div class="formbtns" style="margin-top:12px">
     <button class="fbtn pri" id="imp_kirim" ${(!p.valid.length || hilang.length || perluCek) ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}>${perluCek ? 'Langkah 2 — ' : ''}${V_SB_ON() ? '⬆️ Kirim ke Supabase' : '⬆️ Kirim (butuh Supabase)'}</button>
     <button class="fbtn sec" id="imp_uji" ${(!p.valid.length || hilang.length || !V_SB_ON()) ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''} title="Kirim 1 baris pertama dan tampilkan payload + jawaban mentah server untuk menemukan penyebab impor gagal">🧪 Uji Kirim (1 baris)</button>
     <button class="fbtn sec" id="imp_batal">✕ Batal</button></div><div id="imp_diag"></div>`;
  return h;
}
async function isiInfoServer(p, spec) {
  const box = document.getElementById('imp_server'); if (!box || !V_SB_ON()) return;
  box.innerHTML = `<div class="nj-mini" style="font-size:11px;color:var(--muted)">Memeriksa server…</div>`;
  const per = Object.keys(p.bulan).sort();
  const [st, hit] = await Promise.all([
    ambilStorage(false),
    (spec.tbl === 'transaksi_pkb' && per.length) ? rpcS('transaksi_hitung_periode', { p_dari: p.tglMin, p_sampai: p.tglMax }) : Promise.resolve(null)
  ]);
  if (!document.getElementById('imp_server') || V_impPrev !== p) return;
  const baris = p.valid.length, ada = hit && hit.ok && hit.data && hit.data.tersedia ? +hit.data.n : null;
  const rata = rataByte(st, spec.tbl);
  let h = '';
  if (ada !== null) h += `<div>Server sudah memuat <b>${fmt(ada)}</b> transaksi dengan tgl_bayar ${esc(p.tglMin)} s/d ${esc(p.tglMax)}. Berkas ini ${fmt(baris)} baris → perkiraan baris <b>baru</b> ≈ <b>${fmt(Math.max(0, baris - ada))}</b>${ada >= baris ? ' (periode ini kelihatannya sudah pernah dikirim: menimpa, tidak menambah storage)' : ''}.</div>`;
  else if (hit && !hit.ok) h += `<div style="color:var(--muted)">Jumlah transaksi periode di server belum bisa dicek (${hit.status === 404 ? 'jalankan supabase_storage_ringkas.sql' : 'HTTP ' + hit.status}).</div>`;
  if (st && st.ok) {
    const db = st.data.db_bytes, lim = batasMB() * 1048576, baru = ada !== null ? Math.max(0, baris - ada) : baris;
    const tambah = rata ? baru * rata : null;
    h += `<div style="margin-top:4px">Storage database sekarang <b>${mb(db)}</b> dari batas <b>${batasMB()} MB</b> (${Math.round(db / lim * 100)}%).${tambah !== null ? ` Kiriman ini menambah ≈ <b>${mb(tambah)}</b>${ada === null ? ' (batas atas: dianggap semua baris baru)' : ''} (rata-rata ${Math.round(rata)} byte/baris di tabel ${esc(spec.tbl)}, termasuk indeks).` : ''}</div>`;
    if (tambah !== null && db + tambah > 0.9 * lim) h += `<div style="color:var(--red);font-weight:700;margin-top:4px">⚠️ Setelah kiriman ini pemakaian bisa melewati 90% batas. Periksa panel Penyimpanan di bawah sebelum mengirim.</div>`;
  } else if (st && !st.ok) h += `<div style="color:var(--muted);margin-top:4px">Pemakaian storage tidak tersedia (${st.status === 404 ? 'jalankan supabase_storage_ringkas.sql' : (st.status === 401 || st.status === 403 ? 'hanya admin' : 'HTTP ' + st.status)}).</div>`;
  box.innerHTML = h ? `<div class="notebox">${h}</div>` : '';
}

/* bangun & pasang pratinjau untuk p/spec ke #imp_hasil (dipakai file yang baru dipilih maupun
   jalur gandengan yang menyusul otomatis sesudah kirim transaksi berhasil) */
function tampilkanPratinjau(p, spec) {
  const out = document.getElementById('imp_hasil');
  out.innerHTML = previewHTML(p, spec);
  const kirim = document.getElementById('imp_kirim');
  if (kirim && p.valid.length && !p.hilang.length) kirim.onclick = kirimBertahap;
  const cek = document.getElementById('imp_cek'); if (cek && p.valid.length && !p.hilang.length && V_SB_ON()) cek.onclick = () => jalankanCek(p, spec);
  const uji = document.getElementById('imp_uji');
  if (uji && p.valid.length && !p.hilang.length && V_SB_ON()) uji.onclick = V_ujiKirim;
  document.getElementById('imp_batal').onclick = () => { V_impPrev = null; out.innerHTML = ''; const f = document.getElementById('imp_file'); if (f) f.value = ''; };
  const tx = document.getElementById('imp_tolak_xls');
  if (tx) tx.onclick = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Baris di Excel', 'No. Polisi', 'Alasan']].concat(p.tolak.map(t => [t.baris, t.np, t.alasan]))), 'Dikarantina');
    XLSX.writeFile(wb, 'baris_dikarantina_' + p.file.replace(/\.[^.]+$/, '') + '.xlsx');
  };
  if (!spec.cekRpc) isiInfoServer(p, spec);          /* jalur update-saja tidak menambah baris, jadi tidak ada perkiraan storage */
}
V_bacaBerkas = function (file) {
  if (!file) return;
  const spec = V_IMPORT_SPEC[V_impJalur], out = document.getElementById('imp_hasil');
  out.innerHTML = `<div class="skel" style="height:16px;margin-top:12px"></div><div class="skel" style="height:16px;width:70%"></div>
    <div style="font-size:11px;color:var(--muted);margin-top:6px">Membaca ${esc(file.name)}… berkas bulanan yang besar bisa memakan 10–20 detik.</div>`;
  const rd = new FileReader();
  rd.onload = ev => setTimeout(() => {
    try {
      const p = bacaBerkas(XLSX, ev.target.result, spec);
      if (p.kosong) { out.innerHTML = '<div class="sumstrip est">Berkas kosong.</div>'; return; }
      p.file = file.name; p.spec = spec; p.raw = ev.target.result;   /* disimpan untuk jalur gandengan (mis. lengkapi atribut) tanpa unggah ulang */
      V_impPrev = p;
      tampilkanPratinjau(p, spec);
    } catch (err) { out.innerHTML = `<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${esc(err.message)}</div>`; }
  }, 30);
  rd.onerror = () => { out.innerHTML = '<div class="sumstrip est" style="margin-top:12px">Berkas tidak bisa dibaca.</div>'; };
  rd.readAsArrayBuffer(file);
};

/* ---- cek dulu (jalur yang mengubah data yang sudah ada) ---- */
const gabungSilang = (peta, x) => { const k = x.kode + '\u0001' + x.di_db; peta.set(k, (peta.get(k) || 0) + x.n); };
function nilaiSilang(peta, terjemah, judul) {
  const baris = Array.from(peta).map(([k, n]) => { const [kode, di] = k.split('\u0001'); return { kode, di, n, harap: terjemah[kode] }; }).sort((a, b) => b.n - a.n);
  const total = baris.reduce((s, x) => s + x.n, 0), salah = baris.filter(x => x.harap && x.harap !== x.di).reduce((s, x) => s + x.n, 0);
  const tanpa = baris.filter(x => !x.harap);
  return { judul, baris, total, salah, tanpa, ok: !(total >= 50 && salah / total > 0.02) };
}
/* pemeriksaan lewat server, dipakai UI "Cek dulu" maupun jalur gandengan yang berjalan tanpa layar */
async function cekLewatServer(spec, rows, prog) {
  const agg = {}, sp = new Map(), sb = new Map(); let dilewati = [];
  for (let i = 0; i < rows.length; i += CHUNK) {
    if (prog) prog(Math.min(i + CHUNK, rows.length), rows.length);
    const r = await rpcS(spec.cekRpc, { p_rows: rows.slice(i, i + CHUNK) });
    if (!r.ok) { const e = new Error(r.status === 404 ? 'Fungsi ' + spec.cekRpc + '() belum ada. Jalankan berkas SQL-nya di Supabase SQL Editor.' : (r.status === 401 || r.status === 403 || /Hanya admin/.test(r.teks || '') ? 'Hanya admin yang boleh menjalankan cek ini.' : 'HTTP ' + r.status + ' — ' + (r.teks || ''))); throw e; }
    const d = r.data || {};
    Object.keys(d).forEach(k => { if (typeof d[k] === 'number') agg[k] = (agg[k] || 0) + d[k]; });
    (d.silang_plat || []).forEach(x => gabungSilang(sp, x)); (d.silang_bbm || []).forEach(x => gabungSilang(sb, x));
    if (d.kolom_dilewati && d.kolom_dilewati.length) dilewati = d.kolom_dilewati;
  }
  return { agg, sp, sb, dilewati };
}
function hasilCekHTML(p, hasil, v1, v2) {
  const terisi = Object.keys(hasil.agg).filter(k => k.startsWith('terisi_')).map(k => `<b>${esc(k.slice(7))}</b> ${fmt(hasil.agg[k])}`).join(' · ');
  const tabel = v => v.baris.length ? `<div style="margin-top:6px"><b>${v.judul}</b> — kode di berkas → isi tabel sekarang (pada kendaraan yang sudah punya nilai)
    <div class="vtablewrap" style="max-height:170px"><table class="vtable"><thead><tr><th>Kode</th><th>Isi tabel</th><th>Jumlah</th><th>Terjemahan</th></tr></thead><tbody>${v.baris.slice(0, 12).map(x => `<tr><td>${esc(x.kode)}</td><td>${esc(x.di)}</td><td class="num">${fmt(x.n)}</td><td>${x.harap ? (x.harap === x.di ? '✓ sesuai' : '⚠ berbeda: kode ini kuterjemahkan "' + esc(x.harap) + '"') : 'kode belum diterjemahkan (tidak diisi)'}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const s = p.sebelum;
  return `<div class="notebox" style="border-color:${p.cekOk ? '#BFE8D3' : 'var(--red)'}">
    <div>${p.cekOk ? '✅' : '⚠️'} <b>Hasil cek (belum ada yang diubah):</b> ${fmt(hasil.agg.unik || 0)} kendaraan di berkas → <b>${fmt(hasil.agg.cocok || 0)}</b> cocok dengan tabel kendaraan, <b>${fmt(hasil.agg.tak_ketemu || 0)}</b> tidak ditemukan (dilewati, tidak ditambahkan).</div>
    <div style="margin-top:4px">Kolom yang <b>akan terisi</b> (hanya yang masih kosong): ${terisi || '-'}</div>
    ${s ? `<div style="margin-top:4px" class="nj-mini">Sekarang kosong di tabel: plat ${fmt(s.tanpa_plat)}, bahan bakar ${fmt(s.tanpa_bbm)}, nama pemilik ${fmt(s.tanpa_pemilik)} (dari ${fmt(s.total)} kendaraan).</div>` : ''}
    ${hasil.dilewati.length ? `<div style="margin-top:4px;color:#8F5E0C">Kolom dilewati: ${hasil.dilewati.map(x => esc(x.kolom) + ' (' + esc(x.alasan) + ')').join('; ')}</div>` : ''}
    ${tabel(v1)}${tabel(v2)}
    ${p.cekOk ? '' : '<div style="margin-top:6px;color:var(--red);font-weight:700">Terjemahan kode tampaknya tidak sesuai dengan isi tabelmu. Periksa tabel di atas sebelum mengirim; kalau tetap mengirim, akan diminta konfirmasi.</div>'}
</div>`;
}
async function jalankanCek(p, spec) {
  const box = document.getElementById('imp_cek_hasil'), btn = document.getElementById('imp_cek'); if (!box) return;
  btn.disabled = true; p.cekSelesai = false;
  const dasar = V_rowsSiapKirim(spec, p.valid), rows = spec.gabungBaris ? spec.gabungBaris(dasar) : dasar;
  if (spec.statusRpc) { const s = await rpcS(spec.statusRpc, {}); if (s.ok) p.sebelum = s.data; }
  let hasil;
  try { hasil = await cekLewatServer(spec, rows, (n, total) => { box.innerHTML = `<div class="nj-mini" style="font-size:11px">Mengecek ${fmt(n)} / ${fmt(total)} baris…</div>`; }); }
  catch (e) { box.innerHTML = `<div class="notebox" style="border-color:var(--red)">🔴 Cek gagal: ${esc(e.message)}</div>`; btn.disabled = false; return; }
  const v1 = nilaiSilang(hasil.sp, (spec.petaKode || {}).plat || {}, 'Warna plat'), v2 = nilaiSilang(hasil.sb, (spec.petaKode || {}).bbm || {}, 'Bahan bakar');
  p.cekSelesai = true; p.cekOk = v1.ok && v2.ok;
  box.innerHTML = hasilCekHTML(p, hasil, v1, v2);
  const k = document.getElementById('imp_kirim'); if (k) { k.disabled = false; k.style.opacity = ''; k.style.cursor = ''; }
  btn.disabled = false; btn.textContent = '🔍 Cek ulang';
}

/* ---- kirim bertahap ---- */
/* server melewati batas waktu: statement_timeout Postgres (57014) atau gerbang Supabase (504/522/524/546) */
const isTimeout = (status, teks) => status === 504 || status === 522 || status === 524 || status === 546 || /57014|statement timeout|canceling statement|timed? ?out/i.test(String(teks || ''));
const MIN_CHUNK = 250;
async function kirimSatu(spec, id, rows) {
  let last;
  for (let k = 1; k <= 3; k++) {
    try {
      const res = await fetch(V_sbUrl('/rest/v1/rpc/' + spec.rpc), { method: 'POST', headers: Object.assign({ Prefer: 'return=representation' }, V_sbHead()), body: JSON.stringify({ p_import_id: id, p_rows: rows }) });
      const teks = await res.text();
      if (res.ok) return teks;
      const e = new Error('HTTP ' + res.status + ' — ' + teks.slice(0, 200)); e.status = res.status;
      e.timeout = isTimeout(res.status, teks);
      e.tetap = e.timeout || (res.status >= 400 && res.status < 500 && res.status !== 429);   /* timeout: mengulang ukuran yang sama percuma; kiriman diperkecil oleh pemanggil */
      throw e;
    } catch (e) { last = e; if (e.tetap) throw e; if (k < 3) await sleep(1500 * k); }
  }
  throw last;
}
function tambahJawaban(agg, teks) {
  try {
    const j = JSON.parse(teks), o = Array.isArray(j) ? j[0] : j;
    if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (typeof o[k] === 'number') agg[k] = (agg[k] || 0) + o[k]; });
  } catch (e) { /* bukan JSON: diabaikan */ }
}
/* kirim rows ke spec.rpc dalam kiriman CHUNK baris, ukuran diperkecil otomatis saat server timeout.
   prog(terkirim, ukuran, diperkecil, sedangDiperkecil?) dipanggil tiap kemajuan; boleh null (dipakai jalur tanpa layar). */
async function kirimSemua(spec, id, rows, prog) {
  let terkirim = 0, ukuran = CHUNK, kiriman = 0, diperkecil = 0; const agg = {};
  while (terkirim < rows.length) {
    const potong = rows.slice(terkirim, terkirim + ukuran);
    try {
      tambahJawaban(agg, await kirimSatu(spec, id, potong));
      terkirim += potong.length; kiriman++; if (prog) prog(terkirim, ukuran, diperkecil);
    } catch (e) {
      if (e.timeout && ukuran > MIN_CHUNK) {          /* server kelewat lama: perkecil kiriman lalu coba lagi dari titik yang sama */
        ukuran = Math.max(MIN_CHUNK, Math.floor(ukuran / 2)); diperkecil++;
        if (prog) prog(terkirim, ukuran, diperkecil, true);
        continue;
      }
      if (e.timeout) e.message = 'server timeout walau kiriman hanya ' + fmt(potong.length) + ' baris (batas waktu statement Postgres/Supabase terlampaui). ' + e.message;
      e.terkirim = terkirim; e.kiriman = kiriman; e.diperkecil = diperkecil;
      throw e;
    }
  }
  return { terkirim, kiriman, diperkecil, ukuran, agg };
}
/* ---- jalur gandengan: sesudah "Transaksi PKB" TUNTAS terkirim, otomatis lengkapi atribut
   kendaraan baru dari berkas yang SAMA (tanpa unggah ulang), lewat "Cek dulu" otomatis.
   Kalau terjemahan kode tidak sesuai isi tabel, BERHENTI dan menunggu konfirmasi manual --
   tidak pernah menulis tebakan yang meragukan tanpa dilihat orang. */
async function jalankanGandeng(pAwal, specAwal) {
  const specG = V_IMPORT_SPEC[specAwal.gandeng];
  if (!specG || !specG.cekRpc || !pAwal.raw) return null;
  let p2;
  try { p2 = bacaBerkas(XLSX, pAwal.raw, specG); } catch (e) { return { msg: `\n\n⚠️ ${specG.nm} tidak diproses (berkas gagal dibaca ulang): ${e.message}` }; }
  if (!p2 || p2.kosong || !p2.valid.length) return null;
  p2.file = pAwal.file; p2.spec = specG; p2.raw = pAwal.raw;
  const dasar = V_rowsSiapKirim(specG, p2.valid), rows = specG.gabungBaris ? specG.gabungBaris(dasar) : dasar;
  if (!rows.length) return null;
  let sebelum = null;
  if (specG.statusRpc) { const s = await rpcS(specG.statusRpc, {}); if (s.ok) sebelum = s.data; }
  let hasil;
  try { hasil = await cekLewatServer(specG, rows); }
  catch (e) { return { msg: `\n\n⚠️ ${specG.nm} belum dijalankan otomatis: ${e.message}` }; }
  const v1 = nilaiSilang(hasil.sp, (specG.petaKode || {}).plat || {}, 'Warna plat'), v2 = nilaiSilang(hasil.sb, (specG.petaKode || {}).bbm || {}, 'Bahan bakar');
  p2.sebelum = sebelum; p2.cekSelesai = true; p2.cekOk = v1.ok && v2.ok;
  if (!p2.cekOk) {
    return { pending: true, p2, specG, hasil, v1, v2,
      msg: `\n\n⏸️ ${specG.nm}: BELUM diisi otomatis. Terjemahan kode plat/BBM di berkas tampak tidak sesuai dengan isi tabelmu -- periksa kartu "${specG.nm}" di Impor Data (sudah terbuka dengan hasil cek) dan tekan Kirim sendiri kalau memang benar.` };
  }
  const idG = Date.now() + 1;
  let r;
  try { r = await kirimSemua(specG, idG, rows, null); }
  catch (e) { return { msg: `\n\n⚠️ ${specG.nm} gagal mengisi: ${e.message}. Data transaksi TETAP tersimpan; jalankan kartu "${specG.nm}" manual untuk mencoba lagi.` }; }
  CACHE_ST = null;
  let status = '';
  if (specG.statusRpc && sebelum) {
    const s2 = await rpcS(specG.statusRpc, {});
    if (s2.ok && s2.data) status = `\nKendaraan yang masih kosong (sebelum → sesudah): plat ${fmt(sebelum.tanpa_plat)} → ${fmt(s2.data.tanpa_plat)}, bahan bakar ${fmt(sebelum.tanpa_bbm)} → ${fmt(s2.data.tanpa_bbm)}, nama pemilik ${fmt(sebelum.tanpa_pemilik)} → ${fmt(s2.data.tanpa_pemilik)}.`;
  }
  const rincian = Object.keys(r.agg).filter(k => k.startsWith('terisi_')).map(k => `  • ${k.slice(7)}: ${fmt(r.agg[k])}`).join('\n');
  return { msg: `\n\n✅ ${specG.nm}: ${fmt(rows.length)} kendaraan diproses (${r.kiriman} kiriman${r.diperkecil ? ', ukuran diperkecil karena timeout' : ''}).` + (rincian ? '\n' + rincian : '') + status };
}
async function kirimBertahap() {
  if (!V_impPrev || SENDING) return;
  const p = V_impPrev, spec = p.spec, per = Object.keys(p.bulan).sort();
  const catat = (status, ket, extra) => { V_IMP.riwayat.push(Object.assign({ ts: new Date().toLocaleString('id-ID'), jalur: V_impJalur, file: p.file, n: p.n, valid: p.valid.length, tolak: p.tolak.length, status, ket: ket || '', periode: per.length === 1 ? per[0] : '' }, extra || {})); V_saveImp(); };
  if (!V_SB_ON()) {
    catat('tertunda', 'menunggu sambungan Supabase');
    alert(`Berkas sudah divalidasi: ${p.valid.length} baris siap kirim.\n\nPenulisan permanen memerlukan sambungan Supabase. Isi URL & kunci pada bagian "Sambungan Supabase",\nlalu jalankan berkas supabase_schema_sipotda.sql di SQL Editor agar fungsi ${spec.rpc}() tersedia.\n\nImpor ini tercatat di Riwayat dengan status "tertunda".`);
    renderImpor(); return;
  }
  if (spec.cekRpc && !p.cekSelesai) { alert('Jalankan "Cek dulu" lebih dahulu. Kirim hanya bisa dilakukan setelah hasil cek terlihat.'); return; }
  if (spec.cekRpc && p.cekOk === false && !confirm('Cek menemukan ketidaksesuaian antara kode di berkas dan isi tabel (lihat pratinjau).\n\nTetap mengisi kolom yang kosong?')) return;
  const dasar = V_rowsSiapKirim(spec, p.valid), rows = spec.gabungBaris ? spec.gabungBaris(dasar) : dasar, digabung = dasar.length - rows.length;
  if (!rows.length) { alert('Setelah dirapikan, tidak ada baris yang lolos (kolom wajib kosong). Gunakan tombol "Uji Kirim" untuk melihat detailnya.'); return; }
  SENDING = true;
  const box = document.getElementById('imp_diag');
  document.querySelectorAll('#imp_kirim,#imp_uji,#imp_batal').forEach(b => { b.disabled = true; });
  const prog = (n, ukr, dpk, sedangDiperkecil) => {
    if (!box) return;
    if (sedangDiperkecil) box.innerHTML = `<div class="notebox" style="margin-top:10px">⏳ Server lambat menjawab (timeout). Ukuran kiriman diperkecil menjadi <b>${fmt(ukr)}</b> baris, mencoba lagi…</div>`;
    else box.innerHTML = `<div class="notebox" style="margin-top:10px">⏳ Mengirim ke <b>${esc(spec.rpc)}()</b>: <b>${fmt(n)}</b> / ${fmt(rows.length)} baris (${Math.round(n / rows.length * 100)}%)
     <div style="height:8px;background:var(--line);border-radius:6px;margin-top:6px;overflow:hidden"><div style="height:8px;width:${Math.round(n / rows.length * 100)}%;background:var(--gold)"></div></div></div>`;
  };
  const id = Date.now();
  let terkirim = 0, ukuran = CHUNK, kiriman = 0, diperkecil = 0, agg = {}, gandengPending = null;
  try {
    prog(0, CHUNK, 0);
    const r = await kirimSemua(spec, id, rows, prog);
    terkirim = r.terkirim; ukuran = r.ukuran; kiriman = r.kiriman; diperkecil = r.diperkecil; agg = r.agg;
    let cek = '';
    if (spec.tbl === 'transaksi_pkb' && per.length) {
      const h = await rpcS('transaksi_hitung_periode', { p_dari: p.tglMin, p_sampai: p.tglMax });
      if (h.ok && h.data && h.data.tersedia) cek = `\n\nPengecekan server: kini ada ${fmt(h.data.n)} transaksi dengan tgl_bayar ${p.tglMin} s/d ${p.tglMax} (berkas ini mengirim ${fmt(rows.length)} baris).`;
    }
    CACHE_ST = null;
    if (spec.statusRpc) {
      const s2 = await rpcS(spec.statusRpc, {});
      if (s2.ok && s2.data) { const b = p.sebelum || {}, a = s2.data; cek += `\n\nKendaraan yang masih kosong (sebelum → sesudah): plat ${b.tanpa_plat !== undefined ? fmt(b.tanpa_plat) : '?'} → ${fmt(a.tanpa_plat)}, bahan bakar ${b.tanpa_bbm !== undefined ? fmt(b.tanpa_bbm) : '?'} → ${fmt(a.tanpa_bbm)}, nama pemilik ${b.tanpa_pemilik !== undefined ? fmt(b.tanpa_pemilik) : '?'} → ${fmt(a.tanpa_pemilik)} (dari ${fmt(a.total)} kendaraan).\nSegarkan dashboard (tombol Segarkan) agar grafik plat/BBM ikut berubah.`; }
    }
    let gandengMsg = '';
    if (spec.gandeng) { const g = await jalankanGandeng(p, spec); if (g) { gandengMsg = g.msg || ''; if (g.pending) gandengPending = g; } }
    const rincian = Object.keys(agg).length ? '\n\nRincian dari server (dijumlah semua kiriman):\n' + Object.entries(agg).map(([k, v]) => `  • ${k}: ${fmt(v)}`).join('\n') : '';
    catat('tersimpan', fmt(rows.length) + ' baris dalam ' + kiriman + ' kiriman' + (diperkecil ? ' (ukuran kiriman diperkecil ' + diperkecil + 'x karena timeout)' : '') + (p.tolak.length ? ', ' + p.tolak.length + ' dikarantina' : ''), { terkirim });
    alert(`Berhasil. ${fmt(rows.length)} baris terkirim ke tabel ${spec.tbl} (${kiriman} kiriman).` +
      (diperkecil ? `\n⚠️ Server sempat timeout; ukuran kiriman diperkecil otomatis sampai ${fmt(ukuran)} baris per kiriman (${diperkecil}x). Kalau ini sering terjadi, fungsi ${spec.rpc}() di server perlu dioptimalkan.` : '') +
      (p.tolak.length ? `\n${fmt(p.tolak.length)} baris dikarantina dan TIDAK dikirim (lihat pratinjau, bisa diunduh).` : '') +
      (dasar.length !== p.valid.length ? `\n(${p.valid.length - dasar.length} baris dilewati karena kolom wajib kosong setelah dirapikan.)` : '') + (digabung ? `\n(${fmt(digabung)} baris dengan nopol kembar digabung menjadi satu.)` : '') + cek + rincian + gandengMsg);
  } catch (err) {
    terkirim = err.terkirim !== undefined ? err.terkirim : terkirim;
    catat(terkirim ? 'sebagian' : 'gagal', (terkirim ? 'terkirim ' + fmt(terkirim) + ' dari ' + fmt(rows.length) + '; ' : '') + err.message, { terkirim });
    alert(`Gagal mengirim${terkirim ? ` setelah ${fmt(terkirim)} dari ${fmt(rows.length)} baris terkirim` : ''}: ${err.message}\n\n` +
      (terkirim ? 'Kirim ulang berkas yang sama: baris yang sudah masuk akan ditimpa (sesuai deskripsi fungsi), bukan digandakan.\n\n' : '') +
      'Gunakan "Uji Kirim" untuk melihat payload & jawaban server.');
  } finally { SENDING = false; }
  if (gandengPending) {
    V_impJalur = spec.gandeng; V_impPrev = gandengPending.p2;
    renderImpor();
    tampilkanPratinjau(gandengPending.p2, gandengPending.specG);
    const ch = document.getElementById('imp_cek_hasil'); if (ch) ch.innerHTML = hasilCekHTML(gandengPending.p2, gandengPending.hasil, gandengPending.v1, gandengPending.v2);
    const btnCek = document.getElementById('imp_cek'); if (btnCek) { btnCek.disabled = false; btnCek.textContent = '🔍 Cek ulang'; }
    const btnKirim = document.getElementById('imp_kirim'); if (btnKirim) { btnKirim.disabled = false; btnKirim.style.opacity = ''; btnKirim.style.cursor = ''; }
  } else { V_impPrev = null; renderImpor(); }
}
V_kirimImpor = kirimBertahap;

/* ---- panel Penyimpanan di halaman Impor Data ---- */
async function isiPanelStorage() {
  if (!document.getElementById('imp_storage_isi')) return;
  const st = await ambilStorage(true);
  const box = document.getElementById('imp_storage_isi');   /* diambil ULANG sesudah await: renderImpor() bisa memasang ulang DOM sementara ini menunggu jawaban server */
  if (!box) return;
  if (!st.ok) {
    box.innerHTML = `<div style="font-size:12px;color:var(--muted)">${st.status === 404 ? 'Belum tersedia. Jalankan <b>supabase_storage_ringkas.sql</b> di SQL Editor Supabase, lalu muat ulang panel ini.' : (st.status === 401 || st.status === 403 ? 'Hanya admin yang bisa melihat pemakaian storage.' : 'Tidak dapat membaca (' + (st.status || 'tanpa sambungan') + ').')}</div>`;
    return;
  }
  const db = st.data.db_bytes, lim = batasMB() * 1048576, pct = db / lim * 100, tabel = st.data.tabel || [];
  const tx = tabel.find(x => x.nama === 'transaksi_pkb'), rata = tx && tx.baris >= 100 ? tx.total_bytes / tx.baris : null;
  const terakhir = (V_IMP.riwayat || []).slice().reverse().find(r => r.jalur === 'transaksi' && r.status === 'tersimpan');
  const perBulan = (rata && terakhir) ? terakhir.valid * rata : null;
  const warna = pct >= 90 ? 'var(--red)' : (pct >= 70 ? '#DFA22B' : '#0B9160');
  box.innerHTML = `<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><b style="font-size:20px">${mb(db)}</b><span>dari batas</span>
      <input id="imp_lim" type="number" min="1" value="${batasMB()}" style="width:80px"> <span>MB (${Math.round(pct)}% terpakai)</span>
      <button class="fbtn sec" id="imp_st_muat" style="padding:4px 10px;font-size:11px">🔄 Muat ulang</button></div>
    <div style="height:10px;background:var(--line);border-radius:6px;margin:8px 0;overflow:hidden"><div style="height:10px;width:${Math.min(100, pct)}%;background:${warna}"></div></div>
    ${perBulan ? `<div style="font-size:12px">Impor bulanan terakhir ${fmt(terakhir.valid)} baris ≈ <b>${mb(perBulan)}</b> per bulan → sisa kapasitas cukup untuk ≈ <b>${Math.max(0, Math.floor((lim - db) / perBulan))}</b> bulan lagi <span style="color:var(--muted)">(perkiraan kasar: hanya menghitung tabel transaksi, tanpa pertumbuhan tabel lain)</span>.</div>` : ''}
    <div class="vtablewrap" style="max-height:260px;margin-top:8px"><table class="vtable"><thead><tr><th>Tabel</th><th>Baris</th><th>Total</th><th>Data</th><th>Indeks</th><th>Byte/baris</th></tr></thead><tbody>
    ${tabel.slice(0, 12).map(t => `<tr><td>${esc(t.nama)}${t.jenis === 'matview' ? ' <span class="tag due" style="font-size:9px">matview</span>' : ''}</td><td class="num">${fmt(t.baris)}${t.baris_pasti ? '' : ' ~'}</td><td class="num"><b>${mb(t.total_bytes)}</b></td><td class="num">${mb(t.data_bytes)}</td><td class="num">${mb(t.index_bytes)}</td><td class="num">${t.baris >= 100 ? fmt(t.total_bytes / t.baris) : '-'}</td></tr>`).join('')}</tbody></table></div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:6px">Sumber: pg_database_size, pg_total_relation_size, dan count(*) dari Postgres Supabase-mu sendiri (tanda ~ = perkiraan dari statistik). Tidak ada data yang dihapus oleh panel ini.</div>`;
  document.getElementById('imp_lim').onchange = e => { const v = +e.target.value; if (v > 0) { localStorage.setItem(LIM_KEY, String(v)); isiPanelStorage(); } };
  document.getElementById('imp_st_muat').onclick = () => { box.innerHTML = 'Memuat…'; isiPanelStorage(); };
}
if (typeof renderImpor === 'function') {
  const _ri = renderImpor;
  renderImpor = function () {
    const r = _ri.apply(this, arguments);
    try {
      const host = document.getElementById('impwrap'); if (!host) return r;
      const spJ = V_IMPORT_SPEC[V_impJalur];
      if (spJ && spJ.berkasSql) host.querySelectorAll('i').forEach(i => { if (/supabase_schema_sipotda\.sql/.test(i.textContent)) i.textContent = spJ.berkasSql; });
      const sec = document.createElement('div'); sec.className = 'sec'; sec.id = 'imp_storage';
      sec.innerHTML = `<h3>💾 Penyimpanan Supabase</h3><div class="d">Pemakaian storage database yang sebenarnya, supaya impor bulanan tidak diam-diam memenuhi kuota.</div><div id="imp_storage_isi">${V_SB_ON() ? 'Memuat…' : 'Supabase belum tersambung.'}</div>`;
      const anchor = Array.from(host.querySelectorAll('.sec')).find(s => /Riwayat Impor/.test((s.querySelector('h3') || {}).textContent || ''));
      if (anchor) anchor.insertAdjacentElement('beforebegin', sec); else host.appendChild(sec);
      if (V_SB_ON()) isiPanelStorage();
    } catch (e) { console.error('Realisasi: gagal menambah panel penyimpanan', e); }
    return r;
  };
}
/* ---- tombol "Segarkan": pesan timeout yang jelas (fungsi mana, berapa detik, impor tidak terpengaruh) ---- */
if (typeof V_wilRpc === 'function') {
  const _w = V_wilRpc;
  V_wilRpc = async function (nama, badan) {
    const t0 = Date.now();
    try { return await _w.apply(this, arguments); }
    catch (e) {
      const pesan = String((e && e.message) || e);
      if (/^(segarkan_|refresh_)/.test(String(nama)) && (isTimeout(0, pesan) || /HTTP (504|522|524|546)\b/.test(pesan))) {
        e.message = 'Timeout di server pada ' + nama + '() setelah ' + Math.round((Date.now() - t0) / 1000) + ' detik (' + pesan.slice(0, 120) + '). ' +
          'Penyegaran ini melebihi batas waktu permintaan API. Data impor sudah tersimpan dan tidak terpengaruh; hanya angka rekap dashboard yang belum diperbarui. ' +
          'Jalankan diagnostik_segarkan.sql untuk melihat berapa lama penyegaran ini sebenarnya berjalan.';
      }
      throw e;
    }
  };
}
})();
