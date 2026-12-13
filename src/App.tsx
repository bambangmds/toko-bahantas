import React, { useState, useEffect, useCallback } from 'react';
import { WifiOff, RefreshCw, Loader2 } from 'lucide-react';
import {
  ActiveTab,
  AuthSessionResponse,
  AuthUser,
  Product,
  Supplier,
  Customer,
  SaleTransaction,
  PurchaseTransaction,
  OperationalExpense,
  StockMutation,
  StoreSettings,
  MasterOptionItem,
  StoreInventoryItem,
} from './types';
import { clearLegacyDataCaches } from './services/storage';

import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { MasterBarangView } from './components/MasterBarangView';
import { MasterSatuanView } from './components/MasterSatuanView';
import { PembelianView } from './components/PembelianView';
import { PenjualanView } from './components/PenjualanView';
import { StokBarangView } from './components/StokBarangView';
import { InventarisView } from './components/InventarisView';
import { LaporanLabaRugiView } from './components/LaporanLabaRugiView';
import { MasterPelangganView } from './components/MasterPelangganView';
import { MasterSupplierView } from './components/MasterSupplierView';
import { PengeluaranView } from './components/PengeluaranView';
import { PengaturanView } from './components/PengaturanView';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { api, DbStatusResponse, NO_INTERNET_MESSAGE, setAuthToken, getAuthToken } from './services/api';

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tb_material_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [dbStatus, setDbStatus] = useState<DbStatusResponse | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(false);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  // Main Data States (100% live from MySQL VPS only — never populated from mock/cache)
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<SaleTransaction[]>([]);
  const [purchases, setPurchases] = useState<PurchaseTransaction[]>([]);
  const [expenses, setExpenses] = useState<OperationalExpense[]>([]);
  const [mutations, setMutations] = useState<StockMutation[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [productCategories, setProductCategories] = useState<MasterOptionItem[]>([]);
  const [productUnits, setProductUnits] = useState<MasterOptionItem[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<MasterOptionItem[]>([]);
  const [inventories, setInventories] = useState<StoreInventoryItem[]>([]);

  // Immediately clear all in-memory data so no stale/fallback data is ever shown when offline
  const clearAllData = useCallback(() => {
    setProducts([]);
    setSuppliers([]);
    setCustomers([]);
    setSales([]);
    setPurchases([]);
    setExpenses([]);
    setMutations([]);
    setStoreSettings(null);
    setProductCategories([]);
    setProductUnits([]);
    setExpenseCategories([]);
    setInventories([]);
  }, []);

  const markOffline = useCallback((statusOverride?: DbStatusResponse) => {
    clearAllData();
    setIsOffline(true);
    setDbStatus(
      statusOverride || {
        connected: false,
        host: 'MySQL Server',
        code: 'NO_INTERNET',
        error: NO_INTERNET_MESSAGE,
      }
    );
  }, [clearAllData]);

  // Load 100% directly from live MySQL VPS — zero fallback to mock/cache/other data
  const loadAllData = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      markOffline();
      setIsLoadingInitial(false);
      return false;
    }

    try {
      const status = await api.getDbStatus();

      if (!status.connected) {
        markOffline(status);
        return false;
      }

      const [
        remoteProducts,
        remoteCustomers,
        remoteSuppliers,
        remoteSales,
        remotePurchases,
        remoteExpenses,
        remoteMutations,
        remoteSettings,
        remoteProductCategories,
        remoteProductUnits,
        remoteExpenseCategories,
        remoteInventories,
      ] = await Promise.all([
        api.getProducts(),
        api.getCustomers(),
        api.getSuppliers(),
        api.getSales(),
        api.getPurchases(),
        api.getExpenses(),
        api.getMutations(),
        api.getStoreSettings(),
        api.getProductCategories(),
        api.getProductUnits(),
        api.getExpenseCategories(),
        api.getInventories(),
      ]);

      setProducts(Array.isArray(remoteProducts) ? remoteProducts : []);
      setCustomers(Array.isArray(remoteCustomers) ? remoteCustomers : []);
      setSuppliers(Array.isArray(remoteSuppliers) ? remoteSuppliers : []);
      setSales(Array.isArray(remoteSales) ? remoteSales : []);
      setPurchases(Array.isArray(remotePurchases) ? remotePurchases : []);
      setExpenses(Array.isArray(remoteExpenses) ? remoteExpenses : []);
      setMutations(Array.isArray(remoteMutations) ? remoteMutations : []);
      setStoreSettings(remoteSettings && typeof remoteSettings === 'object' ? remoteSettings : null);
      setProductCategories(Array.isArray(remoteProductCategories) ? remoteProductCategories : []);
      setProductUnits(Array.isArray(remoteProductUnits) ? remoteProductUnits : []);
      setExpenseCategories(Array.isArray(remoteExpenseCategories) ? remoteExpenseCategories : []);
      setInventories(Array.isArray(remoteInventories) ? remoteInventories : []);

      setDbStatus(status);
      setIsOffline(false);
      return true;
    } catch {
      if (getAuthToken()) {
        markOffline();
      }
      return false;
    } finally {
      setIsLoadingInitial(false);
    }
  }, [markOffline]);

  const handleRetryConnect = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    try {
      await loadAllData();
    } finally {
      setIsRetrying(false);
    }
  };

  const handleAuthSuccess = useCallback((session: AuthSessionResponse) => {
    setAuthToken(session.token);
    setSessionNotice(null);
    setCurrentUser(session.user);
    setActiveTab('dashboard');
    setIsLoadingInitial(true);
  }, []);

  const handleLogout = useCallback(async () => {
    await api.logout();
    clearAllData();
    setIsMobileSidebarOpen(false);
    setCurrentUser(null);
    setSessionNotice('Anda telah keluar dari sesi aplikasi.');
    setIsLoadingInitial(false);
  }, [clearAllData]);

  useEffect(() => {
    clearLegacyDataCaches();
  }, []);

  useEffect(() => {
    if (!currentUser) {
      return;
    }

    loadAllData();

    const handleDataChanged = () => {
      loadAllData();
    };

    const handleConnectionLost = () => {
      markOffline();
      setIsLoadingInitial(false);
    };

    const handleOnline = () => {
      loadAllData();
    };

    const handleAuthExpired = () => {
      clearAllData();
      setCurrentUser(null);
      setSessionNotice('Sesi login Anda telah berakhir. Silakan masuk kembali.');
      setIsLoadingInitial(false);
    };

    window.addEventListener('tb_material_data_changed', handleDataChanged);
    window.addEventListener('tb_material_connection_lost', handleConnectionLost);
    window.addEventListener('tb_material_auth_expired', handleAuthExpired);
    window.addEventListener('offline', handleConnectionLost);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('tb_material_data_changed', handleDataChanged);
      window.removeEventListener('tb_material_connection_lost', handleConnectionLost);
      window.removeEventListener('tb_material_auth_expired', handleAuthExpired);
      window.removeEventListener('offline', handleConnectionLost);
      window.removeEventListener('online', handleOnline);
    };
  }, [currentUser, loadAllData, markOffline, clearAllData]);

  // Sync dark mode class on <html>
  useEffect(() => {
    try {
      if (isDarkMode) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('tb_material_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('tb_material_theme', 'light');
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [isDarkMode]);

  const isConnected = !isOffline && Boolean(dbStatus?.connected);
  const lowStockCount = isConnected ? products.filter(p => p.stock <= p.minStock).length : 0;

  if (!currentUser) {
    return (
      <>
        <LoginView
          onAuthSuccess={handleAuthSuccess}
          sessionNotice={sessionNotice}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="h-screen w-screen max-h-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      
      {/* Top Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isDarkMode={isDarkMode}
        setIsDarkMode={setIsDarkMode}
        lowStockCount={lowStockCount}
        dbStatus={dbStatus}
        onRefreshData={loadAllData}
        storeSettings={storeSettings}
        currentUser={currentUser}
        onUserUpdated={setCurrentUser}
        onLogout={handleLogout}
        isMobileSidebarOpen={isMobileSidebarOpen}
        onToggleMobileSidebar={() => setIsMobileSidebarOpen((prev) => !prev)}
      />

      {/* Main Content Layout with Fixed Sidebar */}
      <div className="flex-1 flex overflow-hidden h-[calc(100vh-4rem)]">
        
        {/* Stationary Desktop Sidebar + Mobile Drawer */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          lowStockCount={lowStockCount}
          storeSettings={storeSettings}
          isConnected={isConnected}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        {/* Scrollable Main Content Viewport */}
        <main className="flex-1 overflow-y-auto px-4 md:px-6 lg:px-8 pt-2.5 md:pt-3 pb-6 max-w-7xl mx-auto w-full scroll-smooth">
          {isLoadingInitial ? (
            <div className="min-h-[70vh] flex items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-center p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg max-w-md w-full">
                <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Menghubungkan ke MySQL VPS...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Memuat data langsung dari database MySQL Anda.
                </p>
              </div>
            </div>
          ) : !isConnected ? (
            <div className="min-h-[70vh] flex items-center justify-center">
              <div className="flex flex-col items-center gap-4 text-center p-8 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 shadow-xl max-w-md w-full">
                <div className="w-16 h-16 rounded-2xl bg-rose-100 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <WifiOff className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                    {NO_INTERNET_MESSAGE}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Semua data dan operasi CRUD hanya bersumber dari database MySQL di VPS Anda. Pastikan koneksi internet aktif lalu coba kembali.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRetryConnect}
                  disabled={isRetrying}
                  className="mt-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-extrabold transition-all shadow-md active:scale-98 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
                  <span>{isRetrying ? 'Menghubungkan...' : 'Coba Lagi'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  products={products}
                  sales={sales}
                  purchases={purchases}
                  expenses={expenses}
                  setActiveTab={setActiveTab}
                />
              )}

              {activeTab === 'master-barang' && (
                <MasterBarangView
                  products={products}
                  suppliers={suppliers}
                  setProducts={setProducts}
                  productCategories={productCategories}
                  productUnits={productUnits}
                  setProductUnits={setProductUnits}
                  onManageUnits={() => setActiveTab('master-satuan')}
                />
              )}

              {activeTab === 'master-satuan' && (
                <MasterSatuanView
                  productUnits={productUnits}
                  setProductUnits={setProductUnits}
                  products={products}
                  setProducts={setProducts}
                />
              )}

              {activeTab === 'master-pelanggan' && (
                <MasterPelangganView
                  customers={customers}
                  setCustomers={setCustomers}
                  sales={sales}
                />
              )}

              {activeTab === 'master-supplier' && (
                <MasterSupplierView
                  suppliers={suppliers}
                  setSuppliers={setSuppliers}
                />
              )}

              {activeTab === 'pembelian' && (
                <PembelianView
                  purchases={purchases}
                  setPurchases={setPurchases}
                  products={products}
                  setProducts={setProducts}
                  suppliers={suppliers}
                  mutations={mutations}
                  setMutations={setMutations}
                  storeSettings={storeSettings}
                />
              )}

              {activeTab === 'penjualan' && (
                <PenjualanView
                  products={products}
                  setProducts={setProducts}
                  sales={sales}
                  setSales={setSales}
                  customers={customers}
                  setCustomers={setCustomers}
                  mutations={mutations}
                  setMutations={setMutations}
                  storeSettings={storeSettings}
                  productCategories={productCategories}
                />
              )}

              {activeTab === 'stok-barang' && (
                <StokBarangView
                  products={products}
                  setProducts={setProducts}
                  mutations={mutations}
                  setMutations={setMutations}
                  storeSettings={storeSettings}
                  onOpenInventaris={() => setActiveTab('inventaris')}
                />
              )}

              {activeTab === 'inventaris' && (
                <InventarisView
                  inventories={inventories}
                  setInventories={setInventories}
                  storeSettings={storeSettings}
                />
              )}

              {activeTab === 'pengeluaran' && (
                <PengeluaranView
                  expenses={expenses}
                  setExpenses={setExpenses}
                  expenseCategories={expenseCategories}
                />
              )}

              {activeTab === 'laporan' && (
                <LaporanLabaRugiView
                  sales={sales}
                  expenses={expenses}
                  setExpenses={setExpenses}
                  storeSettings={storeSettings}
                  expenseCategories={expenseCategories}
                />
              )}

              {activeTab === 'pengaturan' && (
                <PengaturanView
                  storeSettings={storeSettings}
                  setStoreSettings={setStoreSettings}
                  productCategories={productCategories}
                  setProductCategories={setProductCategories}
                  productUnits={productUnits}
                  setProductUnits={setProductUnits}
                  expenseCategories={expenseCategories}
                  setExpenseCategories={setExpenseCategories}
                  currentUser={currentUser}
                  onDataRestored={loadAllData}
                />
              )}
            </>
          )}
        </main>
      </div>

      <OfflineIndicator />
    </div>
  );
}
