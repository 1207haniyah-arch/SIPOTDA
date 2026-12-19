/* ============================================================================
   PERBAIKAN PERFORMA -- muat data live Air Permukaan & Alat Berat secara
   LAZY (baru saat tabnya benar-benar dibuka), bukan otomatis 80-120ms
   setelah halaman dimuat. Sebelumnya kedua pemanggilan itu ikut berebut
   koneksi ke Supabase bersamaan dengan Dashboard Kendaraan Bermotor yang
   memang sudah memanggil banyak RPC paralel (kendaraan_ringkas,
   status_pajak_kendaraan, distribusi_kendaraan, dst) untuk 700 ribuan
   baris kendaraan -- itulah yang bikin banner "🟢 live" di Kendaraan jadi
   lama muncul. Dashboard Kendaraan sendiri tidak diubah sama sekali.
   ============================================================================ */
let V_AP_TRIGGERED = false, V_AB_TRIGGERED = false;
if (typeof switchView === 'function') {
  const V_switchViewSblmLazyFix = switchView;
  switchView = function (v) {
    V_switchViewSblmLazyFix(v);
    if (!V_AP_TRIGGERED && ['apdash', 'aplist', 'apimp'].indexOf(v) >= 0) {
      V_AP_TRIGGERED = true;
      setTimeout(() => {
        if (typeof V_muatAPLive === 'function') V_muatAPLive();
        if (typeof V_apPerbaikiPemakaianRusak === 'function') V_apPerbaikiPemakaianRusak();
      }, 30);
    }
    if (!V_AB_TRIGGERED && ['abdash', 'ablist', 'abimp'].indexOf(v) >= 0) {
      V_AB_TRIGGERED = true;
      setTimeout(() => { if (typeof V_muatABLive === 'function') V_muatABLive(); }, 30);
    }
  };
}
