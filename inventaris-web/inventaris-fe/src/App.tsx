import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, setUnauthorizedHandler } from "./api";
import { clearAuth, getAuthUser, getToken } from "./auth";
import type { AuthUser } from "./auth";
import { AuthPage } from "./AuthPage";
import type { Category, Product, ProductInput } from "./types";
import "./App.css";

const emptyForm: ProductInput = {
  name: "",
  sku: "",
  description: "",
  price: 0,
  stock: 0,
  minStock: 5,
  categoryId: "",
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function toMessage(e: unknown) {
  return e instanceof Error ? e.message : "Terjadi kesalahan";
}

interface InventoryAppProps {
  user: AuthUser;
  onLogout: () => void;
}

function InventoryApp({ user, onLogout }: InventoryAppProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [form, setForm] = useState<ProductInput>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDraftActive, setAiDraftActive] = useState(false);
  const [error, setError] = useState("");

  async function loadCategories() {
    setCategories(await api.getCategories());
  }

  async function loadProducts() {
    setProducts(
      await api.getProducts({
        search,
        categoryId: filterCategory,
        lowStock: lowOnly,
      }),
    );
  }

  useEffect(() => {
    api
      .getCategories()
      .then(setCategories)
      .catch((e) => setError(toMessage(e)));
  }, []);

  useEffect(() => {
    api
      .getProducts({ search, categoryId: filterCategory, lowStock: lowOnly })
      .then(setProducts)
      .catch((e) => setError(toMessage(e)));
  }, [search, filterCategory, lowOnly]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (editingId) await api.updateProduct(editingId, form);
      else await api.createProduct(form);
      setForm(emptyForm);
      setEditingId(null);
      setAiDraftActive(false);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      setError(toMessage(err));
    }
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setAiDraftActive(false);
    setForm({
      name: p.name,
      sku: p.sku,
      description: p.description ?? "",
      price: p.price,
      stock: p.stock,
      minStock: p.minStock,
      categoryId: p.categoryId,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setAiDraftActive(false);
    setForm(emptyForm);
  }

  async function handleGenerateDraft() {
    const trimmed = aiPrompt.trim();
    if (trimmed.length < 3) {
      setError("Masukkan catatan produk minimal 3 karakter untuk membuat draf AI.");
      return;
    }
    setError("");
    setAiLoading(true);
    try {
      const draft = await api.draftProduct(trimmed);
      setEditingId(null);
      setForm(draft);
      setAiPrompt("");
      setAiDraftActive(true);
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setAiLoading(false);
    }
  }

  async function handleDeleteProduct(p: Product) {
    if (!confirm(`Hapus produk "${p.name}"?`)) return;
    setError("");
    try {
      await api.deleteProduct(p.id);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      setError(toMessage(err));
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (!newCategory.trim()) return;
    setError("");
    try {
      await api.createCategory(newCategory.trim());
      setNewCategory("");
      await loadCategories();
    } catch (err) {
      setError(toMessage(err));
    }
  }

  async function handleDeleteCategory(c: Category) {
    if (!confirm(`Hapus kategori "${c.name}"?`)) return;
    setError("");
    try {
      await api.deleteCategory(c.id);
      if (filterCategory === c.id) setFilterCategory("");
      await loadCategories();
    } catch (err) {
      setError(toMessage(err));
    }
  }

  return (
    <div className="container">
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "16px",
        }}
      >
        <h1 style={{ margin: 0 }}>Inventaris Toko</h1>
        <div className="row" style={{ alignItems: "center", gap: "10px" }}>
          <span>{user.email}</span>
          <button type="button" className="secondary" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      {error && (
        <div className="error">
          {error}
          <button onClick={() => setError("")}>&times;</button>
        </div>
      )}

      <section className="card">
        <h2>Kategori</h2>
        <form className="row" onSubmit={handleAddCategory}>
          <input
            placeholder="Nama kategori baru"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
          <button type="submit">Tambah</button>
        </form>
        <div className="chips">
          {categories.map((c) => (
            <span className="chip" key={c.id}>
              {c.name} ({c._count?.products ?? 0})
              <button
                title="Hapus kategori"
                onClick={() => handleDeleteCategory(c)}
              >
                &times;
              </button>
            </span>
          ))}
          {categories.length === 0 && <em>Belum ada kategori.</em>}
        </div>
      </section>

      <section className="card">
        <h2>{editingId ? "Edit Produk" : "Tambah Produk"}</h2>

        {!editingId && (
          <div className="ai-box">
            <p className="ai-box-title">Asisten Inventaris AI</p>
            <p className="ai-box-hint">
              Tulis catatan barang masuk atau stok baru, asisten akan menyiapkan
              isian form produk untuk Anda tinjau.
            </p>
            <div className="ai-composer">
              <textarea
                rows={3}
                placeholder="Misal: Beras Pandan Wangi 5kg harga 75000 stok 20 batas menipis 5"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleGenerateDraft();
                  }
                }}
                disabled={aiLoading}
              />
              <div className="ai-composer-footer">
                <span className="ai-composer-shortcut">
                  {aiLoading ? "Menyiapkan isian produk..." : ""}
                </span>
                <button
                  type="button"
                  className="ai-send-btn"
                  aria-label="Kirim ke Asisten Inventaris AI"
                  title="Kirim"
                  onClick={handleGenerateDraft}
                  disabled={aiLoading || aiPrompt.trim().length < 3}
                >
                  {aiLoading ? (
                    <svg
                      className="ai-spinner"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                  ) : (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 19V5" />
                      <path d="m5 12 7-7 7 7" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {aiDraftActive && (
          <div className="ai-notice" role="status">
            <span>
              Isian form telah disiapkan oleh Asisten Inventaris AI. Silakan
              tinjau atau sesuaikan kembali sebelum menekan{" "}
              <strong>Tambah Produk</strong>.
            </span>
            <button
              type="button"
              title="Tutup pemberitahuan"
              onClick={() => setAiDraftActive(false)}
            >
              &times;
            </button>
          </div>
        )}

        <form className="grid" onSubmit={handleSubmit}>
          <label>
            Nama
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            SKU
            <input
              required
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </label>
          <label>
            Kategori
            <select
              required
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Pilih kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Harga (Rp)
            <input
              type="number"
              min={0}
              value={form.price}
              onChange={(e) =>
                setForm({ ...form, price: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Stok
            <input
              type="number"
              min={0}
              value={form.stock}
              onChange={(e) =>
                setForm({ ...form, stock: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Batas stok menipis
            <input
              type="number"
              min={0}
              value={form.minStock}
              onChange={(e) =>
                setForm({ ...form, minStock: Number(e.target.value) })
              }
            />
          </label>
          <label className="full">
            Deskripsi
            <input
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
          <div className="full row">
            <button type="submit">
              {editingId ? "Simpan Perubahan" : "Tambah Produk"}
            </button>
            {editingId && (
              <button type="button" className="secondary" onClick={cancelEdit}>
                Batal
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <h2>Daftar Produk</h2>
        <div className="row filters">
          <input
            placeholder="Cari nama produk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
            />
            Stok menipis saja
          </label>
        </div>

        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>SKU</th>
              <th>Kategori</th>
              <th>Harga</th>
              <th>Stok</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.sku}</td>
                <td>{p.category.name}</td>
                <td>{rupiah.format(p.price)}</td>
                <td>
                  {p.stock}
                  {p.stock <= p.minStock && (
                    <span className="badge">Menipis</span>
                  )}
                </td>
                <td className="actions">
                  <button className="secondary" onClick={() => startEdit(p)}>
                    Edit
                  </button>
                  <button
                    className="danger"
                    onClick={() => handleDeleteProduct(p)}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <em>Tidak ada produk.</em>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    if (!getToken()) return null;
    const savedUser = getAuthUser();
    if (!savedUser) {
      clearAuth();
      return null;
    }
    return savedUser;
  });

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  function handleLogout() {
    clearAuth();
    setUser(null);
  }

  if (!user) {
    return <AuthPage onSuccess={setUser} />;
  }

  return <InventoryApp user={user} onLogout={handleLogout} />;
}

export default App;