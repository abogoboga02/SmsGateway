# Laporan Implementasi WilliamSMS

Tanggal pemeriksaan: 23 September 2026.

## Yang sudah dibuat

- Aplikasi Android Kotlin dengan UI Compose, izin runtime, daftar SIM aktif, `SmsManager`, multipart callback, foreground service, Ktor REST API, API key hash, rate limiter, Room queue, idempotency, delay, retry, cancellation, recovery `sending` ke `unknown`, dan retensi tujuh hari.
- Client Windows Node.js dengan server localhost, SQLite, DPAPI, kirim tunggal, impor XLSX, token template, preview semua penerima, deduplikasi, estimasi segmen, campaign, scheduler sekali kirim, retry koneksi, status missed, riwayat, cancellation, dan startup task.
- UI Bahasa Indonesia dengan state loading, error, offline, empty, dan status campaign, focus indicator, skip link, tabel scroll, serta layout responsif.
- Perbaikan kompatibilitas v0.1.1: kemampuan SMS ditentukan melalui API telephony sesuai versi Android, bukan dengan memblokir perangkat berdasarkan satu feature flag modern.
- Pembaruan v0.1.2: launcher icon adaptif memakai gambar WilliamSMS yang diberikan pengguna, dengan padding area aman dan latar indigo yang menyatu dengan aset.

## Dependency baru

- AndroidX Lifecycle dan Compose: screen native dan state aplikasi.
- Kotlin coroutines: worker pengiriman serial dan lifecycle service.
- Ktor CIO, body limit, dan Kotlin serialization: HTTP lokal dan JSON dengan batas request.
- Room dan KSP: antrean persisten dan transaksi SQLite.
- ExcelJS: pembacaan XLSX lokal. Ini satu-satunya dependency runtime langsung pada client laptop.

## Verifikasi otomatis

- `testDebugUnitTest assembleDebug`: PASS.
- APK debug v0.1.2: PASS, 39.229.983 byte.
- APK zip alignment: PASS.
- APK Signature Scheme v2: PASS, satu Android Debug signer.
- Package: `com.local.williamsms`, version `0.1.2`, min SDK 29, target SDK 36.
- SHA-256 APK: `E2A1951DC098E800FCAB3C1D0D02482482316B5F40673776049CA64DA58CF592`.
- Resource launcher icon dan round icon tercantum pada compiled manifest: PASS.
- Bitmap logo di dalam APK identik dengan file sumber berdasarkan SHA-256: PASS.
- `npm run check`: PASS.
- `npm test`: PASS, 15 test.
- `npm audit --omit=dev`: PASS, 0 vulnerability yang diketahui.
- DPAPI protect dan unprotect: PASS pada akun Windows ini.
- SQLite persistence dan status missed: PASS.
- Fake gateway untuk Bearer auth, idempotency header, `202 queued`, dan error terstruktur: PASS.
- Fixture XLSX dua sheet, nomor numeric, duplicate phone, template per baris, dan formula tanpa cached value: PASS.
- Konversi jadwal Jakarta, Makassar, dan Jayapura ke UTC: PASS.
- Contrast utama dihitung dengan formula WCAG: pasangan terendah yang dipakai untuk teks adalah 5.08:1, memenuhi AA untuk teks normal.

## Verifikasi click-through laptop

- Status gateway offline ditampilkan jujur: PASS.
- Kirim tunggal saat gateway offline menampilkan error koneksi dan tidak mengklaim terkirim: PASS.
- Impor XLSX, pilihan sheet, pilihan kolom nomor, template `{Nama}` dan `{Tagihan}`, preview dua penerima, normalisasi nomor numeric, dan laporan satu duplikat: PASS.
- Riwayat jadwal, pengaturan DPAPI tanpa mengembalikan key ke browser, serta pilihan zona waktu: PASS.
- Layout sempit tetap satu kolom dan tabel dapat discroll: PASS melalui browser lokal.

## Verifikasi perangkat nyata

Build dilakukan memakai toolchain portabel JDK 17, Gradle 9.1, Android Platform 36, Build Tools 36.0.0, dan Platform Tools. Tidak ada perangkat Android terhubung, sehingga poin berikut belum boleh dianggap PASS:

- Instalasi APK pada Android 10+.
- Permission denial, airplane mode, layar mati, recent-app removal, dan process restart pada perangkat.
- SMS satu bagian dan multipart dari SIM 1 maupun SIM 2.
- Callback sent dan delivery report operator.
- Koneksi laptop ke HP pada Wi-Fi nyata dan idempotency saat koneksi putus setelah enqueue.
- Room migration pada emulator atau perangkat.

## Keputusan gate

- Client laptop dan fake-transport path: PASS pada lingkungan ini.
- Android compile, unit-test, packaging, alignment, dan signature gate: PASS.
- Android real-device SMS gate: BELUM PASS sampai smoke test perangkat nyata selesai.
- Delivery keseluruhan: BELUM PASS untuk penggunaan produksi. Jangan mengirim campaign penerima nyata sebelum seluruh gate perangkat di atas lulus dengan nomor uji yang memiliki izin.

## Keterbatasan yang diketahui

- HTTP lokal tidak mengenkripsi trafik. Gunakan hanya Wi-Fi pribadi atau tepercaya dan jangan port-forward port 8080.
- Scheduler membutuhkan laptop dan proses Node tetap hidup. Sleep atau mati melewatkan jadwal dan menghasilkan status `missed`.
- Delivery report bergantung pada operator. Status `sent` tidak berarti handset penerima sudah menerima pesan.
- Tidak ada inbound SMS, chat dua arah, recurring schedule, parsing negara lain, auto-rotation SIM, atau cloud sync pada V1.
