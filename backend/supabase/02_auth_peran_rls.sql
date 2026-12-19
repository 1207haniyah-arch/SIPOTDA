-- =====================================================================
-- SIPOTDA — Autentikasi & Peran Pengguna
-- Untuk pemasangan di alamat publik (Netlify, Vercel, dan sejenisnya)
-- ---------------------------------------------------------------------
-- Berkas ini menggantikan supabase_kunci_penulisan.sql. Jalankan SETELAH
-- supabase_schema_sipotda.sql.
--
-- Yang berubah setelah berkas ini dijalankan:
--   - Membaca data WAJIB login. Anon tidak lagi bisa membaca apa pun.
--   - Menulis data hanya untuk pengguna berperan 'admin'.
--   - Petugas biasa dapat melihat dashboard, tetapi tidak bisa mengubah.
--
-- Alasan membaca pun dikunci: tabel kendaraan memuat nama pemilik dan
-- alamat lengkap wajib pajak. Di alamat publik, anon key tertulis di
-- dalam berkas HTML, sehingga tanpa penguncian ini seluruh isi basis
-- data dapat diunduh oleh siapa pun yang menemukan alamatnya.
-- =====================================================================


-- ---------------------------------------------------------------------
-- LANGKAH 1 — Persiapan lewat antarmuka Supabase (bukan SQL)
--   a. Authentication > Providers > Email: aktifkan
--   b. Authentication > Providers > Email: matikan "Confirm email"
--      bila akun dibuat manual oleh administrator
--   c. Authentication > Users > Add user: buat akun untuk tiap petugas
--   d. Catat UUID akun yang akan dijadikan admin (kolom UID pada daftar)
-- ---------------------------------------------------------------------


-- =====================================================================
-- BAGIAN 1 — TABEL PENGGUNA & PERAN
-- =====================================================================
create table if not exists public.pengguna (
  id         uuid primary key references auth.users(id) on delete cascade,
  nama       text,
  unit_kerja text,
  peran      text not null default 'petugas'
             check (peran in ('admin','petugas')),
  aktif      boolean not null default true,
  created_at timestamptz not null default now()
);

-- Setiap akun baru otomatis mendapat baris pengguna berperan 'petugas'.
-- Menaikkan seseorang menjadi admin dilakukan manual (lihat Bagian 5).
create or replace function public.sipotda_pengguna_baru()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pengguna (id, nama, peran)
  values (new.id, coalesce(new.raw_user_meta_data->>'nama', new.email), 'petugas')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_pengguna_baru on auth.users;
create trigger trg_pengguna_baru
  after insert on auth.users
  for each row execute function public.sipotda_pengguna_baru();


-- =====================================================================
-- BAGIAN 2 — FUNGSI PEMERIKSA PERAN
-- =====================================================================
create or replace function public.peran_saya()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.peran from public.pengguna p
      where p.id = auth.uid() and p.aktif),
    'tamu');
$$;

create or replace function public.sipotda_wajib_admin()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Silakan masuk terlebih dahulu.' using errcode = '42501';
  end if;
  if public.peran_saya() <> 'admin' then
    raise exception 'Perubahan data hanya dapat dilakukan oleh pengguna berperan admin.'
      using errcode = '42501';
  end if;
end;
$$;


-- =====================================================================
-- BAGIAN 3 — PENJAGA PENULISAN LEWAT TRIGGER
-- =====================================================================
-- Dipasang pada tabel, bukan pada fungsi RPC, supaya jalur penulisan
-- mana pun tetap terperiksa termasuk bila ada yang memanggil REST
-- langsung dari luar aplikasi.

create or replace function public.sipotda_trg_admin()
returns trigger
language plpgsql
as $$
begin
  -- Jalur administratif dibiarkan lewat: SQL Editor, impor CSV pada
  -- Table Editor, dan Supabase CLI. Ketiganya berjalan tanpa sesi
  -- pengguna, sehingga auth.uid() kosong. Tanpa pengecualian ini,
  -- pemuatan data awal lewat dasbor akan ikut tertolak.
  if current_user in ('postgres','supabase_admin','supabase_storage_admin')
     or coalesce(auth.role(),'') = 'service_role' then
    return coalesce(new, old);
  end if;

  perform public.sipotda_wajib_admin();
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_kendaraan_admin on public.kendaraan;
create trigger trg_kendaraan_admin
  before insert or update or delete on public.kendaraan
  for each row execute function public.sipotda_trg_admin();

