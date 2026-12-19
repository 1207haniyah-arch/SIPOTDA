/* ============================================================================
   MODUL 3 -- DATABASE PERUSAHAAN / POTENSI PERUSAHAAN
   ----------------------------------------------------------------------------
   Prioritas yang dikerjakan (sesuai pilihan pengguna):
   1. Cegah duplikat perusahaan baru -- pakai mekanisme canonical/alias yang
      sudah dibangun di Modul 1 & 2 (V_kunciWP/V_resolveKey), diterapkan ke

      SEMUA jalur tambah perusahaan: form manual (+Tambah), impor Excel
      massal, dan form Pendataan Lapangan.
   2. Kartu "Objek Pajak Terdaftar" (KB+AB+Air) di rincian perusahaan --
      sudah dipasang lewat wrap showDetail di patch Modul 2, tetap aktif,
      tidak perlu diubah di sini.
   3. Sinkron live ke Supabase saat tambah/edit perusahaan -- SUDAH ada di
      kode aplikasi asli (savePot() -> V_simpanPotLive() -> RPC
      perusahaan_simpan_semua). Semua jalur tambah/edit di bawah ini semua
      memanggil savePot() juga, jadi otomatis ikut tersinkron live, tidak
      perlu pipa baru.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   1a. PERKUAT byName MENJADI "AWARE" TERHADAP TITIK/SPASI & ALIAS.
   ----------------------------------------------------------------------------
   byName dipakai di 3 tempat sbg pengecekan "apakah perusahaan ini sudah
   ada" (impor Excel massal & form Pendataan Lapangan) lewat pola
   `byName[normName(nama)]`. Titik dua/spasi ganda sudah ditangani normName,
   TAPI titik tunggal ("PT." vs "PT") dan variasi yang sudah pernah digabung
   lewat "Gabungkan Nama" di Modul 1/2 belum ikut kebaca di sana.

   Solusinya: bungkus byName jadi Proxy. Kalau kunci persis tidak ketemu
   (byName lama, tidak berubah untuk kasus yang SUDAH cocok), baru dicoba
   fallback: (a) kunci longgar V_kunciWP (buang titik), (b) hasil resolve
   lewat alias V_resolveKey. Tidak ada perilaku lama yang dihapus -- ini
   murni tambahan fallback, dan HANYA dipakai untuk pembacaan (byName[x]),
   bukan untuk penulisan.
   --------------------------------------------------------------------------- */
function buildCompanies() {
  /* panggil versi ASLI apa adanya -- tidak menduplikasi logic BASE.forEach/
     jitterFor supaya biayanya persis sama seperti sebelum Modul 3 ada,
     bukan dobel. Baru SETELAH itu tambahkan lapisan kunci longgar/alias. */
  window.V_buildCompaniesAsli();
  const byKunci = {};
  COMPANIES.forEach(c => { byKunci[V_kunciWP(c.n)] = c; });
  try {
    Object.keys(V_ALIAS.alias || {}).forEach(kVar => {
      const kKanon = V_resolveKey(kVar);
      if (byKunci[kKanon] && !byKunci[kVar]) byKunci[kVar] = byKunci[kKanon];
    });
  } catch (e) {}
  const byNameAsli = byName;
  byName = new Proxy(byNameAsli, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string') return target[prop];
      try {
        const kw = prop.replace(/\./g, '').replace(/\s+/g, ' ').trim();
        if (byKunci[kw]) return byKunci[kw];
        const kResolved = V_resolveKey(prop);
        if (byKunci[kResolved]) return byKunci[kResolved];
      } catch (e) {}
      return undefined;
    }
  });
}
/* v3-fix (performa): TIDAK dipanggil ulang segera saat startup -- versi asli
   sudah dipanggil sekali oleh kode awal (biaya sama seperti sebelum Modul 3
   ada). Lapisan kunci longgar/alias di atas ditambahkan belakangan, sesudah
   render awal selesai, supaya tidak menahan thread utama tepat saat
   Dashboard Kendaraan sedang menunggu datanya sendiri. */
setTimeout(buildCompanies, 800);

/* ---------------------------------------------------------------------------
   1b. FORM MANUAL "+ Tambah Perusahaan" -- ini SATU-SATUNYA jalur yang

       sebelumnya TIDAK mengecek byName sama sekali kalau id kosong (selalu
       langsung push entri baru). Sekarang dicek dulu, dan kalau kemungkinan
       sudah ada, user ditanya mau update yang lama atau tetap buat baru.
   --------------------------------------------------------------------------- */
(function () {
  const btn = document.getElementById('pe_save');
  if (!btn) return;
  btn.onclick = () => {
    const nama = PE('pe_nama').value.trim();
    if (!nama) { alert('Nama wajib diisi'); return; }
    if (!PE('pe_kec').value) { alert('Kecamatan wajib dipilih'); return; }
    const id = PE('pe_id').value;
    const kont = PE('pe_kontak').value.trim();
    const fields = {
      n: nama.toUpperCase(), k: PE('pe_kec').value, a: PE('pe_alamat').value.trim(), bu: PE('pe_bu').value.trim(),
      j: PE('pe_jenis').value.trim(), tel: kont, ab: +PE('pe_ab').value || 0, kb: +PE('pe_kb').value || 0,
      air: +PE('pe_air').value || 0, bbm: +PE('pe_bbm').value || 0, upd: todayStr()
    };
    if (id && id.startsWith('b')) {
      POT.edits[id] = { ...(POT.edits[id] || {}), ...fields };
    } else if (id) {
      const i = POT.added.findIndex(x => x.id === id); if (i >= 0) POT.added[i] = { ...POT.added[i], ...fields, id };
    } else {
      const kw = V_kunciWP(nama);
      const kResolved = V_resolveKey(nama);
      const existing = COMPANIES.find(c => V_kunciWP(c.n) === kw || V_resolveKey(c.n) === kResolved);
      if (existing) {
        const gabung = confirm(`Perusahaan "${existing.n}" sepertinya sudah ada di database (kemungkinan cuma beda penulisan dengan "${nama}").\n\nKlik OK untuk MEMPERBARUI data perusahaan yang sudah ada itu (disarankan, supaya tidak dobel), atau Cancel untuk tetap membuat entri terpisah.`);
        if (gabung) {
          if (existing.origin === 'base') POT.edits[existing.id] = { ...(POT.edits[existing.id] || {}), ...fields };
          else { const i = POT.added.findIndex(x => x.id === existing.id); if (i >= 0) POT.added[i] = { ...POT.added[i], ...fields, id: existing.id }; }
          savePot(); buildCompanies(); document.getElementById('poteditor').classList.remove('open'); refreshAll();
          alert('Data perusahaan yang sudah ada diperbarui: ' + existing.n);
          return;
        }
      }
      POT.added.push({ ...fields, id: 'u' + Date.now(), bbm: 0, u: 0, det: [] });
    }
    savePot(); buildCompanies(); document.getElementById('poteditor').classList.remove('open'); refreshAll();
    alert('Data potensi tersimpan: ' + nama);
  };
})();
