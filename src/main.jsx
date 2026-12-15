// Porta de entrada. O endereço /loja/<nome> abre SÓ a loja do cliente (leve, sem login nem o app inteiro);
// qualquer outro endereço abre o app de sempre (appMain.jsx).
import { slugDoCaminho } from './lojaLogica.js';

const slugLoja = typeof window !== 'undefined' ? slugDoCaminho(window.location.pathname) : null;
if (slugLoja) import('./lojaMain.jsx').then((m) => m.iniciarLoja(slugLoja));
else import('./appMain.jsx');
