-- =====================================================================
-- SCRIPT TABEL AUTENTIKASI (HALAMAN LOGIN & BUAT AKUN)
-- Aplikasi: Toko Bahan Tas
-- Engine: MySQL 8.0+ / MariaDB 10.4+ (InnoDB, utf8mb4)
-- =====================================================================

-- Pastikan sudah memilih database aktif Anda sebelum menjalankan script ini,
-- misalnya: USE `tb_bahantas`;

-- ---------------------------------------------------------------------
-- 1. TABEL PENGGUNA / AKUN (USERS)
-- Menyimpan akun untuk Halaman Login dan Buat Akun.
-- Password disimpan dalam bentuk hash scrypt (format: scrypt$<salt>$<hash>).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(50) NOT NULL,
  `full_name` VARCHAR(120) NOT NULL COMMENT 'Nama lengkap pengguna',
  `username` VARCHAR(50) NOT NULL COMMENT 'Username unik untuk login',
  `email` VARCHAR(150) NOT NULL COMMENT 'Email unik untuk login',
  `phone` VARCHAR(30) DEFAULT NULL COMMENT 'Nomor HP / WhatsApp',
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'Hash password (scrypt + salt acak)',
  `role` ENUM('owner', 'admin', 'kasir', 'gudang') NOT NULL DEFAULT 'kasir' COMMENT 'Hak akses pengguna',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = Aktif, 0 = Nonaktif',
  `last_login_at` DATETIME DEFAULT NULL COMMENT 'Waktu login terakhir',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role` (`role`),
  KEY `idx_users_is_active` (`is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. TABEL SESI LOGIN AKTIF (USER SESSIONS)
-- Menyimpan hash SHA-256 dari token Bearer agar sesi bisa diverifikasi
-- di server dan dicabut (revoke) saat pengguna klik Keluar / Logout.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id` VARCHAR(50) NOT NULL,
  `user_id` VARCHAR(50) NOT NULL,
  `token_hash` CHAR(64) NOT NULL COMMENT 'SHA-256 hex digest dari session token',
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL COMMENT 'Waktu kedaluwarsa sesi',
  `revoked_at` DATETIME DEFAULT NULL COMMENT 'Diisi saat user logout / sesi dicabut',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_sessions_token_hash` (`token_hash`),
  KEY `idx_user_sessions_user_id` (`user_id`),
  KEY `idx_user_sessions_expires_at` (`expires_at`),
  CONSTRAINT `fk_user_sessions_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. TABEL RIWAYAT AKTIVITAS LOGIN & PENDAFTARAN (AUTH LOGIN LOGS)
-- Mencatat jejak audit pendaftaran akun, login berhasil/gagal, dan logout.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `auth_login_logs` (
  `id` BIGINT AUTO_INCREMENT NOT NULL,
  `user_id` VARCHAR(50) DEFAULT NULL,
  `identifier` VARCHAR(150) NOT NULL COMMENT 'Username atau email yang digunakan',
  `event_type` ENUM('login_success', 'login_failed', 'register', 'logout') NOT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `notes` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_auth_logs_user_id` (`user_id`),
  KEY `idx_auth_logs_event_type` (`event_type`),
  KEY `idx_auth_logs_created_at` (`created_at`),
  CONSTRAINT `fk_auth_logs_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- CATATAN KEAMANAN:
-- Akun pertama yang dibuat melalui menu "Buat Akun" pada halaman Login
-- akan otomatis terdaftar sebagai "owner" (Admin Utama) dengan password
-- yang di-hash secara aman (scrypt + salt acak) di server.
-- Akun berikutnya otomatis terdaftar dengan role default "kasir".
-- =====================================================================
