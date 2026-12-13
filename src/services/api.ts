import {
  Product,
  Supplier,
  Customer,
  SaleTransaction,
  PurchaseTransaction,
  OperationalExpense,
  StockMutation,
  StoreSettings,
  MasterOptionItem,
  AuthUser,
  AuthStatusResponse,
  AuthSessionResponse,
  DatabaseTablesResponse,
  DatabaseBackupPayload,
  DatabaseRestoreResult,
  ParsedMarketplaceFileResponse,
  MarketplaceImportOrderPayload,
  MarketplaceImportResult,
  StoreInventoryItem,
  InventoryCondition,
} from '../types';

export const NO_INTERNET_MESSAGE = 'Tidak Ada Sambungan Internet';

export class NoInternetError extends Error {
  code = 'NO_INTERNET' as const;
  constructor(message = NO_INTERNET_MESSAGE) {
    super(message);
    this.name = 'NoInternetError';
  }
}

export function isNoInternetError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof NoInternetError) return true;
  if (typeof err === 'object' && (err as any).code === 'NO_INTERNET') return true;
  const msg = typeof err === 'string' ? err : String((err as any)?.message || '');
  return (
    msg === NO_INTERNET_MESSAGE ||
    msg.includes(NO_INTERNET_MESSAGE) ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('Network request failed')
  );
}

function notifyConnectionLost() {
  try {
    window.dispatchEvent(new Event('tb_material_connection_lost'));
  } catch {
    // Ignore
  }
}

// Session token kept strictly in JS memory (never written to localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

function notifyAuthExpired() {
  memoryAuthToken = null;
  try {
    window.dispatchEvent(new Event('tb_material_auth_expired'));
  } catch {
    // Ignore
  }
}

function ensureOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    notifyConnectionLost();
    throw new NoInternetError();
  }
}

async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  options?: { skipAuthHeader?: boolean }
): Promise<Response> {
  ensureOnline();
  const headers = new Headers(init?.headers || {});
  if (!options?.skipAuthHeader && memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  try {
    return await fetch(input, { cache: 'no-store', ...init, headers });
  } catch {
    notifyConnectionLost();
    throw new NoInternetError();
  }
}

export interface DbStatusResponse {
  connected: boolean;
  host: string;
  database?: string;
  version?: string;
  code?: string;
  stats?: {
    sales: number;
    products: number;
    customers: number;
  };
  error?: string;
}

async function parseJsonResponse<T>(
  res: Response,
  fallbackError: string,
  options?: { ignoreUnauthorizedEvent?: boolean }
): Promise<T> {
  const rawText = await res.text();
  let data: any = null;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (
    res.status === 503 ||
    res.status === 502 ||
    res.status === 504 ||
    (data && typeof data === 'object' && (data.code === 'NO_INTERNET' || data.error === NO_INTERNET_MESSAGE))
  ) {
    // Only trigger offline state for genuine network connectivity errors, not missing-table 503 messages
    if (!data || data.code === 'NO_INTERNET' || data.error === NO_INTERNET_MESSAGE || res.status === 502 || res.status === 504) {
      notifyConnectionLost();
      throw new NoInternetError();
    }
  }

  if (res.status === 401 && !options?.ignoreUnauthorizedEvent) {
    notifyAuthExpired();
  }

  if (!res.ok) {
    const serverError =
      (data && typeof data === 'object' && data.error) ||
      (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 200) : '');
    throw new Error(serverError || `${fallbackError} (HTTP ${res.status})`);
  }

  if (data === null) {
    throw new Error(`${fallbackError}: respons server bukan JSON yang valid (HTTP ${res.status})`);
  }

  return data as T;
}

async function downloadFileFromResponse(
  res: Response,
  fallbackFilename: string,
  fallbackError: string
): Promise<{ filename: string; sizeBytes: number }> {
  if (res.status === 401) {
    notifyAuthExpired();
  }

  if (!res.ok) {
    const rawText = await res.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (
      res.status === 502 ||
      res.status === 504 ||
      (parsed && (parsed.code === 'NO_INTERNET' || parsed.error === NO_INTERNET_MESSAGE))
    ) {
      notifyConnectionLost();
      throw new NoInternetError();
    }

    throw new Error(
      (parsed && parsed.error) ||
        (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 200) : '') ||
        `${fallbackError} (HTTP ${res.status})`
    );
  }

  const blob = await res.blob();
  const customHeaderName =
    res.headers.get('X-Export-Filename') || res.headers.get('X-Backup-Filename');
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = (customHeaderName || match?.[1] || fallbackFilename).trim();

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { filename, sizeBytes: blob.size };
}

