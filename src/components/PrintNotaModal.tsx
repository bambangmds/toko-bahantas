import React, { useState } from 'react';
import { X, Printer, CheckCircle, CheckCircle2, Building2, Download, Loader2, Copy, Check } from 'lucide-react';
import { SaleTransaction, StoreSettings } from '../types';
import { formatRupiah } from '../services/storage';
import { formatToDDMMYYYY } from './PenjualanView';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface PrintNotaModalProps {
  sale: SaleTransaction | null;
  storeSettings?: StoreSettings | null;
  onClose: () => void;
}

export const PrintNotaModal: React.FC<PrintNotaModalProps> = ({ sale, storeSettings, onClose }) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [downloadInfo, setDownloadInfo] = useState<{ fileName: string; url: string } | null>(null);
  const [copiedWA, setCopiedWA] = useState(false);

  if (!sale) return null;

  const storeName = storeSettings?.storeName || 'Toko Bahan Tas';
  const storeTagline = storeSettings?.tagline || 'Pemasok Bahan Pembuatan Tas, Kain, Kulit Sintetis & Aksesoris';
  const storeAddress =
    storeSettings?.address || 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455';
  const storePhone = storeSettings?.phone || '';
  const defaultNotes = storeSettings?.defaultInvoiceNotes || '';
  const invoiceFooter = storeSettings?.invoiceFooter || '';
  const cashierSig = storeSettings?.cashierSignatureName || storeSettings?.shortName || storeName;

  // 1. Direct Print via Isolated Iframe (reliable inside iframe)
  const handlePrint = () => {
    const printArea = document.getElementById('printable-invoice');
    if (!printArea) {
      window.print();
      return;
    }

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <title>Nota Penjualan - ${sale.invoiceNo}</title>
              <style>
                * { box-sizing: border-box; margin: 0; padding: 0; }
                body { 
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                  background: #fff; 
                  color: #0f172a; 
                  padding: 24px; 
                  font-size: 11px;
                }
                table { width: 100%; border-collapse: collapse; margin: 8px 0; }
                th, td { padding: 4px 6px; }
                .font-mono { font-family: monospace; }
                @media print {
                  body { padding: 0; }
                  @page { margin: 10mm; size: auto; }
                }
              </style>
            </head>
            <body>
              ${printArea.innerHTML}
            </body>
          </html>
        `);
        doc.close();

        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch (e) {
            console.warn('Iframe print failed, falling back to window.print():', e);
            window.print();
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) {
                document.body.removeChild(iframe);
              }
            }, 2000);
          }
        }, 300);
        return;
      }
    } catch (err) {
      console.warn('Print iframe error:', err);
    }

    // Direct fallback
    window.print();
  };

  // 2. High-Performance Pure Vector PDF Generator (Instant, Crystal-clear, Never Fails)
  const handleDownloadPdf = () => {
    setIsGeneratingPdf(true);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const fileName = `Nota-${sale.invoiceNo}.pdf`;

      // Header Toko
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(storeName.toUpperCase(), 14, 18);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      if (storeTagline) {
        doc.text(storeTagline, 14, 23);
      }
      const contactLine = [storeAddress, storePhone ? `No. WA: ${storePhone}` : ''].filter(Boolean).join(' | ');
      if (contactLine) {
        doc.text(contactLine, 14, 28);
      }

      // Right Header - Nota Info
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(180, 83, 9); // amber-700
      doc.text('NOTA PENJUALAN', 196, 18, { align: 'right' });
      
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(sale.invoiceNo, 196, 23, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(`Tanggal: ${formatToDDMMYYYY(sale.date)}`, 196, 28, { align: 'right' });

      // Divider
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.6);
      doc.line(14, 32, 196, 32);

      // Customer Info Box
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(14, 35, 182, 18, 2, 2, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Kepada Yth:', 18, 41);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10.5);
      doc.text(sale.customerName, 18, 47);
      if (sale.customerPhone && sale.customerPhone !== '-') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Telp: ${sale.customerPhone}`, 18, 51);
      }

      // Payment Info (Right Side of Box)
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Status: `, 135, 42);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(sale.paymentStatus === 'Lunas' ? 5 : 180, sale.paymentStatus === 'Lunas' ? 150 : 83, sale.paymentStatus === 'Lunas' ? 105 : 9);
      doc.text(sale.paymentStatus, 150, 42);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(`Metode: `, 135, 48);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(sale.paymentMethod, 150, 48);

      // Items Table via autoTable
      const tableBody = sale.items.map((item, idx) => [
        idx + 1,
        item.productName,
        `${item.qty} ${item.unit}`,
        formatRupiah(item.sellPrice),
        formatRupiah(item.subtotal)
      ]);

      autoTable(doc, {
        startY: 56,
        head: [['No', 'Nama Bahan / Barang', 'Qty / Satuan', 'Harga Satuan', 'Subtotal']],
        body: tableBody,
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontSize: 8.5,
          fontStyle: 'bold',
          halign: 'left',
        },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 26, halign: 'right' },
          3: { cellWidth: 32, halign: 'right' },
          4: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
        },
        styles: {
          fontSize: 8.5,
          cellPadding: 2.5,
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        margin: { left: 14, right: 14 },
      });

      // Totals & Notes Section
      const finalY = (doc as any).lastAutoTable.finalY + 4;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text('Catatan Toko / Pengiriman:', 14, finalY + 4);

      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const splitNotes = doc.splitTextToSize(
        sale.notes || defaultNotes || '-',
        95
      );
      doc.text(splitNotes, 14, finalY + 8);

      // Totals on the right
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Subtotal:', 140, finalY + 4);
      doc.text(formatRupiah(sale.subtotal), 196, finalY + 4, { align: 'right' });

      let currentY = finalY + 8;
      if (sale.discountTotal > 0) {
        doc.text('Diskon:', 140, currentY);
        doc.setTextColor(180, 83, 9);
        doc.text(`-${formatRupiah(sale.discountTotal)}`, 196, currentY, { align: 'right' });
        currentY += 4;
      }

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.4);
      doc.line(140, currentY, 196, currentY);
      currentY += 4;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text('TOTAL:', 140, currentY);
      doc.setTextColor(217, 119, 6); // amber-600
      doc.text(formatRupiah(sale.total), 196, currentY, { align: 'right' });
      currentY += 5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Bayar:', 140, currentY);
      doc.text(formatRupiah(sale.paidAmount), 196, currentY, { align: 'right' });
      currentY += 4.5;

      if (sale.changeAmount > 0) {
        doc.text('Kembali:', 140, currentY);
        doc.setTextColor(5, 150, 105);
        doc.text(formatRupiah(sale.changeAmount), 196, currentY, { align: 'right' });
        currentY += 4.5;
      }

      // Signatures
      const sigY = Math.max(currentY + 6, finalY + 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);

      doc.text('Penerima / Pembeli', 35, sigY, { align: 'center' });
      doc.text(`( ${sale.customerName.slice(0, 18)} )`, 35, sigY + 16, { align: 'center' });

      doc.text('Kurir / Pengirim', 105, sigY, { align: 'center' });
      doc.text('( ........................... )', 105, sigY + 16, { align: 'center' });

      doc.text('Hormat Kami (Kasir)', 175, sigY, { align: 'center' });
      doc.text(`( ${cashierSig} )`, 175, sigY + 16, { align: 'center' });

      // Footer Note
      if (invoiceFooter) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(invoiceFooter, 105, sigY + 23, { align: 'center' });
      }

      // Generate Blob & Trigger Download
      const blob = doc.output('blob');
      const blobUrl = URL.createObjectURL(blob);
      setDownloadInfo({ fileName, url: blobUrl });

      // Programmatic click with a delay
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

    } catch (err) {
      console.error('PDF creation error:', err);
      alert('Gagal membuat PDF otomatis. Mengalihkan ke dialog cetak...');
      handlePrint();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // 3. Salin Format Nota untuk WhatsApp
  const handleCopyWhatsapp = () => {
    const headerLines = [
      `*${storeName.toUpperCase()}*`,
      storeAddress,
      storePhone ? `No. WA: ${storePhone}` : '',
    ].filter(Boolean);

    const text = `${headerLines.join('\n')}
