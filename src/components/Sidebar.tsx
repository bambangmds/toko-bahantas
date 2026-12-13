import React from 'react';
import { 
  LayoutDashboard, 
  Package, 
  Truck, 
  ShoppingCart, 
  Boxes, 
  TrendingUp, 
  ShieldCheck,
  ShoppingBag,
  ChevronRight,
  Zap,
  MapPin,
  Phone,
  Users,
  Contact2,
  Wallet,
  Settings,
  X,
  Ruler,
  Archive
} from 'lucide-react';
import { ActiveTab, StoreSettings } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  lowStockCount: number;
  storeSettings?: StoreSettings | null;
  isConnected?: boolean;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface MenuItemConfig {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: number | string | null;
  // Unique color styling for each menu item
  colorName: string;
  activeBorder: string;
  hoverBorder: string;
  activeGlow: string;
  activeBg: string;
  activeTextColor: string;
  inactiveIcon: string;
  activeIcon: string;
  hoverBg: string;
  hoverTextColor: string;
  chevronActive: string;
  chevronHover: string;
  badgeStyle: string;
  dotColor: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  lowStockCount,
  storeSettings,
  isConnected = true,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  React.useEffect(() => {
    if (!isMobileOpen || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    onCloseMobile?.();
  };
  const menuItems: MenuItemConfig[] = [
    {
      id: 'dashboard',
      label: 'Dashboard Toko',
      icon: LayoutDashboard,
      badge: null,
      colorName: 'Emerald (Hijau)',
      activeBorder: 'border-l-4 border-emerald-300',
      hoverBorder: 'hover:border-l-4 hover:border-emerald-400',
      activeGlow: 'shadow-[0_0_25px_rgba(16,185,129,0.45),inset_0_0_15px_rgba(16,185,129,0.15)]',
      activeBg: 'bg-gradient-to-r from-emerald-500/25 via-emerald-500/10 to-transparent',
      activeTextColor: 'text-emerald-200',
      inactiveIcon: 'bg-emerald-950/60 text-emerald-400 border-emerald-800/70 shadow-[0_0_10px_rgba(16,185,129,0.2)]',
      activeIcon: 'bg-emerald-500/35 text-emerald-200 border-emerald-400/80 shadow-[0_0_18px_rgba(16,185,129,0.7)]',
      hoverBg: 'hover:bg-emerald-950/30',
      hoverTextColor: 'group-hover:text-emerald-300',
      chevronActive: 'text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.9)]',
      chevronHover: 'group-hover:text-emerald-400',
      badgeStyle: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 shadow-[0_0_10px_rgba(16,185,129,0.5)]',
      dotColor: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
    },
    {
      id: 'penjualan',
      label: 'Penjualan (Kasir POS)',
      icon: ShoppingCart,
      badge: null,
      colorName: 'Royal Blue (Biru Elektrik)',
      activeBorder: 'border-l-4 border-blue-400',
      hoverBorder: 'hover:border-l-4 hover:border-blue-400',
      activeGlow: 'shadow-[0_0_25px_rgba(37,99,235,0.5),inset_0_0_15px_rgba(37,99,235,0.2)]',
      activeBg: 'bg-gradient-to-r from-blue-600/30 via-blue-600/15 to-transparent',
      activeTextColor: 'text-white font-extrabold',
      inactiveIcon: 'bg-blue-950/60 text-blue-300 border-blue-800/70 shadow-[0_0_10px_rgba(37,99,235,0.25)]',
      activeIcon: 'bg-blue-600 text-white border-blue-400/90 shadow-[0_0_20px_rgba(37,99,235,0.8)]',
      hoverBg: 'hover:bg-blue-950/40',
      hoverTextColor: 'group-hover:text-blue-200',
      chevronActive: 'text-blue-300 drop-shadow-[0_0_6px_rgba(59,130,246,0.9)]',
      chevronHover: 'group-hover:text-blue-400',
      badgeStyle: 'bg-blue-500/25 text-blue-200 border-blue-400/50 shadow-[0_0_10px_rgba(37,99,235,0.5)]',
      dotColor: 'bg-blue-400 shadow-[0_0_8px_rgba(59,130,246,0.9)]',
    },
    {
      id: 'master-pelanggan',
      label: 'Master Pelanggan',
      icon: Users,
      badge: null,
      colorName: 'Cyan (Biru Muda)',
      activeBorder: 'border-l-4 border-cyan-300',
      hoverBorder: 'hover:border-l-4 hover:border-cyan-400',
      activeGlow: 'shadow-[0_0_25px_rgba(6,182,212,0.45),inset_0_0_15px_rgba(6,182,212,0.15)]',
      activeBg: 'bg-gradient-to-r from-cyan-500/25 via-cyan-500/10 to-transparent',
      activeTextColor: 'text-cyan-200',
      inactiveIcon: 'bg-cyan-950/60 text-cyan-400 border-cyan-800/70 shadow-[0_0_10px_rgba(6,182,212,0.2)]',
      activeIcon: 'bg-cyan-500/35 text-cyan-200 border-cyan-400/80 shadow-[0_0_18px_rgba(6,182,212,0.7)]',
      hoverBg: 'hover:bg-cyan-950/30',
      hoverTextColor: 'group-hover:text-cyan-300',
      chevronActive: 'text-cyan-300 drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]',
      chevronHover: 'group-hover:text-cyan-400',
      badgeStyle: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50 shadow-[0_0_10px_rgba(6,182,212,0.5)]',
      dotColor: 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]',
    },
    {
      id: 'master-barang',
      label: 'Master Barang',
      icon: Package,
      badge: null,
      colorName: 'Sapphire Blue (Biru)',
      activeBorder: 'border-l-4 border-blue-300',
      hoverBorder: 'hover:border-l-4 hover:border-blue-400',
      activeGlow: 'shadow-[0_0_25px_rgba(59,130,246,0.45),inset_0_0_15px_rgba(59,130,246,0.15)]',
      activeBg: 'bg-gradient-to-r from-blue-500/25 via-blue-500/10 to-transparent',
      activeTextColor: 'text-blue-200',
      inactiveIcon: 'bg-blue-950/60 text-blue-400 border-blue-800/70 shadow-[0_0_10px_rgba(59,130,246,0.2)]',
      activeIcon: 'bg-blue-500/35 text-blue-200 border-blue-400/80 shadow-[0_0_18px_rgba(59,130,246,0.7)]',
      hoverBg: 'hover:bg-blue-950/30',
      hoverTextColor: 'group-hover:text-blue-300',
      chevronActive: 'text-blue-300 drop-shadow-[0_0_6px_rgba(96,165,250,0.9)]',
      chevronHover: 'group-hover:text-blue-400',
      badgeStyle: 'bg-blue-500/20 text-blue-300 border-blue-400/50 shadow-[0_0_10px_rgba(59,130,246,0.5)]',
      dotColor: 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.9)]',
    },
    {
      id: 'master-satuan',
      label: 'Master Satuan',
      icon: Ruler,
      badge: null,
      colorName: 'Teal (Biru Hijau)',
      activeBorder: 'border-l-4 border-teal-300',
      hoverBorder: 'hover:border-l-4 hover:border-teal-400',
      activeGlow: 'shadow-[0_0_25px_rgba(20,184,166,0.45),inset_0_0_15px_rgba(20,184,166,0.15)]',
      activeBg: 'bg-gradient-to-r from-teal-500/25 via-teal-500/10 to-transparent',
      activeTextColor: 'text-teal-200',
      inactiveIcon: 'bg-teal-950/60 text-teal-400 border-teal-800/70 shadow-[0_0_10px_rgba(20,184,166,0.2)]',
      activeIcon: 'bg-teal-500/35 text-teal-200 border-teal-400/80 shadow-[0_0_18px_rgba(20,184,166,0.7)]',
      hoverBg: 'hover:bg-teal-950/30',
      hoverTextColor: 'group-hover:text-teal-300',
      chevronActive: 'text-teal-300 drop-shadow-[0_0_6px_rgba(45,212,191,0.9)]',
      chevronHover: 'group-hover:text-teal-400',
      badgeStyle: 'bg-teal-500/20 text-teal-300 border-teal-400/50 shadow-[0_0_10px_rgba(20,184,166,0.5)]',
      dotColor: 'bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.9)]',
    },
    {
      id: 'pembelian',
      label: 'Pembelian (Kulakan)',
      icon: Truck,
      badge: null,
      colorName: 'Neon Fuchsia (Magenta/Pink)',
      activeBorder: 'border-l-4 border-fuchsia-300',
      hoverBorder: 'hover:border-l-4 hover:border-fuchsia-400',
      activeGlow: 'shadow-[0_0_25px_rgba(217,70,239,0.45),inset_0_0_15px_rgba(217,70,239,0.15)]',
      activeBg: 'bg-gradient-to-r from-fuchsia-500/25 via-fuchsia-500/10 to-transparent',
      activeTextColor: 'text-fuchsia-200',
      inactiveIcon: 'bg-fuchsia-950/60 text-fuchsia-400 border-fuchsia-800/70 shadow-[0_0_10px_rgba(217,70,239,0.2)]',
      activeIcon: 'bg-fuchsia-500/35 text-fuchsia-200 border-fuchsia-400/80 shadow-[0_0_18px_rgba(217,70,239,0.7)]',
      hoverBg: 'hover:bg-fuchsia-950/30',
      hoverTextColor: 'group-hover:text-fuchsia-300',
      chevronActive: 'text-fuchsia-300 drop-shadow-[0_0_6px_rgba(232,121,249,0.9)]',
      chevronHover: 'group-hover:text-fuchsia-400',
      badgeStyle: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/50 shadow-[0_0_10px_rgba(217,70,239,0.5)]',
      dotColor: 'bg-fuchsia-400 shadow-[0_0_8px_rgba(232,121,249,0.9)]',
    },
    {
      id: 'master-supplier',
      label: 'Master Supplier',
      icon: Contact2,
      badge: null,
      colorName: 'Amber (Oranye/Kuning)',
      activeBorder: 'border-l-4 border-amber-300',
      hoverBorder: 'hover:border-l-4 hover:border-amber-400',
      activeGlow: 'shadow-[0_0_25px_rgba(245,158,11,0.45),inset_0_0_15px_rgba(245,158,11,0.15)]',
      activeBg: 'bg-gradient-to-r from-amber-500/25 via-amber-500/10 to-transparent',
      activeTextColor: 'text-amber-200',
      inactiveIcon: 'bg-amber-950/60 text-amber-400 border-amber-800/70 shadow-[0_0_10px_rgba(245,158,11,0.2)]',
      activeIcon: 'bg-amber-500/35 text-amber-200 border-amber-400/80 shadow-[0_0_18px_rgba(245,158,11,0.7)]',
      hoverBg: 'hover:bg-amber-950/30',
      hoverTextColor: 'group-hover:text-amber-300',
      chevronActive: 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]',
      chevronHover: 'group-hover:text-amber-400',
      badgeStyle: 'bg-amber-500/20 text-amber-300 border-amber-400/50 shadow-[0_0_10px_rgba(245,158,11,0.5)]',
      dotColor: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]',
    },
    {
      id: 'stok-barang',
      label: 'Stok Barang & Mutasi',
      icon: Boxes,
      badge: null,
      colorName: 'Royal Violet (Ungu)',
      activeBorder: 'border-l-4 border-purple-300',
      hoverBorder: 'hover:border-l-4 hover:border-purple-400',
      activeGlow: 'shadow-[0_0_25px_rgba(168,85,247,0.45),inset_0_0_15px_rgba(168,85,247,0.15)]',
      activeBg: 'bg-gradient-to-r from-purple-500/25 via-purple-500/10 to-transparent',
      activeTextColor: 'text-purple-200',
      inactiveIcon: 'bg-purple-950/60 text-purple-400 border-purple-800/70 shadow-[0_0_10px_rgba(168,85,247,0.2)]',
      activeIcon: 'bg-purple-500/35 text-purple-200 border-purple-400/80 shadow-[0_0_18px_rgba(168,85,247,0.7)]',
      hoverBg: 'hover:bg-purple-950/30',
      hoverTextColor: 'group-hover:text-purple-300',
      chevronActive: 'text-purple-300 drop-shadow-[0_0_6px_rgba(192,132,252,0.9)]',
      chevronHover: 'group-hover:text-purple-400',
      badgeStyle: 'bg-purple-500/20 text-purple-200 border-purple-400/60 shadow-[0_0_12px_rgba(168,85,247,0.5)]',
      dotColor: 'bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.9)]',
    },
    {
      id: 'inventaris',
      label: 'Inventaris Toko',
      icon: Archive,
      badge: null,
      colorName: 'Sky (Biru Langit)',
      activeBorder: 'border-l-4 border-sky-300',
      hoverBorder: 'hover:border-l-4 hover:border-sky-400',
      activeGlow: 'shadow-[0_0_25px_rgba(14,165,233,0.45),inset_0_0_15px_rgba(14,165,233,0.15)]',
      activeBg: 'bg-gradient-to-r from-sky-500/25 via-sky-500/10 to-transparent',
      activeTextColor: 'text-sky-200',
      inactiveIcon: 'bg-sky-950/60 text-sky-400 border-sky-800/70 shadow-[0_0_10px_rgba(14,165,233,0.2)]',
      activeIcon: 'bg-sky-500/35 text-sky-200 border-sky-400/80 shadow-[0_0_18px_rgba(14,165,233,0.7)]',
      hoverBg: 'hover:bg-sky-950/30',
      hoverTextColor: 'group-hover:text-sky-300',
      chevronActive: 'text-sky-300 drop-shadow-[0_0_6px_rgba(56,189,248,0.9)]',
      chevronHover: 'group-hover:text-sky-400',
      badgeStyle: 'bg-sky-500/20 text-sky-300 border-sky-400/50 shadow-[0_0_10px_rgba(14,165,233,0.5)]',
      dotColor: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]',
    },
    {
      id: 'pengeluaran',
      label: 'Biaya Operasional',
      icon: Wallet,
      badge: null,
      colorName: 'Rose (Merah Muda)',
      activeBorder: 'border-l-4 border-rose-300',
      hoverBorder: 'hover:border-l-4 hover:border-rose-400',
      activeGlow: 'shadow-[0_0_25px_rgba(244,63,94,0.45),inset_0_0_15px_rgba(244,63,94,0.15)]',
      activeBg: 'bg-gradient-to-r from-rose-500/25 via-rose-500/10 to-transparent',
      activeTextColor: 'text-rose-200',
      inactiveIcon: 'bg-rose-950/60 text-rose-400 border-rose-800/70 shadow-[0_0_10px_rgba(244,63,94,0.2)]',
      activeIcon: 'bg-rose-500/35 text-rose-200 border-rose-400/80 shadow-[0_0_18px_rgba(244,63,94,0.7)]',
      hoverBg: 'hover:bg-rose-950/30',
      hoverTextColor: 'group-hover:text-rose-300',
      chevronActive: 'text-rose-300 drop-shadow-[0_0_6px_rgba(251,113,133,0.9)]',
      chevronHover: 'group-hover:text-rose-400',
      badgeStyle: 'bg-rose-500/20 text-rose-300 border-rose-400/50 shadow-[0_0_10px_rgba(244,63,94,0.5)]',
      dotColor: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]',
    },
    {
      id: 'laporan',
      label: 'Laporan Laba Rugi',
      icon: TrendingUp,
      badge: null,
      colorName: 'Neon Rose (Merah Rose)',
      activeBorder: 'border-l-4 border-rose-300',
      hoverBorder: 'hover:border-l-4 hover:border-rose-400',
      activeGlow: 'shadow-[0_0_25px_rgba(244,63,94,0.45),inset_0_0_15px_rgba(244,63,94,0.15)]',
      activeBg: 'bg-gradient-to-r from-rose-500/25 via-rose-500/10 to-transparent',
      activeTextColor: 'text-rose-200',
      inactiveIcon: 'bg-rose-950/60 text-rose-400 border-rose-800/70 shadow-[0_0_10px_rgba(244,63,94,0.2)]',
      activeIcon: 'bg-rose-500/35 text-rose-200 border-rose-400/80 shadow-[0_0_18px_rgba(244,63,94,0.7)]',
      hoverBg: 'hover:bg-rose-950/30',
      hoverTextColor: 'group-hover:text-rose-300',
      chevronActive: 'text-rose-300 drop-shadow-[0_0_6px_rgba(251,113,133,0.9)]',
      chevronHover: 'group-hover:text-rose-400',
      badgeStyle: 'bg-rose-500/20 text-rose-300 border-rose-400/50 shadow-[0_0_10px_rgba(244,63,94,0.5)]',
      dotColor: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]',
    },
    {
      id: 'pengaturan',
      label: 'Pengaturan Toko',
      icon: Settings,
      badge: null,
      colorName: 'Slate Gold (Pengaturan)',
      activeBorder: 'border-l-4 border-amber-300',
      hoverBorder: 'hover:border-l-4 hover:border-amber-400',
      activeGlow: 'shadow-[0_0_25px_rgba(245,158,11,0.45),inset_0_0_15px_rgba(245,158,11,0.15)]',
      activeBg: 'bg-gradient-to-r from-amber-500/25 via-amber-500/10 to-transparent',
      activeTextColor: 'text-amber-200',
      inactiveIcon: 'bg-slate-800/80 text-amber-300 border-slate-700 shadow-[0_0_10px_rgba(245,158,11,0.15)]',
      activeIcon: 'bg-amber-500/35 text-amber-200 border-amber-400/80 shadow-[0_0_18px_rgba(245,158,11,0.7)]',
      hoverBg: 'hover:bg-amber-950/30',
      hoverTextColor: 'group-hover:text-amber-300',
      chevronActive: 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]',
      chevronHover: 'group-hover:text-amber-400',
      badgeStyle: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
      dotColor: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]',
    }
  ];

  const sidebarBody = (showCloseButton: boolean) => (
    <>
      {/* Decorative Top Glow Line */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-amber-500/60 to-transparent pointer-events-none" />

      {/* Upper Navigation Section */}
      <div className="p-4 space-y-6">
        
        {/* Store Brand Card with Neon Glow Border */}
        <div className="relative group p-3.5 rounded-2xl bg-gradient-to-br from-slate-900/95 via-slate-950 to-slate-900/90 border border-amber-500/30 shadow-[0_0_20px_rgba(245,158,11,0.12)] overflow-hidden transition-all duration-300 hover:border-amber-500/60 hover:shadow-[0_0_25px_rgba(245,158,11,0.22)]">
          <div className="absolute -top-10 -right-10 w-24 h-24 bg-amber-500/15 rounded-full blur-2xl pointer-events-none" />

          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-600 via-amber-500 to-amber-400 text-slate-950 flex items-center justify-center font-bold shadow-[0_0_16px_rgba(245,158,11,0.6)] shrink-0 transition-transform duration-300 group-hover:scale-105">
                <ShoppingBag className="w-5 h-5 text-slate-950" />
              </div>

              <div className="min-w-0">
                <h2 className="text-xs font-black text-white tracking-wider truncate drop-shadow-[0_0_10px_rgba(255,255,255,0.25)] uppercase">
                  {storeSettings?.shortName || storeSettings?.storeName || (isConnected ? 'Toko Bahan Tas' : 'Offline')}
                </h2>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]' : 'bg-rose-500'}`} />
                  <p className="text-[10px] text-amber-400/90 font-mono font-medium tracking-tight truncate">
                    {storeSettings?.sidebarSubtitle || (isConnected ? 'Bahan & Aksesoris Tas' : 'Tidak Ada Sambungan Internet')}
                  </p>
                </div>
              </div>
            </div>

            {showCloseButton && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Tutup menu navigasi"
                className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Group */}
        <div className="space-y-2">
          <div className="px-3 py-1 text-[10px] font-extrabold tracking-widest text-slate-500 uppercase font-mono flex items-center justify-between">
            <span>NAVIGASI WARNA NEON</span>
            <Zap className="w-3 h-3 text-amber-500/70" />
          </div>

          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => handleSelectTab(item.id)}
                className={`w-full group relative flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 overflow-hidden cursor-pointer ${
                  isActive
                    ? `${item.activeBorder} ${item.activeGlow} ${item.activeBg} ${item.activeTextColor} font-bold`
                    : `text-slate-300 ${item.hoverBg} border-l-4 border-slate-800/60 ${item.hoverBorder} hover:shadow-[0_0_15px_rgba(255,255,255,0.04)]`
                }`}
              >
                {/* Left Section: Unique Colored Icon + Colored Text */}
                <div className="flex items-center gap-3 min-w-0">
                  {/* Distinct Icon Container with its own neon color */}
                  <div 
                    className={`p-1.5 rounded-lg border transition-all duration-200 ${
                      isActive 
                        ? item.activeIcon
                        : `${item.inactiveIcon} group-hover:scale-105`
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${
                      isActive ? 'drop-shadow-[0_0_8px_currentColor]' : 'drop-shadow-[0_0_4px_currentColor]'
                    }`} />
                  </div>

                  {/* Menu Label with per-menu hover color */}
                  <span className={`truncate tracking-wide transition-colors ${
                    isActive 
                      ? 'text-white font-extrabold drop-shadow-[0_0_8px_rgba(255,255,255,0.35)]' 
                      : `text-slate-200 font-medium ${item.hoverTextColor}`
                  }`}>
                    {item.label}
                  </span>
                </div>

                {/* Right Section: Badge + Chevron */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.badge !== null && (
                    <span 
                      className={`px-2 py-0.5 text-[10px] font-extrabold rounded-md font-mono border transition-all ${
                        isActive 
                          ? `${item.badgeStyle} ring-1 ring-white/25`
                          : item.badgeStyle
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}

                  <ChevronRight 
                    className={`w-3.5 h-3.5 transition-all duration-200 ${
                      isActive 
                        ? `opacity-100 ${item.chevronActive} translate-x-0.5`
                        : `opacity-0 group-hover:opacity-100 ${item.chevronHover} group-hover:translate-x-0.5`
                    }`} 
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer Info Box with Cyber Neon Indicator */}
      <div className="p-4 border-t border-slate-800/80 bg-slate-950/80">
        <div className="p-3 rounded-xl bg-gradient-to-b from-slate-900/90 to-slate-950 border border-slate-800/90 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] text-[11px] text-slate-400 space-y-2">
          <div className="flex items-center justify-between text-slate-200 font-semibold">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.7)]" />
              <span className="text-xs font-bold text-slate-200">Sistem Kasir Pro</span>
            </span>

            {/* Live MySQL VPS Connection Indicator */}
            <div className="flex items-center gap-1.5">
              {isConnected ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,1)]" />
                  </span>
                  <span className="px-1.5 py-0.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[9px] font-mono font-extrabold rounded-md shadow-[0_0_10px_rgba(16,185,129,0.3)]">
                    ONLINE
                  </span>
                </>
              ) : (
                <>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                  <span className="px-1.5 py-0.5 bg-rose-500/15 text-rose-300 border border-rose-500/40 text-[9px] font-mono font-extrabold rounded-md">
                    OFFLINE
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="pt-2 border-t border-slate-800/80 text-[10px] space-y-1">
            <div className="text-slate-300 font-semibold flex items-start gap-1.5 leading-snug">
              <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              <span>
                {storeSettings?.address ||
                  (isConnected
                    ? 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455'
                    : '-')}
              </span>
            </div>
            <div className="text-amber-400 font-mono font-bold flex items-center gap-1.5 pl-0.5">
              <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>WA: {storeSettings?.phone || '-'}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Stationary Sidebar */}
      <aside className="w-64 h-full shrink-0 bg-slate-950 text-slate-100 border-r border-slate-800/90 flex-col justify-between hidden md:flex select-none z-20 overflow-y-auto relative bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-950/20 via-slate-950 to-slate-950">
        {sidebarBody(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <div
        className={`fixed inset-0 z-50 md:hidden transition-opacity duration-200 ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isMobileOpen}
      >
        <div
          className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs"
          onClick={onCloseMobile}
        />
        <aside
          className={`relative w-72 max-w-[85vw] h-full bg-slate-950 text-slate-100 border-r border-slate-800/90 flex flex-col justify-between select-none overflow-y-auto shadow-2xl bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-950/20 via-slate-950 to-slate-950 transition-transform duration-200 ease-out ${
            isMobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {sidebarBody(true)}
        </aside>
      </div>
    </>
  );
};
