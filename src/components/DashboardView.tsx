import React, { useState } from 'react';
import { 
  DollarSign, 
  ShoppingCart, 
  Boxes, 
  AlertTriangle, 
  TrendingUp, 
  Truck, 
  ArrowUpRight, 
  ArrowDownRight,
  PackageCheck,
  ChevronRight,
  ChevronLeft,
  BarChart3,
  Trophy,
  Flame,
  User,
  Clock,
  ReceiptText,
  CreditCard,
  QrCode,
  Banknote,
  Calendar
} from 'lucide-react';
import { Product, SaleTransaction, PurchaseTransaction, OperationalExpense, ActiveTab } from '../types';
import { formatRupiah } from '../services/storage';
import { formatToDDMMYYYY } from './PenjualanView';

interface DashboardViewProps {
  products: Product[];
  sales: SaleTransaction[];
  purchases: PurchaseTransaction[];
  expenses: OperationalExpense[];
  setActiveTab: (tab: ActiveTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  products,
  sales,
  purchases,
  expenses,
  setActiveTab,
}) => {
  // Calculations
  const lowStockProducts = products.filter(p => p.stock <= p.minStock);

  // Normalize YYYY-MM-DD date helper
  const normalizeDateStr = (d?: string): string => {
    if (!d) return '';
    return d.includes('T') ? d.split('T')[0] : d;
  };

  // Shift YYYY-MM-DD by deltaDays safely in UTC
  const shiftDateStr = (dateStr: string, deltaDays: number): string => {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
    return dt.toISOString().split('T')[0];
  };

  const getShortDayName = (dateStr: string): string => {
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return '';
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    return days[dt.getUTCDay()] || '';
  };

  const formatCompactRupiah = (val: number): string => {
    if (val <= 0) return '0';
    if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}rb`;
    return String(val);
  };

  // Today's Date YYYY-MM-DD & Selected Date State (Default: Today)
  const todayStr = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const todaySales = sales.filter(s => normalizeDateStr(s.date) === todayStr);
  const todaySalesTotal = todaySales.reduce((acc, s) => acc + s.total, 0);

  // Sales filtered for the selected date (default today, or past dates)
  const selectedDaySales = sales.filter(s => normalizeDateStr(s.date) === selectedDate);
  const selectedDayTotal = selectedDaySales.reduce((acc, s) => acc + s.total, 0);
  const isTodaySelected = selectedDate === todayStr;

  // 7-Day Sales Data ending on & including selectedDate
  const weeklyChartData = Array.from({ length: 7 }, (_, idx) => {
    const offset = 6 - idx; // 6 days ago ... 0 days ago (selectedDate)
    const dateKey = shiftDateStr(selectedDate, -offset);
    const daySales = sales.filter(s => normalizeDateStr(s.date) === dateKey);
    const total = daySales.reduce((sum, s) => sum + s.total, 0);
    const [, m, d] = dateKey.split('-');
    return {
      date: dateKey,
      shortDate: `${d}/${m}`,
      dayName: getShortDayName(dateKey),
      total,
      count: daySales.length,
      isSelected: dateKey === selectedDate,
      isToday: dateKey === todayStr,
    };
  });

  const weeklyTotal = weeklyChartData.reduce((sum, d) => sum + d.total, 0);
  const weeklyAvg = Math.round(weeklyTotal / 7);
  const weeklyMax = Math.max(...weeklyChartData.map(d => d.total), 0);

  // Total Sales Revenue (All time or monthly)
  const totalSalesRevenue = sales.reduce((acc, s) => acc + s.total, 0);
  
  // Total COGS (HPP)
  const totalCogs = sales.reduce((acc, s) => {
    const saleCogs = (s.items || []).reduce((itemAcc, item) => itemAcc + (item.buyPrice * item.qty), 0);
    return acc + saleCogs;
  }, 0);

  const grossProfit = totalSalesRevenue - totalCogs;
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
  const netProfit = grossProfit - totalExpenses;

  // Total Inventory Valuation (At Buy Price)
  const inventoryValuation = products.reduce((acc, p) => acc + (p.stock * p.buyPrice), 0);

  // Top 5 Selling Products by Qty
  const productSalesMap: { [key: string]: { name: string; unit: string; qty: number; revenue: number } } = {};
  sales.forEach(s => {
    (s.items || []).forEach(item => {
      if (!productSalesMap[item.productId]) {
        productSalesMap[item.productId] = {
          name: item.productName,
          unit: item.unit,
          qty: 0,
          revenue: 0
        };
      }
      productSalesMap[item.productId].qty += item.qty;
      productSalesMap[item.productId].revenue += item.subtotal;
    });
  });

  const topSellingProducts = Object.values(productSalesMap)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      
      {/* Banner Warning for Low Stock */}
      {lowStockProducts.length > 0 && (
        <div className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border border-amber-500/40 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto sm:flex-1">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-500 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
              <AlertTriangle className="w-4 h-4 animate-pulse" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-extrabold text-amber-300 leading-tight">
                Peringatan Stok Menipis ({lowStockProducts.length} Bahan Tas)
              </h4>
              <p className="text-[11px] text-slate-300 leading-tight mt-0.5 truncate">
                Terdapat bahan tas penting di bawah batas minimum stok. Segera buat order pembelian ke supplier.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('stok-barang')}
            className="px-3 py-1.5 text-[11px] font-extrabold text-amber-200 bg-amber-950/90 hover:bg-amber-900 border border-amber-500/50 rounded-lg transition-all shadow-xs shrink-0 cursor-pointer whitespace-nowrap"
          >
            Cek Stok Sekarang →
          </button>
        </div>
      )}

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Penjualan Hari Ini (Emerald Teal Theme) */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white shadow-md shadow-emerald-700/20 border border-emerald-500/30 hover:scale-[1.02] transition-all space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-100 uppercase tracking-wider font-mono">
              PENJUALAN HARI INI
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <ShoppingCart className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
              {formatRupiah(todaySalesTotal)}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-100 pt-1 font-sans">
              <span className="font-extrabold font-mono bg-white/20 px-2 py-0.5 rounded text-white">{todaySales.length} Nota</span>
              <span>terbit hari ini</span>
            </div>
          </div>
        </div>

        {/* Card 2: Estimasi Laba Bersih (Warm Gold Amber Theme) */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-700 text-white shadow-md shadow-amber-600/20 border border-amber-400/30 hover:scale-[1.02] transition-all space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-100 uppercase tracking-wider font-mono">
              ESTIMASI LABA BERSIH
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
              {formatRupiah(netProfit)}
            </div>
            <div className="flex items-center gap-1 text-xs text-amber-100 pt-1 font-sans">
              <span>Laba Kotor:</span>
              <span className="font-mono font-bold text-white bg-black/10 px-1.5 py-0.5 rounded">{formatRupiah(grossProfit)}</span>
            </div>
          </div>
        </div>

        {/* Card 3: Nilai Aset Stok Material (Royal Indigo Blue Theme) */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-700 to-blue-900 text-white shadow-md shadow-blue-700/20 border border-blue-400/30 hover:scale-[1.02] transition-all space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-blue-100 uppercase tracking-wider font-mono">
              NILAI ASET STOK MATERIAL
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
              {formatRupiah(inventoryValuation)}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-blue-100 pt-1 font-sans">
              <span className="font-extrabold font-mono bg-white/20 px-2 py-0.5 rounded text-white">{products.length} SKU</span>
              <span>item terdaftar</span>
            </div>
          </div>
        </div>

        {/* Card 4: Total Pembelian Kulakan (Deep Purple Magenta Theme) */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-600 via-purple-700 to-pink-800 text-white shadow-md shadow-purple-700/20 border border-purple-400/30 hover:scale-[1.02] transition-all space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-purple-100 uppercase tracking-wider font-mono">
              TOTAL PEMBELIAN KULAKAN
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight">
              {formatRupiah(purchases.filter(p => p.status !== 'Batal').reduce((acc, p) => acc + p.total, 0))}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-purple-100 pt-1 font-sans">
              <span className="font-extrabold font-mono bg-white/20 px-2 py-0.5 rounded text-white">
                {purchases.filter(p => p.status !== 'Batal').length} PO
              </span>
              <span>ke supplier</span>
            </div>
          </div>
        </div>

      </div>

      {/* Main Split Grid: Recent Transactions vs Top Selling Material */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Daily Sales Activity + 7-Day Chart */}
        <div className="lg:col-span-2 rounded-2xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border border-indigo-500/30 shadow-xl overflow-hidden flex flex-col">
          {/* Header Banner */}
          <div className="p-3.5 sm:px-5 sm:py-3.5 bg-gradient-to-r from-slate-900 via-indigo-950/70 to-slate-900 border-b border-indigo-500/20 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/30">
                <ReceiptText className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-extrabold text-white tracking-wide">
                    {isTodaySelected
                      ? 'Transaksi Penjualan Hari Ini'
                      : `Transaksi Penjualan • ${formatToDDMMYYYY(selectedDate)}`}
                  </h3>
                  {isTodaySelected ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      Hari Ini
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      Riwayat
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-indigo-200">
                  {selectedDaySales.length} transaksi tercatat pada {formatToDDMMYYYY(selectedDate)}
                </p>
              </div>
            </div>

            {/* Date Picker Controls & Kasir Button */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1 bg-slate-950/90 border border-slate-700/80 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setSelectedDate(shiftDateStr(selectedDate, -1))}
                  title="Hari Sebelumnya"
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  max={todayStr}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Pilih Tanggal Transaksi Penjualan"
                  className="bg-transparent text-slate-100 text-[11px] font-mono font-bold px-1 focus:outline-none cursor-pointer [color-scheme:dark]"
                />
                <button
                  type="button"
                  disabled={isTodaySelected}
                  onClick={() => setSelectedDate(shiftDateStr(selectedDate, 1))}
                  title="Hari Berikutnya"
                  className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {!isTodaySelected && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Hari Ini
                </button>
              )}

              <button
                onClick={() => setActiveTab('penjualan')}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold shadow-md shadow-blue-600/30 flex items-center gap-1 transition-all transform hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Buka Kasir POS</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Table Container with Bottom Border Line */}
          <div className="overflow-x-auto max-h-[210px] overflow-y-auto custom-scrollbar px-2 sm:px-3 pt-2 pb-1 border-b border-slate-800 shrink-0">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="text-[11px] font-bold text-indigo-300/90 uppercase border-b border-slate-800 bg-slate-950 tracking-wider">
                  <th className="py-1.5 px-2 rounded-l-lg w-[140px]">No. Invoice</th>
                  <th className="py-1.5 px-2 w-[100px]">Tanggal</th>
                  <th className="py-1.5 px-2">Pelanggan</th>
                  <th className="py-1.5 px-2 text-center w-[120px]">Metode</th>
                  <th className="py-1.5 px-2 text-right rounded-r-lg w-[130px]">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {selectedDaySales.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 font-sans">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <ReceiptText className="w-6 h-6 text-slate-500" />
                        <span>
                          {isTodaySelected
                            ? 'Belum ada transaksi penjualan hari ini.'
                            : `Tidak ada transaksi penjualan pada tanggal ${formatToDDMMYYYY(selectedDate)}.`}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  selectedDaySales.map((sale) => (
                    <tr 
                      key={sale.id} 
                      className="hover:bg-gradient-to-r hover:from-blue-950/40 hover:via-slate-800/50 hover:to-indigo-950/40 transition-colors group"
                    >
                      <td className="py-1 px-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-950/80 text-cyan-300 border border-cyan-800/60 font-mono font-medium tabular-nums group-hover:border-cyan-500/60 transition-colors shadow-sm text-[10.5px] whitespace-nowrap">
                          <ReceiptText className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span>{sale.invoiceNo}</span>
                        </span>
                      </td>
                      <td className="py-1 px-2 text-slate-200 text-xs whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-slate-300">
                          <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
                          <span className="font-mono text-[11px] font-medium tabular-nums">{formatToDDMMYYYY(sale.date)}</span>
                        </span>
                      </td>
                      <td className="py-1 px-2 text-white">
                        <div className="flex items-center gap-1.5 max-w-[200px] sm:max-w-[250px]">
                          <div className="w-5 h-5 rounded-md bg-indigo-900/60 text-indigo-300 flex items-center justify-center shrink-0 border border-indigo-700/50">
                            <User className="w-3 h-3" />
                          </div>
                          <span className="font-semibold truncate text-slate-100 text-[11.5px]">{sale.customerName}</span>
                        </div>
                      </td>
                      <td className="py-1 px-2 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[9.5px] font-semibold shadow-sm ${
                          sale.paymentMethod === 'Tempo (Piutang)' 
                            ? 'bg-gradient-to-r from-amber-950/90 to-amber-900/80 text-amber-300 border border-amber-600/50 shadow-amber-950/40' 
                            : sale.paymentMethod === 'QRIS'
                            ? 'bg-gradient-to-r from-fuchsia-950/90 to-pink-900/80 text-fuchsia-300 border border-fuchsia-600/50 shadow-fuchsia-950/40'
                            : sale.paymentMethod === 'Transfer Bank'
                            ? 'bg-gradient-to-r from-blue-950/90 to-cyan-900/80 text-cyan-300 border border-cyan-600/50 shadow-blue-950/40'
                            : 'bg-gradient-to-r from-emerald-950/90 to-emerald-900/80 text-emerald-300 border border-emerald-600/50 shadow-emerald-950/40'
                        }`}>
                          {sale.paymentMethod === 'Tempo (Piutang)' && <Clock className="w-2.5 h-2.5 text-amber-400" />}
                          {sale.paymentMethod === 'QRIS' && <QrCode className="w-2.5 h-2.5 text-fuchsia-400" />}
                          {sale.paymentMethod === 'Transfer Bank' && <CreditCard className="w-2.5 h-2.5 text-cyan-400" />}
                          {(!sale.paymentMethod || sale.paymentMethod === 'Tunai') && <Banknote className="w-2.5 h-2.5 text-emerald-400" />}
                          <span>{sale.paymentMethod}</span>
                        </span>
                      </td>
                      <td className="py-1 px-2 text-right font-semibold font-mono tabular-nums text-emerald-400 text-xs tracking-tight whitespace-nowrap">
                        {formatRupiah(sale.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {selectedDaySales.length > 0 && (
                <tfoot className="border-t border-slate-700 bg-slate-900/80 sticky bottom-0">
                  <tr className="font-mono">
                    <td colSpan={4} className="py-1 px-2 text-right text-[10px] font-extrabold text-indigo-200 uppercase tracking-wider">
                      Total ({selectedDaySales.length} Transaksi • {isTodaySelected ? 'Hari Ini' : formatToDDMMYYYY(selectedDate)}):
                    </td>
                    <td className="py-1 px-2 text-right font-black text-amber-400 text-sm whitespace-nowrap bg-amber-950/30">
                      {formatRupiah(selectedDayTotal)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Weekly Sales Chart (Below Scrollable Table, Fills Remaining Space) */}
          <div className="flex-1 flex flex-col justify-between p-3 sm:p-4 bg-slate-950/50 min-h-[210px]">
            {/* Chart Header & Weekly Stats */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-cyan-950/80 text-cyan-400 border border-cyan-500/30">
                  <BarChart3 className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-100 uppercase tracking-wide font-mono">
                      Grafik Penjualan 1 Minggu
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] font-mono text-amber-300 font-semibold">
                      {formatToDDMMYYYY(weeklyChartData[0].date)} – {formatToDDMMYYYY(weeklyChartData[6].date)}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    Klik batang grafik untuk melihat daftar nota pada tanggal tersebut
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  Total 7 Hari: <strong className="text-emerald-400">{formatRupiah(weeklyTotal)}</strong>
                </span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  Rata-rata: <strong className="text-cyan-300">{formatRupiah(weeklyAvg)}</strong>
                </span>
              </div>
            </div>

            {/* Responsive Bar Chart Canvas */}
            <div className="flex-1 flex gap-2 items-stretch pt-2 min-h-[130px]">
              {/* Y-Axis Labels */}
              <div className="flex flex-col justify-between text-right text-[9.5px] font-mono text-slate-500 pb-7 pr-1 select-none shrink-0 w-10">
                <span>{weeklyMax > 0 ? formatCompactRupiah(weeklyMax) : '0'}</span>
                <span>{weeklyMax > 0 ? formatCompactRupiah(Math.round(weeklyMax / 2)) : '-'}</span>
                <span>0</span>
              </div>

              {/* Bars & Gridlines Area */}
              <div className="flex-1 flex flex-col">
                <div className="flex-1 relative grid grid-cols-7 grid-rows-1 gap-1.5 sm:gap-2.5 items-stretch border-b border-slate-800 px-1 pt-5">
                  {/* Horizontal Guide Lines */}
                  <div className="pointer-events-none absolute inset-x-0 top-5 border-t border-dashed border-slate-800/70" />
                  <div className="pointer-events-none absolute inset-x-0 top-[calc(50%+10px)] border-t border-dashed border-slate-800/70" />

                  {weeklyChartData.map((day) => {
                    const heightPct = weeklyMax > 0 ? Math.round((day.total / weeklyMax) * 100) : 0;
                    const barHeightStyle = day.total > 0 ? `${Math.max(heightPct, 8)}%` : '4px';

                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelectedDate(day.date)}
                        title={`${day.dayName}, ${formatToDDMMYYYY(day.date)} • ${day.count} Nota • ${formatRupiah(day.total)}`}
                        className="group relative h-full flex flex-col items-center justify-end focus:outline-none cursor-pointer"
                      >
                        {/* Value Pill above bar */}
                        <span
                          className={`shrink-0 text-[9.5px] font-mono font-bold mb-1 transition-colors whitespace-nowrap ${
                            day.isSelected
                              ? 'text-amber-300'
                              : day.total > 0
                                ? 'text-slate-300 group-hover:text-cyan-300'
                                : 'text-slate-600'
                          }`}
                        >
                          {formatCompactRupiah(day.total)}
                        </span>

                        {/* Vertical Bar Track */}
                        <div className="w-full max-w-[44px] flex-1 relative min-h-[4px]">
                          <div
                            style={{ height: barHeightStyle }}
                            className={`absolute bottom-0 inset-x-0 rounded-t-lg transition-all duration-300 ${
                              day.isSelected
                                ? 'bg-gradient-to-t from-amber-600 via-amber-500 to-yellow-400 border border-amber-300/70 shadow-[0_0_14px_rgba(245,158,11,0.45)]'
                                : day.total > 0
                                  ? 'bg-gradient-to-t from-blue-700 via-blue-500 to-cyan-400 border border-cyan-400/40 group-hover:brightness-115 shadow-sm'
                                  : 'bg-slate-800/80 border border-slate-700/50 group-hover:bg-slate-700/80'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* X-Axis Labels */}
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 pt-1.5 px-1">
                  {weeklyChartData.map((day) => (
                    <button
                      key={`lbl-${day.date}`}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={`text-center leading-tight rounded-md py-0.5 transition-colors cursor-pointer ${
                        day.isSelected
                          ? 'bg-amber-500/15 border border-amber-500/40'
                          : 'hover:bg-slate-900'
                      }`}
                    >
                      <div
                        className={`text-[10px] font-bold ${
                          day.isSelected ? 'text-amber-300' : 'text-slate-300'
                        }`}
                      >
                        {day.isToday ? 'Hari Ini' : day.dayName}
                      </div>
                      <div
                        className={`text-[9.5px] font-mono ${
                          day.isSelected ? 'text-amber-200 font-bold' : 'text-slate-500'
                        }`}
                      >
                        {day.shortDate}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Top Selling Items List */}
        <div className="rounded-2xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border border-amber-500/30 shadow-xl overflow-hidden flex flex-col justify-between">
          <div>
            {/* Header Banner */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-amber-950/60 to-slate-900 border-b border-amber-500/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/30">
                  <Flame className="w-5 h-5 text-white animate-pulse" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                    <span>Material Terlaris</span>
                  </h3>
                  <p className="text-xs text-amber-200">
                    Terbanyak terjual & perputaran cepat
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-extrabold bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-300 border border-amber-400/40 shadow-sm">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>TOP 5</span>
              </div>
            </div>

            {/* List with Colorful Rank Themes */}
            <div className="p-4 space-y-2.5">
              {topSellingProducts.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs font-sans">
                  Belum ada data barang terjual.
                </div>
              ) : (
                topSellingProducts.map((item, idx) => {
                  // Vibrant podium styles
                  const rankStyles = [
                    // Rank 1: Gold / Amber VIP
                    {
                      bg: 'bg-gradient-to-r from-amber-950/60 via-amber-900/30 to-slate-900/80 border-amber-500/50 hover:border-amber-400 shadow-amber-950/30',
                      badge: 'bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 shadow-amber-500/50 font-black',
                      label: '🥇',
                      textName: 'text-amber-100 font-extrabold',
                      textRev: 'text-amber-300/80',
                      qtyBadge: 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                    },
                    // Rank 2: Silver / Cyan / Blue
                    {
                      bg: 'bg-gradient-to-r from-cyan-950/50 via-blue-900/20 to-slate-900/80 border-cyan-500/40 hover:border-cyan-400 shadow-cyan-950/30',
                      badge: 'bg-gradient-to-br from-cyan-400 to-blue-500 text-slate-950 shadow-cyan-500/50 font-black',
                      label: '🥈',
                      textName: 'text-cyan-100 font-extrabold',
                      textRev: 'text-cyan-300/80',
                      qtyBadge: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40'
                    },
                    // Rank 3: Bronze / Emerald / Teal
                    {
                      bg: 'bg-gradient-to-r from-emerald-950/50 via-teal-900/20 to-slate-900/80 border-emerald-500/40 hover:border-emerald-400 shadow-emerald-950/30',
                      badge: 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-emerald-500/50 font-black',
                      label: '🥉',
                      textName: 'text-emerald-100 font-extrabold',
                      textRev: 'text-emerald-300/80',
                      qtyBadge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                    },
                    // Rank 4: Purple / Indigo
                    {
                      bg: 'bg-gradient-to-r from-purple-950/40 via-indigo-900/20 to-slate-900/80 border-purple-500/40 hover:border-purple-400 shadow-purple-950/30',
                      badge: 'bg-gradient-to-br from-purple-400 to-indigo-500 text-white shadow-purple-500/50 font-bold',
                      label: '#4',
                      textName: 'text-purple-100 font-bold',
                      textRev: 'text-purple-300/80',
                      qtyBadge: 'bg-purple-950/80 text-purple-300 border-purple-500/40'
                    },
                    // Rank 5: Rose / Pink
                    {
                      bg: 'bg-gradient-to-r from-rose-950/40 via-slate-900/30 to-slate-900/80 border-rose-500/40 hover:border-rose-400 shadow-rose-950/30',
                      badge: 'bg-gradient-to-br from-rose-400 to-pink-500 text-white shadow-rose-500/50 font-bold',
                      label: '#5',
                      textName: 'text-rose-100 font-bold',
                      textRev: 'text-rose-300/80',
                      qtyBadge: 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                    }
                  ][idx] || {
                    bg: 'bg-slate-800/50 border-slate-700 hover:border-slate-600',
                    badge: 'bg-slate-700 text-white',
                    label: `#${idx + 1}`,
                    textName: 'text-slate-100 font-bold',
                    textRev: 'text-slate-400',
                    qtyBadge: 'bg-slate-800 text-slate-300 border-slate-700'
                  };

                  return (
                    <div 
                      key={idx} 
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs shadow-sm transition-all transform hover:scale-[1.01] ${rankStyles.bg}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-6 h-6 rounded-lg text-xs font-mono flex items-center justify-center shrink-0 shadow ${rankStyles.badge}`}>
                          {rankStyles.label}
                        </div>
                        <div className="min-w-0">
                          <div className={`truncate ${rankStyles.textName}`}>
                            {item.name}
                          </div>
                          <div className={`text-[11px] font-mono ${rankStyles.textRev}`}>
                            Omzet: {formatRupiah(item.revenue)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`inline-block font-extrabold font-mono text-sm px-2.5 py-1 rounded-lg border ${rankStyles.qtyBadge}`}>
                          {item.qty} {item.unit}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
