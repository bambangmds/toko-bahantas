const LEGACY_STORAGE_KEYS = [
  'tb_material_products_v1',
  'tb_material_suppliers_v1',
  'tb_material_customers_v1',
  'tb_material_sales_v1',
  'tb_material_purchases_v1',
  'tb_material_expenses_v1',
  'tb_material_mutations_v1',
  'tb_material_use_cache',
];

// Clean up any legacy browser cache entries so 100% of data comes from MySQL
export const clearLegacyDataCaches = () => {
  try {
    LEGACY_STORAGE_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  } catch {
    // Ignore storage restrictions
  }
};

// Broadcast data changes so App.tsx re-syncs fresh state from MySQL
export const notifyDataChanged = () => {
  try {
    window.dispatchEvent(new Event('tb_material_data_changed'));
  } catch {
    // Ignore
  }
};

// Currency Formatter Helper (Rupiah)
export const formatRupiah = (amount: number): string => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
};
