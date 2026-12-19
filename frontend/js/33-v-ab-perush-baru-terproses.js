window.SIPOTDA_VERSI = "v98";
/* ===========================================================================
   SIPOTDA v98 -- Alat Berat (AB): perusahaan baru dari realisasi PAB/SPOPD/
   Penetapan otomatis ditambahkan ke Database Perusahaan (Potensi), niru
   persis pola yang sudah ada di modul Air Permukaan
   (V_apTambahkanPerusahaanBaruKePotensi). Tidak ada backfill "Jenis Usaha"
   untuk AB -- data realisasi/SPOPD/Penetapan Alat Berat tidak membawa field
   jenis usaha perusahaan sama sekali (cuma jenis ALAT BERAT-nya, itu beda
   hal), jadi tidak ada yang bisa dibackfill ke situ.
   =========================================================================== */
(function () {
'use strict';
if (typeof document === 'undefined') return;

let V_AB_PERUSH_BARU_TERPROSES = {};
try { V_AB_PERUSH_BARU_TERPROSES = JSON.parse(localStorage.getItem('sipotda_ab_perush_baru_v1')) || {}; } catch (e) {}

function V_abTambahkanPerusahaanBaruKePotensi() {
  if (typeof POT === 'undefined' || typeof byName === 'undefined' || typeof savePot !== 'function') return;
  let ada = false;
  const dilihat = new Set();

  /* tiga sumber: realisasi PAB, SPOPD, dan Penetapan -- field nama beda
     konvensi (perusahaanAsli camelCase utk PAB/SPOPD, perusahaan_asli
     snake_case utk Penetapan), disatukan di sini */
  const semuaBaris = []
    .concat((typeof V_pabRows === 'function' ? V_pabRows() : []).map(r => ({ nama: r.perusahaanAsli, alamat: r.alamat })))
    .concat((typeof V_spopdRows === 'function' ? V_spopdRows() : []).map(r => ({ nama: r.perusahaanAsli, alamat: r.alamat })))
    .concat((typeof V_penetapRows === 'function' ? V_penetapRows() : []).map(r => ({ nama: r.perusahaan_asli, alamat: '' })));

  semuaBaris.forEach(r => {
    if (!r.nama) return;
    const key = (typeof V_resolveKey === 'function') ? V_resolveKey(r.nama) : null;
    if (!key || dilihat.has(key) || V_AB_PERUSH_BARU_TERPROSES[key]) return;
    dilihat.add(key);
    const namaTampil = (typeof V_namaKanonik === 'function' && V_namaKanonik(key)) || r.nama;
    if (byName[normName(namaTampil)] || byName[normName(r.nama)]) { V_AB_PERUSH_BARU_TERPROSES[key] = true; return; }
    /* belum ada sama sekali di Database Potensi Perusahaan -> tambahkan */
    POT.added.push({
      n: namaTampil.toUpperCase(), k: '', a: r.alamat || '', bu: '', su: '', j: '',
      tel: '', em: '', ab: 0, air: 0, bbm: 0, u: 0, det: [], id: 'ab' + Date.now() + Math.random().toString(36).slice(2, 7)
    });
    V_AB_PERUSH_BARU_TERPROSES[key] = true;
    ada = true;
  });

  if (ada) { try { savePot(); if (typeof buildCompanies === 'function') buildCompanies(); } catch (e) {} }
  try { localStorage.setItem('sipotda_ab_perush_baru_v1', JSON.stringify(V_AB_PERUSH_BARU_TERPROSES)); } catch (e) {}
}

/* --- pasang ke titik simpan, sama pola persis seperti konvensi yang sudah
   dipakai di seluruh berkas ini ("deklarasi function JS memakai binding
   TERAKHIR untuk nama yang sama" -- lihat komentar MODUL ALAT BERAT di
   atas): simpan referensi lama, deklarasi ulang nama yang sama. --- */
const V_saveWPAB_v98    = (typeof V_saveWPAB === 'function') ? V_saveWPAB : null;
const V_saveSPOPD_v98   = (typeof V_saveSPOPD === 'function') ? V_saveSPOPD : null;
const V_savePAB_v98     = (typeof V_savePAB === 'function') ? V_savePAB : null;
const V_savePenetap_v98 = (typeof V_savePenetap === 'function') ? V_savePenetap : null;

V_saveWPAB = function () {
  const r = V_saveWPAB_v98 ? V_saveWPAB_v98.apply(this, arguments) : undefined;
  try { V_abTambahkanPerusahaanBaruKePotensi(); } catch (e) { console.error('v98 link perusahaan AB gagal', e); }
  return r;
};
V_saveSPOPD = function () {
  const r = V_saveSPOPD_v98 ? V_saveSPOPD_v98.apply(this, arguments) : undefined;
  try { V_abTambahkanPerusahaanBaruKePotensi(); } catch (e) { console.error('v98 link perusahaan AB gagal', e); }
  return r;
};
V_savePAB = function () {
  const r = V_savePAB_v98 ? V_savePAB_v98.apply(this, arguments) : undefined;
  try { V_abTambahkanPerusahaanBaruKePotensi(); } catch (e) { console.error('v98 link perusahaan AB gagal', e); }
  return r;
};
V_savePenetap = function () {
  const r = V_savePenetap_v98 ? V_savePenetap_v98.apply(this, arguments) : undefined;
  try { V_abTambahkanPerusahaanBaruKePotensi(); } catch (e) { console.error('v98 link perusahaan AB gagal', e); }
  return r;
};
})();
