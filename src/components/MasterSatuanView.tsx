import React, { useState, useMemo } from 'react';
import {
  Ruler,
  Plus,
  Search,
  Edit3,
  Trash2,
  Power,
  X,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Layers,
  PackageCheck,
} from 'lucide-react';
import { MasterOptionItem, Product } from '../types';
import { api } from '../services/api';
import { notifyDataChanged } from '../services/storage';
import { NumericInput } from './NumericInput';

interface MasterSatuanViewProps {
  productUnits: MasterOptionItem[];
  setProductUnits: (items: MasterOptionItem[]) => void;
  products: Product[];
  setProducts: (items: Product[]) => void;
}

export const MasterSatuanView: React.FC<MasterSatuanViewProps> = ({
  productUnits,
  setProductUnits,
  products,
  setProducts,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<MasterOptionItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formOrder, setFormOrder] = useState<number | ''>(1);
  const [formActive, setFormActive] = useState(true);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<MasterOptionItem | null>(null);
  const [isDeletingModal, setIsDeletingModal] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const unitUsageMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      if (p.unit) {
        map[p.unit] = (map[p.unit] || 0) + 1;
      }
    }
    return map;
  }, [products]);

  const sortedUnits = useMemo(() => {
    return [...productUnits].sort(
      (a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name)
    );
  }, [productUnits]);

  const activeCount = useMemo(
    () => sortedUnits.filter((u) => u.isActive).length,
    [sortedUnits]
  );
  const inactiveCount = sortedUnits.length - activeCount;
  const usedUnitsCount = useMemo(
    () =>
      sortedUnits.filter((u) => (unitUsageMap[u.name] ?? u.usageCount ?? 0) > 0).length,
    [sortedUnits, unitUsageMap]
  );

  const filteredUnits = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return sortedUnits.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && item.isActive) ||
        (statusFilter === 'inactive' && !item.isActive);
      return matchesSearch && matchesStatus;
    });
  }, [sortedUnits, searchTerm, statusFilter]);

  const nextSortOrder =
    sortedUnits.length > 0
      ? Math.max(...sortedUnits.map((u) => Number(u.sortOrder) || 0)) + 1
      : 1;

  const getUsageCount = (item: MasterOptionItem) =>
    unitUsageMap[item.name] ?? item.usageCount ?? 0;

  const handleOpenAdd = () => {
    setEditingUnit(null);
    setFormName('');
    setFormOrder(nextSortOrder);
    setFormActive(true);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: MasterOptionItem) => {
    setEditingUnit(item);
    setFormName(item.name);
    setFormOrder(item.sortOrder);
    setFormActive(item.isActive);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingModal) return;

    const trimmed = formName.trim();
    if (!trimmed) {
      setModalError('Nama satuan wajib diisi.');
      return;
    }
    if (trimmed.length > 50) {
      setModalError('Nama satuan maksimal 50 karakter.');
      return;
    }

    const duplicate = productUnits.find(
      (u) =>
        u.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        (!editingUnit || u.id !== editingUnit.id)
    );
    if (duplicate) {
      setModalError(`Satuan "${duplicate.name}" sudah terdaftar.`);
      return;
    }

    setIsSavingModal(true);
    setModalError(null);
    setFeedback(null);

    try {
      if (editingUnit) {
        const oldName = editingUnit.name;
        const updated = await api.updateProductUnit({
          ...editingUnit,
          name: trimmed,
          sortOrder:
            formOrder === '' ? editingUnit.sortOrder : Math.max(0, Math.round(Number(formOrder))),
          isActive: formActive,
        });

        setProductUnits(
          productUnits
            .map((it) => (it.id === editingUnit.id ? updated : it))
            .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        );

        if (oldName && oldName !== updated.name) {
          setProducts(
            products.map((p) => (p.unit === oldName ? { ...p, unit: updated.name } : p))
          );
        }

        setFeedback({
          type: 'success',
          text:
            oldName !== updated.name
              ? `Satuan "${oldName}" diperbarui menjadi "${updated.name}".`
              : `Satuan "${updated.name}" berhasil diperbarui.`,
        });
      } else {
        const created = await api.createProductUnit({
          name: trimmed,
          sortOrder:
            formOrder === '' ? nextSortOrder : Math.max(0, Math.round(Number(formOrder))),
          isActive: formActive,
        });
        setProductUnits(
          [...productUnits, created].sort(
            (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
          )
        );
        setFeedback({
          type: 'success',
          text: `Satuan baru "${created.name}" berhasil ditambahkan.`,
        });
      }

      setIsModalOpen(false);
      notifyDataChanged();
    } catch (err: any) {
      setModalError(err?.message || 'Gagal menyimpan data satuan ke MySQL.');
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleToggleActive = async (item: MasterOptionItem) => {
    if (busyId) return;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const updated = await api.updateProductUnit({ ...item, isActive: !item.isActive });
      setProductUnits(productUnits.map((it) => (it.id === item.id ? updated : it)));
      notifyDataChanged();
      setFeedback({
        type: 'success',
        text: `Satuan "${updated.name}" kini berstatus ${updated.isActive ? 'Aktif' : 'Nonaktif'}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal mengubah status satuan.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleNudgeSortOrder = async (item: MasterOptionItem, delta: -1 | 1) => {
    if (busyId) return;
    const nextOrder = Math.max(1, (Number(item.sortOrder) || 1) + delta);
    if (nextOrder === item.sortOrder) return;

    setBusyId(item.id);
    setFeedback(null);
    try {
      const updated = await api.updateProductUnit({ ...item, sortOrder: nextOrder });
      setProductUnits(
        productUnits
          .map((it) => (it.id === item.id ? updated : it))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      );
      notifyDataChanged();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal memperbarui urutan satuan.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeletingModal) return;
    setIsDeletingModal(true);
    setBusyId(deleteTarget.id);
    setFeedback(null);
    try {
      await api.deleteProductUnit(deleteTarget.id);
      setProductUnits(productUnits.filter((it) => it.id !== deleteTarget.id));
      notifyDataChanged();
      setFeedback({
        type: 'success',
        text: `Satuan "${deleteTarget.name}" berhasil dihapus.`,
      });
      setDeleteTarget(null);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal menghapus satuan dari MySQL.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeletingModal(false);
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-teal-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama satuan (misal: Roll, Yard, Meter)..."
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
          />
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="px-4 py-2.5 bg-gradient-to-r from-teal-500 to-cyan-600 hover:from-teal-400 hover:to-cyan-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-teal-900/30 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Satuan Baru</span>
        </button>
      </div>

      {/* Colorful Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 via-teal-950/75 to-slate-900 border border-teal-500/40 shadow-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
              Total Satuan
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-white">
              {sortedUnits.length}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-400/35 shrink-0">
            <Ruler className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 via-emerald-950/75 to-slate-900 border border-emerald-500/40 shadow-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Aktif di Dropdown
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-emerald-300">
              {activeCount}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/35 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 via-amber-950/70 to-slate-900 border border-amber-500/40 shadow-lg flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Dipakai Produk
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono tabular-nums text-amber-300">
              {usedUnitsCount}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-400/35 shrink-0">
            <PackageCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 shadow-md ${
            feedback.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-200'
              : 'bg-rose-950/90 border-rose-500/60 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modern Colorful Master Satuan Table */}
      <div className="bg-slate-950 rounded-2xl border border-teal-500/35 shadow-xl overflow-hidden">
        <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-teal-950/70 to-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-extrabold text-teal-200 uppercase tracking-wider flex items-center gap-2">
            <Ruler className="w-4 h-4 text-teal-400" />
            <span>Master Satuan Produk ({filteredUnits.length} Satuan)</span>
          </span>

          <div className="inline-flex items-center rounded-xl bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Semua ({sortedUnits.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-teal-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                <th className="py-2 px-3 text-center w-28">Urutan</th>
                <th className="py-2 px-4">Nama Satuan</th>
                <th className="py-2 px-4 text-right w-40">Pemakaian Produk</th>
                <th className="py-2 px-4 text-center w-36">Status Dropdown</th>
                <th className="py-2 px-4 text-right w-44">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950">
              {filteredUnits.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-4 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <p className="text-sm font-bold text-slate-200">
                        {sortedUnits.length === 0
                          ? 'Belum ada data satuan barang.'
                          : 'Tidak ada satuan yang cocok dengan pencarian.'}
                      </p>
                      <p className="text-xs text-slate-400">
                        {sortedUnits.length === 0
                          ? 'Tambahkan satuan seperti Roll, Yard, Meter, atau Pcs untuk digunakan di katalog bahan tas.'
                          : 'Coba ubah kata kunci pencarian atau pilih tab status Semua.'}
                      </p>
                      {sortedUnits.length === 0 && (
                        <button
                          type="button"
                          onClick={handleOpenAdd}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-600 hover:from-teal-400 hover:to-cyan-500 text-white text-xs font-extrabold transition-all whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Tambah Satuan Pertama</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUnits.map((item) => {
                  const isBusy = busyId === item.id;
                  const usage = getUsageCount(item);

                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-slate-900/90 group"
                    >
                      <td className="py-2 px-3 text-center">
                        <div className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-cyan-300">
                          <button
                            type="button"
                            disabled={isBusy || item.sortOrder <= 1}
                            onClick={() => handleNudgeSortOrder(item, -1)}
                            title="Naikkan urutan"
                            className="p-1 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center">{item.sortOrder}</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleNudgeSortOrder(item, 1)}
                            title="Turunkan urutan"
                            className="p-1 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      <td className="py-2 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="p-1.5 rounded-lg bg-teal-950/80 border border-teal-500/40 text-teal-300 shrink-0">
                            <Ruler className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span
                              className={`text-sm font-bold transition-colors ${
                                item.isActive
                                  ? 'text-slate-100 group-hover:text-teal-300'
                                  : 'text-slate-500 line-through decoration-slate-600'
                              }`}
                            >
                              {item.name}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {item.id}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-4 text-right font-mono tabular-nums">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                            usage > 0
                              ? 'bg-amber-950/75 text-amber-300 border-amber-500/45'
                              : 'bg-slate-900 text-slate-500 border-slate-800'
                          }`}
                        >
                          {usage} produk
                        </span>
                      </td>

                      <td className="py-2 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(item)}
                          disabled={isBusy}
                          title="Klik untuk mengaktifkan atau menonaktifkan satuan"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                            item.isActive
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/80'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
                        </button>
                      </td>

                      <td className="py-2 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            disabled={isBusy}
                            title="Edit Satuan"
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 text-[11px] font-bold flex items-center gap-1 shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            disabled={isBusy}
                            title={
                              usage > 0
                                ? `Masih dipakai oleh ${usage} produk`
                                : 'Hapus Satuan'
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white border border-red-500 text-[11px] font-bold flex items-center gap-1 shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Hapus</span>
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

      {/* Add / Edit Unit Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !isSavingModal && setIsModalOpen(false)}
        >
          <div
            className="bg-slate-900 text-slate-100 w-full max-w-md rounded-3xl border border-slate-700/80 shadow-[0_10px_50px_rgba(20,184,166,0.28)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gradient Modal Header */}
            <div className="bg-gradient-to-r from-teal-600 via-cyan-600 to-teal-700 p-5 text-white flex items-center justify-between shadow-md">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white/20 backdrop-blur-md border border-white/30 text-white">
                  <Ruler className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold tracking-wide">
                    {editingUnit ? 'Edit Satuan Barang' : 'Tambah Satuan Baru'}
                  </h3>
                  <p className="text-[11px] text-teal-50 font-medium mt-0.5">
                    Atur nama, urutan tampil, dan status dropdown produk
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSavingModal}
                onClick={() => setIsModalOpen(false)}
                aria-label="Tutup modal satuan"
                className="p-1.5 rounded-xl text-white/90 hover:text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} noValidate className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-950/85 border border-rose-500/50 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-teal-200 font-bold mb-1.5">
                  Nama Satuan *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={50}
                  value={formName}
                  onChange={(e) => {
                    setModalError(null);
                    setFormName(e.target.value);
                  }}
                  placeholder="misal: Roll, Yard, Meter, Kodi, Lusin, Pack..."
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-teal-500/45 rounded-xl text-white placeholder-slate-500 font-semibold focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
                {editingUnit && getUsageCount(editingUnit) > 0 && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Mengubah nama satuan akan otomatis memperbarui {getUsageCount(editingUnit)} produk terkait.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-cyan-200 font-bold mb-1.5">
                    Urutan Tampil
                  </label>
                  <NumericInput
                    min={1}
                    value={formOrder}
                    onValueChange={setFormOrder}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-cyan-500/45 rounded-xl text-amber-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-cyan-200 font-bold mb-1.5">
                    Status Dropdown
                  </label>
                  <button
                    type="button"
                    onClick={() => setFormActive(!formActive)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      formActive
                        ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950 border-slate-700 text-slate-400'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{formActive ? 'Aktif' : 'Nonaktif'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isSavingModal}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingModal}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-600 hover:from-teal-400 hover:to-cyan-500 text-white font-extrabold flex items-center gap-1.5 shadow-lg shadow-teal-900/40 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSavingModal ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {isSavingModal
                      ? 'Menyimpan...'
                      : editingUnit
                        ? 'Simpan Perubahan'
                        : 'Simpan Satuan'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isDeletingModal && setDeleteTarget(null)}
        >
          <div
            className="bg-slate-900 text-slate-100 w-full max-w-md rounded-2xl border border-slate-700 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-white">Hapus Satuan?</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Yakin ingin menghapus satuan{' '}
                  <span className="font-bold text-amber-300">
                    &ldquo;{deleteTarget.name}&rdquo;
                  </span>{' '}
                  secara permanen?
                </p>
                {getUsageCount(deleteTarget) > 0 && (
                  <p className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded-lg px-2.5 py-1.5 mt-1.5">
                    Satuan ini masih dipakai oleh {getUsageCount(deleteTarget)} produk. Ubah satuan produk terkait terlebih dahulu atau nonaktifkan saja.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800 text-xs">
              <button
                type="button"
                disabled={isDeletingModal}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingModal}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-extrabold flex items-center gap-1.5 shadow-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isDeletingModal ? (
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
    </div>
  );
};
