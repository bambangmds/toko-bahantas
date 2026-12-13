import React, { useMemo, useState } from 'react';
import {
  Archive,
  Plus,
  Search,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  XCircle,
  ClipboardCheck,
  Printer,
  Loader2,
  ListPlus,
  Layers,
  Banknote,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { InventoryCondition, StoreInventoryItem, StoreSettings } from '../types';
import { api, isNoInternetError } from '../services/api';
import { formatRupiah, notifyDataChanged } from '../services/storage';
import { NumericInput } from './NumericInput';

interface InventarisViewProps {
  inventories: StoreInventoryItem[];
  setInventories: (items: StoreInventoryItem[]) => void;
  storeSettings?: StoreSettings | null;
}

const INVENTORY_CATEGORIES = [
  'Mesin & Peralatan',
  'Rak & Furnitur',
  'Elektronik & Kasir',
  'Perlengkapan Gudang',
  'Kendaraan & Angkut',
  'Peralatan Toko',
  'Lain-lain',
];

const INVENTORY_UNITS = ['Unit', 'Buah', 'Set', 'Pasang', 'Lembar', 'Roll'];

const INVENTORY_CONDITIONS: InventoryCondition[] = [
  'Baik',
  'Rusak Ringan',
  'Rusak Berat',
  'Perbaikan',
  'Hilang / Afkir',
];

const getTodayISO = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDateDDMMYYYY = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.trim();
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return dateStr;
};

