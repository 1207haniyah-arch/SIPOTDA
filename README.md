# SIPOTDA — Sistem Informasi Potensi Pajak Daerah

> **Versi demo portofolio.** Semua data di repositori ini fiktif. Lihat [Kenapa memakai data demo?](#kenapa-memakai-data-demo) · [Arsitektur](docs/ARCHITECTURE.md) · [Keamanan](SECURITY.md)

Peta & database potensi pajak daerah (Alat Berat, Kendaraan Bermotor, Air Permukaan, Bahan Bakar) untuk UPTD PPRD Samarinda.

**English summary:** SIPOTDA maps and tracks regional tax potential for a provincial revenue office in Samarinda, Indonesia. A static frontend (map, executive dashboard, potential-taxpayer database) talks to a Supabase/PostgreSQL backend where tax-status calculations run as SQL RPCs behind row-level security. This public version runs on synthetic data because the real data is confidential.

## Masalah yang diselesaikan
Petugas pendataan harus mencocokkan ribuan badan usaha dari OSS, data sektor, dan ratusan ribu data kendaraan secara manual untuk menemukan objek pajak yang belum terdaftar. SIPOTDA menyatukannya dalam satu layar sehingga prioritas kunjungan lapangan bisa ditentukan per kecamatan.

## Fitur utama
- **Peta Potensi** (Leaflet): sebaran perusahaan berpotensi pajak per kecamatan, warna sesuai progres pendataan.
- **Klasifikasi otomatis** KBLI → indikasi objek pajak.
- **Dashboard Eksekutif** & **Dashboard Kendaraan**: status pajak berjenjang (tepat waktu, tunggakan 1–5 tahun, daluwarsa), potensi PKB + opsen.
- **Pencocokan nama pemilik kendaraan ↔ perusahaan** (*fuzzy matching* Jaccard + Levenshtein).
- **Impor Excel** master/transaksi/lapor jual dengan validasi, log impor, dan ekspor Excel tanpa batas baris.
- **Login berperan** (admin/petugas) dan sinkronisasi lintas perangkat.

## Arsitektur singkat
| Lapisan | Isi | Folder |
|---|---|---|
| Frontend | HTML, CSS, JavaScript modular, Leaflet, SheetJS, PDF.js | `frontend/` |
| Backend | Supabase: PostgreSQL, RPC (PL/pgSQL), Auth, Row Level Security | `backend/supabase/` |
| Data demo | Data sintetis untuk mode tanpa server | `frontend/data/` |

Detail alur data ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Kenapa memakai data demo?
Aplikasi ini dipakai untuk pekerjaan nyata di instansi pemerintah dan mengolah data wajib pajak yang **bersifat rahasia** (UU Perpajakan & UU Pelindungan Data Pribadi). Karena itu repositori publik ini adalah **versi demo**:
- Seluruh nama, alamat, nomor telepon, nomor polisi, NIP, dan nominal adalah **data sintetis** yang dibangkitkan program, bukan data asli yang disamarkan.
- Angka agregat diacak/diskalakan sehingga tidak mencerminkan penerimaan pajak sebenarnya.
- URL server, API key, token, kop surat resmi, logo instansi, dan kontak petugas **dihapus**.
- Kode program, logika bisnis, struktur basis data, dan alur kerja **sama dengan versi produksi**.

## Cara mencoba
- **Online:** buka halaman GitHub Pages repositori ini (Settings → Pages → branch `main`, folder `/`).
- **Lokal:** buka `frontend/index.html` di browser. Tidak perlu instalasi; data demo langsung termuat.

## Tangkapan layar
| Peta Potensi | Dashboard Eksekutif |
|---|---|
| ![](docs/screenshots/01-peta-potensi.png) | ![](docs/screenshots/02-dashboard-eksekutif.png) |
| **Dashboard Kendaraan** | **Database Potensi** |
| ![](docs/screenshots/03-dashboard-kendaraan.png) | ![](docs/screenshots/04-database-potensi.png) |

---
Dibuat oleh **Hani** · UPTD PPRD Wilayah Samarinda, Bapenda Provinsi Kalimantan Timur.