drop trigger if exists trg_transaksi_admin on public.transaksi_pkb;
create trigger trg_transaksi_admin
  before insert or update or delete on public.transaksi_pkb
  for each row execute function public.sipotda_trg_admin();

drop trigger if exists trg_lapor_admin on public.lapor_jual;
create trigger trg_lapor_admin
  before insert or update or delete on public.lapor_jual
  for each row execute function public.sipotda_trg_admin();


-- =====================================================================
-- BAGIAN 4 — KEBIJAKAN AKSES
-- =====================================================================
alter table public.pengguna enable row level security;

drop policy if exists pengguna_baca_sendiri on public.pengguna;
create policy pengguna_baca_sendiri on public.pengguna
  for select to authenticated using (id = auth.uid());

drop policy if exists pengguna_admin_kelola on public.pengguna;
create policy pengguna_admin_kelola on public.pengguna
  for all to authenticated
  using (public.peran_saya() = 'admin')
  with check (public.peran_saya() = 'admin');

-- Membaca data operasional: hanya pengguna yang sudah masuk
drop policy if exists baca_kendaraan on public.kendaraan;
create policy baca_kendaraan on public.kendaraan
  for select to authenticated using (true);

drop policy if exists baca_transaksi on public.transaksi_pkb;
create policy baca_transaksi on public.transaksi_pkb
  for select to authenticated using (true);

drop policy if exists baca_lapor on public.lapor_jual;
create policy baca_lapor on public.lapor_jual
  for select to authenticated using (true);

drop policy if exists baca_log on public.import_log;
create policy baca_log on public.import_log
  for select to authenticated using (true);

-- Cabut seluruh wewenang anon
revoke execute on function public.upsert_kendaraan(bigint, jsonb) from anon;
revoke execute on function public.upsert_transaksi(bigint, jsonb) from anon;
revoke execute on function public.apply_lapor_jual(bigint, jsonb) from anon;
revoke execute on function public.daftar_kendaraan(
  text,text,text,text,text,text,text,text,text,boolean,int,int) from anon;
revoke execute on function public.kendaraan_per_pemilik(text,int,int) from anon;
revoke select on public.v_rekap_kecamatan from anon;
revoke select on public.v_rekap_jenis     from anon;
revoke select on public.v_bayar_per_bulan from anon;

-- Berikan kepada pengguna yang sudah masuk
grant execute on function public.upsert_kendaraan(bigint, jsonb) to authenticated;
grant execute on function public.upsert_transaksi(bigint, jsonb) to authenticated;
grant execute on function public.apply_lapor_jual(bigint, jsonb) to authenticated;
grant execute on function public.daftar_kendaraan(
  text,text,text,text,text,text,text,text,text,boolean,int,int) to authenticated;
grant execute on function public.kendaraan_per_pemilik(text,int,int) to authenticated;
grant execute on function public.peran_saya() to authenticated;
grant select on public.v_rekap_kecamatan to authenticated;
grant select on public.v_rekap_jenis     to authenticated;
grant select on public.v_bayar_per_bulan to authenticated;


-- =====================================================================
-- BAGIAN 5 — MENUNJUK ADMIN PERTAMA
-- =====================================================================
-- Ganti alamat surel di bawah dengan akun yang sudah dibuat pada
-- Langkah 1, lalu jalankan blok ini. Tanpa langkah ini belum ada
-- seorang pun yang dapat mengubah data.

-- update public.pengguna
--    set peran = 'admin', nama = 'Nama Lengkap', unit_kerja = 'Sub Bidang APPP'
--  where id = (select id from auth.users where email = 'admin.sipotda@contoh.go.id');

-- Memeriksa hasil:
-- select u.email, p.peran, p.aktif
--   from public.pengguna p join auth.users u on u.id = p.id
--  order by p.peran, u.email;


-- =====================================================================
-- BAGIAN 6 — CATATAN PEMASANGAN DI NETLIFY
-- =====================================================================
-- 1. Anon key TETAP perlu ditulis di dalam berkas HTML. Itu wajar dan
--    memang dirancang demikian; setelah berkas ini dijalankan, anon key
--    sendirian tidak lagi bisa membaca maupun menulis apa pun.
-- 2. JANGAN pernah menaruh service_role key di dalam berkas HTML.
--    Kunci itu melewati seluruh kebijakan di atas.
-- 3. Di Supabase > Authentication > URL Configuration, tambahkan alamat
--    Netlify Anda pada Site URL dan Redirect URLs.
-- 4. Pertimbangkan mengaktifkan pembatasan laju (rate limit) pada
--    Authentication > Rate Limits untuk menahan percobaan tebak sandi.
