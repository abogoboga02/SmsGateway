# WilliamSMS

WilliamSMS adalah gateway SMS pribadi yang berjalan di jaringan lokal.

Proyek ini terdiri dari:

- `android-gateway`: aplikasi Android yang menerima request, menyimpan antrean, dan mengirim SMS melalui SIM.
- `laptop-client`: aplikasi Node.js lokal untuk impor XLSX, personalisasi pesan, penjadwalan, dan pemantauan status.

## Batas keamanan

Gateway memakai HTTP lokal. Jalankan hanya pada Wi-Fi pribadi atau tepercaya. Jangan membuka port 8080 ke internet.

## Menjalankan client laptop

```powershell
cd laptop-client
npm install
npm test
npm start
```

Buka `http://127.0.0.1:8787`.

Client hanya bind ke localhost. API key Android disimpan memakai Windows DPAPI untuk akun Windows yang sedang aktif. Pasang scheduler saat login dengan:

```powershell
.\scripts\install-startup.ps1
```

Hapus task startup dengan `scripts\uninstall-startup.ps1`.

## Android

Project Android membutuhkan Android Studio dengan JDK 17, Android SDK 36, dan perangkat Android 10 atau lebih baru. Buka folder `android-gateway`, lakukan Gradle Sync, lalu jalankan konfigurasi `app` pada perangkat. Pengiriman SMS nyata hanya dapat diverifikasi pada perangkat dengan SIM aktif.

APK debug terbaru tersedia di `outputs/WilliamSMS-v0.1.2-debug.apk`. Versi ini mempertahankan perbaikan kompatibilitas SMS v0.1.1 dan menambahkan launcher icon adaptif dari aset WilliamSMS. APK ditandatangani dengan Android debug certificate untuk sideload dan pengujian pribadi, bukan untuk distribusi Play Store.

Setelah aplikasi menampilkan API key, salin key tersebut ke halaman Pengaturan client laptop. Untuk smoke test tanpa browser, gunakan:

```powershell
.\laptop-client\scripts\test-gateway.ps1 -GatewayUrl http://192.168.1.25:8080 -ApiKey '<key>' -To 081234567890
```

## Dependency dan alasan

- Ktor CIO dan Kotlin serialization: lifecycle server HTTP, routing, batas body, dan JSON pada Android.
- Room dan KSP: antrean persisten, transaksi batch, query tervalidasi saat kompilasi, dan schema migration.
- AndroidX Lifecycle, Compose, dan coroutines: satu layar native, state proses, serta worker serial tanpa framework tambahan.
- ExcelJS: membaca workbook XLSX lokal, termasuk sheet, formula cached value, nilai numeric, dan rich text.
- `node:sqlite`: database campaign dan scheduler tanpa ORM atau service database terpisah.

Tidak ada React, Express, Electron, Docker, Redis, cloud backend, atau penyedia SMS eksternal.

Rincian hasil gate ada di [IMPLEMENTATION_REPORT.md](IMPLEMENTATION_REPORT.md).
# SmsGateway