--------------------------------
NOTA PENJUALAN: ${sale.invoiceNo}
Tanggal: ${formatToDDMMYYYY(sale.date)}
Kepada Yth: ${sale.customerName}
Status: ${sale.paymentStatus} (${sale.paymentMethod})
--------------------------------
${sale.items.map((it, idx) => `${idx + 1}. ${it.productName}\n   ${it.qty} ${it.unit} x ${formatRupiah(it.sellPrice)} = ${formatRupiah(it.subtotal)}`).join('\n')}
--------------------------------
SUBTOTAL: ${formatRupiah(sale.subtotal)}
${sale.discountTotal > 0 ? `DISKON: -${formatRupiah(sale.discountTotal)}\n` : ''}TOTAL: ${formatRupiah(sale.total)}
Bayar: ${formatRupiah(sale.paidAmount)}
${sale.changeAmount > 0 ? `Kembali: ${formatRupiah(sale.changeAmount)}\n` : ''}
${invoiceFooter || `Terima kasih telah berbelanja di ${storeName}!`}`;

    navigator.clipboard.writeText(text);
    setCopiedWA(true);
    setTimeout(() => setCopiedWA(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-4 overflow-hidden">
      <div className="bg-white text-slate-900 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col print:shadow-none print:m-0 print:w-full print:max-w-none print:max-h-none print:overflow-visible">
        
        {/* Modal Controls Header (Hidden when printing) */}
        <div className="p-3.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 print:hidden">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-xs md:text-sm">
            <Building2 className="w-4 h-4 text-blue-600" />
            <span>Nota Penjualan - {storeName}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Salin ke WA */}
            <button
              onClick={handleCopyWhatsapp}
              title="Salin ringkasan nota untuk dikirim ke WhatsApp"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
            >
              {copiedWA ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin ke WA</span>
                </>
              )}
            </button>

            {/* Simpan PDF Button */}
            <button
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              title="Unduh file PDF ke folder Downloads komputer/HP Anda"
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyiapkan PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Simpan PDF</span>
                </>
              )}
            </button>

            {/* Cetak Nota Button */}
            <button
              onClick={handlePrint}
              title="Cetak langsung ke printer"
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Nota</span>
            </button>

            <button
              onClick={onClose}
              title="Tutup"
              className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-500 hover:text-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Informative Download Banner with direct download link */}
        {downloadInfo && (
          <div className="bg-emerald-50 border-b border-emerald-200 p-3 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden animate-in fade-in">
            <div className="flex items-center gap-2 text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <p className="font-bold">
                  File PDF <span className="font-mono text-emerald-700">{downloadInfo.fileName}</span> telah disimpan!
                </p>
                <p className="text-[11px] text-emerald-700">
                  File masuk ke folder <strong>Download / Unduhan</strong> pada komputer atau HP Anda.
                </p>
              </div>
            </div>
            <a
              href={downloadInfo.url}
              download={downloadInfo.fileName}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1 text-[11px] shadow-xs"
            >
              <Download className="w-3 h-3" />
              <span>Klik Disini untuk Unduh Ulang</span>
            </a>
          </div>
        )}

        {/* Scrollable Printable Nota Sheet */}
        <div className="p-6 md:p-8 space-y-4 text-xs overflow-y-auto max-h-[calc(92vh-3.5rem)] print:max-h-none print:overflow-visible print:p-4" id="printable-invoice">
          
          {/* Header Toko (Garis Bawah Digeser Ke Atas) */}
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-600" />
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 uppercase">
                  {storeName}
                </h1>
              </div>
              {storeTagline && (
                <p className="text-[11px] text-slate-600">
                  {storeTagline}
                </p>
              )}
              {storeAddress && (
                <p className="text-[11px] text-slate-700 font-mono font-bold">
                  {storeAddress}
                </p>
              )}
              {storePhone && (
                <p className="text-[11px] text-slate-600 font-mono font-medium">
                  No. WA: <span className="text-amber-800 font-bold">{storePhone}</span>
                </p>
              )}
            </div>

            <div className="text-right space-y-0.5">
              <div className="inline-block px-2.5 py-0.5 bg-amber-100 text-amber-900 font-mono font-extrabold text-[11px] rounded border border-amber-300 uppercase">
                NOTA PENJUALAN
              </div>
              <p className="text-xs font-mono font-extrabold text-slate-900 pt-0.5">
                {sale.invoiceNo}
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                Tanggal: {formatToDDMMYYYY(sale.date)}
              </p>
            </div>
          </div>

          {/* Customer & Payment Info Grid (Frame Abu-abu Tipis) */}
          <div className="grid grid-cols-2 gap-4 text-xs bg-slate-100/90 p-3.5 rounded-xl border border-slate-300/80">
            <div>
              <span className="text-slate-500 block font-semibold text-[11px]">Kepada Yth:</span>
              <span className="font-extrabold text-slate-900 text-xs block">{sale.customerName}</span>
              {sale.customerPhone && <span className="text-slate-600 font-mono text-[11px] block">Telp: {sale.customerPhone}</span>}
            </div>
            <div className="text-right space-y-1">
              <div>
                <span className="text-slate-500 text-[11px]">Status Pembayaran: </span>
                <span className={`font-extrabold font-mono text-[11px] px-2 py-0.5 rounded ${
                  sale.paymentStatus === 'Lunas' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}>
                  {sale.paymentStatus}
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-[11px]">Metode: </span>
                <span className="font-bold text-slate-800 text-[11px]">{sale.paymentMethod}</span>
              </div>
              {sale.dueDate && (
                <div>
                  <span className="text-slate-500 text-[11px]">Jatuh Tempo: </span>
                  <span className="font-mono font-bold text-amber-700 text-[11px]">{formatToDDMMYYYY(sale.dueDate)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Table Items (Jarak Perbaris Merapat & Tanpa Kode SKU) */}
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-300 text-xs text-slate-800 font-extrabold bg-slate-100">
                <th className="py-1.5 px-2.5">No</th>
                <th className="py-1.5 px-2.5">Nama Bahan / Barang</th>
                <th className="py-1.5 px-2.5 text-right">Qty / Satuan</th>
                <th className="py-1.5 px-2.5 text-right">Harga Satuan</th>
                <th className="py-1.5 px-2.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs font-mono">
              {sale.items.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  <td className="py-1.5 px-2.5 text-slate-500">{idx + 1}</td>
                  <td className="py-1.5 px-2.5 font-sans font-bold text-slate-900">
                    {item.productName}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-bold text-slate-800">
                    {item.qty} {item.unit}
                  </td>
                  <td className="py-1.5 px-2.5 text-right text-slate-700">
                    {formatRupiah(item.sellPrice)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-extrabold text-slate-900">
                    {formatRupiah(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals & Notes */}
          <div className="grid grid-cols-2 gap-6 pt-3 border-t border-slate-300">
            <div className="text-xs space-y-1.5">
              <span className="font-bold text-slate-700 block">Catatan Toko / Pengiriman:</span>
              <p className="p-2.5 bg-slate-50 rounded-lg text-slate-600 border border-slate-200 text-[11px] italic min-h-[50px]">
                {sale.notes || defaultNotes || '-'}
              </p>
            </div>

            <div className="space-y-1 text-xs font-mono text-right">
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>Subtotal:</span>
                <span>{formatRupiah(sale.subtotal)}</span>
              </div>
              {sale.discountTotal > 0 && (
                <div className="flex justify-between py-0.5 text-amber-700 font-bold">
                  <span>Diskon:</span>
                  <span>- {formatRupiah(sale.discountTotal)}</span>
                </div>
              )}
              <div className="flex justify-between py-1.5 border-t-2 border-slate-900 font-bold text-sm text-slate-900 font-sans">
                <span>TOTAL AKHIR:</span>
                <span className="font-mono text-amber-600 font-extrabold">{formatRupiah(sale.total)}</span>
              </div>
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>Bayar:</span>
                <span>{formatRupiah(sale.paidAmount)}</span>
              </div>
              {sale.changeAmount > 0 && (
                <div className="flex justify-between py-0.5 text-emerald-700 font-bold">
                  <span>Kembali:</span>
                  <span>{formatRupiah(sale.changeAmount)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-4 pt-6 text-center text-[11px] text-slate-500 border-t border-slate-300">
            <div>
              <p>Penerima / Pembeli</p>
              <div className="h-12"></div>
              <p className="font-bold text-slate-800">( {sale.customerName.slice(0, 20)} )</p>
            </div>
            <div>
              <p>Kurir / Pengirim</p>
              <div className="h-12"></div>
              <p className="font-bold text-slate-800">( .............................. )</p>
            </div>
            <div>
              <p>Hormat Kami (Kasir)</p>
              <div className="h-12"></div>
              <p className="font-bold text-slate-800">( {cashierSig} )</p>
            </div>
          </div>

          {/* Footer Store Note */}
          {invoiceFooter && (
            <div className="text-center pt-3 text-[10px] text-slate-500 font-mono border-t border-dashed border-slate-200">
              {invoiceFooter}
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
