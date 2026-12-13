import React, { useState, useEffect } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  Lock,
  User,
  Mail,
  Phone,
  AlertCircle,
  CheckCircle2,
  Database,
  Loader2,
  RefreshCw,
  WifiOff,
  ArrowRight,
  UserPlus,
  LogIn,
  Power,
  ShoppingBag,
} from 'lucide-react';
import { AuthSessionResponse, AuthStatusResponse } from '../types';
import { api, NO_INTERNET_MESSAGE } from '../services/api';
import bahanTasPhoto from '../assets/images/toko_bahan_tas_1796972916994.jpg';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  onAuthSuccess: (session: AuthSessionResponse) => void;
  sessionNotice?: string | null;
}

type AuthMode = 'login' | 'register';

// 5 Titik Aksen Tema (tukar keluarga warna orange & amber di sini untuk ganti tema brand)
const LOGIN_ACCENT = {
  // (1) Ujung gradien latar belakang
  pageBgGradient: 'bg-gradient-to-br from-[#020617] via-[#0a0a0a] to-orange-950/65',
  // (2) Bola cahaya blur
  glowOrbPrimary: 'bg-orange-500/20',
  glowOrbSecondary: 'bg-amber-500/15',
  // (3) Garis aksen atas kartu
  cardTopBar: 'bg-gradient-to-r from-orange-500 via-amber-500 to-orange-400',
  // (4) Tab aktif
  activeTab: 'bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm',
  // (5) Tombol Login / Submit
  submitButton:
    'bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-white shadow-lg shadow-orange-500/25',
} as const;

