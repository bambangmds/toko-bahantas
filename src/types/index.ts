export type ProductCategory = string;

export type ProductUnit = string;

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  buyPrice: number; // HPP / Harga Beli per Unit
  sellPrice: number; // Harga Jual per Unit
  stock: number;
  minStock: number;
  supplierId: string;
  supplierName: string;
  location?: string; // Rack / Gudang
  description?: string;
  barcode?: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  contactPerson: string;
  notes?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  debtBalance: number; // Saldo Piutang
  isActive?: boolean; // Status Aktif / Nonaktif
}

export interface SaleItem {
  productId: string;
  productSku: string;
  productName: string;
  unit: ProductUnit;
  buyPrice: number; // For COGS calculation
  sellPrice: number;
  qty: number;
  discountPerUnit: number;
  subtotal: number;
}

export interface SaleTransaction {
  id: string;
  invoiceNo: string;
  date: string; // ISO date string YYYY-MM-DD
  customerName: string;
  customerId?: string;
  customerPhone?: string;
  items: SaleItem[];
  subtotal: number;
  discountTotal: number;
  tax: number;
  total: number;
  paidAmount: number;
  changeAmount: number;
  paymentMethod: 'Tunai' | 'QRIS' | 'Transfer Bank' | 'Tempo (Piutang)';
  paymentStatus: 'Lunas' | 'Piutang';
  dueDate?: string; // For tempo sales
  notes?: string;
  createdAt: string;
}

export interface PurchaseItem {
  productId: string;
  productSku: string;
  productName: string;
  unit: ProductUnit;
  buyPrice: number;
  qty: number;
  subtotal: number;
}

export type RefundSettlementStatus =
  | 'Menunggu Refund'
  | 'Refund Tunai/Transfer'
  | 'Deposit Supplier';

export interface PurchaseCancellationItem {
  productId: string;
  productSku?: string;
  productName: string;
  unit: ProductUnit;
  cancelledQty: number;
  buyPrice: number;
  refundSubtotal: number;
}

export interface PurchaseCancellationRecord {
  cancelledAt: string;
  type: 'Batal Semua' | 'Batal Sebagian';
  reason: string;
  originalTotal: number;
  cancelledShipping: number;
  refundAmount: number;
  settlement: RefundSettlementStatus;
  items: PurchaseCancellationItem[];
}

export type PurchasePaymentMethod =
  | 'Transfer Bank'
  | 'Tunai'
  | 'Giro / Cek'
  | 'Deposit Supplier';

export interface PurchasePaymentRecord {
  id: string;
  paidAt: string; // YYYY-MM-DD
  amount: number;
  method: PurchasePaymentMethod;
  referenceNo?: string;
  notes?: string;
  createdAt: string;
}

export interface PurchaseTransaction {
  id: string;
  purchaseNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  subtotal: number;
  shippingCost: number;
  total: number;
  paymentStatus: 'Lunas' | 'Utang';
  status: 'Selesai' | 'Proses' | 'Batal';
  dueDate?: string;
  paidAmount?: number;
  payments?: PurchasePaymentRecord[];
  notes?: string;
  cancellations?: PurchaseCancellationRecord[];
  createdAt: string;
}

export interface StockMutation {
  id: string;
  date: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  type: 'masuk' | 'keluar' | 'penyesuaian';
  qty: number; // positive number
  stockBefore: number;
  stockAfter: number;
  referenceNo: string; // Invoice No or Purchase No or Opname ID
  notes: string;
  createdAt: string;
}

export interface OperationalExpense {
  id: string;
  date: string;
  category: string;
  amount: number;
  description: string;
  createdAt: string;
}

export interface StoreSettings {
  id: string;
  storeName: string;
  shortName: string;
  tagline: string;
  sidebarSubtitle: string;
  address: string;
  phone: string;
  defaultInvoiceNotes: string;
  invoiceFooter: string;
  cashierSignatureName: string;
  updatedAt?: string;
}

