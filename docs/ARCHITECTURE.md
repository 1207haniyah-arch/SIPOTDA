# Arsitektur — SIPOTDA

```mermaid
flowchart LR
  U[Petugas / Pimpinan] -->|browser| FE[Frontend statis<br/>HTML + modul JS<br/>Leaflet · Chart · SheetJS]
  FE -->|REST + RPC, JWT| API[Supabase API<br/>PostgREST + Auth]
  API --> DB[(PostgreSQL<br/>kendaraan · transaksi_pkb<br/>lapor_jual · pengguna)]
  DB -->|RLS per peran| API
  X[Excel SMD / OSS] -->|impor tervalidasi| FE
  FE -. mode demo .-> D[data/*.js<br/>data sintetis]
```

- **Frontend** menampilkan peta, dashboard, dan formulir. Tidak ada logika hak akses di browser.
- **API (Supabase)** menerima permintaan ber-JWT; RPC seperti `daftar_kendaraan` dan `dashboard_kendaraan_bundel` menghitung status pajak di server.
- **Database** menyimpan master kendaraan, transaksi, dan lapor jual; Row Level Security membatasi baca/tulis per peran.
- **Mode demo**: tanpa konfigurasi server, aplikasi memakai `frontend/data/*.js` (data sintetis).

## Struktur folder
```
frontend/          # tampilan (HTML + CSS + modul JavaScript), bisa di-host statis
  index.html
  css/             # gaya & tema
  js/              # modul aplikasi, urut sesuai nomor (00-config dimuat pertama)
  vendor/          # pustaka pihak ketiga yang di-bundle (bila ada)
  data/            # DATA DEMO sintetis untuk mode tanpa server
backend/           # skema database / layanan server
docs/              # dokumentasi & tangkapan layar
```
