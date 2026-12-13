import React, { useMemo, useState } from 'react';
import { 
  Boxes, 
  Search, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  SlidersHorizontal, 
  ArrowUpRight, 
  ArrowDownRight, 
  RefreshCw,
  X,
  FileText,
  ClipboardCheck,
  Printer,
  Calendar,
  CheckCheck,
  RotateCcw,
  Save,
  Archive
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Product, StockMutation, StoreSettings } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api } from '../services/api';
import { NumericInput } from './NumericInput';

interface StokBarangViewProps {
  products: Product[];
  setProducts: (p: Product[]) => void;
  mutations: StockMutation[];
  setMutations: (m: StockMutation[]) => void;
  storeSettings?: StoreSettings | null;
  onOpenInventaris?: () => void;
}

interface SavedBatchSnapshot {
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
}

const getTodayLocalISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDateDDMMYYYY = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    const [yyyy, mm, dd] = parts;
    return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
  }
  const d = new Date(dateStr);
  if (!Number.isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return dateStr;
};

export const StokBarangView: React.FC<StokBarangViewProps> = ({
  products,
  setProducts,
  mutations,
  setMutations,
  storeSettings,
  onOpenInventaris,
}) => {
  const todayISO = getTodayLocalISO();
  const [subTab, setSubTab] = useState<'inventory' | 'batch-opname' | 'mutations'>('inventory');
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [selectedMaterialFilter, setSelectedMaterialFilter] = useState<{
    productId?: string;
    productName: string;
  } | null>(null);
  const [mutationSearch, setMutationSearch] = useState('');

  // Batch Stock Opname (Massal / Awal Tahun) State
  const [batchDate, setBatchDate] = useState<string>(todayISO);
  const [batchRefNo, setBatchRefNo] = useState<string>(`OPN-${todayISO.replace(/-/g, '')}`);
  const [batchReason, setBatchReason] = useState<string>('Stock Opname Awal Tahun');
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [batchSearch, setBatchSearch] = useState<string>('');
  const [batchCategory, setBatchCategory] = useState<string>('all');
  const [batchOnlyDiff, setBatchOnlyDiff] = useState<boolean>(false);
  const [batchPhysicalMap, setBatchPhysicalMap] = useState<Record<string, number | ''>>({});
  const [batchItemNotesMap, setBatchItemNotesMap] = useState<Record<string, string>>({});
  const [isConfirmBatchOpen, setIsConfirmBatchOpen] = useState<boolean>(false);
  const [isSavingBatch, setIsSavingBatch] = useState<boolean>(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [lastSavedBatch, setLastSavedBatch] = useState<SavedBatchSnapshot | null>(null);
  
  // Single Stock Opname Modal State
  const [opnameProduct, setOpnameProduct] = useState<Product | null>(null);
  const [realPhysicalStock, setRealPhysicalStock] = useState<number | ''>(0);
  const [opnameReason, setOpnameReason] = useState<string>('Stock Opname Rutin');
  const [opnameNotes, setOpnameNotes] = useState<string>('');
  const [isSavingOpname, setIsSavingOpname] = useState<boolean>(false);
  const [opnameError, setOpnameError] = useState<string | null>(null);
  const [toastBanner, setToastBanner] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  const showToast = (type: 'success' | 'info' | 'error', message: string) => {
    setToastBanner({ type, message });
    window.setTimeout(() => {
      setToastBanner((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (p.description || '').toLowerCase().includes(searchTerm.toLowerCase());
    if (stockFilter === 'low') return matchesSearch && (p.stock <= p.minStock && p.stock > 0);
    if (stockFilter === 'out') return matchesSearch && p.stock === 0;
    return matchesSearch;
  });

  const normalizedMutationSearch = mutationSearch.trim().toLowerCase();

  const filteredMutations = mutations
    .filter((m) => {
      if (selectedMaterialFilter) {
        return (
          (selectedMaterialFilter.productId && m.productId === selectedMaterialFilter.productId) ||
          m.productName.trim().toLowerCase() === selectedMaterialFilter.productName.trim().toLowerCase()
        );
      }
      if (normalizedMutationSearch) {
        return m.productName.toLowerCase().includes(normalizedMutationSearch);
      }
      return true;
    })
    .sort((a, b) => {
      const dateCompare = (a.date || '').localeCompare(b.date || '');
      if (dateCompare !== 0) return dateCompare;
      const createdCompare = (a.createdAt || '').localeCompare(b.createdAt || '');
      if (createdCompare !== 0) return createdCompare;
      return (a.id || '').localeCompare(b.id || '');
    });

  const selectedProductInfo = selectedMaterialFilter
    ? products.find(
        (p) =>
          (selectedMaterialFilter.productId && p.id === selectedMaterialFilter.productId) ||
          p.name.trim().toLowerCase() === selectedMaterialFilter.productName.trim().toLowerCase()
      )
    : undefined;

  const selectedMaterialSummary = selectedMaterialFilter
    ? filteredMutations.reduce(
        (acc, m) => {
          if (m.type === 'masuk') acc.totalIn += Number(m.qty) || 0;
          else if (m.type === 'keluar') acc.totalOut += Number(m.qty) || 0;
          return acc;
        },
        { totalIn: 0, totalOut: 0 }
      )
    : null;

  const selectedMaterialUnit =
    selectedProductInfo?.unit || filteredMutations[0]?.unit || '';

  const handleOpenOpname = (p: Product) => {
    setOpnameProduct(p);
    setRealPhysicalStock(p.stock);
    setOpnameReason('Stock Opname Rutin');
    setOpnameNotes('');
    setOpnameError(null);
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameProduct || isSavingOpname) return;

    if (realPhysicalStock === '' || Number.isNaN(Number(realPhysicalStock)) || Number(realPhysicalStock) < 0) {
      setOpnameError('Masukkan jumlah stok fisik yang valid (minimal 0).');
      return;
    }

    const stockBefore = opnameProduct.stock;
    const stockAfter = Math.max(0, Math.round(Number(realPhysicalStock)));
    const diff = stockAfter - stockBefore;

    if (diff === 0) {
      setOpnameProduct(null);
      showToast('info', `Stok fisik ${opnameProduct.name} sudah sesuai dengan sistem (${stockBefore} ${opnameProduct.unit}).`);
      return;
    }

    setIsSavingOpname(true);
    setOpnameError(null);

    try {
      const res = await api.submitStockOpname({
        productId: opnameProduct.id,
        physicalStock: stockAfter,
        reason: opnameReason,
        notes: opnameNotes.trim() || undefined,
      });

      if (res.unchanged) {
        setOpnameProduct(null);
        showToast('info', `Stok fisik ${opnameProduct.name} sudah sesuai dengan sistem (${res.stockBefore} ${opnameProduct.unit}).`);
        return;
      }

      const updatedProducts = products.map(p => p.id === opnameProduct.id ? {
        ...p,
        stock: res.stockAfter,
        updatedAt: new Date().toISOString()
      } : p);
      setProducts(updatedProducts);

      if (res.mutation) {
        const updatedMutationsList = [res.mutation, ...mutations];
        setMutations(updatedMutationsList);
      }

      notifyDataChanged();

      const productName = opnameProduct.name;
      const productUnit = opnameProduct.unit;
      setOpnameProduct(null);
      showToast(
        'success',
        `Stock Opname ${productName} berhasil disimpan: ${res.stockBefore} → ${res.stockAfter} ${productUnit}.`
      );
    } catch (err: any) {
      console.error('Stock Opname save error:', err);
      setOpnameError(err?.message || 'Gagal menyimpan hasil Stock Opname ke database MySQL.');
    } finally {
      setIsSavingOpname(false);
    }
  };

  // --- Batch Stock Opname Helpers & Computed Values ---
  const productCategoriesList = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const batchComputedRows = useMemo(() => {
    return products.map((p) => {
      const rawVal = batchPhysicalMap[p.id];
      const hasInput = rawVal !== undefined && rawVal !== '' && !Number.isNaN(Number(rawVal)) && Number(rawVal) >= 0;
      const physicalStock = hasInput ? Math.max(0, Math.round(Number(rawVal))) : null;
      const diff = physicalStock !== null ? physicalStock - p.stock : 0;
      const diffValue = diff * (Number(p.buyPrice) || 0);
      return {
        product: p,
        rawVal: rawVal ?? '',
        hasInput,
        physicalStock,
        diff,
        diffValue,
        itemNotes: batchItemNotesMap[p.id] || '',
      };
    });
  }, [products, batchPhysicalMap, batchItemNotesMap]);

  const batchSummary = useMemo(() => {
    let filledCount = 0;
    let diffCount = 0;
    let surplusCount = 0;
    let deficitCount = 0;
    let surplusValue = 0;
    let deficitValue = 0;

    batchComputedRows.forEach((row) => {
      if (row.hasInput) {
        filledCount++;
        if (row.diff !== 0) {
          diffCount++;
          if (row.diff > 0) {
            surplusCount++;
            surplusValue += row.diffValue;
          } else {
            deficitCount++;
            deficitValue += Math.abs(row.diffValue);
          }
        }
      }
    });

    return {
      filledCount,
      diffCount,
      surplusCount,
      deficitCount,
      surplusValue,
      deficitValue,
      netValue: surplusValue - deficitValue,
    };
  }, [batchComputedRows]);

  const batchChangedRows = useMemo(
    () => batchComputedRows.filter((r) => r.hasInput && r.diff !== 0),
    [batchComputedRows]
  );

  const visibleBatchRows = useMemo(() => {
    const q = batchSearch.trim().toLowerCase();
    return batchComputedRows.filter((row) => {
      if (batchCategory !== 'all' && row.product.category !== batchCategory) return false;
      if (batchOnlyDiff && (!row.hasInput || row.diff === 0)) return false;
      if (q) {
        const matchName = row.product.name.toLowerCase().includes(q);
        const matchSku = (row.product.sku || '').toLowerCase().includes(q);
        const matchDesc = (row.product.description || '').toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchDesc) return false;
      }
      return true;
    });
  }, [batchComputedRows, batchCategory, batchOnlyDiff, batchSearch]);

  const handleBatchDateChange = (newDate: string) => {
    setBatchDate(newDate);
    if (newDate && /^OPN-\d{8}$/.test(batchRefNo.trim())) {
      setBatchRefNo(`OPN-${newDate.replace(/-/g, '')}`);
    }
  };

  const handleFillMatchSystem = () => {
    setBatchPhysicalMap((prev) => {
      const next = { ...prev };
      visibleBatchRows.forEach((row) => {
        if (next[row.product.id] === undefined || next[row.product.id] === '') {
          next[row.product.id] = row.product.stock;
        }
      });
      return next;
    });
    setBatchError(null);
  };

  const handleResetBatchInputs = () => {
    setBatchPhysicalMap({});
    setBatchItemNotesMap({});
    setBatchOnlyDiff(false);
    setBatchError(null);
  };

  const handlePrintWorksheetPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const storeName = (storeSettings?.storeName || 'TOKO BAHAN TAS').toUpperCase();
    const storeMeta = [
      storeSettings?.address || 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455',
      storeSettings?.phone ? `Telp/WA: ${storeSettings.phone}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(storeName, 14, 15);
    if (storeMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(storeMeta, 14, 20);
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('LEMBAR KERJA HITUNG FISIK (STOCK OPNAME)', 14, 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`No. Dokumen : ${batchRefNo || '-'}`, 14, 33.5);
    doc.text(`Tanggal     : ${formatDateDDMMYYYY(batchDate)}`, 14, 38);
    doc.text(`Periode     : ${batchReason}`, 110, 33.5);
    doc.text(`Kategori    : ${batchCategory === 'all' ? 'Semua Kategori' : batchCategory} (${visibleBatchRows.length} SKU)`, 110, 38);

    const rows = visibleBatchRows.map((row, idx) => [
      String(idx + 1),
      row.product.sku || '-',
      row.product.name,
      row.product.unit,
      String(row.product.stock),
      '',
      '',
      '',
    ]);

    autoTable(doc, {
      startY: 42,
      head: [['No', 'SKU', 'Nama Bahan / Barang', 'Sat', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Catatan Gudang']],
      body: rows,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42], lineColor: [148, 163, 184], lineWidth: 0.2 },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 23 },
        2: { cellWidth: 56 },
        3: { cellWidth: 13, halign: 'center' },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 18, halign: 'right' },
        6: { cellWidth: 16, halign: 'right' },
        7: { cellWidth: 29 },
      },
      margin: { left: 14, right: 14 },
    });

    const finalY = ((doc as any).lastAutoTable?.finalY || 120) + 12;
    const signY = finalY > 260 ? (doc.addPage(), 25) : finalY;

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Petugas Hitung Gudang,', 28, signY, { align: 'center' });
    doc.text('Admin / Kasir,', 105, signY, { align: 'center' });
    doc.text('Mengetahui, Pemilik Toko', 176, signY, { align: 'center' });

    doc.text('( ______________________ )', 28, signY + 18, { align: 'center' });
    doc.text('( ______________________ )', 105, signY + 18, { align: 'center' });
    doc.text('( ______________________ )', 176, signY + 18, { align: 'center' });

    doc.save(`Lembar-Kerja-Opname-${batchRefNo || batchDate}.pdf`);
  };

  const handlePrintBeritaAcaraPdf = (snapshot?: SavedBatchSnapshot | null) => {
    const isFinal = Boolean(snapshot);
    const docRef = snapshot ? snapshot.referenceNo : batchRefNo || `OPN-${batchDate.replace(/-/g, '')}`;
    const docDate = snapshot ? snapshot.date : batchDate;
    const docReason = snapshot ? snapshot.reason : batchReason;
    const docNotes = snapshot ? snapshot.notes : batchNotes;

    const reportItems = snapshot
      ? snapshot.updatedProducts
      : batchChangedRows.map((r) => ({
          productId: r.product.id,
          productName: r.product.name,
          unit: r.product.unit,
          stockBefore: r.product.stock,
          stockAfter: r.physicalStock ?? r.product.stock,
          diff: r.diff,
          buyPrice: Number(r.product.buyPrice) || 0,
          diffValue: r.diffValue,
        }));

    if (reportItems.length === 0) {
      showToast('info', 'Belum ada barang berselisih untuk dicetak di Berita Acara Stock Opname.');
      return;
    }

    const totalSurplusVal = reportItems.reduce((s, r) => s + (r.diffValue > 0 ? r.diffValue : 0), 0);
    const totalDeficitVal = reportItems.reduce((s, r) => s + (r.diffValue < 0 ? Math.abs(r.diffValue) : 0), 0);
    const netVal = totalSurplusVal - totalDeficitVal;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const storeName = (storeSettings?.storeName || 'TOKO BAHAN TAS').toUpperCase();
    const storeMeta = [
      storeSettings?.address || 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455',
      storeSettings?.phone ? `Telp/WA: ${storeSettings.phone}` : '',
    ]
      .filter(Boolean)
      .join(' • ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(storeName, 14, 15);
    if (storeMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(storeMeta, 14, 20);
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      isFinal ? 'BERITA ACARA PENYESUAIAN STOCK OPNAME' : 'DRAFT BERITA ACARA STOCK OPNAME (BELUM DISIMPAN)',
      14,
      28
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`No. Dokumen : ${docRef}`, 14, 33.5);
    doc.text(`Tanggal     : ${formatDateDDMMYYYY(docDate)}`, 14, 38);
    doc.text(`Alasan      : ${docReason}`, 108, 33.5);
    doc.text(`Jml Berubah : ${reportItems.length} Barang`, 108, 38);
    let tableStartY = 43;
    if (docNotes) {
      doc.text(`Catatan     : ${docNotes}`, 14, 42.5);
      tableStartY = 47;
    }

    autoTable(doc, {
      startY: tableStartY,
      head: [['No', 'Nama Bahan / Barang', 'Sat', 'Sistem', 'Fisik', 'Selisih', 'HPP/Unit', 'Nilai Selisih (Rp)']],
      body: reportItems.map((item, idx) => [
        String(idx + 1),
        item.productName,
        item.unit,
        String(item.stockBefore),
        String(item.stockAfter),
        `${item.diff > 0 ? '+' : ''}${item.diff}`,
        formatRupiah(item.buyPrice),
        `${item.diffValue > 0 ? '+' : item.diffValue < 0 ? '-' : ''}${formatRupiah(Math.abs(item.diffValue))}`,
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 55 },
        2: { cellWidth: 13, halign: 'center' },
        3: { cellWidth: 15, halign: 'right' },
        4: { cellWidth: 15, halign: 'right' },
        5: { cellWidth: 15, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 28, halign: 'right' },
        7: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: 14, right: 14 },
    });

    let y = ((doc as any).lastAutoTable?.finalY || 120) + 6;
    if (y > 245) {
      doc.addPage();
      y = 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`Total Nilai Lebih (+): +${formatRupiah(totalSurplusVal)}`, 14, y);
    doc.text(`Total Nilai Kurang (-): -${formatRupiah(totalDeficitVal)}`, 82, y);
    doc.text(
      `Netto Selisih HPP: ${netVal > 0 ? '+' : netVal < 0 ? '-' : ''}${formatRupiah(Math.abs(netVal))}`,
      196,
      y,
      { align: 'right' }
    );

    const signY = y + 14;
    doc.setFont('helvetica', 'normal');
    doc.text('Petugas Hitung,', 32, signY, { align: 'center' });
    doc.text('Admin / Kasir,', 105, signY, { align: 'center' });
    doc.text('Mengetahui, Pemilik Toko', 174, signY, { align: 'center' });

    doc.text('( ______________________ )', 32, signY + 18, { align: 'center' });
    doc.text('( ______________________ )', 105, signY + 18, { align: 'center' });
    doc.text('( ______________________ )', 174, signY + 18, { align: 'center' });

    doc.save(`Berita-Acara-Opname-${docRef}.pdf`);
  };

  const handleConfirmSaveBatch = async () => {
    if (isSavingBatch) return;

    const filledItems = batchComputedRows
      .filter((r) => r.hasInput && r.physicalStock !== null)
      .map((r) => ({
        productId: r.product.id,
        physicalStock: r.physicalStock as number,
        itemNotes: r.itemNotes || undefined,
      }));

    if (filledItems.length === 0 || batchChangedRows.length === 0) {
      setIsConfirmBatchOpen(false);
      setBatchError('Belum ada barang dengan selisih stok yang perlu disesuaikan.');
      return;
    }

    setIsSavingBatch(true);
    setBatchError(null);

    try {
      const res = await api.submitBatchStockOpname({
        date: batchDate || todayISO,
        referenceNo: batchRefNo.trim() || undefined,
        reason: batchReason,
        notes: batchNotes.trim() || undefined,
        items: filledItems,
      });

      if (res.updatedCount === 0) {
        setIsConfirmBatchOpen(false);
        showToast('info', 'Semua stok fisik yang diisi sudah sesuai dengan stok sistem (tidak ada perubahan).');
        return;
      }

      const updatedStockMap = new Map<string, number>();
      res.updatedProducts.forEach((u) => updatedStockMap.set(u.productId, u.stockAfter));

      const nowIso = new Date().toISOString();
      const updatedProductsList = products.map((p) =>
        updatedStockMap.has(p.id)
          ? { ...p, stock: updatedStockMap.get(p.id) as number, updatedAt: nowIso }
          : p
      );
      setProducts(updatedProductsList);

      if (res.mutations && res.mutations.length > 0) {
        setMutations([...res.mutations, ...mutations]);
      }

      notifyDataChanged();

      setLastSavedBatch({
        referenceNo: res.referenceNo,
        date: res.date,
        reason: res.reason,
        notes: res.notes,
        updatedCount: res.updatedCount,
        unchangedCount: res.unchangedCount,
        updatedProducts: res.updatedProducts,
      });

      setBatchPhysicalMap({});
      setBatchItemNotesMap({});
      setBatchOnlyDiff(false);
      setIsConfirmBatchOpen(false);

      showToast(
        'success',
        `Stock Opname Massal (${res.referenceNo}) berhasil disimpan! ${res.updatedCount} barang telah disesuaikan ke stok fisik riil.`
      );
    } catch (err: any) {
      console.error('Batch Stock Opname save error:', err);
      setBatchError(err?.message || 'Gagal menyimpan Stock Opname Massal ke database MySQL.');
      setIsConfirmBatchOpen(false);
    } finally {
      setIsSavingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {toastBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold shadow-sm ${
            toastBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : toastBanner.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
            )}
            <span>{toastBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastBanner(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      
      {/* Sub Tab Switcher & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Kontrol Stok Material
          </button>
          <button
            type="button"
            onClick={() => setSubTab('batch-opname')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all inline-flex items-center gap-1.5 cursor-pointer ${
              subTab === 'batch-opname'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Stock Opname Massal</span>
            {batchSummary.diffCount > 0 && (
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                subTab === 'batch-opname'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-500 text-slate-950'
              }`}>
                {batchSummary.diffCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mutations')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              subTab === 'mutations'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Kartu Stok & Riwayat Mutasi
          </button>
          {onOpenInventaris && (
            <button
              type="button"
              onClick={onOpenInventaris}
              className="px-3.5 py-2 text-xs font-bold rounded-lg transition-all inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Catat Inventaris Toko</span>
            </button>
          )}
        </div>

        {subTab === 'inventory' && (
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setStockFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                stockFilter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-900 text-slate-600 border border-slate-200 dark:border-slate-800'
              }`}
            >
              Semua ({products.length})
            </button>
            <button
              onClick={() => setStockFilter('low')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                stockFilter === 'low'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-amber-700 border border-amber-200'
              }`}
            >
              Stok Menipis ({products.filter(p => p.stock <= p.minStock && p.stock > 0).length})
            </button>
            <button
              onClick={() => setStockFilter('out')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors ${
                stockFilter === 'out'
                  ? 'bg-rose-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-rose-700 border border-rose-200'
              }`}
            >
              Habis ({products.filter(p => p.stock === 0).length})
            </button>
          </div>
        )}
      </div>

      {subTab === 'inventory' ? (
        /* Inventory Table with Modern Black Aesthetic */
        <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
              Kontrol Stok Material ({filteredProducts.length} SKU)
            </span>
            <span className="text-[11px] text-slate-300 hidden sm:inline">
              Update stok fisik & monitoring batas minimum
            </span>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                  <th className="py-1.5 px-3.5">Material &amp; Keterangan</th>
                  <th className="py-1.5 px-3.5">Kategori & Lokasi</th>
                  <th className="py-1.5 px-3.5 text-center">Batas Min</th>
                  <th className="py-1.5 px-3.5 text-center">Stok Fisik Saat Ini</th>
                  <th className="py-1.5 px-3.5 text-center">Status Stok</th>
                  <th className="py-1.5 px-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
                {filteredProducts.map((p, idx) => {
                  const isLow = p.stock <= p.minStock && p.stock > 0;
                  const isOut = p.stock === 0;

                  return (
                    <tr 
                      key={p.id} 
                      className="transition-colors hover:bg-slate-900/90"
                    >
                      <td className="py-1.5 px-3.5">
                        <div className="font-semibold text-slate-100 leading-tight">{p.name}</div>
                        {p.description?.trim() && (
                          <div className="text-[10.5px] font-sans font-medium text-amber-300 leading-snug mt-0.5">
                            {p.description}
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 px-3.5 text-slate-300">
                        <div className="font-medium text-slate-200">{p.category}</div>
                        <div className="text-[11px] text-slate-400">Lokasi: {p.location || 'Gudang Utama'}</div>
                      </td>
                      <td className="py-1.5 px-3.5 text-center font-mono text-[11.5px] font-medium tabular-nums text-slate-300">
                        {p.minStock} {p.unit}
                      </td>
                      <td className="py-1.5 px-3.5 text-center">
                        <span className="text-[13px] font-semibold font-mono tabular-nums text-amber-400">
                          {p.stock} {p.unit}
                        </span>
                      </td>
                      <td className="py-1.5 px-3.5 text-center">
                        {isOut ? (
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-800 uppercase animate-pulse">
                            Stok Habis
                          </span>
                        ) : isLow ? (
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-800 uppercase">
                            Stok Menipis
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-800/80 uppercase">
                            Aman
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 px-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenOpname(p)}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/80 rounded-lg font-semibold text-xs transition-all shadow-xs cursor-pointer"
                        >
                          Stock Opname
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'batch-opname' ? (
        /* Batch Stock Opname (Massal / Awal Tahun) Workspace */
        <div className="space-y-4">
          {/* Post-Save Success Banner with Berita Acara PDF CTA */}
          {lastSavedBatch && (
            <div className="p-4 rounded-2xl bg-emerald-950/75 border border-emerald-500/50 text-emerald-100 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-extrabold text-sm text-white">
                    Stock Opname Massal Tersimpan — {lastSavedBatch.referenceNo}
                  </div>
                  <div className="text-xs text-emerald-200 mt-0.5">
                    Tanggal {formatDateDDMMYYYY(lastSavedBatch.date)} • {lastSavedBatch.updatedCount} barang disesuaikan ke stok fisik riil
                    {lastSavedBatch.unchangedCount > 0 ? ` (${lastSavedBatch.unchangedCount} barang sudah sesuai)` : ''}.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => handlePrintBeritaAcaraPdf(lastSavedBatch)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Berita Acara PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMaterialFilter(null);
                    setMutationSearch('');
                    setSubTab('mutations');
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/40 text-xs font-bold cursor-pointer transition-colors"
                >
                  Lihat di Kartu Mutasi →
                </button>
                <button
                  type="button"
                  onClick={() => setLastSavedBatch(null)}
                  className="p-1.5 text-emerald-300 hover:text-white rounded-lg"
                  title="Tutup info"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {batchError && (
            <div className="px-4 py-3 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{batchError}</span>
              </div>
              <button type="button" onClick={() => setBatchError(null)} className="text-rose-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Header Form: Tanggal, No. Dokumen, Alasan, Catatan */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 shadow-xl space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-400">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-100">
                    Dokumen Stock Opname Massal (Awal Tahun / Periodik)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Isi stok fisik riil pada barang yang dihitung. Baris yang dikosongkan tidak akan diubah.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handlePrintWorksheetPdf}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Unduh lembar kerja PDF kosong untuk mencatat hasil hitung fisik di gudang"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Cetak Lembar Hitung (PDF)</span>
                </button>
                <button
                  type="button"
                  disabled={batchChangedRows.length === 0}
                  onClick={() => handlePrintBeritaAcaraPdf(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 border border-amber-500/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  title="Cetak draft Berita Acara untuk barang yang berselisih"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Draft Berita Acara</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-amber-400" />
                  <span>Tanggal Opname ({formatDateDDMMYYYY(batchDate)})</span>
                </label>
                <input
                  type="date"
                  value={batchDate}
                  onChange={(e) => handleBatchDateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-slate-100 font-mono font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  No. Dokumen Opname
                </label>
                <input
                  type="text"
                  value={batchRefNo}
                  onChange={(e) => setBatchRefNo(e.target.value)}
                  placeholder="OPN-2027-01"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-amber-300 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Periode / Alasan Opname
                </label>
                <select
                  value={batchReason}
                  onChange={(e) => setBatchReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-slate-100 font-semibold"
                >
                  <option value="Stock Opname Awal Tahun">Stock Opname Awal Tahun</option>
                  <option value="Stock Opname Akhir Tahun">Stock Opname Akhir Tahun</option>
                  <option value="Stock Opname Rutin Bulanan">Stock Opname Rutin Bulanan</option>
                  <option value="Audit Gudang">Audit Gudang</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Catatan Umum (Opsional)
                </label>
                <input
                  type="text"
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  placeholder="Contoh: Hitung fisik tim gudang"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-500 focus:outline-none text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* 4 Live Summary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Diisi Stok Fisik</div>
                <div className="text-base font-extrabold font-mono text-sky-300 mt-0.5">
                  {batchSummary.filledCount} <span className="text-xs font-semibold text-slate-400">/ {products.length} SKU</span>
                </div>
              </div>
              <div className={`px-3.5 py-2.5 rounded-xl border ${
                batchSummary.diffCount > 0
                  ? 'bg-amber-950/40 border-amber-600/50'
                  : 'bg-slate-900 border-slate-800'
              }`}>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-300">Material Berselisih</div>
                <div className="text-base font-extrabold font-mono text-amber-400 mt-0.5">
                  {batchSummary.diffCount} <span className="text-xs font-semibold text-amber-200/80">SKU berubah</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/30 border border-emerald-800/50">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
                  Selisih Lebih ({batchSummary.surplusCount} SKU)
                </div>
                <div className="text-sm font-extrabold font-mono text-emerald-400 mt-0.5">
                  +{formatRupiah(batchSummary.surplusValue)}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/30 border border-rose-800/50">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-rose-300">
                  Selisih Kurang ({batchSummary.deficitCount} SKU)
                </div>
                <div className="text-sm font-extrabold font-mono text-rose-400 mt-0.5">
                  -{formatRupiah(batchSummary.deficitValue)}
                </div>
              </div>
            </div>
          </div>

          {/* Batch Input Table Card */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
            {/* Toolbar */}
            <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 flex-wrap flex-1">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={batchSearch}
                    onChange={(e) => setBatchSearch(e.target.value)}
                    placeholder="Cari Nama Material / SKU..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-amber-950/95 border-2 border-amber-400/90 focus:border-amber-300 focus:ring-2 focus:ring-amber-400/40 focus:outline-none text-amber-100 placeholder:text-amber-300/75 font-bold shadow-sm transition-all"
                  />
                  {batchSearch && (
                    <button
                      type="button"
                      onClick={() => setBatchSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-amber-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={batchCategory}
                  onChange={(e) => setBatchCategory(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 font-semibold text-xs focus:border-amber-500 focus:outline-none"
                >
                  <option value="all">Semua Kategori ({products.length})</option>
                  {productCategoriesList.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setBatchOnlyDiff((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    batchOnlyDiff
                      ? 'bg-amber-600 text-white border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/60'
                  }`}
                >
                  Hanya Berselisih ({batchSummary.diffCount})
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleFillMatchSystem}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-950/70 hover:bg-blue-900 text-blue-200 border border-blue-700/70 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  title="Isi otomatis baris kosong dengan stok sistem saat ini, lalu Anda cukup ubah barang yang berbeda"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Isi Sama Dengan Sistem</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetBatchInputs}
                  disabled={batchSummary.filledCount === 0}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Isian</span>
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-800/95 text-slate-200 text-[10.5px] font-bold uppercase tracking-wider border-b border-slate-700">
                    <th className="py-1.5 px-3">Material & Kategori</th>
                    <th className="py-1.5 px-2.5 text-right whitespace-nowrap w-px">Stok Sistem</th>
                    <th className="py-1.5 px-2.5 text-center whitespace-nowrap w-36">Stok Fisik Riil</th>
                    <th className="py-1.5 px-2.5 text-center whitespace-nowrap w-px">Selisih</th>
                    <th className="py-1.5 px-2.5 text-right whitespace-nowrap w-px">Nilai Selisih (HPP)</th>
                    <th className="py-1.5 px-3 w-48">Catatan Item</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
                  {visibleBatchRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400 italic">
                        {batchOnlyDiff
                          ? 'Belum ada barang dengan selisih stok pada isian saat ini.'
                          : 'Tidak ada barang yang sesuai dengan filter.'}
                      </td>
                    </tr>
                  ) : (
                    visibleBatchRows.map((row) => {
                      const { product: p, rawVal, hasInput, diff, diffValue, itemNotes } = row;
                      const rowHighlight = !hasInput
                        ? ''
                        : diff > 0
                          ? 'bg-emerald-950/20'
                          : diff < 0
                            ? 'bg-rose-950/20'
                            : 'bg-slate-900/40';

                      return (
                        <tr key={p.id} className={`transition-colors hover:bg-slate-900/90 ${rowHighlight}`}>
                          <td className="py-1.5 px-3">
                            <div className="font-semibold text-slate-100 leading-tight">{p.name}</div>
                            <div className="text-[10.5px] text-slate-400 flex items-center gap-2 mt-0.5">
                              <span className="font-mono text-amber-400/90">{p.sku}</span>
                              <span>•</span>
                              <span>{p.category}</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums text-slate-200 whitespace-nowrap">
                            {p.stock} <span className="text-[10.5px] text-slate-400">{p.unit}</span>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <div className="flex items-center gap-1.5 justify-center">
                              <NumericInput
                                min={0}
                                step={1}
                                placeholder="—"
                                darkScheme={true}
                                value={rawVal}
                                onValueChange={(val) => {
                                  setBatchPhysicalMap((prev) => ({ ...prev, [p.id]: val }));
                                  if (batchError) setBatchError(null);
                                }}
                                className={`w-24 px-2.5 py-1 text-right font-mono font-bold text-xs rounded-lg border focus:outline-none focus:ring-2 transition-all ${
                                  !hasInput
                                    ? 'bg-slate-900 border-slate-700 text-slate-200 focus:border-amber-500 focus:ring-amber-500/30'
                                    : diff > 0
                                      ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200 focus:ring-emerald-500/30'
                                      : diff < 0
                                        ? 'bg-rose-950/80 border-rose-500 text-rose-200 focus:ring-rose-500/30'
                                        : 'bg-sky-950/60 border-sky-600/70 text-sky-200 focus:ring-sky-500/30'
                                }`}
                              />
                              <span className="text-[10.5px] font-mono text-slate-400 w-9 truncate">{p.unit}</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-center whitespace-nowrap font-mono">
                            {!hasInput ? (
                              <span className="text-[10.5px] text-slate-500 font-sans italic">Belum diisi</span>
                            ) : diff === 0 ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950/60 text-emerald-300 border border-emerald-800/70">
                                Sesuai (0)
                              </span>
                            ) : diff > 0 ? (
                              <span className="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold bg-emerald-600/25 text-emerald-300 border border-emerald-500/60">
                                +{diff} {p.unit}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10.5px] font-extrabold bg-rose-600/25 text-rose-300 border border-rose-500/60">
                                {diff} {p.unit}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono text-[11.5px] font-bold tabular-nums whitespace-nowrap">
                            {!hasInput || diff === 0 ? (
                              <span className="text-slate-600">Rp 0</span>
                            ) : diffValue > 0 ? (
                              <span className="text-emerald-400">+{formatRupiah(diffValue)}</span>
                            ) : (
                              <span className="text-rose-400">-{formatRupiah(Math.abs(diffValue))}</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              value={itemNotes}
                              onChange={(e) =>
                                setBatchItemNotesMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              placeholder="Opsional (mis. pecah/rusak)"
                              className="w-full px-2 py-1 text-[11px] rounded-lg bg-slate-900 border border-slate-800 focus:border-amber-500 focus:outline-none text-slate-200 placeholder:text-slate-600"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer Action Bar */}
            <div className="px-4 py-3 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300 flex items-center gap-3 flex-wrap">
                <span>
                  Siap disesuaikan: <strong className="text-amber-300 font-mono">{batchSummary.diffCount} barang</strong>
                </span>
                <span className="text-slate-600">|</span>
                <span className="font-mono text-[11.5px]">
                  Netto HPP:{' '}
                  <strong
                    className={
                      batchSummary.netValue > 0
                        ? 'text-emerald-400'
                        : batchSummary.netValue < 0
                          ? 'text-rose-400'
                          : 'text-slate-300'
                    }
                  >
                    {batchSummary.netValue > 0 ? '+' : batchSummary.netValue < 0 ? '-' : ''}
                    {formatRupiah(Math.abs(batchSummary.netValue))}
                  </strong>
                </span>
              </div>

              <button
                type="button"
                disabled={batchSummary.diffCount === 0 || isSavingBatch}
                onClick={() => setIsConfirmBatchOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-lg shadow-emerald-950/50 border border-emerald-400/40 cursor-pointer disabled:cursor-not-allowed transition-all"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Stock Opname Massal ({batchSummary.diffCount} Perubahan)</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Mutations History Table with Modern Black Aesthetic */
        <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
              Kartu Mutasi & Riwayat Stok
              <span className="text-[11px] font-mono font-semibold text-slate-400 normal-case">
                ({filteredMutations.length} mutasi)
              </span>
            </span>

            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-end">
              <div className="relative flex-1 sm:flex-initial sm:w-72">
                <Search className="w-3.5 h-3.5 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mutationSearch}
                  onChange={(e) => {
                    setMutationSearch(e.target.value);
                    if (selectedMaterialFilter) setSelectedMaterialFilter(null);
                  }}
                  placeholder="Cari Nama Material..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-amber-950/95 border-2 border-amber-400/90 focus:border-amber-300 focus:ring-2 focus:ring-amber-400/40 focus:outline-none text-amber-100 placeholder:text-amber-300/75 font-bold shadow-md shadow-amber-950/60 transition-all"
                />
                {mutationSearch && (
                  <button
                    type="button"
                    onClick={() => setMutationSearch('')}
                    title="Hapus pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-amber-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {selectedMaterialFilter ? (
                <button
                  type="button"
                  onClick={() => setSelectedMaterialFilter(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tampilkan Semua</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 hidden lg:inline">
                  Klik nama barang untuk filter khusus
                </span>
              )}
            </div>
          </div>

          {selectedMaterialFilter && selectedMaterialSummary && (
            <div className="px-4 py-2.5 bg-blue-950/40 border-b border-blue-800/50 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-blue-600/30 border border-blue-500/50 text-blue-200 text-[10px] font-bold uppercase tracking-wider">
                  Filter Barang
                </span>
                <span className="font-extrabold text-amber-300 text-sm">
                  {selectedMaterialFilter.productName}
                </span>
                {selectedProductInfo?.sku && (
                  <span className="text-[11px] font-mono text-slate-400">
                    ({selectedProductInfo.sku})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 flex-wrap font-mono text-[11px]">
                <span className="text-emerald-300 font-bold">
                  Masuk: +{selectedMaterialSummary.totalIn} {selectedMaterialUnit}
                </span>
                <span className="text-rose-300 font-bold">
                  Keluar: -{selectedMaterialSummary.totalOut} {selectedMaterialUnit}
                </span>
                {selectedProductInfo && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-700/60 text-amber-300 font-bold">
                    Stok Saat Ini: {selectedProductInfo.stock} {selectedProductInfo.unit}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                  <th className="py-1.5 px-3.5">Tanggal</th>
                  <th className="py-1.5 px-3.5">Bahan / Barang</th>
                  <th className="py-1.5 px-3.5 text-center">Jenis Mutasi</th>
                  <th className="py-1.5 px-3.5 text-center">No. Referensi</th>
                  <th className="py-1.5 px-3.5 text-right">Qty</th>
                  <th className="py-1.5 px-3.5 text-center">Stok (Sebelum → Sesudah)</th>
                  <th className="py-1.5 px-3.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs font-mono tabular-nums">
                {filteredMutations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 italic font-sans">
                      {normalizedMutationSearch
                        ? `Tidak ada riwayat mutasi untuk barang "${mutationSearch.trim()}".`
                        : 'Belum ada riwayat mutasi stok untuk barang ini.'}
                    </td>
                  </tr>
                ) : (
                  filteredMutations.map((mut) => {
                    const isActiveMaterial = Boolean(
                      selectedMaterialFilter &&
                        ((selectedMaterialFilter.productId && mut.productId === selectedMaterialFilter.productId) ||
                          mut.productName.trim().toLowerCase() === selectedMaterialFilter.productName.trim().toLowerCase())
                    );
                    return (
                      <tr 
                        key={mut.id} 
                        className="transition-colors hover:bg-slate-900/90"
                      >
                        <td className="py-1.5 px-3.5 text-[11.5px] font-medium text-slate-300 whitespace-nowrap">
                          {formatDateDDMMYYYY(mut.date)}
                        </td>
                        <td className="py-1.5 px-3.5 font-sans font-semibold">
                          <button
                            type="button"
                            onClick={() => {
                              setMutationSearch('');
                              setSelectedMaterialFilter({
                                productId: mut.productId,
                                productName: mut.productName,
                              });
                            }}
                            title="Klik untuk melihat mutasi khusus barang ini"
                            className={`text-left font-semibold transition-colors cursor-pointer hover:underline underline-offset-2 ${
                              isActiveMaterial
                                ? 'text-amber-300'
                                : 'text-sky-300 hover:text-amber-300'
                            }`}
                          >
                            {mut.productName}
                          </button>
                        </td>
                        <td className="py-1.5 px-3.5 text-center font-sans">
                          <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold uppercase border ${
                            mut.type === 'masuk' 
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/80' 
                              : mut.type === 'keluar' 
                                ? 'bg-rose-950/80 text-rose-300 border-rose-800' 
                                : 'bg-blue-950/60 text-blue-300 border-blue-800/80'
                          }`}>
                            {mut.type}
                          </span>
                        </td>
                        <td className="py-1.5 px-3.5 text-center text-slate-300 font-medium">
                          <span className="px-2 py-0.5 bg-slate-900 rounded font-mono text-[11px] text-amber-400 border border-slate-800">
                            {mut.referenceNo}
                          </span>
                        </td>
                        <td className="py-1.5 px-3.5 text-right font-semibold text-slate-100 text-[12.5px]">
                          {mut.type === 'masuk' ? '+' : mut.type === 'keluar' ? '-' : ''}{mut.qty} {mut.unit}
                        </td>
                        <td className="py-1.5 px-3.5 text-center text-[11.5px] text-slate-300">
                          {mut.stockBefore} → <span className="font-semibold text-slate-100">{mut.stockAfter}</span>
                        </td>
                        <td className="py-1.5 px-3.5 font-sans text-slate-300 max-w-[200px] truncate" title={mut.notes}>
                          {mut.notes}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Opname Modal */}
      {opnameProduct && (() => {
        const hasValidInput =
          realPhysicalStock !== '' &&
          !Number.isNaN(Number(realPhysicalStock)) &&
          Number(realPhysicalStock) >= 0;
        const previewTarget = hasValidInput ? Math.max(0, Math.round(Number(realPhysicalStock))) : opnameProduct.stock;
        const previewDiff = previewTarget - opnameProduct.stock;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-950 text-slate-100 w-full max-w-md rounded-2xl shadow-2xl border border-blue-500/30 ring-1 ring-blue-500/20 overflow-hidden">
              {/* Colored Gradient Header */}
              <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 px-5 py-4 border-b border-blue-500/30 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-400/30 text-blue-300 shrink-0 mt-0.5">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
                      Form Penyesuaian Stok
                    </div>
                    <div className="font-bold text-sm text-white leading-snug">
                      Stock Opname: {opnameProduct.name}
                    </div>
                    {opnameProduct.description?.trim() && (
                      <div className="text-[11px] font-medium text-amber-300 mt-0.5">
                        {opnameProduct.description}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSavingOpname}
                  onClick={() => setOpnameProduct(null)}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveOpname} className="p-5 space-y-3.5 text-xs">
                {opnameError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-700/80 text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{opnameError}</span>
                  </div>
                )}

                <div className="p-3.5 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/60 border border-slate-800 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-slate-400">Stok di Sistem Terdaftar:</div>
                    <div className="text-base font-extrabold font-mono text-amber-400 mt-0.5">
                      {opnameProduct.stock} {opnameProduct.unit}
                    </div>
                  </div>
                  {hasValidInput && (
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400 mb-1">Selisih:</div>
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-lg text-xs font-extrabold font-mono border ${
                          previewDiff > 0
                            ? 'bg-emerald-950/80 border-emerald-700/70 text-emerald-300'
                            : previewDiff < 0
                              ? 'bg-rose-950/80 border-rose-700/70 text-rose-300'
                              : 'bg-slate-800/80 border-slate-700 text-slate-300'
                        }`}
                      >
                        {previewDiff > 0 ? `+${previewDiff}` : previewDiff} {opnameProduct.unit}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Stok Fisik Hasil Hitung Riil ({opnameProduct.unit}) *
                  </label>
                  <NumericInput
                    required
                    min={0}
                    step={1}
                    placeholder="0"
                    darkScheme={true}
                    value={realPhysicalStock}
                    onValueChange={(val) => {
                      setRealPhysicalStock(val);
                      if (opnameError) setOpnameError(null);
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 focus:outline-none rounded-xl font-mono font-bold text-base text-sky-300 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Alasan Penyesuaian
                  </label>
                  <select
                    value={opnameReason}
                    onChange={(e) => setOpnameReason(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 focus:outline-none rounded-xl font-semibold text-slate-100 transition-all"
                  >
                    <option value="Stock Opname Rutin">Stock Opname Rutin Bulan Ini</option>
                    <option value="Kerusakan Material (Pecah/Semen Keras)">Kerusakan Material (Pecah/Semen Keras)</option>
                    <option value="Selisih Hitung Gudang">Selisih Hitung Fisik Gudang</option>
                    <option value="Bonus Dari Supplier">Bonus Tambahan Supplier</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={opnameNotes}
                    onChange={(e) => setOpnameNotes(e.target.value)}
                    placeholder="Contoh: Diperiksa ulang di rak gudang belakang"
                    className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25 focus:outline-none rounded-xl text-slate-100 placeholder:text-slate-500 transition-all"
                  />
                </div>

                <div className="pt-3.5 flex justify-end gap-2.5 border-t border-slate-800/90">
                  <button
                    type="button"
                    disabled={isSavingOpname}
                    onClick={() => setOpnameProduct(null)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 font-semibold transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingOpname}
                    className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg shadow-blue-950/50 border border-blue-400/30 transition-all disabled:opacity-60 flex items-center gap-2 cursor-pointer"
                  >
                    {isSavingOpname && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    {isSavingOpname ? 'Menyimpan...' : 'Simpan Hasil Opname'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal Konfirmasi Simpan Stock Opname Massal */}
      {isConfirmBatchOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-950 text-slate-100 w-full max-w-xl max-h-[88vh] rounded-2xl shadow-2xl border border-emerald-500/40 overflow-hidden flex flex-col">
            <div className="shrink-0 bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 px-5 py-4 border-b border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white/15 border border-white/25 text-white">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-white">Konfirmasi Simpan Stock Opname Massal</h3>
                  <p className="text-[11px] text-emerald-100">
                    Dokumen {batchRefNo || '-'} • Tanggal {formatDateDDMMYYYY(batchDate)} • {batchReason}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingBatch}
                onClick={() => setIsConfirmBatchOpen(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-600/50 text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Stok di database MySQL untuk <strong>{batchChangedRows.length} barang</strong> berikut akan langsung diperbarui sesuai stok fisik riil dan dicatat otomatis pada <strong>Kartu Mutasi</strong>.
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-center">
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] font-sans text-slate-400 uppercase font-bold">Total Berubah</div>
                  <div className="text-sm font-extrabold text-amber-300 mt-0.5">{batchChangedRows.length} SKU</div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-800/50">
                  <div className="text-[10px] font-sans text-emerald-300 uppercase font-bold">Selisih Lebih</div>
                  <div className="text-xs font-extrabold text-emerald-400 mt-0.5">+{formatRupiah(batchSummary.surplusValue)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-950/30 border border-rose-800/50">
                  <div className="text-[10px] font-sans text-rose-300 uppercase font-bold">Selisih Kurang</div>
                  <div className="text-xs font-extrabold text-rose-400 mt-0.5">-{formatRupiah(batchSummary.deficitValue)}</div>
                </div>
              </div>

              <div className="border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-900 text-slate-300 font-bold uppercase text-[10px] border-b border-slate-800">
                      <th className="py-1.5 px-3">Material</th>
                      <th className="py-1.5 px-2 text-right">Sistem → Fisik</th>
                      <th className="py-1.5 px-3 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {batchChangedRows.map((r) => (
                      <tr key={r.product.id} className="bg-slate-950">
                        <td className="py-1.5 px-3 font-semibold text-slate-100">{r.product.name}</td>
                        <td className="py-1.5 px-2 text-right font-mono text-slate-300 whitespace-nowrap">
                          {r.product.stock} → <strong className="text-amber-300">{r.physicalStock}</strong> {r.product.unit}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                          <span className={r.diff > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {r.diff > 0 ? `+${r.diff}` : r.diff} {r.product.unit}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="shrink-0 px-5 py-3.5 bg-slate-900/90 border-t border-slate-800 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingBatch}
                onClick={() => setIsConfirmBatchOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingBatch}
                onClick={handleConfirmSaveBatch}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-60"
              >
                {isSavingBatch && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSavingBatch ? 'Menyimpan ke MySQL...' : 'Ya, Terapkan & Simpan Opname'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
