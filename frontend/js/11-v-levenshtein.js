/* ============================================================================
   MODUL AIR PERMUKAAN (& ALAT BERAT, karena fungsinya dipakai bareng) --
   PERBAIKAN TAHAP 3: DETEKSI SARAN GABUNG NAMA YANG LEBIH PINTAR
   ----------------------------------------------------------------------------
   Sebelumnya, saran "kemungkinan duplikat" cuma mengelompokkan berdasarkan
   2 kata pertama yang PERSIS sama setelah buang PT/CV/dll -- jadi beda ejaan
   tipis kaya "Anugerah" vs "Anugrah" tidak pernah muncul sebagai saran.

   Sekarang dipakai jarak-edit (Levenshtein) dengan toleransi kecil (~15% dari
   panjang nama) supaya salah ketik/beda ejaan ringan tetap kedeteksi sbg
   SARAN (bukan otomatis digabung -- tetap harus dikonfirmasi manual lewat
   tombol "Gabungkan semua", sesuai prinsip aplikasi ini: jangan gabung
   otomatis tanpa pengaman).

   PENGECUALIAN PENTING: kalau salah satu nama punya angka pembeda yang tidak
   dipunyai nama lainnya (mis. "DAP" vs "DAP 2", "Unit 1" vs "Unit 2"), dua
   nama itu TIDAK disarankan gabung sama sekali -- dianggap entitas berbeda,
   sesuai arahan pengguna.
   ============================================================================ */

function V_levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1); cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

/* kunci "inti" nama -- buang badan usaha di depan & tanda baca, TAPI angka
   TETAP dipertahankan karena angka sering jadi pembeda entitas yang nyata
   (unit ke-2, anak perusahaan, dst). */
function V_intiNama(nama) {
  let s = V_kunciWP(nama); // uppercase, titik dibuang, spasi dirapikan (fungsi yg sudah ada)
  s = s.replace(/^(PT|CV|UD|PD|KOPERASI|FIRMA|PERUMDA|PERUMDAM)\s+/, '');
  s = s.replace(/[(),\/\-]/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}
/* kumpulan angka yang muncul di nama -- kalau himpunan angka dua nama beda,
   dua-duanya dianggap PASTI perusahaan/unit berbeda (tidak disarankan gabung
   sama sekali, walau ejaan lainnya mirip). */
function V_angkaPembeda(s) {
  const m = s.match(/\d+/g);
  return m ? m.join(',') : '';
}

function V_apMirip(namaA, namaB) {
  const a = V_intiNama(namaA), b = V_intiNama(namaB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (V_angkaPembeda(a) !== V_angkaPembeda(b)) return false; /* mis. "DAP" vs "DAP 2" -> beda, jangan disarankan */
  const ta = a.replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  const tb = b.replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  if (!ta || !tb) return false;
  if (ta === tb) return true;
  const dist = V_levenshtein(ta, tb);
  const maxLen = Math.max(ta.length, tb.length);
  const toleransi = Math.max(1, Math.round(maxLen * 0.15)); /* ejaan ringan, mis. ANUGERAH vs ANUGRAH */
  return dist <= toleransi;
}

/* override -- kelompokkan pakai kemiripan (union-find), bukan cuma 2 kata
   pertama yg identik. Tetap hanya SARAN, konfirmasi tetap manual. */
function V_saranDuplikat(universeKeys, sumberM) {
  const items = [];
  const dilihat = new Set();
  universeKeys.forEach(k => {
    if (dilihat.has(k)) return; dilihat.add(k);
    const nm = (sumberM && sumberM[k] && sumberM[k].perusahaan) || (typeof byName !== 'undefined' && byName[k] && byName[k].n) || k;
    items.push({ key: k, nama: nm });
  });
  const n = items.length;
  const parent = items.map((_, i) => i);
  function cari(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
  function gabung(x, y) { const rx = cari(x), ry = cari(y); if (rx !== ry) parent[rx] = ry; }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (cari(i) === cari(j)) continue;
      if (V_apMirip(items[i].nama, items[j].nama)) gabung(i, j);
    }
  }
  const grp = {};
  items.forEach((it, i) => { const r = cari(i); (grp[r] || (grp[r] = [])).push(it); });
  return Object.values(grp).filter(g => g.length > 1);
}
