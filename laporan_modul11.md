# Laporan Hasil Pengujian Praktikum — Modul 11 (Inventaris Toko)

- **Nama:** Ahmad Dhani Ibrahim
- **NIM:** 103122400058
- **Kelas:** SE-08-02


## 1. Tujuan Praktikum

1. Menerapkan mekanisme autentikasi berbasis JSON Web Token (JWT) pada backend NestJS (`inventaris-be`) untuk memproteksi endpoint data.
2. Mengintegrasikan alur login, registrasi, penyimpanan sesi, pengiriman header `Authorization: Bearer <token>`, penanganan respons `401 Unauthorized`, dan logout pada frontend React + Vite (`inventaris-fe`).
3. Menerapkan keamanan dasar pada backend menggunakan `helmet` (header keamanan HTTP), `@nestjs/throttler` (rate limiting), pembatasan CORS, validasi DTO global, penanganan exception terpusat, dan logging HTTP tanpa menampilkan kredensial.


## 2. Ringkasan Implementasi

### 2.1 Backend (`inventaris-be`)

- **`src/main.ts`:**
  - Memasang middleware `app.use(helmet())` untuk menambahkan header keamanan HTTP sekaligus menyembunyikan header `X-Powered-By`.
  - Membatasi CORS hanya ke origin frontend: `app.enableCors({ origin: 'http://localhost:5173' })`.
  - Mengaktifkan `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) dan `HttpExceptionFilter`.
  - Menjalankan server pada port `3001`.
- **`src/app.module.ts`:**
  - Mengonfigurasi `ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })` untuk validasi variabel lingkungan.
  - Mendaftarkan `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])` serta mengaktifkan `ThrottlerGuard` secara global melalui `APP_GUARD`.
  - Mendaftarkan `PrismaModule`, `CategoriesModule`, `ProductsModule`, `AuthModule`, serta `LoggerMiddleware` pada seluruh route (`'*'`).
- **`src/auth/auth.controller.ts`:**
  - Menyediakan endpoint `POST /auth/register` dan `POST /auth/login` (status `200 OK`).
  - Memperketat batas permintaan pada endpoint login dengan `@Throttle({ default: { limit: 5, ttl: 60_000 } })` (maksimal 5 request per menit).

### 2.2 Frontend (`inventaris-fe`)

- **`src/auth.ts`:** Menangani permintaan ke `/auth/login` dan `/auth/register`, mengelola penyimpanan/penghapusan `inventaris_token` dan `inventaris_user` di `localStorage`, serta mengekstrak pesan error dari format respons bersarang `HttpExceptionFilter`.
- **`src/auth.css` & `src/AuthPage.tsx`:** Menyediakan antarmuka halaman **Masuk** dan **Daftar Akun** dengan validasi input email dan password (minimal 8 karakter untuk registrasi, maksimal 72 karakter), pesan error, serta status loading.
- **`src/api.ts`:** Menyisipkan header `Authorization: Bearer <token>` pada setiap request API serta menangani respons `401 Unauthorized` dengan memanggil `clearAuth()` dan callback logout otomatis (`setUnauthorizedHandler`).
- **`src/App.tsx`:** Menampilkan `AuthPage` saat token atau data user belum tersedia di sesi, dan menampilkan `InventoryApp` (beserta email pengguna aktif dan tombol **Logout**) setelah login berhasil.


## 3. Hasil Pengujian

### 3.1 Ringkasan Skenario Uji

| No | Skenario Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|
| 1 | `#10` `POST /auth/login` dengan kredensial valid | `200 OK`, header Helmet aktif tanpa `X-Powered-By`, CORS sesuai | `HTTP/1.1 200 OK`, header Helmet dan CORS `http://localhost:5173` aktif, header `X-RateLimit-Limit: 5` muncul, `X-Powered-By` hilang | Lulus |
| 2 | `#11` `POST /auth/login` dengan password salah | `401 Unauthorized`, header Helmet aktif tanpa `X-Powered-By` | `HTTP/1.1 401 Unauthorized`, header Helmet dan CORS aktif, `X-Powered-By` hilang | Lulus |
| 3 | `#18` Uji rate limit `POST /auth/login` (6x dalam 1 menit dengan password salah) | 5 request awal `401`, request ke-6 `429 Too Many Requests` | 5 request (`19.42.34`–`19.42.36`) dibalas `401` (`108 ms`), request ke-6 (`19.43.21`) dibalas `429` (`6 ms`) | Lulus |
| 4 | Decode `accessToken` di `jwt.io` | Struktur valid, payload memuat `sub`, `email`, `iat`, `exp` tanpa password | `Valid JWT`, `alg: HS256`, selisih `exp - iat = 86400` detik (24 jam), tidak ada password | Lulus |
| 5 | Alur login, refresh (`F5`), dan logout di `http://localhost:5173` | Halaman login tampil di awal, sesi bertahan setelah refresh, logout menghapus sesi | Berjalan normal sesuai alur | Lulus |
| 6 | Uji token rusak di browser (tambah 1 karakter di depan `inventaris_token` lalu `F5`) | Backend balas `401`, token dihapus dari `localStorage`, kembali ke halaman **Masuk** | `inventaris_token` dan `inventaris_user` otomatis terhapus dan kembali ke halaman login; login ulang menerbitkan token baru | Lulus |
| 7 | Build produksi `inventaris-be` | `nest build` selesai tanpa error | Selesai tanpa error | Lulus |
| 8 | Build produksi `inventaris-fe` | `tsc -b && vite build` selesai tanpa error | Selesai dalam `347ms` (`21 modules transformed`) | Lulus |

