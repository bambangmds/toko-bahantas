-- =====================================================================
-- SCRIPT DATABASE MYSQL PRODUKSI TOKO BAHAN TAS
-- Beserta Contoh Data Lengkap (Sample Seed Data)
-- Digunakan untuk instalasi di VPS / Server MySQL (MariaDB / MySQL 8.0+)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `toko_bahan_tas`
  CHARACTER SET utf8mb4 
  COLLATE utf8mb4_unicode_ci;

USE `toko_bahan_tas`;

-- ---------------------------------------------------------------------
-- 1. TABEL SUPPLIER (DISTRIBUTOR / PEMASOK)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` VARCHAR(50) NOT NULL,
  `code` VARCHAR(30) UNIQUE DEFAULT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `contact_person` VARCHAR(100) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. TABEL PELANGGAN & KONTRAKTOR (CUSTOMERS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `customers` (
  `id` VARCHAR(50) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `phone` VARCHAR(30) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `debt_balance` DECIMAL(15, 2) NOT NULL DEFAULT 0.00 COMMENT 'Saldo Utang/Piutang Pelanggan',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Status Aktif Pelanggan (1=Aktif, 0=Nonaktif)',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. TABEL MASTER BARANG MATERIAL (PRODUCTS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(50) NOT NULL,
  `sku` VARCHAR(50) NOT NULL UNIQUE,
  `barcode` VARCHAR(50) DEFAULT NULL UNIQUE,
  `name` VARCHAR(200) NOT NULL,
  `category` ENUM(
    'Semen & Aditif',
    'Besi & Baja',
    'Pipa & Fitting',
    'Cat & Pelapis',
    'Kayu & Triplek',
    'Pasir & Batu',
    'Alat Pertukangan',
    'Kelistrikan',
    'Sanitasi & Atap',
    'Lain-lain'
  ) NOT NULL DEFAULT 'Lain-lain',
  `unit` ENUM(
    'Sak',
    'Batang',
    'Meter',
    'Lembar',
    'Kubik',
    'Colt',
    'Dus',
    'Roll',
    'Pcs',
    'Kg',
    'Kaleng',
    'Galon',
    'Set'
  ) NOT NULL DEFAULT 'Pcs',
  `buy_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00 COMMENT 'HPP / Harga Beli',
  `sell_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00 COMMENT 'Harga Jual Toko',
  `stock` INT NOT NULL DEFAULT 0,
  `min_stock` INT NOT NULL DEFAULT 10,
  `supplier_id` VARCHAR(50) DEFAULT NULL,
  `location` VARCHAR(100) DEFAULT 'Gudang Utama',
  `description` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sku` (`sku`),
  KEY `idx_category` (`category`),
  KEY `idx_supplier_id` (`supplier_id`),
  CONSTRAINT `fk_products_supplier` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. TABEL TRANSAKSI PEMBELIAN SUPPLIER (PURCHASE TRANSACTIONS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_transactions` (
  `id` VARCHAR(50) NOT NULL,
  `purchase_no` VARCHAR(50) NOT NULL UNIQUE COMMENT 'Nomor PO Pembelian',
  `date` DATE NOT NULL,
  `supplier_id` VARCHAR(50) NOT NULL,
  `supplier_name` VARCHAR(150) NOT NULL,
  `subtotal` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `shipping_cost` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `total` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `payment_status` ENUM('Lunas', 'Utang') NOT NULL DEFAULT 'Lunas',
  `status` ENUM('Selesai', 'Proses', 'Batal') NOT NULL DEFAULT 'Selesai',
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase_no` (`purchase_no`),
  KEY `idx_purchase_date` (`date`),
  CONSTRAINT `fk_purchases_supplier` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. TABEL RINCIAN ITEM PEMBELIAN (PURCHASE ITEMS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_items` (
  `id` BIGINT AUTO_INCREMENT NOT NULL,
  `purchase_id` VARCHAR(50) NOT NULL,
  `product_id` VARCHAR(50) NOT NULL,
  `product_sku` VARCHAR(50) NOT NULL,
  `product_name` VARCHAR(200) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `buy_price` DECIMAL(15, 2) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `subtotal` DECIMAL(15, 2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_purchase_id` (`purchase_id`),
  KEY `idx_product_id` (`product_id`),
  CONSTRAINT `fk_purchase_items_parent` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_transactions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_purchase_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. TABEL TRANSAKSI PENJUALAN KASIR (SALE TRANSACTIONS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `sale_transactions` (
  `id` VARCHAR(50) NOT NULL,
  `invoice_no` VARCHAR(50) NOT NULL UNIQUE COMMENT 'Nomor Nota Penjualan',
  `date` DATE NOT NULL,
  `customer_id` VARCHAR(50) DEFAULT NULL,
  `customer_name` VARCHAR(150) NOT NULL DEFAULT 'Pelanggan Umum / Cash',
  `customer_phone` VARCHAR(30) DEFAULT NULL,
  `subtotal` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `discount_total` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `tax` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `total` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `paid_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `change_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `payment_method` ENUM('Tunai', 'QRIS', 'Transfer Bank', 'Tempo (Piutang)') NOT NULL DEFAULT 'Tunai',
  `payment_status` ENUM('Lunas', 'Piutang') NOT NULL DEFAULT 'Lunas',
  `due_date` DATE DEFAULT NULL COMMENT 'Tanggal Jatuh Tempo untuk Tempo/Piutang',
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_invoice_no` (`invoice_no`),
  KEY `idx_sale_date` (`date`),
  KEY `idx_customer_id` (`customer_id`),
  CONSTRAINT `fk_sales_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 7. TABEL RINCIAN ITEM PENJUALAN (SALE ITEMS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `sale_items` (
  `id` BIGINT AUTO_INCREMENT NOT NULL,
  `sale_id` VARCHAR(50) NOT NULL,
  `product_id` VARCHAR(50) NOT NULL,
  `product_sku` VARCHAR(50) NOT NULL,
  `product_name` VARCHAR(200) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `buy_price` DECIMAL(15, 2) NOT NULL COMMENT 'HPP saat barang dijual',
  `sell_price` DECIMAL(15, 2) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `discount_per_unit` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `subtotal` DECIMAL(15, 2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_sale_id` (`sale_id`),
  KEY `idx_product_id` (`product_id`),
  CONSTRAINT `fk_sale_items_parent` FOREIGN KEY (`sale_id`) REFERENCES `sale_transactions` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_sale_items_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 8. TABEL KARTU STOK & MUTASI BARANG (STOCK MUTATIONS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `stock_mutations` (
  `id` VARCHAR(50) NOT NULL,
  `date` DATE NOT NULL,
  `product_id` VARCHAR(50) NOT NULL,
  `product_name` VARCHAR(200) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `type` ENUM('masuk', 'keluar', 'penyesuaian') NOT NULL,
  `qty` INT NOT NULL,
  `stock_before` INT NOT NULL,
  `stock_after` INT NOT NULL,
  `reference_no` VARCHAR(50) NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mutation_product` (`product_id`),
  CONSTRAINT `fk_mutations_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 9. TABEL PENGELUARAN OPERASIONAL (OPERATIONAL EXPENSES)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `operational_expenses` (
  `id` VARCHAR(50) NOT NULL,
  `date` DATE NOT NULL,
  `category` ENUM(
    'Gaji Pegawai',
    'Bensin & Transport Pengiriman',
    'Listrik & Air',
    'Maintenance Armada/Truk',
    'Sewa Tempat',
    'Lain-lain'
  ) NOT NULL DEFAULT 'Lain-lain',
  `amount` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `description` TEXT NOT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_expense_date` (`date`),
  KEY `idx_expense_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 10. VIEW REKAPITULASI LABA RUGI HARIAN (VIEW FINANSIAL)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW `v_laporan_laba_rugi_harian` AS
SELECT 
  s.date AS `tanggal`,
  COALESCE(SUM(s.total), 0) AS `total_omzet_penjualan`,
  COALESCE(SUM(si.cogs), 0) AS `total_hpp`,
  COALESCE(SUM(s.total) - SUM(si.cogs), 0) AS `laba_kotor`,
  COALESCE(e.total_beban, 0) AS `total_beban_operasional`,
  COALESCE((SUM(s.total) - SUM(si.cogs)) - COALESCE(e.total_beban, 0), 0) AS `laba_bersih`
FROM `sale_transactions` s
LEFT JOIN (
  SELECT `sale_id`, SUM(`buy_price` * `qty`) AS `cogs`
  FROM `sale_items`
  GROUP BY `sale_id`
) si ON s.`id` = si.`sale_id`
LEFT JOIN (
  SELECT `date`, SUM(`amount`) AS `total_beban`
  FROM `operational_expenses`
  GROUP BY `date`
) e ON s.`date` = e.`date`
GROUP BY s.`date`;

-- ---------------------------------------------------------------------
-- 11. TABEL PENGGUNA / AKUN LOGIN & BUAT AKUN (USERS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(120) NOT NULL COMMENT 'Nama lengkap pengguna',
  `username` VARCHAR(50) NOT NULL COMMENT 'Username unik untuk login',
  `email` VARCHAR(150) NOT NULL COMMENT 'Email unik untuk login',
  `phone` VARCHAR(30) DEFAULT NULL COMMENT 'Nomor HP / WhatsApp',
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'Hash password (scrypt + salt acak)',
  `role` ENUM('owner', 'admin', 'kasir', 'gudang') NOT NULL DEFAULT 'kasir',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `last_login_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role` (`role`),
  KEY `idx_users_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 12. TABEL SESI LOGIN AKTIF (USER SESSIONS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id` VARCHAR(50) NOT NULL,
  `user_id` VARCHAR(50) NOT NULL,
  `token_hash` CHAR(64) NOT NULL COMMENT 'SHA-256 hex digest dari session token',
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_sessions_token_hash` (`token_hash`),
  KEY `idx_user_sessions_user_id` (`user_id`),
  KEY `idx_user_sessions_expires_at` (`expires_at`),
  CONSTRAINT `fk_user_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 13. TABEL RIWAYAT AKTIVITAS LOGIN & BUAT AKUN (AUTH LOGIN LOGS)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auth_login_logs` (
  `id` BIGINT AUTO_INCREMENT NOT NULL,
  `user_id` VARCHAR(50) DEFAULT NULL,
  `identifier` VARCHAR(150) NOT NULL,
  `event_type` ENUM('login_success', 'login_failed', 'register', 'logout') NOT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `notes` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_auth_logs_user_id` (`user_id`),
  KEY `idx_auth_logs_event_type` (`event_type`),
  KEY `idx_auth_logs_created_at` (`created_at`),
  CONSTRAINT `fk_auth_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 14. TABEL INVENTARIS & ASET TOKO (INVENTORIES)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `inventories` (
  `id` VARCHAR(50) NOT NULL,
  `code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Peralatan Toko',
  `brand_model` VARCHAR(150) DEFAULT NULL,
  `serial_no` VARCHAR(100) DEFAULT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `unit` VARCHAR(50) NOT NULL DEFAULT 'Unit',
  `condition_status` ENUM('Baik', 'Rusak Ringan', 'Rusak Berat', 'Perbaikan', 'Hilang / Afkir') NOT NULL DEFAULT 'Baik',
  `location` VARCHAR(120) DEFAULT 'Area Toko',
  `pic_name` VARCHAR(100) DEFAULT NULL,
  `purchase_date` DATE DEFAULT NULL,
  `last_opname_date` DATE DEFAULT NULL,
  `acquisition_price` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  `source_opname_ref` VARCHAR(80) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_by` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_inventories_code` (`code`),
  KEY `idx_inventories_category` (`category`),
  KEY `idx_inventories_condition` (`condition_status`),
  KEY `idx_inventories_opname_date` (`last_opname_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- SEED DATA (CONTOH DATA LENGKAP UNTUK TESTING)
-- =====================================================================

-- 1. INSERT DATA SUPPLIER
INSERT INTO `suppliers` (`id`, `code`, `name`, `phone`, `address`, `contact_person`, `notes`) VALUES
('sup-1', 'SUP-001', 'PT Semen Gresik Indonesia', '0812-3456-7890', 'Jl. Industri Gresik No. 45, Jawa Timur', 'Bpk. Hendra Sutrisno', 'Distributor resmi Semen PCC 40kg & 50kg'),
('sup-2', 'SUP-002', 'CV Baja Utama SNI', '0813-9876-5432', 'Kawasan Industri Jababeka Cikarang, Bekasi', 'Ibu Rina Wati', 'Pemasok besi beton polos & ulir SNI'),
('sup-3', 'SUP-003', 'PT Rucika Pipe Industry', '0811-2233-4455', 'Jl. Raya Daan Mogot Km 18, Jakarta Barat', 'Bpk. Aris Wibowo', 'Paralon & fitting pipa PVC AW'),
('sup-4', 'SUP-004', 'Toko Cat Indah Makmur', '0857-1122-3344', 'Jl. Gatot Subroto No. 112, Bandung', 'Ko Ahui', 'Cat Dulux & Avian'),
('sup-5', 'SUP-005', 'Depo Pasir & Batu Kali Pak Slamet', '0821-6677-8899', 'Pangkalan Pasir Kali Progo, Magelang', 'Pak Slamet', 'Pengiriman armada truk engkel');

-- 2. INSERT DATA PELANGGAN
INSERT INTO `customers` (`id`, `name`, `phone`, `address`, `debt_balance`) VALUES
('cust-1', 'Pelanggan Umum / Cash', '-', '-', 0.00),
('cust-2', 'Mandor Budi (Kontraktor Perumahan)', '0812-9988-7766', 'Proyek Perum Graha Indah Blok C12', 4850000.00),
('cust-3', 'Pak Agus (Proyek Renovasi Ruko)', '0856-4433-2211', 'Jl. Ahmad Yani No. 88', 1250000.00),
('cust-4', 'Tukang Slamet (Proyek Pagar)', '0819-3344-5566', 'Kavling Green Village No. 4', 0.00);

-- 3. INSERT DATA MASTER BARANG MATERIAL
INSERT INTO `products` (`id`, `sku`, `barcode`, `name`, `category`, `unit`, `buy_price`, `sell_price`, `stock`, `min_stock`, `supplier_id`, `location`, `description`) VALUES
('prod-1', 'SMN-GRS-50', '8991001000501', 'Semen Gresik PCC 50 kg', 'Semen & Aditif', 'Sak', 62000.00, 72000.00, 145, 30, 'sup-1', 'Gudang A - Lapak Semen', 'Semen PCC berkualitas tinggi untuk cor & pondasi'),
('prod-2', 'SMN-3RD-40', '8991002000402', 'Semen Tiga Roda PCC 40 kg', 'Semen & Aditif', 'Sak', 53000.00, 61000.00, 80, 25, 'sup-1', 'Gudang A - Lapak Semen', 'Semen instan serbaguna hemat & kuat'),
('prod-3', 'BSI-POL-10', '8992001001012', 'Besi Beton Polos 10 mm SNI (12 Meter)', 'Besi & Baja', 'Batang', 74000.00, 88000.00, 18, 25, 'sup-2', 'Rak Besi Outdoor', 'Besi tulangan SNI sertifikat kencana'),
('prod-4', 'BSI-ULR-12', '8992001001212', 'Besi Beton Ulir 12 mm SNI (12 Meter)', 'Besi & Baja', 'Batang', 110000.00, 128000.00, 65, 20, 'sup-2', 'Rak Besi Outdoor', 'Besi ulir struktur kolom & cakar ayam'),
('prod-5', 'PPA-RCK-050', '8993001000504', 'Pipa PVC Rucika AW 1/2" (4 Meter)', 'Pipa & Fitting', 'Batang', 28000.00, 35000.00, 110, 20, 'sup-3', 'Rak Pipa B1', 'Pipa air bersih AW Rucika tekanan tinggi'),
('prod-6', 'PPA-RCK-075', '8993001000754', 'Pipa PVC Rucika AW 3/4" (4 Meter)', 'Pipa & Fitting', 'Batang', 36000.00, 45000.00, 8, 15, 'sup-3', 'Rak Pipa B1', 'Pipa PVC distribusi utama'),
('prod-7', 'CAT-DLX-05K', '8994001000505', 'Cat Tembok Dulux Weathershield Putih 5 kg', 'Cat & Pelapis', 'Galon', 245000.00, 285000.00, 22, 10, 'sup-4', 'Display Rak Cat Depan', 'Cat eksterior tahan cuaca ekstrem anti jamur'),
('prod-8', 'CAT-AVN-01K', '8994002000101', 'Cat Kayu & Besi Avian Hitam Doff 1 kg', 'Cat & Pelapis', 'Kaleng', 62000.00, 74000.00, 35, 8, 'sup-4', 'Display Rak Cat Depan', 'Cat alkyd enamel kilap tinggi tahan karat'),
('prod-9', 'KYU-TRP-09', '8995001000900', 'Triplek Meranti 9 mm (122 x 244 cm)', 'Kayu & Triplek', 'Lembar', 115000.00, 135000.00, 42, 15, 'sup-2', 'Gudang Kayu C', 'Plywood multiplek meranti padat bekisting'),
('prod-10', 'PSR-COR-COLT', '8996001000011', 'Pasir Cor Hitam Muntilan 1 Colt Diesel (~1.5 m3)', 'Pasir & Batu', 'Colt', 420000.00, 520000.00, 5, 2, 'sup-5', 'Lapak Pasir Depan', 'Pasir cor tajam kadar lumpur rendah cocok cor dak'),
('prod-11', 'BTU-BLH-COLT', '8996002000012', 'Batu Belah Kali Pondasi 1 Colt Diesel', 'Pasir & Batu', 'Colt', 380000.00, 470000.00, 4, 2, 'sup-5', 'Lapak Batu Kali', 'Batu gunung hitam padat untuk pondasi'),
('prod-12', 'ALT-CANGKUL', '8997001000123', 'Cangkul Baja Asli Gagang Kayu Jati', 'Alat Pertukangan', 'Pcs', 65000.00, 85000.00, 15, 5, 'sup-2', 'Rak Perkakas Kiri', 'Cangkul tajam garansi besi sepuh'),
('prod-13', 'SNG-GLM-020', '8998001000200', 'Seng Gelombang BJLS 0.20 Gajah (180 cm)', 'Sanitasi & Atap', 'Lembar', 48000.00, 58000.00, 90, 20, 'sup-2', 'Rak Seng Atap', 'Atap seng anti karat untuk gudang'),
('prod-14', 'KBL-NYM-2X15', '8999001000500', 'Kabel Eterna NYM 2 x 1.5 mm2 (Roll 50m)', 'Kelistrikan', 'Roll', 285000.00, 340000.00, 14, 5, 'sup-4', 'ETALASE Listrik 1', 'Kabel kawat tembaga murni SNI'),
('prod-15', 'KLS-TOT-001', '8993005000011', 'Kloset Jongkok TOTO CE7 White', 'Sanitasi & Atap', 'Set', 260000.00, 310000.00, 12, 4, 'sup-3', 'Gudang Sanitasi C', 'Kloset porselen putih mengkilap standar proyek');

-- 4. INSERT DATA TRANSAKSI PEMBELIAN SUPPLIER
INSERT INTO `purchase_transactions` (`id`, `purchase_no`, `date`, `supplier_id`, `supplier_name`, `subtotal`, `shipping_cost`, `total`, `payment_status`, `status`, `notes`) VALUES
('pur-201', 'PO-20261105-001', CURRENT_DATE() - INTERVAL 5 DAY, 'sup-1', 'PT Semen Gresik Indonesia', 8850000.00, 150000.00, 9000000.00, 'Lunas', 'Selesai', 'Pengiriman truk fuso pabrik gresik'),
('pur-202', 'PO-20261108-002', CURRENT_DATE() - INTERVAL 2 DAY, 'sup-2', 'CV Baja Utama SNI', 8950000.00, 200000.00, 9150000.00, 'Utang', 'Selesai', 'Pembayaran tempo 14 hari jatuh tempo');

-- 5. INSERT DATA ITEM PEMBELIAN
INSERT INTO `purchase_items` (`purchase_id`, `product_id`, `product_sku`, `product_name`, `unit`, `buy_price`, `qty`, `subtotal`) VALUES
('pur-201', 'prod-1', 'SMN-GRS-50', 'Semen Gresik PCC 50 kg', 'Sak', 62000.00, 100, 6200000.00),
('pur-201', 'prod-2', 'SMN-3RD-40', 'Semen Tiga Roda PCC 40 kg', 'Sak', 53000.00, 50, 2650000.00),
('pur-202', 'prod-4', 'BSI-ULR-12', 'Besi Beton Ulir 12 mm SNI (12 Meter)', 'Batang', 110000.00, 50, 5500000.00),
('pur-202', 'prod-9', 'KYU-TRP-09', 'Triplek Meranti 9 mm (122 x 244 cm)', 'Lembar', 115000.00, 30, 3450000.00);

-- 6. INSERT DATA TRANSAKSI PENJUALAN KASIR
INSERT INTO `sale_transactions` (`id`, `invoice_no`, `date`, `customer_id`, `customer_name`, `customer_phone`, `subtotal`, `discount_total`, `tax`, `total`, `paid_amount`, `change_amount`, `payment_method`, `payment_status`, `due_date`, `notes`) VALUES
('sale-101', 'INV-20261109-001', CURRENT_DATE() - INTERVAL 1 DAY, 'cust-2', 'Mandor Budi (Kontraktor Perumahan)', '0812-9988-7766', 4850000.00, 0.00, 0.00, 4850000.00, 0.00, 0.00, 'Tempo (Piutang)', 'Piutang', CURRENT_DATE() + INTERVAL 14 DAY, 'DP proyek 0%, pelunasan saat termin cair'),
('sale-102', 'INV-20261109-002', CURRENT_DATE() - INTERVAL 1 DAY, 'cust-4', 'Tukang Slamet', '0819-3344-5566', 358000.00, 8000.00, 0.00, 350000.00, 350000.00, 0.00, 'Tunai', 'Lunas', NULL, 'Diskon pelanggan langganan'),
('sale-103', 'INV-20261110-001', CURRENT_DATE(), 'cust-1', 'Pelanggan Umum / Cash', '-', 1760000.00, 0.00, 0.00, 1760000.00, 1800000.00, 40000.00, 'Transfer Bank', 'Lunas', NULL, 'Kirim alamat Jl. Kartini No. 15'),
('sale-104', 'INV-20261110-002', CURRENT_DATE(), 'cust-3', 'Pak Agus', '0856-4433-2211', 1025000.00, 15000.00, 0.00, 1010000.00, 1010000.00, 0.00, 'QRIS', 'Lunas', NULL, 'Pembayaran QRIS BCA terverifikasi');

-- 7. INSERT DATA ITEM PENJUALAN
INSERT INTO `sale_items` (`sale_id`, `product_id`, `product_sku`, `product_name`, `unit`, `buy_price`, `sell_price`, `qty`, `discount_per_unit`, `subtotal`) VALUES
('sale-101', 'prod-1', 'SMN-GRS-50', 'Semen Gresik PCC 50 kg', 'Sak', 62000.00, 72000.00, 30, 0.00, 2160000.00),
('sale-101', 'prod-3', 'BSI-POL-10', 'Besi Beton Polos 10 mm SNI (12 Meter)', 'Batang', 74000.00, 88000.00, 15, 0.00, 1320000.00),
('sale-101', 'prod-9', 'KYU-TRP-09', 'Triplek Meranti 9 mm (122 x 244 cm)', 'Lembar', 115000.00, 135000.00, 10, 0.00, 1370000.00),
('sale-102', 'prod-5', 'PPA-RCK-050', 'Pipa PVC Rucika AW 1/2" (4 Meter)', 'Batang', 28000.00, 35000.00, 6, 0.00, 210000.00),
('sale-102', 'prod-8', 'CAT-AVN-01K', 'Cat Kayu & Besi Avian Hitam Doff 1 kg', 'Kaleng', 62000.00, 74000.00, 2, 0.00, 148000.00),
('sale-103', 'prod-10', 'PSR-COR-COLT', 'Pasir Cor Hitam Muntilan 1 Colt Diesel (~1.5 m3)', 'Colt', 420000.00, 520000.00, 2, 0.00, 1040000.00),
('sale-103', 'prod-1', 'SMN-GRS-50', 'Semen Gresik PCC 50 kg', 'Sak', 62000.00, 72000.00, 10, 0.00, 720000.00),
('sale-104', 'prod-7', 'CAT-DLX-05K', 'Cat Tembok Dulux Weathershield Putih 5 kg', 'Galon', 245000.00, 285000.00, 3, 5000.00, 840000.00),
('sale-104', 'prod-12', 'ALT-CANGKUL', 'Cangkul Baja Asli Gagang Kayu Jati', 'Pcs', 65000.00, 85000.00, 2, 0.00, 170000.00);

-- 8. INSERT DATA MUTASI STOK
INSERT INTO `stock_mutations` (`id`, `date`, `product_id`, `product_name`, `unit`, `type`, `qty`, `stock_before`, `stock_after`, `reference_no`, `notes`) VALUES
('mut-1', CURRENT_DATE() - INTERVAL 5 DAY, 'prod-1', 'Semen Gresik PCC 50 kg', 'Sak', 'masuk', 100, 85, 185, 'PO-20261105-001', 'Restock Pembelian Supplier PT Semen Gresik'),
('mut-2', CURRENT_DATE() - INTERVAL 1 DAY, 'prod-1', 'Semen Gresik PCC 50 kg', 'Sak', 'keluar', 30, 185, 155, 'INV-20261109-001', 'Penjualan ke Mandor Budi'),
('mut-3', CURRENT_DATE(), 'prod-1', 'Semen Gresik PCC 50 kg', 'Sak', 'keluar', 10, 155, 145, 'INV-20261110-001', 'Penjualan Cash umum');

-- 9. INSERT DATA PENGELUARAN OPERASIONAL
INSERT INTO `operational_expenses` (`id`, `date`, `category`, `amount`, `description`) VALUES
('exp-1', CURRENT_DATE() - INTERVAL 7 DAY, 'Gaji Pegawai', 3500000.00, 'Gaji mingguan 3 kru toko & 2 supir armada pengiriman'),
('exp-2', CURRENT_DATE() - INTERVAL 4 DAY, 'Bensin & Transport Pengiriman', 650000.00, 'Bensin Solar truk engkel & pickup delivery material proyek'),
('exp-3', CURRENT_DATE() - INTERVAL 2 DAY, 'Listrik & Air', 420000.00, 'Tagihan listrik PLN toko & pompa air gudang'),
('exp-4', CURRENT_DATE() - INTERVAL 1 DAY, 'Maintenance Armada/Truk', 350000.00, 'Ganti oli & servis ban pickup GranMax toko');

-- =====================================================================
-- SELESAI IMPOR DENGAN SUCCESS
-- =====================================================================
