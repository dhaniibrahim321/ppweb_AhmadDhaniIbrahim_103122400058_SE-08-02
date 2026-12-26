export interface ProductDraft {
  name: string;
  sku: string;
  description: string;
  price: number;
  stock: number;
  minStock: number;
  categoryId: string;
}

const DEFAULT_MIN_STOCK = 5;

function toTrimmedString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function toSku(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-_]/g, '')
    .slice(0, 30);
}

function toNonNegativeInt(
  value: unknown,
  fallback: number,
  max: number,
): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(num) || num < 0) {
    return fallback;
  }
  return Math.min(Math.round(num), max);
}

/**
 * Memvalidasi ulang setiap field hasil JSON dari model AI
 * dan memberikan nilai fallback yang aman bila formatnya tidak sesuai.
 */
export function normalizeProductDraft(
  raw: unknown,
  validCategoryIds: ReadonlySet<string>,
): ProductDraft {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const rawCategoryId =
    typeof obj.categoryId === 'string' ? obj.categoryId.trim() : '';

  return {
    name: toTrimmedString(obj.name, 100),
    sku: toSku(obj.sku),
    description: toTrimmedString(obj.description, 250),
    price: toNonNegativeInt(obj.price, 0, 1_000_000_000),
    stock: toNonNegativeInt(obj.stock, 0, 1_000_000),
    minStock: toNonNegativeInt(obj.minStock, DEFAULT_MIN_STOCK, 1_000_000),
    categoryId: validCategoryIds.has(rawCategoryId) ? rawCategoryId : '',
  };
}
