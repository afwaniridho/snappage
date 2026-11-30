import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/theme.css';
import { PopupApp } from './PopupApp';

if (!('switch' in HTMLInputElement.prototype)) {
  void import('input-switch-polyfill');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PopupApp />
  </StrictMode>,
);
