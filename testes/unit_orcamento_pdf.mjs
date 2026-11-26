// PDF do orçamento: gera de verdade com pdf-lib e confere texto, páginas, logo e caracteres especiais (poppler: pdftotext/pdfinfo/pdfimages).
import { gerarPdf, nomeArquivo, bytesDoDataUrl } from '../src/orcamentoPdf.js';
import { writeFileSync, mkdirSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { join } from 'node:path'; import { deflateSync } from 'node:zlib';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const dir = process.env.PDF_SAIDA || '/tmp/pdf-teste'; mkdirSync(dir, { recursive: true });
// PNG 40x40 verde gerado na hora (sem depender de arquivo)
function png(w, h) { const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const ch = (tp, d) => { const b = Buffer.concat([Buffer.from(tp), d]); const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 20; raw[i + 1] = 140; raw[i + 2] = 100; } }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); }
const logo = 'data:image/png;base64,' + png(120, 60).toString('base64');
const empresa = { logo, nome: 'Mercadinho Bom Preço Ltda', documento: 'CNPJ 12.345.678/0001-90', telefone: '(11) 98888-7777', email: 'contato@bompreco.com.br', endereco: 'Rua das Flores, 123 - Centro - São Paulo/SP', rodape: 'Obrigado pela preferência! Pix: contato@bompreco.com.br' };
const doc = { numero: 7, clienteNome: 'Maria da Conceição Ávila', clienteTelefone: '(11) 97777-6666', criadoEm: '2026-11-20', validadeDias: 7, itens: [{ nome: 'Coca-Cola 2L', quantidade: 12, valorUnitario: 9.5 }, { nome: 'Pão francês (açúcar, coração, ñ)', quantidade: 1.5, valorUnitario: 12.9 }], subtotal: 133.35, desconto: 10, total: 123.35, observacoes: 'Entrega na sexta-feira, após as 14h. Pagamento em Pix ou cartão.' };
const lerTxt = (f) => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
const info = (f) => execFileSync('pdfinfo', [f], { encoding: 'utf8' });

