import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Database,
  Download,
  Upload,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  Lock,
  Search,
  CheckSquare,
  Square,
  FileJson,
  FileCode2,
  RotateCcw,
  Layers,
  X,
} from 'lucide-react';
import {
  AuthUser,
  DatabaseTableInfo,
  DatabaseBackupPayload,
  DatabaseRestoreResult,
  DatabaseTableGroup,
} from '../types';
import { api } from '../services/api';
import { notifyDataChanged } from '../services/storage';

interface DatabaseToolsSectionProps {
  currentUser: AuthUser | null;
  onDataRestored: () => Promise<boolean>;
}

type ToolPanel = 'excel' | 'backup' | 'restore';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeId(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const GROUP_BADGE_CLASS: Record<DatabaseTableGroup, string> = {
  'Master Data': 'bg-cyan-950/70 text-cyan-300 border-cyan-500/35',
  Transaksi: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/35',
  Pengaturan: 'bg-amber-950/70 text-amber-300 border-amber-500/35',
  'Keamanan & Akun': 'bg-rose-950/70 text-rose-300 border-rose-500/35',
  Lainnya: 'bg-slate-800 text-slate-300 border-slate-700',
};

export const DatabaseToolsSection: React.FC<DatabaseToolsSectionProps> = ({
  currentUser,
  onDataRestored,
}) => {
  const [activePanel, setActivePanel] = useState<ToolPanel>('excel');
  const [databaseName, setDatabaseName] = useState<string>('');
  const [canManageBackupRestore, setCanManageBackupRestore] = useState<boolean>(
    currentUser?.role === 'owner' || currentUser?.role === 'admin'
  );
  const [tables, setTables] = useState<DatabaseTableInfo[]>([]);
  const [isLoadingTables, setIsLoadingTables] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Excel export state
  const [excelSearch, setExcelSearch] = useState('');
  const [selectedExcelTables, setSelectedExcelTables] = useState<string[]>([]);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [excelStatus, setExcelStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Backup state
  const [backupSearch, setBackupSearch] = useState('');
  const [selectedBackupTables, setSelectedBackupTables] = useState<string[]>([]);
  const [backupFormat, setBackupFormat] = useState<'json' | 'sql'>('json');
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Restore state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [uploadedFileSize, setUploadedFileSize] = useState<number>(0);
  const [parsedBackup, setParsedBackup] = useState<DatabaseBackupPayload | null>(null);
  const [selectedRestoreTables, setSelectedRestoreTables] = useState<string[]>([]);
  const [restoreMode, setRestoreMode] = useState<'replace' | 'upsert'>('replace');
  const [restoreConfirmed, setRestoreConfirmed] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreResult, setRestoreResult] = useState<DatabaseRestoreResult | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  const fetchTables = useCallback(async (preserveSelection = false) => {
    setIsLoadingTables(true);
    setLoadError(null);
    try {
      const res = await api.getDatabaseTables();
      setDatabaseName(res.database);
      setCanManageBackupRestore(res.canManageBackupRestore);
      setTables(res.tables);

      if (!preserveSelection) {
        setSelectedExcelTables(
          res.tables
            .filter((t) => t.exportableToExcel && t.defaultExport)
            .map((t) => t.name)
        );
        setSelectedBackupTables(
          res.tables
            .filter((t) => t.defaultBackup && !t.isSessionTable)
            .map((t) => t.name)
        );
      } else {
        const validSet = new Set(res.tables.map((t) => t.name));
        setSelectedExcelTables((prev) => prev.filter((name) => validSet.has(name)));
        setSelectedBackupTables((prev) => prev.filter((name) => validSet.has(name)));
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Gagal memuat daftar tabel database MySQL.');
    } finally {
      setIsLoadingTables(false);
    }
  }, []);

  useEffect(() => {
    fetchTables(false);
  }, [fetchTables]);

  const totalRowsInDb = useMemo(
    () => tables.reduce((sum, t) => sum + (t.rowCount || 0), 0),
    [tables]
  );

  // Filtered & grouped lists for Excel Export
  const exportableTables = useMemo(
    () => tables.filter((t) => t.exportableToExcel),
    [tables]
  );

  const filteredExcelTables = useMemo(() => {
    const q = excelSearch.trim().toLowerCase();
    if (!q) return exportableTables;
    return exportableTables.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.group.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [exportableTables, excelSearch]);

  const selectedExcelSummary = useMemo(() => {
    const selectedSet = new Set(selectedExcelTables);
    const chosen = exportableTables.filter((t) => selectedSet.has(t.name));
    return {
      count: chosen.length,
      rows: chosen.reduce((sum, t) => sum + t.rowCount, 0),
    };
  }, [exportableTables, selectedExcelTables]);

  // Filtered list for Backup
  const filteredBackupTables = useMemo(() => {
    const q = backupSearch.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.group.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [tables, backupSearch]);

  const selectedBackupSummary = useMemo(() => {
    const selectedSet = new Set(selectedBackupTables);
    const chosen = tables.filter((t) => selectedSet.has(t.name));
    return {
      count: chosen.length,
      rows: chosen.reduce((sum, t) => sum + t.rowCount, 0),
    };
  }, [tables, selectedBackupTables]);

  const toggleExcelTable = (name: string) => {
    setExcelStatus(null);
    setSelectedExcelTables((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const toggleBackupTable = (name: string) => {
    setBackupStatus(null);
    setSelectedBackupTables((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleExportExcel = async () => {
    if (selectedExcelTables.length === 0) {
      setExcelStatus({ type: 'error', message: 'Pilih minimal satu tabel sebelum mengekspor ke Excel.' });
      return;
    }
    setIsExportingExcel(true);
    setExcelStatus(null);
    try {
      const result = await api.exportTablesToExcel(selectedExcelTables);
      setExcelStatus({
        type: 'success',
        message: `Berhasil mengekspor ${selectedExcelTables.length} tabel ke "${result.filename}" (${formatBytes(result.sizeBytes)}).`,
      });
    } catch (err: any) {
      setExcelStatus({
        type: 'error',
        message: err?.message || 'Gagal mengekspor data tabel ke file Excel (.xlsx).',
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (selectedBackupTables.length === 0) {
      setBackupStatus({ type: 'error', message: 'Pilih minimal satu tabel untuk dibuatkan backup.' });
      return;
    }
    setIsDownloadingBackup(true);
    setBackupStatus(null);
    try {
      const result = await api.downloadDatabaseBackup(selectedBackupTables, backupFormat);
      setBackupStatus({
        type: 'success',
        message: `File backup "${result.filename}" (${formatBytes(result.sizeBytes)}) berhasil diunduh untuk ${selectedBackupTables.length} tabel.`,
      });
    } catch (err: any) {
      setBackupStatus({
        type: 'error',
        message: err?.message || 'Gagal mengunduh file backup MySQL.',
      });
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const parseBackupFile = async (file: File) => {
    setRestoreError(null);
    setRestoreResult(null);
    setRestoreConfirmed(false);

    if (!file.name.toLowerCase().endsWith('.json')) {
      setParsedBackup(null);
      setUploadedFileName('');
      setUploadedFileSize(0);
      setRestoreError(
        'Untuk Restore langsung di aplikasi, pilih file backup berformat .json yang dibuat dari tab Backup MySQL. (File .sql digunakan untuk impor manual melalui phpMyAdmin/MySQL CLI.)'
      );
      return;
    }

    if (file.size > 14 * 1024 * 1024) {
      setParsedBackup(null);
      setRestoreError('Ukuran file backup melebihi batas maksimum 14 MB.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.format !== 'tb-mysql-backup-v1' ||
        !parsed.tables ||
        typeof parsed.tables !== 'object' ||
        Array.isArray(parsed.tables)
      ) {
        setParsedBackup(null);
        setRestoreError(
          'File JSON ini bukan file backup resmi dari aplikasi Toko Bahan Tas (format tidak dikenali).'
        );
        return;
      }

      const tableNames = Object.keys(parsed.tables).filter((name) => name !== 'user_sessions');
      if (tableNames.length === 0) {
        setParsedBackup(null);
        setRestoreError('File backup tidak memiliki tabel data yang dapat dipulihkan.');
        return;
      }

      setUploadedFileName(file.name);
      setUploadedFileSize(file.size);
      setParsedBackup(parsed as DatabaseBackupPayload);
      setSelectedRestoreTables(tableNames);
    } catch {
      setParsedBackup(null);
      setRestoreError('File tidak dapat dibaca sebagai JSON yang valid. Pastikan file tidak rusak.');
    }
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void parseBackupFile(file);
    }
    e.target.value = '';
  };

  const handleClearRestoreFile = () => {
    setParsedBackup(null);
    setUploadedFileName('');
    setUploadedFileSize(0);
    setSelectedRestoreTables([]);
    setRestoreConfirmed(false);
    setRestoreError(null);
    setRestoreResult(null);
  };

  const toggleRestoreTable = (name: string) => {
    setSelectedRestoreTables((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleExecuteRestore = async () => {
    if (!parsedBackup || selectedRestoreTables.length === 0) {
      setRestoreError('Pilih minimal satu tabel dari file backup untuk dipulihkan.');
      return;
    }
    if (!restoreConfirmed) {
      setRestoreError('Centang kotak konfirmasi terlebih dahulu sebelum menjalankan Restore.');
      return;
    }

    setIsRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const selectedTableMap: DatabaseBackupPayload['tables'] = {};
      for (const tableName of selectedRestoreTables) {
        if (parsedBackup.tables[tableName]) {
          selectedTableMap[tableName] = parsedBackup.tables[tableName];
        }
      }
      const trimmedBackup: DatabaseBackupPayload = {
        ...parsedBackup,
        tableCount: Object.keys(selectedTableMap).length,
        tables: selectedTableMap,
      };

      const result = await api.restoreDatabaseBackup({
        backup: trimmedBackup,
        selectedTables: selectedRestoreTables,
        mode: restoreMode,
      });
      setRestoreResult(result);
      setRestoreConfirmed(false);
      notifyDataChanged();
      await fetchTables(true);
      await onDataRestored();
    } catch (err: any) {
      setRestoreError(
        err?.message || 'Gagal memulihkan data backup ke MySQL. Perubahan dibatalkan otomatis.'
      );
    } finally {
      setIsRestoring(false);
    }
  };

  const backupTableEntries = useMemo(() => {
    if (!parsedBackup) return [];
    const liveTableMap = new Map(tables.map((t) => [t.name, t]));
    return Object.entries(parsedBackup.tables).map(([name, entry]) => {
      const liveInfo = liveTableMap.get(name);
      return {
        name,
        label: liveInfo?.label || name,
        group: liveInfo?.group || ('Lainnya' as DatabaseTableGroup),
        backupRows: Array.isArray(entry?.rows) ? entry.rows.length : 0,
        liveRows: liveInfo?.rowCount ?? null,
        existsInLiveDb: Boolean(liveInfo),
        isSessionTable: name === 'user_sessions',
      };
    });
  }, [parsedBackup, tables]);

  const selectedRestoreRowCount = useMemo(() => {
    const selectedSet = new Set(selectedRestoreTables);
    return backupTableEntries
      .filter((item) => selectedSet.has(item.name) && item.existsInLiveDb && !item.isSessionTable)
      .reduce((sum, item) => sum + item.backupRows, 0);
  }, [backupTableEntries, selectedRestoreTables]);

  return (
    <div className="space-y-4">
      {/* Header Summary + Sub-panel Switcher */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 shadow-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white flex flex-wrap items-center gap-2">
                <span>Backup, Restore MySQL & Ekspor Excel</span>
                {databaseName && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-amber-300 text-[10px] font-mono">
                    DB: {databaseName}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Ekspor tabel pilihan ke workbook Excel (.xlsx), unduh cadangan database MySQL (.json / .sql), atau pulihkan data secara aman.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              <span>
                <strong className="text-white">{tables.length}</strong> Tabel ·{' '}
                <strong className="text-white">{totalRowsInDb.toLocaleString('id-ID')}</strong> Total Baris
              </span>
            </div>
            <button
              type="button"
              onClick={() => fetchTables(true)}
              disabled={isLoadingTables}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTables ? 'animate-spin text-amber-400' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* 3 Mode Selector Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setActivePanel('excel')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activePanel === 'excel'
                ? 'bg-emerald-950/50 border-emerald-500/60 shadow-md shadow-emerald-950/40'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div
              className={`p-2 rounded-lg border shrink-0 ${
                activePanel === 'excel'
                  ? 'bg-emerald-600 text-white border-emerald-400/50'
                  : 'bg-slate-800 text-emerald-400 border-slate-700'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white">Ekspor ke Excel (.xlsx)</div>
              <div className="text-[10px] text-slate-400 truncate">Pilih tabel tertentu menjadi multi-sheet</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActivePanel('backup')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activePanel === 'backup'
                ? 'bg-amber-950/50 border-amber-500/60 shadow-md shadow-amber-950/40'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div
              className={`p-2 rounded-lg border shrink-0 ${
                activePanel === 'backup'
                  ? 'bg-amber-600 text-white border-amber-400/50'
                  : 'bg-slate-800 text-amber-400 border-slate-700'
              }`}
            >
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <span>Backup MySQL</span>
                {!canManageBackupRestore && <Lock className="w-3 h-3 text-slate-400" />}
              </div>
              <div className="text-[10px] text-slate-400 truncate">Unduh file .json (Restore) atau .sql</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActivePanel('restore')}
            className={`p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
              activePanel === 'restore'
                ? 'bg-cyan-950/50 border-cyan-500/60 shadow-md shadow-cyan-950/40'
                : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div
              className={`p-2 rounded-lg border shrink-0 ${
                activePanel === 'restore'
                  ? 'bg-cyan-600 text-white border-cyan-400/50'
                  : 'bg-slate-800 text-cyan-400 border-slate-700'
              }`}
            >
              <Upload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <span>Restore MySQL</span>
                {!canManageBackupRestore && <Lock className="w-3 h-3 text-slate-400" />}
              </div>
              <div className="text-[10px] text-slate-400 truncate">Pulihkan data dari file backup .json</div>
            </div>
          </button>
        </div>

        {loadError && (
          <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
      </div>

      {/* PANEL 1: EKSPOR KE EXCEL */}
      {activePanel === 'excel' && (
        <div className="bg-slate-950 rounded-2xl border border-emerald-500/30 shadow-xl p-4 md:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div>
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Pilih Tabel MySQL untuk Diekspor ke Excel (.xlsx)</span>
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Setiap tabel terpilih akan dibuatkan 1 sheet terpisah beserta sheet Ringkasan Ekspor. Kolom sensitif (hash password/token) otomatis dikecualikan.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel || isLoadingTables || selectedExcelTables.length === 0}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-all shrink-0"
            >
              {isExportingExcel ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>
                {isExportingExcel
                  ? 'Menyiapkan File Excel...'
                  : `Ekspor ${selectedExcelSummary.count} Tabel ke Excel (.xlsx)`}
              </span>
            </button>
          </div>

          {excelStatus && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                excelStatus.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {excelStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{excelStatus.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setExcelStatus(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Toolbar: Search + Quick Select */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={excelSearch}
                onChange={(e) => setExcelSearch(e.target.value)}
                placeholder="Cari nama tabel atau kategori..."
                className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSelectedExcelTables(exportableTables.map((t) => t.name))}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold"
              >
                Pilih Semua ({exportableTables.length})
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedExcelTables(
                    exportableTables.filter((t) => !t.isAuthTable).map((t) => t.name)
                  )
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-bold"
              >
                Data Toko Saja
              </button>
              <button
                type="button"
                onClick={() => setSelectedExcelTables([])}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 font-bold"
              >
                Batal Pilih
              </button>
            </div>
          </div>

          {/* Table Selection Grid */}
          {isLoadingTables ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span>Membaca struktur tabel dari MySQL...</span>
            </div>
          ) : filteredExcelTables.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs border border-dashed border-slate-800 rounded-xl">
              Tidak ada tabel yang cocok dengan pencarian Anda.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredExcelTables.map((table) => {
                const checked = selectedExcelTables.includes(table.name);
                return (
                  <button
                    key={table.name}
                    type="button"
                    onClick={() => toggleExcelTable(table.name)}
                    className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                      checked
                        ? 'bg-emerald-950/35 border-emerald-500/55 shadow-xs'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="pt-0.5 shrink-0">
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-white truncate">
                          {table.label}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-emerald-300 bg-slate-950/80 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
                          {table.rowCount.toLocaleString('id-ID')} baris
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono text-slate-400">{table.name}</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${GROUP_BADGE_CLASS[table.group]}`}
                        >
                          {table.group}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                        {table.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Footer Selection Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 text-[11px] text-slate-400">
            <span>
              Terpilih: <strong className="text-white">{selectedExcelSummary.count} tabel</strong> · Total{' '}
              <strong className="text-emerald-300">
                {selectedExcelSummary.rows.toLocaleString('id-ID')} baris data
              </strong>
            </span>
            <span>Format file: Microsoft Excel (.xlsx) dengan Auto-Filter & Header terkunci</span>
          </div>
        </div>
      )}

      {/* PANEL 2: BACKUP MYSQL */}
      {activePanel === 'backup' && (
        <div className="bg-slate-950 rounded-2xl border border-amber-500/30 shadow-xl p-4 md:p-5 space-y-4">
          {!canManageBackupRestore ? (
            <div className="p-6 rounded-xl bg-slate-900/80 border border-slate-800 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-amber-950/80 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-extrabold text-white">Khusus Owner & Admin</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Akun Anda saat ini berperan sebagai <strong className="text-amber-300">{currentUser?.role || 'pengguna'}</strong>. Demi keamanan data toko, fitur Backup & Restore database MySQL hanya tersedia untuk Owner atau Admin. Anda tetap dapat menggunakan fitur <strong>Ekspor ke Excel (.xlsx)</strong>.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
                <div>
                  <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                    <Download className="w-4 h-4 text-amber-400" />
                    <span>Backup Database MySQL</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Pilih format cadangan dan tabel yang ingin disimpan. Gunakan format <strong>JSON</strong> jika ingin memulihkan langsung lewat menu Restore di aplikasi ini.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  disabled={isDownloadingBackup || isLoadingTables || selectedBackupTables.length === 0}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-950/50 transition-all shrink-0"
                >
                  {isDownloadingBackup ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloadingBackup
                      ? 'Membuat File Backup...'
                      : `Unduh Backup .${backupFormat.toUpperCase()} (${selectedBackupSummary.count} Tabel)`}
                  </span>
                </button>
              </div>

              {backupStatus && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    backupStatus.type === 'success'
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {backupStatus.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>{backupStatus.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBackupStatus(null)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Format Selection */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setBackupFormat('json')}
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                    backupFormat === 'json'
                      ? 'bg-amber-950/40 border-amber-500/60'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`p-2 rounded-lg border shrink-0 ${
                      backupFormat === 'json'
                        ? 'bg-amber-600 text-white border-amber-400/50'
                        : 'bg-slate-800 text-amber-400 border-slate-700'
                    }`}
                  >
                    <FileJson className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-white flex items-center gap-2">
                      <span>Backup Aplikasi (.json)</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold">
                        Siap Restore
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Format terstruktur untuk dipulihkan langsung melalui tab <strong>Restore MySQL</strong> di aplikasi ini dengan validasi keamanan penuh.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBackupFormat('sql')}
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-start gap-3 ${
                    backupFormat === 'sql'
                      ? 'bg-amber-950/40 border-amber-500/60'
                      : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`p-2 rounded-lg border shrink-0 ${
                      backupFormat === 'sql'
                        ? 'bg-amber-600 text-white border-amber-400/50'
                        : 'bg-slate-800 text-cyan-400 border-slate-700'
                    }`}
                  >
                    <FileCode2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-white flex items-center gap-2">
                      <span>Dump SQL (.sql)</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[9px] font-bold">
                        phpMyAdmin / CLI
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Berisi struktur <code>CREATE TABLE</code> dan perintah <code>INSERT INTO</code> standar MySQL untuk arsip VPS atau impor manual ke phpMyAdmin.
                    </p>
                  </div>
                </button>
              </div>

              {/* Search & Presets */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={backupSearch}
                    onChange={(e) => setBackupSearch(e.target.value)}
                    placeholder="Cari tabel untuk backup..."
                    className="w-full pl-8 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBackupTables(
                        tables.filter((t) => t.defaultBackup && !t.isSessionTable).map((t) => t.name)
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold"
                  >
                    Standar Direkomendasikan
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBackupTables(tables.map((t) => t.name))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold"
                  >
                    Pilih Semua ({tables.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBackupTables([])}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 font-bold"
                  >
                    Batal Pilih
                  </button>
                </div>
              </div>

              {/* Backup Table Checklist */}
              {isLoadingTables ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                  <span>Memuat daftar tabel MySQL...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {filteredBackupTables.map((table) => {
                    const checked = selectedBackupTables.includes(table.name);
                    return (
                      <button
                        key={table.name}
                        type="button"
                        onClick={() => toggleBackupTable(table.name)}
                        className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                          checked
                            ? 'bg-amber-950/35 border-amber-500/55 shadow-xs'
                            : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="pt-0.5 shrink-0">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-white truncate">
                              {table.label}
                            </span>
                            <span className="text-[10px] font-mono font-bold text-amber-300 bg-slate-950/80 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
                              {table.rowCount.toLocaleString('id-ID')} baris
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-mono text-slate-400">{table.name}</span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${GROUP_BADGE_CLASS[table.group]}`}
                            >
                              {table.group}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                            {table.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 text-[11px] text-slate-400">
                <span>
                  Terpilih: <strong className="text-white">{selectedBackupSummary.count} tabel</strong> · Total{' '}
                  <strong className="text-amber-300">
                    {selectedBackupSummary.rows.toLocaleString('id-ID')} baris data
                  </strong>
                </span>
                <span>Simpan file backup di tempat aman (Google Drive / flashdisk) secara berkala.</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* PANEL 3: RESTORE MYSQL */}
      {activePanel === 'restore' && (
        <div className="bg-slate-950 rounded-2xl border border-cyan-500/30 shadow-xl p-4 md:p-5 space-y-4">
          {!canManageBackupRestore ? (
            <div className="p-6 rounded-xl bg-slate-900/80 border border-slate-800 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-extrabold text-white">Khusus Owner & Admin</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Fitur Restore database hanya dapat dijalankan oleh pengguna dengan peran Owner atau Admin.
              </p>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-800 pb-3.5">
                <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-cyan-400" />
                  <span>Restore Data Database MySQL</span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Unggah file backup berformat <strong>.json</strong> yang dibuat dari tab Backup MySQL. Proses berjalan dalam 1 transaksi aman (otomatis dibatalkan jika terjadi error) dan sesi login aktif Anda tidak akan terputus.
                </p>
              </div>

              {restoreError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{restoreError}</span>
                </div>
              )}

              {restoreResult && (
                <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-200 text-xs font-extrabold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        Restore Berhasil! {restoreResult.restoredTables.length} tabel ({restoreResult.totalRows.toLocaleString('id-ID')} baris) telah dipulihkan ke MySQL.
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-300">
                      Mode: {restoreResult.mode === 'replace' ? 'Timpa (Replace)' : 'Gabung (Upsert)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {restoreResult.restoredTables.map((item) => (
                      <span
                        key={item.table}
                        className="px-2 py-1 rounded-lg bg-slate-950/80 border border-emerald-500/30 text-[10px] text-emerald-200 font-mono"
                      >
                        {item.table}: <strong>{item.restoredRows.toLocaleString('id-ID')}</strong> baris
                      </span>
                    ))}
                  </div>
                  {restoreResult.skippedTables.length > 0 && (
                    <div className="text-[10px] text-amber-300 pt-1">
                      Dilewati:{' '}
                      {restoreResult.skippedTables
                        .map((s) => `${s.table} (${s.reason})`)
                        .join('; ')}
                    </div>
                  )}
                </div>
              )}

              {/* File Upload Dropzone */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFileChange}
                className="hidden"
              />

              {!parsedBackup ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void parseBackupFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-8 rounded-2xl border-2 border-dashed cursor-pointer text-center transition-all space-y-2.5 ${
                    isDraggingFile
                      ? 'border-cyan-400 bg-cyan-950/40'
                      : 'border-slate-700 bg-slate-900/50 hover:border-cyan-500/60 hover:bg-slate-900'
                  }`}
                >
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-300">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-white">
                      Klik untuk memilih file Backup (.json) atau tarik & lepas di sini
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Hanya menerima file backup JSON resmi (<code>backup-mysql-*.json</code>) dari aplikasi ini.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Backup Metadata Preview */}
                  <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 shrink-0">
                          <FileJson className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-extrabold text-white break-all">
                            {uploadedFileName}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>Ukuran: <strong className="text-slate-200">{formatBytes(uploadedFileSize)}</strong></span>
                            <span>DB Sumber: <strong className="text-amber-300 font-mono">{parsedBackup.database}</strong></span>
                            <span>Waktu Backup: <strong className="text-slate-200">{formatDateTimeId(parsedBackup.exportedAt)}</strong></span>
                            {parsedBackup.exportedBy && (
                              <span>Dibuat oleh: <strong className="text-slate-200">{parsedBackup.exportedBy}</strong></span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleClearRestoreFile}
                        disabled={isRestoring}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Ganti File</span>
                      </button>
                    </div>

                    {uploadedFileSize > 4 * 1024 * 1024 && (
                      <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[11px] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Ukuran file backup melebihi 4 MB. Jika aplikasi diakses melalui hosting serverless (Vercel), pengiriman payload &gt; 4.5 MB dapat ditolak oleh server. Anda dapat mencentang sebagian tabel terlebih dahulu atau memulihkan lewat server VPS lokal.
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Select tables from backup to restore */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-200">
                        Pilih Tabel dari File Backup untuk Dipulihkan ({selectedRestoreTables.length} terpilih ·{' '}
                        {selectedRestoreRowCount.toLocaleString('id-ID')} baris)
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedRestoreTables(
                              backupTableEntries
                                .filter((e) => e.existsInLiveDb && !e.isSessionTable)
                                .map((e) => e.name)
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-bold"
                        >
                          Pilih Semua Valid
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedRestoreTables([])}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 font-bold"
                        >
                          Batal Pilih
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                      {backupTableEntries.map((entry) => {
                        const disabled = !entry.existsInLiveDb || entry.isSessionTable;
                        const checked = !disabled && selectedRestoreTables.includes(entry.name);
                        return (
                          <button
                            key={entry.name}
                            type="button"
                            disabled={disabled}
                            onClick={() => toggleRestoreTable(entry.name)}
                            className={`p-2.5 rounded-xl border text-left transition-all flex items-start gap-2 ${
                              disabled
                                ? 'bg-slate-900/30 border-slate-800/70 opacity-55 cursor-not-allowed'
                                : checked
                                  ? 'bg-cyan-950/35 border-cyan-500/55'
                                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="pt-0.5 shrink-0">
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-cyan-400" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-500" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-white truncate">
                                  {entry.label}
                                </span>
                                <span className="text-[10px] font-mono font-bold text-cyan-300 shrink-0">
                                  {entry.backupRows.toLocaleString('id-ID')} baris
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center justify-between gap-1 mt-0.5">
                                <span className="truncate">{entry.name}</span>
                                {entry.isSessionTable ? (
                                  <span className="text-amber-400">Dilewati otomatis</span>
                                ) : !entry.existsInLiveDb ? (
                                  <span className="text-rose-400">Tidak ada di DB</span>
                                ) : (
                                  <span>Saat ini: {entry.liveRows?.toLocaleString('id-ID')}</span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Restore Mode */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRestoreMode('replace')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        restoreMode === 'replace'
                          ? 'bg-rose-950/35 border-rose-500/60'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-white">
                        Mode Timpa Penuh (Replace)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Mengosongkan data lama pada tabel terpilih lalu mengisi ulang persis seperti file backup. Cocok untuk mengembalikan kondisi toko ke titik waktu backup.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRestoreMode('upsert')}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        restoreMode === 'upsert'
                          ? 'bg-cyan-950/35 border-cyan-500/60'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-white">
                        Mode Gabung & Perbarui (Upsert)
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Menambahkan data yang belum ada dan memperbarui data dengan ID yang sama tanpa menghapus baris baru yang sudah masuk setelah backup dibuat.
                      </p>
                    </button>
                  </div>

                  {/* Safety Warning + Confirmation */}
                  <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/35 space-y-3">
                    <div className="flex items-start gap-2.5 text-xs text-rose-200">
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-white">Saran Keamanan:</strong> Sebelum melakukan Restore, sangat disarankan untuk mengunduh <strong>Backup kondisi saat ini</strong> terlebih dahulu sebagai cadangan darurat.
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={restoreConfirmed}
                        onChange={(e) => setRestoreConfirmed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-400"
                      />
                      <span className="text-xs text-slate-200 leading-relaxed">
                        Saya paham bahwa proses Restore ({restoreMode === 'replace' ? 'Timpa Penuh' : 'Gabung/Upsert'}) akan memperbarui{' '}
                        <strong className="text-white">{selectedRestoreTables.length} tabel terpilih</strong> pada database MySQL aktif (<code>{databaseName}</code>).
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleClearRestoreFile}
                        disabled={isRestoring}
                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleExecuteRestore}
                        disabled={
                          isRestoring ||
                          !restoreConfirmed ||
                          selectedRestoreTables.length === 0
                        }
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-2 shadow-lg shadow-cyan-950/50 transition-all"
                      >
                        {isRestoring ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RotateCcw className="w-4 h-4" />
                        )}
                        <span>
                          {isRestoring
                            ? 'Memulihkan Database MySQL...'
                            : `Jalankan Restore (${selectedRestoreTables.length} Tabel)`}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
