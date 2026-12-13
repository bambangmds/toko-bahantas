import React, { useState, useMemo, useRef } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  RefreshCw,
  ArrowRight,
  SlidersHorizontal,
  X,
  Check,
  Store,
} from 'lucide-react';
import {
  Product,
  SaleTransaction,
  StockMutation,
  MarketplaceChannel,
  MarketplaceColumnMapping,
  ParsedMarketplaceFileResponse,
  MarketplaceImportOrderPayload,
  MarketplaceImportResult,
} from '../types';
import { api, isNoInternetError } from '../services/api';
import { formatRupiah, notifyDataChanged } from '../services/storage';

interface MarketplaceImportViewProps {
  products: Product[];
  setProducts: (p: Product[]) => void;
  sales: SaleTransaction[];
  setSales: (s: SaleTransaction[]) => void;
  mutations: StockMutation[];
  setMutations: (m: StockMutation[]) => void;
  onGoToHistory?: () => void;
}

interface ParsedPreviewItem {
  rowIndex: number;
  rawSku: string;
  rawName: string;
  manualKey: string;
  qty: number;
  sellPrice: number;
  discountPerUnit: number;
  subtotal: number;
  matchedProduct: Product | null;
  matchSource: 'manual' | 'sku' | 'name' | 'unmatched';
}

interface GroupedPreviewOrder {
  orderNo: string;
  invoiceNo: string;
  channel: MarketplaceChannel;
  date: string;
  rawStatus: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  items: ParsedPreviewItem[];
  totalAmount: number;
  isDuplicate: boolean;
  isCancelledStatus: boolean;
  hasUnmatchedItems: boolean;
  insufficientItems: Array<{
    productName: string;
    unit: string;
    available: number;
    requested: number;
  }>;
  statusCategory: 'ready' | 'duplicate' | 'cancelled' | 'unmatched' | 'insufficient_stock';
}

const CHANNEL_PREFIX: Record<MarketplaceChannel, string> = {
  'TikTok Shop': 'TT-',
  Shopee: 'SHP-',
  Tokopedia: 'TKP-',
  Lazada: 'LZD-',
  Umum: 'MP-',
};

const CHANNEL_BADGE_CLASS: Record<MarketplaceChannel, string> = {
  'TikTok Shop': 'bg-slate-900 text-rose-300 border-rose-500/40',
  Shopee: 'bg-orange-950/80 text-orange-300 border-orange-500/40',
  Tokopedia: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40',
  Lazada: 'bg-indigo-950/80 text-indigo-300 border-indigo-500/40',
  Umum: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40',
};

function getTodayLocalDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseMarketplaceNumber(raw: unknown): number {
  const str = String(raw ?? '')
    .replace(/Rp\.?/gi, '')
    .replace(/IDR/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!str) return 0;

  let cleaned = str.replace(/[^0-9.,-]/g, '');
  if (!cleaned || cleaned === '-') return 0;

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '');
    }
  } else if (hasComma) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseMarketplaceDate(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return getTodayLocalDate();

  // YYYY-MM-DD or YYYY/MM/DD (optionally with HH:mm:ss)
  const ymdMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY (optionally with HH:mm:ss)
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    const monthNum = Number(m);
    const dayNum = Number(d);
    // Guard against MM/DD/YYYY when second segment > 12
    if (monthNum > 12 && dayNum <= 12) {
      return `${y}-${d.padStart(2, '0')}-${m.padStart(2, '0')}`;
    }
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return getTodayLocalDate();
}

function resolveChannel(
  rawChannel: string,
  channelMode: 'auto' | MarketplaceChannel,
  detectedChannel: MarketplaceChannel
): MarketplaceChannel {
  if (channelMode !== 'auto') return channelMode;
  const lower = rawChannel.toLowerCase();
  if (lower.includes('tiktok')) return 'TikTok Shop';
  if (lower.includes('shopee')) return 'Shopee';
  if (lower.includes('tokopedia') || lower.includes('tokped')) return 'Tokopedia';
  if (lower.includes('lazada')) return 'Lazada';
  if (lower.trim()) return 'Umum';
  return detectedChannel || 'Umum';
}

function buildInvoiceNo(orderNo: string, channel: MarketplaceChannel): string {
  const cleanOrder = orderNo.trim().replace(/\s+/g, '');
  if (!cleanOrder) return '';
  if (/^(TT-|SHP-|TKP-|LZD-|MP-|INV-)/i.test(cleanOrder)) {
    return cleanOrder.slice(0, 50);
  }
  const prefix = CHANNEL_PREFIX[channel] || 'MP-';
  return `${prefix}${cleanOrder}`.slice(0, 50);
}

