// Entry point of the web interface (Vite bundles it into web/dist/assets).
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import './estilos/tokens.css';
import './estilos/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Aplicativo } from './app/Aplicativo';

const raiz = document.getElementById('raiz');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <Aplicativo />
    </StrictMode>,
  );
}
