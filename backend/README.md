# SIPOTDA backend: Supabase (PostgreSQL)

| File | Contents |
|---|---|
| `supabase/01_skema.sql` | Tables `kendaraan` (vehicles), `transaksi_pkb` (payments), `lapor_jual` (sale/transfer reports), `import_log`; parser functions for raw Excel data; RPC `upsert_kendaraan`, `upsert_transaksi`, `apply_lapor_jual`, `daftar_kendaraan` (drill-down), `kendaraan_per_pemilik`, dashboard aggregates. |
| `supabase/02_auth_peran_rls.sql` | `pengguna` (users) table with admin/officer roles, automatic profile trigger, Row Level Security on every table. |

Run the files in order in Supabase → SQL Editor, then put the project URL and the **anon key** (never the service_role key) in `frontend/js/00-config.js`.

Heavy calculations (tiered tax status, potential, 1–5 year arrears) run in the database as RPC functions, so the browser receives summaries instead of hundreds of thousands of rows.