export const api = {
  // Check live connection to user's MySQL VPS
  async getDbStatus(): Promise<DbStatusResponse> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        connected: false,
        host: 'MySQL Server',
        code: 'NO_INTERNET',
        error: NO_INTERNET_MESSAGE,
      };
    }

    try {
      const res = await fetch('/api/db/status', { cache: 'no-store' });
      const rawText = await res.text();
      const data = rawText ? (() => { try { return JSON.parse(rawText); } catch { return null; } })() : null;
      if (!res.ok || !data || !data.connected) {
        const nonJsonError =
          !data && res.status
            ? `Backend API tidak merespons JSON (HTTP ${res.status}). Periksa Environment Variables & Function Logs di Vercel.`
            : NO_INTERNET_MESSAGE;
        return {
          connected: false,
          host: (data && data.host) || 'MySQL Server',
          code: (data && data.code) || (res.status >= 400 ? `HTTP_${res.status}` : 'NO_INTERNET'),
          error: (data && data.error) || nonJsonError,
        };
      }
      return data;
    } catch {
      return {
        connected: false,
        host: 'MySQL Server',
        code: 'NO_INTERNET',
        error: NO_INTERNET_MESSAGE,
      };
    }
  },

  // Authentication (Login, Register, Session)
  async getAuthStatus(): Promise<AuthStatusResponse> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        connected: false,
        tablesReady: false,
        hasUsers: false,
        userCount: 0,
        error: NO_INTERNET_MESSAGE,
      };
    }

    try {
      const res = await fetch('/api/auth/status', { cache: 'no-store' });
      const rawText = await res.text();
      const data = rawText ? (() => { try { return JSON.parse(rawText); } catch { return null; } })() : null;
      if (!res.ok || !data || !data.connected) {
        const nonJsonError =
          !data && res.status
            ? `Backend API tidak merespons JSON (HTTP ${res.status}). Periksa Environment Variables & Function Logs di Vercel.`
            : NO_INTERNET_MESSAGE;
        return {
          connected: false,
          tablesReady: false,
          hasUsers: false,
          userCount: 0,
          error: (data && data.error) || nonJsonError,
        };
      }
      return data as AuthStatusResponse;
    } catch {
      return {
        connected: false,
        tablesReady: false,
        hasUsers: false,
        userCount: 0,
        error: NO_INTERNET_MESSAGE,
      };
    }
  },

  async login(payload: { identifier: string; password: string }): Promise<AuthSessionResponse> {
    const res = await apiFetch(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      { skipAuthHeader: true }
    );
    const data = await parseJsonResponse<AuthSessionResponse>(
      res,
      'Gagal masuk ke sistem',
      { ignoreUnauthorizedEvent: true }
    );
    setAuthToken(data.token);
    return data;
  },

  async register(payload: {
    fullName: string;
    username: string;
    email: string;
    phone?: string;
    password: string;
    confirmPassword: string;
  }): Promise<AuthSessionResponse> {
    const res = await apiFetch(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      { skipAuthHeader: true }
    );
    const data = await parseJsonResponse<AuthSessionResponse>(
      res,
      'Gagal membuat akun baru',
      { ignoreUnauthorizedEvent: true }
    );
    setAuthToken(data.token);
    return data;
  },

  async getCurrentUser(): Promise<AuthUser> {
    const res = await apiFetch('/api/auth/me');
    const data = await parseJsonResponse<{ user: AuthUser }>(res, 'Gagal memverifikasi sesi login');
    return data.user;
  },

  async updateUserAvatar(avatarUrl: string | null): Promise<AuthUser> {
    const res = await apiFetch('/api/auth/avatar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatarUrl }),
    });
    const data = await parseJsonResponse<{ user: AuthUser }>(res, 'Gagal menyimpan foto profil');
    return data.user;
  },

  async logout(): Promise<void> {
    try {
      if (memoryAuthToken) {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // Clear client session regardless of network failure on logout
    } finally {
      setAuthToken(null);
    }
  },

  // Products
  async getProducts(): Promise<Product[]> {
    const res = await apiFetch('/api/products', { cache: 'no-store' });
    return await parseJsonResponse<Product[]>(res, 'Gagal mengambil data produk dari MySQL');
  },

  async saveProduct(product: Product): Promise<Product> {
    const res = await apiFetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(product),
    });
    const data = await parseJsonResponse<{ product: Product }>(
      res,
      'Gagal menyimpan material ke tabel products MySQL'
    );
    return data.product;
  },

  async deleteProduct(id: string): Promise<void> {
    const res = await apiFetch(`/api/products/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal menghapus material dari tabel products MySQL');
  },

  // Customers
  async getCustomers(): Promise<Customer[]> {
    const res = await apiFetch('/api/customers', { cache: 'no-store' });
    return await parseJsonResponse<Customer[]>(res, 'Gagal mengambil data pelanggan dari MySQL');
  },

  async createCustomer(customer: Customer): Promise<Customer> {
    const res = await apiFetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customer),
    });
    const data = await parseJsonResponse<{ customer: Customer }>(res, 'Gagal menyimpan pelanggan ke MySQL');
    return data.customer;
  },

  async saveCustomer(customer: Customer): Promise<Customer> {
    const res = await apiFetch(`/api/customers/${encodeURIComponent(customer.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(customer),
    });
    const data = await parseJsonResponse<{ customer: Customer }>(
      res,
      'Gagal memperbarui data pelanggan di MySQL'
    );
    return data.customer;
  },

  async setCustomerStatus(id: string, isActive: boolean): Promise<{ success: boolean; isActive: boolean }> {
    const res = await apiFetch(`/api/customers/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    });
    return await parseJsonResponse<{ success: boolean; isActive: boolean }>(
      res,
      isActive ? 'Gagal mengaktifkan kembali pelanggan di MySQL' : 'Gagal menonaktifkan pelanggan di MySQL'
    );
  },

  async deleteCustomer(id: string): Promise<void> {
    const res = await apiFetch(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal menghapus pelanggan dari MySQL');
  },

  // Suppliers
  async getSuppliers(): Promise<Supplier[]> {
    const res = await apiFetch('/api/suppliers');
    return await parseJsonResponse<Supplier[]>(res, 'Gagal mengambil data supplier dari MySQL');
  },

  async createSupplier(supplier: Supplier): Promise<Supplier> {
    const res = await apiFetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(supplier),
    });
    const data = await parseJsonResponse<{ supplier: Supplier }>(res, 'Gagal menyimpan supplier ke MySQL');
    return data.supplier;
  },

  async saveSupplier(supplier: Supplier): Promise<Supplier> {
    const res = await apiFetch(`/api/suppliers/${supplier.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(supplier),
    });
    const data = await parseJsonResponse<{ supplier: Supplier }>(
      res,
      'Gagal memperbarui data supplier di MySQL'
    );
    return data.supplier;
  },

  async deleteSupplier(id: string): Promise<void> {
    const res = await apiFetch(`/api/suppliers/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal menghapus supplier dari MySQL');
  },

  // Sales Transactions (Primary Feature)
  async getSales(): Promise<SaleTransaction[]> {
    const res = await apiFetch('/api/sales');
    return await parseJsonResponse<SaleTransaction[]>(res, 'Gagal mengambil data penjualan dari MySQL');
  },

  async createSale(sale: SaleTransaction): Promise<{ success: boolean; sale: SaleTransaction }> {
    const res = await apiFetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sale),
    });
    return await parseJsonResponse<{ success: boolean; sale: SaleTransaction }>(
      res,
      'Gagal menyimpan transaksi ke MySQL'
    );
  },

  async deleteSale(id: string): Promise<void> {
    const res = await apiFetch(`/api/sales/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal membatalkan/menghapus transaksi penjualan dari MySQL');
  },

  async markPiutangLunas(saleId: string): Promise<void> {
    const res = await apiFetch(`/api/sales/${saleId}/lunas`, {
      method: 'PATCH',
    });
    await parseJsonResponse(res, 'Gagal mengubah status piutang');
  },

  async downloadMarketplaceTemplate(
    format: 'xlsx' | 'csv' = 'xlsx'
  ): Promise<{ filename: string; sizeBytes: number }> {
    const res = await apiFetch(`/api/sales/marketplace-template?format=${format}`);
    return await downloadFileFromResponse(
      res,
      `template_import_order_marketplace.${format}`,
      'Gagal mengunduh template import order marketplace'
    );
  },

  async parseMarketplaceFile(
    fileName: string,
    fileBase64: string
  ): Promise<ParsedMarketplaceFileResponse> {
    const res = await apiFetch('/api/sales/parse-marketplace-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, fileBase64 }),
    });
    return await parseJsonResponse<ParsedMarketplaceFileResponse>(
      res,
      'Gagal membaca file CSV/Excel order marketplace'
    );
  },

  async importMarketplaceOrders(payload: {
    orders: MarketplaceImportOrderPayload[];
    allowInsufficientStock: boolean;
  }): Promise<MarketplaceImportResult> {
    const res = await apiFetch('/api/sales/import-marketplace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse<MarketplaceImportResult>(
      res,
      'Gagal mengimpor order marketplace ke MySQL'
    );
  },

  // Purchases
  async getPurchases(): Promise<PurchaseTransaction[]> {
    const res = await apiFetch('/api/purchases');
    return await parseJsonResponse<PurchaseTransaction[]>(res, 'Gagal mengambil data pembelian dari MySQL');
  },

  async createPurchase(purchase: PurchaseTransaction): Promise<PurchaseTransaction> {
    const res = await apiFetch('/api/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(purchase),
    });
    const data = await parseJsonResponse<{ purchase: PurchaseTransaction }>(
      res,
      'Gagal menyimpan pembelian ke MySQL'
    );
    return data.purchase;
  },

  async cancelPurchase(
    id: string,
    payload: {
      mode: 'full' | 'partial';
      itemsToCancel: Array<{ productId: string; cancelQty: number }>;
      cancelShippingAmount?: number;
      reason: string;
      settlement: 'Menunggu Refund' | 'Refund Tunai/Transfer' | 'Deposit Supplier';
    }
  ): Promise<PurchaseTransaction> {
    const res = await apiFetch(`/api/purchases/${id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ purchase: PurchaseTransaction }>(
      res,
      'Gagal memproses pembatalan pembelian di MySQL'
    );
    return data.purchase;
  },

  async updatePurchaseRefundSettlement(
    id: string,
    index: number,
    settlement: 'Menunggu Refund' | 'Refund Tunai/Transfer' | 'Deposit Supplier'
  ): Promise<void> {
    const res = await apiFetch(`/api/purchases/${id}/refund-settlement`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index, settlement }),
    });
    await parseJsonResponse(res, 'Gagal memperbarui status refund supplier');
  },

  async payPurchaseDebt(
    id: string,
    payload: {
      amount: number;
      paidAt: string;
      method: 'Transfer Bank' | 'Tunai' | 'Giro / Cek' | 'Deposit Supplier';
      referenceNo?: string;
      notes?: string;
    }
  ): Promise<{ purchase: PurchaseTransaction; isFullyPaid: boolean }> {
    const res = await apiFetch(`/api/purchases/${id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse<{ purchase: PurchaseTransaction; isFullyPaid: boolean }>(
      res,
      'Gagal mencatat pembayaran hutang pembelian di MySQL'
    );
  },

  async deletePurchasePayment(id: string, paymentId: string): Promise<PurchaseTransaction> {
    const res = await apiFetch(`/api/purchases/${id}/payments/${paymentId}`, {
      method: 'DELETE',
    });
    const data = await parseJsonResponse<{ purchase: PurchaseTransaction }>(
      res,
      'Gagal membatalkan riwayat pembayaran hutang di MySQL'
    );
    return data.purchase;
  },

  async deletePurchase(id: string): Promise<void> {
    const res = await apiFetch(`/api/purchases/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal membatalkan/menghapus transaksi pembelian dari MySQL');
  },

  // Operational Expenses
  async getExpenses(): Promise<OperationalExpense[]> {
    const res = await apiFetch('/api/expenses');
    return await parseJsonResponse<OperationalExpense[]>(res, 'Gagal mengambil data pengeluaran dari MySQL');
  },

  async createExpense(expense: OperationalExpense): Promise<OperationalExpense> {
    const res = await apiFetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expense),
    });
    const data = await parseJsonResponse<{ expense: OperationalExpense }>(
      res,
      'Gagal menyimpan pengeluaran ke MySQL'
    );
    return data.expense;
  },

  async saveExpense(expense: OperationalExpense): Promise<OperationalExpense> {
    const res = await apiFetch(`/api/expenses/${expense.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expense),
    });
    const data = await parseJsonResponse<{ expense: OperationalExpense }>(
      res,
      'Gagal memperbarui data pengeluaran di MySQL'
    );
    return data.expense;
  },

  async deleteExpense(id: string): Promise<void> {
    const res = await apiFetch(`/api/expenses/${id}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal menghapus pengeluaran dari MySQL');
  },

  // Stock Mutations & Stock Opname
  async getMutations(): Promise<StockMutation[]> {
    const res = await apiFetch('/api/mutations');
    return await parseJsonResponse<StockMutation[]>(res, 'Gagal mengambil data mutasi stok dari MySQL');
  },

  async submitStockOpname(payload: {
    productId: string;
    physicalStock: number;
    reason: string;
    notes?: string;
  }): Promise<{
    success: boolean;
    unchanged: boolean;
    productId: string;
    stockBefore: number;
    stockAfter: number;
    mutation: StockMutation | null;
  }> {
    const res = await apiFetch('/api/stock-opname', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse(res, 'Gagal menyimpan hasil Stock Opname ke MySQL');
  },

  async submitBatchStockOpname(payload: {
    date: string;
    referenceNo?: string;
    reason: string;
    notes?: string;
    items: Array<{
      productId: string;
      physicalStock: number;
      itemNotes?: string;
    }>;
  }): Promise<{
    success: boolean;
    referenceNo: string;
    date: string;
    reason: string;
    notes: string;
    updatedCount: number;
    unchangedCount: number;
    updatedProducts: Array<{
      productId: string;
      productName: string;
      unit: string;
      stockBefore: number;
      stockAfter: number;
      diff: number;
      buyPrice: number;
      diffValue: number;
    }>;
    mutations: StockMutation[];
  }> {
    const res = await apiFetch('/api/stock-opname/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse(res, 'Gagal menyimpan Stock Opname Massal ke MySQL');
  },

  // Store Settings (store_settings)
  async getStoreSettings(): Promise<StoreSettings> {
    const res = await apiFetch('/api/settings');
    return await parseJsonResponse<StoreSettings>(res, 'Gagal mengambil pengaturan toko dari MySQL');
  },

  async saveStoreSettings(settings: StoreSettings): Promise<StoreSettings> {
    const res = await apiFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await parseJsonResponse<{ settings: StoreSettings }>(
      res,
      'Gagal menyimpan pengaturan toko ke MySQL'
    );
    return data.settings;
  },

  // Product Categories (product_categories)
  async getProductCategories(): Promise<MasterOptionItem[]> {
    const res = await apiFetch('/api/product-categories');
    return await parseJsonResponse<MasterOptionItem[]>(res, 'Gagal mengambil kategori barang dari MySQL');
  },

  async createProductCategory(payload: Partial<MasterOptionItem>): Promise<MasterOptionItem> {
    const res = await apiFetch('/api/product-categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal menambah kategori barang ke MySQL');
    return data.item;
  },

  async updateProductCategory(item: MasterOptionItem): Promise<MasterOptionItem> {
    const res = await apiFetch(`/api/product-categories/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal memperbarui kategori barang di MySQL');
    return data.item;
  },

  async deleteProductCategory(id: string): Promise<void> {
    const res = await apiFetch(`/api/product-categories/${id}`, { method: 'DELETE' });
    await parseJsonResponse(res, 'Gagal menghapus kategori barang dari MySQL');
  },

  // Product Units (product_units)
  async getProductUnits(): Promise<MasterOptionItem[]> {
    const res = await apiFetch('/api/product-units');
    return await parseJsonResponse<MasterOptionItem[]>(res, 'Gagal mengambil satuan barang dari MySQL');
  },

  async createProductUnit(payload: Partial<MasterOptionItem>): Promise<MasterOptionItem> {
    const res = await apiFetch('/api/product-units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal menambah satuan barang ke MySQL');
    return data.item;
  },

  async updateProductUnit(item: MasterOptionItem): Promise<MasterOptionItem> {
    const res = await apiFetch(`/api/product-units/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal memperbarui satuan barang di MySQL');
    return data.item;
  },

  async deleteProductUnit(id: string): Promise<void> {
    const res = await apiFetch(`/api/product-units/${id}`, { method: 'DELETE' });
    await parseJsonResponse(res, 'Gagal menghapus satuan barang dari MySQL');
  },

  // Expense Categories (expense_categories)
  async getExpenseCategories(): Promise<MasterOptionItem[]> {
    const res = await apiFetch('/api/expense-categories');
    return await parseJsonResponse<MasterOptionItem[]>(res, 'Gagal mengambil kategori pengeluaran dari MySQL');
  },

  async createExpenseCategory(payload: Partial<MasterOptionItem>): Promise<MasterOptionItem> {
    const res = await apiFetch('/api/expense-categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal menambah kategori pengeluaran ke MySQL');
    return data.item;
  },

  async updateExpenseCategory(item: MasterOptionItem): Promise<MasterOptionItem> {
    const res = await apiFetch(`/api/expense-categories/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse<{ item: MasterOptionItem }>(res, 'Gagal memperbarui kategori pengeluaran di MySQL');
    return data.item;
  },

  async deleteExpenseCategory(id: string): Promise<void> {
    const res = await apiFetch(`/api/expense-categories/${id}`, { method: 'DELETE' });
    await parseJsonResponse(res, 'Gagal menghapus kategori pengeluaran dari MySQL');
  },

  // Store Inventories (inventories)
  async getInventories(): Promise<StoreInventoryItem[]> {
    const res = await apiFetch('/api/inventories', { cache: 'no-store' });
    return await parseJsonResponse<StoreInventoryItem[]>(
      res,
      'Gagal mengambil data inventaris toko dari MySQL'
    );
  },

  async createInventory(item: Partial<StoreInventoryItem>): Promise<StoreInventoryItem> {
    const res = await apiFetch('/api/inventories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse<{ item: StoreInventoryItem }>(
      res,
      'Gagal mencatat inventaris ke database MySQL'
    );
    return data.item;
  },

  async createInventoriesBatch(payload: {
    defaultOpnameDate?: string;
    defaultSourceRef?: string;
    items: Array<Partial<StoreInventoryItem>>;
  }): Promise<{ success: boolean; count: number; items: StoreInventoryItem[] }> {
    const res = await apiFetch('/api/inventories/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse<{
      success: boolean;
      count: number;
      items: StoreInventoryItem[];
    }>(res, 'Gagal menyimpan daftar inventaris sekaligus ke MySQL');
  },

  async updateInventory(item: StoreInventoryItem): Promise<StoreInventoryItem> {
    const res = await apiFetch(`/api/inventories/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    });
    const data = await parseJsonResponse<{ item: StoreInventoryItem }>(
      res,
      'Gagal memperbarui data inventaris di MySQL'
    );
    return data.item;
  },

  async checkInventoryOpname(
    id: string,
    payload: {
      qty: number;
      conditionStatus: InventoryCondition;
      location: string;
      lastOpnameDate: string;
      sourceOpnameRef?: string;
      notes?: string;
    }
  ): Promise<StoreInventoryItem> {
    const res = await apiFetch(`/api/inventories/${encodeURIComponent(id)}/opname-check`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonResponse<{ item: StoreInventoryItem }>(
      res,
      'Gagal menyimpan hasil pengecekan kondisi inventaris'
    );
    return data.item;
  },

  async deleteInventory(id: string): Promise<void> {
    const res = await apiFetch(`/api/inventories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await parseJsonResponse(res, 'Gagal menghapus data inventaris dari MySQL');
  },

  // Database Backup, Restore & Excel Export
  async getDatabaseTables(): Promise<DatabaseTablesResponse> {
    const res = await apiFetch('/api/database/tables', { cache: 'no-store' });
    return await parseJsonResponse<DatabaseTablesResponse>(
      res,
      'Gagal mengambil daftar tabel database MySQL'
    );
  },

  async downloadDatabaseBackup(
    tables: string[],
    format: 'json' | 'sql' = 'json'
  ): Promise<{ filename: string; sizeBytes: number }> {
    const res = await apiFetch('/api/database/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tables, format }),
    });
    const fallbackName = `backup-mysql.${format}`;
    return await downloadFileFromResponse(
      res,
      fallbackName,
      'Gagal mengunduh file backup database MySQL'
    );
  },

  async restoreDatabaseBackup(payload: {
    backup: DatabaseBackupPayload;
    selectedTables: string[];
    mode: 'replace' | 'upsert';
  }): Promise<DatabaseRestoreResult> {
    const res = await apiFetch('/api/database/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse<DatabaseRestoreResult>(
      res,
      'Gagal memulihkan data backup ke database MySQL'
    );
  },

  async exportTablesToExcel(tables: string[]): Promise<{ filename: string; sizeBytes: number }> {
    const res = await apiFetch('/api/database/export-excel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tables }),
    });
    return await downloadFileFromResponse(
      res,
      'ekspor-database-mysql.xlsx',
      'Gagal mengekspor tabel ke file Excel (.xlsx)'
    );
  },
};
