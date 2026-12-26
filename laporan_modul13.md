# Laporan Hasil Pengujian Praktikum — Modul 13 (Inventaris Toko)

- **Nama:** Ahmad Dhani Ibrahim
- **NIM:** 103122400058
- **Kelas:** SE-08-02


## 1. Tujuan Praktikum

1. Mengimplementasikan satu endpoint integrasi AI di backend NestJS (`POST /ai/draft-product`) yang memanggil layanan API AI pihak ketiga gratis (**Google Gemini API**).
2. Menerapkan prinsip keamanan dan keandalan pada integrasi AI: penyimpanan API key hanya di `.env` backend, proteksi autentikasi JWT (`JwtAuthGuard`) & rate limiting (`@Throttle`), validasi input DTO sebelum teks dikirim ke model, serta fungsi normalisasi output (`normalizeProductDraft()`) dengan nilai *fallback*.
3. Menghubungkan endpoint AI ke frontend React + Vite (`inventaris-fe`) dengan menerapkan prinsip ***human-in-the-loop***, yaitu hasil AI hanya mengisi form sebagai draf yang wajib ditinjau dan dikonfirmasi pengguna sebelum disimpan ke basis data.


## 2. Ringkasan Implementasi

### 2.1 Backend (`inventaris-be/src/ai/`)

- **Keamanan API Key (`.env` & `.env.example`):**
  - `GEMINI_API_KEY` disimpan hanya pada berkas `inventaris-be/.env` (terabaikan oleh `.gitignore`) dan dibaca melalui `ConfigService`, tidak pernah muncul di kode frontend.
  - Kunci API dikirim ke endpoint REST Google Gemini melalui header HTTP `x-goog-api-key` (bukan query string URL) agar tidak tercecer pada log URL.
  - Berkas `.env.example` hanya berisi nilai *placeholder* sebagai dokumentasi konfigurasi.
- **Proteksi Endpoint (`src/ai/ai.controller.ts`):**
  - Endpoint `POST /ai/draft-product` (status `200 OK`) diproteksi `@UseGuards(JwtAuthGuard)` di tingkat kelas mengikuti pola `CategoriesController` dan `ProductsController`.
  - Dibatasi `@Throttle({ default: { limit: 10, ttl: 60_000 } })` (maksimal 10 permintaan/menit) untuk melindungi kuota API AI dari penyalahgunaan.
- **Validasi Input (`src/ai/dto/draft-product.dto.ts`):**
  - Field `prompt` dibersihkan dengan `trim()` melalui `@Transform`, lalu divalidasi dengan `@IsString()`, `@IsNotEmpty()`, `@MinLength(3)`, dan `@MaxLength(300)` melalui global `ValidationPipe`. Masukan kosong atau terlalu pendek langsung ditolak `400 Bad Request` sebelum memanggil Gemini.
- **Pemanggilan Model & Fallback (`src/ai/ai.service.ts`):**
  - Membaca daftar kategori aktif dari PostgreSQL melalui `PrismaService` sebagai konteks agar model dapat mencocokkan `categoryId` yang valid.
  - Memanggil Gemini API (`gemini-flash-lite-latest` dengan fallback otomatis ke `gemini-flash-latest` bila terjadi `503`/`404`/timeout) dengan `responseMimeType: 'application/json'`.
  - Endpoint ini **bersifat baca/draf saja** dan tidak pernah menjalankan perintah tulis (`create`/`update`) ke basis data.
- **Normalisasi Output (`src/ai/normalize-product-draft.ts`):**
  - Fungsi `normalizeProductDraft(raw, validCategoryIds)` memvalidasi ulang setiap field hasil JSON model dan memberi nilai *fallback* bila format tidak sesuai:
    - `name`: string di-trim maks 100 karakter (fallback `""`).
    - `sku`: string huruf kapital hanya `[A-Z0-9-_]` maks 30 karakter (fallback `""`).
    - `description`: string di-trim maks 250 karakter (fallback `""`).
    - `price`, `stock`: bilangan bulat non-negatif dibatasi rentang aman (fallback `0`).
    - `minStock`: bilangan bulat non-negatif (fallback `5`).
    - `categoryId`: diverifikasi harus ada di `validCategoryIds` dari database untuk mencegah halusinasi UUID palsu (fallback `""`).
