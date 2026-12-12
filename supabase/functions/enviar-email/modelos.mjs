// Modelos dos e-mails do INOVA (português do Brasil). Cada modelo recebe { nome, appUrl, suporteUrl } e devolve { assunto, html, texto }.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const primeiroNome = (n) => String(n ?? '').trim().split(/\s+/)[0] || '';

const moldura = ({ titulo, corpoHtml, botao, appUrl }) => `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F4F1FB;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1B1530">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F1FB;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#6D28D9;padding:26px 28px;color:#ffffff"><div style="font-size:26px;font-weight:800;letter-spacing:1px">✦ INOVA</div><div style="font-size:14px;opacity:.85;margin-top:4px">Gestão simples para o seu negócio</div></td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">${titulo}</h1>${corpoHtml}
<p style="margin:26px 0 8px"><a href="${esc(botao.url)}" style="display:inline-block;background:#6D28D9;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:12px">${esc(botao.texto)}</a></p>
<p style="margin:18px 0 0;font-size:12px;color:#6B6585">Se o botão não abrir, copie este endereço no navegador:<br>${esc(appUrl)}</p></td></tr>
<tr><td style="padding:16px 28px;background:#FAF8FF;font-size:12px;color:#6B6585">Você recebeu este e-mail porque criou uma conta no INOVA. Responda esta mensagem ou fale com a gente pelo WhatsApp se precisar de ajuda.</td></tr>
</table></td></tr></table></body></html>`;

export const MODELOS = {
  boas_vindas: ({ nome, appUrl, suporteUrl }) => {
    const n = primeiroNome(nome);
    const ola = n ? `Olá, ${esc(n)}!` : 'Olá!';
    const passos = ['Cadastre seus produtos (ou leia o código de barras com a câmera)', 'Cadastre seus clientes', 'Faça sua primeira venda — à vista ou no fiado'];
    const corpoHtml = `<p style="margin:0 0 12px;font-size:16px;line-height:1.55">Sua conta no INOVA está pronta. Você tem <b>7 dias de teste grátis</b> com tudo liberado para conhecer o sistema.</p>
<p style="margin:0 0 8px;font-size:15px;font-weight:700">Comece por aqui:</p>
<ol style="margin:0 0 6px;padding-left:20px;font-size:15px;line-height:1.7">${passos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
<p style="margin:14px 0 0;font-size:15px;line-height:1.55">Dúvidas? <a href="${esc(suporteUrl)}" style="color:#6D28D9;font-weight:700">Chame a gente no WhatsApp</a>.</p>`;
    return {
      assunto: n ? `Bem-vindo ao INOVA, ${n}!` : 'Bem-vindo ao INOVA!',
      html: moldura({ titulo: ola + ' Bem-vindo ao INOVA 🎉', corpoHtml, botao: { url: appUrl, texto: 'Abrir o INOVA' }, appUrl }),
      texto: `${n ? `Olá, ${n}!` : 'Olá!'} Bem-vindo ao INOVA.\n\nSua conta está pronta e você tem 7 dias de teste grátis com tudo liberado.\n\nComece por aqui:\n${passos.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nAbrir o INOVA: ${appUrl}\nDúvidas? WhatsApp: ${suporteUrl}\n`,
    };
  },
};