export const LoginView: React.FC<LoginViewProps> = ({
  onAuthSuccess,
  sessionNotice,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [photoFailed, setPhotoFailed] = useState<boolean>(false);
  const [showExitConfirm, setShowExitConfirm] = useState<boolean>(false);
  const [hasExited, setHasExited] = useState<boolean>(false);

  // Login form state
  const [identifier, setIdentifier] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [showLoginPassword, setShowLoginPassword] = useState<boolean>(false);

  // Register (Buat Akun) form state
  const [fullName, setFullName] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [registerPassword, setRegisterPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showRegisterPassword, setShowRegisterPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState<boolean>(false);

  const loadAuthStatus = async () => {
    setIsCheckingStatus(true);
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      // Guide first-time setup smoothly to "Buat Akun" when no account exists yet
      if (status.connected && status.tablesReady && !status.hasUsers) {
        setMode('register');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  useEffect(() => {
    loadAuthStatus();
  }, []);

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier || !loginPassword) {
      setErrorMessage('Masukkan username atau email beserta password Anda.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await api.login({
        identifier: cleanIdentifier,
        password: loginPassword,
      });
      onAuthSuccess(session);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal masuk. Periksa kembali kredensial Anda.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanFullName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanFullName.length < 2) {
      setErrorMessage('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setErrorMessage('Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Masukkan alamat email yang valid.');
      return;
    }
    if (registerPassword.length < 8) {
      setErrorMessage('Password minimal 8 karakter untuk keamanan akun.');
      return;
    }
    if (registerPassword !== confirmPassword) {
      setErrorMessage('Konfirmasi password tidak sesuai dengan password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await api.register({
        fullName: cleanFullName,
        username: cleanUsername,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        password: registerPassword,
        confirmPassword,
      });
      onAuthSuccess(session);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal membuat akun baru.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPasswordLengthOk = registerPassword.length >= 8;
  const isPasswordMatch = confirmPassword.length > 0 && registerPassword === confirmPassword;
  const storeName = authStatus?.storeName || 'Toko Bahan Tas';
  const storeTagline = authStatus?.storeTagline || 'Sistem Manajemen & Kasir Toko Bahan Tas';
  const isOffline = !isCheckingStatus && authStatus !== null && !authStatus.connected;
  const isTablesMissing = !isCheckingStatus && Boolean(authStatus?.connected && !authStatus?.tablesReady);
  const isFirstAccountSetup = Boolean(authStatus?.connected && authStatus?.tablesReady && !authStatus?.hasUsers);

  const handleConfirmExit = () => {
    setIdentifier('');
    setLoginPassword('');
    setFullName('');
    setUsername('');
    setEmail('');
    setPhone('');
    setRegisterPassword('');
    setConfirmPassword('');
    setErrorMessage('');
    setShowExitConfirm(false);
    setHasExited(true);
    try {
      window.close();
    } catch {
      // Browser tab may prevent script-initiated close; exited screen remains shown
    }
  };

  if (hasExited) {
    return (
      <div
        className={`min-h-screen w-full flex items-center justify-center p-6 bg-[#020617] ${LOGIN_ACCENT.pageBgGradient} text-slate-100`}
      >
        <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] text-slate-900 shadow-2xl shadow-black/50 overflow-hidden">
          <div className={`h-1.5 w-full ${LOGIN_ACCENT.cardTopBar}`} />
          <div className="p-7 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center">
              <Power className="w-6 h-6 text-rose-600" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-slate-900">
                Anda Telah Keluar dari Aplikasi
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sesi <span className="font-semibold text-slate-800">{storeName}</span> telah ditutup dengan aman. Anda dapat menutup tab atau jendela browser sekarang.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setHasExited(false);
                loadAuthStatus();
              }}
              className={`w-full py-2.5 px-4 rounded-xl ${LOGIN_ACCENT.submitButton} text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer`}
            >
              <LogIn className="w-4 h-4" />
              <span>Buka Kembali Halaman Login</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen w-full grid grid-cols-1 md:grid-cols-12 bg-[#020617] ${LOGIN_ACCENT.pageBgGradient} text-slate-100 relative overflow-hidden`}
    >
      {/* (2) Bola Cahaya Blur Aksen (Ambient Glow Orbs) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full ${LOGIN_ACCENT.glowOrbPrimary} blur-3xl`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-28 left-1/3 w-96 h-96 rounded-full ${LOGIN_ACCENT.glowOrbSecondary} blur-3xl`}
      />

      {/* Left Brand & Operational Showcase Panel (~60% Dark Neutral Canvas) */}
      <section className="hidden md:flex md:col-span-5 flex-col justify-between p-5 lg:p-6 xl:p-8 bg-[#020617]/40 text-slate-100 border-r border-white/10 relative z-10 overflow-hidden">
        {/* Brand Identity */}
        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-white flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight text-white truncate">
              {storeName}
            </p>
            <p className="text-xs text-slate-400 truncate">
              {storeTagline}
            </p>
          </div>
        </div>

        {/* Visual Showcase Photo & Operational Overview */}
        <div className="relative space-y-3.5 my-auto py-3">
          {/* Full-Color Bag Materials Photograph */}
          <figure className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-2xl shadow-black/60">
            {!photoFailed ? (
              <img
                src={bahanTasPhoto}
                alt="Rak bahan-bahan tas seperti kulit sintetis, kain cordura, webbing, resleting, ring D, dan benang jahit"
                referrerPolicy="no-referrer"
                onError={() => setPhotoFailed(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-[#0a0a0a] flex flex-col items-center justify-center gap-2 p-6 text-center">
                <ShoppingBag className="w-10 h-10 text-slate-300" />
                <span className="text-sm font-semibold text-slate-200">
                  Toko Bahan Tas Lengkap
                </span>
              </div>
            )}
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#020617]/90 via-[#020617]/45 to-transparent px-4 pt-8 pb-2.5">
              <p className="text-xs font-semibold text-white">
                Pusat Bahan &amp; Aksesoris Pembuatan Tas
              </p>
              <p className="text-[11px] text-slate-300">
                Kulit Sintetis · Cordura &amp; Kanvas · Webbing · Resleting &amp; Ring
              </p>
            </figcaption>
          </figure>

          <div>
            <h1 className="text-lg lg:text-xl xl:text-2xl font-extrabold tracking-tight text-white leading-snug [text-wrap:balance]">
              Kontrol kasir, stok gudang, dan laba rugi dalam satu meja kerja.
            </h1>
          </div>
        </div>
      </section>

      {/* Right Authentication Workspace (~60% Dark Neutral Backdrop + ~30% Crisp White Card) */}
      <section className="md:col-span-7 flex flex-col min-h-screen relative z-10">
        
        {/* Minimal Top Utility Row */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-2.5">
          <div className="flex items-center gap-2.5 md:hidden min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 text-white flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <span className="text-sm font-extrabold text-white truncate">
              {storeName}
            </span>
          </div>

          <div className="hidden md:block text-xs text-slate-400">
            {authStatus?.connected ? (
              <span>Database MySQL terhubung · {authStatus.userCount} akun terdaftar</span>
            ) : isCheckingStatus ? (
              <span>Memeriksa koneksi database MySQL...</span>
            ) : (
              <span>Koneksi database terputus</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="login" />
          </div>
        </div>

        {/* Centered Pure White Card (~30% Structural Surface: #FFFFFF + #F8FAFC / #E2E8F0) */}
        <div className="flex-1 flex items-center justify-center px-4 sm:px-6 pb-5 pt-1">
          <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E2E8F0] text-slate-900 rounded-2xl shadow-2xl shadow-black/50 overflow-hidden">
            {/* (3) Garis Aksen Atas Kartu */}
            <div className={`h-1.5 w-full ${LOGIN_ACCENT.cardTopBar}`} />

            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Segmented Mode Control */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('login')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? LOGIN_ACCENT.activeTab
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Masuk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('register')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? LOGIN_ACCENT.activeTab
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Buat Akun</span>
                  </button>
                </div>

                <div className="space-y-0.5">
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900 leading-tight">
                    {mode === 'login' ? 'Masuk ke Dashboard Toko' : 'Buat Akun Baru'}
                  </h2>
                  <p className="text-xs text-slate-500 leading-snug">
                    {mode === 'login'
                      ? 'Gunakan username atau email yang terdaftar di database MySQL toko.'
                      : isFirstAccountSetup
                        ? 'Belum ada akun terdaftar. Akun pertama otomatis menjadi Owner (Admin Utama).'
                        : 'Daftarkan akun staf baru untuk mengakses aplikasi kasir dan stok.'}
                  </p>
                </div>
              </div>

              {/* Session Expired Notice (Semantic Blue) */}
              {sessionNotice && !errorMessage && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-2.5 text-xs text-blue-900">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                  <span>{sessionNotice}</span>
                </div>
              )}

              {/* Offline Notice (Semantic Red) */}
              {isOffline && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-red-900">
                    <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <div className="space-y-1">
                      <p className="font-bold">{authStatus?.error || NO_INTERNET_MESSAGE}</p>
                      <p className="text-red-700">
                        Login dan pendaftaran membutuhkan koneksi aktif ke database MySQL VPS Anda.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={loadAuthStatus}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Coba Hubungkan Ulang</span>
                  </button>
                </div>
              )}

              {/* Missing Auth Tables Notice (Semantic Blue) */}
              {isTablesMissing && (
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-blue-900">
                    <Database className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                    <div className="space-y-1">
                      <p className="font-bold">Tabel Login belum tersedia di MySQL</p>
                      <p className="text-blue-800">
                        Jalankan script SQL tabel <span className="font-mono">users</span>, <span className="font-mono">user_sessions</span>, dan <span className="font-mono">auth_login_logs</span> pada VPS MySQL Anda.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={loadAuthStatus}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] text-slate-700 hover:bg-[#F8FAFC] text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Cek Ulang</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Validation / Server Error (Semantic Red) */}
              {errorMessage && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Form Body */}
              {isCheckingStatus ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-center">
                  <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                  <p className="text-xs text-slate-500">
                    Menyiapkan koneksi autentikasi MySQL...
                  </p>
                </div>
              ) : mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Username atau Email
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-identifier"
                        type="text"
                        autoComplete="username"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="contoh: budi.kasir atau budi@toko.com"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Masukkan password Anda"
                        className="w-full pl-9 pr-10 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={showLoginPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* (5) Tombol Login */}
                  <button
                    type="submit"
                    disabled={isSubmitting || isOffline || isTablesMissing}
                    className={`w-full mt-1 py-2 px-4 rounded-xl ${LOGIN_ACCENT.submitButton} text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer`}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memverifikasi Akun...</span>
                      </>
                    ) : (
                      <>
                        <span>Masuk ke Aplikasi</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="pt-0.5 text-center text-xs text-slate-500">
                    Belum punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('register')}
                      className="font-semibold text-slate-900 hover:underline cursor-pointer"
                    >
                      Buat Akun Baru
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="reg-fullname"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Nama Lengkap
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-fullname"
                        type="text"
                        autoComplete="name"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="contoh: Hendra Wijaya"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="reg-username"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Username
                      </label>
                      <input
                        id="reg-username"
                        type="text"
                        autoComplete="username"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={username}
                        onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                        placeholder="hendra.toko"
                        className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="reg-phone"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        No. WA (Opsional)
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reg-phone"
                          type="tel"
                          autoComplete="tel"
                          disabled={isSubmitting || isOffline || isTablesMissing}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0812-xxxx-xxxx"
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Alamat Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-password"
                        type={showRegisterPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={registerPassword}
                        onChange={(e) => setRegisterPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full pl-9 pr-10 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegisterPassword((prev) => !prev)}
                        aria-label={showRegisterPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Konfirmasi Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reg-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        disabled={isSubmitting || isOffline || isTablesMissing}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi password Anda"
                        className="w-full pl-9 pr-10 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 disabled:opacity-60 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Live Password Checks (Semantic Green) */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        isPasswordLengthOk
                          ? 'text-emerald-600 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Minimal 8 karakter</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        isPasswordMatch
                          ? 'text-emerald-600 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Password cocok</span>
                    </span>
                  </div>

                  {/* (5) Tombol Submit */}
                  <button
                    type="submit"
                    disabled={isSubmitting || isOffline || isTablesMissing}
                    className={`w-full mt-1 py-2 px-4 rounded-xl ${LOGIN_ACCENT.submitButton} text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer`}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyimpan Akun...</span>
                      </>
                    ) : (
                      <>
                        <span>{isFirstAccountSetup ? 'Buat Akun Owner & Masuk' : 'Buat Akun & Masuk'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="pt-0.5 text-center text-xs text-slate-500">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('login')}
                      className="font-semibold text-slate-900 hover:underline cursor-pointer"
                    >
                      Masuk Sekarang
                    </button>
                  </div>
                </form>
              )}

              {/* Tombol Keluar Aplikasi */}
              <div className="pt-2.5 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(true)}
                  className="w-full py-2 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Power className="w-4 h-4" />
                  <span>Keluar Aplikasi</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Modal Konfirmasi Keluar Aplikasi */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          onClick={() => setShowExitConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 text-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Power className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Keluar dari Aplikasi?
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pastikan Anda sudah selesai menggunakan sistem sebelum menutup aplikasi.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmExit}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
