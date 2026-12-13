import React, { useState, useEffect } from 'react';
import {
  Store,
  Save,
  CheckCircle2,
  Tags,
  Ruler,
  Wallet,
  Plus,
  Edit3,
  Trash2,
  X,
  AlertCircle,
  Loader2,
  Power,
  Search,
  Database,
} from 'lucide-react';
import { StoreSettings, MasterOptionItem, AuthUser } from '../types';
import { api } from '../services/api';
import { notifyDataChanged } from '../services/storage';
import { NumericInput } from './NumericInput';
import { DatabaseToolsSection } from './DatabaseToolsSection';

interface PengaturanViewProps {
  storeSettings: StoreSettings | null;
  setStoreSettings: (s: StoreSettings) => void;
  productCategories: MasterOptionItem[];
  setProductCategories: (items: MasterOptionItem[]) => void;
  productUnits: MasterOptionItem[];
  setProductUnits: (items: MasterOptionItem[]) => void;
  expenseCategories: MasterOptionItem[];
  setExpenseCategories: (items: MasterOptionItem[]) => void;
  currentUser: AuthUser | null;
  onDataRestored: () => Promise<boolean>;
}

const EMPTY_SETTINGS: StoreSettings = {
  id: 'default',
  storeName: '',
  shortName: '',
  tagline: '',
  sidebarSubtitle: '',
  address: '',
  phone: '',
  defaultInvoiceNotes: '',
  invoiceFooter: '',
  cashierSignatureName: '',
};

interface MasterCrudSectionProps {
  title: string;
  tableName: string;
  itemLabel: string;
  usageLabel: string;
  placeholder: string;
  accentColor: 'cyan' | 'amber' | 'rose';
  icon: React.ComponentType<{ className?: string }>;
  items: MasterOptionItem[];
  setItems: (items: MasterOptionItem[]) => void;
  onCreate: (payload: Partial<MasterOptionItem>) => Promise<MasterOptionItem>;
  onUpdate: (item: MasterOptionItem) => Promise<MasterOptionItem>;
  onDelete: (id: string) => Promise<void>;
}