- **Unit Test (`src/ai/ai.service.spec.ts`):**
  - Menambahkan 8 unit test untuk menguji `normalizeProductDraft()`, skenario API key kosong, pengiriman header `x-goog-api-key`, fallback model saat `503`, error `429`/timeout, serta metadata `@UseGuards(JwtAuthGuard)` pada `AiController`.

### 2.2 Frontend (`inventaris-fe`) — *Human-in-the-Loop*

- **`src/api.ts`:** Menambahkan `api.draftProduct(prompt)` untuk mengirim `POST /ai/draft-product` dengan header `Authorization: Bearer <token>`.
- **`src/App.tsx` & `src/App.css`:**
  - Menambahkan panel **Asisten Inventaris AI** di dalam kartu **Tambah Produk** dengan `<textarea>` dan tombol kirim ikon panah (serta indikator loading).
  - Saat respons diterima, frontend hanya memanggil `setForm(draft)` untuk mengisi input form sebagai **draf**, mengosongkan textarea prompt, dan menampilkan banner pemberitahuan: *"Isian form telah disiapkan oleh Asisten Inventaris AI. Silakan tinjau atau sesuaikan kembali sebelum menekan **Tambah Produk**."*
  - Permintaan simpan ke database (`POST /products`) baru dikirim setelah pengguna meninjau draf dan menekan tombol **Tambah Produk** secara sadar.


## 3. Mengapa Hasil AI Tidak Langsung Disimpan Otomatis ke Database?

Penerapan prinsip ***human-in-the-loop*** (hasil AI hanya menjadi draf di form, bukan *auto-save* ke PostgreSQL) dilakukan dengan beberapa alasan utama:

1. **Risiko halusinasi dan kesalahan tafsir model:** Model AI bersifat probabilistik sehingga tetap berpeluang salah menafsirkan angka harga, jumlah stok, kode SKU, atau kategori dari teks bebas yang ambigu (misalnya salah membedakan harga satuan dengan harga per dus).
2. **Integritas data inventaris dan dampak bisnis:** Data stok dan harga pada aplikasi inventaris memengaruhi pencatatan barang, peringatan stok menipis, serta nilai persediaan. Data yang salah masuk langsung ke database akan mengotori laporan dan menyulitkan pelacakan.
3. **Potensi konflik *constraint* database:** SKU yang dihasilkan AI (misalnya `CC-001`) bisa saja sudah dipakai produk lain (`@unique`) atau kategori yang dimaksud pengguna belum dibuat di toko. Dengan draf di form, pengguna dapat langsung memeriksa dan menyesuaikan sebelum menyimpan.
4. **Akuntabilitas pengguna:** Pengguna tetap memegang kendali penuh atas setiap perubahan data di sistem, sehingga AI berperan sebagai asisten percepatan entri data (*copiloting*), bukan pengambil keputusan sepihak yang memodifikasi database tanpa persetujuan.


## 4. Hasil Pengujian

### 4.1 Ringkasan Skenario Uji

| No | Skenario Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|
| 1 | Input catatan bebas di **Asisten Inventaris AI** (`"tambahin coca cola, stoknya 10, minim stok 5, harga 5000"`) | Form terisi otomatis sebagai draf, banner tinjauan tampil, database belum berubah | Form terisi `Coca Cola`, `CC-001`, kategori `Minuman`, harga `5000`, stok `10`, batas `5`, deskripsi terisi; chip `Minuman (0)` tetap `0` (belum tersimpan) | Lulus |
| 2 | Unit test backend (`npm test` di `inventaris-be`) | Seluruh unit test lama + 8 test AI lulus | `Test Files 6 passed (6)`, `Tests 45 passed (45)` | Lulus |
| 3 | Lint & build produksi frontend (`npm run lint` & `npm run build` di `inventaris-fe`) | 0 error ESLint & TypeScript/Vite build sukses | `eslint .` 0 error; `tsc -b && vite build` selesai dalam `315ms` (`21 modules transformed`) | Lulus |

