window.SIPOTDA_VERSI = "v70";
/* ===========================================================================
   SIPOTDA v69 -- KEPATUHAN LAPOR ALAT BERAT (definisi baru)
   ---------------------------------------------------------------------------
   Definisi LAMA : persentase unit SPOPD yang sudah ditetapkan (SPOPD -> ditetapkan).
   Definisi BARU : jumlah unit yang DILAPORKAN (SPOPD, No. Registrasi unik)
                   dibanding jumlah unit HASIL VERIFIKASI LAPANGAN
                   (V_WPAB.m[key].verifikasi.totalUnit).

       kepatuhan lapor = min(dilaporkan, hasil verifikasi) / hasil verifikasi x 100%

   - Sama dengan hasil verifikasi -> 100%. Lapor lebih sedikit -> turun sebanding.
   - Lapor lebih banyak dari hasil verifikasi tidak dihitung lebih dari 100%
     (yang dinilai adalah kelengkapan pelaporan).
   - Sudah diverifikasi ada alat berat tetapi belum ada SPOPD -> 0%.
   - Belum diverifikasi, atau hasil verifikasi "tidak menggunakan alat berat"
     -> tidak dinilai (kosong "-") dan TIDAK ikut rata-rata.
   Kepatuhan Bayar tidak diubah. Air Permukaan tidak diubah.
   =========================================================================== */
(function () {
'use strict';
const ROOT = (typeof window !== 'undefined') ? window : globalThis;

/* inti hitung, dipisah supaya bisa diuji tanpa DOM */
function hitungKepLapor(dilaporkan, verifikasi) {
  const v = +verifikasi || 0;
  if (v <= 0) return null;
  return Math.round(Math.min(+dilaporkan || 0, v) / v * 100);
}
function unitVerifikasiOf(wp) {
  const vf = wp && wp.verifikasi;
  if (!vf || vf.menggunakan !== 'ya') return 0;
  let n = +vf.totalUnit || 0;
  if (!n && Array.isArray(vf.unitRows)) n = vf.unitRows.reduce((s, u) => s + (+u.jumlah || 0), 0);
  return n;
}
ROOT.V_KEPLAPOR_API = { hitungKepLapor, unitVerifikasiOf };
if (typeof module !== 'undefined' && module.exports) module.exports = ROOT.V_KEPLAPOR_API;
if (typeof document === 'undefined' || typeof V_abProfil !== 'function') return;

const _profil = V_abProfil;
V_abProfil = function (key, tahun) {
  const p = _profil.apply(this, arguments);
  const wp = (typeof V_WPAB !== 'undefined' && V_WPAB.m) ? V_WPAB.m[key] : null;
  const v = unitVerifikasiOf(wp);
  p.kepLaporLama = p.kepLapor;                 /* SPOPD -> ditetapkan; tidak dipakai lagi, disimpan untuk pembanding */
  p.unitVerifikasi = v > 0 ? v : null;
  p.kepLapor = hitungKepLapor(p.unitSpopd, v);
  return p;
};

function setSub(kpi, teks) {
  let x = kpi.querySelector('.x');
  if (!x) { x = document.createElement('div'); x.className = 'x'; kpi.appendChild(x); }
  x.textContent = teks;
}
function kpiByLabel(host, label) {
  return Array.from(host.querySelectorAll('.kpi')).find(k => ((k.querySelector('.l') || {}).textContent || '').trim() === label);
}

if (typeof renderABDash === 'function') {
  const _d = renderABDash;
  renderABDash = function () {
    const r = _d.apply(this, arguments);
    try {
      const host = document.getElementById('abdashwrap');
      const k = host && kpiByLabel(host, 'Rata-rata Kepatuhan Lapor');
      if (k) {
        const aktif = Object.keys(V_WPAB.m).filter(x => V_statusWPAB(x) !== 'nonaktif');
        const nVer = aktif.filter(x => unitVerifikasiOf(V_WPAB.m[x]) > 0).length;
        setSub(k, 'dilaporkan ÷ hasil verifikasi · ' + nVer + ' dari ' + aktif.length + ' WP terverifikasi');
        k.title = 'Hanya wajib pajak yang sudah diverifikasi lapangan (menggunakan alat berat) yang dinilai. Lapor = min(unit dilaporkan SPOPD, unit hasil verifikasi) ÷ unit hasil verifikasi.';
      }
    } catch (e) { console.error('Kepatuhan lapor: gagal memperbarui KPI dashboard', e); }
    return r;
  };
}
if (typeof renderABDetail === 'function') {
  const _dt = renderABDetail;
  renderABDetail = function (host) {
    const r = _dt.apply(this, arguments);
    try {
      if (typeof V_ABSel !== 'undefined' && V_ABSel && host) {
        const k = kpiByLabel(host, 'Kepatuhan Lapor');
        if (k) {
          const p = V_abProfil(V_ABSel, null);
          setSub(k, p.unitVerifikasi === null ? 'belum ada hasil verifikasi lapangan (tidak dinilai)'
            : (V_fmt(p.unitSpopd) + ' dilaporkan ÷ ' + V_fmt(p.unitVerifikasi) + ' hasil verifikasi'));
        }
      }
    } catch (e) { console.error('Kepatuhan lapor: gagal memperbarui KPI detail', e); }
    return r;
  };
}
})();