const MasterCrudSection: React.FC<MasterCrudSectionProps> = ({
  title,
  tableName,
  itemLabel,
  usageLabel,
  placeholder,
  accentColor,
  icon: Icon,
  items,
  setItems,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterOptionItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formOrder, setFormOrder] = useState<number | ''>(1);
  const [formActive, setFormActive] = useState(true);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MasterOptionItem | null>(null);
  const [isDeletingModal, setIsDeletingModal] = useState(false);

  const colorTheme = {
    cyan: {
      border: 'border-cyan-500/35',
      iconBox: 'bg-cyan-950/80 text-cyan-300 border-cyan-500/40',
      button: 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 shadow-cyan-900/30',
      badge: 'bg-cyan-950/70 text-cyan-300 border-cyan-500/40',
      ring: 'focus:ring-cyan-400',
    },
    amber: {
      border: 'border-amber-500/35',
      iconBox: 'bg-amber-950/80 text-amber-300 border-amber-500/40',
      button: 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 shadow-amber-900/30',
      badge: 'bg-amber-950/70 text-amber-300 border-amber-500/40',
      ring: 'focus:ring-amber-400',
    },
    rose: {
      border: 'border-rose-500/35',
      iconBox: 'bg-rose-950/80 text-rose-300 border-rose-500/40',
      button: 'bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 shadow-rose-900/30',
      badge: 'bg-rose-950/70 text-rose-300 border-rose-500/40',
      ring: 'focus:ring-rose-400',
    },
  }[accentColor];

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && item.isActive) ||
      (statusFilter === 'inactive' && !item.isActive);
    return matchesSearch && matchesStatus;
  });

  const nextSortOrder =
    items.length > 0 ? Math.max(...items.map((i) => i.sortOrder || 0)) + 1 : 1;

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormName('');
    setFormOrder(nextSortOrder);
    setFormActive(true);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: MasterOptionItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormOrder(item.sortOrder);
    setFormActive(item.isActive);
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = formName.trim();
    if (!trimmed) {
      setModalError(`Nama ${itemLabel} wajib diisi.`);
      return;
    }

    setIsSavingModal(true);
    setModalError(null);
    setActionError(null);
    try {
      if (editingItem) {
        const updated = await onUpdate({
          ...editingItem,
          name: trimmed,
          sortOrder: Number(formOrder) || editingItem.sortOrder || 1,
          isActive: formActive,
        });
        const next = items
          .map((it) => (it.id === editingItem.id ? updated : it))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setItems(next);
      } else {
        const created = await onCreate({
          name: trimmed,
          sortOrder: Number(formOrder) || nextSortOrder,
          isActive: formActive,
        });
        const next = [...items, created].sort(
          (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
        );
        setItems(next);
      }
      setIsModalOpen(false);
      notifyDataChanged();
    } catch (err: any) {
      setModalError(err?.message || `Gagal menyimpan ${itemLabel} ke MySQL.`);
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleToggleActive = async (item: MasterOptionItem) => {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      const updated = await onUpdate({ ...item, isActive: !item.isActive });
      setItems(items.map((it) => (it.id === item.id ? updated : it)));
      notifyDataChanged();
    } catch (err: any) {
      setActionError(err?.message || `Gagal mengubah status ${itemLabel}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDelete = (item: MasterOptionItem) => {
    if (busyId || isDeletingModal) return;
    setActionError(null);
    setActionSuccess(null);
    setDeleteTarget(item);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeletingModal) return;
    setIsDeletingModal(true);
    setBusyId(deleteTarget.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await onDelete(deleteTarget.id);
      setItems(items.filter((it) => it.id !== deleteTarget.id));
      notifyDataChanged();
      setActionSuccess(`${itemLabel} "${deleteTarget.name}" berhasil dihapus dari tabel ${tableName}.`);
      setDeleteTarget(null);
    } catch (err: any) {
      setActionError(err?.message || `Gagal menghapus ${itemLabel} dari MySQL.`);
      setDeleteTarget(null);
    } finally {
      setIsDeletingModal(false);
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={`Cari nama ${itemLabel}...`}
              className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 font-semibold"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold self-start">
            {[
              { id: 'all', label: `Semua (${items.length})` },
              { id: 'active', label: `Aktif (${items.filter((i) => i.isActive).length})` },
              { id: 'inactive', label: `Nonaktif (${items.filter((i) => !i.isActive).length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-2 shadow-md transition-all shrink-0 ${colorTheme.button}`}
        >
          <Plus className="w-4 h-4" />
          <span>Tambah {itemLabel}</span>
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-950/75 border border-rose-500/45 text-rose-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="p-1 rounded-lg hover:bg-white/10 text-rose-300"
            title="Tutup"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3 rounded-xl bg-emerald-950/75 border border-emerald-500/45 text-emerald-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="p-1 rounded-lg hover:bg-white/10 text-emerald-300"
            title="Tutup"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Full CRUD Table */}
      <div className={`bg-slate-950 rounded-2xl border ${colorTheme.border} shadow-xl overflow-hidden`}>
        <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${colorTheme.iconBox}`}>
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wide">{title}</h3>
              <p className="text-[11px] text-slate-400 font-mono">Tabel MySQL: {tableName}</p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${colorTheme.badge}`}>
            Menampilkan {filteredItems.length} data
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800 text-[10.5px] uppercase tracking-wider font-mono">
                <th className="py-2 px-3 w-16 text-center">Urut</th>
                <th className="py-2 px-3">Nama {itemLabel}</th>
                <th className="py-2 px-3 text-center">Pemakaian</th>
                <th className="py-2 px-3 text-center">Status Dropdown</th>
                <th className="py-2 px-3 text-right w-40">Aksi CRUD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 italic">
                    Tidak ada data {itemLabel} yang sesuai.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isBusy = busyId === item.id;
                  const usage = item.usageCount ?? 0;

                  return (
                    <tr key={item.id} className="hover:bg-slate-900/70 transition-colors">
                      <td className="py-1.5 px-3 text-center font-mono font-bold text-slate-400 text-[11px]">
                        {item.sortOrder}
                      </td>
                      <td className="py-1.5 px-3">
                        <div className="flex items-center gap-2 leading-tight">
                          <span className={`font-bold ${item.isActive ? 'text-white' : 'text-slate-500 line-through'}`}>
                            {item.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">({item.id})</span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-mono font-bold border ${
                            usage > 0
                              ? 'bg-slate-900 text-amber-300 border-amber-500/30'
                              : 'bg-slate-900/60 text-slate-500 border-slate-800'
                          }`}
                        >
                          {usage} {usageLabel}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(item)}
                          disabled={isBusy}
                          title="Klik untuk mengaktifkan / menonaktifkan"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border transition-colors ${
                            item.isActive
                              ? 'bg-emerald-950/70 border-emerald-600/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
                        </button>
                      </td>
                      <td className="py-1.5 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white border border-blue-500/60 text-[11px] font-bold flex items-center gap-1 shadow-xs transition-colors disabled:opacity-50"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDelete(item)}
                            disabled={isBusy}
                            title={
                              usage > 0
                                ? `Masih dipakai oleh ${usage} ${usageLabel}`
                                : `Hapus ${itemLabel}`
                            }
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white border border-red-500/60 text-[11px] font-bold flex items-center gap-1 shadow-xs transition-colors disabled:opacity-50"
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

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl border border-slate-700 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Icon className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-extrabold">
                  {editingItem ? `Edit ${itemLabel}` : `Tambah ${itemLabel} Baru`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveModal} noValidate className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  Nama {itemLabel} *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={placeholder}
                  className={`w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-semibold focus:outline-none focus:ring-2 ${colorTheme.ring}`}
                />
                {editingItem && (editingItem.usageCount ?? 0) > 0 && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Mengubah nama akan otomatis memperbarui {editingItem.usageCount} {usageLabel} terkait di MySQL.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">Urutan Tampil</label>
                  <NumericInput
                    min={1}
                    value={formOrder}
                    onValueChange={setFormOrder}
                    className={`w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono font-bold focus:outline-none focus:ring-2 ${colorTheme.ring}`}
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">Status</label>
                  <button
                    type="button"
                    onClick={() => setFormActive(!formActive)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-bold flex items-center justify-center gap-2 transition-colors ${
                      formActive
                        ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950 border-slate-700 text-slate-400'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{formActive ? 'Aktif' : 'Nonaktif'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingModal}
                  className={`px-4 py-2 rounded-xl text-white font-extrabold flex items-center gap-1.5 shadow-md disabled:opacity-60 ${colorTheme.button}`}
                >
                  {isSavingModal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{isSavingModal ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : `Simpan ${itemLabel}`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl border border-slate-700 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-950/90 border border-rose-500/40 text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-white">Hapus {itemLabel}?</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Yakin ingin menghapus <span className="font-bold text-amber-300">"{deleteTarget.name}"</span> secara permanen dari tabel MySQL <span className="font-mono text-slate-200">({tableName})</span>?
                </p>
                {(deleteTarget.usageCount ?? 0) > 0 && (
                  <p className="text-[11px] text-amber-300 bg-amber-950/60 border border-amber-500/40 rounded-lg px-2.5 py-1.5 mt-1.5">
                    Perhatian: Data ini masih dipakai oleh {deleteTarget.usageCount} {usageLabel}. Jika masih terpakai, MySQL akan menolak penghapusan dan menyarankan untuk menonaktifkannya saja.
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800 text-xs">
              <button
                type="button"
                disabled={isDeletingModal}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingModal}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-extrabold flex items-center gap-1.5 shadow-md"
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

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  storeSettings,
  setStoreSettings,
  productCategories,
  setProductCategories,
  productUnits,
  setProductUnits,
  expenseCategories,
  setExpenseCategories,
  currentUser,
  onDataRestored,
}) => {
  const [subTab, setSubTab] = useState<'store' | 'categories' | 'units' | 'expenses' | 'database'>('store');
  const [form, setForm] = useState<StoreSettings>(storeSettings || EMPTY_SETTINGS);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (storeSettings) {
      setForm(storeSettings);
    }
  }, [storeSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.storeName.trim()) {
      setSaveError('Nama toko wajib diisi.');
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      const saved = await api.saveStoreSettings(form);
      setStoreSettings(saved);
      setForm(saved);
      setSaveSuccess(true);
      notifyDataChanged();
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal menyimpan pengaturan toko ke MySQL');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Navigation Across 4 Tables */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-950 p-4 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Store className="w-4 h-4 text-amber-400" />
            <span>Pengaturan Toko & CRUD Master Referensi MySQL</span>
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Kelola profil toko serta Tambah, Ubah, Nonaktifkan, atau Hapus data kategori barang, satuan, dan kategori pengeluaran.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-900 rounded-xl border border-slate-800 shrink-0">
          {[
            { id: 'store', label: 'Profil Toko', count: null },
            { id: 'categories', label: 'Kategori Barang', count: productCategories.length },
            { id: 'units', label: 'Satuan', count: productUnits.length },
            { id: 'expenses', label: 'Kategori Pengeluaran', count: expenseCategories.length },
            { id: 'database', label: 'Backup, Restore & Excel', count: null },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                subTab === tab.id
                  ? tab.id === 'database'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.id === 'database' && <Database className="w-3.5 h-3.5" />}
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                    subTab === tab.id
                      ? 'bg-amber-700/80 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'store' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl p-5 md:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-white">Identitas & Informasi Nota Toko (store_settings)</h3>
              <p className="text-[11px] text-slate-400">
                Perubahan otomatis diterapkan pada Header, Sidebar, Cetak Nota/PDF, WhatsApp, dan Ekspor Laporan.
              </p>
            </div>
            {saveSuccess && (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Tersimpan ke MySQL!
              </span>
            )}
          </div>

          {saveError && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Nama Lengkap Toko *</label>
              <input
                type="text"
                required
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                placeholder="TOKO BAHAN TAS"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Nama Singkat (Sidebar)</label>
              <input
                type="text"
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                placeholder="TOKO BAHAN TAS"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Subjudul Sidebar</label>
              <input
                type="text"
                value={form.sidebarSubtitle}
                onChange={(e) => setForm({ ...form, sidebarSubtitle: e.target.value })}
                placeholder="Bahan & Aksesoris Tas"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Nomor Telepon / WhatsApp</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="0821-3862-0915"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-amber-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-300 font-bold mb-1.5">Tagline / Deskripsi Usaha (Header Nota)</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="Pemasok Kain Cordura, Kulit Sintetis, Webbing, Resleting & Aksesoris Tas"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-300 font-bold mb-1.5">Alamat Lengkap Toko / Gudang</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Nama Penanda Tangan Nota (Kasir / Admin)</label>
              <input
                type="text"
                value={form.cashierSignatureName}
                onChange={(e) => setForm({ ...form, cashierSignatureName: e.target.value })}
                placeholder="Toko Bahan Tas"
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">Footer Nota Penjualan</label>
              <input
                type="text"
                value={form.invoiceFooter}
                onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
                placeholder="Terima kasih telah berbelanja..."
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-300 font-bold mb-1.5">Catatan Default Nota Pengiriman</label>
              <textarea
                rows={2}
                value={form.defaultInvoiceNotes}
                onChange={(e) => setForm({ ...form, defaultInvoiceNotes: e.target.value })}
                placeholder="Barang yang sudah dibeli tidak dapat ditukar kecuali ada perjanjian..."
                className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-800">
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}</span>
            </button>
          </div>
        </form>
      )}

      {subTab === 'categories' && (
        <MasterCrudSection
          title="Master Kategori Barang"
          tableName="product_categories"
          itemLabel="Kategori Barang"
          usageLabel="produk"
          placeholder="misal: Kain & Kanvas, Kulit Sintetis, Aksesoris Logam..."
          accentColor="cyan"
          icon={Tags}
          items={productCategories}
          setItems={setProductCategories}
          onCreate={api.createProductCategory}
          onUpdate={api.updateProductCategory}
          onDelete={api.deleteProductCategory}
        />
      )}

      {subTab === 'units' && (
        <MasterCrudSection
          title="Master Satuan Barang"
          tableName="product_units"
          itemLabel="Satuan"
          usageLabel="produk"
          placeholder="misal: Roll, Yard, Meter, Lusin, Pack..."
          accentColor="amber"
          icon={Ruler}
          items={productUnits}
          setItems={setProductUnits}
          onCreate={api.createProductUnit}
          onUpdate={api.updateProductUnit}
          onDelete={api.deleteProductUnit}
        />
      )}

      {subTab === 'expenses' && (
        <MasterCrudSection
          title="Master Kategori Pengeluaran"
          tableName="expense_categories"
          itemLabel="Kategori Pengeluaran"
          usageLabel="catatan"
          placeholder="misal: Pajak & Perizinan, Konsumsi Kru..."
          accentColor="rose"
          icon={Wallet}
          items={expenseCategories}
          setItems={setExpenseCategories}
          onCreate={api.createExpenseCategory}
          onUpdate={api.updateExpenseCategory}
          onDelete={api.deleteExpenseCategory}
        />
      )}

      {subTab === 'database' && (
        <DatabaseToolsSection
          currentUser={currentUser}
          onDataRestored={onDataRestored}
        />
      )}
    </div>
  );
};
