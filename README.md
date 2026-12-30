# CQConnect
Portal laporan orang tua SD Islam Tahfizh Cahaya Qur'an

## Cara pasang (berurutan)
1. Supabase > SQL Editor: jalankan isi `supabase/migrations/20261230000000_parent_portal.sql`.
2. Supabase > Edge Functions: buat function `parent-portal`, tempel isi `supabase/functions/parent-portal/index.ts`, deploy, lalu matikan "Verify JWT".
3. GitHub: unggah semua isi folder ini ke repo CQConnect (timpa file lama).
4. GitHub > Settings > Pages: Deploy from a branch, `main`, folder root.
5. Uji dengan 1-2 siswa. Login: NIS, kata sandi awal PIN 6 angka (daftarnya ada di komentar bagian bawah file SQL).

## Belum tersedia (jangan dibagikan ke orang tua dulu)
- Layar walas/bagian di CQlass untuk membaca laporan dan izin.
- Izin belum masuk ke kehadiran.
- Nilai, jadwal, tahfizh, akademik, ekskul, pengumuman.
