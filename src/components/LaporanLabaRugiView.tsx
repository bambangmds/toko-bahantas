import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, 
  DollarSign, 
  Calendar, 
  Plus, 
  Download, 
  Printer, 
  PieChart, 
  BarChart3, 
  ArrowUpRight, 
  ArrowDownRight,
  X,
  Building2,
  Receipt,
  CheckCircle2,
  Loader2,
  AlertCircle,
  LayoutGrid,
  Table2
} from 'lucide-react';
import { SaleTransaction, OperationalExpense, StoreSettings, MasterOptionItem } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api, isNoInternetError } from '../services/api';
import { NumericInput } from './NumericInput';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface LaporanLabaRugiViewProps {
  sales: SaleTransaction[];
  expenses: OperationalExpense[];
  setExpenses: (e: OperationalExpense[]) => void;
  storeSettings?: StoreSettings | null;
  expenseCategories: MasterOptionItem[];
}

export const LaporanLabaRugiView: React.FC<LaporanLabaRugiViewProps> = ({
  sales,
  expenses,
  setExpenses,
  storeSettings,
  expenseCategories,
}) => {
  const [periodFilter, setPeriodFilter] = useState<'today' | 'month' | 'year' | 'all'>('all');
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [reportPdfFormat, setReportPdfFormat] = useState<'modern' | 'table'>('modern');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfDownloadInfo, setPdfDownloadInfo] = useState<{ fileName: string; url: string } | null>(null);
  const [printFeedback, setPrintFeedback] = useState<string | null>(null);

  const activeExpenseCats = expenseCategories.filter(c => c.isActive).map(c => c.name);
  const defaultExpenseCat = activeExpenseCats[0] || '';

  // Expense Form State
  const [expCategory, setExpCategory] = useState<OperationalExpense['category']>(defaultExpenseCat);
  const [expAmount, setExpAmount] = useState<number | ''>('');
  const [expDesc, setExpDesc] = useState<string>('');

  useEffect(() => {
    if (!expCategory && defaultExpenseCat) {
      setExpCategory(defaultExpenseCat);
    }
  }, [defaultExpenseCat, expCategory]);

  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const currentMonthStr = todayStr.slice(0, 7);
  const currentYearStr = todayStr.slice(0, 4);

  const filteredSales = sales.filter(s => {
    if (periodFilter === 'today') return s.date === todayStr;
    if (periodFilter === 'month') return s.date.startsWith(currentMonthStr);
    if (periodFilter === 'year') return s.date.startsWith(currentYearStr);
    return true;
  });

  const filteredExpenses = expenses.filter(e => {
    if (periodFilter === 'today') return e.date === todayStr;
    if (periodFilter === 'month') return e.date.startsWith(currentMonthStr);
    if (periodFilter === 'year') return e.date.startsWith(currentYearStr);
    return true;
  });

  const totalRevenue = filteredSales.reduce((acc, s) => acc + s.total, 0);
  
  const totalCogs = filteredSales.reduce((acc, s) => {
    const saleCogs = s.items.reduce((itemAcc, item) => itemAcc + (item.buyPrice * item.qty), 0);
    return acc + saleCogs;
  }, 0);

  const grossProfit = totalRevenue - totalCogs;
  const totalExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
  const netProfit = grossProfit - totalExpenses;

  const grossMarginPercent = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0';
  const netMarginPercent = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : '0';

  const expenseCatMap: { [key: string]: number } = {};
  filteredExpenses.forEach(e => {
    expenseCatMap[e.category] = (expenseCatMap[e.category] || 0) + e.amount;
  });

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(expAmount) || 0;
    if (amountNum <= 0) {
      alert('Mohon masukkan nominal pengeluaran yang valid.');
      return;
    }

    const newExp: OperationalExpense = {
      id: `exp-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      category: expCategory,
      amount: amountNum,
      description: expDesc || expCategory,
      createdAt: new Date().toISOString()
    };

    try {
      await api.createExpense(newExp);
      const updated = [newExp, ...expenses];
      setExpenses(updated);
      notifyDataChanged();
      setIsAddExpenseOpen(false);
      setExpAmount('');
      setExpDesc('');
      alert('Beban pengeluaran operasional berhasil dicatat & disimpan ke MySQL VPS!');
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      console.error('MySQL expense sync error:', err);
      alert(`Gagal menyimpan pengeluaran ke database MySQL: ${err?.message || 'Koneksi error'}`);
    }
  };

  const handleExportCSV = () => {
    const storeName = storeSettings?.storeName || 'Toko Material';
    const address = storeSettings?.address || '-';
    const phone = storeSettings?.phone || '-';
    let csv = `${storeName.toUpperCase()} - LAPORAN LABA RUGI\n`;
    csv += `Alamat: ${address} | No. WA: ${phone}\n`;
    csv += `Periode Laporan: ${periodFilter.toUpperCase()}\n\n`;
    csv += `Total Omzet Penjualan,${totalRevenue}\n`;
    csv += `Total Harga Pokok Penjualan (HPP),${totalCogs}\n`;
    csv += `Laba Kotor,${grossProfit}\n`;
    csv += `Total Beban Operasional,${totalExpenses}\n`;
    csv += `Laba Bersih (Net Profit),${netProfit}\n\n`;
    csv += `Kategori Pengeluaran,Nominal\n`;
    Object.entries(expenseCatMap).forEach(([cat, val]) => {
      csv += `${cat},${val}\n`;
    });

    const slug = storeName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Toko';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Laporan_Laba_Rugi_${periodFilter}_${slug}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getPeriodLabel = () => {
    switch (periodFilter) {
      case 'today': return `Hari Ini (${todayStr})`;
      case 'month': return `Bulan Ini (${currentMonthStr})`;
      case 'year': return `Tahun Ini (${currentYearStr})`;
      default: return 'Semua Waktu';
    }
  };

  const handlePrintFromIframe = () => {
    setPrintFeedback(null);
    const printArea = document.getElementById('printable-pnl-report');
    if (!printArea) return;

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Laporan Laba Rugi - ${storeSettings?.storeName || 'Toko Material'}</title>
              <style>
                * { box-sizing: border-box; margin: 0; padding: 0; }
                body {
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                  background: #fff;
                  color: #0f172a;
                  padding: 20px;
                  font-size: 11px;
                }
                .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
                .store-name { font-size: 16px; font-weight: 800; text-transform: uppercase; }
                .muted { color: #475569; font-size: 10px; margin-top: 2px; }
                .badge { display: inline-block; padding: 3px 8px; background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; font-weight: 800; font-size: 10px; border-radius: 4px; }
                .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px; }
                .kpi-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
                .kpi-label { font-size: 9.5px; color: #475569; font-weight: 700; text-transform: uppercase; }
                .kpi-val { font-size: 14px; font-weight: 800; font-family: monospace; margin-top: 4px; }
                .section-title { font-weight: 800; font-size: 11px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin: 12px 0 6px; text-transform: uppercase; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
                td { padding: 5px 8px; border-bottom: 1px solid #f1f5f9; }
                .right { text-align: right; font-family: monospace; font-weight: 700; }
                .subtotal-row { background: #fffbeb; font-weight: 800; border-top: 1px solid #fcd34d; border-bottom: 1px solid #fcd34d; }
                .net-row { border-top: 2px solid #0f172a; padding-top: 10px; margin-top: 12px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 800; }
                .formal-table { width: 100%; border-collapse: collapse; margin-top: 8px; }
                .formal-table th { background: #0f172a; color: #fff; text-align: left; padding: 7px 9px; font-size: 10.5px; border: 1px solid #cbd5e1; }
                .formal-table th.right { text-align: right; }
                .formal-table td { padding: 6px 9px; border: 1px solid #cbd5e1; font-size: 10.5px; }
                .formal-section-row td { background: #f1f5f9; font-weight: 800; color: #0f172a; }
                .formal-gross-row td { background: #fef3c7; font-weight: 800; color: #78350f; }
                .formal-net-positive td { background: #d1fae5; font-weight: 800; color: #064e3b; }
                .formal-net-negative td { background: #fee2e2; font-weight: 800; color: #881337; }
                .formal-footer { margin-top: 10px; font-size: 9.5px; color: #64748b; }
                @media print {
                  body { padding: 0; }
                  @page { margin: 12mm; size: A4; }
                }
              </style>
            </head>
            <body>
              ${printArea.getAttribute('data-print-html') || printArea.innerHTML}
            </body>
          </html>
        `);
        doc.close();

        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            setPrintFeedback('Dialog cetak dikirim ke browser. Jika tidak muncul karena pembatasan iframe, gunakan tombol "Simpan PDF" di sebelah.');
          } catch {
            setPrintFeedback('Cetak langsung diblokir oleh sandbox browser. Silakan klik "Simpan PDF" lalu cetak file PDF-nya.');
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            }, 2500);
          }
        }, 250);
        return;
      }
    } catch {
      setPrintFeedback('Cetak langsung diblokir oleh browser. Silakan klik "Simpan PDF" untuk mengunduh laporan siap cetak.');
    }
  };

  const handleDownloadReportPdf = () => {
    setIsGeneratingPdf(true);
    setPrintFeedback(null);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const left = 14;
      const right = pageWidth - 14;
      const contentWidth = right - left;

      const storeName = storeSettings?.storeName || 'Toko Material';
      const address = storeSettings?.address || '-';
      const phone = storeSettings?.phone || '-';
      const slug = storeName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Toko';
      const fileName =
        reportPdfFormat === 'table'
          ? `Laporan_Laba_Rugi_Tabel_${periodFilter}_${slug}.pdf`
          : `Laporan_Laba_Rugi_${periodFilter}_${slug}.pdf`;

      if (reportPdfFormat === 'table') {
        // --- FORMAT 2 (PERTAMA): TABEL FORMAL AKUNTANSI ---
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(15, 23, 42);
        doc.text(storeName.toUpperCase(), left, 16);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(71, 85, 105);
        if (storeSettings?.tagline) {
          doc.text(storeSettings.tagline, left, 21);
          doc.text(`${address} | WA: ${phone}`, left, 26);
        } else {
          doc.text(`${address} | WA: ${phone}`, left, 21);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(180, 83, 9);
        doc.text('LAPORAN LABA RUGI', right, 16, { align: 'right' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(51, 65, 85);
        doc.text(`Periode: ${getPeriodLabel()}`, right, 21, { align: 'right' });
        doc.text(`Dicetak: ${new Date().toLocaleDateString('id-ID')}`, right, 26, { align: 'right' });

        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.6);
        doc.line(left, 31, right, 31);

        const bodyRows: any[] = [
          [{ content: '1. PENDAPATAN OPERASIONAL', colSpan: 2 }],
          [`Penjualan Bersih (${filteredSales.length} Nota)`, formatRupiah(totalRevenue)],
          [{ content: '2. HARGA POKOK PENJUALAN (HPP)', colSpan: 2 }],
          ['Beban Pokok Material Terjual', `(${formatRupiah(totalCogs)})`],
          ['LABA KOTOR (GROSS PROFIT)', formatRupiah(grossProfit)],
          [{ content: '3. BEBAN OPERASIONAL TOKO', colSpan: 2 }],
        ];

        const expenseEntries = Object.entries(expenseCatMap);
        if (expenseEntries.length === 0) {
          bodyRows.push(['Belum ada pengeluaran operasional dicatat', formatRupiah(0)]);
        } else {
          expenseEntries.forEach(([cat, val]) => {
            bodyRows.push([`- ${cat}`, `(${formatRupiah(val)})`]);
          });
        }
        bodyRows.push(['Total Beban Operasional', `(${formatRupiah(totalExpenses)})`]);
        bodyRows.push(['LABA BERSIH AKHIR (NET PROFIT)', formatRupiah(netProfit)]);

        autoTable(doc, {
          startY: 36,
          head: [['Komponen Laporan Laba Rugi', 'Nominal (Rp)']],
          body: bodyRows,
          theme: 'grid',
          styles: { fontSize: 9.5, cellPadding: 3.2, textColor: [15, 23, 42] },
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
          columnStyles: {
            0: { cellWidth: 130 },
            1: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
          },
          didParseCell: (hookData) => {
            const txt = String(hookData.cell.raw || '');
            if (hookData.section === 'body') {
              if (txt.startsWith('1. ') || txt.startsWith('2. ') || txt.startsWith('3. ')) {
                hookData.cell.styles.fillColor = [241, 245, 249];
                hookData.cell.styles.fontStyle = 'bold';
              }
              const rowFirstCell = String((hookData.row.raw as any)?.[0] || '');
              if (rowFirstCell === 'LABA KOTOR (GROSS PROFIT)') {
                hookData.cell.styles.fillColor = [254, 243, 199];
                hookData.cell.styles.fontStyle = 'bold';
              }
              if (rowFirstCell === 'LABA BERSIH AKHIR (NET PROFIT)') {
                hookData.cell.styles.fillColor = netProfit >= 0 ? [209, 250, 229] : [254, 226, 226];
                hookData.cell.styles.fontStyle = 'bold';
              }
            }
          },
        });

        const finalY = (doc as any).lastAutoTable?.finalY || 140;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Margin Kotor: ${grossMarginPercent}%  |  Margin Bersih: ${netMarginPercent}%`,
          left,
          finalY + 8
        );
      } else {
        // --- FORMAT 1 (MODERN): LOGO + KARTU + RINCIAN ---
        const logoX = left;
        const logoY = 12.2;
      doc.setDrawColor(217, 119, 6); // amber-600
      doc.setFillColor(254, 243, 199); // subtle amber tint
      doc.setLineWidth(0.45);
      // Center tower
      doc.rect(logoX + 1.7, logoY + 0.6, 3.2, 5.4, 'FD');
      // Left & right wings
      doc.rect(logoX + 0.4, logoY + 2.5, 1.3, 3.5, 'FD');
      doc.rect(logoX + 4.9, logoY + 2.5, 1.3, 3.5, 'FD');
      // Windows inside center tower
      doc.setLineWidth(0.35);
      doc.line(logoX + 2.6, logoY + 1.8, logoX + 4.0, logoY + 1.8);
      doc.line(logoX + 2.6, logoY + 3.0, logoX + 4.0, logoY + 3.0);
      doc.line(logoX + 2.6, logoY + 4.2, logoX + 4.0, logoY + 4.2);

      const textStartX = left + 8.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(storeName.toUpperCase(), textStartX, 17);

      let leftY = 22;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105); // slate-600
      if (storeSettings?.tagline) {
        const taglineLines = doc.splitTextToSize(storeSettings.tagline, 108);
        doc.text(taglineLines, left, leftY);
        leftY += taglineLines.length * 4;
      }
      doc.setTextColor(51, 65, 85); // slate-700
      const contactLines = doc.splitTextToSize(`${address}  •  WA: ${phone}`, 115);
      doc.text(contactLines, left, leftY);
      leftY += contactLines.length * 4;

      // --- 2. Header Kanan: Badge "LAPORAN LABA RUGI" + Periode + Dicetak ---
      const badgeW = 42;
      const badgeH = 5.6;
      const badgeX = right - badgeW;
      const badgeY = 12.2;
      doc.setFillColor(254, 243, 199); // amber-100
      doc.setDrawColor(252, 211, 77); // amber-300
      doc.setLineWidth(0.35);
      doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.2, 1.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(120, 53, 15); // amber-900
      doc.text('LAPORAN LABA RUGI', badgeX + badgeW / 2, badgeY + 3.9, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`Periode: ${getPeriodLabel()}`, right, 22.5, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`Dicetak: ${new Date().toLocaleDateString('id-ID')}`, right, 26.8, { align: 'right' });

      const headerBottomY = Math.max(leftY + 2, 30.5);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.65);
      doc.line(left, headerBottomY, right, headerBottomY);

      // --- 3. 3 Kartu Ringkasan KPI (seperti di preview) ---
      let y = headerBottomY + 5.5;
      const cardGap = 4;
      const cardW = (contentWidth - cardGap * 2) / 3;
      const cardH = 17.5;

      const kpiCards = [
        {
          label: 'TOTAL PENDAPATAN',
          value: formatRupiah(totalRevenue),
          bg: [236, 253, 245] as [number, number, number],
          border: [167, 243, 208] as [number, number, number],
          labelColor: [4, 120, 87] as [number, number, number],
          valColor: [6, 78, 59] as [number, number, number],
        },
        {
          label: 'HARGA POKOK (HPP)',
          value: formatRupiah(totalCogs),
          bg: [255, 241, 242] as [number, number, number],
          border: [254, 205, 211] as [number, number, number],
          labelColor: [190, 18, 60] as [number, number, number],
          valColor: [136, 19, 55] as [number, number, number],
        },
        {
          label: 'LABA BERSIH TOKO',
          value: formatRupiah(netProfit),
          bg: [238, 242, 255] as [number, number, number],
          border: [199, 210, 254] as [number, number, number],
          labelColor: [67, 56, 202] as [number, number, number],
          valColor: [49, 46, 129] as [number, number, number],
        },
      ];

      kpiCards.forEach((card, idx) => {
        const cx = left + idx * (cardW + cardGap);
        doc.setFillColor(...card.bg);
        doc.setDrawColor(...card.border);
        doc.setLineWidth(0.35);
        doc.roundedRect(cx, y, cardW, cardH, 2.2, 2.2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...card.labelColor);
        doc.text(card.label, cx + 3.5, y + 5.8);

        doc.setFont('courier', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...card.valColor);
        doc.text(card.value, cx + 3.5, y + 13);
      });

      y += cardH + 8;

      const ensureSpace = (needed = 12) => {
        if (y + needed > pageHeight - 16) {
          doc.addPage();
          y = 18;
        }
      };

      // --- 4. Bagian 1: PENDAPATAN OPERASIONAL ---
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text('1. PENDAPATAN OPERASIONAL', left, y);
      y += 2;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.35);
      doc.line(left, y, right, y);
      y += 3;

      doc.setFillColor(248, 250, 252);
      doc.roundedRect(left, y, contentWidth, 8, 1.5, 1.5, 'F');
      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(`Penjualan Bersih (${filteredSales.length} Nota)`, left + 3, y + 5.3);
      doc.setFont('courier', 'bold');
      doc.setTextColor(4, 120, 87);
      doc.text(formatRupiah(totalRevenue), right - 3, y + 5.3, { align: 'right' });
      y += 14;

      // --- 5. Bagian 2: HARGA POKOK PENJUALAN (HPP) ---
      ensureSpace(26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text('2. HARGA POKOK PENJUALAN (HPP)', left, y);
      y += 2;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.35);
      doc.line(left, y, right, y);
      y += 3.5;

      doc.setFont('courier', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text('Beban Pokok Material Terjual', left + 3, y + 4);
      doc.setFont('courier', 'bold');
      doc.setTextColor(190, 18, 60);
      doc.text(`(${formatRupiah(totalCogs)})`, right - 3, y + 4, { align: 'right' });
      y += 7.5;

      doc.setFillColor(255, 251, 235); // amber-50
      doc.setDrawColor(253, 230, 138); // amber-200
      doc.setLineWidth(0.35);
      doc.roundedRect(left, y, contentWidth, 8.8, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text('LABA KOTOR (GROSS PROFIT)', left + 3, y + 5.8);
      doc.setFont('courier', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(180, 83, 9);
      doc.text(formatRupiah(grossProfit), right - 3, y + 5.8, { align: 'right' });
      y += 15;

      // --- 6. Bagian 3: BEBAN OPERASIONAL TOKO ---
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text('3. BEBAN OPERASIONAL TOKO', left, y);
      doc.setFont('courier', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(190, 18, 60);
      doc.text(`Total: (${formatRupiah(totalExpenses)})`, right, y, { align: 'right' });
      y += 2;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.35);
      doc.line(left, y, right, y);
      y += 3.5;

      const expenseEntries = Object.entries(expenseCatMap);
      if (expenseEntries.length === 0) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Belum ada pengeluaran operasional dicatat.', left + 3, y + 4);
        y += 8;
      } else {
        for (const [cat, val] of expenseEntries) {
          ensureSpace(8);
          doc.setFont('courier', 'normal');
          doc.setFontSize(8.8);
          doc.setTextColor(30, 41, 59);
          doc.text(`- ${cat}`, left + 3, y + 4);
          doc.setFont('courier', 'bold');
          doc.text(`(${formatRupiah(val)})`, right - 3, y + 4, { align: 'right' });
          y += 6;
          doc.setDrawColor(241, 245, 249);
          doc.setLineWidth(0.25);
          doc.line(left, y, right, y);
          y += 1;
        }
      }

      // --- 7. Baris Akhir: LABA BERSIH AKHIR (NET PROFIT) ---
      y += 4;
      ensureSpace(18);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.65);
      doc.line(left, y, right, y);
      y += 4;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text('LABA BERSIH AKHIR (NET PROFIT)', left, y + 6);

      const netText = formatRupiah(netProfit);
      doc.setFont('courier', 'bold');
      doc.setFontSize(11);
      const netTextW = doc.getTextWidth(netText);
      const netBoxW = Math.max(38, netTextW + 8);
      const netBoxX = right - netBoxW;
      if (netProfit >= 0) {
        doc.setFillColor(209, 250, 229); // emerald-100
        doc.setDrawColor(110, 231, 183); // emerald-300
        doc.setTextColor(6, 78, 59); // emerald-900
      } else {
        doc.setFillColor(254, 226, 226); // rose-100
        doc.setDrawColor(252, 165, 165); // rose-300
        doc.setTextColor(136, 19, 55); // rose-900
      }
      doc.setLineWidth(0.35);
      doc.roundedRect(netBoxX, y + 0.5, netBoxW, 8.5, 1.8, 1.8, 'FD');
      doc.text(netText, right - 4, y + 6.3, { align: 'right' });

        y += 14;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Margin Kotor: ${grossMarginPercent}%   •   Margin Bersih: ${netMarginPercent}%`, left, y);
      }

      const pdfBlob = doc.output('blob');
      const url = URL.createObjectURL(pdfBlob);
      setPdfDownloadInfo({ fileName, url });

      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      console.error('Error generating P&L PDF:', err);
      setPrintFeedback(`Gagal membuat PDF laporan: ${err?.message || 'Error'}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Header & Range Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        
        {/* Period Selector Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
          {[
            { id: 'all', label: 'Semua Waktu' },
            { id: 'month', label: 'Bulan Ini' },
            { id: 'today', label: 'Hari Ini' },
            { id: 'year', label: 'Tahun Ini' }
          ].map(p => (
            <button
              key={p.id}
              onClick={() => setPeriodFilter(p.id as any)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                periodFilter === p.id
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAddExpenseOpen(true)}
            className="px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-md shadow-amber-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Pengeluaran Toko</span>
          </button>
          
          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-4 h-4 text-amber-600" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrintFeedback(null);
              setIsPrintModalOpen(true);
            }}
            className="px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Cetak Laporan</span>
          </button>
        </div>

      </div>

      {/* Main Financial Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        
        {/* Card 1: Omzet Penjualan (Emerald - Teal Modern Gradient) */}
        <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white border border-emerald-400/35 shadow-lg shadow-emerald-700/25 hover:scale-[1.01] transition-all space-y-2.5">
          <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="relative flex items-center justify-between text-xs text-emerald-100 font-bold">
            <span className="uppercase tracking-wide font-mono">Total Pendapatan (Omzet)</span>
            <span className="text-white font-mono font-extrabold bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md border border-white/25">
              100%
            </span>
          </div>
          <div className="relative text-2xl font-extrabold font-mono text-white tracking-tight">
            {formatRupiah(totalRevenue)}
          </div>
          <div className="relative text-[11px] text-emerald-50/90 font-medium">
            Dari total <span className="font-bold text-white">{filteredSales.length}</span> transaksi nota penjualan
          </div>
        </div>

        {/* Card 2: Beban Pokok / HPP (Rose - Crimson Modern Gradient) */}
        <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-rose-600 via-rose-700 to-pink-800 text-white border border-rose-400/35 shadow-lg shadow-rose-700/25 hover:scale-[1.01] transition-all space-y-2.5">
          <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="relative flex items-center justify-between text-xs text-rose-100 font-bold">
            <span className="uppercase tracking-wide font-mono">Harga Pokok Penjualan (HPP)</span>
            <span className="text-white font-mono font-extrabold bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md border border-white/25">
              {totalRevenue > 0 ? ((totalCogs / totalRevenue) * 100).toFixed(1) : 0}%
            </span>
          </div>
          <div className="relative text-2xl font-extrabold font-mono text-white tracking-tight">
            {formatRupiah(totalCogs)}
          </div>
          <div className="relative text-[11px] text-rose-50/90 font-medium">
            Biaya modal pembelian barang terpakai
          </div>
        </div>

        {/* Card 3: Laba Bersih Toko (Royal Blue - Indigo Modern Gradient) */}
        <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-700 to-violet-800 text-white border border-blue-400/35 shadow-lg shadow-indigo-700/25 hover:scale-[1.01] transition-all space-y-2.5">
          <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="relative flex items-center justify-between text-xs text-blue-100 font-bold">
            <span className="uppercase tracking-wide font-mono">Laba Bersih Toko (Net Profit)</span>
            <span className="bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-md font-extrabold font-mono text-white border border-white/25">
              Margin {netMarginPercent}%
            </span>
          </div>
          <div className="relative text-2xl font-extrabold font-mono text-white tracking-tight">
            {formatRupiah(netProfit)}
          </div>
          <div className="relative text-[11px] text-blue-50/90 font-medium">
            Laba Kotor ({formatRupiah(grossProfit)}) - Beban Ops ({formatRupiah(totalExpenses)})
          </div>
        </div>

      </div>

      {/* Detailed P&L Statement Table & Visual Charts Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Official Financial Income Statement Table (7 cols) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-md space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
              <Receipt className="w-5 h-5 text-amber-600" />
              <span>Rincian Laporan Laba Rugi (Income Statement)</span>
            </div>
            <span className="text-xs font-mono font-bold text-amber-600 bg-amber-50 dark:bg-amber-950 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800 uppercase">
              {storeSettings?.storeName || 'Toko Material'}
            </span>
          </div>

          <div className="space-y-4 text-xs font-mono">
            
            {/* Section 1: Pendapatan */}
            <div className="space-y-2">
              <div className="font-sans font-extrabold text-slate-900 dark:text-white text-sm border-b pb-1">
                1. PENDAPATAN OPERASIONAL
              </div>
              <div className="flex justify-between py-1.5 px-3 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-lg text-slate-800 dark:text-slate-200">
                <span>Penjualan Bersih Toko Material</span>
                <span className="font-extrabold text-emerald-700 dark:text-emerald-400">{formatRupiah(totalRevenue)}</span>
              </div>
            </div>

            {/* Section 2: HPP */}
            <div className="space-y-2 pt-2">
              <div className="font-sans font-extrabold text-slate-900 dark:text-white text-sm border-b pb-1">
                2. HARGA POKOK PENJUALAN (HPP)
              </div>
              <div className="flex justify-between py-1.5 px-3 bg-rose-50/50 dark:bg-rose-950/20 rounded-lg text-slate-800 dark:text-slate-200">
                <span>Beban Pokok Material Terjual</span>
                <span className="text-rose-600 font-extrabold">({formatRupiah(totalCogs)})</span>
              </div>
              <div className="flex justify-between py-2.5 px-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-200 dark:border-amber-800 font-extrabold text-slate-900 dark:text-white font-sans text-sm">
                <span>LABA KOTOR (GROSS PROFIT)</span>
                <span className="font-mono text-amber-600 dark:text-amber-400">{formatRupiah(grossProfit)}</span>
              </div>
            </div>

            {/* Section 3: Operational Expenses */}
            <div className="space-y-2 pt-2">
              <div className="font-sans font-extrabold text-slate-900 dark:text-white text-sm border-b pb-1 flex justify-between items-center">
                <span>3. BEBAN OPERASIONAL TOKO</span>
                <span className="text-xs font-mono font-bold text-rose-600">Total: ({formatRupiah(totalExpenses)})</span>
              </div>
              
              {Object.keys(expenseCatMap).length === 0 ? (
                <div className="text-slate-200 italic font-sans py-2">Belum ada pengeluaran operasional dicatat.</div>
              ) : (
                Object.entries(expenseCatMap).map(([cat, val], idx) => (
                  <div key={cat} className={`flex justify-between py-1.5 px-3 rounded-lg ${
                    idx % 2 === 0 ? 'bg-slate-50 dark:bg-slate-800/40' : 'bg-transparent'
                  } text-slate-700 dark:text-slate-300`}>
                    <span>- {cat}</span>
                    <span className="font-bold text-slate-900 dark:text-slate-100">({formatRupiah(val)})</span>
                  </div>
                ))
              )}
            </div>

            {/* Final Net Profit */}
            <div className="pt-4 border-t-2 border-slate-900 dark:border-slate-100 flex justify-between items-center font-sans text-base font-extrabold text-slate-900 dark:text-white">
              <span>LABA BERSIH AKHIR (NET PROFIT):</span>
              <span className={`font-mono text-xl px-3 py-1 rounded-xl font-extrabold ${
                netProfit >= 0 
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300' 
                  : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-300'
              }`}>
                {formatRupiah(netProfit)}
              </span>
            </div>

          </div>
        </div>

        {/* Right Column: Custom Visual Comparison (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Chart 1: Revenue vs HPP vs Net Profit Bar Chart */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <span className="font-extrabold text-xs text-slate-900 dark:text-white">Perbandingan Finansial Utama</span>
              <BarChart3 className="w-4 h-4 text-amber-600" />
            </div>

            <div className="space-y-4 pt-2">
              {/* Revenue Bar */}
              <div>
                <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Total Omzet Penjualan</span>
                  <span className="font-mono font-extrabold text-emerald-600">{formatRupiah(totalRevenue)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-4 rounded-full overflow-hidden p-0.5">
                  <div className="bg-gradient-to-r from-emerald-500 to-teal-500 h-full rounded-full" style={{ width: '100%' }}></div>
                </div>
              </div>

              {/* HPP Bar */}
              <div>
                <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Modal HPP Barang</span>
                  <span className="font-mono font-extrabold text-rose-600">{formatRupiah(totalCogs)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-4 rounded-full overflow-hidden p-0.5">
                  <div 
                    className="bg-gradient-to-r from-rose-500 to-pink-600 h-full rounded-full" 
                    style={{ width: `${totalRevenue > 0 ? Math.min(100, (totalCogs / totalRevenue) * 100) : 0}%` }}
                  ></div>
                </div>
              </div>

              {/* Expenses Bar */}
              <div>
                <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  <span>Beban Operasional</span>
                  <span className="font-mono font-extrabold text-amber-600">{formatRupiah(totalExpenses)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-4 rounded-full overflow-hidden p-0.5">
                  <div 
                    className="bg-gradient-to-r from-amber-500 to-orange-500 h-full rounded-full" 
                    style={{ width: `${totalRevenue > 0 ? Math.min(100, (totalExpenses / totalRevenue) * 100) : 0}%` }}
                  ></div>
                </div>
              </div>

              {/* Net Profit Bar */}
              <div>
                <div className="flex justify-between text-xs font-bold text-slate-900 dark:text-white mb-1">
                  <span>Laba Bersih Akhir</span>
                  <span className="font-mono font-extrabold text-amber-600">{formatRupiah(netProfit)}</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-4 rounded-full overflow-hidden p-0.5">
                  <div 
                    className="bg-gradient-to-r from-amber-500 to-amber-600 h-full rounded-full" 
                    style={{ width: `${totalRevenue > 0 ? Math.max(0, Math.min(100, (netProfit / totalRevenue) * 100)) : 0}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          {/* Operational Expenses Log List */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-md space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <span className="font-extrabold text-xs text-slate-900 dark:text-white">Catatan Pengeluaran Operasional</span>
              <button
                onClick={() => setIsAddExpenseOpen(true)}
                className="text-xs font-extrabold text-amber-600 hover:underline"
              >
                + Catat Baru
              </button>
            </div>

            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 text-xs">
              {filteredExpenses.length === 0 ? (
                <div className="text-slate-200 italic py-4 text-center">Belum ada catatan pengeluaran.</div>
              ) : (
                filteredExpenses.map((exp) => (
                  <div key={exp.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">{exp.category}</div>
                      <div className="text-[10px] text-slate-200">{exp.description} · {exp.date}</div>
                    </div>
                    <div className="font-mono font-extrabold text-slate-900 dark:text-white">
                      {formatRupiah(exp.amount)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>

      </div>

      {/* Modal Add Operational Expense */}
      {isAddExpenseOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-full max-w-md rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <span className="font-bold text-sm">Catat Pengeluaran Operasional Toko</span>
              <button onClick={() => setIsAddExpenseOpen(false)} className="p-1 hover:bg-slate-100 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 font-semibold mb-1">Kategori Beban *</label>
                <select
                  value={expCategory || defaultExpenseCat}
                  onChange={(e) => setExpCategory(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                >
                  {activeExpenseCats.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 font-semibold mb-1">Nominal Pengeluaran (Rp) *</label>
                <NumericInput
                  required
                  min={1}
                  placeholder="0"
                  darkScheme={false}
                  value={expAmount}
                  onValueChange={setExpAmount}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-extrabold text-base"
                />
              </div>

              <div>
                <label className="block text-slate-500 font-semibold mb-1">Keterangan / Rincian</label>
                <input
                  type="text"
                  placeholder="misal: Bensin solar pickup Granmax, servis oli..."
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t">
                <button
                  type="button"
                  onClick={() => setIsAddExpenseOpen(false)}
                  className="px-4 py-2 text-slate-500"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-600 text-white font-bold rounded-xl shadow-xs"
                >
                  Simpan Beban Ops
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Preview & PDF Modal for Laporan Laba Rugi */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-4 overflow-hidden">
          <div className="bg-white text-slate-900 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-xs md:text-sm">
                <Receipt className="w-4 h-4 text-amber-600" />
                <span>Pratinjau Cetak Laporan Laba Rugi</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadReportPdf}
                  disabled={isGeneratingPdf}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
                >
                  {isGeneratingPdf ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyiapkan PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Simpan PDF</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handlePrintFromIframe}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Langsung</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors"
                  title="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Format Switcher Bar: Pilih 2 Bentuk Laporan */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <span className="font-bold text-slate-600">Pilih Bentuk Laporan:</span>
              <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setReportPdfFormat('modern');
                    setPdfDownloadInfo(null);
                    setPrintFeedback(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                    reportPdfFormat === 'modern'
                      ? 'bg-white text-amber-700 shadow-xs border border-amber-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Format Modern (Logo & Kartu)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportPdfFormat('table');
                    setPdfDownloadInfo(null);
                    setPrintFeedback(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
                    reportPdfFormat === 'table'
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-300'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Format Tabel Formal (Akuntansi)</span>
                </button>
              </div>
            </div>

            {pdfDownloadInfo && (
              <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    PDF <strong className="font-mono">{pdfDownloadInfo.fileName}</strong> siap! Cek folder Downloads Anda.
                  </span>
                </div>
                <a
                  href={pdfDownloadInfo.url}
                  download={pdfDownloadInfo.fileName}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1 text-[11px]"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh Ulang</span>
                </a>
              </div>
            )}

            {printFeedback && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] text-amber-900 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{printFeedback}</span>
              </div>
            )}

            <div
              id="printable-pnl-report"
              data-print-html={
                reportPdfFormat === 'table'
                  ? `
                    <div class="header">
                      <div>
                        <div class="store-name">${(storeSettings?.storeName || 'Toko Material').replace(/</g, '&lt;')}</div>
                        ${storeSettings?.tagline ? `<div class="muted">${storeSettings.tagline.replace(/</g, '&lt;')}</div>` : ''}
                        <div class="muted">${(storeSettings?.address || '-').replace(/</g, '&lt;')} | WA: ${(storeSettings?.phone || '-').replace(/</g, '&lt;')}</div>
                      </div>
                      <div style="text-align:right">
                        <div style="font-weight:800;font-size:13px;color:#b45309">LAPORAN LABA RUGI</div>
                        <div class="muted" style="margin-top:3px">Periode: <strong>${getPeriodLabel()}</strong></div>
                        <div class="muted">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
                      </div>
                    </div>
                    <table class="formal-table">
                      <thead>
                        <tr>
                          <th>Komponen Laporan Laba Rugi</th>
                          <th class="right">Nominal (Rp)</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr class="formal-section-row"><td colspan="2">1. PENDAPATAN OPERASIONAL</td></tr>
                        <tr><td>Penjualan Bersih (${filteredSales.length} Nota)</td><td class="right">${formatRupiah(totalRevenue)}</td></tr>
                        <tr class="formal-section-row"><td colspan="2">2. HARGA POKOK PENJUALAN (HPP)</td></tr>
                        <tr><td>Beban Pokok Material Terjual</td><td class="right">(${formatRupiah(totalCogs)})</td></tr>
                        <tr class="formal-gross-row"><td>LABA KOTOR (GROSS PROFIT)</td><td class="right">${formatRupiah(grossProfit)}</td></tr>
                        <tr class="formal-section-row"><td colspan="2">3. BEBAN OPERASIONAL TOKO</td></tr>
                        ${
                          Object.keys(expenseCatMap).length === 0
                            ? `<tr><td>Belum ada pengeluaran operasional dicatat</td><td class="right">${formatRupiah(0)}</td></tr>`
                            : Object.entries(expenseCatMap)
                                .map(([cat, val]) => `<tr><td>- ${cat.replace(/</g, '&lt;')}</td><td class="right">(${formatRupiah(val)})</td></tr>`)
                                .join('')
                        }
                        <tr><td>Total Beban Operasional</td><td class="right">(${formatRupiah(totalExpenses)})</td></tr>
                        <tr class="${netProfit >= 0 ? 'formal-net-positive' : 'formal-net-negative'}">
                          <td>LABA BERSIH AKHIR (NET PROFIT)</td>
                          <td class="right">${formatRupiah(netProfit)}</td>
                        </tr>
                      </tbody>
                    </table>
                    <div class="formal-footer">Margin Kotor: ${grossMarginPercent}%  |  Margin Bersih: ${netMarginPercent}%</div>
                  `
                  : `
                    <div class="header">
                      <div>
                        <div style="display:flex;align-items:center;gap:8px;">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>
                          <div class="store-name">${(storeSettings?.storeName || 'Toko Material').replace(/</g, '&lt;')}</div>
                        </div>
                        ${storeSettings?.tagline ? `<div class="muted">${storeSettings.tagline.replace(/</g, '&lt;')}</div>` : ''}
                        <div class="muted">${(storeSettings?.address || '-').replace(/</g, '&lt;')} • WA: ${(storeSettings?.phone || '-').replace(/</g, '&lt;')}</div>
                      </div>
                      <div style="text-align:right">
                        <span class="badge">LAPORAN LABA RUGI</span>
                        <div class="muted" style="margin-top:4px">Periode: <strong>${getPeriodLabel()}</strong></div>
                        <div class="muted">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
                      </div>
                    </div>
                    <div class="kpi-grid">
                      <div class="kpi-box"><div class="kpi-label">Total Pendapatan</div><div class="kpi-val">${formatRupiah(totalRevenue)}</div></div>
                      <div class="kpi-box"><div class="kpi-label">Harga Pokok (HPP)</div><div class="kpi-val">${formatRupiah(totalCogs)}</div></div>
                      <div class="kpi-box"><div class="kpi-label">Laba Bersih Toko</div><div class="kpi-val">${formatRupiah(netProfit)}</div></div>
                    </div>
                    <div class="section-title">1. Pendapatan Operasional</div>
                    <table><tr><td>Penjualan Bersih Toko (${filteredSales.length} Nota)</td><td class="right">${formatRupiah(totalRevenue)}</td></tr></table>
                    <div class="section-title">2. Harga Pokok Penjualan (HPP)</div>
                    <table>
                      <tr><td>Beban Pokok Material Terjual</td><td class="right">(${formatRupiah(totalCogs)})</td></tr>
                      <tr class="subtotal-row"><td>LABA KOTOR (GROSS PROFIT)</td><td class="right">${formatRupiah(grossProfit)}</td></tr>
                    </table>
                    <div class="section-title">3. Beban Operasional Toko</div>
                    <table>
                      ${
                        Object.keys(expenseCatMap).length === 0
                          ? `<tr><td>Belum ada pengeluaran operasional dicatat</td><td class="right">${formatRupiah(0)}</td></tr>`
                          : Object.entries(expenseCatMap)
                              .map(([cat, val]) => `<tr><td>- ${cat.replace(/</g, '&lt;')}</td><td class="right">(${formatRupiah(val)})</td></tr>`)
                              .join('')
                      }
                      <tr class="subtotal-row"><td>Total Beban Operasional</td><td class="right">(${formatRupiah(totalExpenses)})</td></tr>
                    </table>
                    <div class="net-row">
                      <span>LABA BERSIH AKHIR (NET PROFIT)</span>
                      <span style="font-family:monospace">${formatRupiah(netProfit)}</span>
                    </div>
                  `
              }
              className="p-6 space-y-5 text-xs overflow-y-auto flex-1 bg-white"
            >
              {reportPdfFormat === 'table' ? (
                <>
                  {/* Preview Format 2: Tabel Formal Akuntansi */}
                  <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3 gap-4">
                    <div className="space-y-0.5">
                      <h2 className="text-base font-extrabold uppercase text-slate-900">
                        {storeSettings?.storeName || 'Toko Material'}
                      </h2>
                      {storeSettings?.tagline && (
                        <p className="text-[11px] text-slate-600">{storeSettings.tagline}</p>
                      )}
                      <p className="text-[11px] text-slate-700 font-mono">
                        {storeSettings?.address || '-'} | WA: {storeSettings?.phone || '-'}
                      </p>
                    </div>
                    <div className="text-right space-y-0.5 shrink-0">
                      <div className="text-sm font-extrabold text-amber-700 uppercase">
                        LAPORAN LABA RUGI
                      </div>
                      <p className="text-[11px] text-slate-700 font-semibold">
                        Periode: {getPeriodLabel()}
                      </p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        Dicetak: {new Date().toLocaleDateString('id-ID')}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden border border-slate-300 rounded-lg">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="text-left px-3 py-2 font-bold border-b border-slate-300">
                            Komponen Laporan Laba Rugi
                          </th>
                          <th className="text-right px-3 py-2 font-bold border-b border-slate-300 w-44">
                            Nominal (Rp)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="bg-slate-100 font-bold text-slate-900">
                          <td colSpan={2} className="px-3 py-2 border-b border-slate-300">
                            1. PENDAPATAN OPERASIONAL
                          </td>
                        </tr>
                        <tr className="bg-white">
                          <td className="px-3 py-2 border-b border-r border-slate-200 text-slate-800">
                            Penjualan Bersih ({filteredSales.length} Nota)
                          </td>
                          <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-bold text-slate-900">
                            {formatRupiah(totalRevenue)}
                          </td>
                        </tr>

                        <tr className="bg-slate-100 font-bold text-slate-900">
                          <td colSpan={2} className="px-3 py-2 border-b border-slate-300">
                            2. HARGA POKOK PENJUALAN (HPP)
                          </td>
                        </tr>
                        <tr className="bg-white">
                          <td className="px-3 py-2 border-b border-r border-slate-200 text-slate-800">
                            Beban Pokok Material Terjual
                          </td>
                          <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-bold text-slate-900">
                            ({formatRupiah(totalCogs)})
                          </td>
                        </tr>
                        <tr className="bg-amber-100 font-bold text-slate-900">
                          <td className="px-3 py-2 border-b border-r border-slate-300">
                            LABA KOTOR (GROSS PROFIT)
                          </td>
                          <td className="px-3 py-2 border-b border-slate-300 text-right font-mono font-bold">
                            {formatRupiah(grossProfit)}
                          </td>
                        </tr>

                        <tr className="bg-slate-100 font-bold text-slate-900">
                          <td colSpan={2} className="px-3 py-2 border-b border-slate-300">
                            3. BEBAN OPERASIONAL TOKO
                          </td>
                        </tr>
                        {Object.keys(expenseCatMap).length === 0 ? (
                          <tr className="bg-white">
                            <td className="px-3 py-2 border-b border-r border-slate-200 text-slate-500 italic">
                              Belum ada pengeluaran operasional dicatat
                            </td>
                            <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-bold text-slate-800">
                              {formatRupiah(0)}
                            </td>
                          </tr>
                        ) : (
                          Object.entries(expenseCatMap).map(([cat, val]) => (
                            <tr key={cat} className="bg-white">
                              <td className="px-3 py-2 border-b border-r border-slate-200 text-slate-800">
                                - {cat}
                              </td>
                              <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-bold text-slate-900">
                                ({formatRupiah(val)})
                              </td>
                            </tr>
                          ))
                        )}
                        <tr className="bg-white font-semibold">
                          <td className="px-3 py-2 border-b border-r border-slate-300 text-slate-800">
                            Total Beban Operasional
                          </td>
                          <td className="px-3 py-2 border-b border-slate-300 text-right font-mono font-bold text-slate-900">
                            ({formatRupiah(totalExpenses)})
                          </td>
                        </tr>

                        <tr className={netProfit >= 0 ? 'bg-emerald-100 text-emerald-950 font-extrabold' : 'bg-rose-100 text-rose-950 font-extrabold'}>
                          <td className="px-3 py-2.5 border-r border-slate-300">
                            LABA BERSIH AKHIR (NET PROFIT)
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {formatRupiah(netProfit)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="text-[11px] text-slate-500 font-mono">
                    Margin Kotor: {grossMarginPercent}%  |  Margin Bersih: {netMarginPercent}%
                  </div>
                </>
              ) : (
                <>
                  {/* Preview Format 1: Modern (Logo & Kartu) */}
                  <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3 gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-5 h-5 text-amber-600" />
                        <h2 className="text-base font-extrabold uppercase text-slate-900">
                          {storeSettings?.storeName || 'Toko Material'}
                        </h2>
                      </div>
                      {storeSettings?.tagline && (
                        <p className="text-[11px] text-slate-600">{storeSettings.tagline}</p>
                      )}
                      <p className="text-[11px] text-slate-700 font-mono">
                        {storeSettings?.address || '-'} • WA: {storeSettings?.phone || '-'}
                      </p>
                    </div>
                    <div className="text-right space-y-0.5 shrink-0">
                      <span className="inline-block px-2 py-0.5 bg-amber-100 text-amber-900 font-mono font-extrabold text-[10px] rounded border border-amber-300 uppercase">
                        Laporan Laba Rugi
                      </span>
                      <p className="text-[11px] text-slate-700 font-semibold pt-0.5">
                        Periode: {getPeriodLabel()}
                      </p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        Dicetak: {new Date().toLocaleDateString('id-ID')}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[10px] font-bold text-emerald-700 uppercase">Total Pendapatan</div>
                      <div className="text-sm font-extrabold font-mono text-emerald-900 mt-1">{formatRupiah(totalRevenue)}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                      <div className="text-[10px] font-bold text-rose-700 uppercase">Harga Pokok (HPP)</div>
                      <div className="text-sm font-extrabold font-mono text-rose-900 mt-1">{formatRupiah(totalCogs)}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                      <div className="text-[10px] font-bold text-indigo-700 uppercase">Laba Bersih Toko</div>
                      <div className="text-sm font-extrabold font-mono text-indigo-900 mt-1">{formatRupiah(netProfit)}</div>
                    </div>
                  </div>

                  <div className="space-y-3 font-mono">
                    <div>
                      <div className="font-sans font-extrabold text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        1. PENDAPATAN OPERASIONAL
                      </div>
                      <div className="flex justify-between py-1.5 px-2.5 bg-slate-50 rounded">
                        <span>Penjualan Bersih ({filteredSales.length} Nota)</span>
                        <span className="font-bold text-emerald-700">{formatRupiah(totalRevenue)}</span>
                      </div>
                    </div>

                    <div>
                      <div className="font-sans font-extrabold text-slate-900 border-b border-slate-200 pb-1 mb-1.5">
                        2. HARGA POKOK PENJUALAN (HPP)
                      </div>
                      <div className="flex justify-between py-1.5 px-2.5">
                        <span>Beban Pokok Material Terjual</span>
                        <span className="font-bold text-rose-700">({formatRupiah(totalCogs)})</span>
                      </div>
                      <div className="flex justify-between py-2 px-2.5 bg-amber-50 border border-amber-200 rounded font-sans font-extrabold text-slate-900 mt-1">
                        <span>LABA KOTOR (GROSS PROFIT)</span>
                        <span className="font-mono text-amber-700">{formatRupiah(grossProfit)}</span>
                      </div>
                    </div>

                    <div>
                      <div className="font-sans font-extrabold text-slate-900 border-b border-slate-200 pb-1 mb-1.5 flex justify-between">
                        <span>3. BEBAN OPERASIONAL TOKO</span>
                        <span className="font-mono text-rose-700">Total: ({formatRupiah(totalExpenses)})</span>
                      </div>
                      {Object.keys(expenseCatMap).length === 0 ? (
                        <div className="py-1.5 px-2.5 text-slate-500 italic font-sans">
                          Belum ada pengeluaran operasional dicatat.
                        </div>
                      ) : (
                        Object.entries(expenseCatMap).map(([cat, val]) => (
                          <div key={cat} className="flex justify-between py-1 px-2.5 border-b border-slate-100">
                            <span>- {cat}</span>
                            <span className="font-bold text-slate-800">({formatRupiah(val)})</span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="pt-3 border-t-2 border-slate-900 flex justify-between items-center font-sans text-sm font-extrabold text-slate-900">
                      <span>LABA BERSIH AKHIR (NET PROFIT)</span>
                      <span
                        className={`font-mono text-base px-3 py-1 rounded-lg ${
                          netProfit >= 0
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-rose-100 text-rose-900 border border-rose-300'
                        }`}
                      >
                        {formatRupiah(netProfit)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
