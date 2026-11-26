// PDF do orçamento / pedido (A4) com a logo e os dados da empresa. Usa pdf-lib, carregado só quando o usuário pede o PDF
// (não pesa na abertura do app). Fonte padrão Helvetica: cobre acentos do português; o que ela não tem vira "?".
import { rotuloNumero, rotuloPedido, validadeAte, subtotalItem } from './orcamentos.js';

const A4 = [595.28, 841.89]; const M = 40; // margem
const COR = { texto: [0.1, 0.12, 0.16], suave: [0.42, 0.45, 0.5], linha: [0.85, 0.87, 0.9], faixa: [0.95, 0.96, 0.98], marca: [0.07, 0.4, 0.33] };

const brlPadrao = (v) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dataPadrao = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : d || '');
const qtdPadrao = (q) => String(Number(q) || 0).replace('.', ',');

export function bytesDoDataUrl(url) {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(url || ''); if (!m) return null;
  const bin = atob(m[2]); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return { tipo: /png/i.test(m[1]) ? 'png' : 'jpg', bytes: b };
}

// doc: orçamento ou pedido (itens, total, desconto, clienteNome...). tipo: 'orcamento' | 'pedido'.
// empresa: saída de limparEmpresa. Devolve Uint8Array com o PDF.
export async function gerarPdf(doc, empresa = {}, { tipo = 'orcamento', t = (x) => x, fmt = {} } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const brl = fmt.brl || brlPadrao, data = fmt.data || dataPadrao, qtd = fmt.qtd || qtdPadrao;
  const pdf = await PDFDocument.create(); const normal = await pdf.embedFont(StandardFonts.Helvetica); const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(normal.getCharacterSet());
  const limpa = (s) => Array.from(String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/ /g, ' ')).map((c) => (ok.has(c.codePointAt(0)) ? c : '?')).join('');
  const cor = (c) => rgb(c[0], c[1], c[2]);
  pdf.setTitle(limpa(`${tipo === 'pedido' ? rotuloPedido(doc.numero) : rotuloNumero(doc.numero)} - ${empresa.nome || ''}`)); pdf.setProducer('INOVA'); pdf.setCreator('INOVA');
  let logo = null; const lg = bytesDoDataUrl(empresa.logo);
  if (lg) { try { logo = lg.tipo === 'png' ? await pdf.embedPng(lg.bytes) : await pdf.embedJpg(lg.bytes); } catch { logo = null; } }

  let page, y; const paginas = [];
  const novaPagina = () => { page = pdf.addPage(A4); paginas.push(page); y = A4[1] - M; };
  const larg = (s, f, tam) => f.widthOfTextAtSize(s, tam);
  const texto = (s, x, yy, { f = normal, tam = 10, c = COR.texto, direita = false } = {}) => { s = limpa(s); page.drawText(s, { x: direita ? x - larg(s, f, tam) : x, y: yy, font: f, size: tam, color: cor(c) }); };
  const quebrar = (s, f, tam, max) => { // quebra por palavras; palavra gigante é cortada
    const out = []; let atual = '';
    for (const p of limpa(s).split(' ')) {
      let w = p; while (larg(w, f, tam) > max) { let i = w.length - 1; while (i > 1 && larg(w.slice(0, i), f, tam) > max) i--; if (atual) { out.push(atual); atual = ''; } out.push(w.slice(0, i)); w = w.slice(i); }
      const tent = atual ? atual + ' ' + w : w; if (larg(tent, f, tam) <= max) atual = tent; else { if (atual) out.push(atual); atual = w; }
    }
    if (atual) out.push(atual); return out.length ? out : [''];
  };
  const linhaH = (yy, c = COR.linha, esp = 0.7) => page.drawLine({ start: { x: M, y: yy }, end: { x: A4[0] - M, y: yy }, thickness: esp, color: cor(c) });
  const largUtil = A4[0] - 2 * M;

  novaPagina();
  // ---- cabeçalho: logo + dados da empresa | título e datas
  const topo = y; let xTxt = M;
  if (logo) { const esc = Math.min(70 / logo.width, 70 / logo.height, 1); const w = logo.width * esc, h = logo.height * esc; page.drawImage(logo, { x: M, y: topo - h, width: w, height: h }); xTxt = M + w + 12; }
  let yy = topo - 12; const dadosEmp = [empresa.nome && { s: empresa.nome, f: negrito, tam: 14 }, empresa.documento && { s: empresa.documento, tam: 9, c: COR.suave }, empresa.endereco && { s: empresa.endereco, tam: 9, c: COR.suave }, (empresa.telefone || empresa.email) && { s: [empresa.telefone, empresa.email].filter(Boolean).join('  |  '), tam: 9, c: COR.suave }].filter(Boolean);
  const maxEmp = A4[0] - M - 190 - xTxt;
  for (const d of dadosEmp) for (const l of quebrar(d.s, d.f || normal, d.tam, maxEmp)) { texto(l, xTxt, yy, { f: d.f, tam: d.tam, c: d.c }); yy -= d.tam + 3.5; }
  const rot = tipo === 'pedido' ? rotuloPedido(doc.numero) : rotuloNumero(doc.numero);
  texto(tipo === 'pedido' ? t('PEDIDO') : t('ORÇAMENTO'), A4[0] - M, topo - 14, { f: negrito, tam: 18, c: COR.marca, direita: true });
  texto(rot, A4[0] - M, topo - 30, { f: negrito, tam: 11, direita: true });
  texto(`${t('Emitido em')} ${data(doc.criadoEm)}`, A4[0] - M, topo - 44, { tam: 9, c: COR.suave, direita: true });
  if (tipo !== 'pedido' && doc.validadeDias) texto(`${t('Válido até')} ${data(validadeAte(doc))}`, A4[0] - M, topo - 56, { tam: 9, c: COR.suave, direita: true });
  y = Math.min(yy, topo - (logo ? 76 : 62)) - 8; linhaH(y, COR.marca, 1.6); y -= 20;

  // ---- cliente
  texto(t('CLIENTE'), M, y, { f: negrito, tam: 8.5, c: COR.suave }); y -= 14;
  texto(doc.clienteNome || t('Cliente não informado'), M, y, { f: negrito, tam: 12 }); y -= 14;
  if (doc.clienteTelefone) { texto(doc.clienteTelefone, M, y, { tam: 10, c: COR.suave }); y -= 13; }
  y -= 12;

  // ---- tabela de itens
  const cols = { n: M + 6, desc: M + 30, qtd: A4[0] - M - 215, unit: A4[0] - M - 105, sub: A4[0] - M - 6 }; const maxDesc = cols.qtd - cols.desc - 40;
  const cabecalhoTabela = () => { page.drawRectangle({ x: M, y: y - 6, width: largUtil, height: 20, color: cor(COR.faixa) }); texto('#', cols.n, y, { f: negrito, tam: 9 }); texto(t('Descrição'), cols.desc, y, { f: negrito, tam: 9 }); texto(t('Qtd'), cols.qtd, y, { f: negrito, tam: 9, direita: true }); texto(t('Valor unit.'), cols.unit, y, { f: negrito, tam: 9, direita: true }); texto(t('Subtotal'), cols.sub, y, { f: negrito, tam: 9, direita: true }); y -= 22; };
  cabecalhoTabela();
  (doc.itens || []).forEach((it, i) => {
    const ls = quebrar(it.nome, normal, 10, maxDesc); const h = ls.length * 13 + 9;
    if (y - h < M + 60) { novaPagina(); cabecalhoTabela(); }
    texto(String(i + 1), cols.n, y, { tam: 9, c: COR.suave }); ls.forEach((l, k) => texto(l, cols.desc, y - k * 13, { tam: 10 }));
    texto(qtd(it.quantidade), cols.qtd, y, { direita: true }); texto(brl(it.valorUnitario), cols.unit, y, { direita: true }); texto(brl(subtotalItem(it)), cols.sub, y, { direita: true, f: negrito });
    linhaH(y - (ls.length - 1) * 13 - 5); y -= h;
  });

  // ---- totais
  if (y < M + 120) { novaPagina(); }
  y -= 8; const xr = A4[0] - M - 6, xl = A4[0] - M - 200;
  const linhaTotal = (rotulo, valor, destaque) => { texto(rotulo, xl, y, { f: destaque ? negrito : normal, tam: destaque ? 12 : 10, c: destaque ? COR.texto : COR.suave }); texto(valor, xr, y, { f: destaque ? negrito : normal, tam: destaque ? 13 : 10, direita: true, c: destaque ? COR.marca : COR.texto }); y -= destaque ? 20 : 15; };
  if (Number(doc.desconto) > 0) { linhaTotal(t('Subtotal'), brl(doc.subtotal != null ? doc.subtotal : (doc.total || 0) + doc.desconto)); linhaTotal(t('Desconto'), '- ' + brl(doc.desconto)); }
  y -= 12; page.drawRectangle({ x: xl - 10, y: y - 8, width: A4[0] - M - xl + 10, height: 26, color: cor(COR.faixa) }); linhaTotal(t('TOTAL'), brl(doc.total), true);

  // ---- observações
  if (doc.observacoes) {
    y -= 10; const ls = quebrar(doc.observacoes, normal, 10, largUtil); if (y - (ls.length * 13 + 24) < M + 30) novaPagina();
    texto(t('OBSERVAÇÕES'), M, y, { f: negrito, tam: 8.5, c: COR.suave }); y -= 14; for (const l of ls) { if (y < M + 30) { novaPagina(); } texto(l, M, y, { tam: 10 }); y -= 13; }
  }
  // ---- rodapé e numeração em todas as páginas
  paginas.forEach((p, i) => {
    page = p; linhaH(M + 22);
    if (empresa.rodape) quebrar(empresa.rodape, normal, 8.5, largUtil - 70).slice(0, 2).forEach((l, k) => texto(l, M, M + 10 - k * 10, { tam: 8.5, c: COR.suave }));
    texto(`${t('Página')} ${i + 1}/${paginas.length}`, A4[0] - M, M + 10, { tam: 8.5, c: COR.suave, direita: true });
  });
  return await pdf.save();
}

export function nomeArquivo(doc, tipo = 'orcamento') {
  const base = (tipo === 'pedido' ? rotuloPedido(doc.numero) : rotuloNumero(doc.numero)) + '-' + String(doc.clienteNome || 'cliente').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return base + '.pdf';
}
