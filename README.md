# SIPOTDA — Sistem Informasi Potensi Pajak Daerah (Versi Demo)

> **Demo portofolio.** Semua nama perusahaan, kontak, nomor polisi, dan angka di repositori ini **fiktif**. Versi ini berjalan tanpa server; fitur yang memerlukan basis data (Supabase) dinonaktifkan.

**English summary:** SIPOTDA is a single-file web app I built to map and track regional tax potential (heavy equipment, motor vehicles, surface water, and fuel) for a provincial revenue office in Samarinda, Indonesia. It combines business registry data, field-visit history, and vehicle-tax aggregates into an interactive map, an executive dashboard, and a searchable potential-taxpayer database.

## Masalah yang diselesaikan
Petugas pendataan harus mencocokkan ribuan badan usaha dari OSS, data sektor, dan basis data kendaraan secara manual untuk menemukan objek pajak yang belum terdaftar. SIPOTDA menyatukan semuanya dalam satu layar, sehingga prioritas kunjungan lapangan bisa ditentukan per kecamatan.

## Fitur utama
- **Peta Potensi** (Leaflet): sebaran perusahaan berpotensi pajak per kecamatan, warna sesuai progres pendataan.
- **Klasifikasi otomatis** jenis usaha (KBLI) menjadi indikasi objek pajak: Alat Berat, Kendaraan Bermotor, Air Permukaan, Bahan Bakar.
- **Dashboard Eksekutif**: ringkasan potensi PKB setahun, tunggakan, dan progres pendataan.
- **Dashboard & Daftar Kendaraan**: status pajak berjenjang (tepat waktu, telat, tunggakan 1–5 tahun, daluwarsa), filter kecamatan/jenis/TNKB/BBM, ekspor Excel.
- **Pencocokan nama pemilik kendaraan ↔ perusahaan** dengan *fuzzy matching* (Jaccard + Levenshtein).
- **Histori kunjungan lapangan** dan formulir laporan pendataan.
- **Mode server (versi produksi)**: Supabase (PostgreSQL + RPC + RLS), login berperan *admin/petugas*, sinkronisasi lintas perangkat.

## Teknologi
HTML/CSS/JavaScript murni (satu berkas, tanpa *build step*), Leaflet, SheetJS (xlsx), PDF.js, Supabase REST/RPC, PostgreSQL.

## Cara mencoba
Buka `index.html` langsung di browser, atau aktifkan **GitHub Pages** (Settings → Pages → branch `main`, folder `/`).

## Tangkapan layar
| Peta Potensi | Dashboard Eksekutif |
|---|---|
| ![](docs/01-peta-potensi.png) | ![](docs/02-dashboard-eksekutif.png) |
| **Dashboard Kendaraan** | **Database Potensi** |
| ![](docs/03-dashboard-kendaraan.png) | ![](docs/04-database-potensi.png) |

## Catatan privasi
Versi produksi memakai data internal instansi. Untuk repositori ini seluruh data diganti data sintetis, kredensial server dihapus, dan angka agregat diacak, sehingga tidak ada data wajib pajak asli yang tersimpan.

---
Dibuat oleh **Hani** · UPTD PPRD Wilayah Samarinda, Bapenda Provinsi Kalimantan Timur.
