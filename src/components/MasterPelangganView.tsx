import React, { useState } from 'react';
import {
  Users,
  Search,
  Edit3,
  Trash2,
  X,
  Phone,
  MapPin,
  UserPlus,
  AlertTriangle,
  Receipt,
  UserX,
  RotateCcw,
} from 'lucide-react';
import { Customer, SaleTransaction } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api, isNoInternetError } from '../services/api';
import { NumericInput } from './NumericInput';

interface MasterPelangganViewProps {
  customers: Customer[];
  setCustomers: (c: Customer[]) => void;
  sales: SaleTransaction[];
}

export const MasterPelangganView: React.FC<MasterPelangganViewProps> = ({
  customers,
  setCustomers,
  sales,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleteMode, setDeleteMode] = useState<'deactivate' | 'permanent'>('deactivate');
  const [confirmDeleteChecked, setConfirmDeleteChecked] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<Customer>>({
    name: '',
    phone: '',
    address: '',
    debtBalance: 0,
  });

  const activeCount = customers.filter((c) => c.isActive !== false).length;
  const inactiveCount = customers.filter((c) => c.isActive === false).length;

  const filteredCustomers = customers.filter((c) => {
    const isActive = c.isActive !== false;
    if (statusFilter === 'active' && !isActive) return false;
    if (statusFilter === 'inactive' && isActive) return false;

    const q = searchTerm.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
    );
  });

  const handleOpenAdd = () => {
    setFeedbackError(null);
    setFormData({ name: '', phone: '', address: '', debtBalance: 0 });
    setEditingCustomer(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (c: Customer) => {
    setFeedbackError(null);
    setFormData({ ...c });
    setEditingCustomer(c);
    setIsAddModalOpen(true);
  };

  const getCustomerDebtInfo = (c: Customer) => {
    const debtBalance = Number(c.debtBalance) || 0;
    const hasDebtBalance = debtBalance > 0;
    const normalizedName = c.name.trim().toLowerCase();
    const unpaidSales = sales.filter((s) => {
      if (s.paymentStatus !== 'Piutang') return false;
      if (s.customerId) return s.customerId === c.id;
      return s.customerName.trim().toLowerCase() === normalizedName;
    });
    const unpaidSalesTotal = unpaidSales.reduce(
      (sum, s) => sum + Math.max(0, (Number(s.total) || 0) - (Number(s.paidAmount) || 0)),
      0
    );

    return {
      debtBalance,
      hasDebtBalance,
      unpaidSales,
      unpaidSalesTotal,
    };
  };

  const deleteTargetDebtInfo = deleteTarget ? getCustomerDebtInfo(deleteTarget) : null;
  const isTargetAlreadyInactive = deleteTarget ? deleteTarget.isActive === false : false;

  const handleOpenDelete = (c: Customer) => {
    setFeedbackError(null);
    setConfirmDeleteChecked(false);
    setDeleteMode(c.isActive === false ? 'permanent' : 'deactivate');
    setDeleteTarget(c);
  };

  const handleCloseDelete = () => {
    if (isDeleting) return;
    setConfirmDeleteChecked(false);
    setDeleteTarget(null);
  };

  const handleSelectDeleteMode = (mode: 'deactivate' | 'permanent') => {
    if (isDeleting) return;
    if (mode === 'deactivate' && isTargetAlreadyInactive) return;
    setDeleteMode(mode);
    setConfirmDeleteChecked(false);
  };

  const handleConfirmRemoval = async () => {
    if (!deleteTarget || !confirmDeleteChecked) return;
    if (getCustomerDebtInfo(deleteTarget).hasDebtBalance) return;

    setIsDeleting(true);
    setFeedbackError(null);
    try {
      if (deleteMode === 'deactivate') {
        await api.setCustomerStatus(deleteTarget.id, false);
        const updated = customers.map((c) =>
          c.id === deleteTarget.id ? { ...c, isActive: false } : c
        );
        setCustomers(updated);
      } else {
        await api.deleteCustomer(deleteTarget.id);
        const updated = customers.filter((c) => c.id !== deleteTarget.id);
        setCustomers(updated);
      }
      notifyDataChanged();
      setConfirmDeleteChecked(false);
      setDeleteTarget(null);
    } catch (err: any) {
      if (isNoInternetError(err)) {
        setConfirmDeleteChecked(false);
        setDeleteTarget(null);
        return;
      }
      console.error('MySQL customer removal error:', err);
      setFeedbackError(
        err?.message ||
          (deleteMode === 'deactivate'
            ? 'Gagal menonaktifkan pelanggan di database MySQL.'
            : 'Gagal menghapus pelanggan dari database MySQL.')
      );
      setConfirmDeleteChecked(false);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleReactivateCustomer = async (c: Customer) => {
    setReactivatingId(c.id);
    setFeedbackError(null);
    try {
      await api.setCustomerStatus(c.id, true);
      const updated = customers.map((item) =>
        item.id === c.id ? { ...item, isActive: true } : item
      );
      setCustomers(updated);
      notifyDataChanged();
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      console.error('MySQL reactivate customer error:', err);
      setFeedbackError(err?.message || 'Gagal mengaktifkan kembali pelanggan di database MySQL.');
    } finally {
      setReactivatingId(null);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    setFeedbackError(null);

    if (editingCustomer) {
      const updatedCust: Customer = {
        ...editingCustomer,
        ...formData,
        debtBalance: Number(formData.debtBalance) || 0,
        isActive: editingCustomer.isActive !== false,
      } as Customer;

      try {
        await api.saveCustomer(updatedCust);
        const updated = customers.map((c) => (c.id === editingCustomer.id ? updatedCust : c));
        setCustomers(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
      } catch (err: any) {
        if (isNoInternetError(err)) return;
        console.error('MySQL update customer error:', err);
        setFeedbackError(
          `Gagal memperbarui pelanggan di database MySQL: ${err?.message || 'Koneksi error'}`
        );
      }
    } else {
      const newCust: Customer = {
        id: `cust-${Date.now()}`,
        name: formData.name || '',
        phone: formData.phone || '-',
        address: formData.address || '-',
        debtBalance: Number(formData.debtBalance) || 0,
        isActive: true,
      };

      try {
        await api.createCustomer(newCust);
        const updated = [...customers, newCust];
        setCustomers(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
      } catch (err: any) {
        if (isNoInternetError(err)) return;
        console.error('MySQL insert customer error:', err);
        setFeedbackError(
          `Gagal menyimpan pelanggan ke database MySQL: ${err?.message || 'Koneksi error'}`
        );
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-cyan-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari Nama, No. HP, atau Alamat Pelanggan..."
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
          />
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-cyan-900/20 shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Tambah Pelanggan Baru</span>
        </button>
      </div>

      {feedbackError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{feedbackError}</span>
          <button
            type="button"
            onClick={() => setFeedbackError(null)}
            className="text-rose-300 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modern Black Table */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse"></span>
            Database Pelanggan ({filteredCustomers.length} Orang)
          </span>

          <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Semua ({customers.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Aktif ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('inactive')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                statusFilter === 'inactive'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Nonaktif ({inactiveCount})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                <th className="py-1.5 px-3.5">Nama Pelanggan</th>
                <th className="py-1.5 px-3.5">Kontak / WA</th>
                <th className="py-1.5 px-3.5">Alamat</th>
                <th className="py-1.5 px-3.5 text-right">Saldo Piutang</th>
                <th className="py-1.5 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-300 italic">
                    {statusFilter === 'inactive'
                      ? 'Tidak ada pelanggan berstatus nonaktif.'
                      : 'Belum ada data pelanggan.'}
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const isInactive = c.isActive === false;
                  return (
                    <tr
                      key={c.id}
                      className={`transition-colors hover:bg-slate-900/90 group ${
                        isInactive ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-1 px-3.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-semibold leading-tight transition-colors ${
                              isInactive
                                ? 'text-slate-400 line-through decoration-slate-600'
                                : 'text-slate-100 group-hover:text-cyan-400'
                            }`}
                          >
                            {c.name}
                          </span>
                          {isInactive && (
                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                              Nonaktif
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1 px-3.5 font-mono text-[11.5px] font-medium tabular-nums text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span>{c.phone}</span>
                        </div>
                      </td>
                      <td className="py-1 px-3.5 text-slate-300 max-w-[240px] truncate">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                          <span className="truncate">{c.address}</span>
                        </div>
                      </td>
                      <td className="py-1 px-3.5 text-right">
                        <div
                          className={`font-mono text-[12px] font-semibold tabular-nums leading-tight ${
                            c.debtBalance > 0 ? 'text-amber-400' : 'text-slate-300'
                          }`}
                        >
                          {formatRupiah(c.debtBalance)}
                        </div>
                      </td>
                      <td className="py-1 px-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isInactive && (
                            <button
                              type="button"
                              disabled={reactivatingId === c.id}
                              onClick={() => handleReactivateCustomer(c)}
                              title="Aktifkan Kembali Pelanggan"
                              className="p-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white border border-emerald-500 rounded-lg transition-all shadow-xs cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(c)}
                            title="Edit Pelanggan"
                            className="p-1.5 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 rounded-lg transition-all shadow-xs cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDelete(c)}
                            title={isInactive ? 'Hapus Permanen Pelanggan' : 'Hapus / Nonaktifkan Pelanggan'}
                            className="p-1.5 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-lg transition-all shadow-xs cursor-pointer"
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

      {/* Modal Add / Edit Customer */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-6 border border-slate-700 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-400" />
                {editingCustomer ? 'Edit Data Pelanggan' : 'Tambah Pelanggan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-bold mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-cyan-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">No. WhatsApp / HP</label>
                <input
                  type="text"
                  value={formData.phone || ''}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-cyan-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Alamat Pengiriman</label>
                <textarea
                  rows={3}
                  value={formData.address || ''}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-cyan-500"
                />
              </div>

              {editingCustomer && (
                <div>
                  <label className="block text-slate-400 font-bold mb-1">
                    Saldo Piutang (Koreksi)
                  </label>
                  <NumericInput
                    min={0}
                    placeholder="0"
                    value={formData.debtBalance ?? ''}
                    onValueChange={(v) =>
                      setFormData({ ...formData, debtBalance: v === '' ? undefined : v })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 font-mono text-amber-400 font-bold"
                  />
                </div>
              )}

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black cursor-pointer"
                >
                  Simpan Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi / Blokir Hapus Pelanggan */}
      {deleteTarget && deleteTargetDebtInfo && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          {deleteTargetDebtInfo.hasDebtBalance ? (
            <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-5 border border-amber-600/60 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-amber-300">
                      Pelanggan Tidak Bisa diHapus
                    </h3>
                    <p className="text-[11px] text-slate-400">{deleteTarget.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseDelete}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">
                Pelanggan ini masih memiliki saldo piutang yang belum dilunasi, sehingga tidak dapat dihapus maupun dinonaktifkan demi menjaga keakuratan pembukuan piutang.
              </p>

              <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Saldo Piutang Tercatat</span>
                  <span className="font-mono font-bold tabular-nums text-amber-400">
                    {formatRupiah(deleteTargetDebtInfo.debtBalance)}
                  </span>
                </div>

                {deleteTargetDebtInfo.unpaidSales.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-400 flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Nota Piutang Aktif</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums text-rose-400">
                        {deleteTargetDebtInfo.unpaidSales.length} Nota ·{' '}
                        {formatRupiah(deleteTargetDebtInfo.unpaidSalesTotal)}
                      </span>
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto custom-scrollbar pr-1">
                      {deleteTargetDebtInfo.unpaidSales.slice(0, 5).map((sale) => {
                        const remaining = Math.max(
                          0,
                          (Number(sale.total) || 0) - (Number(sale.paidAmount) || 0)
                        );
                        return (
                          <div
                            key={sale.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-slate-300 bg-slate-900/80 px-2.5 py-1.5 rounded-lg"
                          >
                            <span className="font-mono truncate">
                              {sale.invoiceNo}
                              {sale.dueDate ? ` · Tempo ${sale.dueDate}` : ''}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-amber-300 shrink-0">
                              {formatRupiah(remaining)}
                            </span>
                          </div>
                        );
                      })}
                      {deleteTargetDebtInfo.unpaidSales.length > 5 && (
                        <p className="text-[11px] text-slate-400 italic px-1">
                          +{deleteTargetDebtInfo.unpaidSales.length - 5} nota piutang lainnya
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Keterangan: Harap lunasi saldo piutang pelanggan hingga bernilai{' '}
                <span className="text-slate-200 font-semibold">Rp 0</span> terlebih dahulu melalui menu{' '}
                <span className="text-slate-200 font-semibold">Penjualan &amp; Kasir</span> atau koreksi saldo sebelum menghapus / menonaktifkan pelanggan ini.
              </p>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleCloseDelete}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Mengerti, Tutup
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-5 border border-slate-700 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-2 rounded-xl border ${
                      deleteMode === 'permanent'
                        ? 'bg-red-600/20 border-red-500/40 text-red-400'
                        : 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                    }`}
                  >
                    {deleteMode === 'permanent' ? (
                      <Trash2 className="w-4 h-4" />
                    ) : (
                      <UserX className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-white">
                      Pilih Tindakan Penghapusan
                    </h3>
                    <p className="text-[11px] text-slate-400">{deleteTarget.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleCloseDelete}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2 Opsi Penghapusan */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={isDeleting || isTargetAlreadyInactive}
                  onClick={() => handleSelectDeleteMode('deactivate')}
                  className={`w-full text-left p-3 rounded-xl border transition-all ${
                    isTargetAlreadyInactive
                      ? 'bg-slate-950/50 border-slate-800 opacity-50 cursor-not-allowed'
                      : deleteMode === 'deactivate'
                      ? 'bg-amber-950/40 border-amber-500/80 ring-1 ring-amber-500/40 cursor-pointer'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-600 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        deleteMode === 'deactivate' && !isTargetAlreadyInactive
                          ? 'border-amber-400'
                          : 'border-slate-600'
                      }`}
                    >
                      {deleteMode === 'deactivate' && !isTargetAlreadyInactive && (
                        <span className="w-2 h-2 rounded-full bg-amber-400" />
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-100">Nonaktifkan Saja</span>
                        {isTargetAlreadyInactive && (
                          <span className="text-[10px] font-semibold text-amber-400">
                            (Sudah Nonaktif)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Pelanggan disembunyikan dari kasir POS, namun data &amp; arsip riwayat transaksi tetap tersimpan di MySQL dan dapat diaktifkan kembali kapan saja.
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleSelectDeleteMode('permanent')}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                    deleteMode === 'permanent'
                      ? 'bg-rose-950/40 border-rose-500/80 ring-1 ring-rose-500/40'
                      : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        deleteMode === 'permanent' ? 'border-rose-400' : 'border-slate-600'
                      }`}
                    >
                      {deleteMode === 'permanent' && (
                        <span className="w-2 h-2 rounded-full bg-rose-400" />
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-rose-200 block">Hapus Permanen</span>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Data pelanggan dihapus permanen dari tabel database MySQL. Tindakan ini tidak dapat dibatalkan.
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              {/* Checkbox Konfirmasi */}
              <label
                htmlFor="confirm-delete-customer"
                className={`flex items-center gap-2.5 p-3 rounded-xl bg-slate-950/90 border transition-colors cursor-pointer select-none ${
                  deleteMode === 'permanent'
                    ? 'border-slate-700/80 hover:border-rose-500/60'
                    : 'border-slate-700/80 hover:border-amber-500/60'
                }`}
              >
                <input
                  id="confirm-delete-customer"
                  type="checkbox"
                  checked={confirmDeleteChecked}
                  disabled={isDeleting}
                  onChange={(e) => setConfirmDeleteChecked(e.target.checked)}
                  className={`w-4 h-4 rounded cursor-pointer shrink-0 ${
                    deleteMode === 'permanent' ? 'accent-red-600' : 'accent-amber-500'
                  }`}
                />
                <span className="text-xs font-bold text-slate-100">
                  {deleteMode === 'permanent'
                    ? 'Hapus Data Pelanggan'
                    : 'Nonaktifkan Data Pelanggan'}
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleCloseDelete}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting || !confirmDeleteChecked}
                  onClick={handleConfirmRemoval}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    deleteMode === 'permanent'
                      ? 'bg-red-600 hover:bg-red-500 disabled:bg-red-900/50 disabled:text-slate-400'
                      : 'bg-amber-600 hover:bg-amber-500 disabled:bg-amber-900/50 disabled:text-slate-400'
                  }`}
                >
                  {isDeleting
                    ? deleteMode === 'permanent'
                      ? 'Menghapus...'
                      : 'Menonaktifkan...'
                    : deleteMode === 'permanent'
                    ? 'Ya, Hapus Pelanggan'
                    : 'Ya, Nonaktifkan Pelanggan'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

