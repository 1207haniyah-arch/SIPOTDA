# Backend SIPOTDA — Supabase (PostgreSQL)

| Berkas | Isi |
|---|---|
| `supabase/01_skema.sql` | Tabel master `kendaraan`, `transaksi_pkb`, `lapor_jual`, `import_log`; fungsi parser data Excel; RPC `upsert_kendaraan`, `upsert_transaksi`, `apply_lapor_jual`, `daftar_kendaraan` (drill-down), `kendaraan_per_pemilik`, agregat dashboard. |
| `supabase/02_auth_peran_rls.sql` | Tabel `pengguna` + peran *admin/petugas*, trigger profil otomatis, Row Level Security untuk setiap tabel. |

Jalankan berurutan di Supabase → SQL Editor. Setelah itu isi `frontend/js/00-config.js` dengan URL proyek dan **anon key** (bukan service_role).

Perhitungan berat (status pajak berjenjang, potensi, tunggakan 1–5 tahun) dilakukan **di database lewat RPC**, sehingga browser hanya menerima hasil ringkas, bukan ratusan ribu baris.
