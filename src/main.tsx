import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker with automatic updates
registerSW({ immediate: true });

// In AI Studio iframe environments, HMR WebSockets are disabled by design.
// Suppress WebSocket errors from @vite/client to prevent false positive error overlays.
window.addEventListener('error', (event) => {
  if (
    event.message?.includes('WebSocket') ||
    event.message?.includes('createWebSocketModuleRunnerTransport') ||
    event.filename?.includes('@vite/client')
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  if (
    reason?.message?.includes('WebSocket') ||
    (typeof reason === 'string' && reason.includes('WebSocket')) ||
    reason?.stack?.includes('@vite/client')
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan saat merender aplikasi.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App render error:', error, info);
  }

  handleResetAndReload = () => {
    try {
      localStorage.clear();
    } catch {
      // Ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-amber-400">Terjadi Kendala Tampilan</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Aplikasi mengalami error saat memuat tampilan: <span className="font-mono text-rose-400">{this.state.message}</span>
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => window.location.reload()}
                className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
              >
                Muat Ulang
              </button>
              <button
                onClick={this.handleResetAndReload}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700"
              >
                Reset Tampilan & Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