### 3.2 Verifikasi Header Keamanan (`helmet`) dan CORS

Pada respons `#10` (`HTTP/1.1 200 OK`), `#11` (`HTTP/1.1 401 Unauthorized`), dan `#18` (`HTTP/1.1 429 Too Many Requests`), header bawaan `X-Powered-By: Express` sudah tidak muncul dan digantikan header keamanan dari `helmet` serta konfigurasi CORS:

```http
Content-Security-Policy: default-src 'self';base-uri 'self';font-src 'self' https: data:;form-action 'self';frame-ancestors 'self';img-src 'self' data:;object-src 'none';script-src 'self';script-src-attr 'none';style-src 'self' https: 'unsafe-inline';upgrade-insecure-requests
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Origin-Agent-Cluster: ?1
Referrer-Policy: no-referrer
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-DNS-Prefetch-Control: off
X-Download-Options: noopen
X-Frame-Options: SAMEORIGIN
X-Permitted-Cross-Domain-Policies: none
X-XSS-Protection: 0
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
```

### 3.3 Verifikasi Rate Limiting (`@nestjs/throttler`) dan Log Terminal

Pengujian `#18` mengirimkan request `POST /auth/login` berulang dengan password salah. Log terminal NestJS mencatat:

```text
[Nest] 37932  - 24/12/2026, 19.42.34     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.42.34   ERROR [HttpExceptionFilter] POST /auth/login -> 401
[Nest] 37932  - 24/12/2026, 19.42.34     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.42.34   ERROR [HttpExceptionFilter] POST /auth/login -> 401
[Nest] 37932  - 24/12/2026, 19.42.35     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.42.35   ERROR [HttpExceptionFilter] POST /auth/login -> 401
[Nest] 37932  - 24/12/2026, 19.42.35     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.42.35   ERROR [HttpExceptionFilter] POST /auth/login -> 401
[Nest] 37932  - 24/12/2026, 19.42.36     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.42.36   ERROR [HttpExceptionFilter] POST /auth/login -> 401
[Nest] 37932  - 24/12/2026, 19.43.21     LOG [HTTP] POST /auth/login
[Nest] 37932  - 24/12/2026, 19.43.21   ERROR [HttpExceptionFilter] POST /auth/login -> 429
```

