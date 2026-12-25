# Laporan Modul 12: Testing + Optimisasi Performa pada Project Inventaris Toko

- **Nama:** Ahmad Dhani Ibrahim
- **NIM:** 103122400058
- **Kelas:** SE-08-02

## 1. Tujuan Praktikum

1. Menerapkan pengujian otomatis (*automated testing*) pada backend NestJS (`inventaris-be`) menggunakan **Vitest** dan `@nestjs/testing`, meliputi unit test untuk service, autentikasi (`bcrypt` asli), dan controller (termasuk verifikasi metadata `JwtAuthGuard`).
2. Menerapkan pengujian *End-to-End* (E2E) menggunakan **Supertest** terhadap aplikasi NestJS utuh dan basis data PostgreSQL lokal dengan data unik per eksekusi (*per-run*) serta pembersihan otomatis di `afterAll`.
3. Mengukur cakupan kode (*test coverage*) menggunakan `@vitest/coverage-v8` untuk seluruh file di `src/`.
4. Mengoptimalkan performa query produk dengan memindahkan filter `lowStock` dari JavaScript ke basis data (Prisma *field reference* `fields.minStock`), menambahkan *pagination* (`skip`/`take`) dengan batas atas validasi, serta menambahkan index basis data melalui migrasi Prisma.


## 2. Ringkasan Implementasi

### 2.1 Unit Test & Coverage (`inventaris-be`)

- **`src/categories/categories.service.spec.ts` (11 test):** Menguji `findAll`, `findOne`, `create`, `update`, dan `remove` menggunakan mock `PrismaService`, termasuk pemetaan error Prisma (`P2002` -> `409`, `P2025` -> `404`) dan aturan bisnis penolakan hapus kategori yang masih dipakai produk.
- **`src/products/products.service.spec.ts` (13 test):** Menguji `findAll` (filter `categoryId`, pencarian `name` *case-insensitive*, filter `lowStock` di basis data memakai `fields.minStock`, dan pagination default/kustom), `findOne`, `create`, `update`, serta `remove` (`P2002`, `P2003`, `P2025`).
- **`src/auth/auth.service.spec.ts` (5 test):** Menguji `register` dan `login` dengan mock `PrismaService` & `JwtService` sambil tetap menjalankan `bcrypt` asli untuk memastikan kata sandi tersimpan sebagai hash dan lolos `bcrypt.compare()`.
- **`src/categories/categories.controller.spec.ts` & `src/products/products.controller.spec.ts` (masing-masing 4 test):** Memverifikasi penerusan argumen/DTO/query ke service palsu serta memastikan kedua controller terlindungi `JwtAuthGuard` di tingkat kelas melalui `Reflector`.
- **`vitest.config.ts`:** Menambahkan konfigurasi `coverage` (`provider: 'v8'`, `include: ['src/**/*.ts']`, `exclude: ['src/**/*.spec.ts']`, reporter `text` dan `html` ke folder `./coverage`).

### 2.2 E2E Test (`inventaris-be/test/`)

- **`vitest.config.e2e.ts`:** Menambahkan `setupFiles: ['dotenv/config']` agar variabel lingkungan `.env` (`DATABASE_URL`, `JWT_SECRET`) dimuat sebelum pengujian berjalan.
- **`test/app.e2e-spec.ts` (1 test):** *Smoke test* untuk memastikan aplikasi berhasil start dan rute tidak dikenal mengembalikan `404` sesuai format `HttpExceptionFilter`.
- **`test/inventaris.e2e-spec.ts` (31 test):** Menguji alur HTTP lengkap terhadap PostgreSQL lokal: proteksi `401` tanpa token, registrasi & login (`201`, `200`, `409`, `400`, `401`), CRUD kategori & produk, filter `lowStock`, 6 skenario pagination (`skip`/`take` valid maupun invalid `400`), penghapusan & `404`, serta pembersihan data uji otomatis di `afterAll`.

### 2.3 Optimisasi Query & Index Basis Data

- **`src/products/dto/query-product.dto.ts`:** Menambahkan parameter query `skip` (`@Type(() => Number)`, `@IsInt()`, `@Min(0)`) dan `take` (`@Type(() => Number)`, `@IsInt()`, `@Min(1)`, `@Max(100)`) untuk mencegah permintaan baris berlebih.
- **`src/products/products.service.ts`:** Memindahkan filter `lowStock` dari `.filter()` JavaScript ke kondisi `WHERE` basis data (`stock: { lte: this.prisma.product.fields.minStock }`) serta menambahkan pagination (`skip: query.skip ?? 0`, `take: query.take ?? 20`).
- **`prisma/schema.prisma` & migrasi `20261225125947_add_product_indexes`:** Menambahkan `@@index([categoryId])` dan `@@index([createdAt])` pada model `Product`.


