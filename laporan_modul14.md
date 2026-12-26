# Laporan Praktikum Modul 14 - Deployment (Inventaris Toko)

- Nama: Ahmad Dhani Ibrahim
- NIM: 103122400058
- Kelas: SE-08-02

## 1. Tujuan Praktikum

1. Melakukan deployment aplikasi Inventaris Toko (frontend React Vite, backend NestJS, dan database PostgreSQL) ke layanan cloud agar bisa diakses secara publik.
2. Menerapkan pemisahan konfigurasi lokal dan produksi menggunakan environment variables tanpa mengunggah file .env ke repositori GitHub.
3. Memastikan seluruh fitur aplikasi mulai dari autentikasi JWT, manajemen kategori dan produk, hingga Asisten Inventaris AI berjalan normal di lingkungan produksi.

## 2. Link Website

[https://inventaris-web-ahmaddhaniibrahim-103122400058.vercel.app](https://inventaris-web-ahmaddhaniibrahim-103122400058.vercel.app)

## 3. Ringkasan Deployment

Aplikasi Inventaris Toko di-deploy menggunakan layanan cloud gratis berikut:

1. Database PostgreSQL menggunakan Neon (region Singapore) dan seluruh migrasi tabel sudah dijalankan ke database tersebut.
2. Backend NestJS di-deploy ke Vercel dengan konfigurasi environment variables (database Neon, JWT secret, Gemini API key, dan CORS origin) langsung melalui dashboard Vercel tanpa mengunggah file .env ke GitHub.
3. Frontend React Vite di-deploy ke Vercel dan dihubungkan ke backend produksi melalui environment variable VITE_API_URL.

Selama proses deploy, dilakukan beberapa penyesuaian kecil pada backend agar berjalan lancar di Vercel, yaitu membaca CORS origin dan port dari environment variable, menyesuaikan import helmet, serta mengganti rate limiter ke guard ESM agar kompatibel dengan NestJS 12 di runtime Vercel.

## 4. Bukti Hasil Deployment

### 1. Tampilan Awal Website

![Tampilan awal website](./inventaris-web/image/tampilan_awal.png)

Website berhasil dibuka melalui domain Vercel dan menampilkan halaman aplikasi Inventaris Toko.

### 2. Mengisi Catatan pada Asisten Inventaris AI

![Input prompt Asisten AI](./inventaris-web/image/input_prompt.png)

Pengguna mengetik catatan barang masuk pada kolom Asisten Inventaris AI di halaman produksi.

### 3. Hasil Draf Produk dari AI

![Hasil draf produk dari AI](./inventaris-web/image/draft_ai.png)

Setelah prompt dikirim, AI mengisi seluruh kolom form produk sebagai draf agar bisa diperiksa terlebih dahulu sebelum disimpan.

### 4. Produk Berhasil Ditambahkan

![Produk berhasil disimpan](./inventaris-web/image/produk_tersimpan.png)

Setelah tombol Tambah Produk ditekan, data tersimpan ke database PostgreSQL di Neon dan langsung muncul di tabel Daftar Produk.

## 5. Kesimpulan

Website Inventaris Toko sudah berhasil di-deploy dan dapat diakses secara online pada link [https://inventaris-web-ahmaddhaniibrahim-103122400058.vercel.app](https://inventaris-web-ahmaddhaniibrahim-103122400058.vercel.app). Seluruh fitur utama mulai dari login, manajemen kategori dan produk, Asisten Inventaris AI, hingga penyimpanan database berjalan normal di versi produksi.