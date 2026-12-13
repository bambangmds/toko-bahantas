import React, { useState, useRef, useEffect } from 'react';
import { 
  Package, 
  Plus, 
  Search, 
  Filter, 
  Edit3, 
  Trash2, 
  Barcode, 
  X, 
  Check, 
  AlertCircle,
  Building2,
  DollarSign,
  Tag,
  Boxes,
  FileText,
  CheckCircle2,
  Layers,
  ChevronDown,
  Loader2,
  Printer,
  Download,
  Ruler
} from 'lucide-react';
import { Product, ProductCategory, ProductUnit, Supplier, MasterOptionItem } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api } from '../services/api';
import { NumericInput } from './NumericInput';
import { jsPDF } from 'jspdf';
import { encodeCode128B, renderBarcodeSvgString } from '../utils/barcode';

interface MasterBarangViewProps {
  products: Product[];
  suppliers: Supplier[];
  setProducts: (products: Product[]) => void;
  productCategories: MasterOptionItem[];
  productUnits: MasterOptionItem[];
  setProductUnits: (items: MasterOptionItem[]) => void;
  onManageUnits?: () => void;
}

// Helper for category color badges
export const getCategoryBadgeStyle = (category: ProductCategory) => {
  switch (category) {
    case 'Kain & Kanvas':
    case 'Semen & Aditif':
      return 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-800';
    case 'Kulit Sintetis':
    case 'Besi & Baja':
      return 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700';
    case 'Webbing & Tali':
    case 'Pipa & Fitting':
      return 'bg-cyan-100 dark:bg-cyan-950/80 text-cyan-900 dark:text-cyan-300 border-cyan-300 dark:border-cyan-800';
    case 'Resleting & Zipper':
    case 'Cat & Pelapis':
      return 'bg-purple-100 dark:bg-purple-950/80 text-purple-900 dark:text-purple-300 border-purple-300 dark:border-purple-800';
    case 'Busa & Pelapis':
    case 'Kayu & Triplek':
      return 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
    case 'Aksesoris Logam & Plastik':
    case 'Pasir & Batu':
      return 'bg-orange-100 dark:bg-orange-950/80 text-orange-900 dark:text-orange-300 border-orange-300 dark:border-orange-800';
    case 'Benang & Lem':
    case 'Alat Pertukangan':
      return 'bg-teal-100 dark:bg-teal-950/80 text-teal-900 dark:text-teal-300 border-teal-300 dark:border-teal-800';
    case 'Kelistrikan':
      return 'bg-yellow-100 dark:bg-yellow-950/80 text-yellow-900 dark:text-yellow-300 border-yellow-300 dark:border-yellow-800';
    case 'Sanitasi & Atap':
      return 'bg-sky-100 dark:bg-sky-950/80 text-sky-900 dark:text-sky-300 border-sky-300 dark:border-sky-800';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
};

const getCategoryAccent = (category: string) => {
  switch (category) {
    case 'Kain & Kanvas':
    case 'Semen & Aditif':
      return {
        box: 'bg-amber-950/90 border-amber-500 text-amber-200 hover:border-amber-400 shadow-md shadow-amber-950/40',
        dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]',
        activeRow: 'bg-amber-950/80 text-amber-200 border-amber-500/50',
      };
    case 'Kulit Sintetis':
    case 'Besi & Baja':
      return {
        box: 'bg-slate-900 border-slate-400/80 text-slate-100 hover:border-slate-300 shadow-md shadow-slate-950/50',
        dot: 'bg-slate-300 shadow-[0_0_8px_rgba(203,213,225,0.7)]',
        activeRow: 'bg-slate-800 text-slate-100 border-slate-500/60',
      };
    case 'Webbing & Tali':
    case 'Pipa & Fitting':
      return {
        box: 'bg-cyan-950/90 border-cyan-500 text-cyan-200 hover:border-cyan-400 shadow-md shadow-cyan-950/40',
        dot: 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]',
        activeRow: 'bg-cyan-950/80 text-cyan-200 border-cyan-500/50',
      };
    case 'Resleting & Zipper':
    case 'Cat & Pelapis':
      return {
        box: 'bg-purple-950/90 border-purple-500 text-purple-200 hover:border-purple-400 shadow-md shadow-purple-950/40',
        dot: 'bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.8)]',
        activeRow: 'bg-purple-950/80 text-purple-200 border-purple-500/50',
      };
    case 'Busa & Pelapis':
    case 'Kayu & Triplek':
      return {
        box: 'bg-emerald-950/90 border-emerald-500 text-emerald-200 hover:border-emerald-400 shadow-md shadow-emerald-950/40',
        dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]',
        activeRow: 'bg-emerald-950/80 text-emerald-200 border-emerald-500/50',
      };
    case 'Aksesoris Logam & Plastik':
    case 'Pasir & Batu':
      return {
        box: 'bg-orange-950/90 border-orange-500 text-orange-200 hover:border-orange-400 shadow-md shadow-orange-950/40',
        dot: 'bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.8)]',
        activeRow: 'bg-orange-950/80 text-orange-200 border-orange-500/50',
      };
    case 'Benang & Lem':
    case 'Alat Pertukangan':
      return {
        box: 'bg-teal-950/90 border-teal-500 text-teal-200 hover:border-teal-400 shadow-md shadow-teal-950/40',
        dot: 'bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.8)]',
        activeRow: 'bg-teal-950/80 text-teal-200 border-teal-500/50',
      };
    case 'Kelistrikan':
      return {
        box: 'bg-yellow-950/90 border-yellow-500 text-yellow-200 hover:border-yellow-400 shadow-md shadow-yellow-950/40',
        dot: 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.8)]',
        activeRow: 'bg-yellow-950/80 text-yellow-200 border-yellow-500/50',
      };
    case 'Sanitasi & Atap':
      return {
        box: 'bg-sky-950/90 border-sky-500 text-sky-200 hover:border-sky-400 shadow-md shadow-sky-950/40',
        dot: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]',
        activeRow: 'bg-sky-950/80 text-sky-200 border-sky-500/50',
      };
    case 'Lain-lain':
      return {
        box: 'bg-indigo-950/90 border-indigo-500 text-indigo-200 hover:border-indigo-400 shadow-md shadow-indigo-950/40',
        dot: 'bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]',
        activeRow: 'bg-indigo-950/80 text-indigo-200 border-indigo-500/50',
      };
    default:
      return {
        box: 'bg-gradient-to-r from-indigo-950/95 via-slate-900 to-cyan-950/95 border-cyan-500/80 text-cyan-200 hover:border-cyan-400 shadow-md shadow-cyan-950/40',
        dot: 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]',
        activeRow: 'bg-cyan-950/80 text-cyan-200 border-cyan-500/50',
      };
  }
};

