import './storage-shim'; // precisa vir ANTES do App: cria o window.storage
import './selecaoBolha'; // bolha transparente nas abas e filtros

import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { supabaseConfigurado } from './supabase'; // conecta ao Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
import { instalarAuthBridge } from './authBridge';
import { instalarSincronizacaoOnboarding } from './onboardingService';
import AuthHost from './AuthHost.jsx';
import { registrarOrigem } from './origem';

// Plugins nativos entregues ao App.jsx (que não importa pacotes nativos). Veja INFINITEPAY.md.
Capacitor.Plugins = Capacitor.Plugins || {};
Capacitor.Plugins.App = Capacitor.Plugins.App || CapApp;
Capacitor.Plugins.AppLauncher = Capacitor.Plugins.AppLauncher || AppLauncher;

registrarOrigem();                    // guarda a origem do link (?origem=whatsapp | site) para o cadastro e o checkout
if (supabaseConfigurado) {
  instalarAuthBridge();               // window.NOVIX_AUTH: login, cadastro, recuperar senha e sair de verdade (Supabase Auth)
  instalarSincronizacaoOnboarding();  // window.NOVIX_ONBOARDING_SYNC: respostas iniciais no Supabase
}
// Sem as variáveis do Supabase o app abre em modo local (como antes do login real). Plano/assinatura: ver SUPABASE.md.

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthHost />
  </React.StrictMode>
);
