/* v3-fix (performa): simpan referensi buildCompanies() ASLI sebelum ditimpa
   di bawah -- supaya override-nya tidak perlu menduplikasi ulang seluruh
   logika BASE.forEach/jitterFor (yang jalan atas ribuan baris Database
   Potensi Perusahaan), cukup panggil versi asli lalu tambah sedikit di
   atasnya. Ini penting untuk performa startup. */
window.V_buildCompaniesAsli = buildCompanies;