function isCancelledStatusText(status: string): boolean {
  const s = status.trim().toLowerCase();
  if (!s) return false;
  return /(batal|cancel|unpaid|belum bayar|retur|return|refund|gagal|failed|pengembalian)/.test(s);
}

export const MarketplaceImportView: React.FC<MarketplaceImportViewProps> = ({
  products,
  setProducts,
  sales,
  setSales,
  mutations,
  setMutations,
  onGoToHistory,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [channelMode, setChannelMode] = useState<'auto' | MarketplaceChannel>('auto');
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState<'xlsx' | 'csv' | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [parsedFile, setParsedFile] = useState<ParsedMarketplaceFileResponse | null>(null);
  const [mapping, setMapping] = useState<MarketplaceColumnMapping>({
    channel: '',
    orderNo: '',
    date: '',
    status: '',
    sku: '',
    productName: '',
    qty: '',
    unitPrice: '',
    subtotal: '',
    discountPerUnit: '',
    buyerName: '',
    buyerPhone: '',
    notes: '',
  });
  const [showMappingPanel, setShowMappingPanel] = useState(false);
  const [manualProductMap, setManualProductMap] = useState<Record<string, string>>({});
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null);

  const [deselectedInvoices, setDeselectedInvoices] = useState<Record<string, boolean>>({});
  const [includeCancelledOrders, setIncludeCancelledOrders] = useState(false);
  const [allowInsufficientStock, setAllowInsufficientStock] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');

  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<MarketplaceImportResult | null>(null);

  const existingInvoiceSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of sales) {
      if (s.invoiceNo) set.add(s.invoiceNo.trim().toLowerCase());
    }
    return set;
  }, [sales]);

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    setIsDownloadingTemplate(format);
    setParseError(null);
    try {
      await api.downloadMarketplaceTemplate(format);
    } catch (err: any) {
      if (!isNoInternetError(err)) {
        setParseError(err?.message || 'Gagal mengunduh file template.');
      }
    } finally {
      setIsDownloadingTemplate(null);
    }
  };

  const processSelectedFile = (file: File) => {
    setParseError(null);
    setImportError(null);
    setImportResult(null);

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.csv') && !lowerName.endsWith('.txt')) {
      setParseError('Format file belum didukung. Gunakan file Excel (.xlsx) atau CSV (.csv).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setParseError('Ukuran file terlalu besar (maksimal 10 MB).');
      return;
    }

    setIsParsingFile(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const resultDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!resultDataUrl) {
          throw new Error('File tidak dapat dibaca.');
        }
        const parsed = await api.parseMarketplaceFile(file.name, resultDataUrl);
        setParsedFile(parsed);
        setMapping(parsed.suggestedMapping);
        setManualProductMap({});
        setDeselectedInvoices({});
        setEditingItemKey(null);

        const missingCoreMapping =
          !parsed.suggestedMapping.orderNo ||
          !parsed.suggestedMapping.qty ||
          (!parsed.suggestedMapping.sku && !parsed.suggestedMapping.productName);
        setShowMappingPanel(missingCoreMapping);
      } catch (err: any) {
        if (!isNoInternetError(err)) {
          setParseError(err?.message || 'Gagal memproses file order marketplace.');
        }
      } finally {
        setIsParsingFile(false);
      }
    };
    reader.onerror = () => {
      setIsParsingFile(false);
      setParseError('Gagal membaca file dari perangkat Anda.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleResetUpload = () => {
    setParsedFile(null);
    setParseError(null);
    setImportError(null);
    setImportResult(null);
    setManualProductMap({});
    setDeselectedInvoices({});
    setPreviewSearch('');
  };

  const findMatchedProduct = useMemo(() => {
    const bySkuLower = new Map<string, Product>();
    const byNormalizedAlnum = new Map<string, Product>();
    const byNameLower = new Map<string, Product>();
    const byId = new Map<string, Product>();

    for (const p of products) {
      byId.set(p.id, p);
      if (p.sku) {
        bySkuLower.set(p.sku.trim().toLowerCase(), p);
        const stripped = p.sku.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (stripped.length >= 3 && !byNormalizedAlnum.has(stripped)) {
          byNormalizedAlnum.set(stripped, p);
        }
      }
      if (p.barcode) {
        bySkuLower.set(p.barcode.trim().toLowerCase(), p);
        const strippedB = p.barcode.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (strippedB.length >= 3 && !byNormalizedAlnum.has(strippedB)) {
          byNormalizedAlnum.set(strippedB, p);
        }
      }
      if (p.name) {
        byNameLower.set(p.name.trim().toLowerCase(), p);
      }
    }

    return (
      rawSku: string,
      rawName: string,
      manualKey: string
    ): { product: Product | null; source: 'manual' | 'sku' | 'name' | 'unmatched' } => {
      const manualProductId = manualProductMap[manualKey];
      if (manualProductId && byId.has(manualProductId)) {
        return { product: byId.get(manualProductId) || null, source: 'manual' };
      }

      const skuClean = rawSku.trim().toLowerCase();
      if (skuClean) {
        if (bySkuLower.has(skuClean)) {
          return { product: bySkuLower.get(skuClean) || null, source: 'sku' };
        }
        const skuStripped = skuClean.replace(/[^a-z0-9]/g, '');
        if (skuStripped.length >= 3 && byNormalizedAlnum.has(skuStripped)) {
          return { product: byNormalizedAlnum.get(skuStripped) || null, source: 'sku' };
        }
      }

      const nameClean = rawName.trim().toLowerCase();
      if (nameClean && byNameLower.has(nameClean)) {
        return { product: byNameLower.get(nameClean) || null, source: 'name' };
      }

      return { product: null, source: 'unmatched' };
    };
  }, [products, manualProductMap]);

  const groupedOrders = useMemo<GroupedPreviewOrder[]>(() => {
    if (!parsedFile || !mapping.orderNo || !mapping.qty) return [];

    const orderGroups = new Map<
      string,
      {
        orderNo: string;
        invoiceNo: string;
        channel: MarketplaceChannel;
        date: string;
        rawStatus: string;
        customerName: string;
        customerPhone: string;
        notes: string;
        items: ParsedPreviewItem[];
      }
    >();

    parsedFile.rows.forEach((row, rowIdx) => {
      const orderNo = String(row[mapping.orderNo] || '').trim();
      if (!orderNo) return;

      const rawChannel = mapping.channel ? String(row[mapping.channel] || '') : '';
      const channel = resolveChannel(rawChannel, channelMode, parsedFile.detectedChannel);
      const invoiceNo = buildInvoiceNo(orderNo, channel);
      if (!invoiceNo) return;

      const qtyVal = Math.round(parseMarketplaceNumber(row[mapping.qty]));
      if (qtyVal <= 0) return;

      const rawSku = mapping.sku ? String(row[mapping.sku] || '').trim() : '';
      const rawName = mapping.productName ? String(row[mapping.productName] || '').trim() : '';
      const manualKey = rawSku
        ? `sku:${rawSku.toLowerCase()}`
        : `name:${rawName.toLowerCase() || rowIdx}`;

      const { product: matchedProduct, source: matchSource } = findMatchedProduct(
        rawSku,
        rawName,
        manualKey
      );

      let unitPrice = mapping.unitPrice ? parseMarketplaceNumber(row[mapping.unitPrice]) : 0;
      const subtotalColVal = mapping.subtotal ? parseMarketplaceNumber(row[mapping.subtotal]) : 0;
      const discountPerUnit = mapping.discountPerUnit
        ? Math.max(0, parseMarketplaceNumber(row[mapping.discountPerUnit]))
        : 0;

      if (subtotalColVal > 0 && (unitPrice <= 0 || discountPerUnit === 0)) {
        // Prefer subtotal / qty when subtotal column holds net or exact line total
        if (unitPrice <= 0) {
          unitPrice = Math.round(subtotalColVal / qtyVal);
        }
      }
      if (unitPrice <= 0 && matchedProduct) {
        unitPrice = matchedProduct.sellPrice;
      }

      const lineSubtotal = Math.max(0, (unitPrice - discountPerUnit) * qtyVal);
      const item: ParsedPreviewItem = {
        rowIndex: rowIdx,
        rawSku,
        rawName: rawName || matchedProduct?.name || rawSku || 'Produk Marketplace',
        manualKey,
        qty: qtyVal,
        sellPrice: unitPrice,
        discountPerUnit,
        subtotal: lineSubtotal,
        matchedProduct,
        matchSource,
      };

      const groupKey = invoiceNo.toLowerCase();
      if (!orderGroups.has(groupKey)) {
        const rawDate = mapping.date ? row[mapping.date] : '';
        const rawStatus = mapping.status ? String(row[mapping.status] || '').trim() : '';
        const buyerName = mapping.buyerName ? String(row[mapping.buyerName] || '').trim() : '';
        const buyerPhone = mapping.buyerPhone ? String(row[mapping.buyerPhone] || '').trim() : '';
        const notes = mapping.notes ? String(row[mapping.notes] || '').trim() : '';

        orderGroups.set(groupKey, {
          orderNo,
          invoiceNo,
          channel,
          date: parseMarketplaceDate(rawDate),
          rawStatus,
          customerName: buyerName || `Pelanggan ${channel}`,
          customerPhone: buyerPhone,
          notes,
          items: [item],
        });
      } else {
        orderGroups.get(groupKey)!.items.push(item);
      }
    });

    const list: GroupedPreviewOrder[] = [];
    for (const grp of orderGroups.values()) {
      const isDuplicate = existingInvoiceSet.has(grp.invoiceNo.toLowerCase());
      const isCancelledStatus = isCancelledStatusText(grp.rawStatus);
      const hasUnmatchedItems = grp.items.some((it) => !it.matchedProduct);

      // Aggregate requested qty per productId to verify warehouse stock accurately
      const requestedPerProd = new Map<string, { prod: Product; qty: number }>();
      for (const it of grp.items) {
        if (!it.matchedProduct) continue;
        const curr = requestedPerProd.get(it.matchedProduct.id);
        if (curr) {
          curr.qty += it.qty;
        } else {
          requestedPerProd.set(it.matchedProduct.id, {
            prod: it.matchedProduct,
            qty: it.qty,
          });
        }
      }

      const insufficientItems: GroupedPreviewOrder['insufficientItems'] = [];
      for (const entry of requestedPerProd.values()) {
        if (entry.prod.stock < entry.qty) {
          insufficientItems.push({
            productName: entry.prod.name,
            unit: entry.prod.unit,
            available: entry.prod.stock,
            requested: entry.qty,
          });
        }
      }

      let statusCategory: GroupedPreviewOrder['statusCategory'] = 'ready';
      if (isDuplicate) {
        statusCategory = 'duplicate';
      } else if (isCancelledStatus && !includeCancelledOrders) {
        statusCategory = 'cancelled';
      } else if (hasUnmatchedItems) {
        statusCategory = 'unmatched';
      } else if (insufficientItems.length > 0 && !allowInsufficientStock) {
        statusCategory = 'insufficient_stock';
      }

      const totalAmount = grp.items.reduce((sum, it) => sum + it.subtotal, 0);
      list.push({
        ...grp,
        totalAmount,
        isDuplicate,
        isCancelledStatus,
        hasUnmatchedItems,
        insufficientItems,
        statusCategory,
      });
    }

    return list;
  }, [
    parsedFile,
    mapping,
    channelMode,
    existingInvoiceSet,
    findMatchedProduct,
    includeCancelledOrders,
    allowInsufficientStock,
  ]);

  const filteredOrders = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    if (!q) return groupedOrders;
    return groupedOrders.filter((ord) => {
      if (ord.orderNo.toLowerCase().includes(q)) return true;
      if (ord.invoiceNo.toLowerCase().includes(q)) return true;
      if (ord.customerName.toLowerCase().includes(q)) return true;
      return ord.items.some(
        (it) =>
          it.rawSku.toLowerCase().includes(q) ||
          it.rawName.toLowerCase().includes(q) ||
          (it.matchedProduct && it.matchedProduct.name.toLowerCase().includes(q))
      );
    });
  }, [groupedOrders, previewSearch]);

  const readyOrders = useMemo(
    () => groupedOrders.filter((o) => o.statusCategory === 'ready'),
    [groupedOrders]
  );

  const selectedReadyOrders = useMemo(
    () => readyOrders.filter((o) => !deselectedInvoices[o.invoiceNo]),
    [readyOrders, deselectedInvoices]
  );

  const stats = useMemo(() => {
    let duplicateCount = 0;
    let attentionCount = 0;
    for (const o of groupedOrders) {
      if (o.statusCategory === 'duplicate') duplicateCount++;
      else if (o.statusCategory !== 'ready') attentionCount++;
    }
    const selectedRevenue = selectedReadyOrders.reduce((s, o) => s + o.totalAmount, 0);
    return {
      totalOrders: groupedOrders.length,
      readyCount: readyOrders.length,
      selectedCount: selectedReadyOrders.length,
      duplicateCount,
      attentionCount,
      selectedRevenue,
    };
  }, [groupedOrders, readyOrders, selectedReadyOrders]);

  const handleToggleOrderSelection = (invoiceNo: string) => {
    setDeselectedInvoices((prev) => ({
      ...prev,
      [invoiceNo]: !prev[invoiceNo],
    }));
  };

  const handleSelectAllReady = (checked: boolean) => {
    if (checked) {
      setDeselectedInvoices({});
    } else {
      const next: Record<string, boolean> = {};
      readyOrders.forEach((o) => {
        next[o.invoiceNo] = true;
      });
      setDeselectedInvoices(next);
    }
  };

  const handleExecuteImport = async () => {
    if (selectedReadyOrders.length === 0 || isImporting) return;
    setIsImporting(true);
    setImportError(null);
    setImportResult(null);

    try {
      const payloadOrders: MarketplaceImportOrderPayload[] = selectedReadyOrders.map((ord) => ({
        channel: ord.channel,
        orderNo: ord.orderNo,
        invoiceNo: ord.invoiceNo,
        date: ord.date,
        customerName: ord.customerName,
        customerPhone: ord.customerPhone || undefined,
        notes: ord.notes || undefined,
        items: ord.items
          .filter((it) => Boolean(it.matchedProduct))
          .map((it) => ({
            productId: it.matchedProduct!.id,
            qty: it.qty,
            sellPrice: it.sellPrice,
            discountPerUnit: it.discountPerUnit,
          })),
      }));

      const res = await api.importMarketplaceOrders({
        orders: payloadOrders,
        allowInsufficientStock,
      });

      if (res.importedSales && res.importedSales.length > 0) {
        setSales([...res.importedSales, ...sales]);
        const [freshProducts, freshMutations] = await Promise.all([
          api.getProducts(),
          api.getMutations(),
        ]);
        setProducts(freshProducts);
        setMutations(freshMutations);
        notifyDataChanged();
      }

      setImportResult(res);
    } catch (err: any) {
      if (!isNoInternetError(err)) {
        setImportError(err?.message || 'Gagal mengimpor pesanan marketplace ke database MySQL.');
      }
    } finally {
      setIsImporting(false);
    }
  };

  const renderMappingSelect = (
    label: string,
    field: keyof MarketplaceColumnMapping,
    required?: boolean
  ) => (
    <div className="space-y-1">
      <label className="block text-[11px] font-bold text-slate-300">
        {label} {required && <span className="text-rose-400">*</span>}
      </label>
      <select
        value={mapping[field]}
        onChange={(e) => setMapping((prev) => ({ ...prev, [field]: e.target.value }))}
        className={`w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border text-xs font-medium text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500 ${
          required && !mapping[field] ? 'border-amber-500/70' : 'border-slate-700'
        }`}
      >
        <option value="">-- Tidak Dipetakan --</option>
        {(parsedFile?.headers || []).map((h) => (
          <option key={`${field}-${h}`} value={h}>
            {h}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top Info & Template Bar */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-teal-500/20 to-cyan-500/20 border border-teal-500/40 text-teal-300 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                Import Order Marketplace (CSV / Excel .xlsx)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Unggah ekspor pesanan dari <strong className="text-rose-300">TikTok Shop</strong>,{' '}
                <strong className="text-orange-300">Shopee</strong>,{' '}
                <strong className="text-emerald-300">Tokopedia</strong>, atau file template. Penjualan tercatat otomatis dan stok gudang langsung terpotong.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadTemplate('xlsx')}
              disabled={isDownloadingTemplate !== null}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              {isDownloadingTemplate === 'xlsx' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Template Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate('csv')}
              disabled={isDownloadingTemplate !== null}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-100 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isDownloadingTemplate === 'csv' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>Template CSV</span>
            </button>
          </div>
        </div>

        {/* Channel Mode Selector + Dropzone */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-800/80 items-stretch">
          <div className="lg:col-span-4 bg-slate-900/70 rounded-xl border border-slate-800 p-3 flex flex-col justify-between gap-2">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
                <Store className="w-3.5 h-3.5 text-teal-400" />
                <span>Sumber Marketplace</span>
              </label>
              <select
                value={channelMode}
                onChange={(e) => setChannelMode(e.target.value as 'auto' | MarketplaceChannel)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="auto">Auto-Deteksi dari Kolom / File</option>
                <option value="TikTok Shop">TikTok Shop</option>
                <option value="Shopee">Shopee</option>
                <option value="Tokopedia">Tokopedia</option>
                <option value="Lazada">Lazada</option>
                <option value="Umum">Marketplace Umum / Custom</option>
              </select>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Nomor pesanan otomatis diberi awalan channel (misal{' '}
              <span className="font-mono text-rose-300">TT-</span> atau{' '}
              <span className="font-mono text-orange-300">SHP-</span>) agar tidak bentrok dan anti-duplikat.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={() => !isParsingFile && fileInputRef.current?.click()}
            className={`lg:col-span-8 rounded-xl border-2 border-dashed p-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-all cursor-pointer ${
              isDragOver
                ? 'border-teal-400 bg-teal-950/30'
                : parsedFile
                  ? 'border-emerald-500/50 bg-emerald-950/20 hover:bg-emerald-950/30'
                  : 'border-slate-700 bg-slate-900/50 hover:border-teal-500/60 hover:bg-slate-900'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,.txt"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div
                className={`p-3 rounded-xl border shrink-0 ${
                  parsedFile
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-teal-500/15 border-teal-500/30 text-teal-300'
                }`}
              >
                {isParsingFile ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <div>
                {isParsingFile ? (
                  <>
                    <div className="text-xs font-bold text-white">Membaca & memetakan kolom file...</div>
                    <div className="text-[11px] text-slate-400">Mohon tunggu sebentar</div>
                  </>
                ) : parsedFile ? (
                  <>
                    <div className="text-xs font-extrabold text-emerald-300 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <span>{parsedFile.fileName}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-200">
                        {parsedFile.totalRows} baris • Sheet: {parsedFile.sheetName}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Deteksi awal:{' '}
                      <strong className="text-teal-300">{parsedFile.detectedChannel}</strong> — Klik area ini untuk unggah file lain
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-extrabold text-slate-100">
                      Seret file Excel (.xlsx) atau CSV (.csv) ke sini, atau klik untuk memilih file
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Mendukung ekspor Order TikTok Shop, Shopee Seller Center, atau Template Toko (maks. 10 MB)
                    </div>
                  </>
                )}
              </div>
            </div>

            {parsedFile && (
              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setShowMappingPanel((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-teal-400" />
                  <span>Pemetaan Kolom</span>
                  {showMappingPanel ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleResetUpload}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-300 cursor-pointer"
                  title="Bersihkan file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {parseError && (
          <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-medium flex items-center gap-2">
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Collapsible Column Mapping Panel */}
        {parsedFile && showMappingPanel && (
          <div className="p-4 rounded-xl bg-slate-900/90 border border-teal-500/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-extrabold text-teal-300 uppercase tracking-wider">
                Penyesuaian Pemetaan Kolom File
              </div>
              <span className="text-[11px] text-slate-400">
                Pastikan kolom wajib (*) sudah sesuai dengan isi file Anda
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {renderMappingSelect('No. Pesanan / Order ID', 'orderNo', true)}
              {renderMappingSelect('Qty / Jumlah', 'qty', true)}
              {renderMappingSelect('SKU Produk / Seller SKU', 'sku')}
              {renderMappingSelect('Nama Produk', 'productName')}
              {renderMappingSelect('Harga Satuan', 'unitPrice')}
              {renderMappingSelect('Subtotal Harga', 'subtotal')}
              {renderMappingSelect('Diskon per Item', 'discountPerUnit')}
              {renderMappingSelect('Tanggal Order', 'date')}
              {renderMappingSelect('Status Pesanan', 'status')}
              {renderMappingSelect('Nama Pembeli', 'buyerName')}
              {renderMappingSelect('No. HP Pembeli', 'buyerPhone')}
              {renderMappingSelect('Channel / Sumber', 'channel')}
            </div>
          </div>
        )}
      </div>

      {/* Import Result Banner */}
      {importResult && (
        <div className="bg-slate-950 rounded-2xl border border-emerald-500/40 p-4 shadow-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Import Selesai: {importResult.importedCount} Pesanan Berhasil Dicatat
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Stok gudang dan riwayat mutasi keluar telah diperbarui otomatis.
                  {importResult.skippedDuplicates.length > 0 &&
                    ` (${importResult.skippedDuplicates.length} duplikat dilewati)`}
                  {importResult.failedOrders.length > 0 &&
                    ` (${importResult.failedOrders.length} pesanan gagal)`}
                </p>
              </div>
            </div>
            {onGoToHistory && (
              <button
                type="button"
                onClick={onGoToHistory}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Lihat di Riwayat Nota</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {importResult.failedOrders.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/30 space-y-1 text-xs">
              <div className="font-bold text-rose-300">Pesanan yang gagal diimpor:</div>
              {importResult.failedOrders.map((f, i) => (
                <div key={`${f.invoiceNo}-${i}`} className="text-rose-200 font-mono text-[11px]">
                  • {f.invoiceNo}: {f.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {importError && (
        <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs font-medium flex items-center gap-2">
          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{importError}</span>
        </div>
      )}

      {/* Preview Section when File Parsed */}
      {parsedFile && (
        <div className="space-y-3">
          {/* Summary Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Siap Diimpor
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono tabular-nums text-emerald-400">
                  {stats.selectedCount}
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  dari {stats.readyCount} siap
                </span>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Duplikat (Sudah Ada)
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono tabular-nums text-sky-400">
                  {stats.duplicateCount}
                </span>
                <span className="text-[11px] text-slate-400">Otomatis dilewati</span>
              </div>
            </div>

            <div className="bg-slate-950 border border-amber-500/30 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Perlu Mapping / Stok / Batal
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-black font-mono tabular-nums text-amber-400">
                  {stats.attentionCount}
                </span>
                <span className="text-[11px] text-slate-400">Dari {stats.totalOrders} order</span>
              </div>
            </div>

            <div className="bg-slate-950 border border-teal-500/30 rounded-2xl p-3.5">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Omzet Terpilih
              </div>
              <div className="mt-1 text-lg sm:text-xl font-black font-mono tabular-nums text-amber-400 truncate">
                {formatRupiah(stats.selectedRevenue)}
              </div>
            </div>
          </div>

          {/* Preview Controls & Table */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Cari Order ID / SKU / Pembeli..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowInsufficientStock}
                    onChange={(e) => setAllowInsufficientStock(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-950 text-teal-500 focus:ring-teal-500"
                  />
                  <span>Izinkan import meski stok gudang kurang (stok jadi 0)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeCancelledOrders}
                    onChange={(e) => setIncludeCancelledOrders(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-950 text-teal-500 focus:ring-teal-500"
                  />
                  <span>Sertakan status Batal/Belum Bayar</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                {readyOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSelectAllReady(stats.selectedCount < readyOrders.length)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    {stats.selectedCount < readyOrders.length ? 'Pilih Semua Siap' : 'Batal Pilih Semua'}
                  </button>
                )}

                <button
                  type="button"
                  disabled={stats.selectedCount === 0 || isImporting}
                  onClick={handleExecuteImport}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-extrabold flex items-center gap-2 shadow-lg transition-all cursor-pointer whitespace-nowrap"
                >
                  {isImporting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Mengimpor & Memotong Stok...</span>
                    </>
                  ) : (
                    <>
                      <PackageCheck className="w-4 h-4" />
                      <span>Impor {stats.selectedCount} Pesanan & Potong Stok</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {!mapping.orderNo || !mapping.qty ? (
              <div className="p-8 text-center text-xs text-amber-300 space-y-2">
                <AlertTriangle className="w-6 h-6 mx-auto text-amber-400" />
                <div className="font-bold">
                  Kolom &quot;No. Pesanan&quot; dan &quot;Qty&quot; belum terpetakan.
                </div>
                <div className="text-slate-400">
                  Silakan pilih kolom yang sesuai pada panel Pemetaan Kolom di atas.
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 whitespace-nowrap">
                    <tr>
                      <th className="py-2 pl-4 pr-2 w-10 text-center">Pilih</th>
                      <th className="py-2 px-3">Pesanan &amp; Channel</th>
                      <th className="py-2 px-3">Item &amp; Pencocokan Barang Gudang</th>
                      <th className="py-2 px-3 text-right whitespace-nowrap">Total</th>
                      <th className="py-2 pl-3 pr-4 text-center whitespace-nowrap">Status Import</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-500 italic">
                          Tidak ada pesanan yang sesuai dengan file atau kata kunci pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((ord) => {
                        const isReady = ord.statusCategory === 'ready';
                        const isChecked = isReady && !deselectedInvoices[ord.invoiceNo];

                        return (
                          <tr
                            key={ord.invoiceNo}
                            className={`transition-colors ${
                              isReady ? 'bg-slate-950 hover:bg-slate-900/70' : 'bg-slate-950/60 opacity-85'
                            }`}
                          >
                            <td className="py-2.5 pl-4 pr-2 text-center align-top">
                              <input
                                type="checkbox"
                                disabled={!isReady}
                                checked={isChecked}
                                onChange={() => handleToggleOrderSelection(ord.invoiceNo)}
                                className="mt-1 rounded border-slate-600 bg-slate-900 text-teal-500 focus:ring-teal-500 disabled:opacity-40 cursor-pointer"
                              />
                            </td>

                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    CHANNEL_BADGE_CLASS[ord.channel]
                                  }`}
                                >
                                  {ord.channel}
                                </span>
                                <span className="font-mono font-bold text-amber-400">
                                  {ord.invoiceNo}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-300 font-semibold mt-1">
                                {ord.customerName}
                              </div>
                              <div className="text-[10.5px] text-slate-400 font-mono">
                                {ord.date}
                                {ord.rawStatus ? ` • ${ord.rawStatus}` : ''}
                              </div>
                            </td>

                            <td className="py-2.5 px-3 align-top min-w-[320px]">
                              <div className="space-y-2">
                                {ord.items.map((it, idx) => {
                                  const itemUid = `${ord.invoiceNo}-${idx}`;
                                  const prod = it.matchedProduct;
                                  const showSelector = !prod || editingItemKey === itemUid;

                                  return (
                                    <div
                                      key={itemUid}
                                      className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="text-[11.5px] font-semibold text-slate-100">
                                          {it.rawSku && (
                                            <span className="font-mono text-[10.5px] text-cyan-300 mr-1.5">
                                              [{it.rawSku}]
                                            </span>
                                          )}
                                          <span>{it.rawName}</span>
                                        </div>
                                        <div className="font-mono text-[11px] text-slate-200 tabular-nums whitespace-nowrap">
                                          <strong className="text-sky-300">{it.qty}x</strong>{' '}
                                          {formatRupiah(it.sellPrice)}
                                        </div>
                                      </div>

                                      {!showSelector && prod ? (
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                                          <div className="flex items-center gap-1.5 text-emerald-300">
                                            <Check className="w-3 h-3 shrink-0" />
                                            <span>
                                              Cocok: <strong>{prod.name}</strong> ({prod.sku})
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.2 rounded font-mono ${
                                                prod.stock < it.qty
                                                  ? 'bg-rose-950 text-rose-300 border border-rose-500/40'
                                                  : 'bg-slate-950 text-slate-300 border border-slate-700'
                                              }`}
                                            >
                                              Stok: {prod.stock} → {Math.max(0, prod.stock - it.qty)}{' '}
                                              {prod.unit}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setEditingItemKey(itemUid)}
                                            className="text-[10.5px] text-slate-400 hover:text-cyan-300 underline cursor-pointer"
                                          >
                                            Ubah Produk
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                          <select
                                            value={prod?.id || ''}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setManualProductMap((prev) => ({
                                                ...prev,
                                                [it.manualKey]: val,
                                              }));
                                              if (val) setEditingItemKey(null);
                                            }}
                                            className="flex-1 min-w-[220px] px-2 py-1 rounded-md bg-slate-950 border border-amber-500/60 text-[11px] text-slate-100 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                          >
                                            <option value="">
                                              -- Pilih Produk Gudang untuk SKU/Nama Ini --
                                            </option>
                                            {products.map((p) => (
                                              <option key={p.id} value={p.id}>
                                                {p.sku} — {p.name} (Stok: {p.stock} {p.unit})
                                              </option>
                                            ))}
                                          </select>
                                          {editingItemKey === itemUid && (
                                            <button
                                              type="button"
                                              onClick={() => setEditingItemKey(null)}
                                              className="text-[10.5px] text-slate-400 hover:text-white cursor-pointer"
                                            >
                                              Tutup
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>

                            <td className="py-2.5 px-3 text-right align-top font-mono font-bold tabular-nums text-amber-400 whitespace-nowrap">
                              {formatRupiah(ord.totalAmount)}
                            </td>

                            <td className="py-2.5 pl-3 pr-4 text-center align-top whitespace-nowrap">
                              {ord.statusCategory === 'ready' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/80 text-emerald-300 border border-emerald-700/70 text-[10.5px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Siap Import</span>
                                </span>
                              )}
                              {ord.statusCategory === 'duplicate' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-950/80 text-sky-300 border border-sky-700/70 text-[10.5px] font-bold">
                                  <span>Sudah Diimpor</span>
                                </span>
                              )}
                              {ord.statusCategory === 'unmatched' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-950/80 text-amber-300 border border-amber-700/70 text-[10.5px] font-bold">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Perlu Mapping SKU</span>
                                </span>
                              )}
                              {ord.statusCategory === 'insufficient_stock' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/80 text-rose-300 border border-rose-700/70 text-[10.5px] font-bold">
                                  <XCircle className="w-3 h-3" />
                                  <span>Stok Kurang</span>
                                </span>
                              )}
                              {ord.statusCategory === 'cancelled' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 text-[10.5px] font-bold">
                                  <span>Status Batal/Belum Bayar</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
