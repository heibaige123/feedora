import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { detectPlatform } from '@/shared/lib/platform';
import 'overlayscrollbars/overlayscrollbars.css';
import '@/styles.css';

const container = document.getElementById('root');

if (container === null) {
  throw new Error('Missing #root mount point — index.html was probably changed');
}

document.documentElement.dataset.platform = detectPlatform(navigator.userAgent);

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
