import React, { useState } from 'react';
import { Database, Copy, Download, Check, X, Terminal, ShieldCheck } from 'lucide-react';

export type SqlScriptTab = 'auth' | 'full';

interface SqlScriptModalProps {
  onClose: () => void;
  initialTab?: SqlScriptTab;
}

export const AUTH_MYSQL_SCHEMA_SCRIPT = `-- =====================================================================
-- SCRIPT TABEL AUTENTIKASI (HALAMAN LOGIN & BUAT AKUN)
-- Aplikasi: Toko Bahan Tas
-- Engine: MySQL 8.0+ / MariaDB 10.4+ (InnoDB, utf8mb4)
-- =====================================================================

-- Pastikan memilih database aktif Anda terlebih dahulu, misalnya:
-- USE \`tb_bahantas\`;

-- 1. TABEL PENGGUNA / AKUN (USERS)
-- Menyimpan data akun untuk Halaman Login & Buat Akun.
-- Password di-hash di server menggunakan scrypt + salt acak.
CREATE TABLE IF NOT EXISTS \`users\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`full_name\` VARCHAR(120) NOT NULL COMMENT 'Nama lengkap pengguna',
  \`username\` VARCHAR(50) NOT NULL COMMENT 'Username unik untuk login',
  \`email\` VARCHAR(150) NOT NULL COMMENT 'Email unik untuk login',
  \`phone\` VARCHAR(30) DEFAULT NULL COMMENT 'Nomor HP / WhatsApp',
  \`password_hash\` VARCHAR(255) NOT NULL COMMENT 'Hash password (scrypt$salt$hash)',
  \`role\` ENUM('owner', 'admin', 'kasir', 'gudang') NOT NULL DEFAULT 'kasir',
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = Aktif, 0 = Nonaktif',
  \`last_login_at\` DATETIME DEFAULT NULL COMMENT 'Waktu login terakhir',
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_users_username\` (\`username\`),
  UNIQUE KEY \`uq_users_email\` (\`email\`),
  KEY \`idx_users_role\` (\`role\`),
  KEY \`idx_users_is_active\` (\`is_active\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. TABEL SESI LOGIN AKTIF (USER SESSIONS)
-- Menyimpan hash SHA-256 token sesi Bearer untuk verifikasi server & logout.
CREATE TABLE IF NOT EXISTS \`user_sessions\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`user_id\` VARCHAR(50) NOT NULL,
  \`token_hash\` CHAR(64) NOT NULL COMMENT 'SHA-256 hex digest dari session token',
  \`user_agent\` VARCHAR(255) DEFAULT NULL,
  \`ip_address\` VARCHAR(64) DEFAULT NULL,
  \`expires_at\` DATETIME NOT NULL,
  \`revoked_at\` DATETIME DEFAULT NULL,
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_user_sessions_token_hash\` (\`token_hash\`),
  KEY \`idx_user_sessions_user_id\` (\`user_id\`),
  KEY \`idx_user_sessions_expires_at\` (\`expires_at\`),
  CONSTRAINT \`fk_user_sessions_user\`
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. TABEL RIWAYAT AKTIVITAS LOGIN & BUAT AKUN (AUTH LOGIN LOGS)
-- Mencatat jejak audit pendaftaran akun, login berhasil/gagal, dan logout.
CREATE TABLE IF NOT EXISTS \`auth_login_logs\` (
  \`id\` BIGINT AUTO_INCREMENT NOT NULL,
  \`user_id\` VARCHAR(50) DEFAULT NULL,
  \`identifier\` VARCHAR(150) NOT NULL COMMENT 'Username atau email yang dipakai',
  \`event_type\` ENUM('login_success', 'login_failed', 'register', 'logout') NOT NULL,
  \`ip_address\` VARCHAR(64) DEFAULT NULL,
  \`user_agent\` VARCHAR(255) DEFAULT NULL,
  \`notes\` VARCHAR(255) DEFAULT NULL,
  \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_auth_logs_user_id\` (\`user_id\`),
  KEY \`idx_auth_logs_event_type\` (\`event_type\`),
  KEY \`idx_auth_logs_created_at\` (\`created_at\`),
  CONSTRAINT \`fk_auth_logs_user\`
    FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

const MYSQL_SCHEMA_SCRIPT = `-- =====================================================================
-- SCRIPT DATABASE MYSQL TOKO BAHAN TAS (SCHEMA LENGKAP & SEED DATA)
-- Digunakan untuk instalasi di VPS / Server MySQL (MariaDB / MySQL 8.0+)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS \`toko_bahan_tas\`
  CHARACTER SET utf8mb4 
  COLLATE utf8mb4_unicode_ci;

USE \`toko_bahan_tas\`;

-- 1. TABEL SUPPLIER (DISTRIBUTOR / PEMASOK)
CREATE TABLE IF NOT EXISTS \`suppliers\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`code\` VARCHAR(30) UNIQUE DEFAULT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) DEFAULT NULL,
  \`address\` TEXT DEFAULT NULL,
  \`contact_person\` VARCHAR(100) DEFAULT NULL,
  \`notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. TABEL PELANGGAN & KONTRAKTOR (CUSTOMERS)
CREATE TABLE IF NOT EXISTS \`customers\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`name\` VARCHAR(150) NOT NULL,
  \`phone\` VARCHAR(30) DEFAULT NULL,
  \`address\` TEXT DEFAULT NULL,
  \`debt_balance\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. TABEL MASTER BAHAN TAS (PRODUCTS)
CREATE TABLE IF NOT EXISTS \`products\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`sku\` VARCHAR(50) NOT NULL UNIQUE,
  \`barcode\` VARCHAR(50) DEFAULT NULL UNIQUE,
  \`name\` VARCHAR(200) NOT NULL,
  \`category\` VARCHAR(100) NOT NULL DEFAULT 'Lain-lain',
  \`unit\` VARCHAR(50) NOT NULL DEFAULT 'Pcs',
  \`buy_price\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`sell_price\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`stock\` INT NOT NULL DEFAULT 0,
  \`min_stock\` INT NOT NULL DEFAULT 10,
  \`supplier_id\` VARCHAR(50) DEFAULT NULL,
  \`location\` VARCHAR(100) DEFAULT 'Gudang Utama',
  \`description\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_sku\` (\`sku\`),
  KEY \`idx_category\` (\`category\`),
  CONSTRAINT \`fk_products_supplier\` FOREIGN KEY (\`supplier_id\`) REFERENCES \`suppliers\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. TABEL TRANSAKSI PEMBELIAN SUPPLIER
CREATE TABLE IF NOT EXISTS \`purchase_transactions\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`purchase_no\` VARCHAR(50) NOT NULL UNIQUE,
  \`date\` DATE NOT NULL,
  \`supplier_id\` VARCHAR(50) NOT NULL,
  \`supplier_name\` VARCHAR(150) NOT NULL,
  \`subtotal\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`shipping_cost\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`total\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`payment_status\` ENUM('Lunas', 'Utang') NOT NULL DEFAULT 'Lunas',
  \`status\` ENUM('Selesai', 'Proses', 'Batal') NOT NULL DEFAULT 'Selesai',
  \`notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_purchase_no\` (\`purchase_no\`),
  CONSTRAINT \`fk_purchases_supplier\` FOREIGN KEY (\`supplier_id\`) REFERENCES \`suppliers\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. TABEL RINCIAN ITEM PEMBELIAN
CREATE TABLE IF NOT EXISTS \`purchase_items\` (
  \`id\` BIGINT AUTO_INCREMENT NOT NULL,
  \`purchase_id\` VARCHAR(50) NOT NULL,
  \`product_id\` VARCHAR(50) NOT NULL,
  \`product_sku\` VARCHAR(50) NOT NULL,
  \`product_name\` VARCHAR(200) NOT NULL,
  \`unit\` VARCHAR(20) NOT NULL,
  \`buy_price\` DECIMAL(15, 2) NOT NULL,
  \`qty\` INT NOT NULL DEFAULT 1,
  \`subtotal\` DECIMAL(15, 2) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_purchase_id\` (\`purchase_id\`),
  CONSTRAINT \`fk_purchase_items_parent\` FOREIGN KEY (\`purchase_id\`) REFERENCES \`purchase_transactions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. TABEL TRANSAKSI PENJUALAN KASIR
CREATE TABLE IF NOT EXISTS \`sale_transactions\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`invoice_no\` VARCHAR(50) NOT NULL UNIQUE,
  \`date\` DATE NOT NULL,
  \`customer_id\` VARCHAR(50) DEFAULT NULL,
  \`customer_name\` VARCHAR(150) NOT NULL DEFAULT 'Pelanggan Umum / Cash',
  \`customer_phone\` VARCHAR(30) DEFAULT NULL,
  \`subtotal\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`discount_total\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`tax\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`total\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`paid_amount\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`change_amount\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`payment_method\` ENUM('Tunai', 'QRIS', 'Transfer Bank', 'Tempo (Piutang)') NOT NULL DEFAULT 'Tunai',
  \`payment_status\` ENUM('Lunas', 'Piutang') NOT NULL DEFAULT 'Lunas',
  \`due_date\` DATE DEFAULT NULL,
  \`notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_invoice_no\` (\`invoice_no\`),
  CONSTRAINT \`fk_sales_customer\` FOREIGN KEY (\`customer_id\`) REFERENCES \`customers\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. TABEL RINCIAN ITEM PENJUALAN
CREATE TABLE IF NOT EXISTS \`sale_items\` (
  \`id\` BIGINT AUTO_INCREMENT NOT NULL,
  \`sale_id\` VARCHAR(50) NOT NULL,
  \`product_id\` VARCHAR(50) NOT NULL,
  \`product_sku\` VARCHAR(50) NOT NULL,
  \`product_name\` VARCHAR(200) NOT NULL,
  \`unit\` VARCHAR(20) NOT NULL,
  \`buy_price\` DECIMAL(15, 2) NOT NULL,
  \`sell_price\` DECIMAL(15, 2) NOT NULL,
  \`qty\` INT NOT NULL DEFAULT 1,
  \`discount_per_unit\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`subtotal\` DECIMAL(15, 2) NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`idx_sale_id\` (\`sale_id\`),
  CONSTRAINT \`fk_sale_items_parent\` FOREIGN KEY (\`sale_id\`) REFERENCES \`sale_transactions\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. TABEL KARTU STOK & MUTASI BARANG
CREATE TABLE IF NOT EXISTS \`stock_mutations\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`date\` DATE NOT NULL,
  \`product_id\` VARCHAR(50) NOT NULL,
  \`product_name\` VARCHAR(200) NOT NULL,
  \`unit\` VARCHAR(20) NOT NULL,
  \`type\` ENUM('masuk', 'keluar', 'penyesuaian') NOT NULL,
  \`qty\` INT NOT NULL,
  \`stock_before\` INT NOT NULL,
  \`stock_after\` INT NOT NULL,
  \`reference_no\` VARCHAR(50) NOT NULL,
  \`notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`idx_mutation_product\` (\`product_id\`),
  CONSTRAINT \`fk_mutations_product\` FOREIGN KEY (\`product_id\`) REFERENCES \`products\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. TABEL PENGELUARAN OPERASIONAL
CREATE TABLE IF NOT EXISTS \`operational_expenses\` (
  \`id\` VARCHAR(50) NOT NULL,
  \`date\` DATE NOT NULL,
  \`category\` ENUM(
    'Gaji Pegawai','Bensin & Transport Pengiriman','Listrik & Air',
    'Maintenance Armada/Truk','Sewa Tempat','Lain-lain'
  ) NOT NULL DEFAULT 'Lain-lain',
  \`amount\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  \`description\` TEXT NOT NULL,
  \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

${AUTH_MYSQL_SCHEMA_SCRIPT}`;