### 4.2 Bukti Pengujian Frontend (*Human-in-the-Loop*)

#### Sebelum Mengirim Prompt ke Asisten Inventaris AI

![Sebelum mengirim prompt ke Asisten Inventaris AI](./inventaris-web/image/sebelum_kirim_prompt.png)

Pengguna mengetik catatan barang masuk secara bebas (`"tambahin coca cola, stoknya 10, minim stok 5, harga 5000"`). Seluruh kolom form **Tambah Produk** di bawahnya masih kosong dan produk `Coca Cola` belum ada di tabel **Daftar Produk**.

#### Sesudah Mengirim Prompt (Draf Terisi, Belum Disimpan ke Database)

![Sesudah mengirim prompt — form terisi draf oleh AI](./inventaris-web/image/sesudah_kirim_prompt.png)

Setelah tombol kirim ditekan:
- Backend memanggil Google Gemini API, menormalkan output melalui `normalizeProductDraft()`, dan mengembalikan objek draf terstruktur tanpa menyimpannya ke database.
- Form terisi otomatis dengan nilai: **Nama** `Coca Cola`, **SKU** `CC-001`, **Kategori** `Minuman` (dicocokkan dengan `categoryId` asli dari database), **Harga** `5000`, **Stok** `10`, **Batas stok menipis** `5`, dan **Deskripsi** `"Minuman berkarbonasi Coca Cola segar dalam kemasan."`.
- Textarea prompt otomatis dibersihkan dan muncul banner informasi bahwa isian perlu ditinjau terlebih dahulu.
- Indikator kategori di bagian atas masih menampilkan **`Minuman (0)`**, membuktikan data belum tersimpan ke PostgreSQL hingga pengguna menekan tombol **Tambah Produk** secara sadar.

### 4.3 Verifikasi Unit Test Backend & Build Frontend

```text
> inventaris-be@0.0.1 test
> vitest run

 ✓ src/categories/categories.service.spec.ts (11 tests)
 ✓ src/products/products.service.spec.ts (13 tests)
 ✓ src/auth/auth.service.spec.ts (5 tests)
 ✓ src/categories/categories.controller.spec.ts (4 tests)
 ✓ src/products/products.controller.spec.ts (4 tests)
 ✓ src/ai/ai.service.spec.ts (8 tests)

 Test Files  6 passed (6)
      Tests  45 passed (45)
```

```text
> inventaris-fe@0.0.0 build
> tsc -b && vite build

✓ 21 modules transformed.
dist/index.html                   0.46 kB │ gzip:  0.29 kB
dist/assets/index-DwEllOcp.css    4.71 kB │ gzip:  1.44 kB
dist/assets/index-A4NluRfa.js   231.81 kB │ gzip: 72.29 kB
✓ built in 315ms
```


## 5. Kesimpulan

Integrasi AI berbasis **Google Gemini API** telah berhasil diterapkan pada aplikasi **Inventaris Toko** melalui endpoint terproteksi `POST /ai/draft-product`. API key disimpan aman di `.env` backend, masukan pengguna divalidasi menggunakan `DraftProductDto`, keluaran model dinormalkan ulang dengan nilai *fallback* melalui `normalizeProductDraft()`, dan antarmuka frontend menerapkan prinsip ***human-in-the-loop*** sehingga pengguna tetap meninjau dan mengonfirmasi setiap draf produk sebelum disimpan ke basis data.