check(bytesDoDataUrl(logo)?.tipo === 'png' && bytesDoDataUrl('http://x/y.png') === null && bytesDoDataUrl('data:text/html;base64,AAAA') === null, 'logo: só PNG/JPEG embutido é aceito');
{
  const b = await gerarPdf(doc, empresa); const f = join(dir, 'orcamento.pdf'); writeFileSync(f, b);
  check(b instanceof Uint8Array && Buffer.from(b).slice(0, 5).toString() === '%PDF-', 'gera um PDF de verdade (cabeçalho %PDF-)');
  const i = info(f), tx = lerTxt(f);
  check(/Pages:\s+1\b/.test(i) && /Page size:\s+595\.\d+ x 841\.\d+/.test(i), 'orçamento curto: 1 página A4');
  for (const [s, n] of [['ORÇAMENTO', 'título'], ['ORC-0007', 'número'], ['Mercadinho Bom Preço Ltda', 'nome da empresa'], ['CNPJ 12.345.678/0001-90', 'CNPJ'], ['(11) 98888-7777', 'telefone da empresa'], ['contato@bompreco.com.br', 'e-mail'], ['Rua das Flores, 123', 'endereço'], ['Maria da Conceição Ávila', 'cliente (com acentos)'], ['(11) 97777-6666', 'telefone do cliente'], ['Coca-Cola 2L', 'item 1'], ['Pão francês (açúcar, coração, ñ)', 'item 2 (acentos)'], ['R$ 114,00', 'subtotal do item 1 (12 × 9,50)'], ['R$ 19,35', 'subtotal do item 2 (1,5 × 12,90)'], ['1,5', 'quantidade fracionada'], ['- R$ 10,00', 'desconto'], ['R$ 123,35', 'total'], ['20/11/2026', 'data de emissão'], ['27/11/2026', 'validade'], ['Entrega na sexta-feira', 'observação'], ['Obrigado pela preferência', 'rodapé'], ['Página 1/1', 'numeração']]) check(tx.includes(s), 'PDF contém: ' + n, JSON.stringify(s));
  const im = execFileSync('pdfimages', ['-list', f], { encoding: 'utf8' }); check(/\bimage\b/.test(im) && /\b120\s+60\b/.test(im), 'a logo está embutida no PDF (imagem 120×60)', im);
  execFileSync('pdftoppm', ['-png', '-r', '70', f, join(dir, 'orcamento')]);
}
{ // sem logo, sem dados da empresa, sem desconto
  const b = await gerarPdf({ ...doc, desconto: 0, total: 133.35, observacoes: '', clienteTelefone: '' }, {}); const f = join(dir, 'minimo.pdf'); writeFileSync(f, b); const tx = lerTxt(f);
  check(/Pages:\s+1\b/.test(info(f)) && tx.includes('R$ 133,35') && !tx.includes('Desconto'), 'sem logo/empresa/desconto: ainda gera, e não mostra linha de desconto');
}
{ // muitos itens => várias páginas, cabeçalho da tabela repetido, total só no fim
  const itens = Array.from({ length: 70 }, (_, k) => ({ nome: `Produto número ${k + 1} com um nome bem comprido para testar a quebra de linha na coluna de descrição`, quantidade: k + 1, valorUnitario: 1.1 }));
  const total = itens.reduce((s, x) => s + Math.round(x.quantidade * x.valorUnitario * 100), 0) / 100;
  const b = await gerarPdf({ ...doc, itens, desconto: 0, subtotal: total, total, observacoes: 'x '.repeat(400) }, empresa); const f = join(dir, 'grande.pdf'); writeFileSync(f, b);
  const n = Number(/Pages:\s+(\d+)/.exec(info(f))[1]), tx = lerTxt(f);
  check(n >= 3, 'orçamento com 70 itens vira várias páginas (' + n + ')');
  check(tx.includes('Produto número 70') && tx.includes('Produto número 1 ') && tx.includes('Página ' + n + '/' + n), 'primeiro e último item e a numeração da última página estão lá');
  check((tx.match(/Valor unit\./g) || []).length === n || (tx.match(/Valor unit\./g) || []).length >= n - 1, 'cabeçalho da tabela se repete nas páginas');
  check(tx.includes('R$ ' + total.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')), 'total correto no fim (' + total + ')');
}
{ // caracteres que a fonte não tem não derrubam o PDF
  const b = await gerarPdf({ ...doc, clienteNome: 'Zé 😀 日本 Ω', itens: [{ nome: '😀 Brinde “especial” – único', quantidade: 1, valorUnitario: 5 }], desconto: 0, subtotal: 5, total: 5 }, { ...empresa, nome: 'Loja ★' }); const f = join(dir, 'especiais.pdf'); writeFileSync(f, b);
  const tx = lerTxt(f); check(tx.includes('Zé') && tx.includes('"especial" - único') && tx.includes('R$ 5,00'), 'emoji/ideogramas viram "?" e aspas/travessão tipográficos são trocados — sem erro', tx.slice(0, 300));
}
{ // JPEG com dados quebrados: ignora a logo e gera mesmo assim
  const b = await gerarPdf(doc, { ...empresa, logo: 'data:image/png;base64,AAAA' }); check(Buffer.from(b).slice(0, 5).toString() === '%PDF-', 'logo corrompida: gera o PDF sem a logo');
}
{ // pedido
  const b = await gerarPdf({ ...doc, numero: 3 }, empresa, { tipo: 'pedido' }); const f = join(dir, 'pedido.pdf'); writeFileSync(f, b); const tx = lerTxt(f);
  check(tx.includes('PEDIDO') && tx.includes('PED-0003') && !tx.includes('Válido até'), 'pedido: título PEDIDO, PED-0003 e sem validade');
}
{ const t = (x) => ({ 'ORÇAMENTO': 'QUOTE', 'TOTAL': 'TOTAL DUE', 'Página': 'Page' }[x] || x); const b = await gerarPdf(doc, empresa, { t }); const f = join(dir, 'en.pdf'); writeFileSync(f, b); const tx = lerTxt(f); check(tx.includes('QUOTE') && tx.includes('TOTAL DUE') && tx.includes('Page 1/1'), 'rótulos passam pelo tradutor (en/es)'); }
check(nomeArquivo(doc) === 'ORC-0007-Maria-da-Conceicao-Avila.pdf' && nomeArquivo({ numero: 2, clienteNome: '' }, 'pedido') === 'PED-0002-cliente.pdf', 'nome do arquivo: ORC-0007-Maria-da-Conceicao-Avila.pdf');
console.log(`\n${ok} OK, ${falhas} falharam (PDFs em ${dir})`); process.exit(falhas ? 1 : 0);
