import React, { useState } from 'react';
import {
  Sparkles,
  Calculator,
  Boxes,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw
} from 'lucide-react';
import { Product, SaleTransaction } from '../types';
import { generateStockAdvice, estimateProjectMaterials } from '../services/gemini';

interface AiAdvisorViewProps {
  products: Product[];
  sales: SaleTransaction[];
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-bold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-amber-800 dark:text-amber-300 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-slate-600 dark:text-slate-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

const MarkdownContent: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i++;
      continue;
    }

    // Markdown Table block
    if (line.startsWith('|') && line.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }

      const parsedRows = tableLines
        .filter((l) => !/^\|[\s:-]+\|$/.test(l.replace(/\|/g, (m, idx) => (idx === 0 || idx === l.length - 1 ? '|' : '|'))))
        .filter((l) => !/^\|(\s*:?-+:?\s*\|)+$/.test(l))
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim())
        );

      if (parsedRows.length > 0) {
        const [header, ...body] = parsedRows;
        blocks.push(
          <div key={`tbl-${i}`} className="overflow-x-auto my-2 rounded-xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 font-bold border-b border-slate-200 dark:border-slate-700">
                  {header.map((cell, ci) => (
                    <th key={ci} className="py-2 px-3 whitespace-nowrap">
                      {renderInlineMarkdown(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {body.map((row, ri) => (
                  <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-1.5 px-3 text-slate-700 dark:text-slate-200">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h3-${i}`} className="text-xs font-extrabold text-amber-700 dark:text-amber-300 uppercase tracking-wide pt-2">
          {renderInlineMarkdown(line.slice(4))}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push(
        <h3 key={`h2-${i}`} className="text-sm font-extrabold text-slate-900 dark:text-white pt-2 border-b border-slate-200/70 dark:border-slate-700/70 pb-1">
          {renderInlineMarkdown(line.slice(3))}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push(
        <h2 key={`h1-${i}`} className="text-base font-extrabold text-slate-900 dark:text-white pt-1">
          {renderInlineMarkdown(line.slice(2))}
        </h2>
      );
      i++;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="border-slate-200 dark:border-slate-700 my-2" />);
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-200">
          {listItems.map((item, li) => (
            <li key={li} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1.5 text-slate-700 dark:text-slate-200">
          {listItems.map((item, li) => (
            <li key={li} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-slate-700 dark:text-slate-200 leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-2 text-xs font-sans">{blocks}</div>;
};

const QUICK_PROJECTS = [
  'Produksi 100 pcs tas ransel laptop ukuran 42 x 30 x 14 cm bahan cordura & busa ati',
  'Produksi 200 pcs totebag kanvas ukuran 35 x 40 cm pakai resleting & tali webbing',
  'Produksi 50 pcs tas selempang kulit sintetis lengkap ring D, kait, & lapisan furing',
  'Produksi 150 pcs pouch kosmetik bahan mika & kulit sintetis dengan resleting YKK',
];

export const AiAdvisorView: React.FC<AiAdvisorViewProps> = ({ products, sales }) => {
  const [activeTab, setActiveTab] = useState<'reorder' | 'estimator'>('reorder');

  // Reorder State
  const [stockAdvice, setStockAdvice] = useState<string>('');
  const [adviceError, setAdviceError] = useState<string | null>(null);
  const [isGeneratingAdvice, setIsGeneratingAdvice] = useState<boolean>(false);
  const [copiedAdvice, setCopiedAdvice] = useState<boolean>(false);

  // Estimator State
  const [projectInput, setProjectInput] = useState<string>(QUICK_PROJECTS[0]);
  const [estimatorResult, setEstimatorResult] = useState<string>('');
  const [estimatorError, setEstimatorError] = useState<string | null>(null);
  const [isEstimating, setIsEstimating] = useState<boolean>(false);
  const [copiedEstimator, setCopiedEstimator] = useState<boolean>(false);

  const lowStockCount = products.filter((p) => p.stock <= p.minStock).length;
  const outOfStockCount = products.filter((p) => p.stock <= 0).length;

  const handleGenerateStockAdvice = async () => {
    setIsGeneratingAdvice(true);
    setAdviceError(null);
    try {
      const result = await generateStockAdvice(products, sales);
      setStockAdvice(result);
    } catch (err: any) {
      setAdviceError(err?.message || 'Gagal menghubungi layanan Gemini AI. Silakan coba lagi.');
    } finally {
      setIsGeneratingAdvice(false);
    }
  };

  const handleEstimateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectInput.trim()) return;
    setIsEstimating(true);
    setEstimatorError(null);
    try {
      const result = await estimateProjectMaterials(projectInput, products);
      setEstimatorResult(result.text);
    } catch (err: any) {
      setEstimatorError(err?.message || 'Gagal menghitung estimasi proyek via Gemini AI.');
    } finally {
      setIsEstimating(false);
    }
  };

  const handleCopyText = async (text: string, target: 'advice' | 'estimator') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'advice') {
        setCopiedAdvice(true);
        setTimeout(() => setCopiedAdvice(false), 2000);
      } else {
        setCopiedEstimator(true);
        setTimeout(() => setCopiedEstimator(false), 2000);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-amber-600 via-amber-700 to-indigo-800 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-bold text-lg">
            <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            <span>Asisten Cerdas Toko Bahan Tas (Gemini AI)</span>
          </div>
          <p className="text-xs text-amber-100 max-w-xl leading-relaxed">
            Gunakan kecerdasan buatan Gemini untuk menganalisis kebutuhan restock bahan tas toko dan membantu pelanggan menghitung estimasi kebutuhan bahan produksi tas.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 p-1 bg-white/10 backdrop-blur-md rounded-xl text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('reorder')}
            className={`px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
              activeTab === 'reorder'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-amber-100 hover:text-white'
            }`}
          >
            Rekomendasi Restock AI
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('estimator')}
            className={`px-3.5 py-2 rounded-lg transition-all cursor-pointer ${
              activeTab === 'estimator'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-amber-100 hover:text-white'
            }`}
          >
            Kalkulator Bahan Tas
          </button>
        </div>
      </div>

      {activeTab === 'reorder' ? (
        /* Reorder Analysis Tab */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Analisis & Prediksi Restock Barang
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gemini akan mengevaluasi stok sisa vs minStock dan riwayat penjualan Anda secara langsung
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {products.length} SKU Terdaftar
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                  {lowStockCount} Stok Menipis ({outOfStockCount} Habis)
                </span>
                <span className="px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70">
                  {sales.length} Nota Penjualan
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateStockAdvice}
              disabled={isGeneratingAdvice}
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm shrink-0 cursor-pointer"
            >
              {isGeneratingAdvice ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menganalisis Stok...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Jalankan Analisis AI Restock</span>
                </>
              )}
            </button>
          </div>

          {adviceError && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 text-xs text-rose-800 dark:text-rose-200 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Analisis AI Gagal Diproses</p>
                  <p className="mt-0.5 leading-relaxed">{adviceError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGenerateStockAdvice}
                disabled={isGeneratingAdvice}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {/* Advice Output Display */}
          {stockAdvice ? (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
                <div className="font-bold text-slate-900 dark:text-amber-300 flex items-center gap-2 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Hasil Analisis & Rekomendasi Restock AI</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(stockAdvice, 'advice')}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedAdvice ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAdvice ? 'Tersalin' : 'Salin Hasil'}</span>
                </button>
              </div>
              <MarkdownContent content={stockAdvice} />
            </div>
          ) : (
            !adviceError && (
              <div className="py-12 text-center text-xs text-slate-400 space-y-2">
                <Boxes className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
                <p>
                  Klik tombol <strong className="text-slate-600 dark:text-slate-300">"Jalankan Analisis AI Restock"</strong> di atas untuk mendapatkan rekomendasi pembelian bahan tas.
                </p>
              </div>
            )
          )}
        </div>
      ) : (
        /* Estimator Calculator Tab */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Kalkulator Taksir Kebutuhan Bahan Tas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Masukkan deskripsi pesanan produksi tas pelanggan untuk dihitung perkiraan jumlah Kain Cordura, Kulit Sintetis, Webbing, Resleting, Ring, atau Benang sesuai katalog toko.
            </p>
          </div>

          {/* Quick Project Examples */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
              Contoh Cepat Order Produksi:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROJECTS.map((example, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setProjectInput(example)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer text-left ${
                    projectInput === example
                      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-600'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {example.length > 48 ? `${example.slice(0, 48)}...` : example}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleEstimateProject} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-semibold mb-1">
                Deskripsi Model &amp; Jumlah Produksi Tas *
              </label>
              <textarea
                rows={3}
                required
                placeholder="misal: Produksi 100 pcs tas ransel sekolah pakai kain cordura, lapisan furing, busa ati, webbing 2.5cm, dan resleting YKK..."
                value={projectInput}
                onChange={(e) => setProjectInput(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none font-medium"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isEstimating || !projectInput.trim()}
                className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl font-bold flex items-center gap-2 transition-colors shadow-sm cursor-pointer"
              >
                {isEstimating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menghitung Kebutuhan Bahan...</span>
                  </>
                ) : (
                  <>
                    <Calculator className="w-4 h-4" />
                    <span>Hitung Estimasi Bahan Tas</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {estimatorError && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Gagal Menghitung Estimasi AI</p>
                <p className="mt-0.5 leading-relaxed">{estimatorError}</p>
              </div>
            </div>
          )}

          {estimatorResult && (
            <div className="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-3">
              <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-800/60 pb-2.5">
                <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Hasil Estimasi Kebutuhan Material AI</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(estimatorResult, 'estimator')}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-700/70 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-slate-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedEstimator ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedEstimator ? 'Tersalin' : 'Salin ke WA'}</span>
                </button>
              </div>
              <MarkdownContent content={estimatorResult} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
