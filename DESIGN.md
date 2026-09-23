# WilliamSMS Design Direction

Reading this as: alat operasional pribadi untuk mengirim dan menjadwalkan SMS, dipakai oleh satu operator, dengan visual utilitarian yang tenang, dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## Identity

- Palette: latar kertas hangat, tinta hijau gelap, dan satu accent hijau hutan. Alasannya adalah menjaga keterbacaan lama sambil membedakan aksi kirim dari status bahaya.
- Typography: system sans-serif. Alasannya adalah aplikasi lokal harus cepat dibuka dan konsisten dengan kontrol Windows serta Android tanpa mengunduh font.
- Layout: satu kolom kerja utama dengan navigasi tab ringkas. Alasannya adalah operator menyelesaikan satu pekerjaan pada satu waktu, bukan memantau banyak metrik.
- Spacing: skala 4, 8, 12, 16, 24, dan 32 piksel. Alasannya adalah ritme padat tetapi tetap nyaman untuk form operasional.
- Cards: hanya dipakai untuk memisahkan area yang memiliki state sendiri, seperti koneksi gateway dan preview campaign.
- Motion: tidak ada animasi dekoratif. Perubahan state disampaikan melalui teks dan focus management.
- Identity motif: label status berbentuk blok kecil dengan border solid. Motif ini menandai state nyata dan tidak dipakai sebagai dekorasi.

