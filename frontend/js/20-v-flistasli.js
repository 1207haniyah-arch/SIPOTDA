/* ============================================================================
   PATCH v65 -- perusahaan yang sudah digabungkan (lewat alias/"Tinjau
   kemungkinan duplikat") sebelumnya cuma digabung tampilannya di tabel
   Database Perusahaan (patch v63). Peta Potensi, daftar sisi kiri, dan
   pencarian nama masih pakai COMPANIES mentah lewat fList(), jadi entri yang
   sama masih muncul sebagai beberapa titik/baris terpisah di sana.

   Solusinya: fList() -- satu-satunya sumber data yang dipakai bareng oleh
   peta (drawComps), agregat kecamatan (kecAgg), daftar sisi kiri
   (renderCompList/renderKecList), dan pencarian (listener id="q") -- ditimpa
   supaya ikut mengelompokkan lebih dulu pakai V_dbKelompokkan() yang sudah
   dibangun di patch v63 (kunci yang sama, hasil gabungan yang sama, jadi
   konsisten dengan tabel Database Perusahaan). Tidak ada logic baru yang
   didobel, cuma menyambungkan fList() ke fungsi pengelompokan yang sudah ada.
   ============================================================================ */

if (typeof fList === 'function' && typeof V_dbKelompokkan === 'function') {
  const V_flistAsli = fList;
  /* cache ringan per frame biar tidak mengelompokkan ulang berkali-kali kalau
     fList() dipanggil beberapa kali dalam satu render (kecAgg + drawComps
     dsb) -- dibersihkan tiap kali COMPANIES berubah (buildCompanies jalan). */
  let V_flistCacheKey = null, V_flistCacheVal = null;
  fList = function () {
    const kunci = COMPANIES.length + '|' + (typeof V_ALIAS !== 'undefined' ? Object.keys(V_ALIAS.alias || {}).length : 0);
    if (V_flistCacheKey !== kunci) {
      V_flistCacheKey = kunci;
      V_flistCacheVal = V_dbKelompokkan(COMPANIES);
    }
    return V_flistCacheVal.filter(passType);
  };
}

/* pastikan cache di atas ikut dianggap basi begitu buildCompanies() jalan
   ulang (mis. sesudah tambah/edit/gabung perusahaan), supaya peta & sidebar
   langsung menampilkan pengelompokan terbaru tanpa perlu memuat ulang
   halaman. */
if (typeof buildCompanies === 'function') {
  const V_buildCompaniesSblmV65 = buildCompanies;
  buildCompanies = function () {
    V_buildCompaniesSblmV65.apply(this, arguments);
    if (typeof drawKec === 'function') { try { drawKec(); } catch (e) {} }
    if (typeof renderKecList === 'function' && !selKec) { try { renderKecList(); } catch (e) {} }
  };
}