const generateNextInventoryCode = (
  existingItems: StoreInventoryItem[],
  offset = 0
): string => {
  let maxNum = 0;
  for (const item of existingItems) {
    const match = String(item.code || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const nextNum = maxNum + 1 + offset;
  return `INV-${String(nextNum).padStart(3, '0')}`;
};

function getConditionDisplay(condition: InventoryCondition) {
  switch (condition) {
    case 'Baik':
      return {
        label: 'Baik',
        textClass: 'text-emerald-400',
        Icon: CheckCircle2,
      };
    case 'Rusak Ringan':
      return {
        label: 'Rusak Ringan',
        textClass: 'text-amber-400',
        Icon: AlertTriangle,
      };
    case 'Perbaikan':
      return {
        label: 'Dalam Perbaikan',
        textClass: 'text-sky-400',
        Icon: Wrench,
      };
    case 'Rusak Berat':
      return {
        label: 'Rusak Berat',
        textClass: 'text-rose-400',
        Icon: XCircle,
      };
    case 'Hilang / Afkir':
      return {
        label: 'Hilang / Afkir',
        textClass: 'text-slate-400',
        Icon: XCircle,
      };
  }
}

function getCategoryColorClass(category: string): string {
  switch (category) {
    case 'Mesin & Peralatan':
      return 'text-amber-300';
    case 'Rak & Furnitur':
      return 'text-cyan-300';
    case 'Elektronik & Kasir':
      return 'text-purple-300';
    case 'Perlengkapan Gudang':
      return 'text-emerald-300';
    case 'Kendaraan & Angkut':
      return 'text-sky-300';
    case 'Peralatan Toko':
      return 'text-teal-300';
    default:
      return 'text-indigo-300';
  }
}

interface BatchDraftRow {
  tempId: string;
  code: string;
  name: string;
  category: string;
  qty: number;
  unit: string;
  conditionStatus: InventoryCondition;
  location: string;
  acquisitionPrice: number;
  notes: string;
}

export const InventarisView: React.FC<InventarisViewProps> = ({
  inventories,
  setInventories,
  storeSettings,
}) => {
  const todayISO = getTodayISO();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [conditionFilter, setConditionFilter] = useState<'all' | 'baik' | 'attention'>('all');

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Single Add / Edit Modal
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StoreInventoryItem | null>(null);
  const [isSavingSingle, setIsSavingSingle] = useState(false);
  const [singleModalError, setSingleModalError] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<StoreInventoryItem>>({
    code: '',
    name: '',
    category: INVENTORY_CATEGORIES[0],
    brandModel: '',
    serialNo: '',
    qty: 1,
    unit: 'Unit',
    conditionStatus: 'Baik',
    location: 'Area Toko',
    picName: '',
    purchaseDate: '',
    lastOpnameDate: todayISO,
    acquisitionPrice: 0,
    sourceOpnameRef: `OPN-${todayISO.replace(/-/g, '')}`,
    notes: '',
  });

  // Batch Multi-Item Modal (after Stock Opname)
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchOpnameDate, setBatchOpnameDate] = useState(todayISO);
  const [batchSourceRef, setBatchSourceRef] = useState(`OPN-${todayISO.replace(/-/g, '')}`);
  const [batchRows, setBatchRows] = useState<BatchDraftRow[]>([]);
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  // Quick Opname / Condition Check Modal
  const [checkTarget, setCheckTarget] = useState<StoreInventoryItem | null>(null);
  const [checkQty, setCheckQty] = useState<number>(1);
  const [checkCondition, setCheckCondition] = useState<InventoryCondition>('Baik');
  const [checkLocation, setCheckLocation] = useState<string>('Area Toko');
  const [checkDate, setCheckDate] = useState<string>(todayISO);
  const [checkRef, setCheckRef] = useState<string>('');
  const [checkNotes, setCheckNotes] = useState<string>('');
  const [isSavingCheck, setIsSavingCheck] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<StoreInventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(INVENTORY_CATEGORIES);
    inventories.forEach((item) => {
      if (item.category?.trim()) set.add(item.category.trim());
    });
    return Array.from(set);
  }, [inventories]);

  const filteredInventories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return inventories.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (conditionFilter === 'baik' && item.conditionStatus !== 'Baik') {
        return false;
      }
      if (conditionFilter === 'attention' && item.conditionStatus === 'Baik') {
        return false;
      }
      if (q) {
        const haystacks = [
          item.code,
          item.name,
          item.category,
          item.brandModel,
          item.serialNo,
          item.location,
          item.picName,
          item.sourceOpnameRef,
          item.notes,
        ];
        return haystacks.some((val) => String(val || '').toLowerCase().includes(q));
      }
      return true;
    });
  }, [inventories, searchTerm, categoryFilter, conditionFilter]);

  const summary = useMemo(() => {
    let totalUnits = 0;
    let totalAssetValue = 0;
    let goodItems = 0;
    let goodUnits = 0;
    let attentionItems = 0;

    for (const item of inventories) {
      const qty = Number(item.qty) || 0;
      const price = Number(item.acquisitionPrice) || 0;
      totalUnits += qty;
      totalAssetValue += qty * price;
      if (item.conditionStatus === 'Baik') {
        goodItems += 1;
        goodUnits += qty;
      } else {
        attentionItems += 1;
      }
    }

    return {
      totalItems: inventories.length,
      totalUnits,
      totalAssetValue,
      goodItems,
      goodUnits,
      attentionItems,
    };
  }, [inventories]);

  const filteredTotalValue = useMemo(
    () =>
      filteredInventories.reduce(
        (sum, item) => sum + (Number(item.qty) || 0) * (Number(item.acquisitionPrice) || 0),
        0
      ),
    [filteredInventories]
  );

  // --- Handlers: Single Add / Edit ---
  const handleOpenAdd = () => {
    setEditingItem(null);
    setSingleModalError(null);
    setFormData({
      code: generateNextInventoryCode(inventories, 0),
      name: '',
      category: INVENTORY_CATEGORIES[0],
      brandModel: '',
      serialNo: '',
      qty: 1,
      unit: 'Unit',
      conditionStatus: 'Baik',
      location: 'Area Toko',
      picName: '',
      purchaseDate: '',
      lastOpnameDate: todayISO,
      acquisitionPrice: 0,
      sourceOpnameRef: `OPN-${todayISO.replace(/-/g, '')}`,
      notes: '',
    });
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (item: StoreInventoryItem) => {
    setEditingItem(item);
    setSingleModalError(null);
    setFormData({
      ...item,
      lastOpnameDate: item.lastOpnameDate || todayISO,
    });
    setIsFormModalOpen(true);
  };

  const handleSaveSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingSingle) return;
    setSingleModalError(null);

    const cleanCode = String(formData.code || '').trim();
    const cleanName = String(formData.name || '').trim();
    const qtyNum = Math.round(Number(formData.qty ?? 1));
    const priceNum = Number(formData.acquisitionPrice ?? 0);

    if (!cleanCode) {
      setSingleModalError('Kode inventaris wajib diisi.');
      return;
    }
    if (!cleanName) {
      setSingleModalError('Nama barang inventaris wajib diisi.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      setSingleModalError('Jumlah unit harus berupa angka >= 0.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setSingleModalError('Nilai perolehan per unit harus berupa angka >= 0.');
      return;
    }

    setIsSavingSingle(true);
    try {
      if (editingItem) {
        const updated = await api.updateInventory({
          ...editingItem,
          ...formData,
          code: cleanCode,
          name: cleanName,
          category: String(formData.category || 'Peralatan Toko').trim(),
          qty: qtyNum,
          unit: String(formData.unit || 'Unit').trim(),
          conditionStatus: (formData.conditionStatus || 'Baik') as InventoryCondition,
          location: String(formData.location || 'Area Toko').trim() || 'Area Toko',
          acquisitionPrice: priceNum,
        });
        setInventories(inventories.map((it) => (it.id === updated.id ? updated : it)));
        notifyDataChanged();
        setIsFormModalOpen(false);
        setFeedbackBanner({
          type: 'success',
          message: `Inventaris "${updated.name}" (${updated.code}) berhasil diperbarui.`,
        });
      } else {
        const created = await api.createInventory({
          ...formData,
          code: cleanCode,
          name: cleanName,
          category: String(formData.category || 'Peralatan Toko').trim(),
          qty: qtyNum,
          unit: String(formData.unit || 'Unit').trim(),
          conditionStatus: (formData.conditionStatus || 'Baik') as InventoryCondition,
          location: String(formData.location || 'Area Toko').trim() || 'Area Toko',
          acquisitionPrice: priceNum,
        });
        setInventories([created, ...inventories]);
        notifyDataChanged();
        setIsFormModalOpen(false);
        setFeedbackBanner({
          type: 'success',
          message: `Inventaris "${created.name}" (${created.code}) berhasil dicatat ke MySQL.`,
        });
      }
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      setSingleModalError(err?.message || 'Gagal menyimpan data inventaris ke MySQL.');
    } finally {
      setIsSavingSingle(false);
    }
  };

  // --- Handlers: Batch Entry (Catat Beberapa Inventaris Sekaligus) ---
  const createDraftRow = (offset: number): BatchDraftRow => ({
    tempId: `draft-${Date.now()}-${offset}-${Math.random().toString(36).slice(2, 6)}`,
    code: generateNextInventoryCode(inventories, offset),
    name: '',
    category: INVENTORY_CATEGORIES[0],
    qty: 1,
    unit: 'Unit',
    conditionStatus: 'Baik',
    location: 'Area Toko',
    acquisitionPrice: 0,
    notes: '',
  });

  const handleOpenBatchModal = () => {
    setBatchError(null);
    setBatchOpnameDate(todayISO);
    setBatchSourceRef(`OPN-${todayISO.replace(/-/g, '')}`);
    setBatchRows([createDraftRow(0), createDraftRow(1), createDraftRow(2)]);
    setIsBatchModalOpen(true);
  };

  const handleAddBatchRow = () => {
    setBatchRows((prev) => [...prev, createDraftRow(prev.length)]);
  };

  const handleUpdateBatchRow = <K extends keyof BatchDraftRow>(
    tempId: string,
    field: K,
    value: BatchDraftRow[K]
  ) => {
    setBatchRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveBatchRow = (tempId: string) => {
    setBatchRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.tempId !== tempId)));
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingBatch) return;
    setBatchError(null);

    const filledRows = batchRows.filter((row) => row.name.trim().length > 0);
    if (filledRows.length === 0) {
      setBatchError('Isi minimal 1 baris nama inventaris sebelum menyimpan.');
      return;
    }

    for (let i = 0; i < filledRows.length; i++) {
      const r = filledRows[i];
      if (!r.code.trim()) {
        setBatchError(`Baris "${r.name}": Kode inventaris wajib diisi.`);
        return;
      }
      if (!Number.isFinite(Number(r.qty)) || Number(r.qty) < 0) {
        setBatchError(`Baris "${r.name}": Jumlah unit tidak valid.`);
        return;
      }
    }

    setIsSavingBatch(true);
    try {
      const res = await api.createInventoriesBatch({
        defaultOpnameDate: batchOpnameDate || todayISO,
        defaultSourceRef: batchSourceRef.trim() || undefined,
        items: filledRows.map((r) => ({
          code: r.code.trim(),
          name: r.name.trim(),
          category: r.category,
          qty: Math.round(Number(r.qty) || 0),
          unit: r.unit,
          conditionStatus: r.conditionStatus,
          location: r.location.trim() || 'Area Toko',
          acquisitionPrice: Number(r.acquisitionPrice) || 0,
          notes: r.notes.trim(),
        })),
      });

      setInventories([...res.items, ...inventories]);
      notifyDataChanged();
      setIsBatchModalOpen(false);
      setFeedbackBanner({
        type: 'success',
        message: `${res.count} barang inventaris hasil pengecekan toko berhasil disimpan ke database MySQL.`,
      });
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      setBatchError(err?.message || 'Gagal menyimpan daftar inventaris sekaligus ke MySQL.');
    } finally {
      setIsSavingBatch(false);
    }
  };

  // --- Handlers: Quick Opname Check ---
  const handleOpenCheck = (item: StoreInventoryItem) => {
    setCheckTarget(item);
    setCheckQty(item.qty);
    setCheckCondition(item.conditionStatus);
    setCheckLocation(item.location || 'Area Toko');
    setCheckDate(todayISO);
    setCheckRef(item.sourceOpnameRef || `OPN-${todayISO.replace(/-/g, '')}`);
    setCheckNotes(item.notes || '');
    setCheckError(null);
  };

  const handleSaveCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkTarget || isSavingCheck) return;
    setCheckError(null);

    if (!Number.isFinite(Number(checkQty)) || Number(checkQty) < 0) {
      setCheckError('Jumlah unit fisik harus >= 0.');
      return;
    }

    setIsSavingCheck(true);
    try {
      const updated = await api.checkInventoryOpname(checkTarget.id, {
        qty: Math.round(Number(checkQty)),
        conditionStatus: checkCondition,
        location: checkLocation.trim() || 'Area Toko',
        lastOpnameDate: checkDate || todayISO,
        sourceOpnameRef: checkRef.trim() || undefined,
        notes: checkNotes.trim(),
      });
      setInventories(inventories.map((it) => (it.id === updated.id ? updated : it)));
      notifyDataChanged();
      setCheckTarget(null);
      setFeedbackBanner({
        type: 'success',
        message: `Kondisi inventaris "${updated.name}" diperbarui (${updated.conditionStatus}, ${updated.qty} ${updated.unit}).`,
      });
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      setCheckError(err?.message || 'Gagal menyimpan hasil cek kondisi inventaris.');
    } finally {
      setIsSavingCheck(false);
    }
  };

  // --- Handlers: Delete ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await api.deleteInventory(deleteTarget.id);
      setInventories(inventories.filter((it) => it.id !== deleteTarget.id));
      notifyDataChanged();
      setFeedbackBanner({
        type: 'success',
        message: `Inventaris "${deleteTarget.name}" (${deleteTarget.code}) telah dihapus.`,
      });
      setDeleteTarget(null);
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      setFeedbackBanner({
        type: 'error',
        message: err?.message || 'Gagal menghapus data inventaris dari MySQL.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Handler: Export PDF Daftar Inventaris ---
  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const storeName = (storeSettings?.storeName || 'TOKO BAHAN TAS').toUpperCase();
    const storeMeta = [
      storeSettings?.address || 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455',
      storeSettings?.phone ? `Telp/WA: ${storeSettings.phone}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(storeName, 14, 14);
    if (storeMeta) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(storeMeta, 14, 19);
    }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('DAFTAR INVENTARIS & ASET TOKO (HASIL PENDATAAN / OPNAME)', 14, 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Tanggal Cetak: ${formatDateDDMMYYYY(todayISO)}`, 14, 32);
    doc.text(
      `Total Item: ${filteredInventories.length} jenis · Total Nilai Aset: ${formatRupiah(filteredTotalValue)}`,
      14,
      36.5
    );

    const rows = filteredInventories.map((item, idx) => [
      String(idx + 1),
      item.code,
      item.brandModel ? `${item.name}\n(${item.brandModel})` : item.name,
      item.category,
      `${item.qty} ${item.unit}`,
      item.conditionStatus,
      item.location || '-',
      item.lastOpnameDate ? formatDateDDMMYYYY(item.lastOpnameDate) : '-',
      formatRupiah((Number(item.qty) || 0) * (Number(item.acquisitionPrice) || 0)),
      item.notes || '-',
    ]);

    autoTable(doc, {
      startY: 40,
      head: [
        [
          'No',
          'Kode',
          'Nama Inventaris / Merk',
          'Kategori',
          'Jumlah',
          'Kondisi',
          'Lokasi',
          'Tgl Opname',
          'Nilai Aset (Rp)',
          'Catatan',
        ],
      ],
      body: rows,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 22 },
        2: { cellWidth: 50 },
        3: { cellWidth: 32 },
        4: { cellWidth: 20, halign: 'right' },
        5: { cellWidth: 24 },
        6: { cellWidth: 28 },
        7: { cellWidth: 22, halign: 'center' },
        8: { cellWidth: 28, halign: 'right' },
        9: { cellWidth: 34 },
      },
      margin: { left: 14, right: 14 },
    });

    const finalY = ((doc as any).lastAutoTable?.finalY || 120) + 10;
    const signY = finalY > 175 ? (doc.addPage(), 25) : finalY;
    doc.setFontSize(8.5);
    doc.text('Petugas Opname / Gudang,', 45, signY, { align: 'center' });
    doc.text('Mengetahui, Pemilik Toko', 235, signY, { align: 'center' });
    doc.text('( ______________________ )', 45, signY + 16, { align: 'center' });
    doc.text('( ______________________ )', 235, signY + 16, { align: 'center' });

    doc.save(`Daftar-Inventaris-Toko-${todayISO}.pdf`);
  };

  return (
    <div className="space-y-6">
      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 shadow-sm ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-700/70 text-emerald-200'
              : 'bg-rose-950/90 border-rose-700/70 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-Column Vibrant Summary Cards (Matching DashboardView) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-700 to-blue-900 text-white shadow-md shadow-blue-700/20 border border-blue-400/30 transition-transform duration-200 hover:scale-[1.01] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-blue-100 uppercase tracking-wider font-mono">
              Total Jenis &amp; Unit
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <Archive className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight tabular-nums">
              {summary.totalItems}{' '}
              <span className="text-sm font-bold text-blue-100">jenis</span>
            </div>
            <p className="text-xs text-blue-100 pt-1 font-mono tabular-nums">
              {summary.totalUnits} unit terdata di toko
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-700 text-white shadow-md shadow-amber-600/20 border border-amber-400/30 transition-transform duration-200 hover:scale-[1.01] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-100 uppercase tracking-wider font-mono">
              Estimasi Nilai Aset
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <Banknote className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight tabular-nums">
              {formatRupiah(summary.totalAssetValue)}
            </div>
            <p className="text-xs text-amber-100 pt-1">
              Berdasarkan harga perolehan
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white shadow-md shadow-emerald-700/20 border border-emerald-500/30 transition-transform duration-200 hover:scale-[1.01] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-100 uppercase tracking-wider font-mono">
              Kondisi Baik
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight tabular-nums">
              {summary.goodItems}{' '}
              <span className="text-sm font-bold text-emerald-100">item</span>
            </div>
            <p className="text-xs text-emerald-100 pt-1 font-mono tabular-nums">
              {summary.goodUnits} unit siap pakai
            </p>
          </div>
        </div>

        <div
          className={`p-5 rounded-2xl text-white shadow-md transition-transform duration-200 hover:scale-[1.01] space-y-3 ${
            summary.attentionItems > 0
              ? 'bg-gradient-to-br from-rose-600 via-rose-700 to-red-900 shadow-rose-700/20 border border-rose-400/30'
              : 'bg-gradient-to-br from-purple-600 via-purple-700 to-pink-800 shadow-purple-700/20 border border-purple-400/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-white/90 uppercase tracking-wider font-mono">
              Perlu Perhatian
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center backdrop-blur-xs">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono text-white tracking-tight tabular-nums">
              {summary.attentionItems}{' '}
              <span className="text-sm font-bold text-white/85">item</span>
            </div>
            <p className="text-xs text-white/85 pt-1">
              Rusak ringan, perbaikan, atau hilang
            </p>
          </div>
        </div>
      </div>

      {/* Toolbar: Search, Category & Condition Filter, Vibrant Action Buttons */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari kode, nama inventaris, lokasi, atau catatan..."
              className="w-full pl-10 pr-3 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-100 placeholder:text-amber-300/60 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter kategori inventaris"
            className="px-3.5 py-2.5 text-xs font-bold rounded-xl bg-indigo-950/90 border border-indigo-500/80 text-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-400 shadow-md cursor-pointer"
          >
            <option value="all">Semua Kategori ({inventories.length})</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-700 rounded-xl shadow-md">
            <button
              type="button"
              onClick={() => setConditionFilter('all')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                conditionFilter === 'all'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Semua
            </button>
            <button
              type="button"
              onClick={() => setConditionFilter('baik')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                conditionFilter === 'baik'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-emerald-300'
              }`}
            >
              Kondisi Baik
            </button>
            <button
              type="button"
              onClick={() => setConditionFilter('attention')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                conditionFilter === 'attention'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-rose-300'
              }`}
            >
              Perlu Perhatian
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredInventories.length === 0}
            className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md shadow-sky-900/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Daftar PDF</span>
          </button>

          <button
            type="button"
            onClick={handleOpenBatchModal}
            className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md shadow-emerald-900/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ListPlus className="w-4 h-4" />
            <span>Catat Banyak Sekaligus</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md shadow-amber-900/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Inventaris</span>
          </button>
        </div>
      </div>

      {/* Main Inventory Table (Signature Modern Dark Indigo/Slate Card) */}
      <div className="bg-slate-950 rounded-2xl border border-indigo-500/30 shadow-xl overflow-hidden">
        <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950/85 to-slate-900 border-b border-indigo-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5 font-extrabold text-white">
            <div className="p-1.5 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/25">
              <Archive className="w-4 h-4" />
            </div>
            <span>Daftar Inventaris &amp; Aset Toko</span>
            <span aria-hidden="true" className="text-indigo-400">·</span>
            <span className="font-mono tabular-nums font-bold text-cyan-300">
              {filteredInventories.length} item
            </span>
          </div>
          <div className="text-xs text-slate-300 font-mono tabular-nums">
            Nilai terfilter:{' '}
            <strong className="text-amber-300 font-extrabold">
              {formatRupiah(filteredTotalValue)}
            </strong>
          </div>
        </div>

        {inventories.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-4 bg-gradient-to-b from-slate-950 via-slate-900/60 to-slate-950">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-500/25 flex items-center justify-center">
              <Layers className="w-7 h-7" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h3 className="text-sm font-extrabold text-white">
                Belum Ada Inventaris Toko Tercatat
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Catat peralatan, mesin jahit, meja potong, rak gudang, perangkat kasir, atau aset lainnya yang ditemukan saat stock opname agar terpisah dari stok barang dagangan.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md shadow-amber-900/30 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Inventaris Pertama</span>
              </button>
              <button
                type="button"
                onClick={handleOpenBatchModal}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-all shadow-md shadow-emerald-900/30 cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
                <span>Catat Beberapa Sekaligus</span>
              </button>
            </div>
          </div>
        ) : filteredInventories.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3 bg-slate-950">
            <p className="text-xs text-slate-300">
              Tidak ada data inventaris yang cocok dengan pencarian atau filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setCategoryFilter('all');
                setConditionFilter('all');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-800/95 text-slate-100 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 whitespace-nowrap shadow-xs">
                  <th className="py-2.5 px-3 text-center w-px">No.</th>
                  <th className="py-2.5 px-3">Kode &amp; Nama Inventaris</th>
                  <th className="py-2.5 px-3">Kategori · Lokasi · PIC</th>
                  <th className="py-2.5 px-3 text-right">Jumlah</th>
                  <th className="py-2.5 px-3">Kondisi &amp; Opname</th>
                  <th className="py-2.5 px-3 text-right">Nilai Aset</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
                {filteredInventories.map((item, idx) => {
                  const cond = getConditionDisplay(item.conditionStatus);
                  const CondIcon = cond.Icon;
                  const rowTotalValue = (Number(item.qty) || 0) * (Number(item.acquisitionPrice) || 0);
                  const categoryColor = getCategoryColorClass(item.category);

                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-slate-900/90"
                    >
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-400 align-top">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3 align-top min-w-[200px]">
                        <div className="font-mono text-[11px] text-amber-400 font-bold">
                          {item.code}
                        </div>
                        <div className="font-bold text-slate-100 leading-snug">
                          {item.name}
                        </div>
                        {(item.brandModel || item.serialNo) && (
                          <div className="text-[11px] text-sky-300/90 mt-0.5">
                            {[item.brandModel, item.serialNo ? `SN: ${item.serialNo}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {item.notes && (
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                            {item.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top min-w-[170px]">
                        <div className={`font-bold ${categoryColor}`}>
                          {item.category}
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5">
                          <span>{item.location || 'Area Toko'}</span>
                          {item.picName && (
                            <span className="text-indigo-300"> · PIC: {item.picName}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        <span className="font-extrabold text-cyan-300">{item.qty}</span>{' '}
                        <span className="text-slate-400">{item.unit}</span>
                      </td>

                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1.5 font-bold ${cond.textClass}`}>
                          <CondIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{cond.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          {item.lastOpnameDate
                            ? `Cek: ${formatDateDDMMYYYY(item.lastOpnameDate)}`
                            : 'Belum dicek'}
                          {item.sourceOpnameRef && (
                            <span className="text-indigo-300"> · {item.sourceOpnameRef}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        <div className="font-bold text-amber-300">
                          {formatRupiah(rowTotalValue)}
                        </div>
                        {item.qty > 1 && item.acquisitionPrice > 0 && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            @ {formatRupiah(item.acquisitionPrice)}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right align-top whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenCheck(item)}
                            title="Cek Kondisi / Update Opname"
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 text-[11px] font-bold inline-flex items-center gap-1 transition-colors shadow-xs cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span className="hidden md:inline">Cek</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            title="Edit Inventaris"
                            className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 transition-colors shadow-xs cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Hapus Inventaris"
                            className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white border border-rose-500 transition-colors shadow-xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Single Add / Edit Inventaris */}
      {isFormModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingSingle && setIsFormModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border-b border-indigo-500/30 text-white">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/25">
                  <Archive className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-extrabold tracking-wide">
                  {editingItem ? 'Edit Data Inventaris Toko' : 'Catat Inventaris Toko Baru'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingSingle}
                onClick={() => setIsFormModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSingle} className="p-6 overflow-y-auto space-y-4 text-xs">
              {singleModalError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{singleModalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kode Inventaris *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code || ''}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    placeholder="INV-001"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Barang Inventaris *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name || ''}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="misal: Mesin Jahit Industri, Meja Potong Kain, Rak Besi Gudang"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <select
                    value={formData.category || INVENTORY_CATEGORIES[0]}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Merk / Tipe
                  </label>
                  <input
                    type="text"
                    value={formData.brandModel || ''}
                    onChange={(e) => setFormData({ ...formData, brandModel: e.target.value })}
                    placeholder="misal: Typical GC6-28"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    No. Seri / Identitas
                  </label>
                  <input
                    type="text"
                    value={formData.serialNo || ''}
                    onChange={(e) => setFormData({ ...formData, serialNo: e.target.value })}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah *
                  </label>
                  <NumericInput
                    required
                    min={0}
                    value={formData.qty ?? 1}
                    onValueChange={(v) => setFormData({ ...formData, qty: v === '' ? 0 : v })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Satuan
                  </label>
                  <select
                    value={formData.unit || 'Unit'}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {Array.from(new Set([...INVENTORY_UNITS, ...(formData.unit ? [formData.unit] : [])])).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nilai / Harga Perolehan per Unit (Rp)
                  </label>
                  <NumericInput
                    min={0}
                    value={formData.acquisitionPrice ?? 0}
                    onValueChange={(v) =>
                      setFormData({ ...formData, acquisitionPrice: v === '' ? 0 : v })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kondisi Saat Ini
                  </label>
                  <select
                    value={formData.conditionStatus || 'Baik'}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        conditionStatus: e.target.value as InventoryCondition,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {INVENTORY_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Penempatan
                  </label>
                  <input
                    type="text"
                    value={formData.location || ''}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    placeholder="Area Kasir / Gudang / Meja Potong"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Penanggung Jawab (PIC)
                  </label>
                  <input
                    type="text"
                    value={formData.picName || ''}
                    onChange={(e) => setFormData({ ...formData, picName: e.target.value })}
                    placeholder="Nama staf / bagian"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Perolehan / Beli
                  </label>
                  <input
                    type="date"
                    value={formData.purchaseDate || ''}
                    onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Opname / Cek
                  </label>
                  <input
                    type="date"
                    value={formData.lastOpnameDate || ''}
                    onChange={(e) => setFormData({ ...formData, lastOpnameDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ref. Dokumen Opname
                  </label>
                  <input
                    type="text"
                    value={formData.sourceOpnameRef || ''}
                    onChange={(e) => setFormData({ ...formData, sourceOpnameRef: e.target.value })}
                    placeholder="misal: OPN-20261213"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan / Temuan Opname
                </label>
                <textarea
                  rows={2}
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Catatan kondisi fisik, kelengkapan aksesori, atau rencana perawatan..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingSingle}
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingSingle}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white font-extrabold inline-flex items-center gap-1.5 shadow-md shadow-amber-900/20 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingSingle && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isSavingSingle ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Inventaris'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Batch Entry (Catat Beberapa Inventaris Sekaligus) */}
      {isBatchModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingBatch && setIsBatchModalOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-slate-900 via-emerald-950/90 to-slate-900 border-b border-emerald-500/30 text-white">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/25">
                  <ListPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold tracking-wide">
                    Catat Beberapa Inventaris Sekaligus (Hasil Stock Opname)
                  </h3>
                  <p className="text-xs text-emerald-100/80 mt-0.5">
                    Input beberapa barang inventaris yang ditemukan di toko dalam satu kali simpan ke MySQL. Baris dengan nama kosong otomatis dilewati.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingBatch}
                onClick={() => setIsBatchModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBatch} className="flex-1 flex flex-col overflow-hidden text-xs">
              <div className="p-4 sm:px-6 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Tanggal Opname
                    </label>
                    <input
                      type="date"
                      value={batchOpnameDate}
                      onChange={(e) => setBatchOpnameDate(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      No. Referensi Opname
                    </label>
                    <input
                      type="text"
                      value={batchSourceRef}
                      onChange={(e) => setBatchSourceRef(e.target.value)}
                      placeholder="OPN-20261213"
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddBatchRow}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-700 hover:from-indigo-500 hover:to-blue-600 text-white font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Baris</span>
                </button>
              </div>

              {batchError && (
                <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{batchError}</span>
                </div>
              )}

              <div className="flex-1 overflow-auto p-4 sm:px-6 custom-scrollbar">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="text-[11px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 pr-2 w-28">Kode *</th>
                      <th className="py-2 px-2">Nama Inventaris *</th>
                      <th className="py-2 px-2 w-40">Kategori</th>
                      <th className="py-2 px-2 w-20">Jml</th>
                      <th className="py-2 px-2 w-24">Satuan</th>
                      <th className="py-2 px-2 w-32">Kondisi</th>
                      <th className="py-2 px-2 w-32">Lokasi</th>
                      <th className="py-2 px-2 w-32">Nilai/Unit (Rp)</th>
                      <th className="py-2 px-2 w-36">Catatan</th>
                      <th className="py-2 pl-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {batchRows.map((row) => (
                      <tr key={row.tempId}>
                        <td className="py-2 pr-2">
                          <input
                            type="text"
                            value={row.code}
                            onChange={(e) => handleUpdateBatchRow(row.tempId, 'code', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => handleUpdateBatchRow(row.tempId, 'name', e.target.value)}
                            placeholder="Nama barang inventaris..."
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={row.category}
                            onChange={(e) => handleUpdateBatchRow(row.tempId, 'category', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          >
                            {availableCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0}
                            value={row.qty}
                            onValueChange={(v) =>
                              handleUpdateBatchRow(row.tempId, 'qty', v === '' ? 0 : v)
                            }
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-right"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={row.unit}
                            onChange={(e) => handleUpdateBatchRow(row.tempId, 'unit', e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          >
                            {INVENTORY_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <select
                            value={row.conditionStatus}
                            onChange={(e) =>
                              handleUpdateBatchRow(
                                row.tempId,
                                'conditionStatus',
                                e.target.value as InventoryCondition
                              )
                            }
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          >
                            {INVENTORY_CONDITIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.location}
                            onChange={(e) =>
                              handleUpdateBatchRow(row.tempId, 'location', e.target.value)
                            }
                            placeholder="Lokasi..."
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <NumericInput
                            min={0}
                            value={row.acquisitionPrice}
                            onValueChange={(v) =>
                              handleUpdateBatchRow(
                                row.tempId,
                                'acquisitionPrice',
                                v === '' ? 0 : v
                              )
                            }
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-right"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) =>
                              handleUpdateBatchRow(row.tempId, 'notes', e.target.value)
                            }
                            placeholder="Catatan..."
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            disabled={batchRows.length <= 1}
                            onClick={() => handleRemoveBatchRow(row.tempId)}
                            title="Hapus baris"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {batchRows.filter((r) => r.name.trim()).length} baris siap disimpan
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isSavingBatch}
                    onClick={() => setIsBatchModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingBatch}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-extrabold inline-flex items-center gap-1.5 shadow-md shadow-emerald-900/20 disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingBatch && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{isSavingBatch ? 'Menyimpan...' : 'Simpan Semua ke MySQL'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Quick Opname / Cek Kondisi Inventaris */}
      {checkTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingCheck && setCheckTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-md rounded-2xl border border-emerald-500/30 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-r from-slate-900 via-emerald-950/90 to-slate-900 border-b border-emerald-500/30 text-white">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">Update Cek Kondisi / Opname</h3>
                  <p className="text-xs text-emerald-100/80 mt-0.5">
                    {checkTarget.code} · {checkTarget.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingCheck}
                onClick={() => setCheckTarget(null)}
                aria-label="Tutup modal"
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCheck} className="p-6 space-y-3.5 text-xs">
              {checkError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{checkError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah Fisik ({checkTarget.unit})
                  </label>
                  <NumericInput
                    min={0}
                    value={checkQty}
                    onValueChange={(v) => setCheckQty(v === '' ? 0 : v)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kondisi Terakhir
                  </label>
                  <select
                    value={checkCondition}
                    onChange={(e) => setCheckCondition(e.target.value as InventoryCondition)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  >
                    {INVENTORY_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Penempatan
                  </label>
                  <input
                    type="text"
                    value={checkLocation}
                    onChange={(e) => setCheckLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Pengecekan
                  </label>
                  <input
                    type="date"
                    value={checkDate}
                    onChange={(e) => setCheckDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Referensi Opname
                </label>
                <input
                  type="text"
                  value={checkRef}
                  onChange={(e) => setCheckRef(e.target.value)}
                  placeholder="misal: OPN-20261213"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Kondisi
                </label>
                <textarea
                  rows={2}
                  value={checkNotes}
                  onChange={(e) => setCheckNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isSavingCheck}
                  onClick={() => setCheckTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingCheck}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white font-extrabold inline-flex items-center gap-1.5 shadow-md shadow-emerald-900/20 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingCheck && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Hasil Cek</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Konfirmasi Hapus Inventaris */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-md rounded-2xl border border-rose-500/30 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 px-6 py-4 bg-gradient-to-r from-slate-900 via-rose-950/90 to-slate-900 border-b border-rose-500/30 text-white">
              <div className="p-2 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-md shadow-rose-500/25 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold">Hapus Data Inventaris?</h3>
                <p className="text-xs text-rose-100/80 leading-relaxed">
                  Data inventaris ini akan dihapus permanen dari tabel <code className="font-mono text-amber-300">inventories</code> MySQL.
                </p>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Kode</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{deleteTarget.code}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Nama</span>
                  <span className="font-semibold text-right">{deleteTarget.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Jumlah &amp; Lokasi</span>
                  <span className="font-mono">
                    {deleteTarget.qty} {deleteTarget.unit} · {deleteTarget.location}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md shadow-rose-900/20 disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Ya, Hapus</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
