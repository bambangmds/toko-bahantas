import React, { useState } from 'react';
import { 
  Contact2, 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  X, 
  Phone, 
  MapPin,
  Building2,
  User
} from 'lucide-react';
import { Supplier } from '../types';
import { notifyDataChanged } from '../services/storage';
import { api } from '../services/api';

interface MasterSupplierViewProps {
  suppliers: Supplier[];
  setSuppliers: (s: Supplier[]) => void;
}

export const MasterSupplierView: React.FC<MasterSupplierViewProps> = ({
  suppliers,
  setSuppliers,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<Supplier>>({
    name: '',
    phone: '',
    address: '',
    contactPerson: '',
    notes: ''
  });

  const filteredSuppliers = suppliers.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.contactPerson.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.phone.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleOpenAdd = () => {
    setFeedbackError(null);
    setFormData({ name: '', phone: '', address: '', contactPerson: '', notes: '' });
    setEditingSupplier(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (s: Supplier) => {
    setFeedbackError(null);
    setFormData({ ...s });
    setEditingSupplier(s);
    setIsAddModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedbackError(null);
    try {
      await api.deleteSupplier(deleteTarget.id);
      const updated = suppliers.filter(s => s.id !== deleteTarget.id);
      setSuppliers(updated);
      notifyDataChanged();
      setDeleteTarget(null);
    } catch (err: any) {
      console.error('MySQL delete supplier error:', err);
      setFeedbackError(`Gagal menghapus supplier dari database MySQL: ${err?.message || 'Koneksi error'}`);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    setFeedbackError(null);

    if (editingSupplier) {
      const updatedSup: Supplier = {
        ...editingSupplier,
        ...formData
      } as Supplier;

      try {
        await api.saveSupplier(updatedSup);
        const updated = suppliers.map(s => s.id === editingSupplier.id ? updatedSup : s);
        setSuppliers(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
      } catch (err: any) {
        console.error('MySQL update supplier error:', err);
        setFeedbackError(`Gagal memperbarui supplier di database MySQL: ${err?.message || 'Koneksi error'}`);
      }
    } else {
      const newSup: Supplier = {
        id: `sup-${Date.now()}`,
        name: formData.name || '',
        phone: formData.phone || '-',
        address: formData.address || '-',
        contactPerson: formData.contactPerson || '-',
        notes: formData.notes || ''
      };

      try {
        await api.createSupplier(newSup);
        const updated = [...suppliers, newSup];
        setSuppliers(updated);
        notifyDataChanged();
        setIsAddModalOpen(false);
      } catch (err: any) {
        console.error('MySQL insert supplier error:', err);
        setFeedbackError(`Gagal menyimpan supplier ke database MySQL: ${err?.message || 'Koneksi error'}`);
      }
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari Nama Supplier atau Sales..."
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl bg-amber-950/90 border border-amber-500 text-amber-200 placeholder-amber-700/70 focus:outline-none focus:ring-2 focus:ring-amber-400 shadow-md font-bold"
          />
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-4 py-2.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all shadow-md shadow-amber-900/20 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Supplier Baru</span>
        </button>
      </div>

      {feedbackError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-950/80 border border-rose-700/70 text-rose-200 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{feedbackError}</span>
          <button
            type="button"
            onClick={() => setFeedbackError(null)}
            className="text-rose-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modern Black Table */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
            Daftar Supplier & Distributor ({filteredSuppliers.length} Mitra)
          </span>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-800/95 text-slate-200 text-[11px] font-bold uppercase tracking-wider border-b border-slate-700 shadow-xs">
                <th className="py-1.5 px-2.5">Nama Perusahaan</th>
                <th className="py-1.5 px-2.5">Sales / CP</th>
                <th className="py-1.5 px-2.5">Kontak</th>
                <th className="py-1.5 px-2.5">Alamat</th>
                <th className="py-1.5 px-2.5 text-right w-px whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950 text-xs">
              {filteredSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-300 italic">
                    Belum ada data supplier.
                  </td>
                </tr>
              ) : (
                filteredSuppliers.map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-slate-900/90 group">
                    <td className="py-1 px-2.5 leading-tight">
                      <div className="font-semibold text-slate-100 group-hover:text-amber-400 transition-colors flex items-center gap-1.5 leading-tight">
                        <Building2 className="w-3.5 h-3.5 text-amber-500/70 shrink-0" />
                        <span>{s.name}</span>
                      </div>
                    </td>
                    <td className="py-1 px-2.5 font-medium text-slate-300 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3 h-3 text-blue-400 shrink-0" />
                        <span>{s.contactPerson}</span>
                      </div>
                    </td>
                    <td className="py-1 px-2.5 font-mono text-[11.5px] font-medium tabular-nums text-slate-200 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>{s.phone}</span>
                      </div>
                    </td>
                    <td className="py-1 px-2.5 text-slate-300 max-w-[240px] truncate text-xs" title={s.address}>
                      {s.address}
                    </td>
                    <td className="py-1 px-2.5 text-right whitespace-nowrap w-px">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(s)}
                          title="Koreksi / Edit Supplier"
                          className="p-1 bg-blue-600 hover:bg-blue-500 text-white border border-blue-500 rounded-md transition-all shadow-xs hover:scale-105 active:scale-95"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          title="Hapus Supplier"
                          className="p-1 bg-red-600 hover:bg-red-500 text-white border border-red-500 rounded-md transition-all shadow-xs hover:scale-105 active:scale-95"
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

      {/* Modal Add / Edit Supplier */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-6 border border-slate-700 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Contact2 className="w-5 h-5 text-amber-400" />
                {editingSupplier ? 'Edit Data Supplier' : 'Tambah Supplier Baru'}
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSupplier} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-bold mb-1">Nama Perusahaan / Supplier *</label>
                <input
                  type="text"
                  required
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 font-bold text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Nama Sales / CP</label>
                  <input
                    type="text"
                    value={formData.contactPerson || ''}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">No. Telp / WA</label>
                  <input
                    type="text"
                    value={formData.phone || ''}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Alamat Kantor / Gudang</label>
                <textarea
                  rows={2}
                  value={formData.address || ''}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-bold mb-1">Catatan Tambahan</label>
                <input
                  type="text"
                  placeholder="misal: Supplier khusus kain cordura & resleting, tempo 30 hari..."
                  value={formData.notes || ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-700 text-slate-300 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black"
                >
                  Simpan Mitra
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Hapus Supplier */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white w-full max-w-md rounded-2xl p-5 border border-rose-800/60 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">Hapus Data Supplier?</h3>
                  <p className="text-[11px] text-slate-400">{deleteTarget.name}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Pastikan tidak ada barang yang tertaut ke supplier ini agar data tetap akurat. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-bold transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-extrabold transition-colors"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Supplier'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
