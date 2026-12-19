/* ===========================================================================
   SIPOTDA -- JALUR IMPOR "LENGKAPI ATRIBUT KENDARAAN (dari SMD)"
   ---------------------------------------------------------------------------
   Impor transaksi hanya membawa kolom pembayaran, jadi kendaraan baru (BBN1)
   tercatat sebagai baris kosong (plat, BBM, kecamatan, pemilik = null) dan tidak
   masuk grafik. Jalur ini mengisi kolom KOSONG itu dari berkas SMD yang sama.

   Aturan (dijaga di SQL supabase_lengkapi_kendaraan.sql):
   - hanya mengisi kolom yang masih kosong; tidak pernah menimpa
   - hanya kendaraan yang sudah ada; tidak menambah kendaraan baru
   - kecamatan/kelurahan tidak disentuh (tidak ada di berkas; menebak dari alamat)
   - "Cek dulu" wajib sebelum kirim; cek membandingkan terjemahan kode -> label
     dengan isi tabel yang SUDAH ada
   =========================================================================== */
(function () {
'use strict';
const ROOT = (typeof window !== 'undefined') ? window : globalThis;
/* legenda: plat dari catatan di aplikasi (1 hitam, 2 kuning, 3 merah, 4 putih).
   BBM: 1/2/4 disimpulkan dari data (Hino = 2; model listrik = 4); kode lain sengaja tidak diterjemahkan.
   Keduanya DIPERIKSA terhadap isi tabel oleh "Cek dulu". */
const PLAT = { '1': 'Hitam', '2': 'Kuning', '3': 'Merah', '4': 'Putih' };
const BBM = { '1': 'Bensin', '2': 'Solar', '4': 'Listrik' };
function olah(rec) {
  rec.no_polisi = String(rec.no_polisi || '').replace(/\s+/g, ' ').trim();       /* isi tabel memakai spasi tunggal */
  const pk = rec.kd_plat_kode || '', bk = rec.kd_bbm_kode || '';
  if (pk && !/^[1-4]$/.test(pk)) return { tolak: "kd_plat bukan kode 1-4 ('" + pk.slice(0, 20) + "'); kolom baris ini kemungkinan bergeser" };
  rec.kd_plat = PLAT[pk] || '';
  rec.kd_bbm = BBM[bk] || '';
  /* kode BBM yang tidak dikenal ('M', kosong, 3, ...) hanya membuat kolom BBM tidak diisi; atribut lain pada baris itu tetap dipakai */
  if (bk && !BBM[bk]) return { catatan: "kd_bbm '" + (/^\d+$/.test(bk) ? bk : 'bukan kode') + "' belum diterjemahkan: bahan bakar tidak diisi untuk baris ini" };
  return null;
}
/* nopol kembar dalam satu berkas digabung SEBELUM dipecah per kiriman: nilai terisi pertama menurut urutan berkas */
function gabungBaris(rows) {
  const peta = new Map();
  rows.forEach(r => { const g = peta.get(r.no_polisi); if (!g) peta.set(r.no_polisi, Object.assign({}, r)); else Object.keys(r).forEach(k => { if (g[k] === undefined || g[k] === '') g[k] = r[k]; }); });
  return Array.from(peta.values());
}
if (typeof V_IMPORT_SPEC !== 'undefined' && V_IMPORT_SPEC.transaksi) V_IMPORT_SPEC.transaksi.gandeng = 'lengkapi';
ROOT.V_LENGKAPI_API = { PLAT, BBM, olah, gabungBaris };
if (typeof module !== 'undefined' && module.exports) module.exports = ROOT.V_LENGKAPI_API;
if (typeof V_IMPORT_SPEC === 'undefined') return;

V_IMPORT_SPEC.lengkapi = {
  nm: 'Lengkapi Atribut Kendaraan (dari SMD)', ic: '🧩', tbl: 'kendaraan', rpc: 'kendaraan_lengkapi',
  cekRpc: 'kendaraan_lengkapi_cek', statusRpc: 'kendaraan_tanpa_atribut',
  desc: 'Mengisi warna plat, bahan bakar, nama pemilik, alamat, jenis, merek, dan model kendaraan yang MASIH KOSONG (mis. kendaraan baru dari impor transaksi) memakai berkas SMD. Tidak pernah menimpa nilai yang sudah ada, tidak menambah kendaraan baru, dan tidak menyentuh kecamatan/kelurahan.',
  wajib: ['no_polisi'],
  kolom: {
    no_polisi: ['no polisi', 'nopol', 'no_polisi'],
    nama_pemilik: ['nm_pemilik', 'nama pemilik', 'pemilik'],
    alamat: ['al_pemilik', 'alamat'],
    kode_pos: ['kd_pos', 'kode pos'],
    kd_jenis: ['kd_jenis_kb', 'kd_jenis'],
    merek: ['nm_merek_kb', 'merek', 'merk'],
    model: ['nm_model_kb', 'model'],
    kd_plat_kode: ['kd_plat'],
    kd_bbm_kode: ['kd_bbm']
  },
  tampilTambahan: ['kd_plat', 'kd_bbm'],
  berkasSql: 'supabase_lengkapi_kendaraan.sql',
  petaKode: { plat: PLAT, bbm: BBM },
  olah, gabungBaris,
  efek: 'Kolom kosong pada kendaraan yang cocok terisi, sehingga kendaraan baru ikut terhitung di grafik plat, bahan bakar, dan kepemilikan setelah dashboard disegarkan. Nilai yang sudah ada tidak berubah. Kecamatan tetap kosong.'
};
})();
