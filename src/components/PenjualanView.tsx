import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ShoppingCart, 
  Search, 
  Plus, 
  Minus, 
  Trash2, 
  CreditCard, 
  QrCode, 
  Banknote, 
  Clock, 
  Printer, 
  UserPlus, 
  CheckCircle2, 
  X,
  FileText,
  Building2,
  DollarSign,
  ChevronDown,
  User,
  Check,
  Phone,
  MapPin,
  Calendar,
  Filter,
  ScanBarcode,
  Volume2,
  VolumeX,
  AlertTriangle,
  FileSpreadsheet
} from 'lucide-react';
import { Product, SaleTransaction, SaleItem, Customer, StockMutation, StoreSettings, MasterOptionItem } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api, isNoInternetError } from '../services/api';
import { PrintNotaModal } from './PrintNotaModal';
import { NumericInput } from './NumericInput';
import { MarketplaceImportView } from './MarketplaceImportView';

// Helper format date dd/mm/yyyy
export const formatToDDMMYYYY = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = cleanDate.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  }
  return dateStr;
};

const getLocalDateString = (daysOffset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

interface PenjualanViewProps {
  products: Product[];
  setProducts: (p: Product[]) => void;
  sales: SaleTransaction[];
  setSales: (s: SaleTransaction[]) => void;
  customers: Customer[];
  setCustomers: (c: Customer[]) => void;
  mutations: StockMutation[];
  setMutations: (m: StockMutation[]) => void;
  storeSettings?: StoreSettings | null;
  productCategories: MasterOptionItem[];
}

export const PenjualanView: React.FC<PenjualanViewProps> = ({
  products,
  setProducts,
  sales,
  setSales,
  customers,
  setCustomers,
  mutations,
  setMutations,
  storeSettings,
  productCategories,
}) => {
  const [subTab, setSubTab] = useState<'pos' | 'import' | 'history'>('pos');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Barcode Reader (USB / Wireless HID Scanner) State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isScannerListening, setIsScannerListening] = useState(true);
  const [isScannerSoundOn, setIsScannerSoundOn] = useState(true);
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
    code?: string;
    timestamp: number;
  } | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const scanBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const feedbackTimerRef = useRef<number | null>(null);
  
  // Cart State
  const activeCustomers = customers.filter(c => c.isActive !== false);
  const [cartItems, setCartItems] = useState<SaleItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer>(
    activeCustomers[0] || { id: 'cust-1', name: 'Pelanggan Umum / Cash', phone: '-', address: '-', debtBalance: 0, isActive: true }
  );
  const [paymentMethod, setPaymentMethod] = useState<'Tunai' | 'QRIS' | 'Transfer Bank' | 'Tempo (Piutang)'>('Tunai');
  const [dueDate, setDueDate] = useState<string>(() => getLocalDateString(14));
  const [paidInput, setPaidInput] = useState<string>('');
  const [saleNotes, setSaleNotes] = useState<string>('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [activePrintSale, setActivePrintSale] = useState<SaleTransaction | null>(null);
  const [detailTargetSale, setDetailTargetSale] = useState<SaleTransaction | null>(null);
  const [lunasTargetSale, setLunasTargetSale] = useState<SaleTransaction | null>(null);
  const [isMarkingLunas, setIsMarkingLunas] = useState(false);
  const [lunasError, setLunasError] = useState<string | null>(null);

  // New Customer Modal State
  const [isNewCustModalOpen, setIsNewCustModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  // Customer Search & Dropdown State
  const [isCustSearchOpen, setIsCustSearchOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const activeList = customers.filter(c => c.isActive !== false);
    if (activeList.length === 0) return;
    const matched = activeList.find(c => c.id === selectedCustomer.id);
    if (matched) {
      if (
        matched.name !== selectedCustomer.name ||
        matched.phone !== selectedCustomer.phone ||
        matched.address !== selectedCustomer.address ||
        matched.debtBalance !== selectedCustomer.debtBalance
      ) {
        setSelectedCustomer(matched);
      }
    } else {
      const defaultCust = activeList.find(c => c.id === 'cust-1') || activeList[0];
      setSelectedCustomer(defaultCust);
    }
  }, [customers, selectedCustomer]);

  // Close customer search dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (customerDropdownRef.current && !customerDropdownRef.current.contains(event.target as Node)) {
        setIsCustSearchOpen(false);
      }
    };
    if (isCustSearchOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isCustSearchOpen]);

  // Filtered customer list for search (active customers only)
  const filteredCustList = activeCustomers.filter(c => {
    const q = customerQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.phone && c.phone.toLowerCase().includes(q)) ||
      (c.address && c.address.toLowerCase().includes(q))
    );
  });

  // Cart Calculations
  const cartSubtotal = cartItems.reduce((acc, item) => acc + item.subtotal, 0);
  const cartDiscountTotal = cartItems.reduce((acc, item) => acc + (item.discountPerUnit * item.qty), 0);
  const cartTotal = cartSubtotal - cartDiscountTotal;
  const numPaid = Number(paidInput) || 0;
  const changeAmount = paymentMethod === 'Tunai' ? Math.max(0, numPaid - cartTotal) : 0;

  // Filter Catalog
  const filteredProducts = products.filter(p => {
    const q = searchTerm.toLowerCase();
    const matchesSearch = p.name.toLowerCase().includes(q) ||
                          p.sku.toLowerCase().includes(q) ||
                          (p.description && p.description.toLowerCase().includes(q)) ||
                          (p.barcode && p.barcode.includes(searchTerm));
    const matchesCategory = selectedCategory === 'all' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // History Filter States (Semua / Bulan / Tanggal Tertentu + Status)
  const [historyFilterType, setHistoryFilterType] = useState<'all' | 'month' | 'date'>('all');
  const [historyFilterDate, setHistoryFilterDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [historyFilterMonth, setHistoryFilterMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [historySearchTerm, setHistorySearchTerm] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'Lunas' | 'Piutang'>('all');

  // Helper nama bulan bahasa Indonesia
  const formatIndonesianMonth = (ymStr: string): string => {
    if (!ymStr) return '-';
    const [year, month] = ymStr.split('-');
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const idx = parseInt(month, 10) - 1;
    return `${months[idx] || month} ${year}`;
  };

  // Base Filtered Sales (Date/Month/Search) for summary breakdown
  const baseFilteredSales = sales.filter(sale => {
    const cleanDate = sale.date ? (sale.date.includes('T') ? sale.date.split('T')[0] : sale.date) : '';

    if (historyFilterType === 'date' && historyFilterDate) {
      if (cleanDate !== historyFilterDate) return false;
    } else if (historyFilterType === 'month' && historyFilterMonth) {
      if (!cleanDate.startsWith(historyFilterMonth)) return false;
    }

    if (historySearchTerm.trim()) {
      const q = historySearchTerm.toLowerCase().trim();
      const matchInv = sale.invoiceNo?.toLowerCase().includes(q);
      const matchCust = sale.customerName?.toLowerCase().includes(q);
      const matchPayment = sale.paymentMethod?.toLowerCase().includes(q);
      const matchNotes = sale.notes?.toLowerCase().includes(q);
      if (!matchInv && !matchCust && !matchPayment && !matchNotes) return false;
    }

    return true;
  });

  // Filtered Sales including Status Filter (Lunas / Piutang / Semua)
  const filteredSales = baseFilteredSales.filter(sale => {
    if (historyStatusFilter !== 'all' && sale.paymentStatus !== historyStatusFilter) {
      return false;
    }
    return true;
  });

  const summaryTotalSales = baseFilteredSales.reduce((sum, s) => sum + (s.total || 0), 0);
  const summaryTotalLunas = baseFilteredSales.filter(s => s.paymentStatus === 'Lunas').reduce((sum, s) => sum + (s.total || 0), 0);
  const summaryTotalPiutang = baseFilteredSales.filter(s => s.paymentStatus === 'Piutang').reduce((sum, s) => sum + (s.total || 0), 0);

  const totalFilteredSales = filteredSales.reduce((sum, s) => sum + (s.total || 0), 0);
  const totalFilteredLunas = filteredSales.filter(s => s.paymentStatus === 'Lunas').reduce((sum, s) => sum + (s.total || 0), 0);
  const totalFilteredPiutang = filteredSales.filter(s => s.paymentStatus === 'Piutang').reduce((sum, s) => sum + (s.total || 0), 0);

  // Web Audio POS Beep feedback (no external audio assets required)
  const playScanBeep = useCallback((kind: 'success' | 'error') => {
    if (!isScannerSoundOn) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (kind === 'success') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1480, now);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.095);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.setValueAtTime(240, now + 0.09);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
      }

      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 300);
    } catch {
      // Ignore audio errors if browser blocks autoplay
    }
  }, [isScannerSoundOn]);

  const showScanFeedback = useCallback((type: 'success' | 'error' | 'warning', message: string, code?: string) => {
    setScanFeedback({ type, message, code, timestamp: Date.now() });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setScanFeedback(null);
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleAddToCart = useCallback((product: Product, source: 'click' | 'scan' = 'click'): boolean => {
    if (product.stock <= 0) {
      if (source === 'scan') playScanBeep('error');
      showScanFeedback('warning', `Stok ${product.name} habis! Lakukan pembelian/restock terlebih dahulu.`, product.barcode || product.sku);
      return false;
    }

    let addedOk = false;
    let nextQty = 1;

    setCartItems((prev) => {
      const existingIdx = prev.findIndex(item => item.productId === product.id);
      if (existingIdx >= 0) {
        const currentQty = prev[existingIdx].qty;
        if (currentQty + 1 > product.stock) {
          return prev;
        }
        addedOk = true;
        nextQty = currentQty + 1;
        return prev.map((item, idx) =>
          idx === existingIdx
            ? { ...item, qty: nextQty, subtotal: nextQty * item.sellPrice }
            : item
        );
      }
      addedOk = true;
      nextQty = 1;
      return [
        ...prev,
        {
          productId: product.id,
          productSku: product.sku,
          productName: product.name,
          unit: product.unit,
          buyPrice: product.buyPrice,
          sellPrice: product.sellPrice,
          qty: 1,
          discountPerUnit: 0,
          subtotal: product.sellPrice
        }
      ];
    });

    // Check against current cart synchronously for immediate feedback accuracy
    const existingItem = cartItems.find(item => item.productId === product.id);
    if (existingItem && existingItem.qty + 1 > product.stock) {
      if (source === 'scan') playScanBeep('error');
      showScanFeedback('warning', `Jumlah ${product.name} sudah mencapai batas stok tersedia (${product.stock} ${product.unit}).`, product.barcode || product.sku);
      return false;
    }

    const predictedQty = existingItem ? existingItem.qty + 1 : 1;
    if (source === 'scan') {
      playScanBeep('success');
      showScanFeedback(
        'success',
        `+1 ${product.name} (Total di keranjang: ${predictedQty} ${product.unit})`,
        product.barcode || product.sku
      );
    }
    return addedOk || true;
  }, [cartItems, playScanBeep, showScanFeedback]);

  const findProductByBarcode = useCallback((rawCode: string): Product | undefined => {
    const clean = rawCode.trim();
    if (!clean) return undefined;
    const lower = clean.toLowerCase();

    // 1. Exact match on barcode field
    const exactBarcode = products.find(p => p.barcode && p.barcode.trim().toLowerCase() === lower);
    if (exactBarcode) return exactBarcode;

    // 2. Exact match on SKU (matches labels printed via Master Barang when barcode field is empty)
    const exactSku = products.find(p => p.sku && p.sku.trim().toLowerCase() === lower);
    if (exactSku) return exactSku;

    // 3. Normalized alphanumeric match (handles scanners that omit dashes/spaces)
    const stripped = lower.replace(/[^a-z0-9]/g, '');
    if (stripped.length >= 3) {
      const normalizedMatches = products.filter(p => {
        const b = (p.barcode || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const s = (p.sku || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return (b && b === stripped) || (s && s === stripped);
      });
      if (normalizedMatches.length === 1) return normalizedMatches[0];
    }

    return undefined;
  }, [products]);

  const processScannedBarcode = useCallback((rawCode: string): boolean => {
    const code = rawCode.trim();
    if (!code) return false;
    const matched = findProductByBarcode(code);
    if (!matched) {
      playScanBeep('error');
      showScanFeedback('error', `Barcode / SKU "${code}" tidak ditemukan di Master Material.`, code);
      return false;
    }
    return handleAddToCart(matched, 'scan');
  }, [findProductByBarcode, handleAddToCart, playScanBeep, showScanFeedback]);

  // Global keyboard-wedge HID barcode scanner listener + F2 shortcut to focus scanner box
  useEffect(() => {
    if (subTab !== 'pos') return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Shortcut F2 -> focus dedicated barcode scanner input immediately
      if (e.key === 'F2') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
        return;
      }

      if (!isScannerListening) return;
      // Ignore while any modal is open
      if (activePrintSale || isNewCustModalOpen || detailTargetSale || lunasTargetSale) return;

      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase() || '';
      const isTypingInInput =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      // Let dedicated barcode input or other inputs handle their own keystrokes
      if (isTypingInInput) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const now = Date.now();
      const delta = now - lastKeyTimeRef.current;

      if (e.key === 'Enter') {
        const buffered = scanBufferRef.current.trim();
        scanBufferRef.current = '';
        lastKeyTimeRef.current = 0;
        // Hardware scanners transmit characters rapidly (< 120ms gap) and >= 3 chars
        if (buffered.length >= 3 && delta < 160) {
          e.preventDefault();
          processScannedBarcode(buffered);
        }
        return;
      }

      if (e.key.length === 1) {
        if (delta > 120) {
          scanBufferRef.current = e.key;
        } else {
          scanBufferRef.current += e.key;
        }
        lastKeyTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    subTab,
    isScannerListening,
    activePrintSale,
    isNewCustModalOpen,
    detailTargetSale,
    lunasTargetSale,
    processScannedBarcode,
  ]);

  const handleUpdateCartQty = (index: number, newQty: number) => {
    if (newQty <= 0) {
      setCartItems(cartItems.filter((_, idx) => idx !== index));
      return;
    }
    const item = cartItems[index];
    const prod = products.find(p => p.id === item.productId);
    if (prod && newQty > prod.stock) {
      alert(`Stok hanya tersedia ${prod.stock} ${prod.unit}.`);
      return;
    }
    const updated = [...cartItems];
    updated[index].qty = newQty;
    updated[index].subtotal = newQty * updated[index].sellPrice;
    setCartItems(updated);
  };

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRemoveCartItem = (index: number) => {
    setCartItems(cartItems.filter((_, idx) => idx !== index));
  };

  const handleCheckout = async () => {
    if (cartItems.length === 0) {
      alert('Keranjang belanja masih kosong.');
      return;
    }

    setCheckoutError(null);

    if (paymentMethod === 'Tunai' && numPaid < cartTotal) {
      setCheckoutError(`Nominal pembayaran tunai (Rp ${numPaid.toLocaleString('id-ID')}) kurang dari total belanja (Rp ${cartTotal.toLocaleString('id-ID')}).`);
      return;
    }

    const invoiceNo = `INV-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(100 + Math.random() * 900)}`;
    const isTempo = paymentMethod === 'Tempo (Piutang)';

    if (isTempo && !dueDate) {
      setCheckoutError('Mohon tentukan tanggal jatuh tempo terlebih dahulu untuk transaksi Tempo (Piutang).');
      return;
    }

    const paymentStatus = isTempo ? 'Piutang' : 'Lunas';
    const actualPaid = isTempo ? 0 : (paymentMethod === 'Tunai' ? numPaid : cartTotal);

    const newSale: SaleTransaction = {
      id: `sale-${Date.now()}`,
      invoiceNo,
      date: getLocalDateString(0),
      customerName: selectedCustomer.name,
      customerId: selectedCustomer.id,
      customerPhone: selectedCustomer.phone,
      items: cartItems,
      subtotal: cartSubtotal,
      discountTotal: cartDiscountTotal,
      tax: 0,
      total: cartTotal,
      paidAmount: actualPaid,
      changeAmount,
      paymentMethod,
      paymentStatus,
      dueDate: isTempo ? dueDate : undefined,
      notes: saleNotes,
      createdAt: new Date().toISOString()
    };

    setIsSubmitting(true);
    try {
      // 1. Direct save to user's remote MySQL VPS database
      const res = await api.createSale(newSale);
      const savedSale = res.sale || newSale;

      // 2. Update sales state
      const updatedSales = [savedSale, ...sales];
      setSales(updatedSales);

      // 3. Update products stock and mutations
      const newMutationsList: StockMutation[] = [];
      let updatedProducts = [...products];

      cartItems.forEach(item => {
        const prodIdx = updatedProducts.findIndex(p => p.id === item.productId);
        if (prodIdx >= 0) {
          const prod = updatedProducts[prodIdx];
          const stockBefore = prod.stock;
          const stockAfter = Math.max(0, stockBefore - item.qty);

          updatedProducts[prodIdx] = {
            ...prod,
            stock: stockAfter,
            updatedAt: new Date().toISOString()
          };

          newMutationsList.push({
            id: `mut-${Date.now()}-${Math.random().toString(36).substring(2,5)}`,
            date: newSale.date,
            productId: prod.id,
            productName: prod.name,
            unit: prod.unit,
            type: 'keluar',
            qty: item.qty,
            stockBefore,
            stockAfter,
            referenceNo: invoiceNo,
            notes: `Penjualan Kasir ke ${selectedCustomer.name}`,
            createdAt: new Date().toISOString()
          });
        }
      });

      setProducts(updatedProducts);

      const updatedMutations = [...newMutationsList, ...mutations];
      setMutations(updatedMutations);

      // 4. Update customer debt if Tempo
      if (isTempo && selectedCustomer.id !== 'cust-1') {
        const updatedCustomers = customers.map(c => c.id === selectedCustomer.id ? {
          ...c,
          debtBalance: c.debtBalance + cartTotal
        } : c);
        setCustomers(updatedCustomers);
      }

      notifyDataChanged();

      setCartItems([]);
      setPaidInput('');
      setSaleNotes('');
      setDueDate(getLocalDateString(14));
      setCheckoutError(null);
      setActivePrintSale(savedSale);
    } catch (err: any) {
      console.error('Checkout error:', err);
      setCheckoutError(`Gagal menyimpan ke database MySQL: ${err.message || 'Koneksi error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName) return;
    const newCust: Customer = {
      id: `cust-${Date.now()}`,
      name: newCustName,
      phone: newCustPhone || '-',
      address: newCustAddress || '-',
      debtBalance: 0
    };
    try {
      await api.createCustomer(newCust);
      const updated = [...customers, newCust];
      setCustomers(updated);
      notifyDataChanged();
      setSelectedCustomer(newCust);
      setIsNewCustModalOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      console.error('MySQL create customer error:', err);
      alert(`Gagal menyimpan pelanggan baru ke database MySQL: ${err?.message || 'Koneksi error'}`);
    }
  };

  const handleOpenMarkPiutangLunas = (sale: SaleTransaction) => {
    setLunasError(null);
    setLunasTargetSale(sale);
  };

  const confirmMarkPiutangLunas = async () => {
    if (!lunasTargetSale || isMarkingLunas) return;
    setIsMarkingLunas(true);
    setLunasError(null);
    try {
      await api.markPiutangLunas(lunasTargetSale.id);

      const updatedSales = sales.map(s =>
        s.id === lunasTargetSale.id
          ? {
              ...s,
              paymentStatus: 'Lunas' as const,
              paidAmount: s.total,
            }
          : s
      );
      setSales(updatedSales);

      if (lunasTargetSale.customerId) {
        const updatedCustomers = customers.map(c =>
          c.id === lunasTargetSale.customerId
            ? {
                ...c,
                debtBalance: Math.max(0, (c.debtBalance || 0) - (lunasTargetSale.total || 0)),
              }
            : c
        );
        setCustomers(updatedCustomers);
      }

      notifyDataChanged();
      setLunasTargetSale(null);
    } catch (err: any) {
      console.error('Piutang sync error:', err);
      setLunasError(err?.message || 'Gagal menandai nota sebagai Lunas di database MySQL.');
    } finally {
      setIsMarkingLunas(false);
    }
  };

  const handleVoidSale = async (sale: SaleTransaction) => {
    if (window.confirm(`VOID/HAPUS NOTA ${sale.invoiceNo}? \n\nPERINGATAN: Stok bahan tas akan dikembalikan otomatis dan saldo piutang pelanggan (jika ada) akan dikurangi.`)) {
      try {
        // 1. Delete from remote MySQL (with atomic stock, mutation & debt rollback)
        await api.deleteSale(sale.id);
      } catch (err: any) {
        if (isNoInternetError(err)) return;
        console.error('MySQL delete sale sync error:', err);
        alert(`Gagal menghapus/void nota dari database MySQL: ${err?.message || 'Koneksi error'}`);
        return;
      }

      // 2. Rollback Products Stock & Add Mutation
      const updatedProducts = [...products];
      const rollbackMutations: StockMutation[] = [];

      sale.items.forEach(item => {
        const prodIdx = updatedProducts.findIndex(p => p.id === item.productId);
        if (prodIdx >= 0) {
          const prod = updatedProducts[prodIdx];
          const stockBefore = prod.stock;
          const stockAfter = stockBefore + item.qty;

          updatedProducts[prodIdx] = {
            ...prod,
            stock: stockAfter,
            updatedAt: new Date().toISOString()
          };

          rollbackMutations.push({
            id: `mut-${Date.now()}-${Math.random().toString(36).substring(2,5)}`,
            date: new Date().toISOString().split('T')[0],
            productId: prod.id,
            productName: prod.name,
            unit: prod.unit,
            type: 'masuk',
            qty: item.qty,
            stockBefore,
            stockAfter,
            referenceNo: `VOID-${sale.invoiceNo}`,
            notes: `PEMBATALAN/VOID Nota ${sale.invoiceNo}`,
            createdAt: new Date().toISOString()
          });
        }
      });

      setProducts(updatedProducts);

      const updatedMutations = [...rollbackMutations, ...mutations];
      setMutations(updatedMutations);

      // 3. Rollback Customer Debt if applicable
      if (sale.paymentStatus === 'Piutang' && sale.customerId) {
        const updatedCustomers = customers.map(c => c.id === sale.customerId ? {
          ...c,
          debtBalance: Math.max(0, c.debtBalance - sale.total)
        } : c);
        setCustomers(updatedCustomers);
      }

      // 4. Remove from sales list & re-sync from MySQL
      const updatedSales = sales.filter(s => s.id !== sale.id);
      setSales(updatedSales);
      notifyDataChanged();

      alert(`Nota ${sale.invoiceNo} berhasil di-VOID. Stok telah kembali.`);
    }
  };

  return (
    <div className="space-y-3">
      
      {/* Sub Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-amber-600 via-amber-700 to-indigo-800 text-white border border-amber-500/30 rounded-2xl px-3 py-1.5 shadow-md">
        <div className="flex flex-wrap items-center gap-1.5 p-0.5 bg-white/10 backdrop-blur-md rounded-xl border border-white/20">
          <button
            onClick={() => setSubTab('pos')}
            className={`px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap ${
              subTab === 'pos'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-amber-100 hover:bg-white/10 hover:text-white'
            }`}
          >
            <ShoppingCart className={`w-3.5 h-3.5 ${subTab === 'pos' ? 'text-blue-600' : 'text-amber-200'}`} />
            <span>Kasir POS Penjualan</span>
          </button>
          <button
            onClick={() => setSubTab('import')}
            className={`px-3.5 py-1.5 text-xs font-extrabold rounded-lg transition-all flex items-center gap-2 whitespace-nowrap ${
              subTab === 'import'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-amber-100 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileSpreadsheet className={`w-3.5 h-3.5 ${subTab === 'import' ? 'text-teal-600' : 'text-emerald-200'}`} />
            <span>Import Order Marketplace</span>
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-amber-100 hover:bg-white/10 hover:text-white'
            }`}
          >
            Riwayat Nota & Piutang ({sales.length})
          </button>
        </div>

        {subTab === 'pos' && (
          <div className="text-xs font-extrabold text-amber-100 font-mono hidden sm:block">
            Klik bahan / barang untuk menambah ke keranjang belanja
          </div>
        )}
        {subTab === 'import' && (
          <div className="text-xs font-extrabold text-teal-100 font-mono hidden sm:block">
            TikTok Shop • Shopee • Tokopedia • Excel/CSV
          </div>
        )}
      </div>

      {subTab === 'pos' ? (
        /* POS Mode Grid */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left Column: Product Catalog Grid (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-2.5">
            
            {/* Barcode Reader Input + Search & Category Filter */}
            <div className="space-y-2 shrink-0">
              {/* Dedicated Barcode Scanner Bar */}
              <div className="p-2.5 rounded-xl bg-emerald-950/85 border-2 border-emerald-500/80 shadow-md space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-300 uppercase tracking-wider">
                      <ScanBarcode className="w-4 h-4 text-emerald-400" />
                      <span>Scan Barcode Reader</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      isScannerListening
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isScannerListening ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`}></span>
                      {isScannerListening ? 'Auto-Scan Aktif' : 'Auto-Scan Nonaktif'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsScannerListening((v) => !v)}
                      title="Aktif/nonaktifkan deteksi otomatis scanner barcode tanpa harus klik kolom scan"
                      className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                        isScannerListening
                          ? 'bg-emerald-700/60 hover:bg-emerald-700 text-emerald-100 border-emerald-500/60'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                      }`}
                    >
                      {isScannerListening ? 'Hands-Free: ON' : 'Hands-Free: OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsScannerSoundOn((v) => !v)}
                      title={isScannerSoundOn ? 'Matikan suara beep scan' : 'Nyalakan suara beep scan'}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-700/60 transition-colors cursor-pointer"
                    >
                      {isScannerSoundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!barcodeInput.trim()) return;
                    processScannedBarcode(barcodeInput);
                    setBarcodeInput('');
                    barcodeInputRef.current?.focus();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <ScanBarcode className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={barcodeInputRef}
                      type="text"
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      placeholder="Tembak barcode dengan alat scanner di sini atau tekan F2 (otomatis masuk keranjang)..."
                      autoComplete="off"
                      className="w-full pl-9 pr-8 py-2 text-xs rounded-lg bg-slate-950 border border-emerald-500/70 focus:border-emerald-300 focus:ring-2 focus:ring-emerald-400/40 focus:outline-none text-emerald-100 placeholder:text-emerald-300/60 font-mono font-bold transition-all"
                    />
                    {barcodeInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setBarcodeInput('');
                          barcodeInputRef.current?.focus();
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-400 hover:text-white cursor-pointer"
                        title="Bersihkan"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold whitespace-nowrap shadow-xs border border-emerald-400/50 cursor-pointer transition-colors"
                  >
                    + Tambah
                  </button>
                </form>

                {scanFeedback && (
                  <div
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-2 border ${
                      scanFeedback.type === 'success'
                        ? 'bg-emerald-900/70 border-emerald-500/60 text-emerald-100'
                        : scanFeedback.type === 'warning'
                          ? 'bg-amber-950/80 border-amber-500/60 text-amber-200'
                          : 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {scanFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      )}
                      <span className="truncate">{scanFeedback.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScanFeedback(null)}
                      className="text-white/70 hover:text-white shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchTerm.trim()) {
                      const exact = findProductByBarcode(searchTerm);
                      if (exact) {
                        e.preventDefault();
                        handleAddToCart(exact, 'scan');
                        setSearchTerm('');
                      }
                    }
                  }}
                  placeholder="Ketik Nama Material, SKU, atau Barcode (Enter jika kode persis)..."
                  className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
                />
              </div>

              {/* Category Segmented Controls */}
              <div className="flex items-center gap-1.5 overflow-x-auto pt-0 pb-2.5 px-0.5 custom-scrollbar text-xs">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition-all ${
                    selectedCategory === 'all'
                      ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                      : 'bg-slate-950 text-slate-400 border border-slate-800 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  Semua ({products.length})
                </button>
                {Array.from(
                  new Set([
                    ...productCategories.filter(c => c.isActive).map(c => c.name),
                    ...products.map(p => p.category).filter(Boolean),
                  ])
                ).map(cat => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg font-bold shrink-0 transition-all ${
                      selectedCategory === cat
                        ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:bg-slate-900 hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Catalog Table with Modern Black Aesthetic */}
            <div className="flex-1 bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden flex flex-col">
              <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs shrink-0">
                <span className="font-extrabold text-slate-200 uppercase tracking-wide font-mono flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                  Katalog Material ({filteredProducts.length} Item)
                </span>
                <span className="text-[11px] text-slate-200 font-mono hidden sm:inline">
                  Klik baris atau tombol (+) untuk memilih
                </span>
              </div>

              <div className="flex-1 overflow-x-auto max-h-[590px] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-800 text-slate-200 text-[11px] font-extrabold uppercase tracking-wider border-b border-slate-700 shadow-xs whitespace-nowrap">
                      <th className="py-2 px-3">Nama Material</th>
                      <th className="py-2 pl-2 pr-1.5 text-right w-px">Harga Jual</th>
                      <th className="py-2 px-1.5 text-right w-px">Sisa Stok</th>
                      <th className="py-2 pl-1 pr-3 text-center w-px">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-slate-500 italic">
                          Material tidak ditemukan dengan kata kunci "{searchTerm}".
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map(p => {
                        const isOutOfStock = p.stock === 0;
                        return (
                          <tr
                            key={p.id}
                            onClick={() => !isOutOfStock && handleAddToCart(p)}
                            className={`group transition-colors ${
                              isOutOfStock
                                ? 'opacity-40 bg-slate-950/60 cursor-not-allowed'
                                : 'cursor-pointer hover:bg-slate-900/90'
                            }`}
                          >
                            <td className="py-1.5 px-3">
                              <div className="font-bold text-slate-100 group-hover:text-amber-400 transition-colors leading-snug">
                                {p.name}
                              </div>
                              {p.description?.trim() && (
                                <div className="text-[10.5px] font-normal text-slate-400 leading-snug mt-0.5">
                                  {p.description}
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 pl-2 pr-1.5 text-right font-mono font-semibold tabular-nums text-amber-400 text-xs whitespace-nowrap w-px">
                              {formatRupiah(p.sellPrice)}
                            </td>
                            <td className="py-1.5 px-1.5 text-right whitespace-nowrap w-px">
                              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-semibold tabular-nums border ${
                                isOutOfStock
                                  ? 'bg-rose-950/80 text-rose-300 border-rose-800'
                                  : p.stock <= p.minStock
                                    ? 'bg-amber-950/80 text-amber-300 border-amber-800'
                                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-800/80'
                              }`}>
                                {p.stock} {p.unit}
                              </span>
                            </td>
                            <td className="py-1.5 pl-1 pr-3 text-right whitespace-nowrap w-px" onClick={(e) => e.stopPropagation()}>
                              <button
                                disabled={isOutOfStock}
                                onClick={() => handleAddToCart(p)}
                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-30 disabled:cursor-not-allowed text-white rounded-lg text-xs font-extrabold tracking-wide transition-all shadow-md shadow-blue-950/50 border border-blue-400/40 inline-flex items-center justify-center gap-1 hover:scale-105 active:scale-95"
                                title={isOutOfStock ? 'Stok habis' : `Pilih ${p.name}`}
                              >
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Pilih</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* Right Column: Interactive Shopping Cart (5 cols, Modern Black Theme) */}
          <div className="lg:col-span-5 bg-slate-950 rounded-2xl border border-slate-800 p-5 shadow-xl flex flex-col justify-between space-y-4 text-slate-100">
            
            <div className="space-y-4">
              
              {/* Cart Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2 font-extrabold text-sm text-white">
                  <ShoppingCart className="w-4 h-4 text-amber-500" />
                  <span>Keranjang Kasir</span>
                </div>
                <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/80 px-2.5 py-0.5 rounded-lg border border-amber-800/80">
                  {cartItems.length} Item
                </span>
              </div>

              {/* Customer Selector with Search Feature */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1" ref={customerDropdownRef}>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1 flex items-center justify-between">
                    <span>Pelanggan</span>
                    {selectedCustomer && selectedCustomer.phone && selectedCustomer.phone !== '-' && (
                      <span className="text-[10px] text-slate-300 font-mono">
                        {selectedCustomer.phone}
                      </span>
                    )}
                  </label>

                  <div className="relative">
                    {/* Trigger Selector */}
                    <button
                      type="button"
                      onClick={() => setIsCustSearchOpen(!isCustSearchOpen)}
                      className={`w-full px-3 py-2 text-xs bg-slate-900 border ${
                        isCustSearchOpen ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-800 hover:border-slate-700'
                      } rounded-xl font-bold text-slate-200 flex items-center justify-between transition-all text-left shadow-xs`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">{selectedCustomer.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-slate-400 pl-1">
                        <Search className="w-3.5 h-3.5 hover:text-white" />
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isCustSearchOpen ? 'rotate-180 text-blue-400' : ''}`} />
                      </div>
                    </button>

                    {/* Search & Selection Popover */}
                    {isCustSearchOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-slate-950 border border-slate-700 rounded-xl shadow-2xl z-40 p-2.5 space-y-2">
                        {/* Search Input */}
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-200 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            autoFocus
                            value={customerQuery}
                            onChange={(e) => setCustomerQuery(e.target.value)}
                            placeholder="Cari nama atau no. telp pelanggan..."
                            className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                          />
                          {customerQuery && (
                            <button
                              type="button"
                              onClick={() => setCustomerQuery('')}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {/* Customer List */}
                        <div className="max-h-52 overflow-y-auto space-y-1 custom-scrollbar">
                          {filteredCustList.length === 0 ? (
                            <div className="p-3 text-center text-[11px] text-slate-500 italic">
                              Pelanggan "{customerQuery}" tidak ditemukan.
                            </div>
                          ) : (
                            filteredCustList.map(c => {
                              const isSelected = selectedCustomer.id === c.id;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedCustomer(c);
                                    setIsCustSearchOpen(false);
                                    setCustomerQuery('');
                                  }}
                                  className={`w-full text-left p-2 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 ${
                                    isSelected
                                      ? 'bg-blue-600/30 text-blue-200 border border-blue-500/50 font-bold'
                                      : 'hover:bg-slate-900 text-slate-200'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="font-bold truncate">{c.name}</div>
                                    <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                                      {c.phone && c.phone !== '-' && <span>Telp: {c.phone}</span>}
                                      {c.debtBalance > 0 && (
                                        <span className="text-amber-400 font-bold">Piutang: {formatRupiah(c.debtBalance)}</span>
                                      )}
                                    </div>
                                  </div>
                                  {isSelected && (
                                    <Check className="w-4 h-4 text-blue-400 shrink-0" />
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsNewCustModalOpen(true)}
                  title="Tambah Pelanggan Baru"
                  className="mt-5 p-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-white transition-colors shadow-xs shrink-0 border border-blue-400/40"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>

              {/* Cart Item Rows */}
              <div className="space-y-2 h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                {cartItems.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 italic font-sans">
                    Keranjang kosong. Klik bahan / barang di sebelah kiri.
                  </div>
                ) : (
                  cartItems.map((item, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800/90 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-100 truncate">
                          {item.productName}
                        </div>
                        <div className="text-[11px] text-slate-300 font-mono">
                          {formatRupiah(item.sellPrice)} / {item.unit}
                        </div>
                      </div>

                      {/* Qty Controls */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleUpdateCartQty(idx, item.qty - 1)}
                          className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-extrabold font-mono text-white">
                          {item.qty}
                        </span>
                        <button
                          onClick={() => handleUpdateCartQty(idx, item.qty + 1)}
                          className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Subtotal */}
                      <div className="text-right shrink-0 min-w-[70px]">
                        <div className="font-extrabold font-mono text-amber-400">
                          {formatRupiah(item.subtotal)}
                        </div>
                      </div>
                      <button
                        onClick={() => handleRemoveCartItem(idx)}
                        className="text-slate-200 hover:text-rose-400 p-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Payment Method Selector */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <label className="block text-[11px] font-bold text-slate-300">Metode Pembayaran</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { id: 'Tunai', icon: Banknote },
                    { id: 'QRIS', icon: QrCode },
                    { id: 'Transfer Bank', icon: CreditCard },
                    { id: 'Tempo (Piutang)', icon: Clock }
                  ].map(m => {
                    const Icon = m.icon;
                    const isSelected = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(m.id as any);
                          setCheckoutError(null);
                          if (m.id === 'Tempo (Piutang)' && !dueDate) {
                            setDueDate(getLocalDateString(14));
                          }
                        }}
                        className={`p-2 rounded-xl border flex items-center gap-2 font-bold transition-all ${
                          isSelected
                            ? 'bg-amber-950/90 border-amber-500 text-amber-200 shadow-xs'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                        <span className="truncate">{m.id}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cash Paid Input */}
              {paymentMethod === 'Tunai' && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Nominal Uang Bayar</label>
                    <NumericInput
                      min={0}
                      placeholder="0"
                      value={paidInput === '' ? '' : Number(paidInput)}
                      onValueChange={(v) => {
                        setPaidInput(v === '' ? '' : String(v));
                        setCheckoutError(null);
                      }}
                      className="w-full px-3 py-2 text-xs font-mono font-extrabold bg-slate-900 border border-slate-800 text-white rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 mb-1">Kembalian</label>
                    <div className="px-3 py-2 text-xs font-mono font-extrabold text-emerald-400 bg-emerald-950/60 rounded-xl border border-emerald-800/80">
                      {formatRupiah(changeAmount)}
                    </div>
                  </div>
                </div>
              )}

              {/* Tempo (Piutang) Due Date Input */}
              {paymentMethod === 'Tempo (Piutang)' && (() => {
                const todayLocal = getLocalDateString(0);
                const diffDays = dueDate
                  ? Math.round(
                      (new Date(`${dueDate}T00:00:00`).getTime() - new Date(`${todayLocal}T00:00:00`).getTime()) /
                        86400000
                    )
                  : null;
                return (
                  <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-700/50 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-amber-400" />
                        <span>Tanggal Jatuh Tempo</span>
                      </label>
                      {diffDays !== null && (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-900/70 text-amber-200 border border-amber-600/50">
                          {diffDays === 0
                            ? 'Hari ini'
                            : diffDays > 0
                              ? `+${diffDays} Hari (${formatToDDMMYYYY(dueDate)})`
                              : `${diffDays} Hari (${formatToDDMMYYYY(dueDate)})`}
                        </span>
                      )}
                    </div>

                    <input
                      type="date"
                      min={todayLocal}
                      value={dueDate}
                      onChange={(e) => {
                        setDueDate(e.target.value);
                        setCheckoutError(null);
                      }}
                      className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-900 border border-amber-600/60 text-amber-100 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none [color-scheme:dark]"
                    />

                    <div className="flex items-center gap-1.5">
                      {[7, 14, 30, 60].map((days) => {
                        const isActivePreset = diffDays === days;
                        return (
                          <button
                            key={days}
                            type="button"
                            onClick={() => {
                              setDueDate(getLocalDateString(days));
                              setCheckoutError(null);
                            }}
                            className={`flex-1 py-1 rounded-lg text-[10px] font-mono font-bold border transition-all ${
                              isActivePreset
                                ? 'bg-amber-600 text-white border-amber-400 shadow-xs'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-amber-300'
                            }`}
                          >
                            +{days} Hr
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            </div>

            {/* Total Footer & Checkout CTA */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              {checkoutError && (
                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 text-[11px] font-semibold flex items-start justify-between gap-2">
                  <span>{checkoutError}</span>
                  <button
                    type="button"
                    onClick={() => setCheckoutError(null)}
                    className="text-rose-300 hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between font-mono">
                <span className="text-xs text-slate-300 font-bold">TOTAL TRANSAKSI:</span>
                <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400">
                  {formatRupiah(cartTotal)}
                </span>
              </div>

              <button
                onClick={handleCheckout}
                disabled={cartItems.length === 0 || isSubmitting}
                className="group w-full py-3.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-30 disabled:cursor-not-allowed text-white rounded-xl text-xs sm:text-sm font-black tracking-wider uppercase border border-blue-400/50 hover:border-blue-300 shadow-lg shadow-blue-900/50 hover:shadow-blue-600/30 transition-all flex items-center justify-center gap-2.5 cursor-pointer hover:scale-[1.01] active:scale-[0.99]"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span className="text-white">Menyimpan Transaksi...</span>
                  </>
                ) : (
                  <>
                    <Printer className="w-4 h-4 text-white stroke-[2.5] group-hover:scale-110 transition-transform" />
                    <span>Selesaikan Transaksi & Cetak Nota</span>
                  </>
                )}
              </button>
            </div>

          </div>

        </div>
      ) : subTab === 'import' ? (
        <MarketplaceImportView
          products={products}
          setProducts={setProducts}
          sales={sales}
          setSales={setSales}
          mutations={mutations}
          setMutations={setMutations}
          onGoToHistory={() => setSubTab('history')}
        />
      ) : (
        /* History & Debt Tab with Modern Black Aesthetic, Filter Bar & Total Footer */
        <div className="space-y-3">
          
          {/* 1. Filter Data Yang Tampil (Posisi di atas tabel/tampil data) */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 px-3 py-2.5 shadow-xl text-[11px] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-1 bg-blue-600/20 text-blue-400 rounded-md border border-blue-500/30 shrink-0">
                  <Filter className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <div className="leading-tight">
                  <span className="font-extrabold text-slate-100 uppercase tracking-wide font-mono text-[11px] flex items-center gap-1.5">
                    Filter Data Riwayat Nota & Piutang
                  </span>
                  <p className="text-[10px] text-slate-400 font-sans leading-tight">
                    Pilih berdasarkan Semua Transaksi, Bulan Tertentu, atau Tanggal Spesifik
                  </p>
                </div>
              </div>

              {/* Status Badge of Active Filter */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-[10.5px] leading-tight text-slate-300">
                  Aktif:{' '}
                  <strong className="text-amber-400">
                    {historyFilterType === 'all' && 'Semua Riwayat'}
                    {historyFilterType === 'month' && `Bulan ${formatIndonesianMonth(historyFilterMonth)}`}
                    {historyFilterType === 'date' && `Tanggal ${formatToDDMMYYYY(historyFilterDate)}`}
                    {historyStatusFilter !== 'all' && ` • ${historyStatusFilter}`}
                  </strong>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-[10.5px] leading-tight text-slate-300">
                  Ditemukan: <strong className="text-white">{filteredSales.length}</strong> / {sales.length} Nota
                </span>
              </div>
            </div>

            {/* Filter Controls Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1.5 border-t border-slate-800/80 items-center">
              
              {/* Filter Type Mode Selector */}
              <div className="md:col-span-5 flex items-center gap-1 p-0.5 bg-slate-900 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setHistoryFilterType('all')}
                  className={`flex-1 py-1 px-2 rounded-md font-bold text-[11px] leading-tight transition-all whitespace-nowrap ${
                    historyFilterType === 'all'
                      ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  Semua Data
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilterType('month')}
                  className={`flex-1 py-1 px-2 rounded-md font-bold text-[11px] leading-tight flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                    historyFilterType === 'month'
                      ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>Pilih Bulan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilterType('date')}
                  className={`flex-1 py-1 px-2 rounded-md font-bold text-[11px] leading-tight flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                    historyFilterType === 'date'
                      ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>Pilih Tanggal</span>
                </button>
              </div>

              {/* Conditional Input for Month / Date */}
              <div className="md:col-span-4">
                {historyFilterType === 'month' && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="month"
                        value={historyFilterMonth}
                        onChange={(e) => setHistoryFilterMonth(e.target.value)}
                        className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-blue-500/60 text-slate-100 text-[11px] leading-tight font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryFilterMonth(new Date().toISOString().slice(0, 7))}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[10.5px] leading-tight font-bold whitespace-nowrap transition-colors"
                    >
                      Bulan Ini
                    </button>
                  </div>
                )}

                {historyFilterType === 'date' && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type="date"
                        value={historyFilterDate}
                        onChange={(e) => setHistoryFilterDate(e.target.value)}
                        className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-blue-500/60 text-slate-100 text-[11px] leading-tight font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryFilterDate(new Date().toISOString().split('T')[0])}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[10.5px] leading-tight font-bold whitespace-nowrap transition-colors"
                    >
                      Hari Ini
                    </button>
                  </div>
                )}

                {historyFilterType === 'all' && (
                  <div className="flex items-center px-2.5 py-1 bg-slate-900/60 rounded-lg border border-slate-800/80 text-[10.5px] leading-tight text-slate-400 font-mono truncate">
                    <span>Menampilkan keseluruhan transaksi penjualan</span>
                  </div>
                )}
              </div>

              {/* Search Filter by Keyword */}
              <div className="md:col-span-3 relative">
                <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari Invoice / Pelanggan..."
                  value={historySearchTerm}
                  onChange={(e) => setHistorySearchTerm(e.target.value)}
                  className="w-full pl-7 pr-6 py-1 rounded-lg bg-slate-900 border border-slate-800 focus:border-blue-500 text-slate-100 placeholder-slate-500 text-[11px] leading-tight focus:outline-none focus:ring-2 focus:ring-blue-500/40 font-medium"
                />
                {historySearchTerm && (
                  <button
                    type="button"
                    onClick={() => setHistorySearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

            </div>

            {/* Quick Summary Strip Above Table */}
            <div className="pt-1.5 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] leading-tight">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-slate-300">Total Nota:</span>
                  <span className="font-mono font-black text-amber-400 bg-amber-950/70 px-1.5 py-0.5 rounded border border-amber-800/60">
                    {formatRupiah(summaryTotalSales)}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-300">Lunas:</span>
                  <span className="font-mono font-bold text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-800/60">
                    {formatRupiah(summaryTotalLunas)}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-300">Piutang:</span>
                  <span className="font-mono font-bold text-rose-400 bg-rose-950/60 px-1.5 py-0.5 rounded border border-rose-800/60">
                    {formatRupiah(summaryTotalPiutang)}
                  </span>
                </div>

                {/* Status Filter Buttons: Lunas, Piutang, Semua */}
                <div className="flex items-center gap-1.5 pl-0 sm:pl-2 sm:border-l sm:border-slate-800">
                  <span className="text-slate-400 font-semibold text-[10.5px]">Status:</span>
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-900 rounded-md border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setHistoryStatusFilter('Lunas')}
                      className={`px-2 py-0.5 rounded text-[10.5px] leading-tight font-bold transition-all cursor-pointer ${
                        historyStatusFilter === 'Lunas'
                          ? 'bg-emerald-600 text-white shadow-xs border border-emerald-400/40'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      Lunas
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryStatusFilter('Piutang')}
                      className={`px-2 py-0.5 rounded text-[10.5px] leading-tight font-bold transition-all cursor-pointer ${
                        historyStatusFilter === 'Piutang'
                          ? 'bg-rose-600 text-white shadow-xs border border-rose-400/40'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      Piutang
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryStatusFilter('all')}
                      className={`px-2 py-0.5 rounded text-[10.5px] leading-tight font-bold transition-all cursor-pointer ${
                        historyStatusFilter === 'all'
                          ? 'bg-blue-600 text-white shadow-xs border border-blue-400/40'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      Semua
                    </button>
                  </div>
                </div>
              </div>

              {(historyFilterType !== 'all' || historySearchTerm || historyStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryFilterType('all');
                    setHistorySearchTerm('');
                    setHistoryStatusFilter('all');
                  }}
                  className="text-[10.5px] leading-tight font-bold text-blue-400 hover:text-blue-300 underline underline-offset-2"
                >
                  Reset Filter ke Semua
                </button>
              )}
            </div>
          </div>

          {/* 2. Tabel Riwayat Nota Penjualan & Piutang */}
          <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Daftar Riwayat Nota ({filteredSales.length} Transaksi)
              </span>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Format Tanggal: dd/mm/yyyy
              </span>
            </div>

            <div className="overflow-x-auto max-h-[560px] overflow-y-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs whitespace-nowrap">
                    <th className="py-1.5 pl-3.5 pr-2 w-px">No. Invoice</th>
                    <th className="py-1.5 px-2.5 w-px">Tanggal</th>
                    <th className="py-1.5 px-3 min-w-[220px]">Pelanggan</th>
                    <th className="py-1.5 px-2.5 text-center w-px">Metode Bayar</th>
                    <th className="py-1.5 px-2.5 text-center w-px">Status</th>
                    <th className="py-1.5 px-2.5 text-right w-px">Total Nota</th>
                    <th className="py-1.5 pl-2 pr-3.5 text-right w-px">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs font-sans">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500 italic bg-slate-950">
                        {sales.length === 0
                          ? 'Belum ada riwayat transaksi penjualan.'
                          : 'Tidak ada transaksi penjualan yang cocok dengan filter yang dipilih.'}
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((sale, idx) => (
                      <tr 
                        key={sale.id} 
                        className={`transition-colors ${
                          idx % 2 === 0 ? 'bg-slate-950' : 'bg-slate-900/40'
                        } hover:bg-slate-900/90`}
                      >
                        <td className="py-1.5 pl-3.5 pr-2 font-mono font-medium tabular-nums text-slate-100 whitespace-nowrap w-px">
                          <button
                            type="button"
                            onClick={() => setDetailTargetSale(sale)}
                            title="Klik untuk melihat detail barang yang dibeli"
                            className="px-2 py-0.5 bg-slate-900 hover:bg-amber-950/70 rounded font-mono text-[11px] text-amber-400 hover:text-amber-300 border border-slate-800 hover:border-amber-500/60 transition-all cursor-pointer underline decoration-amber-500/40 underline-offset-2"
                          >
                            {sale.invoiceNo}
                          </button>
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-200 font-mono text-[11.5px] font-medium tabular-nums whitespace-nowrap w-px">
                          {formatToDDMMYYYY(sale.date)}
                        </td>
                        <td className="py-1.5 px-3 font-semibold text-slate-100 min-w-[220px]">
                          <div className="leading-snug break-words">
                            {sale.customerName}
                          </div>
                        </td>
                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap w-px">
                          <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-slate-900 text-slate-300 border border-slate-800">
                            {sale.paymentMethod}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap w-px">
                          <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold border uppercase ${
                            sale.paymentStatus === 'Lunas' 
                              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80' 
                              : 'bg-amber-950/80 text-amber-300 border-amber-800/80'
                          }`}>
                            {sale.paymentStatus}
                          </span>
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums text-white text-[12px] whitespace-nowrap w-px">
                          {formatRupiah(sale.total)}
                        </td>
                        <td className="py-1.5 pl-2 pr-3.5 text-right whitespace-nowrap w-px">
                          <div className="flex items-center justify-end gap-1.5">
                            {sale.paymentStatus === 'Piutang' && (
                              <button
                                type="button"
                                onClick={() => handleOpenMarkPiutangLunas(sale)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Set Lunas
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setActivePrintSale(sale)}
                              className="p-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-500/80 rounded-lg text-white shadow-xs transition-colors cursor-pointer"
                              title="Cetak Ulang Nota"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVoidSale(sale)}
                              className="p-1.5 bg-red-600 hover:bg-red-500 border border-red-500/80 rounded-lg text-white shadow-xs transition-colors cursor-pointer"
                              title="VOID / Hapus Nota"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>

                {/* 3. Nilai Total Nota (Di setelah baris paling bawah) */}
                {filteredSales.length > 0 && (
                  <tfoot className="border-t-2 border-slate-700 bg-slate-900 sticky bottom-0 z-10 shadow-xl">
                    <tr className="border-b border-slate-800">
                      <td colSpan={5} className="py-2 px-3 text-right font-bold text-slate-100 uppercase tracking-wider text-xs">
                        TOTAL NILAI NOTA ({filteredSales.length} TRANSAKSI) :
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums text-amber-400 text-sm whitespace-nowrap bg-amber-950/50 border-l border-r border-slate-700">
                        {formatRupiah(totalFilteredSales)}
                      </td>
                      <td className="py-2 pl-2 pr-3.5 text-right font-mono text-[11px] text-slate-300">
                        -
                      </td>
                    </tr>
                    <tr className="bg-slate-950 text-[11px] font-mono text-slate-300">
                      <td colSpan={5} className="py-1.5 px-3 text-right text-slate-300 font-semibold">
                        Rincian Pembayaran :
                      </td>
                      <td colSpan={2} className="py-1.5 pl-2.5 pr-3.5 text-right space-x-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          Lunas: {formatRupiah(totalFilteredLunas)}
                        </span>
                        <span className="text-slate-600">|</span>
                        <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                          Piutang: {formatRupiah(totalFilteredPiutang)}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

        </div>
      )}

      {/* New Customer Modal (Vibrant Multi-Color Modern Aesthetic) */}
      {isNewCustModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 text-slate-100 w-full max-w-md rounded-3xl shadow-2xl border border-slate-700/80 shadow-[0_10px_50px_rgba(30,58,138,0.35)] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            
            {/* Vibrant Gradient Header Banner */}
            <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 p-5 text-white flex items-center justify-between relative shadow-md">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 rounded-2xl bg-white/20 backdrop-blur-md text-white border border-white/30 shadow-md">
                  <UserPlus className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-white tracking-wide drop-shadow-xs">Tambah Pelanggan Baru</h3>
                  <p className="text-[11px] text-blue-100 font-medium">Input data pelanggan kasir & histori transaksi</p>
                </div>
              </div>
              <button 
                onClick={() => setIsNewCustModalOpen(false)} 
                className="p-1.5 hover:bg-white/20 rounded-xl text-white/90 hover:text-white transition-colors"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Body with Multi-color Themed Card Containers */}
            <form onSubmit={handleAddNewCustomer} className="p-5 space-y-3.5 text-xs">
              
              {/* Field 1: Customer Name (Blue Accent Card) */}
              <div className="p-3 rounded-2xl bg-blue-950/30 border border-blue-500/30 space-y-1.5 shadow-xs">
                <label className="block text-blue-300 font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-blue-400" />
                    <span>Nama Lengkap Pelanggan *</span>
                  </span>
                  <span className="text-[10px] text-blue-400 font-mono font-medium">Wajib diisi</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="misal: Budi Santoso / CV Mandiri Jaya"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-blue-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-400 font-medium transition-all shadow-inner"
                />
              </div>

              {/* Field 2: Phone / WhatsApp (Emerald Accent Card) */}
              <div className="p-3 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 space-y-1.5 shadow-xs">
                <label className="block text-emerald-300 font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    <span>No. WhatsApp / Telepon</span>
                  </span>
                  <span className="text-[10px] text-emerald-400 font-mono font-medium">Untuk Kirim Nota</span>
                </label>
                <input
                  type="text"
                  placeholder="0812-3456-7890"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/40 rounded-xl text-slate-100 font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400 font-semibold transition-all shadow-inner"
                />
              </div>

              {/* Field 3: Project Address (Amber Accent Card) */}
              <div className="p-3 rounded-2xl bg-amber-950/30 border border-amber-500/30 space-y-1.5 shadow-xs">
                <label className="block text-amber-300 font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" />
                    <span>Alamat Pengiriman / Konveksi</span>
                  </span>
                  <span className="text-[10px] text-amber-400 font-mono font-medium">Tujuan Pengiriman</span>
                </label>
                <input
                  type="text"
                  placeholder="Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Tapos, Depok"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 font-medium transition-all shadow-inner"
                />
              </div>

              {/* Footer Actions */}
              <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewCustModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 font-bold transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 active:scale-98 text-white rounded-xl font-extrabold shadow-lg shadow-blue-900/50 border border-blue-400/40 flex items-center gap-2 transition-all"
                >
                  <CheckCircle2 className="w-4 h-4 text-white" />
                  <span>Simpan Pelanggan</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Konfirmasi Set Lunas Modal */}
      {lunasTargetSale && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 text-slate-100 w-full max-w-md rounded-2xl shadow-2xl border border-slate-700/80 overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-white" />
                <div>
                  <h3 className="font-extrabold text-sm tracking-wide">Konfirmasi Pelunasan Piutang</h3>
                  <p className="text-[11px] text-emerald-100">Simpan perubahan status nota ke database MySQL</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isMarkingLunas}
                onClick={() => setLunasTargetSale(null)}
                className="p-1.5 hover:bg-white/20 rounded-lg text-white/90 hover:text-white transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">No. Invoice</span>
                  <span className="font-mono font-bold text-amber-400">{lunasTargetSale.invoiceNo}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Tanggal</span>
                  <span className="font-mono text-slate-200">{formatToDDMMYYYY(lunasTargetSale.date)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Pelanggan</span>
                  <span className="font-semibold text-slate-100">{lunasTargetSale.customerName}</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-slate-300 font-bold">Total Tagihan</span>
                  <span className="font-mono font-extrabold text-sm text-emerald-400">
                    {formatRupiah(lunasTargetSale.total)}
                  </span>
                </div>
              </div>

              <p className="text-slate-300 leading-relaxed">
                Tandai nota ini sebagai <strong className="text-emerald-400">LUNAS</strong>? Saldo piutang pelanggan akan otomatis dikurangi sebesar total tagihan.
              </p>

              {lunasError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700/80 text-rose-200 font-medium">
                  {lunasError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isMarkingLunas}
                  onClick={() => setLunasTargetSale(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition-colors disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isMarkingLunas}
                  onClick={confirmMarkPiutangLunas}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold shadow-lg shadow-emerald-950/50 border border-emerald-400/40 flex items-center gap-2 transition-all disabled:opacity-60"
                >
                  {isMarkingLunas ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Ya, Tandai Lunas</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Barang Invoice */}
      {detailTargetSale && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailTargetSale(null)}
        >
          <div
            className="bg-slate-950 text-slate-100 w-full max-w-2xl rounded-2xl shadow-2xl border border-blue-500/30 ring-1 ring-blue-500/20 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-5 py-4 border-b border-blue-500/30 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 shrink-0 mt-0.5">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
                      Detail Nota Penjualan
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                        detailTargetSale.paymentStatus === 'Lunas'
                          ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/80'
                          : 'bg-amber-950/80 text-amber-300 border-amber-700/80'
                      }`}
                    >
                      {detailTargetSale.paymentStatus}
                    </span>
                  </div>
                  <div className="font-mono font-extrabold text-base text-amber-400 mt-0.5">
                    {detailTargetSale.invoiceNo}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailTargetSale(null)}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Info Pelanggan & Transaksi */}
            <div className="px-5 py-3 bg-slate-900/80 border-b border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <div className="text-[10.5px] text-slate-400">Pelanggan</div>
                <div className="font-semibold text-slate-100">{detailTargetSale.customerName}</div>
                {detailTargetSale.customerPhone && detailTargetSale.customerPhone !== '-' && (
                  <div className="text-[11px] text-slate-400 font-mono">{detailTargetSale.customerPhone}</div>
                )}
              </div>
              <div>
                <div className="text-[10.5px] text-slate-400">Tanggal &amp; Pembayaran</div>
                <div className="font-mono font-medium text-slate-200">{formatToDDMMYYYY(detailTargetSale.date)}</div>
                <div className="text-[11px] text-blue-300 font-semibold">{detailTargetSale.paymentMethod}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-slate-400">
                  {detailTargetSale.dueDate ? 'Jatuh Tempo / Catatan' : 'Catatan Transaksi'}
                </div>
                {detailTargetSale.dueDate && (
                  <div className="text-[11px] text-amber-300 font-mono font-semibold">
                    Tempo: {formatToDDMMYYYY(detailTargetSale.dueDate)}
                  </div>
                )}
                <div className="text-[11px] text-slate-300 break-words">
                  {detailTargetSale.notes || (!detailTargetSale.dueDate ? '-' : '')}
                </div>
              </div>
            </div>

            {/* Tabel Detail Barang */}
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-800/95 text-slate-200 text-[10.5px] font-bold uppercase tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-2 pl-5 pr-2 w-8 text-center">No</th>
                    <th className="py-2 px-3">Material</th>
                    <th className="py-2 px-2.5 text-center">Qty</th>
                    <th className="py-2 px-2.5 text-right">Harga Satuan</th>
                    <th className="py-2 pl-2.5 pr-5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                  {(!detailTargetSale.items || detailTargetSale.items.length === 0) ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 italic">
                        Tidak ada rincian item pada nota ini.
                      </td>
                    </tr>
                  ) : (
                    detailTargetSale.items.map((item, idx) => {
                      const matchedProd = products.find((p) => p.id === item.productId);
                      return (
                        <tr key={`${item.productId}-${idx}`} className="hover:bg-slate-900/70 transition-colors">
                          <td className="py-2 pl-5 pr-2 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-100 leading-snug">{item.productName}</div>
                            {matchedProd?.description?.trim() ? (
                              <div className="text-[10.5px] text-amber-300/90 mt-0.5">{matchedProd.description}</div>
                            ) : item.productSku ? (
                              <div className="text-[10.5px] font-mono text-slate-400 mt-0.5">SKU: {item.productSku}</div>
                            ) : null}
                          </td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold text-sky-300 whitespace-nowrap">
                            {item.qty} {item.unit}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                            <div>{formatRupiah(item.sellPrice)}</div>
                            {item.discountPerUnit > 0 && (
                              <div className="text-[10px] text-rose-400">
                                Diskon: -{formatRupiah(item.discountPerUnit)}
                              </div>
                            )}
                          </td>
                          <td className="py-2 pl-2.5 pr-5 text-right font-mono font-bold tabular-nums text-amber-400 whitespace-nowrap">
                            {formatRupiah(item.subtotal)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Ringkasan & Tombol Aksi */}
            <div className="px-5 py-3.5 bg-slate-900/95 border-t border-slate-800 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-slate-400">
                  Total Item:{' '}
                  <span className="font-bold text-slate-200 font-mono">
                    {detailTargetSale.items?.length || 0} jenis
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono">
                  {detailTargetSale.discountTotal > 0 && (
                    <span className="text-rose-400">
                      Diskon: -{formatRupiah(detailTargetSale.discountTotal)}
                    </span>
                  )}
                  <span className="text-slate-300">
                    Dibayar: <strong className="text-emerald-400">{formatRupiah(detailTargetSale.paidAmount)}</strong>
                  </span>
                  {detailTargetSale.changeAmount > 0 && (
                    <span className="text-slate-300">
                      Kembali: <strong className="text-sky-300">{formatRupiah(detailTargetSale.changeAmount)}</strong>
                    </span>
                  )}
                  <span className="text-sm font-extrabold text-amber-400">
                    Total: {formatRupiah(detailTargetSale.total)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2.5 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailTargetSale;
                    setDetailTargetSale(null);
                    setActivePrintSale(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Nota</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTargetSale(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Print Nota Trigger */}
      {activePrintSale && (
        <PrintNotaModal
          sale={activePrintSale}
          storeSettings={storeSettings}
          onClose={() => setActivePrintSale(null)}
        />
      )}

    </div>
  );
};