## 3. Hasil Pengujian & Bukti Terminal

### 3.1 Ringkasan Skenario Uji

| No | Skenario Pengujian | Perintah | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| 1 | Baseline test sebelum perubahan | `npm test` | 4 spec bawaan gagal karena DI `PrismaService` | `Test Files 4 failed (4)`, `Tests 4 failed (4)` | Sesuai |
| 2 | Unit test service, auth, & controller (setelah optimisasi) | `npm test` | 5 file, 37 test lulus | `Test Files 5 passed (5)`, `Tests 37 passed (37)` | Lulus |
| 3 | Pengecekan tipe TypeScript | `npx tsc --noEmit` | 0 error | Selesai tanpa output error | Lulus |
| 4 | Analisis cakupan kode (*coverage*) | `npm run test:cov` | Service inti 100% Stmts, laporan `coverage/index.html` terbentuk | `All files 53.1% Stmts`; `auth.service.ts`, `categories.service.ts`, `products.service.ts`, `prisma-error.ts` = `100% Stmts` | Lulus |
| 5 | E2E test terhadap PostgreSQL lokal | `npm run test:e2e` | 2 file, 32 test lulus, tanpa sisa data uji | `Test Files 2 passed (2)`, `Tests 32 passed (32)` | Lulus |
| 6 | Migrasi penambahan index produk | `npx prisma migrate dev --name add_product_indexes` | Migrasi diterapkan tanpa reset data, 2 index terbuat | Migrasi `20261225125947_add_product_indexes` berhasil membuat `products_categoryId_idx` & `products_createdAt_idx` | Lulus |

### 3.2 Bukti Baseline Awal (`npm test` — 4 Failed)

![Bukti baseline npm test gagal](./inventaris-web/image/kondisi_awal_unit_test.jpeg)

Pada kondisi awal sebelum modifikasi, seluruh 4 file `*.spec.ts` bawaan gagal karena `Test.createTestingModule` belum menyediakan mock untuk `PrismaService`.

### 3.3 Bukti Unit Test Lulus (`npm test` — 37 Passed) & Typecheck

![Bukti unit test 37 passed](./inventaris-web/image/kondisi_setelah_unitTest_diperbaiki.jpeg)

### 3.4 Bukti Coverage (`npm run test:cov`)

![Bukti coverage terminal](./inventaris-web/image/tabel_coverage.jpeg)

### 3.5 Bukti E2E Test (`npm run test:e2e` — 32 Passed)

![Bukti E2E test 32 passed](./inventaris-web/image/E2E_test.jpeg)

- Seluruh 32 skenario E2E terhadap PostgreSQL lulus, termasuk verifikasi filter `GET /products?lowStock=true` yang membandingkan dua kolom (`stock <= minStock`) langsung di basis data melalui `prisma.product.fields.minStock` serta validasi batas pagination (`skip`/`take`).
- Log merah `ERROR [HttpExceptionFilter]` pada output terminal adalah perilaku normal karena pengujian memang memverifikasi respons gagal (`400`, `401`, `404`, `409`).

### 3.6 Bukti Migrasi Index Basis Data (npx prisma migrate dev --name add_product_indexes)

![Bukti migrasi index](./inventaris-web/image/migrasi_index.jpeg)

Migrasi `prisma/migrations/20261225125947_add_product_indexes/migration.sql` menghasilkan perintah SQL berikut:

```sql
-- CreateIndex
CREATE INDEX "products_categoryId_idx" ON "products"("categoryId");

-- CreateIndex
CREATE INDEX "products_createdAt_idx" ON "products"("createdAt");
```

- `products_categoryId_idx` mempercepat filter berdasarkan kategori (`?categoryId=...`), relasi, dan perhitungan jumlah produk per kategori.
- `products_createdAt_idx` mempercepat pengurutan default daftar produk (`ORDER BY "createdAt" DESC`).


## 4. Kesimpulan

Implementasi pengujian otomatis dan optimisasi performa pada backend `inventaris-be` telah berjalan sesuai target Modul 12. Seluruh **37 unit test** dan **32 E2E test** terhadap PostgreSQL lokal lolos tanpa error, layanan inti mencapai **100% statement coverage** pada unit test, filter `lowStock` telah dipindahkan ke basis data bersama pagination tervalidasi (`skip`/`take`, default `20`, maks `100`), serta dua index baru (`categoryId` dan `createdAt`) telah diterapkan melalui migrasi Prisma.