// Utilidades puras (sem Firebase, sem rede): datas, dinheiro, comparação segura.
import { createHmac, timingSafeEqual, createHash, randomBytes } from 'node:crypto';

export const MESES_POR_PERIODO = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 };
export const PERIODOS = Object.keys(MESES_POR_PERIODO);

export const iso = (d) => new Date(d).toISOString();

// Soma meses de calendário (31/jan + 1 mês = 28 ou 29/fev), em UTC.
export function somarMeses(dataIso, n) {
  const d = new Date(dataIso); const dia = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString();
}

// Dinheiro SEMPRE em centavos inteiros. Aceita número (79.9) ou texto decimal ("79.90" / "R$ 79,90").
// Se o formato não for reconhecido devolve null: nunca "adivinha" um valor.
export function centavos(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
  const s = String(v).trim().replace(/^R\$\s*/i, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 100);
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) return Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) * 100);
  return null;
}
export const reais = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function igualSeguro(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const hmacHex = (chave, dados) => createHmac('sha256', chave).update(dados).digest('hex');
export const sha256Hex = (dados) => createHash('sha256').update(dados).digest('hex');
export const tokenAleatorio = (n = 24) => randomBytes(n).toString('base64url');
export const emailNorm = (e) => String(e || '').trim().toLowerCase();
export const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
