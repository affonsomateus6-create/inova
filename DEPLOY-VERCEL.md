# Colocar o INOVA no ar (Vercel + Supabase)

1. Suba esta pasta para um repositório no GitHub (veja os comandos no fim).
2. Na Vercel: Add New → Project → escolha o repositório. Framework: Vite (já vem no vercel.json).
3. Em Settings → Environment Variables (Production, Preview e Development), cadastre:
   - `VITE_SUPABASE_URL` = `https://meykcckydjhqsqupqdhy.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = a chave `sb_publishable_...` do projeto (Supabase → Project Settings → API). NUNCA a service_role / sb_secret.
   - `VITE_APP_URL` = o endereço final do app (ex.: `https://inova.vercel.app`)
4. Deploy. Se mudar as variáveis depois, faça Redeploy.
5. Em Settings → Deployment Protection da Vercel, desligue "Vercel Authentication" se o app for público.
6. No Supabase → Authentication → URL Configuration: Site URL = o endereço do app; adicione-o também em Redirect URLs.
7. Teste: crie uma conta no app e confira em Authentication → Users e em Table Editor → perfis.

## Subir para o GitHub (no terminal, dentro desta pasta)
```bash
git init
git add .
git commit -m "INOVA"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/NOME-DO-REPOSITORIO.git
git push -u origin main
```
O `.gitignore` já impede o envio do `.env`, do `node_modules` e do `dist`.