- Lima percobaan pertama pada rentang `19.42.34`–`19.42.36` ditolak dengan `401 Unauthorized` (waktu respons request ke-5 tercatat `108ms`).
- Percobaan keenam pada `19.43.21` langsung dihentikan oleh `ThrottlerGuard` dengan status `HTTP/1.1 429 Too Many Requests` dalam waktu **`6ms`** sebelum mencapai proses verifikasi password (`bcrypt`).
- Log `[HTTP]` hanya mencatat metode dan path endpoint tanpa mencetak email maupun password.

### 3.4 Hasil Decode Token JWT (`jwt.io`)

Hasil inspeksi `accessToken` dari request `#10` menunjukkan status **`Valid JWT`** dengan struktur berikut:

- **Header:**

```json
{
  "alg": "HS256",
  "typ": "JWT"
}
```

- **Payload:**

```json
{
  "sub": "ce7109a3-1842-4dc4-b04f-1628c9e454b1",
  "email": "budi@example.com",
  "iat": 1798121546,
  "exp": 1798207946
}
```

- Tidak ada `password` maupun `passwordHash` di dalam payload, sesuai prinsip bahwa payload JWT hanya di-*encode* Base64URL dan bukan dienkripsi.
- Selisih `exp - iat` adalah `1798207946 - 1798121546 = 86400` detik (**24 jam**), sehingga token berlaku dari **24 Desember 2026 pukul 21.12.26 WIB** hingga **25 Desember 2026 pukul 21.12.26 WIB**.
- Pesan `Invalid Signature` di `jwt.io` terjadi secara wajar karena kolom *Secret* masih memakai nilai bawaan (`a-string-secret-at-least-256-bits-long`), bukan `JWT_SECRET` asli dari file `.env` server.

### 3.5 Pengujian Frontend & Build Produksi

- **Uji token rusak di browser:** Saat 1 karakter ditambahkan di bagian depan nilai `inventaris_token` pada `localStorage` lalu halaman di-refresh (`F5`), backend menolak token tersebut dengan `401`, kemudian `api.ts` menghapus `inventaris_token` dan `inventaris_user` dari `localStorage` dan mengarahkan tampilan kembali ke halaman **Masuk**. Saat login ulang, token baru kembali diterbitkan.
- **Build backend (`inventaris-be`):**

```text
> inventaris-be@0.0.1 build
> nest build
```

  Berjalan selesai tanpa error.

- **Build frontend (`inventaris-fe`):**

```text
> inventaris-fe@0.0.0 build
> tsc -b && vite build

vite v8.3.8 building client environment for production...
✓ 21 modules transformed.
computing gzip size...
dist/index.html                   0.46 kB │ gzip:  0.29 kB
dist/assets/index-CMn9sDKC.css    3.10 kB │ gzip:  1.06 kB
dist/assets/index-C685e98k.js   229.59 kB │ gzip: 71.55 kB

✓ built in 347ms
```

- **Catatan panel *Problems* VS Code:** Terdapat 1 notifikasi informasi pada `test.http` (`Request 'createProduct' has not been sent [Ln 5, Col 14]`) dari ekstensi REST Client karena request `createProduct` belum dikirim pada sesi tersebut; bukan error pada kode aplikasi.


## 4. Kesimpulan

Implementasi autentikasi JWT dan pengamanan dasar pada proyek `inventaris-web` telah berjalan sesuai target Modul 11. Pada sisi `inventaris-be`, endpoint login dilindungi rate limiting maksimal 5 request per menit (`429 Too Many Requests`), respons dilengkapi header keamanan dari `helmet` tanpa mengekspos `X-Powered-By`, akses lintas origin dibatasi ke `http://localhost:5173`, serta payload JWT dan log HTTP tidak membocorkan kredensial. Pada sisi `inventaris-fe`, aplikasi memaksa pengguna login sebelum mengakses inventaris, menyertakan token Bearer otomatis pada request API, menghapus sesi lokal saat menerima `401`, dan kedua proyek lolos build produksi tanpa error.