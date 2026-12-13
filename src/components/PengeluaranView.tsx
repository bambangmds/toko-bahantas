import React, { useState, useEffect } from 'react';
import { 
  Wallet, 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  X, 
  Calendar,
  Banknote,
  AlertTriangle,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import { OperationalExpense, MasterOptionItem } from '../types';
import { notifyDataChanged, formatRupiah } from '../services/storage';
import { api, isNoInternetError } from '../services/api';
import { NumericInput } from './NumericInput';

const formatDateDDMMYYYY = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = cleanDate.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  }
  return dateStr;
};

interface PengeluaranViewProps {
  expenses: OperationalExpense[];
  setExpenses: (e: OperationalExpense[]) => void;
  expenseCategories: MasterOptionItem[];
}

export const PengeluaranView: React.FC<PengeluaranViewProps> = ({
  expenses,
  setExpenses,
  expenseCategories,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<OperationalExpense | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OperationalExpense | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const activeCategories = expenseCategories.filter(c => c.isActive).map(c => c.name);
  const defaultCategory = activeCategories[0] || '';

  // Form State
  const [formData, setFormData] = useState<Partial<OperationalExpense>>({
    date: new Date().toISOString().split('T')[0],
    category: defaultCategory,
    amount: 0,
    description: ''
  });

  useEffect(() => {
    if (!formData.category && defaultCategory) {
      setFormData(prev => ({ ...prev, category: defaultCategory }));
    }
  }, [defaultCategory, formData.category]);

  const filteredExpenses = expenses.filter(e => 
    e.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.date.includes(searchTerm) ||
    formatDateDDMMYYYY(e.date).includes(searchTerm)
  );

  const handleOpenAdd = () => {
    setFormData({ 
      date: new Date().toISOString().split('T')[0], 
      category: defaultCategory, 
      amount: 0, 
      description: '' 
    });
    setEditingExpense(null);
    setModalError(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (e: OperationalExpense) => {
    setFormData({ ...e });
    setEditingExpense(e);
    setModalError(null);
    setIsAddModalOpen(true);
  };

  const handleRequestDelete = (exp: OperationalExpense) => {
    setFeedbackBanner(null);
    setDeleteTarget(exp);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedbackBanner(null);
    try {
      await api.deleteExpense(deleteTarget.id);
      const updated = expenses.filter(e => e.id !== deleteTarget.id);
      setExpenses(updated);
      notifyDataChanged();
      setFeedbackBanner({
        type: 'success',
        message: `Catatan biaya "${deleteTarget.description || deleteTarget.category}" (${formatRupiah(deleteTarget.amount)}) berhasil dihapus.`,
      });
      setDeleteTarget(null);
    } catch (err: any) {
      if (isNoInternetError(err)) return;
      console.error('MySQL delete expense error:', err);
      setFeedbackBanner({
        type: 'error',
        message: `Gagal menghapus pengeluaran dari database MySQL: ${err?.message || 'Koneksi error'}`,
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!formData.amount || Number(formData.amount) <= 0) {
      setModalError('Mohon masukkan nominal biaya yang valid (lebih dari 0).');
      return;
    }
    if (!formData.description?.trim()) {
      setModalError('Mohon isi keterangan / detail pengeluaran.');
      return;
    }

    setIsSaving(true);
    if (editingExpense) {
      const updatedExp: OperationalExpense = {
        ...editingExpense,
        ...formData,
        amount: Number(formData.amount) || 0,
        updatedAt: new Date().toISOString()
      } as OperationalExpense;

      try {
        await api.saveExpense(updatedExp);
        const updated = expenses.map(e => e.id === editingExpense.id ? updatedExp : e);
        setExpenses(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
        setFeedbackBanner({
          type: 'success',
          message: `Catatan biaya "${updatedExp.description}" berhasil diperbarui.`,
        });
      } catch (err: any) {
        if (isNoInternetError(err)) return;
        console.error('MySQL update expense error:', err);
        setModalError(`Gagal memperbarui pengeluaran di database MySQL: ${err?.message || 'Koneksi error'}`);
      } finally {
        setIsSaving(false);
      }
    } else {
      const newExp: OperationalExpense = {
        id: `exp-${Date.now()}`,
        date: formData.date || new Date().toISOString().split('T')[0],
        category: (formData.category || defaultCategory) as OperationalExpense['category'],
        amount: Number(formData.amount),
        description: formData.description.trim(),
        createdAt: new Date().toISOString()
      };

      try {
        await api.createExpense(newExp);
        const updated = [newExp, ...expenses];
        setExpenses(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
        setFeedbackBanner({
          type: 'success',
          message: `Catatan biaya "${newExp.description}" (${formatRupiah(newExp.amount)}) berhasil disimpan.`,
        });
      } catch (err: any) {
        if (isNoInternetError(err)) return;
        console.error('MySQL insert expense error:', err);
        setModalError(`Gagal menyimpan pengeluaran ke database MySQL: ${err?.message || 'Koneksi error'}`);
      } finally {
        setIsSaving(false);
      }
    }
  };

  const totalFiltered = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="space-y-6">
      
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-rose-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari biaya, kategori, atau tanggal..."
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
          />
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-4 py-2.5 bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-rose-900/20 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Input Biaya Baru</span>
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

      {/* Summary Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/90 to-slate-900 border border-indigo-700/60 shadow-lg flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-400/30 shadow-inner">
            <Banknote className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-indigo-300 font-bold uppercase tracking-wider">Total Biaya Operasional (Filter)</p>
            <p className="text-xl font-semibold text-amber-300 font-mono tabular-nums mt-0.5">{formatRupiah(totalFiltered)}</p>
          </div>
        </div>
        <div className="hidden sm:block text-right">
          <p className="text-[11px] text-slate-400 font-medium">Jumlah Catatan</p>
          <p className="text-sm font-semibold text-slate-100 font-mono tabular-nums">{filteredExpenses.length} Transaksi</p>
        </div>
      </div>

      {/* Modern Black Table */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
            Catatan Pengeluaran Kas Toko
          </span>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                <th className="py-1 px-3">Tanggal</th>
                <th className="py-1 px-3">Kategori Biaya</th>
                <th className="py-1 px-3">Keterangan / Detail</th>
                <th className="py-1 px-3 text-right">Nominal</th>
                <th className="py-1 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-300 italic">
                    Belum ada catatan pengeluaran.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="transition-colors hover:bg-slate-900/90 group">
                    <td className="py-1.5 px-3 font-mono text-xs font-medium tabular-nums text-slate-300 whitespace-nowrap leading-tight">
                      {formatDateDDMMYYYY(exp.date)}
                    </td>
                    <td className="py-1.5 px-3 whitespace-nowrap">
                      <span className="inline-block px-2.5 py-1 bg-rose-950/40 text-rose-300 border border-rose-800/60 rounded-md text-xs font-semibold leading-tight">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-0.5 px-3 text-slate-200 font-medium leading-tight">
                      {exp.description}
                    </td>
                    <td className="py-0.5 px-3 text-right whitespace-nowrap">
                      <div className="font-mono text-[12px] font-semibold tabular-nums text-rose-400 leading-tight">
                        {formatRupiah(exp.amount)}
                      </div>
                    </td>
                    <td className="py-0.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(exp)}
                          title="Edit Biaya"
                          className="p-1 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 rounded-md transition-all shadow-xs"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestDelete(exp)}
                          title="Hapus Biaya"
                          className="p-1 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-md transition-all shadow-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit Expense */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-6 border border-slate-700 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Wallet className="w-5 h-5 text-rose-400" />
                {editingExpense ? 'Edit Catatan Biaya' : 'Input Biaya Operasional'}
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} noValidate className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Tanggal</label>
                  <div className="relative">
                    <div className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl font-mono text-slate-100 flex items-center justify-between gap-2 pointer-events-none">
                      <span>{formatDateDDMMYYYY(formData.date)}</span>
                      <Calendar className="w-4 h-4 text-rose-400 shrink-0" />
                    </div>
                    <input
                      type="date"
                      required
                      value={formData.date || ''}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      onClick={(e) => {
                        try {
                          (e.currentTarget as HTMLInputElement).showPicker?.();
                        } catch {
                          // Fallback for browsers without showPicker
                        }
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label="Pilih Tanggal"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Kategori</label>
                  <select
                    value={formData.category || defaultCategory}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as OperationalExpense['category'] })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-rose-500"
                  >
                    {Array.from(new Set([...activeCategories, ...(formData.category ? [formData.category] : [])])).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Nominal Biaya (Rp) *</label>
                <NumericInput
                  required
                  min={0}
                  placeholder="0"
                  value={formData.amount ?? ''}
                  onValueChange={(v) => setFormData({ ...formData, amount: v === '' ? undefined : v })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-rose-500 font-mono text-rose-400 font-black text-base"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Keterangan / Detail *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="misal: Pembayaran listrik bulan November, Bensin Truk Engkel..."
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-rose-500"
                />
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 font-bold disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2"
                >
                  {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Catatan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Biaya Operasional */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-6 border border-slate-700 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-sm text-white">Hapus Catatan Pengeluaran?</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tindakan ini akan menghapus catatan biaya operasional dari database MySQL dan otomatis memengaruhi perhitungan Laporan Laba Rugi.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Tanggal</span>
                <span className="font-mono font-semibold text-slate-200">{formatDateDDMMYYYY(deleteTarget.date)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Kategori</span>
                <span className="font-semibold text-rose-300">{deleteTarget.category}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Keterangan</span>
                <span className="font-medium text-slate-100 text-right">{deleteTarget.description}</span>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-800">
                <span className="text-slate-400 font-bold">Nominal</span>
                <span className="font-mono font-extrabold text-rose-400">{formatRupiah(deleteTarget.amount)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-bold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ya, Hapus Biaya</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