export const MasterBarangView: React.FC<MasterBarangViewProps> = ({
  products,
  suppliers,
  setProducts,
  productCategories,
  productUnits,
  setProductUnits,
  onManageUnits,
}) => {
  const activeCategoryNames = productCategories.filter(c => c.isActive).map(c => c.name);
  const filterCategories = Array.from(
    new Set([
      ...activeCategoryNames,
      ...products.map(p => p.category).filter(Boolean),
    ])
  );
  const activeUnitNames = productUnits.filter(u => u.isActive).map(u => u.name);
  const modalCategoryOptions = formDataCategoryList();
  const modalUnitOptions = formDataUnitList();

  function formDataCategoryList() {
    return activeCategoryNames;
  }
  function formDataUnitList() {
    return activeUnitNames;
  }
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [barcodeModalProduct, setBarcodeModalProduct] = useState<Product | null>(null);
  const [barcodeQty, setBarcodeQty] = useState<number>(1);
  const [barcodeLayout, setBarcodeLayout] = useState<'thermal' | 'a4'>('thermal');
  const [isGeneratingBarcodePdf, setIsGeneratingBarcodePdf] = useState(false);
  const [barcodePdfInfo, setBarcodePdfInfo] = useState<{ fileName: string; url: string } | null>(null);
  const [barcodePrintFeedback, setBarcodePrintFeedback] = useState<string | null>(null);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);
  const [marginDraft, setMarginDraft] = useState<{ id: string; value: string; dirty: boolean } | null>(null);
  const [savedMarginId, setSavedMarginId] = useState<string | null>(null);
  const cancelledMarginEditRef = useRef(false);
  const [isSavingMaterial, setIsSavingMaterial] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [isDeletingMaterial, setIsDeletingMaterial] = useState(false);
  const [isQuickAddUnitOpen, setIsQuickAddUnitOpen] = useState(false);
  const [quickUnitName, setQuickUnitName] = useState('');
  const [quickUnitError, setQuickUnitError] = useState<string | null>(null);
  const [isSavingQuickUnit, setIsSavingQuickUnit] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedbackBanner({ type, text });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackBanner(null);
    }, type === 'success' ? 4000 : 6500);
  };

  const getProductBarcodeValue = (p: Product): string => {
    return p.barcode?.trim() || p.sku?.trim() || '8991001000501';
  };

  const handleOpenBarcodeModal = (p: Product) => {
    setBarcodeModalProduct(p);
    setBarcodeQty(1);
    setBarcodePdfInfo(null);
    setBarcodePrintFeedback(null);
  };

  const handleDownloadBarcodePdf = () => {
    if (!barcodeModalProduct) return;
    setIsGeneratingBarcodePdf(true);
    setBarcodePrintFeedback(null);

    try {
      const codeValue = getProductBarcodeValue(barcodeModalProduct);
      const encoded = encodeCode128B(codeValue, 8);
      const qty = Math.max(1, Math.min(60, Math.floor(Number(barcodeQty) || 1)));
      const priceText = `${formatRupiah(barcodeModalProduct.sellPrice)} / ${barcodeModalProduct.unit}`;
      const safeSlug = (barcodeModalProduct.sku || barcodeModalProduct.name)
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'Material';
      const fileName = `Barcode_${barcodeLayout === 'thermal' ? '50x30_' : 'A4_'}${safeSlug}_${qty}pcs.pdf`;

      const drawSingleLabel = (
        doc: jsPDF,
        boxX: number,
        boxY: number,
        boxW: number,
        boxH: number,
        drawBorder: boolean
      ) => {
        if (drawBorder) {
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.25);
          doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'S');
        }

        const centerX = boxX + boxW / 2;
        const innerW = boxW - 5;

        // Product Name
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(boxW <= 52 ? 7.5 : 8.5);
        doc.setTextColor(15, 23, 42);
        const nameLines = doc.splitTextToSize(barcodeModalProduct.name, innerW);
        const displayName = nameLines.length > 1 ? `${nameLines[0].slice(0, 28)}...` : nameLines[0];
        doc.text(displayName, centerX, boxY + 4.8, { align: 'center' });

        // SKU
        doc.setFont('courier', 'normal');
        doc.setFontSize(boxW <= 52 ? 5.5 : 6.2);
        doc.setTextColor(100, 116, 139);
        doc.text(`SKU: ${barcodeModalProduct.sku}`, centerX, boxY + 8.0, { align: 'center' });

        // Vector Code 128B Bars
        const barAreaW = boxW - 6;
        const barAreaX = boxX + 3;
        const barAreaY = boxY + 9.4;
        const barAreaH = boxW <= 52 ? 10.2 : 12.2;
        const moduleW = barAreaW / encoded.totalModules;

        doc.setFillColor(0, 0, 0);
        for (const bar of encoded.bars) {
          doc.rect(barAreaX + bar.x * moduleW, barAreaY, bar.width * moduleW, barAreaH, 'F');
        }

        // Barcode Human-Readable Value
        doc.setFont('courier', 'bold');
        doc.setFontSize(boxW <= 52 ? 6.5 : 7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(encoded.value, centerX, barAreaY + barAreaH + 3.0, { align: 'center' });

        // Price
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(boxW <= 52 ? 8 : 9);
        doc.setTextColor(180, 83, 9);
        doc.text(priceText, centerX, boxY + boxH - 2.6, { align: 'center' });
      };

      let doc: jsPDF;
      if (barcodeLayout === 'thermal') {
        doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [50, 30] });
        for (let i = 0; i < qty; i++) {
          if (i > 0) doc.addPage([50, 30], 'landscape');
          drawSingleLabel(doc, 0, 0, 50, 30, false);
        }
      } else {
        doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const cols = 3;
        const rowsPerPage = 7;
        const perPage = cols * rowsPerPage;
        const labelW = 60;
        const labelH = 36;
        const gapX = 5;
        const gapY = 4;
        const marginX = 10;
        const marginY = 10;

        for (let i = 0; i < qty; i++) {
          if (i > 0 && i % perPage === 0) {
            doc.addPage('a4', 'portrait');
          }
          const idxOnPage = i % perPage;
          const col = idxOnPage % cols;
          const row = Math.floor(idxOnPage / cols);
          const x = marginX + col * (labelW + gapX);
          const y = marginY + row * (labelH + gapY);
          drawSingleLabel(doc, x, y, labelW, labelH, true);
        }
      }

      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      setBarcodePdfInfo({ fileName, url });

      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      console.error('Error generating barcode PDF:', err);
      setBarcodePrintFeedback(`Gagal membuat PDF label barcode: ${err?.message || 'Error'}`);
    } finally {
      setIsGeneratingBarcodePdf(false);
    }
  };

  const handlePrintBarcodeIframe = () => {
    if (!barcodeModalProduct) return;
    setBarcodePrintFeedback(null);

    try {
      const codeValue = getProductBarcodeValue(barcodeModalProduct);
      const qty = Math.max(1, Math.min(60, Math.floor(Number(barcodeQty) || 1)));
      const svgMarkup = renderBarcodeSvgString(codeValue, barcodeLayout === 'thermal' ? 40 : 44);
      const escapeHtml = (s: string) =>
        s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeName = escapeHtml(barcodeModalProduct.name);
      const safeSku = escapeHtml(barcodeModalProduct.sku);
      const safeCode = escapeHtml(codeValue);
      const safePrice = escapeHtml(`${formatRupiah(barcodeModalProduct.sellPrice)} / ${barcodeModalProduct.unit}`);

      const labelsHtml = Array.from({ length: qty })
        .map(
          () => `
            <div class="label-card">
              <div class="name">${safeName}</div>
              <div class="sku">SKU: ${safeSku}</div>
              <div class="bars">${svgMarkup}</div>
              <div class="code">${safeCode}</div>
              <div class="price">${safePrice}</div>
            </div>
          `
        )
        .join('');

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        setBarcodePrintFeedback('Gagal menyiapkan jendela cetak. Gunakan tombol "Simpan PDF" untuk mencetak label.');
        return;
      }

      const thermalCss = `
        @page { size: 50mm 30mm; margin: 0; }
        body { margin: 0; padding: 0; font-family: Arial, sans-serif; background: #fff; color: #0f172a; }
        .label-card { width: 50mm; height: 30mm; padding: 2mm 2.5mm; text-align: center; page-break-after: always; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; }
        .label-card:last-child { page-break-after: auto; }
        .name { font-size: 8pt; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sku { font-size: 6pt; font-family: monospace; color: #475569; }
        .bars { padding: 1mm 0; }
        .code { font-size: 7pt; font-family: monospace; font-weight: 700; letter-spacing: 0.8px; }
        .price { font-size: 8.5pt; font-weight: 800; color: #b45309; }
      `;

      const a4Css = `
        @page { size: A4 portrait; margin: 10mm; }
        body { margin: 0; padding: 0; font-family: Arial, sans-serif; background: #fff; color: #0f172a; }
        .grid { display: grid; grid-template-columns: repeat(3, 60mm); gap: 4mm 5mm; justify-content: center; }
        .label-card { width: 60mm; height: 36mm; padding: 2.5mm 3mm; border: 0.5pt dashed #cbd5e1; border-radius: 2mm; text-align: center; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; break-inside: avoid; }
        .name { font-size: 8.5pt; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sku { font-size: 6.5pt; font-family: monospace; color: #475569; }
        .bars { padding: 1mm 0; }
        .code { font-size: 7.5pt; font-family: monospace; font-weight: 700; letter-spacing: 0.8px; }
        .price { font-size: 9pt; font-weight: 800; color: #b45309; }
      `;

      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Label Barcode - ${safeName}</title>
            <style>${barcodeLayout === 'thermal' ? thermalCss : a4Css}</style>
          </head>
          <body>
            ${barcodeLayout === 'a4' ? `<div class="grid">${labelsHtml}</div>` : labelsHtml}
          </body>
        </html>
      `);
      doc.close();

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setBarcodePrintFeedback('Dialog cetak dikirim ke browser. Jika tidak muncul karena pembatasan iframe, klik "Simpan PDF" lalu cetak file PDF-nya.');
        } catch {
          setBarcodePrintFeedback('Cetak langsung diblokir oleh sandbox browser. Silakan klik "Simpan PDF" untuk mengunduh label siap cetak.');
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 2500);
        }
      }, 250);
    } catch {
      setBarcodePrintFeedback('Cetak langsung tidak tersedia di preview iframe. Silakan gunakan tombol "Simpan PDF".');
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(event.target as Node)) {
        setIsCategoryDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCategoryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleMarginBlur = async (p: Product) => {
    if (cancelledMarginEditRef.current) {
      cancelledMarginEditRef.current = false;
      return;
    }

    const activeDraft = marginDraft;
    setMarginDraft(null);

    if (!activeDraft || activeDraft.id !== p.id || !activeDraft.dirty || activeDraft.value.trim() === '') {
      return;
    }

    if (p.buyPrice <= 0) return;

    const parsedMargin = Number(activeDraft.value);
    if (Number.isNaN(parsedMargin)) return;

    const newSellPrice = Math.max(0, Math.round(p.buyPrice * (1 + parsedMargin / 100)));
    if (newSellPrice === p.sellPrice) return;

    const updatedProd: Product = {
      ...p,
      sellPrice: newSellPrice,
      updatedAt: new Date().toISOString(),
    };

    try {
      await api.saveProduct(updatedProd);
      const updatedList = products.map((item) => (item.id === p.id ? updatedProd : item));
      setProducts(updatedList);
      notifyDataChanged();
      setSavedMarginId(p.id);
      setTimeout(() => {
        setSavedMarginId((prev) => (prev === p.id ? null : prev));
      }, 1500);
    } catch (err: any) {
      console.error('MySQL update margin/sellPrice error:', err);
      showFeedback('error', `Gagal menyimpan perubahan harga ke database MySQL: ${err?.message || 'Koneksi error'}`);
    }
  };

  // Form State
  const [formData, setFormData] = useState<Partial<Product>>({
    sku: '',
    name: '',
    category: activeCategoryNames[0] || '',
    unit: activeUnitNames[0] || '',
    buyPrice: 0,
    sellPrice: 0,
    stock: 0,
    minStock: 10,
    supplierId: suppliers[0]?.id || '',
    supplierName: suppliers[0]?.name || '',
    location: '',
    description: '',
    barcode: ''
  });

  // Filter Logic
  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (p.barcode && p.barcode.includes(searchTerm)) ||
                          (p.description && p.description.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory = selectedCategory === 'all' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const getDefaultCategory = () =>
    activeCategoryNames[0] || products[0]?.category || 'Lain-lain';

  const getDefaultUnit = () =>
    activeUnitNames[0] || products[0]?.unit || 'Pcs';

  const handleOpenAdd = () => {
    setFormError(null);
    setIsQuickAddUnitOpen(false);
    setQuickUnitName('');
    setQuickUnitError(null);
    setFormData({
      sku: `TAS-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      category: getDefaultCategory(),
      unit: getDefaultUnit(),
      buyPrice: 0,
      sellPrice: 0,
      stock: 0,
      minStock: 10,
      supplierId: suppliers[0]?.id || '',
      supplierName: suppliers[0]?.name || '',
      location: 'Gudang Utama',
      description: '',
      barcode: `899${Math.floor(1000000000 + Math.random() * 9000000000)}`
    });
    setEditingProduct(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setFormError(null);
    setIsQuickAddUnitOpen(false);
    setQuickUnitName('');
    setQuickUnitError(null);
    setFormData({ ...p });
    setEditingProduct(p);
    setIsAddModalOpen(true);
  };

  const handleSaveQuickUnit = async () => {
    if (isSavingQuickUnit) return;
    const trimmed = quickUnitName.trim();
    if (!trimmed) {
      setQuickUnitError('Nama satuan wajib diisi.');
      return;
    }
    if (trimmed.length > 50) {
      setQuickUnitError('Maksimal 50 karakter.');
      return;
    }
    const existing = productUnits.find(
      (u) => u.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      if (!existing.isActive) {
        setQuickUnitError(`Satuan "${existing.name}" sudah ada namun nonaktif. Aktifkan di Master Satuan.`);
        return;
      }
      setFormData((prev) => ({ ...prev, unit: existing.name as ProductUnit }));
      setIsQuickAddUnitOpen(false);
      setQuickUnitName('');
      setQuickUnitError(null);
      return;
    }

    setIsSavingQuickUnit(true);
    setQuickUnitError(null);
    try {
      const nextOrder =
        productUnits.length > 0
          ? Math.max(...productUnits.map((u) => Number(u.sortOrder) || 0)) + 1
          : 1;
      const created = await api.createProductUnit({
        name: trimmed,
        sortOrder: nextOrder,
        isActive: true,
      });
      setProductUnits(
        [...productUnits, created].sort(
          (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
        )
      );
      setFormData((prev) => ({ ...prev, unit: created.name as ProductUnit }));
      setIsQuickAddUnitOpen(false);
      setQuickUnitName('');
      notifyDataChanged();
    } catch (err: any) {
      setQuickUnitError(err?.message || 'Gagal menambah satuan ke MySQL.');
    } finally {
      setIsSavingQuickUnit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeletingMaterial) return;
    setIsDeletingMaterial(true);
    try {
      await api.deleteProduct(deleteTarget.id);
      const updated = products.filter(p => p.id !== deleteTarget.id);
      setProducts(updated);
      notifyDataChanged();
      showFeedback('success', `Material "${deleteTarget.name}" berhasil dihapus dari database MySQL.`);
      setDeleteTarget(null);
    } catch (err: any) {
      console.error('MySQL delete product error:', err);
      showFeedback('error', `Gagal menghapus material dari database MySQL: ${err?.message || 'Koneksi error'}`);
      setDeleteTarget(null);
    } finally {
      setIsDeletingMaterial(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingMaterial) return;
    setFormError(null);

    const trimmedSku = String(formData.sku || '').trim();
    const trimmedName = String(formData.name || '').trim();

    if (!trimmedSku) {
      setFormError('Kode SKU bahan tas wajib diisi.');
      return;
    }
    if (!trimmedName) {
      setFormError('Nama Bahan / Barang wajib diisi.');
      return;
    }

    const rawBuyPrice = formData.buyPrice;
    const rawSellPrice = formData.sellPrice;
    if (rawBuyPrice === undefined || rawBuyPrice === null || (rawBuyPrice as unknown) === '') {
      setFormError('Harga Beli Kulakan (HPP) wajib diisi (minimal 0).');
      return;
    }
    if (rawSellPrice === undefined || rawSellPrice === null || (rawSellPrice as unknown) === '') {
      setFormError('Harga Jual ke Toko wajib diisi (minimal 0).');
      return;
    }

    const buyPrice = Number(rawBuyPrice);
    const sellPrice = Number(rawSellPrice);
    if (!Number.isFinite(buyPrice) || buyPrice < 0) {
      setFormError('Harga Beli Kulakan (HPP) tidak valid.');
      return;
    }
    if (!Number.isFinite(sellPrice) || sellPrice < 0) {
      setFormError('Harga Jual ke Toko tidak valid.');
      return;
    }

    const stock = formData.stock === undefined || (formData.stock as unknown) === '' ? 0 : Math.round(Number(formData.stock));
    const minStock = formData.minStock === undefined || (formData.minStock as unknown) === '' ? 10 : Math.round(Number(formData.minStock));
    if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(minStock) || minStock < 0) {
      setFormError('Stok dan batas minimal stok harus berupa angka >= 0.');
      return;
    }

    const resolvedCategory = (String(formData.category || '').trim() || getDefaultCategory()) as ProductCategory;
    const resolvedUnit = (String(formData.unit || '').trim() || getDefaultUnit()) as ProductUnit;
    const selectedSup = suppliers.find(s => s.id === formData.supplierId);
    const supplierId = selectedSup ? selectedSup.id : (formData.supplierId || '');
    const supplierName = selectedSup ? selectedSup.name : 'Supplier Umum';

    const payload: Product = editingProduct
      ? {
          ...editingProduct,
          ...formData,
          sku: trimmedSku,
          name: trimmedName,
          category: resolvedCategory,
          unit: resolvedUnit,
          buyPrice,
          sellPrice,
          stock,
          minStock,
          supplierId,
          supplierName,
          location: String(formData.location || 'Gudang Utama').trim() || 'Gudang Utama',
          description: String(formData.description || '').trim(),
          barcode: String(formData.barcode || '').trim(),
          updatedAt: new Date().toISOString(),
        }
      : {
          id: `prod-${Date.now()}`,
          sku: trimmedSku,
          name: trimmedName,
          category: resolvedCategory,
          unit: resolvedUnit,
          buyPrice,
          sellPrice,
          stock,
          minStock,
          supplierId,
          supplierName,
          location: String(formData.location || 'Gudang Utama').trim() || 'Gudang Utama',
          description: String(formData.description || '').trim(),
          barcode: String(formData.barcode || '').trim() || `899${Math.floor(1000000000 + Math.random() * 9000000000)}`,
          updatedAt: new Date().toISOString(),
        };

    setIsSavingMaterial(true);
    try {
      const savedProduct = await api.saveProduct(payload);
      const mergedProduct: Product = {
        ...payload,
        ...savedProduct,
      };
      if (editingProduct) {
        setProducts(products.map(p => (p.id === editingProduct.id ? mergedProduct : p)));
        showFeedback('success', `Barang "${mergedProduct.name}" berhasil diperbarui ke database MySQL.`);
      } else {
        setProducts([mergedProduct, ...products]);
        showFeedback('success', `Barang baru "${mergedProduct.name}" berhasil disimpan ke database MySQL.`);
      }
      notifyDataChanged();
      setIsAddModalOpen(false);
      setEditingProduct(null);
    } catch (err: any) {
      console.error('MySQL save product error:', err);
      setFormError(
        `Gagal ${editingProduct ? 'memperbarui' : 'menyimpan'} barang ke database MySQL: ${err?.message || 'Koneksi error'}`
      );
    } finally {
      setIsSavingMaterial(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        
        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari SKU, Barcode, atau Nama Material..."
              className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
            />
          </div>

          <div className="relative" ref={categoryDropdownRef}>
            <button
              type="button"
              onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
              className={`min-w-[225px] px-3.5 py-2.5 text-xs rounded-xl border font-bold flex items-center justify-between gap-2.5 transition-all focus:outline-none focus:ring-2 focus:ring-cyan-400/70 ${getCategoryAccent(selectedCategory).box}`}
            >
              <span className="flex items-center gap-2 truncate">
                <span className={`w-2 h-2 rounded-full shrink-0 ${getCategoryAccent(selectedCategory).dot}`} />
                <span className="truncate">
                  {selectedCategory === 'all' ? 'Semua Kategori Material' : selectedCategory}
                </span>
              </span>
              <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isCategoryDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isCategoryDropdownOpen && (
              <div className="absolute left-0 mt-2 w-64 z-30 bg-slate-900/98 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl shadow-black/60 p-1.5 space-y-0.5 max-h-80 overflow-y-auto custom-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setIsCategoryDropdownOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors border ${
                    selectedCategory === 'all'
                      ? `${getCategoryAccent('all').activeRow}`
                      : 'border-transparent text-slate-200 hover:bg-slate-800/90'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${getCategoryAccent('all').dot}`} />
                    <span className="truncate">Semua Kategori Material</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 text-[10px] font-mono text-slate-300 border border-slate-700/80">
                      {products.length}
                    </span>
                    {selectedCategory === 'all' && <Check className="w-3.5 h-3.5 text-cyan-300" />}
                  </span>
                </button>

                <div className="my-1 border-t border-slate-800" />

                {filterCategories.map((cat) => {
                  const accent = getCategoryAccent(cat);
                  const isActive = selectedCategory === cat;
                  const count = products.filter((p) => p.category === cat).length;

                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setIsCategoryDropdownOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors border ${
                        isActive
                          ? accent.activeRow
                          : 'border-transparent text-slate-200 hover:bg-slate-800/90'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dot}`} />
                        <span className="truncate">{cat}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-950/80 text-[10px] font-mono text-slate-400 border border-slate-800">
                          {count}
                        </span>
                        {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          {onManageUnits && (
            <button
              type="button"
              onClick={onManageUnits}
              className="px-3.5 py-2.5 bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-500 hover:to-cyan-500 text-white border border-teal-400/40 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-teal-900/30 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Ruler className="w-4 h-4" />
              <span>Kelola Satuan ({productUnits.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 whitespace-nowrap shrink-0 active:scale-98 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Material Baru</span>
          </button>
        </div>

      </div>

      {feedbackBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 shadow-md ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-950/85 border-emerald-500/60 text-emerald-200'
              : 'bg-rose-950/85 border-rose-500/60 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
            title="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modern Color Styled Master Data Table */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
            Master Data Material ({filteredProducts.length} SKU)
          </span>
          <span className="text-[11px] text-slate-300 hidden sm:inline">
            Kelola stok, harga, dan informasi katalog
          </span>
        </div>
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs whitespace-nowrap">
                <th className="py-1.5 px-2 text-center w-px">No.</th>
                <th className="py-1.5 px-2.5">Nama Bahan / Barang</th>
                <th className="py-1.5 px-2.5">Keterangan</th>
                <th className="py-1.5 px-2 text-right w-px">Harga Beli</th>
                <th className="py-1.5 px-2 text-right w-px">Harga Jual</th>
                <th className="py-1.5 px-1.5 text-center w-px">Margin</th>
                <th className="py-1.5 pl-2 pr-1 text-right w-px">Stok</th>
                <th className="py-1.5 pl-1 pr-2.5 text-right w-px">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-300 font-sans italic bg-slate-950">
                    Tidak ada data bahan tas yang ditemukan.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p, idx) => {
                  const marginValue = p.buyPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.buyPrice) * 100 : 0;
                  const marginPercent = marginValue.toFixed(1);
                  const isEditingMargin = marginDraft?.id === p.id;
                  const parsedDraftMargin = isEditingMargin && marginDraft.value.trim() !== '' ? Number(marginDraft.value) : NaN;
                  const hasValidDraftMargin = isEditingMargin && marginDraft.dirty && !Number.isNaN(parsedDraftMargin) && p.buyPrice > 0;
                  const displaySellPrice = hasValidDraftMargin
                    ? Math.max(0, Math.round(p.buyPrice * (1 + parsedDraftMargin / 100)))
                    : p.sellPrice;
                  const displayMarginValue = isEditingMargin && !Number.isNaN(parsedDraftMargin) ? parsedDraftMargin : marginValue;
                  const showPlusPrefix = isEditingMargin
                    ? marginDraft.value.trim() !== '' && !marginDraft.value.trim().startsWith('-') && displayMarginValue > 0
                    : marginValue >= 0;
                  const isLowStock = p.stock <= p.minStock && p.stock > 0;
                  const isOut = p.stock === 0;

                  return (
                    <tr 
                      key={p.id} 
                      className="transition-colors duration-150 hover:bg-slate-900/90"
                    >
                      {/* Row Number */}
                      <td className="py-1 px-2 text-center font-mono text-[11px] font-medium tabular-nums text-slate-400 whitespace-nowrap leading-tight w-px">
                        {idx + 1}
                      </td>

                      {/* Product Name (wraps cleanly if long) */}
                      <td
                        className="py-1.5 px-2.5 font-sans whitespace-normal align-middle min-w-[150px] max-w-[260px] lg:max-w-[300px]"
                        title={p.name}
                      >
                        <div className="font-semibold text-slate-100 text-xs leading-snug break-words">
                          {p.name}
                        </div>
                      </td>

                      {/* Keterangan (expands to fill remaining width, wraps cleanly if long) */}
                      <td
                        className="py-1.5 px-2.5 font-sans whitespace-normal align-middle min-w-[180px]"
                        title={p.description?.trim() || '-'}
                      >
                        <div className="text-[11px] font-medium text-slate-300 leading-snug break-words">
                          {p.description?.trim() ? p.description : <span className="text-slate-500">-</span>}
                        </div>
                      </td>

                      {/* Buy Price HPP */}
                      <td className="py-1 px-2 text-right font-mono text-[12px] text-slate-200 font-medium tabular-nums whitespace-nowrap leading-tight w-px">
                        {formatRupiah(p.buyPrice)}
                      </td>

                      {/* Sell Price (Auto-updates when Margin changes) */}
                      <td className={`py-1 px-2 text-right font-mono font-semibold tabular-nums text-[12px] whitespace-nowrap leading-tight transition-colors w-px ${
                        hasValidDraftMargin
                          ? 'text-emerald-300 underline decoration-emerald-500/60 underline-offset-2'
                          : 'text-amber-400'
                      }`}>
                        {formatRupiah(displaySellPrice)}
                      </td>

                      {/* Editable Margin % */}
                      <td className="py-1 px-1.5 text-center whitespace-nowrap w-px">
                        <div className="inline-flex items-center gap-1">
                          <div
                            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 transition-all ${
                              isEditingMargin
                                ? 'bg-slate-900 border-amber-400 ring-1 ring-amber-400/50'
                                : displayMarginValue >= 0
                                  ? 'bg-emerald-950/70 border-emerald-800/80 hover:border-amber-400/70'
                                  : 'bg-rose-950/70 border-rose-800/80 hover:border-amber-400/70'
                            }`}
                            title={
                              p.buyPrice > 0
                                ? 'Klik untuk koreksi Margin % (Enter untuk simpan, Esc untuk batal)'
                                : 'Isi Harga Beli (HPP) terlebih dahulu'
                            }
                          >
                            {showPlusPrefix && (
                              <span className="text-[10.5px] font-mono font-semibold tabular-nums text-emerald-300 select-none">
                                +
                              </span>
                            )}
                            <input
                              type="number"
                              step="any"
                              disabled={p.buyPrice <= 0}
                              value={isEditingMargin ? marginDraft.value : marginPercent}
                              onFocus={(e) => {
                                cancelledMarginEditRef.current = false;
                                setMarginDraft({ id: p.id, value: marginPercent, dirty: false });
                                e.currentTarget.select();
                              }}
                              onChange={(e) => {
                                if (e.target.validity?.badInput) return;
                                setMarginDraft({ id: p.id, value: e.target.value, dirty: true });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                } else if (e.key === 'Escape') {
                                  cancelledMarginEditRef.current = true;
                                  setMarginDraft(null);
                                  e.currentTarget.blur();
                                }
                              }}
                              onBlur={() => handleMarginBlur(p)}
                              onWheel={(e) => {
                                if (document.activeElement === e.currentTarget) {
                                  e.currentTarget.blur();
                                }
                              }}
                              aria-label={`Koreksi Margin ${p.name}`}
                              className={`w-10 bg-transparent text-right text-[10.5px] leading-tight font-mono font-semibold tabular-nums focus:outline-none numeric-dark [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                p.buyPrice <= 0
                                  ? 'text-slate-500 cursor-not-allowed'
                                  : displayMarginValue >= 0
                                    ? 'text-emerald-300'
                                    : 'text-rose-300'
                              }`}
                            />
                            <span className={`text-[10.5px] font-mono font-semibold select-none ml-0.5 ${
                              displayMarginValue >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}>
                              %
                            </span>
                          </div>
                          {savedMarginId === p.id && (
                            <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                          )}
                        </div>
                      </td>

                      {/* Stock Badge (includes Unit) */}
                      <td className="py-1 pl-2 pr-1 text-right whitespace-nowrap w-px">
                        <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] leading-tight font-mono font-semibold tabular-nums border ${
                          isOut
                            ? 'bg-rose-950/80 text-rose-300 border-rose-800 animate-pulse'
                            : isLowStock 
                              ? 'bg-amber-950/80 text-amber-300 border-amber-800 shadow-xs' 
                              : 'bg-emerald-950/70 text-emerald-300 border-emerald-800/80'
                        }`}>
                          {p.stock} {p.unit}
                        </span>
                      </td>

                      {/* Action Buttons */}
                      <td className="py-1 pl-1 pr-2.5 text-right whitespace-nowrap w-px">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenBarcodeModal(p)}
                            title="Cetak Barcode Label"
                            className="p-1 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 rounded-md transition-all shadow-xs hover:scale-105 active:scale-95"
                          >
                            <Barcode className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            title="Koreksi / Edit Material"
                            className="p-1 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 rounded-md transition-all shadow-xs hover:scale-105 active:scale-95"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            title="Hapus Material"
                            className="p-1 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-md transition-all shadow-xs hover:scale-105 active:scale-95"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit Product (Vibrant Multi-Color Modern Aesthetic, Scrollable Body) */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 text-slate-100 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl shadow-2xl border border-slate-700/80 shadow-[0_10px_50px_rgba(217,119,6,0.25)] overflow-hidden">
            
            {/* Vibrant Gradient Header Banner (Pinned) */}
            <div className="shrink-0 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 p-4 sm:p-5 text-white flex items-center justify-between shadow-md">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-2xl bg-white/20 backdrop-blur-md text-white border border-white/30 shadow-md">
                  <Package className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-extrabold text-base text-white tracking-wide drop-shadow-xs">
                      {editingProduct ? 'Edit Master Bahan Tas' : 'Tambah Bahan Tas Baru'}
                    </h3>
                    <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-slate-950/35 text-amber-100 border border-white/30">
                      Tabel: products
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-50 font-medium mt-0.5">
                    Lengkapi data katalog bahan tas, harga modal HPP, harga jual, & stok gudang
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 hover:bg-white/20 rounded-xl text-white/90 hover:text-white transition-colors"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} noValidate className="flex-1 min-h-0 flex flex-col text-xs">
              <div className="flex-1 overflow-y-auto custom-scrollbar overscroll-contain p-4 sm:p-5 space-y-3.5">
              
              {/* Section 1: Identitas Material (Amber Accent Card) */}
              <div className="p-3.5 rounded-2xl bg-amber-950/25 border border-amber-500/35 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5 font-mono">
                    <Barcode className="w-3.5 h-3.5 text-amber-400" />
                    Identitas & Nama Bahan Tas
                  </span>
                  <span className="text-[10px] text-amber-300/90 font-mono">Wajib diisi (*)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-amber-200 font-bold mb-1">Kode SKU *</label>
                    <input
                      type="text"
                      required
                      value={formData.sku || ''}
                      onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-amber-300 placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none font-mono font-bold transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-amber-200 font-bold mb-1">Kode Barcode</label>
                    <input
                      type="text"
                      value={formData.barcode || ''}
                      onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none font-mono transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-amber-200 font-bold mb-1">Nama Bahan / Barang *</label>
                  <input
                    type="text"
                    required
                    placeholder="misal: Kain Cordura 1000D Hitam, Resleting YKK No.5..."
                    value={formData.name || ''}
                    onChange={(e) => {
                      setFormError(null);
                      setFormData({ ...formData, name: e.target.value });
                    }}
                    className="w-full px-3 py-2 bg-slate-950 border border-amber-500/50 rounded-xl text-white placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none font-bold text-sm transition-all"
                  />
                </div>

                <div>
                  <label className="block text-amber-200 font-bold mb-1 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-amber-400" />
                      <span>Keterangan</span>
                    </span>
                    <span className="text-[10px] font-normal text-amber-300/75">
                      Spesifikasi, ukuran, warna, atau catatan bahan tas
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    placeholder="misal: Lebar 150cm, waterproof, cocok untuk tas ransel & selempang..."
                    value={formData.description || ''}
                    onChange={(e) => {
                      setFormError(null);
                      setFormData({ ...formData, description: e.target.value });
                    }}
                    className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none text-xs leading-relaxed resize-y transition-all"
                  />
                </div>
              </div>

              {/* Section 2: Kategori & Satuan (Cyan Accent Card) */}
              <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/35 space-y-2.5 shadow-xs">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5 font-mono">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  Klasifikasi & Satuan Ukur
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-cyan-200 font-bold mb-1">Kategori Bahan Tas</label>
                    <select
                      value={formData.category || getDefaultCategory()}
                      onChange={(e) => {
                        setFormError(null);
                        setFormData({ ...formData, category: e.target.value as ProductCategory });
                      }}
                      className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-slate-100 focus:ring-2 focus:ring-cyan-400 focus:outline-none font-semibold transition-all"
                    >
                      {Array.from(
                        new Set([
                          ...modalCategoryOptions,
                          ...(formData.category ? [formData.category] : []),
                          ...(modalCategoryOptions.length === 0 && !formData.category ? [getDefaultCategory()] : []),
                        ])
                      ).map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-cyan-200 font-bold">Satuan Ukur</label>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickUnitError(null);
                          setIsQuickAddUnitOpen((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isQuickAddUnitOpen ? 'Tutup' : 'Satuan Baru'}</span>
                      </button>
                    </div>
                    <select
                      value={formData.unit || getDefaultUnit()}
                      onChange={(e) => {
                        setFormError(null);
                        setFormData({ ...formData, unit: e.target.value as ProductUnit });
                      }}
                      className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-slate-100 focus:ring-2 focus:ring-cyan-400 focus:outline-none font-semibold transition-all"
                    >
                      {Array.from(
                        new Set([
                          ...modalUnitOptions,
                          ...(formData.unit ? [formData.unit] : []),
                          ...(modalUnitOptions.length === 0 && !formData.unit ? [getDefaultUnit()] : []),
                        ])
                      ).map(u => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>

                    {isQuickAddUnitOpen && (
                      <div className="mt-2 p-2.5 rounded-xl bg-slate-950 border border-amber-500/40 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={50}
                            value={quickUnitName}
                            onChange={(e) => {
                              setQuickUnitError(null);
                              setQuickUnitName(e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveQuickUnit();
                              } else if (e.key === 'Escape') {
                                setIsQuickAddUnitOpen(false);
                              }
                            }}
                            placeholder="Nama satuan (misal: Kodi, Pack)..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400 text-xs"
                          />
                          <button
                            type="button"
                            disabled={isSavingQuickUnit}
                            onClick={handleSaveQuickUnit}
                            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isSavingQuickUnit ? 'Menyimpan...' : 'Tambah'}
                          </button>
                        </div>
                        {quickUnitError && (
                          <p className="text-[11px] text-rose-300">{quickUnitError}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 3: Harga Beli & Harga Jual (Emerald Accent Card) */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/35 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5 font-mono">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                    Penetapan Harga & Margin
                  </span>
                  {Number(formData.buyPrice) > 0 && Number(formData.sellPrice) > 0 && (
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-extrabold border ${
                      Number(formData.sellPrice) >= Number(formData.buyPrice)
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                        : 'bg-rose-950/80 text-rose-300 border-rose-500/50'
                    }`}>
                      Margin: {(((Number(formData.sellPrice) - Number(formData.buyPrice)) / Number(formData.buyPrice)) * 100).toFixed(1)}% ({formatRupiah(Number(formData.sellPrice) - Number(formData.buyPrice))})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-emerald-200 font-bold mb-1">Harga Beli Kulakan (HPP) *</label>
                    <NumericInput
                      required
                      min={0}
                      placeholder="0"
                      value={formData.buyPrice ?? ''}
                      onValueChange={(v) => setFormData({ ...formData, buyPrice: v === '' ? undefined : v })}
                      className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-emerald-400 focus:outline-none font-mono font-bold transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-emerald-200 font-bold mb-1">Harga Jual ke Toko *</label>
                    <NumericInput
                      required
                      min={0}
                      placeholder="0"
                      value={formData.sellPrice ?? ''}
                      onValueChange={(v) => setFormData({ ...formData, sellPrice: v === '' ? undefined : v })}
                      className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/50 rounded-xl text-amber-300 placeholder-slate-500 focus:ring-2 focus:ring-emerald-400 focus:outline-none font-mono font-extrabold text-sm transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Stok, Batas Alert, Supplier & Lokasi (Indigo Accent Card) */}
              <div className="p-3.5 rounded-2xl bg-indigo-950/25 border border-indigo-500/35 space-y-3 shadow-xs">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5 font-mono">
                  <Boxes className="w-3.5 h-3.5 text-indigo-400" />
                  Inventori Gudang & Supplier
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-indigo-200 font-bold mb-1">Stok Awal</label>
                    <NumericInput
                      min={0}
                      placeholder="0"
                      value={formData.stock ?? ''}
                      onValueChange={(v) => setFormData({ ...formData, stock: v === '' ? undefined : v })}
                      className="w-full px-3 py-2 bg-slate-950 border border-indigo-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-400 focus:outline-none font-mono font-bold transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-indigo-200 font-bold mb-1">Batas Minimal Stok (Alert)</label>
                    <NumericInput
                      min={0}
                      placeholder="10"
                      value={formData.minStock ?? ''}
                      onValueChange={(v) => {
                        setFormError(null);
                        setFormData({ ...formData, minStock: v === '' ? undefined : v });
                      }}
                      className="w-full px-3 py-2 bg-slate-950 border border-indigo-500/40 rounded-xl text-rose-300 placeholder-slate-500 focus:ring-2 focus:ring-indigo-400 focus:outline-none font-mono font-bold transition-all"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-indigo-200 font-bold mb-1 flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-indigo-400" />
                      <span>Supplier Utama</span>
                    </label>
                    <select
                      value={formData.supplierId || ''}
                      onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-950 border border-indigo-500/40 rounded-xl text-slate-100 focus:ring-2 focus:ring-indigo-400 focus:outline-none font-medium transition-all"
                    >
                      <option value="">-- Tanpa Supplier --</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-indigo-200 font-bold mb-1 flex items-center gap-1">
                      <Tag className="w-3 h-3 text-indigo-400" />
                      <span>Lokasi Penyimpanan</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Gudang Utama, Rak A1..."
                      value={formData.location || ''}
                      onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-950 border border-indigo-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-400 focus:outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              </div>

              {formError && (
                <div className="shrink-0 mx-4 sm:mx-5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-950/90 border border-rose-500/70 text-rose-200 text-xs font-bold flex items-center gap-2 shadow-sm">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="flex-1">{formError}</span>
                </div>
              )}

              {/* Footer Actions (Pinned at Bottom) */}
              <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-900/95 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isSavingMaterial}
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 hover:text-white border border-slate-700 font-bold transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingMaterial}
                  className="px-6 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl font-extrabold shadow-lg shadow-amber-900/40 border border-amber-400/40 flex items-center gap-2 transition-all active:scale-98"
                >
                  {isSavingMaterial ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-white" />
                      <span>Simpan Material</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 text-slate-100 w-full max-w-md rounded-2xl border border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-white">Hapus Material?</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Yakin ingin menghapus <span className="font-bold text-amber-300">{deleteTarget.name}</span> ({deleteTarget.sku}) dari master data dan tabel <span className="font-mono">products</span> di database MySQL?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isDeletingMaterial}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingMaterial}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors"
              >
                {isDeletingMaterial ? (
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
      )}

      {/* Barcode Label Print Modal */}
      {barcodeModalProduct && (() => {
        const activeCode = getProductBarcodeValue(barcodeModalProduct);
        const encoded = encodeCode128B(activeCode, 8);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white text-slate-900 w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
              {/* Header */}
              <div className="px-5 py-3.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2 font-extrabold text-sm text-slate-800">
                  <Barcode className="w-4 h-4 text-emerald-600" />
                  <span>Cetak Label Barcode Material</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBarcodeModalProduct(null)}
                  className="p-1 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors"
                  title="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Preview Label Card (Real Scannable Code 128B SVG) */}
                <div className="p-4 bg-white border-2 border-dashed border-slate-300 rounded-xl text-center space-y-1.5 shadow-inner">
                  <div className="font-extrabold text-sm text-slate-900 leading-snug">
                    {barcodeModalProduct.name}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    SKU: {barcodeModalProduct.sku}
                  </div>

                  <div className="py-2 px-3 bg-white flex flex-col items-center justify-center">
                    <svg
                      viewBox={`0 0 ${encoded.totalModules} 52`}
                      preserveAspectRatio="none"
                      className="w-full max-w-[260px] h-14 bg-white"
                      aria-label={`Barcode ${encoded.value}`}
                    >
                      {encoded.bars.map((bar, idx) => (
                        <rect
                          key={idx}
                          x={bar.x}
                          y={0}
                          width={bar.width}
                          height={52}
                          fill="#000000"
                        />
                      ))}
                    </svg>
                    <div className="text-xs font-mono font-bold tracking-[0.2em] text-slate-900 pt-1">
                      {encoded.value}
                    </div>
                  </div>

                  <div className="text-base font-extrabold font-mono text-amber-600">
                    {formatRupiah(barcodeModalProduct.sellPrice)} / {barcodeModalProduct.unit}
                  </div>
                </div>

                {/* Pengaturan Ukuran Kertas & Jumlah Label */}
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      Format Kertas Label
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBarcodeLayout('thermal');
                          setBarcodePdfInfo(null);
                          setBarcodePrintFeedback(null);
                        }}
                        className={`px-3 py-2 rounded-xl border font-bold text-left transition-all ${
                          barcodeLayout === 'thermal'
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-2xs'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <div>Thermal 50 × 30 mm</div>
                        <div className="text-[10px] font-normal text-slate-500">Printer stiker / kasir</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBarcodeLayout('a4');
                          setBarcodePdfInfo(null);
                          setBarcodePrintFeedback(null);
                        }}
                        className={`px-3 py-2 rounded-xl border font-bold text-left transition-all ${
                          barcodeLayout === 'a4'
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-2xs'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <div>Kertas A4 (3 Kolom)</div>
                        <div className="text-[10px] font-normal text-slate-500">Printer biasa / potong</div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-bold text-slate-600">
                        Jumlah Cetak Label
                      </label>
                      <span className="text-[10px] font-mono text-slate-500">Maks. 60 label</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 4, 6, 12].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setBarcodeQty(n);
                            setBarcodePdfInfo(null);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg font-mono font-bold border transition-all ${
                            barcodeQty === n
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={barcodeQty}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                          setBarcodeQty(val);
                          setBarcodePdfInfo(null);
                        }}
                        className="w-16 ml-auto px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* PDF Ready Banner */}
                {barcodePdfInfo && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-900 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate font-semibold">
                        PDF <span className="font-mono">{barcodePdfInfo.fileName}</span> siap!
                      </span>
                    </div>
                    <a
                      href={barcodePdfInfo.url}
                      download={barcodePdfInfo.fileName}
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1 text-[11px] shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>Unduh</span>
                    </a>
                  </div>
                )}

                {/* Direct Print Info Banner */}
                {barcodePrintFeedback && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 text-[11px] text-amber-900 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{barcodePrintFeedback}</span>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isGeneratingBarcodePdf}
                    onClick={handleDownloadBarcodePdf}
                    className="py-2.5 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    {isGeneratingBarcodePdf ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyiapkan...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>Simpan PDF ({barcodeQty})</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handlePrintBarcodeIframe}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak Langsung</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
};
