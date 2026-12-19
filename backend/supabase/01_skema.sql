-- =====================================================================
-- SIPOTDA — Skema Basis Data Supabase
-- Sistem Pendataan Potensi Pajak Daerah
-- Bapenda Provinsi Kalimantan Timur
--
-- Cara pakai:
--   1. Buka Supabase > SQL Editor > New query
--   2. Tempel seluruh isi berkas ini, jalankan (Run)
--   3. Kembali ke aplikasi, isi URL + anon key di menu Impor Data
--   4. Klik "Uji sambungan" sampai muncul status hijau
--
-- Nama tabel dan nama fungsi di bawah ini WAJIB sama persis dengan yang
-- dipanggil aplikasi (lihat V_IMPORT_SPEC pada berkas HTML). Jangan
-- diubah kecuali kode aplikasinya juga disesuaikan.
-- =====================================================================


-- =====================================================================
-- BAGIAN 1 — FUNGSI BANTU (parser data mentah dari Excel/CSV)
-- =====================================================================
-- Data hasil unggahan sering tidak konsisten: tanggal bisa berupa teks
-- "2026-12-08", "08/12/2026", atau angka serial Excel. Nilai rupiah
-- kadang mengandung titik/koma pemisah ribuan. Dua fungsi ini merapikan
-- semuanya supaya tidak gagal saat dimasukkan ke kolom bertipe.

create or replace function sipotda_to_date(v text)
returns date
language plpgsql
immutable
as $$
declare
  t text := nullif(btrim(coalesce(v,'')),'');
  n numeric;
begin
  if t is null then return null; end if;

  -- angka serial Excel (hari sejak 30-12-1899)
  if t ~ '^\d{5}(\.\d+)?$' then
    n := t::numeric;
    return date '1899-12-30' + (floor(n))::int;
  end if;

  -- format ISO 2026-12-08 atau 2026/12/08
  if t ~ '^\d{4}[-/]\d{1,2}[-/]\d{1,2}' then
    return to_date(replace(substring(t from 1 for 10),'/','-'),'YYYY-MM-DD');
  end if;

  -- format lokal 08-12-2026 atau 08/12/2026
  if t ~ '^\d{1,2}[-/]\d{1,2}[-/]\d{4}$' then
    return to_date(replace(t,'/','-'),'DD-MM-YYYY');
  end if;

  return null;
exception when others then
  return null;
end;
$$;


create or replace function sipotda_to_num(v text)
returns bigint
language plpgsql
immutable
as $$
declare
  t text := nullif(btrim(coalesce(v,'')),'');
begin
  if t is null then return 0; end if;
  -- buang semua selain angka dan tanda minus
  t := regexp_replace(t,'[^0-9\-]','','g');
  if t = '' or t = '-' then return 0; end if;
  return t::bigint;
exception when others then
  return 0;
end;
$$;


-- Normalisasi nomor polisi: huruf besar, spasi ganda dirapatkan.
-- Penting supaya "KTM  8501" dan "KTM 8501" tidak jadi dua baris berbeda.
create or replace function sipotda_norm_nopol(v text)
returns text
language sql
immutable
as $$
  select nullif(upper(regexp_replace(btrim(coalesce(v,'')),'\s+',' ','g')),'');
$$;


-- =====================================================================
-- BAGIAN 2 — TABEL MASTER KENDARAAN
-- =====================================================================
-- Satu nomor polisi = satu baris. Sifatnya "keadaan terkini", bukan
-- riwayat. Kolom id disertakan karena aplikasi menguji sambungan lewat
-- query /rest/v1/kendaraan?select=id&limit=1