export const SqlScriptModal: React.FC<SqlScriptModalProps> = ({
  onClose,
  initialTab = 'auth',
}) => {
  const [activeTab, setActiveTab] = useState<SqlScriptTab>(initialTab);
  const [copied, setCopied] = useState(false);

  const activeScript = activeTab === 'auth' ? AUTH_MYSQL_SCHEMA_SCRIPT : MYSQL_SCHEMA_SCRIPT;
  const downloadFilename = activeTab === 'auth' ? 'auth_schema.sql' : 'schema.sql';
  const importCommand =
    activeTab === 'auth'
      ? 'mysql -u your_mysql_user -p your_database_name < auth_schema.sql'
      : 'mysql -u root -p < schema.sql';

  const handleCopy = () => {
    navigator.clipboard.writeText(activeScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([activeScript], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', downloadFilename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 w-full max-w-3xl rounded-2xl shadow-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 my-8">
        
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              {activeTab === 'auth' ? <ShieldCheck className="w-5 h-5" /> : <Database className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {activeTab === 'auth'
                  ? 'Script SQL Tabel Login & Buat Akun (MySQL)'
                  : 'Script Database MySQL Lengkap (schema.sql)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeTab === 'auth'
                  ? 'Tabel users, user_sessions, dan auth_login_logs untuk autentikasi di VPS MySQL'
                  : 'Struktur lengkap seluruh tabel operasional toko dan autentikasi'}
              </p>
            </div>
          </div>
          
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal script SQL"
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 dark:text-slate-400 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Script Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                setActiveTab('auth');
                setCopied(false);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'auth'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Tabel Login & Buat Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('full');
                setCopied(false);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'full'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Seluruh Database Toko
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin!' : 'Salin SQL'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download {downloadFilename}</span>
            </button>
          </div>
        </div>

        {/* Command Tip */}
        <div className="p-3 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs font-mono">
          <Terminal className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-slate-700 dark:text-slate-300 font-sans font-medium">Perintah Impor VPS:</span>
          <code className="bg-slate-900 text-emerald-400 px-2.5 py-1 rounded-lg text-[11px] font-semibold">
            {importCommand}
          </code>
        </div>

        {/* Code Preview Box */}
        <div className="relative rounded-xl border border-slate-800 bg-slate-950 p-4 max-h-[360px] overflow-y-auto custom-scrollbar font-mono text-[11px] text-emerald-300 leading-relaxed">
          <pre>{activeScript}</pre>
        </div>

        {/* Modal Footer */}
        <div className="pt-1 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tabel mencakup <span className="font-mono text-slate-700 dark:text-slate-300">users</span> ·{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">user_sessions</span> ·{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">auth_login_logs</span>
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>

      </div>
    </div>
  );
};
