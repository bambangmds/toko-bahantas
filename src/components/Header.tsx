import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Sun, 
  Moon, 
  ShoppingCart, 
  AlertTriangle,
  Store,
  RefreshCw,
  CheckCircle2,
  LogOut,
  Menu,
  X,
  Camera,
  Upload,
  Trash2,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { ActiveTab, AuthUser, StoreSettings } from '../types';
import { api, DbStatusResponse } from '../services/api';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isDarkMode: boolean;
  setIsDarkMode: (val: boolean) => void;
  lowStockCount: number;
  dbStatus?: DbStatusResponse | null;
  onRefreshData?: () => Promise<boolean> | boolean | void;
  storeSettings?: StoreSettings | null;
  currentUser?: AuthUser | null;
  onUserUpdated?: (user: AuthUser) => void;
  onLogout?: () => void;
  isMobileSidebarOpen?: boolean;
  onToggleMobileSidebar?: () => void;
}

function getUserInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function compressAvatarImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }
        // Center-crop to square
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  isDarkMode,
  setIsDarkMode,
  lowStockCount,
  dbStatus,
  onRefreshData,
  storeSettings,
  currentUser,
  onUserUpdated,
  onLogout,
  isMobileSidebarOpen = false,
  onToggleMobileSidebar,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshSuccess, setRefreshSuccess] = useState(false);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [hasAvatarChanged, setHasAvatarChanged] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openAvatarModal = () => {
    setPendingAvatar(currentUser?.avatarUrl || null);
    setHasAvatarChanged(false);
    setAvatarError('');
    setIsAvatarModalOpen(true);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setAvatarError('Ukuran file maksimal 10 MB.');
      return;
    }
    setAvatarError('');
    try {
      const compressed = await compressAvatarImage(file);
      setPendingAvatar(compressed);
      setHasAvatarChanged(true);
    } catch (err: any) {
      setAvatarError(err?.message || 'Gagal memproses gambar.');
    }
  };

  const handleSaveAvatar = async () => {
    if (!currentUser || isSavingAvatar) return;
    setIsSavingAvatar(true);
    setAvatarError('');
    try {
      const updatedUser = await api.updateUserAvatar(pendingAvatar);
      onUserUpdated?.(updatedUser);
      setIsAvatarModalOpen(false);
      setHasAvatarChanged(false);
    } catch (err: any) {
      setAvatarError(err?.message || 'Gagal menyimpan foto profil.');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!currentUser || isSavingAvatar) return;
    setIsSavingAvatar(true);
    setAvatarError('');
    try {
      const updatedUser = await api.updateUserAvatar(null);
      onUserUpdated?.(updatedUser);
      setPendingAvatar(null);
      setHasAvatarChanged(false);
      setIsAvatarModalOpen(false);
    } catch (err: any) {
      setAvatarError(err?.message || 'Gagal menghapus foto profil.');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const roleLabelMap: Record<string, string> = {
    owner: 'Owner',
    admin: 'Admin',
    kasir: 'Kasir',
    gudang: 'Gudang',
  };

  const handleRefresh = async () => {
    if (!onRefreshData || isRefreshing) return;
    setIsRefreshing(true);
    try {
      const ok = await onRefreshData();
      if (ok !== false) {
        setRefreshSuccess(true);
        setTimeout(() => setRefreshSuccess(false), 2500);
      } else {
        setRefreshSuccess(false);
      }
    } catch (e) {
      console.error('Refresh error:', e);
      setRefreshSuccess(false);
    } finally {
      setIsRefreshing(false);
    }
  };

  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard': return 'Dashboard & Ringkasan Toko';
      case 'master-barang': return 'Katalog Master Barang & HPP';
      case 'master-satuan': return 'Master Satuan Produk (Unit)';
      case 'pembelian': return 'Order Pembelian Supplier (Kulakan)';
      case 'penjualan': return 'Kasir POS & Riwayat Nota Bahan Tas';
      case 'stok-barang': return 'Kontrol Stok & Kartu Mutasi';
      case 'inventaris': return 'Pencatatan Inventaris & Aset Toko';
      case 'laporan': return 'Laporan Keuangan Laba Rugi';
      case 'pengaturan': return 'Pengaturan Toko & Referensi MySQL';
      default: return 'Toko Bahan Tas';
    }
  };

  const isConnected = Boolean(dbStatus?.connected);
  const storeName = storeSettings?.storeName || (isConnected ? 'Toko Bahan Tas' : 'Tidak Ada Sambungan Internet');
  const storeAddress =
    storeSettings?.address ||
    (isConnected ? 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455' : '');
  const storePhone = storeSettings?.phone || '';
  const storeTooltip = [storeName, storeAddress, storePhone ? `WA: ${storePhone}` : ''].filter(Boolean).join(' • ');

  return (
    <header className="sticky top-0 z-30 h-16 bg-slate-200/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-300 dark:border-slate-800 px-4 md:px-6 flex items-center justify-between gap-4 transition-colors shrink-0">
      
      {/* Zone 1: Mobile Menu Trigger + Wordmark & Store Name */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            aria-label={isMobileSidebarOpen ? 'Tutup menu' : 'Buka menu navigasi'}
            aria-expanded={isMobileSidebarOpen}
            className="md:hidden p-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            {isMobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        )}
        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-600 text-white flex items-center justify-center font-bold shadow-md shadow-amber-500/20 shrink-0">
          <Store className="w-5 h-5" />
        </div>
        <div 
          className="flex flex-col cursor-default min-w-0"
          title={storeTooltip}
        >
          <a href="#" className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate uppercase">
            {storeName}
          </a>
          <div className="flex items-center gap-2 -mt-0.5 min-w-0">
            <span className="text-[11px] sm:text-xs text-amber-800 dark:text-amber-300 font-mono font-bold truncate">
              {getTabTitle()}
            </span>
            {(storeAddress || storePhone) && (
              <span className="hidden xl:inline-block text-[11px] text-slate-700 dark:text-slate-200 font-semibold truncate max-w-sm">
                {[storeAddress, storePhone ? `WA: ${storePhone}` : ''].filter(Boolean).map(s => `• ${s}`).join(' ')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Zone 2: Navigation Status & Quick Actions */}
      <div className="hidden lg:flex items-center gap-3 text-xs font-medium">

        {isConnected && lowStockCount > 0 && (
          <button 
            onClick={() => setActiveTab('stok-barang')}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/60 dark:border-amber-800/60 transition-all hover:bg-amber-100"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 animate-bounce" />
            <span className="font-bold">{lowStockCount} stok menipis</span>
          </button>
        )}
      </div>

      {/* Zone 3: Single Primary Action & Controls */}
      <div className="flex items-center gap-2 shrink-0">
        <PWAInstallButton variant="header" />
        {onRefreshData && (
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Segarkan data dari database MySQL VPS"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all shadow-xs active:scale-95 disabled:opacity-60"
          >
            {refreshSuccess ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span className="hidden sm:inline text-emerald-600 dark:text-emerald-400">Tersinkron!</span>
              </>
            ) : (
              <>
                <RefreshCw className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isRefreshing ? 'animate-spin text-blue-500' : ''}`} />
                <span className="hidden sm:inline">{isRefreshing ? 'Menyinkron...' : 'Segarkan Data'}</span>
              </>
            )}
          </button>
        )}

        <button
          onClick={() => setActiveTab('penjualan')}
          className="flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-500 rounded-xl shadow-md shadow-blue-600/30 transition-all whitespace-nowrap active:scale-98 border border-blue-400/40"
        >
          <ShoppingCart className="w-4 h-4" />
          <span className="hidden sm:inline">Kasir POS</span>
        </button>

        <button
          onClick={() => setIsDarkMode(!isDarkMode)}
          title="Ganti Tema (Terang/Gelap)"
          className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
        >
          {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
        </button>

        {currentUser && (
          <div className="flex items-center gap-2.5 pl-2 ml-1 border-l border-slate-300 dark:border-slate-700">
            {/* Uploadable User Avatar Photo next to User Label */}
            <button
              type="button"
              onClick={openAvatarModal}
              title="Klik untuk ganti / upload foto profil"
              aria-label="Ganti foto profil"
              className="group relative w-9 h-9 rounded-full overflow-hidden border-2 border-amber-500/70 dark:border-amber-400/70 bg-gradient-to-tr from-slate-800 to-slate-700 text-amber-300 flex items-center justify-center shrink-0 shadow-xs hover:ring-2 hover:ring-amber-400/50 transition-all cursor-pointer"
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-extrabold tracking-tight">
                  {getUserInitials(currentUser.fullName)}
                </span>
              )}
              <span className="absolute inset-0 bg-slate-950/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Camera className="w-3.5 h-3.5 text-white" />
              </span>
            </button>

            <button
              type="button"
              onClick={openAvatarModal}
              title="Klik untuk ganti / upload foto profil"
              className="hidden md:flex flex-col items-start leading-tight max-w-[140px] text-left cursor-pointer group"
            >
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 truncate max-w-full transition-colors">
                {currentUser.fullName}
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate max-w-full">
                {roleLabelMap[currentUser.role] || currentUser.role} · @{currentUser.username}
              </span>
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Keluar dari akun"
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-300 border border-slate-300 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Modal Upload / Ganti Foto Profil User */}
      {isAvatarModalOpen &&
        currentUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
            onClick={() => !isSavingAvatar && setIsAvatarModalOpen(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Foto Profil Pengguna
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {currentUser.fullName} · @{currentUser.username}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSavingAvatar}
                  onClick={() => setIsAvatarModalOpen(false)}
                  aria-label="Tutup modal foto profil"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Preview Avatar */}
              <div className="flex flex-col items-center gap-3 py-1">
                <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-amber-500/40 bg-gradient-to-tr from-slate-800 to-slate-700 text-amber-300 flex items-center justify-center shadow-lg">
                  {pendingAvatar ? (
                    <img
                      src={pendingAvatar}
                      alt={currentUser.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl font-extrabold">
                      {getUserInitials(currentUser.fullName)}
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{pendingAvatar ? 'Ganti Foto' : 'Upload Foto'}</span>
                  </button>

                  {(currentUser.avatarUrl || pendingAvatar) && (
                    <button
                      type="button"
                      disabled={isSavingAvatar}
                      onClick={() => {
                        if (currentUser.avatarUrl) {
                          handleRemoveAvatar();
                        } else {
                          setPendingAvatar(null);
                          setHasAvatarChanged(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  Format JPG, PNG, atau WebP. Foto otomatis dipotong persegi &amp; disimpan ke MySQL.
                </p>
              </div>

              {avatarError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{avatarError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSavingAvatar}
                  onClick={() => setIsAvatarModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSavingAvatar || !hasAvatarChanged}
                  onClick={handleSaveAvatar}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSavingAvatar ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Foto</span>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};
