import React, { useState, useEffect } from 'react';
import { 
  Truck, 
  Plus, 
  Search, 
  X, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  FileText,
  Building2,
  DollarSign,
  Package,
  CreditCard,
  RotateCcw,
  AlertTriangle,
  Check,
  Calendar,
  Wallet,
  Banknote,
  Loader2,
  Receipt
} from 'lucide-react';
import {
  PurchaseTransaction,
  PurchaseItem,
  Product,
  Supplier,
  StockMutation,
  RefundSettlementStatus,
  PurchaseCancellationRecord,
  PurchasePaymentMethod,
  PurchasePaymentRecord,
  StoreSettings
} from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api } from '../services/api';
import { NumericInput } from './NumericInput';

const getLocalDateString = (daysOffset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDateId = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

const getPurchasePaidAmount = (pur: PurchaseTransaction): number => {
  if (typeof pur.paidAmount === 'number') return pur.paidAmount;
  const list = pur.payments || [];
  if (list.length > 0) {
    return list.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }
  return pur.paymentStatus === 'Lunas' ? pur.total : 0;
};

const getPurchaseRemainingDebt = (pur: PurchaseTransaction): number => {
  if (pur.status === 'Batal' || pur.paymentStatus === 'Lunas') return 0;
  return Math.max(0, (Number(pur.total) || 0) - getPurchasePaidAmount(pur));
};

interface PembelianViewProps {
  purchases: PurchaseTransaction[];
  setPurchases: (p: PurchaseTransaction[]) => void;
  products: Product[];
  setProducts: (p: Product[]) => void;
  suppliers: Supplier[];
  mutations: StockMutation[];
  setMutations: (m: StockMutation[]) => void;
  storeSettings?: StoreSettings | null;
}

export const PembelianView: React.FC<PembelianViewProps> = ({
  purchases,
  setPurchases,
  products,
  setProducts,
  suppliers,
  mutations,
  setMutations,
  storeSettings,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Utang' | 'Lunas' | 'Batal'>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedPurchaseDetail, setSelectedPurchaseDetail] = useState<PurchaseTransaction | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Pay / Set Lunas Debt Modal State
  const [payTargetPur, setPayTargetPur] = useState<PurchaseTransaction | null>(null);
  const [payMode, setPayMode] = useState<'full' | 'partial'>('full');
  const [payAmount, setPayAmount] = useState<number | ''>('');
  const [payDate, setPayDate] = useState<string>(() => getLocalDateString(0));
  const [payMethod, setPayMethod] = useState<PurchasePaymentMethod>('Transfer Bank');
  const [payRefNo, setPayRefNo] = useState<string>('');
  const [payNotes, setPayNotes] = useState<string>('');
  const [payError, setPayError] = useState<string | null>(null);
  const [isPayingDebt, setIsPayingDebt] = useState(false);
  const [undoPaymentConfirmId, setUndoPaymentConfirmId] = useState<string | null>(null);
  const [isDeletingPaymentId, setIsDeletingPaymentId] = useState<string | null>(null);

  // Delete Purchase Confirmation Modal State
  const [deleteTargetPur, setDeleteTargetPur] = useState<PurchaseTransaction | null>(null);
  const [isDeletingPur, setIsDeletingPur] = useState(false);

  // Cancel / Partial Retur Modal State
  const [cancelTargetPur, setCancelTargetPur] = useState<PurchaseTransaction | null>(null);
  const [cancelMode, setCancelMode] = useState<'partial' | 'full'>('partial');
  const [cancelQtys, setCancelQtys] = useState<Record<string, number | ''>>({});
  const [cancelShipping, setCancelShipping] = useState<number | ''>(0);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [refundSettlement, setRefundSettlement] = useState<RefundSettlementStatus>('Menunggu Refund');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // New Purchase Form State
  const [supplierId, setSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [paymentStatus, setPaymentStatus] = useState<'Lunas' | 'Utang'>('Lunas');
  const [dueDate, setDueDate] = useState<string>(() => getLocalDateString(14));
  const [initialDpAmount, setInitialDpAmount] = useState<number | ''>(0);
  const [initialDpMethod, setInitialDpMethod] = useState<PurchasePaymentMethod>('Transfer Bank');
  const [shippingCost, setShippingCost] = useState<number | ''>(0);
  const [notes, setNotes] = useState<string>('');
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [addFormError, setAddFormError] = useState<string | null>(null);
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);

  // Item Selector State
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [inputQty, setInputQty] = useState<number | ''>(10);
  const [inputBuyPrice, setInputBuyPrice] = useState<number | ''>(products[0]?.buyPrice ?? 0);

  useEffect(() => {
    if (!supplierId && suppliers.length > 0) {
      setSupplierId(suppliers[0].id);
    }
  }, [suppliers, supplierId]);

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
      setInputBuyPrice(products[0].buyPrice);
    }
  }, [products, selectedProductId]);

  const handleProductSelectChange = (pId: string) => {
    setSelectedProductId(pId);
    const p = products.find(prod => prod.id === pId);
    if (p) {
      setInputBuyPrice(p.buyPrice);
    }
  };

  const handleAddItemToPurchase = () => {
    const prod = products.find(p => p.id === selectedProductId);
    const qtyNum = Number(inputQty) || 0;
    const buyPriceNum = Number(inputBuyPrice) || 0;
    if (!prod || qtyNum <= 0) return;

    const existingIdx = purchaseItems.findIndex(i => i.productId === prod.id);
    if (existingIdx >= 0) {
      const updated = [...purchaseItems];
      updated[existingIdx].qty += qtyNum;
      updated[existingIdx].subtotal = updated[existingIdx].qty * updated[existingIdx].buyPrice;
      setPurchaseItems(updated);
    } else {
      setPurchaseItems([
        ...purchaseItems,
        {
          productId: prod.id,
          productSku: prod.sku,
          productName: prod.name,
          unit: prod.unit,
          buyPrice: buyPriceNum,
          qty: qtyNum,
          subtotal: qtyNum * buyPriceNum
        }
      ]);
    }
  };

  const handleRemoveItem = (index: number) => {
    setPurchaseItems(purchaseItems.filter((_, idx) => idx !== index));
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddFormError(null);
    if (purchaseItems.length === 0) {
      setAddFormError('Mohon tambahkan minimal 1 item barang untuk dibeli.');
      return;
    }

    const selectedSup = suppliers.find(s => s.id === supplierId);
    const supplierName = selectedSup ? selectedSup.name : 'Supplier Umum';
    
    const shippingNum = Number(shippingCost) || 0;
    const subtotal = purchaseItems.reduce((acc, i) => acc + i.subtotal, 0);
    const total = subtotal + shippingNum;
    const dpNum = paymentStatus === 'Utang' ? Math.max(0, Number(initialDpAmount) || 0) : 0;

    if (paymentStatus === 'Utang' && dpNum > total) {
      setAddFormError(`Uang muka / DP (${formatRupiah(dpNum)}) tidak boleh melebihi total pembelian (${formatRupiah(total)}).`);
      return;
    }

    const todayStr = getLocalDateString(0);
    const purchaseNo = `PO-${todayStr.replace(/-/g,'')}-${Math.floor(100 + Math.random() * 900)}`;

    const initialPayments: PurchasePaymentRecord[] =
      paymentStatus === 'Utang' && dpNum > 0
        ? [
            {
              id: `pay-${Date.now()}`,
              paidAt: todayStr,
              amount: dpNum,
              method: initialDpMethod,
              notes: 'Uang Muka (DP) saat pembuatan PO',
              createdAt: new Date().toISOString(),
            },
          ]
        : [];

    const resolvedStatus: 'Lunas' | 'Utang' =
      paymentStatus === 'Utang' && dpNum >= total && total > 0 ? 'Lunas' : paymentStatus;

    const newPurchase: PurchaseTransaction = {
      id: `pur-${Date.now()}`,
      purchaseNo,
      date: todayStr,
      supplierId,
      supplierName,
      items: purchaseItems,
      subtotal,
      shippingCost: shippingNum,
      total,
      paymentStatus: resolvedStatus,
      status: 'Selesai',
      dueDate: resolvedStatus === 'Utang' ? dueDate : undefined,
      paidAmount: resolvedStatus === 'Lunas' ? total : dpNum,
      payments: initialPayments,
      notes,
      createdAt: new Date().toISOString()
    };

    setIsSavingPurchase(true);
    let savedPurchase = newPurchase;
    try {
      savedPurchase = await api.createPurchase(newPurchase);
    } catch (err: any) {
      console.error('MySQL purchase sync error:', err);
      setAddFormError(`Gagal menyimpan transaksi pembelian ke database MySQL: ${err?.message || 'Koneksi error'}`);
      setIsSavingPurchase(false);
      return;
    } finally {
      setIsSavingPurchase(false);
    }

    const updatedPurchases = [savedPurchase, ...purchases];
    setPurchases(updatedPurchases);

    const newMutations: StockMutation[] = [];
    let updatedProducts = [...products];

    newPurchase.items.forEach(item => {
      const targetProdIndex = updatedProducts.findIndex(p => p.id === item.productId);
      if (targetProdIndex >= 0) {
        const prod = updatedProducts[targetProdIndex];
        const stockBefore = prod.stock;
        const stockAfter = stockBefore + item.qty;

        updatedProducts[targetProdIndex] = {
          ...prod,
          stock: stockAfter,
          buyPrice: item.buyPrice,
          updatedAt: new Date().toISOString()
        };

        newMutations.push({
          id: `mut-${Date.now()}-${Math.random().toString(36).substring(2,5)}`,
          date: newPurchase.date,
          productId: prod.id,
          productName: prod.name,
          unit: prod.unit,
          type: 'masuk',
          qty: item.qty,
          stockBefore,
          stockAfter,
          referenceNo: purchaseNo,
          notes: `Restock Pembelian Supplier ${supplierName}`,
          createdAt: new Date().toISOString()
        });
      }
    });

    setProducts(updatedProducts);

    const updatedMutationsList = [...newMutations, ...mutations];
    setMutations(updatedMutationsList);
    notifyDataChanged();

    setIsAddModalOpen(false);
    setPurchaseItems([]);
    setNotes('');
    setShippingCost(0);
    setInitialDpAmount(0);
    setDueDate(getLocalDateString(14));
    setPaymentStatus('Lunas');
    setFeedbackBanner({
      type: 'success',
      message: `Transaksi Pembelian ${purchaseNo} berhasil disimpan (${resolvedStatus})! Stok bahan tas otomatis bertambah.`,
    });
  };

  const openPayDebtModal = (pur: PurchaseTransaction) => {
    const remaining = getPurchaseRemainingDebt(pur);
    setPayTargetPur(pur);
    setPayMode('full');
    setPayAmount(remaining);
    setPayDate(getLocalDateString(0));
    setPayMethod('Transfer Bank');
    setPayRefNo('');
    setPayNotes('');
    setPayError(null);
  };

  const handleConfirmPayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTargetPur || isPayingDebt) return;

    const remaining = getPurchaseRemainingDebt(payTargetPur);
    const amountNum = payMode === 'full' ? remaining : Math.round(Number(payAmount) || 0);

    if (amountNum <= 0) {
      setPayError('Masukkan nominal pembayaran yang valid (lebih dari Rp 0).');
      return;
    }
    if (amountNum > remaining) {
      setPayError(`Nominal pembayaran (${formatRupiah(amountNum)}) melebihi sisa hutang (${formatRupiah(remaining)}).`);
      return;
    }

    setPayError(null);
    setIsPayingDebt(true);
    try {
      const res = await api.payPurchaseDebt(payTargetPur.id, {
        amount: amountNum,
        paidAt: payDate || getLocalDateString(0),
        method: payMethod,
        referenceNo: payRefNo.trim() || undefined,
        notes: payNotes.trim() || (payMode === 'full' ? 'Pelunasan penuh hutang PO' : 'Pembayaran cicilan / termin'),
      });

      const updatedPurchases = purchases.map((p) => (p.id === res.purchase.id ? res.purchase : p));
      setPurchases(updatedPurchases);
      notifyDataChanged();

      if (selectedPurchaseDetail?.id === res.purchase.id) {
        setSelectedPurchaseDetail(res.purchase);
      }

      setPayTargetPur(null);
      setFeedbackBanner({
        type: 'success',
        message: res.isFullyPaid
          ? `Hutang PO ${res.purchase.purchaseNo} (${res.purchase.supplierName}) sebesar ${formatRupiah(amountNum)} berhasil DILUNASI!`
          : `Pembayaran cicilan PO ${res.purchase.purchaseNo} sebesar ${formatRupiah(amountNum)} tercatat. Sisa hutang: ${formatRupiah(getPurchaseRemainingDebt(res.purchase))}.`,
      });
    } catch (err: any) {
      console.error('MySQL pay purchase debt error:', err);
      setPayError(err?.message || 'Gagal mencatat pembayaran hutang di database MySQL.');
    } finally {
      setIsPayingDebt(false);
    }
  };

  const handleDeletePurchasePayment = async (pur: PurchaseTransaction, paymentId: string) => {
    if (isDeletingPaymentId) return;
    setIsDeletingPaymentId(paymentId);
    try {
      const updatedPur = await api.deletePurchasePayment(pur.id, paymentId);
      const updatedPurchases = purchases.map((p) => (p.id === updatedPur.id ? updatedPur : p));
      setPurchases(updatedPurchases);
      notifyDataChanged();

      if (selectedPurchaseDetail?.id === updatedPur.id) {
        setSelectedPurchaseDetail(updatedPur);
      }
      if (payTargetPur?.id === updatedPur.id) {
        setPayTargetPur(updatedPur);
        if (payMode === 'full') {
          setPayAmount(getPurchaseRemainingDebt(updatedPur));
        }
      }
      setUndoPaymentConfirmId(null);
      setFeedbackBanner({
        type: 'success',
        message: `Catatan pembayaran pada PO ${updatedPur.purchaseNo} dibatalkan. Status saat ini: ${updatedPur.paymentStatus}.`,
      });
    } catch (err: any) {
      console.error('MySQL delete purchase payment error:', err);
      setFeedbackBanner({
        type: 'error',
        message: `Gagal membatalkan catatan pembayaran: ${err?.message || 'Koneksi error'}`,
      });
    } finally {
      setIsDeletingPaymentId(null);
    }
  };

  const openCancelModal = (pur: PurchaseTransaction) => {
    setCancelTargetPur(pur);
    setCancelMode('partial');
    const initialQtys: Record<string, number | ''> = {};
    pur.items.forEach(item => {
      initialQtys[item.productId] = 0;
    });
    setCancelQtys(initialQtys);
    setCancelShipping(0);
    setCancelReason('');
    setRefundSettlement('Menunggu Refund');
    setCancelError(null);
  };

  const handleConfirmCancelPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetPur || isCancelling) return;
    setCancelError(null);

    const itemsToCancel = cancelTargetPur.items.map(item => ({
      productId: item.productId,
      cancelQty: cancelMode === 'full' ? item.qty : Math.min(item.qty, Math.max(0, Number(cancelQtys[item.productId]) || 0))
    })).filter(i => i.cancelQty > 0);

    const shippingToCancel = cancelMode === 'full'
      ? cancelTargetPur.shippingCost
      : Math.min(cancelTargetPur.shippingCost, Math.max(0, Number(cancelShipping) || 0));

    if (itemsToCancel.length === 0 && shippingToCancel <= 0) {
      setCancelError('Masukkan minimal 1 Qty barang atau biaya ongkir yang ingin dibatalkan.');
      return;
    }

    const reasonText = cancelReason.trim() || (cancelMode === 'full' ? 'Pembatalan Penuh Order Supplier' : 'Retur / Batal Sebagian Item');

    setIsCancelling(true);
    try {
      const updatedPurchaseFromServer = await api.cancelPurchase(cancelTargetPur.id, {
        mode: cancelMode,
        itemsToCancel,
        cancelShippingAmount: shippingToCancel,
        reason: reasonText,
        settlement: refundSettlement
      });

      // Compute local stock rollback & mutations for exact cancelled quantities
      const cancelMap: Record<string, number> = {};
      itemsToCancel.forEach(i => {
        cancelMap[i.productId] = (cancelMap[i.productId] || 0) + i.cancelQty;
      });

      const updatedProducts = [...products];
      const newMutations: StockMutation[] = [];
      const cancelledRecordItems: PurchaseCancellationRecord['items'] = [];
      let cancelledItemsSub = 0;
      const remainingItems: PurchaseItem[] = [];
      let remainingSub = 0;

      cancelTargetPur.items.forEach(item => {
        const cQty = cancelMap[item.productId] || 0;
        const rQty = Math.max(0, item.qty - cQty);

        if (cQty > 0) {
          const rSub = cQty * item.buyPrice;
          cancelledItemsSub += rSub;
          cancelledRecordItems.push({
            productId: item.productId,
            productSku: item.productSku,
            productName: item.productName,
            unit: item.unit,
            cancelledQty: cQty,
            buyPrice: item.buyPrice,
            refundSubtotal: rSub
          });

          const prodIdx = updatedProducts.findIndex(p => p.id === item.productId);
          if (prodIdx >= 0) {
            const prod = updatedProducts[prodIdx];
            const stockBefore = prod.stock;
            const stockAfter = Math.max(0, stockBefore - cQty);
            updatedProducts[prodIdx] = {
              ...prod,
              stock: stockAfter,
              updatedAt: new Date().toISOString()
            };

            newMutations.push({
              id: `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              date: new Date().toISOString().split('T')[0],
              productId: prod.id,
              productName: prod.name,
              unit: prod.unit,
              type: 'keluar',
              qty: cQty,
              stockBefore,
              stockAfter,
              referenceNo: `${cancelMode === 'full' ? 'BATAL' : 'RETUR'}-${cancelTargetPur.purchaseNo}`,
              notes: `${cancelMode === 'full' ? 'Pembatalan Penuh' : 'Batal Sebagian / Retur'} PO ${cancelTargetPur.purchaseNo}: ${reasonText}`,
              createdAt: new Date().toISOString()
            });
          }
        }

        if (rQty > 0) {
          const newSub = rQty * item.buyPrice;
          remainingSub += newSub;
          remainingItems.push({
            ...item,
            qty: rQty,
            subtotal: newSub
          });
        }
      });

      const refundVal = cancelTargetPur.paymentStatus === 'Lunas' ? (cancelledItemsSub + shippingToCancel) : 0;
      const isNowFull = cancelMode === 'full' || remainingItems.length === 0;
      if (!updatedPurchaseFromServer) {
        throw new Error('Server MySQL tidak mengembalikan data pembelian terbaru.');
      }

      const finalPurchase = updatedPurchaseFromServer;
      const updatedPurchases = purchases.map(p => (p.id === finalPurchase.id ? finalPurchase : p));

      setProducts(updatedProducts);

      const updatedMutations = [...newMutations, ...mutations];
      setMutations(updatedMutations);

      setPurchases(updatedPurchases);
      notifyDataChanged();

      if (selectedPurchaseDetail?.id === finalPurchase.id) {
        setSelectedPurchaseDetail(finalPurchase);
      }

      setCancelTargetPur(null);
      setFeedbackBanner({
        type: 'success',
        message:
          cancelTargetPur.paymentStatus === 'Lunas'
            ? `${isNowFull ? 'Pembatalan penuh' : 'Retur / batal sebagian'} PO ${cancelTargetPur.purchaseNo} berhasil! Stok dikurangi & dana refund ${formatRupiah(refundVal)} dicatat (${refundSettlement}).`
            : `${isNowFull ? 'Pembatalan penuh' : 'Retur / batal sebagian'} PO ${cancelTargetPur.purchaseNo} berhasil! Stok dan tagihan utang PO otomatis disesuaikan.`,
      });
    } catch (err: any) {
      console.error('MySQL cancel purchase error:', err);
      setCancelError(`Gagal memproses pembatalan pembelian di database MySQL: ${err?.message || 'Koneksi error'}`);
    } finally {
      setIsCancelling(false);
    }
  };

  const handleUpdateRefundSettlement = async (
    pur: PurchaseTransaction,
    cancelIndex: number,
    newSettlement: RefundSettlementStatus
  ) => {
    try {
      await api.updatePurchaseRefundSettlement(pur.id, cancelIndex, newSettlement);
    } catch (err: any) {
      console.error('MySQL update refund settlement error:', err);
      setFeedbackBanner({
        type: 'error',
        message: `Gagal memperbarui status refund di database MySQL: ${err?.message || 'Koneksi error'}`,
      });
      return;
    }

    const updatedCancellations = (pur.cancellations || []).map((c, idx) =>
      idx === cancelIndex ? { ...c, settlement: newSettlement } : c
    );
    const updatedPur: PurchaseTransaction = { ...pur, cancellations: updatedCancellations };
    const updatedPurchases = purchases.map(p => (p.id === pur.id ? updatedPur : p));
    setPurchases(updatedPurchases);
    notifyDataChanged();
    if (selectedPurchaseDetail?.id === pur.id) {
      setSelectedPurchaseDetail(updatedPur);
    }
    setFeedbackBanner({
      type: 'success',
      message: `Status refund PO ${pur.purchaseNo} diperbarui menjadi "${newSettlement}".`,
    });
  };

  const handleConfirmVoidPurchase = async () => {
    if (!deleteTargetPur || isDeletingPur) return;
    const pur = deleteTargetPur;
    setIsDeletingPur(true);
    try {
      await api.deletePurchase(pur.id);
    } catch (err: any) {
      console.error('MySQL delete purchase sync error:', err);
      setFeedbackBanner({
        type: 'error',
        message: `Gagal menghapus transaksi pembelian dari database MySQL: ${err?.message || 'Koneksi error'}`,
      });
      setIsDeletingPur(false);
      setDeleteTargetPur(null);
      return;
    }

    // Rollback Products Stock only for remaining active items
    const updatedProducts = [...products];
    const rollbackMutations: StockMutation[] = [];

    pur.items.forEach(item => {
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

        rollbackMutations.push({
          id: `mut-${Date.now()}-${Math.random().toString(36).substring(2,5)}`,
          date: getLocalDateString(0),
          productId: prod.id,
          productName: prod.name,
          unit: prod.unit,
          type: 'keluar',
          qty: item.qty,
          stockBefore,
          stockAfter,
          referenceNo: `VOID-${pur.purchaseNo}`,
          notes: `HAPUS PERMANEN PEMBELIAN ${pur.purchaseNo}`,
          createdAt: new Date().toISOString()
        });
      }
    });

    setProducts(updatedProducts);

    const updatedMutations = [...rollbackMutations, ...mutations];
    setMutations(updatedMutations);

    const updatedPurchases = purchases.filter(p => p.id !== pur.id);
    setPurchases(updatedPurchases);
    notifyDataChanged();

    setIsDeletingPur(false);
    setDeleteTargetPur(null);
    if (selectedPurchaseDetail?.id === pur.id) {
      setSelectedPurchaseDetail(null);
    }
    setFeedbackBanner({
      type: 'success',
      message: `Order Pembelian ${pur.purchaseNo} berhasil dihapus permanen dan stok dikembalikan.`,
    });
  };

  const todayLocalStr = getLocalDateString(0);

  const filteredPurchases = purchases.filter(p => {
    const matchesSearch =
      p.purchaseNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.supplierName.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (statusFilter === 'Utang') return p.status !== 'Batal' && p.paymentStatus === 'Utang';
    if (statusFilter === 'Lunas') return p.status !== 'Batal' && p.paymentStatus === 'Lunas';
    if (statusFilter === 'Batal') return p.status === 'Batal';
    return true;
  });

  // Summary metrics
  const activePurchasesTotal = purchases
    .filter(p => p.status !== 'Batal')
    .reduce((sum, p) => sum + p.total, 0);
  const unpaidPurchases = purchases.filter(p => p.status !== 'Batal' && p.paymentStatus === 'Utang');
  const totalSupplierDebt = unpaidPurchases.reduce((sum, p) => sum + getPurchaseRemainingDebt(p), 0);
  const overdueDebtCount = unpaidPurchases.filter(p => p.dueDate && p.dueDate < todayLocalStr).length;
  const lunasPurchasesCount = purchases.filter(p => p.status !== 'Batal' && p.paymentStatus === 'Lunas').length;
  const cancelledPurchasesCount = purchases.filter(p => p.status === 'Batal').length;
  const pendingRefundTotal = purchases.reduce((sum, p) => {
    const cList = p.cancellations || [];
    return sum + cList.filter(c => c.settlement === 'Menunggu Refund').reduce((s, c) => s + (c.refundAmount || 0), 0);
  }, 0);
  const settledRefundTotal = purchases.reduce((sum, p) => {
    const cList = p.cancellations || [];
    return sum + cList.filter(c => c.settlement !== 'Menunggu Refund').reduce((s, c) => s + (c.refundAmount || 0), 0);
  }, 0);

  return (
    <div className="space-y-5">
      
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari No. PO atau Nama Supplier..."
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setAddFormError(null);
            setIsAddModalOpen(true);
          }}
          className="px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-500/20 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Order Pembelian Baru (Kulakan)</span>
        </button>
      </div>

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
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
            title="Tutup"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Cards: Pembelian Aktif, Sisa Hutang Supplier & Pelacakan Refund */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-950 border border-amber-500/40 shadow-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400">
              Total Pembelian Aktif
            </p>
            <p className="text-lg font-black font-mono text-white mt-0.5 truncate">{formatRupiah(activePurchasesTotal)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {purchases.filter(p => p.status !== 'Batal').length} PO aktif (non-batal)
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
            <Truck className="w-5 h-5" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'Utang' ? 'all' : 'Utang')}
          className={`p-4 rounded-2xl bg-slate-950 border shadow-lg flex items-center justify-between gap-3 text-left transition-all ${
            statusFilter === 'Utang'
              ? 'border-orange-400 ring-2 ring-orange-500/40'
              : 'border-orange-500/50 hover:border-orange-400'
          }`}
          title="Klik untuk memfilter PO Hutang Supplier"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-orange-400">
              Sisa Hutang Supplier
            </p>
            <p className="text-lg font-black font-mono text-orange-300 mt-0.5 truncate">{formatRupiah(totalSupplierDebt)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {unpaidPurchases.length} PO belum lunas
              {overdueDebtCount > 0 && (
                <span className="ml-1.5 text-rose-400 font-bold">({overdueDebtCount} lewat tempo)</span>
              )}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-orange-500/15 text-orange-400 border border-orange-500/30 shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </button>

        <div className="p-4 rounded-2xl bg-slate-950 border border-rose-500/40 shadow-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-rose-400">
              Menunggu Refund Supplier
            </p>
            <p className="text-lg font-black font-mono text-rose-300 mt-0.5 truncate">{formatRupiah(pendingRefundTotal)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              PO Lunas batal/retur belum balik
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/40 shadow-lg flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
              Sudah Refund / Deposit
            </p>
            <p className="text-lg font-black font-mono text-emerald-300 mt-0.5 truncate">{formatRupiah(settledRefundTotal)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Refund diterima / jadi deposit
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Styled Purchases Table (Modern Black Theme) */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
            Riwayat Order Pembelian ({filteredPurchases.length} PO)
          </span>

          {/* Filter Status Tabs */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {[
              { id: 'all' as const, label: `Semua (${purchases.length})` },
              { id: 'Utang' as const, label: `Utang (${unpaidPurchases.length})` },
              { id: 'Lunas' as const, label: `Lunas (${lunasPurchasesCount})` },
              { id: 'Batal' as const, label: `Batal (${cancelledPurchasesCount})` },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  statusFilter === tab.id
                    ? tab.id === 'Utang'
                      ? 'bg-orange-600 text-white shadow-xs'
                      : tab.id === 'Lunas'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : tab.id === 'Batal'
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto max-h-[550px] overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-slate-200 text-[10.5px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                <th className="py-1.5 pl-2.5 pr-1.5 whitespace-nowrap">No. PO</th>
                <th className="py-1.5 px-1.5 whitespace-nowrap">Tanggal</th>
                <th className="py-1.5 px-1.5">Supplier</th>
                <th className="py-1.5 px-1.5 text-center whitespace-nowrap">Material & Status</th>
                <th className="py-1.5 px-1.5 text-center whitespace-nowrap">Status Bayar / Hutang</th>
                <th className="py-1.5 px-1.5 text-right whitespace-nowrap">Total Aktif</th>
                <th className="py-1.5 pl-1.5 pr-2.5 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-300 italic bg-slate-950 font-sans">
                    Tidak ada transaksi pembelian yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((pur) => {
                  const cancellations = pur.cancellations || [];
                  const hasCancellations = cancellations.length > 0;
                  const totalRefund = cancellations.reduce((s, c) => s + (c.refundAmount || 0), 0);
                  const pendingIdx = cancellations.findIndex(c => c.settlement === 'Menunggu Refund' && c.refundAmount > 0);
                  const paidAmt = getPurchasePaidAmount(pur);
                  const remainingDebt = getPurchaseRemainingDebt(pur);
                  const isUnpaidActive = pur.status !== 'Batal' && pur.paymentStatus === 'Utang' && remainingDebt > 0;
                  const isOverdue = Boolean(isUnpaidActive && pur.dueDate && pur.dueDate < todayLocalStr);
                  const paymentCount = (pur.payments || []).length;

                  return (
                    <tr 
                      key={pur.id} 
                      className={`transition-colors hover:bg-slate-900/90 ${pur.status === 'Batal' ? 'opacity-80 bg-rose-950/10' : ''}`}
                    >
                      <td className="py-1 pl-2.5 pr-1.5 font-mono font-medium tabular-nums text-slate-100 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 bg-slate-900 rounded font-mono text-[11px] text-amber-400 border border-slate-800">
                          {pur.purchaseNo}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 text-slate-300 font-mono text-[11.5px] font-medium tabular-nums whitespace-nowrap leading-tight">
                        <div>{pur.date}</div>
                        {pur.dueDate && isUnpaidActive && (
                          <div className={`text-[10px] font-bold leading-tight ${isOverdue ? 'text-rose-400' : 'text-amber-300'}`}>
                            Tempo: {formatDateId(pur.dueDate)}
                          </div>
                        )}
                      </td>
                      <td className="py-1 px-1.5 font-semibold text-slate-100 max-w-[165px]">
                        <div className="truncate" title={pur.supplierName}>
                          {pur.supplierName}
                        </div>
                      </td>
                      <td className="py-1 px-1.5 text-center font-mono font-medium tabular-nums text-slate-300 whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-0.5">
                          <span className="px-1.5 py-0.5 bg-blue-950/40 text-blue-300 border border-blue-800/50 rounded-md text-[11px] leading-tight">
                            {pur.items.length} Barang
                          </span>
                          {pur.status === 'Batal' ? (
                            <span className="px-1.5 py-0.5 bg-rose-950/80 text-rose-300 border border-rose-700/60 rounded text-[9px] font-bold font-sans leading-none">
                              BATAL SEMUA
                            </span>
                          ) : hasCancellations ? (
                            <span className="px-1.5 py-0.5 bg-amber-950/80 text-amber-300 border border-amber-700/60 rounded text-[9px] font-bold font-sans leading-none">
                              RETUR SEBAGIAN
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-1 px-1.5 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-0.5">
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase border leading-tight ${
                            pur.paymentStatus === 'Lunas' 
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-800/80' 
                              : isOverdue
                                ? 'bg-rose-950/80 text-rose-300 border-rose-700/80'
                                : 'bg-amber-950/80 text-amber-300 border-amber-800/80'
                          }`}>
                            {pur.paymentStatus === 'Lunas'
                              ? (paymentCount > 0 ? `Lunas (${paymentCount}x Bayar)` : 'Lunas')
                              : isOverdue
                                ? 'Utang • Jatuh Tempo'
                                : paidAmt > 0
                                  ? 'Utang • Cicilan'
                                  : 'Utang'}
                          </span>
                          {isUnpaidActive && (
                            <span className="text-[10px] font-mono font-bold text-orange-300 leading-tight">
                              Sisa: {formatRupiah(remainingDebt)}
                            </span>
                          )}
                          {isUnpaidActive && paidAmt > 0 && (
                            <span className="text-[9.5px] font-mono text-emerald-400/90 leading-none">
                              Dibayar: {formatRupiah(paidAmt)}
                            </span>
                          )}
                          {totalRefund > 0 && (
                            <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-medium tabular-nums border leading-none ${
                              pendingIdx >= 0
                                ? 'bg-rose-950/70 text-rose-300 border-rose-700/60'
                                : 'bg-cyan-950/70 text-cyan-300 border-cyan-700/60'
                            }`}>
                              {pendingIdx >= 0 ? 'Pending Refund' : cancellations[cancellations.length - 1]?.settlement}: {formatRupiah(totalRefund)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono font-semibold tabular-nums text-amber-400 text-[12.5px] whitespace-nowrap leading-tight">
                        <div className={pur.status === 'Batal' ? 'line-through text-slate-400 text-[11px]' : ''}>
                          {formatRupiah(pur.total)}
                        </div>
                        {pur.status === 'Batal' && (
                          <div className="text-[10.5px] text-rose-400 font-semibold leading-none mt-0.5">Rp 0</div>
                        )}
                      </td>
                      <td className="py-1 pl-1.5 pr-2.5 text-right whitespace-nowrap w-px">
                        <div className="inline-flex items-center justify-end gap-1 flex-nowrap whitespace-nowrap">
                          {isUnpaidActive && (
                            <button
                              type="button"
                              onClick={() => openPayDebtModal(pur)}
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/50 rounded-lg text-[11px] font-extrabold transition-all shadow-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              title="Bayar cicilan atau lunasi hutang PO ke supplier"
                            >
                              <Banknote className="w-3.5 h-3.5 shrink-0" />
                              <span>Bayar / Lunas</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setUndoPaymentConfirmId(null);
                              setSelectedPurchaseDetail(pur);
                            }}
                            className="px-2 py-1 bg-slate-900 hover:bg-indigo-900 text-indigo-300 border border-slate-700 rounded-lg text-[11px] font-bold transition-all shadow-2xs whitespace-nowrap shrink-0"
                          >
                            Detail PO
                          </button>
                          {pur.status !== 'Batal' && (
                            <button
                              type="button"
                              onClick={() => openCancelModal(pur)}
                              className="px-2 py-1 bg-amber-950/60 hover:bg-amber-900 text-amber-300 border border-amber-700/60 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title="Batalkan Semua atau Batal Sebagian (Retur)"
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" />
                              <span>Batal / Retur</span>
                            </button>
                          )}
                          {pendingIdx >= 0 && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRefundSettlement(pur, pendingIdx, 'Refund Tunai/Transfer')}
                              className="px-2 py-1 bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/60 rounded-lg text-[11px] font-bold transition-all inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title="Tandai dana refund sudah diterima dari supplier"
                            >
                              <Check className="w-3 h-3 shrink-0" />
                              <span>Refund OK</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTargetPur(pur)}
                            className="p-1 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-lg transition-all shrink-0 shadow-xs"
                            title="Hapus Permanen PO"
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

      {/* Modal Add Purchase (Vibrant Multi-color Dark Theme & Smooth Scroll) */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-950 text-slate-100 w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl shadow-amber-950/50 border border-amber-500/40 overflow-hidden flex flex-col">
            {/* Colorful Gradient Header */}
            <div className="shrink-0 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-500 px-5 py-4 flex items-center justify-between border-b border-amber-400/30">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur-xs border border-white/25 shadow-sm">
                  <Truck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm sm:text-base text-white tracking-wide">
                      Buat Order Pembelian Baru ke Supplier (Restock)
                    </span>
                    <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-slate-950/35 text-amber-100 border border-white/30">
                      Order PO
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-50 font-medium mt-0.5">
                    Pilih supplier, tambahkan bahan tas kulakan, atur ongkos kirim & perbarui stok gudang otomatis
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

            <form onSubmit={handleSavePurchase} noValidate className="flex-1 min-h-0 flex flex-col text-xs">
              <div className="flex-1 overflow-y-auto custom-scrollbar overscroll-contain p-4 sm:p-5 space-y-3.5">

                {addFormError && (
                  <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{addFormError}</span>
                  </div>
                )}

                {/* Section 1: Supplier & Pembayaran (Cyan Accent Card) */}
                <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/35 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5 font-mono">
                      <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                      Data Supplier & Termin Pembayaran
                    </span>
                    <span className="text-[10px] text-cyan-300/90 font-mono">Wajib dipilih (*)</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-cyan-200 font-bold mb-1">Pilih Supplier *</label>
                      <select
                        value={supplierId}
                        onChange={(e) => setSupplierId(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-slate-100 focus:ring-2 focus:ring-cyan-400 focus:outline-none font-bold transition-all"
                      >
                        {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-cyan-200 font-bold mb-1 flex items-center gap-1">
                        <CreditCard className="w-3 h-3 text-cyan-400" />
                        <span>Status Pembayaran Supplier</span>
                      </label>
                      <select
                        value={paymentStatus}
                        onChange={(e) => {
                          const next = e.target.value as 'Lunas' | 'Utang';
                          setPaymentStatus(next);
                          if (next === 'Utang' && !dueDate) {
                            setDueDate(getLocalDateString(14));
                          }
                        }}
                        className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-amber-300 focus:ring-2 focus:ring-cyan-400 focus:outline-none font-bold transition-all"
                      >
                        <option value="Lunas">Lunas (Tunai / Transfer)</option>
                        <option value="Utang">Utang (Tempo Supplier)</option>
                      </select>
                    </div>
                  </div>

                  {/* Opsi Tempo & DP Awal jika status = Utang */}
                  {paymentStatus === 'Utang' && (
                    <div className="pt-2 border-t border-cyan-500/20 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-amber-200 font-bold mb-1 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-amber-400" />
                          <span>Jatuh Tempo Hutang</span>
                        </label>
                        <input
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full px-3 py-2 bg-slate-950 border border-amber-500/50 rounded-xl text-amber-200 font-mono font-bold focus:ring-2 focus:ring-amber-400 focus:outline-none [color-scheme:dark]"
                        />
                        <div className="flex items-center gap-1 mt-1.5">
                          {[7, 14, 30, 60].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setDueDate(getLocalDateString(d))}
                              className="flex-1 py-0.5 rounded bg-slate-900 hover:bg-amber-900/60 border border-slate-700 text-[10px] font-mono font-bold text-amber-300"
                            >
                              +{d}h
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-emerald-200 font-bold mb-1">Uang Muka / DP Awal (Opsional)</label>
                        <NumericInput
                          min={0}
                          placeholder="0"
                          value={initialDpAmount}
                          onValueChange={setInitialDpAmount}
                          className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/40 rounded-xl text-emerald-300 font-mono font-bold focus:ring-2 focus:ring-emerald-400 focus:outline-none"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">Isi 0 jika tanpa DP awal</p>
                      </div>

                      <div>
                        <label className="block text-cyan-200 font-bold mb-1">Metode Bayar DP</label>
                        <select
                          value={initialDpMethod}
                          onChange={(e) => setInitialDpMethod(e.target.value as PurchasePaymentMethod)}
                          className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-slate-100 font-bold focus:ring-2 focus:ring-cyan-400 focus:outline-none"
                        >
                          <option value="Transfer Bank">Transfer Bank</option>
                          <option value="Tunai">Tunai</option>
                          <option value="Giro / Cek">Giro / Cek</option>
                          <option value="Deposit Supplier">Deposit Supplier</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Section 2: Add Item Builder Box (Amber Accent Card) */}
                <div className="p-3.5 rounded-2xl bg-amber-950/25 border border-amber-500/35 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5 font-mono">
                      <Package className="w-3.5 h-3.5 text-amber-400" />
                      Pilih Barang Material untuk Di-order
                    </span>
                    <span className="text-[10px] text-amber-300/90 font-mono">
                      Ketik angka langsung atau klik panah ▲/▼
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-amber-200 font-bold mb-1">Pilih Material</label>
                      <select
                        value={selectedProductId}
                        onChange={(e) => handleProductSelectChange(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-slate-100 focus:ring-2 focus:ring-amber-400 focus:outline-none text-xs font-semibold transition-all"
                      >
                        {products.map(p => (
                          <option key={p.id} value={p.id}>{p.name} (Sisa Stok: {p.stock} {p.unit})</option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-amber-200 font-bold mb-1">Harga Beli Baru</label>
                      <NumericInput
                        min={0}
                        placeholder="0"
                        value={inputBuyPrice}
                        onValueChange={setInputBuyPrice}
                        className="w-full px-3 py-2 bg-slate-950 border border-amber-500/40 rounded-xl text-emerald-300 placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none text-xs font-mono font-bold transition-all"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-amber-200 font-bold mb-1">Jumlah Qty</label>
                      <div className="flex gap-2">
                        <NumericInput
                          min={1}
                          placeholder="1"
                          value={inputQty}
                          onValueChange={setInputQty}
                          className="w-full px-3 py-2 bg-slate-950 border border-amber-500/50 rounded-xl text-amber-300 placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:outline-none text-xs font-mono font-extrabold transition-all"
                        />
                        <button
                          type="button"
                          onClick={handleAddItemToPurchase}
                          className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white rounded-xl font-extrabold transition-all shadow-md shadow-amber-900/30 flex items-center gap-1 shrink-0"
                          title="Tambahkan ke daftar order"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Tambah</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Items List in Cart (Indigo Accent Card) */}
                <div className="rounded-2xl bg-indigo-950/20 border border-indigo-500/35 overflow-hidden shadow-xs">
                  <div className="px-3.5 py-2.5 bg-indigo-950/50 border-b border-indigo-500/30 flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300 font-mono">
                      Daftar Item Order Pembelian ({purchaseItems.length} Item)
                    </span>
                    <span className="text-[11px] font-mono font-bold text-indigo-200">
                      Subtotal: {formatRupiah(purchaseItems.reduce((acc, i) => acc + i.subtotal, 0))}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900/90 text-indigo-200 font-extrabold uppercase text-[10px] tracking-wider border-b border-indigo-500/20">
                          <th className="py-2.5 px-3">Nama Material</th>
                          <th className="py-2.5 px-3 text-right">Harga Beli</th>
                          <th className="py-2.5 px-3 text-right">Qty</th>
                          <th className="py-2.5 px-3 text-right">Subtotal</th>
                          <th className="py-2.5 px-3 text-center">Hapus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 bg-slate-950/70 font-mono">
                        {purchaseItems.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-slate-400 font-sans italic">
                              Belum ada item ditambahkan ke daftar order. Pilih bahan / barang di atas lalu klik <strong className="text-amber-400">+ Tambah</strong>.
                            </td>
                          </tr>
                        ) : (
                          purchaseItems.map((item, idx) => (
                            <tr key={idx} className="hover:bg-indigo-950/30 transition-colors">
                              <td className="py-2.5 px-3 font-sans font-bold text-slate-100">
                                {item.productName} <span className="text-indigo-300 font-mono text-[11px]">({item.productSku})</span>
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-300">
                                {formatRupiah(item.buyPrice)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-cyan-300">
                                {item.qty} {item.unit}
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-amber-400">
                                {formatRupiah(item.subtotal)}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(idx)}
                                  className="p-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/80 text-rose-400 border border-rose-500/30 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Section 4: Pengiriman, Total & Catatan (Emerald Accent Card) */}
                <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/35 space-y-3 shadow-xs">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5 font-mono">
                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                    Biaya Ekspedisi, Catatan & Total Akhir
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className="block text-emerald-200 font-bold mb-1">Biaya Pengiriman / Ekspedisi Truk</label>
                      <NumericInput
                        min={0}
                        placeholder="0"
                        value={shippingCost}
                        onValueChange={setShippingCost}
                        className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/40 rounded-xl text-emerald-300 placeholder-slate-500 focus:ring-2 focus:ring-emerald-400 focus:outline-none font-mono font-bold transition-all"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/80 border border-emerald-500/40 text-right flex flex-col justify-center">
                      <span className="text-emerald-300/90 text-[11px] font-bold uppercase tracking-wider font-mono">Total Pembelian:</span>
                      <span className="text-xl font-black font-mono text-amber-400">
                        {formatRupiah(purchaseItems.reduce((acc, i) => acc + i.subtotal, 0) + (Number(shippingCost) || 0))}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-emerald-200 font-bold mb-1">Catatan Transaksi Supplier</label>
                    <input
                      type="text"
                      placeholder="misal: Pengiriman ekspedisi kargo, nomor resi / kurir..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-emerald-500/40 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-emerald-400 focus:outline-none transition-all"
                    />
                  </div>
                </div>

              </div>

              {/* Footer Actions (Pinned at Bottom) */}
              <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-900/95 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 font-bold transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingPurchase}
                  className="px-6 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-50 text-white rounded-xl font-extrabold shadow-lg shadow-amber-900/40 border border-amber-400/40 flex items-center gap-2 transition-all active:scale-98"
                >
                  {isSavingPurchase ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-white" />
                      <span>Simpan Transaksi Pembelian & Update Stok</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Cancel / Partial Retur Purchase Modal */}
      {cancelTargetPur && (() => {
        const previewCancelledItemsSub = cancelTargetPur.items.reduce((sum, item) => {
          const q = cancelMode === 'full' ? item.qty : Math.min(item.qty, Math.max(0, Number(cancelQtys[item.productId]) || 0));
          return sum + q * item.buyPrice;
        }, 0);
        const previewCancelledShip = cancelMode === 'full'
          ? cancelTargetPur.shippingCost
          : Math.min(cancelTargetPur.shippingCost, Math.max(0, Number(cancelShipping) || 0));
        const previewTotalCancelled = previewCancelledItemsSub + previewCancelledShip;
        const previewNewTotal = Math.max(0, cancelTargetPur.total - previewTotalCancelled);

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-slate-950 text-slate-100 w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl shadow-rose-950/40 border border-rose-500/40 overflow-hidden flex flex-col">
              {/* Gradient Header */}
              <div className="shrink-0 bg-gradient-to-r from-rose-600 via-orange-600 to-amber-600 px-5 py-4 flex items-center justify-between border-b border-rose-400/30">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-white/15 rounded-xl backdrop-blur-xs border border-white/25">
                    <RotateCcw className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm sm:text-base text-white">
                        Pembatalan / Retur Pembelian {cancelTargetPur.purchaseNo}
                      </span>
                      <span className="text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-slate-950/40 text-white border border-white/30">
                        Status Bayar: {cancelTargetPur.paymentStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-50 font-medium mt-0.5">
                      Supplier: {cancelTargetPur.supplierName} • Atur batal semua atau batal sebagian & pelacakan dana refund
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelTargetPur(null)}
                  className="p-1.5 hover:bg-white/20 rounded-xl text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmCancelPurchase} className="flex-1 min-h-0 flex flex-col text-xs">
                <div className="flex-1 overflow-y-auto custom-scrollbar overscroll-contain p-4 sm:p-5 space-y-4">

                  {cancelError && (
                    <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 flex items-center gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{cancelError}</span>
                    </div>
                  )}

                  {/* Mode Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setCancelMode('partial')}
                      className={`p-3 rounded-2xl border text-left transition-all ${
                        cancelMode === 'partial'
                          ? 'bg-amber-950/50 border-amber-400 text-amber-200 shadow-md shadow-amber-950/30'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-extrabold text-sm flex items-center justify-between">
                        <span>Batal Sebagian (Retur Qty)</span>
                        {cancelMode === 'partial' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                      </div>
                      <p className="text-[11px] mt-1 opacity-85">
                        Kurangi jumlah barang tertentu saja atau batalkan 1-2 item tanpa membatalkan seluruh PO.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCancelMode('full')}
                      className={`p-3 rounded-2xl border text-left transition-all ${
                        cancelMode === 'full'
                          ? 'bg-rose-950/50 border-rose-400 text-rose-200 shadow-md shadow-rose-950/30'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-extrabold text-sm flex items-center justify-between">
                        <span>Batal Semua (Full PO)</span>
                        {cancelMode === 'full' && <CheckCircle2 className="w-4 h-4 text-rose-400" />}
                      </div>
                      <p className="text-[11px] mt-1 opacity-85">
                        Batalkan seluruh barang & ongkir pada PO ini. Stok gudang dikurangi kembali 100%.
                      </p>
                    </button>
                  </div>

                  {/* Items Selection Table */}
                  <div className="rounded-2xl bg-indigo-950/20 border border-indigo-500/35 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-indigo-950/50 border-b border-indigo-500/30 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300 font-mono">
                        Rincian Barang Material pada PO
                      </span>
                      <span className="text-[11px] text-indigo-200 font-mono">
                        {cancelMode === 'full' ? 'Semua item dibatalkan 100%' : 'Isi Qty yang dibatalkan / diretur'}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-900/90 text-indigo-200 font-extrabold uppercase text-[10px] tracking-wider border-b border-indigo-500/20">
                            <th className="py-2 px-3">Material</th>
                            <th className="py-2 px-3 text-right">Harga Beli</th>
                            <th className="py-2 px-3 text-center">Qty PO</th>
                            <th className="py-2 px-3 text-center">Qty Batal / Retur</th>
                            <th className="py-2 px-3 text-right">Nilai Batal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80 bg-slate-950/70 font-mono">
                          {cancelTargetPur.items.map((item) => {
                            const cQty = cancelMode === 'full'
                              ? item.qty
                              : Math.min(item.qty, Math.max(0, Number(cancelQtys[item.productId]) || 0));
                            return (
                              <tr key={item.productId} className="hover:bg-indigo-950/20">
                                <td className="py-2.5 px-3 font-sans font-bold text-slate-100">
                                  {item.productName}
                                  <div className="text-[10px] font-mono text-slate-400">{item.productSku}</div>
                                </td>
                                <td className="py-2.5 px-3 text-right text-slate-300">
                                  {formatRupiah(item.buyPrice)}
                                </td>
                                <td className="py-2.5 px-3 text-center font-bold text-cyan-300">
                                  {item.qty} {item.unit}
                                </td>
                                <td className="py-2.5 px-3">
                                  {cancelMode === 'full' ? (
                                    <div className="text-center font-extrabold text-rose-400">
                                      {item.qty} {item.unit} (100%)
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-center gap-1.5">
                                      <div className="w-24">
                                        <NumericInput
                                          min={0}
                                          max={item.qty}
                                          placeholder="0"
                                          value={cancelQtys[item.productId] ?? 0}
                                          onValueChange={(v) =>
                                            setCancelQtys({
                                              ...cancelQtys,
                                              [item.productId]: v === '' ? '' : Math.min(item.qty, Math.max(0, v))
                                            })
                                          }
                                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-amber-500/50 rounded-lg text-amber-300 font-mono font-extrabold text-xs"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setCancelQtys({ ...cancelQtys, [item.productId]: item.qty })}
                                        className="px-2 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-600/40 text-[10px] font-sans font-bold shrink-0"
                                        title="Batalkan semua item ini"
                                      >
                                        Semua
                                      </button>
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-extrabold text-rose-400">
                                  {formatRupiah(cQty * item.buyPrice)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Shipping Cost Adjustment (if partial & shipping > 0) */}
                  {cancelMode === 'partial' && cancelTargetPur.shippingCost > 0 && (
                    <div className="p-3.5 rounded-2xl bg-cyan-950/25 border border-cyan-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <label className="block text-cyan-200 font-bold">Potong / Refund Biaya Ongkos Kirim (Opsional)</label>
                        <p className="text-[11px] text-cyan-300/80">
                          Ongkir PO saat ini: <span className="font-mono font-bold">{formatRupiah(cancelTargetPur.shippingCost)}</span>
                        </p>
                      </div>
                      <div className="w-full sm:w-48">
                        <NumericInput
                          min={0}
                          max={cancelTargetPur.shippingCost}
                          placeholder="0"
                          value={cancelShipping}
                          onValueChange={(v) =>
                            setCancelShipping(v === '' ? '' : Math.min(cancelTargetPur.shippingCost, Math.max(0, v)))
                          }
                          className="w-full px-3 py-2 bg-slate-950 border border-cyan-500/40 rounded-xl text-cyan-300 font-mono font-bold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Refund Handling Box (CRITICAL when Lunas!) */}
                  {cancelTargetPur.paymentStatus === 'Lunas' ? (
                    <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/40 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-extrabold text-emerald-300 text-xs uppercase tracking-wider font-mono">
                            Penyelesaian Kelebihan Bayar (PO Sudah LUNAS)
                          </div>
                          <p className="text-[11px] text-slate-200 mt-0.5">
                            Karena transaksi sudah dibayar <strong className="text-emerald-300">Lunas</strong>, dana sebesar{' '}
                            <strong className="text-amber-300 font-mono">{formatRupiah(previewTotalCancelled)}</strong> menjadi hak toko (refund dari supplier). Pilih status penyelesaiannya:
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                          {
                            id: 'Menunggu Refund' as RefundSettlementStatus,
                            title: 'Menunggu Refund',
                            desc: 'Supplier belum transfer balik (catat sebagai tagihan refund)'
                          },
                          {
                            id: 'Refund Tunai/Transfer' as RefundSettlementStatus,
                            title: 'Sudah Refund Cash/TF',
                            desc: 'Uang sudah diterima kembali ke kas/rekening toko'
                          },
                          {
                            id: 'Deposit Supplier' as RefundSettlementStatus,
                            title: 'Jadi Deposit Supplier',
                            desc: 'Disimpan di supplier untuk potong order berikutnya'
                          }
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRefundSettlement(opt.id)}
                            className={`p-2.5 rounded-xl border text-left transition-all ${
                              refundSettlement === opt.id
                                ? 'bg-emerald-900/50 border-emerald-400 text-emerald-100 shadow-xs'
                                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="font-extrabold text-xs">{opt.title}</div>
                            <div className="text-[10px] opacity-85 mt-0.5">{opt.desc}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-amber-950/25 border border-amber-500/40 flex items-center gap-2.5 text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-[11px]">
                        Transaksi ini berstatus <strong>UTANG</strong>. Pembatalan akan langsung mengurangi total tagihan utang PO ke supplier sebesar{' '}
                        <strong className="font-mono text-amber-300">{formatRupiah(previewTotalCancelled)}</strong>.
                      </span>
                    </div>
                  )}

                  {/* Reason & Live Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Alasan Pembatalan / Retur</label>
                      <input
                        type="text"
                        placeholder="misal: Stok kosong di pabrik, barang rusak saat kirim..."
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-rose-500 focus:outline-none"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1 font-mono">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>Total PO Saat Ini:</span>
                        <span>{formatRupiah(cancelTargetPur.total)}</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-rose-400 font-bold">
                        <span>{cancelTargetPur.paymentStatus === 'Lunas' ? 'Dana Batal / Refund:' : 'Pengurangan Utang PO:'}</span>
                        <span>- {formatRupiah(previewTotalCancelled)}</span>
                      </div>
                      <div className="flex justify-between text-sm text-amber-400 font-black border-t border-slate-800 pt-1">
                        <span>Total PO Baru:</span>
                        <span>{formatRupiah(previewNewTotal)}</span>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Footer */}
                <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-900/95 flex items-center justify-end gap-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCancelTargetPur(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={isCancelling || previewTotalCancelled <= 0}
                    className="px-6 py-2.5 bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-500 hover:to-orange-500 disabled:opacity-40 text-white rounded-xl font-extrabold shadow-lg flex items-center gap-2 transition-all"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{isCancelling ? 'Memproses...' : cancelMode === 'full' ? 'Konfirmasi Batal Semua' : 'Simpan Retur / Batal Sebagian'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal Bayar / Set Lunas Hutang Pembelian */}
      {payTargetPur && (() => {
        const paidSoFar = getPurchasePaidAmount(payTargetPur);
        const remainingDebt = getPurchaseRemainingDebt(payTargetPur);
        const inputAmountNum = payMode === 'full' ? remainingDebt : Math.max(0, Math.round(Number(payAmount) || 0));
        const afterRemaining = Math.max(0, remainingDebt - inputAmountNum);
        const willBeLunas = inputAmountNum >= remainingDebt && remainingDebt > 0;
        const existingPayments = payTargetPur.payments || [];

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-slate-950 text-slate-100 w-full max-w-xl max-h-[92vh] rounded-2xl shadow-2xl shadow-emerald-950/50 border border-emerald-500/40 overflow-hidden flex flex-col">
              {/* Header */}
              <div className="shrink-0 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-5 py-4 flex items-center justify-between border-b border-emerald-400/30">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-white/15 rounded-xl border border-white/25">
                    <Banknote className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm sm:text-base text-white">
                        Bayar / Pelunasan Hutang {payTargetPur.purchaseNo}
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-50 font-medium mt-0.5">
                      Supplier: {payTargetPur.supplierName} • Tgl PO: {formatDateId(payTargetPur.date)}
                      {payTargetPur.dueDate ? ` • Jatuh Tempo: ${formatDateId(payTargetPur.dueDate)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPayTargetPur(null)}
                  className="p-1.5 hover:bg-white/20 rounded-xl text-white"
                  title="Tutup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmPayDebt} noValidate className="flex-1 min-h-0 flex flex-col text-xs">
                <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4">
                  {payError && (
                    <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 flex items-center gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{payError}</span>
                    </div>
                  )}

                  {/* Ringkasan Tagihan PO */}
                  <div className="grid grid-cols-3 gap-2.5 font-mono">
                    <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase block font-sans font-bold">Total PO Aktif</span>
                      <span className="text-sm font-extrabold text-white mt-0.5 block">{formatRupiah(payTargetPur.total)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-800/50">
                      <span className="text-[10px] text-emerald-300 uppercase block font-sans font-bold">Sudah Dibayar</span>
                      <span className="text-sm font-extrabold text-emerald-300 mt-0.5 block">{formatRupiah(paidSoFar)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-orange-950/45 border border-orange-600/50">
                      <span className="text-[10px] text-orange-300 uppercase block font-sans font-bold">Sisa Hutang</span>
                      <span className="text-sm font-extrabold text-orange-300 mt-0.5 block">{formatRupiah(remainingDebt)}</span>
                    </div>
                  </div>

                  {/* Pilihan Mode Pembayaran */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPayMode('full');
                        setPayAmount(remainingDebt);
                        setPayError(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        payMode === 'full'
                          ? 'bg-emerald-950/60 border-emerald-400 text-emerald-100 shadow-sm'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-extrabold text-xs flex items-center justify-between">
                        <span>Lunasi Penuh (Set Lunas)</span>
                        {payMode === 'full' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </div>
                      <p className="text-[10.5px] mt-1 opacity-85">
                        Bayar seluruh sisa hutang ({formatRupiah(remainingDebt)}) sekaligus.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPayMode('partial');
                        if (!payAmount || Number(payAmount) >= remainingDebt) {
                          setPayAmount(Math.round(remainingDebt / 2));
                        }
                        setPayError(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        payMode === 'partial'
                          ? 'bg-amber-950/60 border-amber-400 text-amber-100 shadow-sm'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-extrabold text-xs flex items-center justify-between">
                        <span>Bayar Sebagian (Cicilan)</span>
                        {payMode === 'partial' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                      </div>
                      <p className="text-[10.5px] mt-1 opacity-85">
                        Catat pembayaran termin / cicilan bertahap ke supplier.
                      </p>
                    </button>
                  </div>

                  {/* Nominal Pembayaran */}
                  <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-slate-200">Nominal Pembayaran (Rp) *</label>
                      {payMode === 'partial' && (
                        <div className="flex items-center gap-1">
                          {[
                            { label: '25%', val: Math.round(remainingDebt * 0.25) },
                            { label: '50%', val: Math.round(remainingDebt * 0.5) },
                            { label: '100% Lunas', val: remainingDebt },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setPayAmount(preset.val);
                                setPayError(null);
                              }}
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-emerald-800 text-[10px] font-mono font-bold text-emerald-300 border border-slate-700"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {payMode === 'full' ? (
                      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/50 border border-emerald-600/60 font-mono text-lg font-black text-emerald-300 flex items-center justify-between">
                        <span>{formatRupiah(remainingDebt)}</span>
                        <span className="text-[10px] font-sans font-extrabold px-2 py-0.5 rounded bg-emerald-600 text-white uppercase">
                          100% Lunas
                        </span>
                      </div>
                    ) : (
                      <NumericInput
                        min={1}
                        max={remainingDebt}
                        placeholder="0"
                        value={payAmount}
                        onValueChange={(v) => {
                          setPayAmount(v);
                          setPayError(null);
                        }}
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-amber-500/60 rounded-xl text-amber-300 font-mono font-black text-base focus:ring-2 focus:ring-amber-400 focus:outline-none"
                      />
                    )}

                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800">
                      <span className="text-slate-400">Status & Sisa Setelah Pembayaran:</span>
                      {willBeLunas ? (
                        <span className="font-mono font-extrabold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          LUNAS (Sisa Rp 0)
                        </span>
                      ) : (
                        <span className="font-mono font-bold text-orange-300">
                          Sisa Utang: {formatRupiah(afterRemaining)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tanggal, Metode & Referensi */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Tanggal Pembayaran *</label>
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 font-mono font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none [color-scheme:dark]"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Metode Pembayaran *</label>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value as PurchasePaymentMethod)}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      >
                        <option value="Transfer Bank">Transfer Bank</option>
                        <option value="Tunai">Tunai (Kas Toko)</option>
                        <option value="Giro / Cek">Giro / Cek</option>
                        <option value="Deposit Supplier">Potong Deposit Supplier</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">No. Bukti / Ref. Transfer (Opsional)</label>
                      <input
                        type="text"
                        placeholder="misal: TRF-BCA-20261129"
                        value={payRefNo}
                        onChange={(e) => setPayRefNo(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">Catatan Pembayaran (Opsional)</label>
                      <input
                        type="text"
                        placeholder="misal: Pelunasan via BCA a.n. Supplier"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Riwayat Cicilan Sebelumnya (jika ada) */}
                  {existingPayments.length > 0 && (
                    <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                      <div className="text-[10.5px] font-mono font-extrabold uppercase text-slate-300 flex items-center justify-between">
                        <span>Riwayat Pembayaran Sebelumnya ({existingPayments.length}x)</span>
                        <span className="text-emerald-400">Total: {formatRupiah(paidSoFar)}</span>
                      </div>
                      <div className="space-y-1.5 max-h-32 overflow-y-auto custom-scrollbar pr-1">
                        {existingPayments.map((pay) => (
                          <div key={pay.id} className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/80 px-2.5 py-1.5 rounded-lg border border-slate-800">
                            <div className="min-w-0">
                              <span className="font-mono text-slate-400">{formatDateId(pay.paidAt)}</span>
                              <span className="mx-1.5 text-slate-600">•</span>
                              <span className="font-bold text-cyan-300">{pay.method}</span>
                              {pay.referenceNo && <span className="ml-1.5 font-mono text-[10px] text-slate-400">({pay.referenceNo})</span>}
                            </div>
                            <span className="font-mono font-extrabold text-emerald-400 shrink-0">
                              {formatRupiah(pay.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="shrink-0 px-5 py-3.5 bg-slate-900/95 border-t border-slate-800 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isPayingDebt}
                    onClick={() => setPayTargetPur(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold border border-slate-700 disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isPayingDebt || inputAmountNum <= 0 || inputAmountNum > remainingDebt}
                    className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-40 text-white rounded-xl font-extrabold shadow-lg flex items-center gap-2 transition-all cursor-pointer"
                  >
                    {isPayingDebt ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{willBeLunas ? 'Konfirmasi & Tandai LUNAS' : 'Simpan Pembayaran Cicilan'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Modal Konfirmasi Hapus Permanen PO */}
      {deleteTargetPur && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-6 border border-slate-700 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-sm text-white">Hapus Permanen PO {deleteTargetPur.purchaseNo}?</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tindakan ini menghapus riwayat PO dari database MySQL dan mengurangi kembali stok barang aktif pada PO ini. Gunakan tombol <strong>Batal / Retur</strong> jika ingin mencatat riwayat pembatalan & refund.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Supplier</span>
                <span className="font-semibold text-slate-100">{deleteTargetPur.supplierName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Status Pembayaran</span>
                <span className="font-bold text-amber-300">{deleteTargetPur.paymentStatus}</span>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-800">
                <span className="text-slate-400 font-bold">Total Aktif</span>
                <span className="font-mono font-extrabold text-amber-400">{formatRupiah(deleteTargetPur.total)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingPur}
                onClick={() => setDeleteTargetPur(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-bold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingPur}
                onClick={handleConfirmVoidPurchase}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md"
              >
                {isDeletingPur ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ya, Hapus Permanen</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purchase Detail Modal (Dark Theme with Debt Payment, Cancellation & Refund History) */}
      {selectedPurchaseDetail && (() => {
        const detailPaid = getPurchasePaidAmount(selectedPurchaseDetail);
        const detailRemaining = getPurchaseRemainingDebt(selectedPurchaseDetail);
        const detailPayments = selectedPurchaseDetail.payments || [];
        const canPayDetail =
          selectedPurchaseDetail.status !== 'Batal' &&
          selectedPurchaseDetail.paymentStatus === 'Utang' &&
          detailRemaining > 0;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-slate-950 text-slate-100 w-full max-w-xl max-h-[90vh] rounded-2xl shadow-2xl border border-indigo-500/40 overflow-hidden flex flex-col">
              <div className="shrink-0 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-5 py-4 flex items-center justify-between border-b border-indigo-500/30">
                <div>
                  <span className="font-extrabold text-sm sm:text-base text-white">
                    Surat Order Pembelian {selectedPurchaseDetail.purchaseNo}
                  </span>
                  <p className="text-[11px] text-indigo-300 font-mono mt-0.5">
                    {selectedPurchaseDetail.supplierName} • {selectedPurchaseDetail.date}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPurchaseDetail(null)}
                  className="p-1.5 hover:bg-slate-800 rounded-xl text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Status Bayar</span>
                    <span className={`font-extrabold ${selectedPurchaseDetail.paymentStatus === 'Lunas' ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {selectedPurchaseDetail.paymentStatus}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Status Order</span>
                    <span className={`font-extrabold ${selectedPurchaseDetail.status === 'Batal' ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {selectedPurchaseDetail.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Sudah Dibayar</span>
                    <span className="font-mono font-extrabold text-emerald-300">{formatRupiah(detailPaid)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase font-mono">Sisa Hutang</span>
                    <span className={`font-mono font-extrabold ${detailRemaining > 0 ? 'text-orange-400' : 'text-slate-400'}`}>
                      {formatRupiah(detailRemaining)}
                    </span>
                  </div>
                </div>

                {canPayDetail && (
                  <div className="p-3 rounded-xl bg-orange-950/35 border border-orange-500/40 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-extrabold text-orange-300">
                        Tagihan Hutang Supplier Belum Lunas
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Sisa tagihan <strong className="font-mono text-orange-200">{formatRupiah(detailRemaining)}</strong>
                        {selectedPurchaseDetail.dueDate ? ` • Jatuh Tempo: ${formatDateId(selectedPurchaseDetail.dueDate)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPayDebtModal(selectedPurchaseDetail)}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Banknote className="w-4 h-4" />
                      <span>Bayar / Lunasi Hutang</span>
                    </button>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-[11px] space-y-0.5">
                  <span className="text-slate-400 font-semibold block">Alamat Tujuan Pengiriman / Gudang:</span>
                  <p className="font-bold text-slate-100">{storeSettings?.storeName || 'Toko Material'}</p>
                  {storeSettings?.address && <p className="text-slate-300">{storeSettings.address}</p>}
                  {storeSettings?.phone && (
                    <p className="font-mono text-amber-400 font-semibold">No. WA Penerima: {storeSettings.phone}</p>
                  )}
                </div>

                <div className="border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 font-bold text-slate-200">
                    Item Pembelian Aktif ({selectedPurchaseDetail.items.length} Barang)
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900/60 text-slate-300 border-b border-slate-800">
                        <th className="py-2 px-3">Barang</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 font-mono">
                      {selectedPurchaseDetail.items.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-4 text-center text-slate-400 font-sans italic">
                            Tidak ada item aktif (seluruh PO dibatalkan).
                          </td>
                        </tr>
                      ) : (
                        selectedPurchaseDetail.items.map((item, i) => (
                          <tr key={i}>
                            <td className="py-2 px-3 font-sans font-medium text-slate-100">{item.productName}</td>
                            <td className="py-2 px-3 text-right text-cyan-300">{item.qty} {item.unit}</td>
                            <td className="py-2 px-3 text-right font-bold text-amber-400">{formatRupiah(item.subtotal)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {selectedPurchaseDetail.shippingCost > 0 && (
                  <div className="flex justify-between px-1 font-mono text-slate-300">
                    <span>Ongkos Kirim / Ekspedisi:</span>
                    <span>{formatRupiah(selectedPurchaseDetail.shippingCost)}</span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between font-mono text-sm font-extrabold">
                  <span className="text-slate-300">Total Pembelian Aktif:</span>
                  <span className="text-amber-400 text-base">{formatRupiah(selectedPurchaseDetail.total)}</span>
                </div>

                {/* Riwayat Pembayaran / Pelunasan Hutang */}
                {detailPayments.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <div className="font-extrabold text-emerald-300 uppercase tracking-wider text-[11px] font-mono flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5" />
                        Riwayat Pembayaran Hutang ({detailPayments.length}x)
                      </span>
                      <span>Total Dibayar: {formatRupiah(detailPaid)}</span>
                    </div>

                    <div className="space-y-2">
                      {detailPayments.map((pay) => (
                        <div key={pay.id} className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/60 font-bold text-[10px]">
                                {pay.method}
                              </span>
                              <span className="font-mono text-[11px] text-slate-300">
                                {formatDateId(pay.paidAt)}
                              </span>
                              {pay.referenceNo && (
                                <span className="font-mono text-[10px] text-cyan-300 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-700">
                                  Ref: {pay.referenceNo}
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-extrabold text-emerald-300 text-xs">
                              {formatRupiah(pay.amount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-300">
                              {pay.notes || 'Pembayaran hutang supplier'}
                            </span>
                            {undoPaymentConfirmId === pay.id ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isDeletingPaymentId === pay.id}
                                  onClick={() => handleDeletePurchasePayment(selectedPurchaseDetail, pay.id)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold"
                                >
                                  {isDeletingPaymentId === pay.id ? 'Menghapus...' : 'Ya, Batalkan'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setUndoPaymentConfirmId(null)}
                                  className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setUndoPaymentConfirmId(pay.id)}
                                className="text-[10px] text-rose-400 hover:text-rose-300 hover:underline font-semibold shrink-0"
                                title="Batalkan catatan pembayaran ini jika salah input"
                              >
                                Koreksi / Hapus
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Cancellation & Refund History */}
                {(selectedPurchaseDetail.cancellations || []).length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <div className="font-extrabold text-rose-300 uppercase tracking-wider text-[11px] font-mono">
                      Riwayat Pembatalan / Retur & Dana Refund
                    </div>
                    {(selectedPurchaseDetail.cancellations || []).map((c, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/30 space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700/50 font-bold text-[10px]">
                            {c.type}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {c.cancelledAt.slice(0, 10)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-200">Alasan: {c.reason}</p>
                        <div className="space-y-1 text-[11px] font-mono bg-slate-950/60 p-2 rounded-lg border border-slate-800">
                          {c.items.map((ci, j) => (
                            <div key={j} className="flex justify-between text-slate-300">
                              <span className="font-sans">{ci.productName} (-{ci.cancelledQty} {ci.unit})</span>
                              <span className="text-rose-400">{formatRupiah(ci.refundSubtotal)}</span>
                            </div>
                          ))}
                          {c.cancelledShipping > 0 && (
                            <div className="flex justify-between text-slate-300">
                              <span className="font-sans">Potongan Ongkos Kirim</span>
                              <span className="text-rose-400">{formatRupiah(c.cancelledShipping)}</span>
                            </div>
                          )}
                        </div>
                        {c.refundAmount > 0 && (
                          <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
                            <div className="text-[11px] font-mono">
                              <span className="text-slate-300">Dana Refund Lunas: </span>
                              <strong className="text-amber-300">{formatRupiah(c.refundAmount)}</strong>
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-900 text-cyan-300 border border-slate-700 text-[10px]">
                                {c.settlement}
                              </span>
                            </div>
                            {c.settlement === 'Menunggu Refund' && (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateRefundSettlement(selectedPurchaseDetail, idx, 'Refund Tunai/Transfer')}
                                  className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-bold"
                                >
                                  Sudah Refund Cash/TF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateRefundSettlement(selectedPurchaseDetail, idx, 'Deposit Supplier')}
                                  className="px-2 py-1 rounded bg-cyan-700 hover:bg-cyan-600 text-white text-[10px] font-bold"
                                >
                                  Jadikan Deposit
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
};
