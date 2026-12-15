import React from 'react';
import ReactDOM from 'react-dom/client';
import LojaPublica from './LojaPublica.jsx';

export function iniciarLoja(slug) {
  document.documentElement.lang = 'pt-BR';
  ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><LojaPublica slug={slug} /></React.StrictMode>);
}