create table if not exists public.kendaraan (
  id             bigint generated always as identity primary key,
  no_polisi      text not null unique,
  nama_pemilik   text,
  alamat         text,
  kode_pos       text,
  kelurahan      text,
  kecamatan      text,
  kd_jenis       text,
  merek          text,
  model          text,
  kd_plat        text,
  kd_bbm         text,
  akhir_pkb      date,
  pkb_pokok      bigint default 0,
  pkb_denda      bigint default 0,
  status_aktif   boolean not null default true,
  alasan_nonaktif text,
  tgl_nonaktif   date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists idx_kendaraan_kecamatan on public.kendaraan (kecamatan);
create index if not exists idx_kendaraan_kelurahan on public.kendaraan (kelurahan);
create index if not exists idx_kendaraan_jenis     on public.kendaraan (kd_jenis);
create index if not exists idx_kendaraan_akhir     on public.kendaraan (akhir_pkb);
create index if not exists idx_kendaraan_aktif     on public.kendaraan (status_aktif);
create index if not exists idx_kendaraan_plat      on public.kendaraan (kd_plat);
create index if not exists idx_kendaraan_bbm       on public.kendaraan (kd_bbm);

-- Indeks gabungan untuk pola drill-down yang paling sering dipakai
create index if not exists idx_kendaraan_kec_jen_akhir
  on public.kendaraan (kecamatan, kd_jenis, akhir_pkb);

-- Pencarian nama pemilik / nopol dengan LIKE dan ILIKE
create extension if not exists pg_trgm;
create index if not exists idx_kendaraan_nama_trgm
  on public.kendaraan using gin (nama_pemilik gin_trgm_ops);
create index if not exists idx_kendaraan_nopol_trgm
  on public.kendaraan using gin (no_polisi gin_trgm_ops);


-- =====================================================================
-- BAGIAN 3 — TABEL TRANSAKSI PKB
-- =====================================================================
-- Berbeda sifat dengan master. Satu kendaraan bisa punya banyak baris
-- karena tiap pembayaran tercatat sebagai record baru. Kunci unik
-- gabungan nopol + tgl_bayar mencegah baris ganda kalau file bulan yang
-- sama tidak sengaja diimpor dua kali.

create table if not exists public.transaksi_pkb (
  id          bigint generated always as identity primary key,
  no_polisi   text not null,
  tgl_bayar   date not null,
  masa_akhir  date,
  pkb_pokok   bigint default 0,
  pkb_denda   bigint default 0,
  swdkllj     bigint default 0,
  no_skpd     text,
  kanal       text,
  import_id   bigint,
  created_at  timestamptz not null default now(),
  constraint uq_transaksi unique (no_polisi, tgl_bayar, no_skpd)
);

create index if not exists idx_trx_nopol on public.transaksi_pkb (no_polisi);
create index if not exists idx_trx_tgl   on public.transaksi_pkb (tgl_bayar);
-- Catatan: indeks berbasis date_trunc() tidak dapat dibuat karena Postgres
-- mensyaratkan ekspresi indeks bersifat IMMUTABLE, sedangkan date_trunc()
-- pada kolom tanggal bergantung pada zona waktu sesi. Indeks idx_trx_tgl
-- di atas sudah cukup melayani penyaringan per bulan, karena rentang
-- tanggal awal sampai akhir bulan tetap memanfaatkan indeks tersebut.


-- =====================================================================
-- BAGIAN 4 — TABEL LAPOR JUAL / MUTASI
-- =====================================================================
-- Menyimpan riwayat pelaporan. Efeknya ke master adalah menonaktifkan
-- kendaraan, tetapi baris master tidak dihapus supaya jejaknya tetap ada.

create table if not exists public.lapor_jual (
  id          bigint generated always as identity primary key,
  no_polisi   text not null,
  tgl_lapor   date,
  jenis       text,
  keterangan  text,
  import_id   bigint,
  created_at  timestamptz not null default now()
);

create index if not exists idx_lapor_nopol on public.lapor_jual (no_polisi);
create index if not exists idx_lapor_tgl   on public.lapor_jual (tgl_lapor);


-- =====================================================================
-- BAGIAN 5 — LOG IMPOR
-- =====================================================================
create table if not exists public.import_log (
  id          bigint generated always as identity primary key,
  import_id   bigint,
  jalur       text,
  jml_baris   int,
  jml_baru    int,
  jml_ubah    int,
  status      text,
  pesan       text,
  created_at  timestamptz not null default now()
);


-- =====================================================================
-- BAGIAN 6 — RPC: upsert_kendaraan
-- =====================================================================
-- Dipanggil aplikasi untuk jalur "Master Kendaraan".
-- Perilaku: nopol belum ada -> baris baru. Nopol sudah ada -> field
-- diperbarui. Field yang kosong di file TIDAK menimpa nilai lama,
-- supaya impor parsial tidak menghapus data yang sudah benar.

create or replace function public.upsert_kendaraan(
  p_import_id bigint,
  p_rows      jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_baru  int := 0;
  v_ubah  int := 0;
  v_total int := 0;
  r       jsonb;
  v_nopol text;
  v_ada   boolean;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows harus berupa array JSON';
  end if;

  for r in select * from jsonb_array_elements(p_rows)
  loop
    v_nopol := sipotda_norm_nopol(r->>'no_polisi');
    continue when v_nopol is null;
    v_total := v_total + 1;

    select exists(select 1 from kendaraan k where k.no_polisi = v_nopol) into v_ada;

    insert into kendaraan as k (
      no_polisi, nama_pemilik, alamat, kode_pos, kelurahan, kecamatan,
      kd_jenis, merek, model, kd_plat, kd_bbm,
      akhir_pkb, pkb_pokok, pkb_denda, updated_at
    ) values (
      v_nopol,
      nullif(btrim(r->>'nama_pemilik'),''),
      nullif(btrim(r->>'alamat'),''),
      nullif(btrim(r->>'kode_pos'),''),
      nullif(upper(btrim(r->>'kelurahan')),''),
      nullif(btrim(r->>'kecamatan'),''),
      nullif(upper(btrim(r->>'kd_jenis')),''),
      nullif(upper(btrim(r->>'merek')),''),
      nullif(btrim(r->>'model'),''),
      nullif(btrim(r->>'kd_plat'),''),
      nullif(btrim(r->>'kd_bbm'),''),
      sipotda_to_date(r->>'akhir_pkb'),
      sipotda_to_num(r->>'pkb_pokok'),
      sipotda_to_num(r->>'pkb_denda'),
      now()
    )
    on conflict (no_polisi) do update set
      nama_pemilik = coalesce(excluded.nama_pemilik, k.nama_pemilik),
      alamat       = coalesce(excluded.alamat,       k.alamat),
      kode_pos     = coalesce(excluded.kode_pos,     k.kode_pos),
      kelurahan    = coalesce(excluded.kelurahan,    k.kelurahan),
      kecamatan    = coalesce(excluded.kecamatan,    k.kecamatan),
      kd_jenis     = coalesce(excluded.kd_jenis,     k.kd_jenis),
      merek        = coalesce(excluded.merek,        k.merek),
      model        = coalesce(excluded.model,        k.model),
      kd_plat      = coalesce(excluded.kd_plat,      k.kd_plat),
      kd_bbm       = coalesce(excluded.kd_bbm,       k.kd_bbm),
      akhir_pkb    = coalesce(excluded.akhir_pkb,    k.akhir_pkb),
      pkb_pokok    = case when excluded.pkb_pokok > 0 then excluded.pkb_pokok else k.pkb_pokok end,
      pkb_denda    = case when excluded.pkb_denda > 0 then excluded.pkb_denda else k.pkb_denda end,
      updated_at   = now();

    if v_ada then v_ubah := v_ubah + 1; else v_baru := v_baru + 1; end if;
  end loop;

  insert into import_log(import_id, jalur, jml_baris, jml_baru, jml_ubah, status)
  values (p_import_id, 'master', v_total, v_baru, v_ubah, 'tersimpan');

  return jsonb_build_object('total', v_total, 'baru', v_baru, 'ubah', v_ubah);
end;
$$;


-- =====================================================================
-- BAGIAN 7 — RPC: upsert_transaksi
-- =====================================================================
-- Dipanggil aplikasi untuk jalur "Transaksi PKB".
-- Selain menyimpan riwayat pembayaran, fungsi ini juga memajukan
-- akhir_pkb pada master bila masa_akhir yang dilaporkan lebih baru.
-- Kendaraan yang membayar otomatis dianggap aktif kembali.

create or replace function public.upsert_transaksi(
  p_import_id bigint,
  p_rows      jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total   int := 0;
  v_simpan  int := 0;
  v_majukan int := 0;
  r         jsonb;
  v_nopol   text;
  v_bayar   date;
  v_akhir   date;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows harus berupa array JSON';
  end if;

  for r in select * from jsonb_array_elements(p_rows)
  loop
    v_nopol := sipotda_norm_nopol(r->>'no_polisi');
    v_bayar := sipotda_to_date(r->>'tgl_bayar');
    continue when v_nopol is null or v_bayar is null;
    v_total := v_total + 1;
    v_akhir := sipotda_to_date(r->>'masa_akhir');

    insert into transaksi_pkb (
      no_polisi, tgl_bayar, masa_akhir, pkb_pokok, pkb_denda,
      swdkllj, no_skpd, kanal, import_id
    ) values (
      v_nopol, v_bayar, v_akhir,
      sipotda_to_num(r->>'pkb_pokok'),
      sipotda_to_num(r->>'pkb_denda'),
      sipotda_to_num(r->>'swdkllj'),
      nullif(btrim(r->>'no_skpd'),''),
      nullif(btrim(r->>'kanal'),''),
      p_import_id
    )
    on conflict (no_polisi, tgl_bayar, no_skpd) do update set
      masa_akhir = coalesce(excluded.masa_akhir, transaksi_pkb.masa_akhir),
      pkb_pokok  = excluded.pkb_pokok,
      pkb_denda  = excluded.pkb_denda,
      swdkllj    = excluded.swdkllj,
      kanal      = coalesce(excluded.kanal, transaksi_pkb.kanal);

    v_simpan := v_simpan + 1;

    -- majukan jatuh tempo di master bila lebih baru
    if v_akhir is not null then
      update kendaraan k
         set akhir_pkb    = v_akhir,
             status_aktif = true,
             alasan_nonaktif = null,
             tgl_nonaktif = null,
             updated_at   = now()
       where k.no_polisi = v_nopol
         and (k.akhir_pkb is null or v_akhir > k.akhir_pkb);
      if found then v_majukan := v_majukan + 1; end if;
    end if;
  end loop;

  insert into import_log(import_id, jalur, jml_baris, jml_baru, jml_ubah, status)
  values (p_import_id, 'transaksi', v_total, v_simpan, v_majukan, 'tersimpan');

  return jsonb_build_object('total', v_total, 'tersimpan', v_simpan, 'jatuh_tempo_dimajukan', v_majukan);
end;
$$;


-- =====================================================================
-- BAGIAN 8 — RPC: apply_lapor_jual
-- =====================================================================
-- Dipanggil aplikasi untuk jalur "Lapor Jual / Mutasi".
-- Mencatat laporan lalu menonaktifkan kendaraan bersangkutan.

create or replace function public.apply_lapor_jual(
  p_import_id bigint,
  p_rows      jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total    int := 0;
  v_nonaktif int := 0;
  v_tidak_ada int := 0;
  r          jsonb;
  v_nopol    text;
  v_tgl      date;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows harus berupa array JSON';
  end if;

  for r in select * from jsonb_array_elements(p_rows)
  loop
    v_nopol := sipotda_norm_nopol(r->>'no_polisi');
    continue when v_nopol is null;
    v_total := v_total + 1;
    v_tgl := coalesce(sipotda_to_date(r->>'tgl_lapor'), current_date);

    insert into lapor_jual (no_polisi, tgl_lapor, jenis, keterangan, import_id)
    values (
      v_nopol, v_tgl,
      nullif(btrim(r->>'jenis'),''),
      nullif(btrim(r->>'keterangan'),''),
      p_import_id
    );

    update kendaraan k
       set status_aktif    = false,
           alasan_nonaktif = coalesce(nullif(btrim(r->>'jenis'),''),'Lapor jual'),
           tgl_nonaktif    = v_tgl,
           updated_at      = now()
     where k.no_polisi = v_nopol;

    if found then v_nonaktif := v_nonaktif + 1;
    else v_tidak_ada := v_tidak_ada + 1; end if;
  end loop;

  insert into import_log(import_id, jalur, jml_baris, jml_baru, jml_ubah, status, pesan)
  values (p_import_id, 'lapor', v_total, v_nonaktif, 0, 'tersimpan',
          case when v_tidak_ada > 0
               then v_tidak_ada || ' nopol tidak ditemukan di master'
               else null end);

  return jsonb_build_object('total', v_total, 'dinonaktifkan', v_nonaktif, 'tidak_ditemukan', v_tidak_ada);
end;
$$;


-- =====================================================================
-- BAGIAN 9 — RPC: daftar_kendaraan (untuk drill-down)
-- =====================================================================
-- Inilah pengganti VEH.sample. Mengembalikan baris rinci yang benar-benar
-- cocok dengan filter, lengkap dengan total baris supaya bisa dipaginasi.
-- Bucket status dihitung di sini agar sama persis dengan logika aplikasi:
--   belum / ini / t1 (<1 th) / t2 (1-2 th) / t3 (2-5 th) / x5 (>5 th)

create or replace function public.daftar_kendaraan(
  p_kecamatan text default null,
  p_kelurahan text default null,
  p_jenis     text default null,
  p_plat      text default null,
  p_bbm       text default null,
  p_bucket    text default null,   -- 'belum','ini','t1','t2','t3','x5','mn'
  p_pemilik   text default null,   -- pencocokan nama pemilik (ILIKE)
  p_status    text default null,   -- 'aktif' | 'nonaktif'
  p_cari      text default null,   -- nopol / nama / merek / model
  p_potensial boolean default false, -- true = buang telat >5 th (x5)
  p_limit     int  default 100,
  p_offset    int  default 0
)
returns table (
  no_polisi    text,
  nama_pemilik text,
  alamat       text,
  kelurahan    text,
  kecamatan    text,
  kd_jenis     text,
  merek        text,
  model        text,
  akhir_pkb    date,
  pkb_pokok    bigint,
  pkb_denda    bigint,
  kd_plat      text,
  kd_bbm       text,
  status_aktif boolean,
  bucket       text,
  total_baris  bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with dasar as (
    select k.*,
           case
             when k.akhir_pkb is null then '?'
             when k.akhir_pkb > (date_trunc('month', current_date) + interval '1 month - 1 day')::date then 'belum'
             when date_trunc('month', k.akhir_pkb) = date_trunc('month', current_date) then 'ini'
             else
               case
                 when (extract(year from age(current_date, k.akhir_pkb))*12
                     + extract(month from age(current_date, k.akhir_pkb))) < 12 then 't1'
                 when (extract(year from age(current_date, k.akhir_pkb))*12
                     + extract(month from age(current_date, k.akhir_pkb))) < 24 then 't2'
                 when (extract(year from age(current_date, k.akhir_pkb))*12
                     + extract(month from age(current_date, k.akhir_pkb))) < 60 then 't3'
                 else 'x5'
               end
           end as bkt
      from kendaraan k
  ),
  saring as (
    select * from dasar d
     where (p_kecamatan is null or d.kecamatan = p_kecamatan)
       and (p_kelurahan is null or d.kelurahan = upper(p_kelurahan))
       and (p_jenis     is null or d.kd_jenis  = upper(p_jenis))
       and (p_plat      is null or d.kd_plat   = p_plat)
       and (p_bbm       is null or d.kd_bbm    = p_bbm)
       and (p_pemilik   is null or d.nama_pemilik ilike '%'||p_pemilik||'%')
       and (p_status    is null
            or (p_status = 'aktif'    and d.status_aktif)
            or (p_status = 'nonaktif' and not d.status_aktif))
       and (not coalesce(p_potensial,false) or d.bkt <> 'x5')
       and (p_bucket    is null
            or (p_bucket = 'mn' and d.bkt in ('t1','t2','t3','x5'))
            or d.bkt = p_bucket)
       and (p_cari is null or (
              d.no_polisi    ilike '%'||p_cari||'%'
           or d.nama_pemilik ilike '%'||p_cari||'%'
           or d.merek        ilike '%'||p_cari||'%'
           or d.model        ilike '%'||p_cari||'%'
           or d.kelurahan    ilike '%'||p_cari||'%'))
  )
  select s.no_polisi, s.nama_pemilik, s.alamat, s.kelurahan, s.kecamatan,
         s.kd_jenis, s.merek, s.model, s.akhir_pkb, s.pkb_pokok, s.pkb_denda,
         s.kd_plat, s.kd_bbm, s.status_aktif, s.bkt,
         count(*) over () as total_baris
    from saring s
   order by s.akhir_pkb nulls last, s.no_polisi
   limit greatest(1, least(coalesce(p_limit,100), 1000))
  offset greatest(0, coalesce(p_offset,0));
$$;


-- =====================================================================
-- BAGIAN 10 — RPC: kendaraan_per_pemilik
-- =====================================================================
-- Untuk kasus "klik nama perusahaan, tampilkan seluruh kendaraannya".
-- Pencocokan longgar karena penulisan nama di data SAMSAT tidak seragam
-- (PT., PT, titik hilang, dan seterusnya).

create or replace function public.kendaraan_per_pemilik(
  p_nama  text,
  p_limit int default 500,
  p_offset int default 0
)
returns table (
  no_polisi    text,
  nama_pemilik text,
  alamat       text,
  kelurahan    text,
  kecamatan    text,
  kd_jenis     text,
  merek        text,
  model        text,
  akhir_pkb    date,
  pkb_pokok    bigint,
  pkb_denda    bigint,
  status_aktif boolean,
  total_baris  bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with kunci as (
    select upper(regexp_replace(coalesce(p_nama,''),'^(PT|CV|UD|PD|FIRMA|KOPERASI|YAYASAN)[\s\.]+','','i')) as k
  ),
  saring as (
    select k.* from kendaraan k, kunci c
     where k.nama_pemilik is not null
       and upper(k.nama_pemilik) like '%'||c.k||'%'
  )
  select s.no_polisi, s.nama_pemilik, s.alamat, s.kelurahan, s.kecamatan,
         s.kd_jenis, s.merek, s.model, s.akhir_pkb, s.pkb_pokok, s.pkb_denda,
         s.status_aktif, count(*) over () as total_baris
    from saring s
   order by s.akhir_pkb nulls last, s.no_polisi
   limit greatest(1, least(coalesce(p_limit,500), 2000))
  offset greatest(0, coalesce(p_offset,0));
$$;


-- =====================================================================
-- BAGIAN 11 — VIEW AGREGAT
-- =====================================================================
-- Dipakai untuk KPI dan grafik dashboard tanpa menarik ratusan ribu baris
-- ke sisi klien. Dibuat sebagai view biasa; kalau nanti terasa berat bisa
-- diubah jadi materialized view dan dijadwalkan refresh harian.

create or replace view public.v_rekap_kecamatan as
select
  coalesce(kecamatan,'Tidak diketahui') as kecamatan,
  count(*)                                     as jml_kendaraan,
  count(*) filter (where status_aktif)         as jml_aktif,
  count(*) filter (where not status_aktif)     as jml_nonaktif,
  count(*) filter (where akhir_pkb < current_date) as jml_menunggak,
  sum(pkb_pokok)                               as total_pokok,
  sum(pkb_denda)                               as total_denda,
  sum(pkb_pokok + pkb_denda) filter (where akhir_pkb < current_date) as total_tunggakan
from public.kendaraan
group by 1;


create or replace view public.v_rekap_jenis as
select
  coalesce(kd_jenis,'Lainnya') as kd_jenis,
  count(*)          as jml_kendaraan,
  sum(pkb_pokok)    as total_pokok,
  sum(pkb_denda)    as total_denda
from public.kendaraan
group by 1;


create or replace view public.v_bayar_per_bulan as
select
  to_char(date_trunc('month', tgl_bayar),'YYYY-MM') as periode,
  count(distinct no_polisi) as jml_kendaraan,
  count(*)                  as jml_transaksi,
  sum(pkb_pokok)            as total_pokok,
  sum(pkb_denda)            as total_denda
from public.transaksi_pkb
group by 1
order by 1;


-- =====================================================================
-- BAGIAN 12 — ROW LEVEL SECURITY
-- =====================================================================
-- Aplikasi memakai anon key dari sisi browser. Konfigurasi di bawah
-- memberi akses BACA untuk anon, sedangkan penulisan hanya lewat RPC
-- (fungsi bertanda security definer di atas), bukan lewat INSERT langsung.
--
-- CATATAN PENTING: anon key bersifat publik. Selama aplikasi ini hanya
-- dipakai di lingkungan internal Bapenda, pola ini memadai. Kalau nanti
-- dipublikasikan lebih luas, sebaiknya beralih ke Supabase Auth dan
-- kebijakan berbasis peran pengguna.

alter table public.kendaraan     enable row level security;
alter table public.transaksi_pkb enable row level security;
alter table public.lapor_jual    enable row level security;
alter table public.import_log    enable row level security;

drop policy if exists baca_kendaraan on public.kendaraan;
create policy baca_kendaraan on public.kendaraan
  for select to anon, authenticated using (true);

drop policy if exists baca_transaksi on public.transaksi_pkb;
create policy baca_transaksi on public.transaksi_pkb
  for select to anon, authenticated using (true);

drop policy if exists baca_lapor on public.lapor_jual;
create policy baca_lapor on public.lapor_jual
  for select to anon, authenticated using (true);

drop policy if exists baca_log on public.import_log;
create policy baca_log on public.import_log
  for select to anon, authenticated using (true);

-- izin eksekusi RPC
grant execute on function public.upsert_kendaraan(bigint, jsonb)     to anon, authenticated;
grant execute on function public.upsert_transaksi(bigint, jsonb)     to anon, authenticated;
grant execute on function public.apply_lapor_jual(bigint, jsonb)     to anon, authenticated;
grant execute on function public.daftar_kendaraan(text,text,text,text,text,text,text,text,text,boolean,int,int) to anon, authenticated;
grant execute on function public.kendaraan_per_pemilik(text,int,int) to anon, authenticated;

grant select on public.v_rekap_kecamatan to anon, authenticated;
grant select on public.v_rekap_jenis     to anon, authenticated;
grant select on public.v_bayar_per_bulan to anon, authenticated;


-- =====================================================================
-- BAGIAN 13 — UJI CEPAT (opsional, jalankan terpisah)
-- =====================================================================
-- Hapus tanda komentar untuk menguji tanpa file Excel.
--
-- select public.upsert_kendaraan(1, '[
--   {"no_polisi":"KT 1234 AB","nama_pemilik":"PT CONTOH SEJAHTERA",
--    "kecamatan":"Samarinda Ulu","kelurahan":"AIR PUTIH","kd_jenis":"R",
--    "merek":"HONDA","model":"BEAT","akhir_pkb":"2026-12-08",
--    "pkb_pokok":"250.000","pkb_denda":"0","kd_plat":"Hitam","kd_bbm":"Bensin"}
-- ]'::jsonb);
--
-- select * from public.daftar_kendaraan(p_kecamatan := 'Samarinda Ulu');
-- select * from public.kendaraan_per_pemilik('PT CONTOH SEJAHTERA');
-- select * from public.v_rekap_kecamatan;