export interface MasterOptionItem {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  usageCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type InventoryCondition =
  | 'Baik'
  | 'Rusak Ringan'
  | 'Rusak Berat'
  | 'Perbaikan'
  | 'Hilang / Afkir';

export interface StoreInventoryItem {
  id: string;
  code: string;
  name: string;
  category: string;
  brandModel?: string;
  serialNo?: string;
  qty: number;
  unit: string;
  conditionStatus: InventoryCondition;
  location: string;
  picName?: string;
  purchaseDate?: string;
  lastOpnameDate?: string;
  acquisitionPrice: number;
  sourceOpnameRef?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProfitLossSummary {
  periodLabel: string;
  totalRevenue: number; // Omzet Penjualan (Lunas + Piutang)
  totalCogs: number; // HPP (Harga Pokok Penjualan)
  grossProfit: number; // Laba Kotor = Revenue - COGS
  totalExpenses: number; // Total Operational Expenses
  netProfit: number; // Laba Bersih = Gross Profit - Expenses
  grossMarginPercent: number;
  netMarginPercent: number;
  totalSalesCount: number;
  totalPurchasesCount: number;
}

export type ActiveTab = 
  | 'dashboard'
  | 'master-barang'
  | 'master-satuan'
  | 'master-pelanggan'
  | 'master-supplier'
  | 'pembelian'
  | 'penjualan'
  | 'stok-barang'
  | 'inventaris'
  | 'pengeluaran'
  | 'laporan'
  | 'pengaturan';

export type UserRole = 'owner' | 'admin' | 'kasir' | 'gudang';

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface AuthStatusResponse {
  connected: boolean;
  tablesReady: boolean;
  hasUsers: boolean;
  userCount: number;
  storeName?: string;
  storeTagline?: string;
  error?: string;
}

export interface AuthSessionResponse {
  success: boolean;
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export type DatabaseTableGroup =
  | 'Master Data'
  | 'Transaksi'
  | 'Pengaturan'
  | 'Keamanan & Akun'
  | 'Lainnya';

export interface DatabaseTableInfo {
  name: string;
  label: string;
  group: DatabaseTableGroup;
  description: string;
  rowCount: number;
  columnCount: number;
  isAuthTable: boolean;
  isSessionTable: boolean;
  defaultBackup: boolean;
  defaultExport: boolean;
  exportableToExcel: boolean;
}

export interface DatabaseTablesResponse {
  database: string;
  canManageBackupRestore: boolean;
  tables: DatabaseTableInfo[];
}

export interface DatabaseBackupTableEntry {
  columns: string[];
  primaryKeys?: string[];
  rowCount: number;
  rows: Record<string, any>[];
}

export interface DatabaseBackupPayload {
  format: 'tb-mysql-backup-v1';
  version: number;
  database: string;
  exportedAt: string;
  exportedBy?: string;
  tableCount: number;
  totalRows: number;
  tables: Record<string, DatabaseBackupTableEntry>;
}

export interface DatabaseRestoreResult {
  success: boolean;
  mode: 'replace' | 'upsert';
  restoredAt: string;
  restoredTables: Array<{
    table: string;
    label: string;
    restoredRows: number;
  }>;
  skippedTables: Array<{
    table: string;
    reason: string;
  }>;
  totalRows: number;
}

export type MarketplaceChannel = 'TikTok Shop' | 'Shopee' | 'Tokopedia' | 'Lazada' | 'Umum';

export interface MarketplaceColumnMapping {
  channel: string;
  orderNo: string;
  date: string;
  status: string;
  sku: string;
  productName: string;
  qty: string;
  unitPrice: string;
  subtotal: string;
  discountPerUnit: string;
  buyerName: string;
  buyerPhone: string;
  notes: string;
}

export interface ParsedMarketplaceFileResponse {
  success: boolean;
  fileName: string;
  sheetName: string;
  detectedChannel: MarketplaceChannel;
  headers: string[];
  rows: Record<string, string>[];
  totalRows: number;
  truncated: boolean;
  suggestedMapping: MarketplaceColumnMapping;
}

export interface MarketplaceImportItemPayload {
  productId: string;
  qty: number;
  sellPrice?: number;
  discountPerUnit?: number;
}

export interface MarketplaceImportOrderPayload {
  channel: string;
  orderNo: string;
  invoiceNo: string;
  date: string;
  customerName: string;
  customerPhone?: string;
  notes?: string;
  items: MarketplaceImportItemPayload[];
}

export interface MarketplaceImportResult {
  success: boolean;
  importedCount: number;
  skippedDuplicates: Array<{ invoiceNo: string; orderNo: string }>;
  failedOrders: Array<{ invoiceNo: string; orderNo: string; reason: string }>;
  importedSales: SaleTransaction[];
}

