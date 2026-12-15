// Código Pix "copia e cola" (BR Code / EMV) — só formatação de texto com checksum, sem servidor. Usado pelo app e pela loja pública.
const BRAND = 'INOVA';
function semAcentos(txt) {
  return (txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}
function campoPix(id, valor) {
  const tamanho = String(valor.length).padStart(2, '0');
  return `${id}${tamanho}${valor}`;
}
function crc16Pix(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
export function montarPayloadPix({ chave, nome, cidade, valor, txid }) {
  if (!chave) return '';
  const nomeLimpo = semAcentos(nome || BRAND).slice(0, 25) || BRAND;
  const cidadeLimpa = semAcentos(cidade || 'BRASIL').slice(0, 15) || 'BRASIL';
  const txidLimpo = (txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';

  const contaPix = campoPix('00', 'BR.GOV.BCB.PIX') + campoPix('01', chave);
  const semCRC =
    campoPix('00', '01') +
    campoPix('26', contaPix) +
    campoPix('52', '0000') +
    campoPix('53', '986') +
    (valor > 0 ? campoPix('54', Number(valor).toFixed(2)) : '') +
    campoPix('58', 'BR') +
    campoPix('59', nomeLimpo) +
    campoPix('60', cidadeLimpa) +
    campoPix('62', campoPix('05', txidLimpo)) +
    '6304';

  return semCRC + crc16Pix(semCRC);
}
