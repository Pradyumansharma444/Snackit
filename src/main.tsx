import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppearanceProvider } from './components/Appearance';
import './index.css';
import './theme.css';
import './motion.css';
import './navigation.css';

class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main className="empty">
          <img src="/mark.svg" alt="" />
          <h1>Snackit couldn’t open this page</h1>
          <p>Check your connection and try again.</p>
          <button className="solid" onClick={() => location.reload()}>
            Reload
          </button>
          <a href="/home">Go home</a>
        </main>
      );
    return this.props.children;
  }
}
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AppearanceProvider>
      <App />
    </AppearanceProvider>
  </ErrorBoundary>
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () =>
    navigator.serviceWorker
      .register('/sw.js')
      .catch(() => console.warn('Offline mode is unavailable.'))
  );
}
