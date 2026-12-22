// Miniaturas de EXEMPLO de cada estilo da IA de Imagens (desenhos próprios do INOVA, sem foto de terceiros).
// Cada uma mostra um produto típico da categoria já no estilo: relógio no veludo preto, tornozeleira na perna, lata com gotas, pizza com ingredientes…
// São só ilustração para a pessoa entender o resultado; a imagem de verdade é gerada pela IA a partir da foto dela.
import React from 'react';

const P = (props) => <path strokeLinecap="round" strokeLinejoin="round" {...props} />;
const SOMBRA = <ellipse cx="42" cy="73" rx="19" ry="3.2" fill="rgba(0,0,0,.16)" />;

// ---- produtos (desenhados em 84×84) ----
const Frasco = ({ cor = '#8A4B1C', tampa = '#1F1B33' }) => (<g>{SOMBRA}<rect x="31" y="34" width="22" height="36" rx="6" fill={cor} /><rect x="35" y="42" width="14" height="14" rx="2" fill="#F8F1E4" opacity=".92" /><rect x="37" y="20" width="10" height="9" rx="2" fill={tampa} /><P d="M42 29v5" stroke={tampa} strokeWidth="3" /><rect x="33" y="37" width="3" height="28" rx="1.5" fill="#fff" opacity=".28" /></g>);
const Camisa = ({ cor = '#7C8FC7', cabide = false }) => (<g>{cabide && <><P d="M42 12v5" stroke="#8B8798" strokeWidth="2" /><P d="M42 17L22 28h40z" fill="none" stroke="#8B8798" strokeWidth="2" /></>}<P d="M30 24l-12 7 5 11 7-3v32h24V39l7 3 5-11-12-7c-1 4-5 6-12 6s-11-2-12-6z" fill={cor} stroke="rgba(0,0,0,.12)" strokeWidth="1" /><P d="M35 24c1 4 4 6 7 6s6-2 7-6" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="1.5" /></g>);
const Relogio = () => (<g><rect x="35" y="6" width="14" height="22" rx="4" fill="#3A3A42" /><rect x="35" y="56" width="14" height="22" rx="4" fill="#3A3A42" /><circle cx="42" cy="42" r="17" fill="#D9DADF" stroke="#A9AAB3" strokeWidth="2.5" /><circle cx="42" cy="42" r="13" fill="#17171B" /><P d="M42 42V33M42 42l7 3" stroke="#fff" strokeWidth="2" /><circle cx="42" cy="42" r="1.6" fill="#fff" /><rect x="58" y="40" width="3.5" height="5" rx="1" fill="#A9AAB3" /></g>);
const Perna = ({ pele = '#D9A98B' }) => (<g><P d="M30 2c-1 20 0 32 2 46 1 10 1 18 0 28h20c-1-10-1-18 0-28 2-14 3-26 2-46z" fill={pele} /><P d="M30 56c8 4 16 4 24 0" fill="none" stroke="#E9C46A" strokeWidth="2.2" /><circle cx="42" cy="60.5" r="2.4" fill="#E9C46A" /><circle cx="36" cy="59" r="1.2" fill="#E9C46A" /><circle cx="48" cy="59" r="1.2" fill="#E9C46A" /><ellipse cx="42" cy="80" rx="14" ry="4" fill={pele} /></g>);
const Lata = ({ cor = '#E5352B' }) => (<g>{SOMBRA}<rect x="29" y="16" width="26" height="54" rx="5" fill={cor} /><rect x="29" y="16" width="26" height="6" rx="3" fill="#D5D6DB" /><rect x="29" y="64" width="26" height="6" rx="3" fill="#D5D6DB" /><P d="M33 38c6-5 12 5 18 0" fill="none" stroke="#fff" strokeWidth="3" /><rect x="32" y="22" width="3" height="40" rx="1.5" fill="#fff" opacity=".3" />{[[36,30],[48,34],[40,52],[50,56],[34,60]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="#fff" opacity=".75" />)}</g>);
const Creme = () => (<g>{SOMBRA}<rect x="28" y="44" width="28" height="26" rx="6" fill="#F4D6D2" /><rect x="26" y="34" width="32" height="12" rx="4" fill="#C98F86" /><rect x="31" y="50" width="22" height="9" rx="2" fill="#fff" opacity=".85" /></g>);
const Batom = () => (<g>{SOMBRA}<rect x="32" y="46" width="20" height="24" rx="3" fill="#2B2B30" /><rect x="34" y="34" width="16" height="13" rx="2" fill="#C9A24B" /><P d="M36 34V20l12 6v8z" fill="#C2185B" /></g>);
const Pizza = () => (<g><circle cx="42" cy="42" r="26" fill="#E9B04D" stroke="#C97F2B" strokeWidth="3" /><circle cx="42" cy="42" r="21" fill="#E4572E" opacity=".9" /><P d="M42 42L42 21M42 42l18 10M42 42L24 52" stroke="#F8E2A6" strokeWidth="1.6" />{[[34,34,'#B71C1C'],[50,36,'#B71C1C'],[40,52,'#B71C1C'],[54,50,'#2E7D32'],[30,48,'#2E7D32']].map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="3.6" fill={c} />)}</g>);
const Salada = () => (<g><ellipse cx="42" cy="50" rx="27" ry="17" fill="#F4F4F6" stroke="#D5D6DB" strokeWidth="2" /><ellipse cx="42" cy="46" rx="22" ry="12" fill="#7CB342" />{[[32,44,'#E53935'],[46,42,'#FDD835'],[52,48,'#E53935'],[38,50,'#558B2F'],[28,50,'#FDD835']].map(([x, y, c], i) => <circle key={i} cx={x} cy={y} r="3.4" fill={c} />)}<ellipse cx="44" cy="44" rx="6" ry="4" fill="#C0CA33" /></g>);
const Coxinha = () => (<g><ellipse cx="42" cy="66" rx="28" ry="6" fill="rgba(0,0,0,.2)" /><P d="M42 14c-14 12-20 30-14 46 3 6 8 8 14 8s11-2 14-8c6-16 0-34-14-46z" fill="#E0A03B" stroke="#B97719" strokeWidth="2" /><P d="M36 26c-4 8-5 18-2 26" fill="none" stroke="#F6D58A" strokeWidth="3" /></g>);
const Hamburguer = () => (<g>{SOMBRA}<P d="M20 38c0-14 10-20 22-20s22 6 22 20z" fill="#D08A3C" /><rect x="18" y="38" width="48" height="6" rx="3" fill="#6D3B1B" /><P d="M18 46c6 4 8-3 14 0s8-3 14 0 8-3 14 0 4-1 4-1v4H18z" fill="#7CB342" /><rect x="18" y="49" width="48" height="5" rx="2.5" fill="#FDD835" /><P d="M20 56h44c0 8-6 12-22 12S20 64 20 56z" fill="#D08A3C" /></g>);
const Bolsa = () => (<g>{SOMBRA}<P d="M30 36c0-14 24-14 24 0" fill="none" stroke="#6B4423" strokeWidth="3.5" /><rect x="22" y="34" width="40" height="36" rx="7" fill="#8B5A2B" /><rect x="22" y="44" width="40" height="3" fill="rgba(0,0,0,.18)" /><circle cx="42" cy="52" r="3" fill="#E9C46A" /></g>);
const Pessoa = ({ camisa = '#7C8FC7', calca = '#2B2F4A', pele = '#D9A98B', cabelo = '#2A1B14', saia = false }) => (<g><circle cx="42" cy="15" r="8" fill={pele} /><P d="M34 14c0-9 16-9 16 0-3-4-13-4-16 0z" fill={cabelo} /><P d="M28 26c4-3 8-4 14-4s10 1 14 4l4 22-8 2-1-12v36H35V38l-1 12-8-2z" fill={camisa} />{saia ? <P d="M32 52h20l6 24H26z" fill={calca} /> : <P d="M32 52h20l1 26H44l-2-16-2 16h-9z" fill={calca} />}</g>);
const Texto = () => (<g><circle cx="42" cy="42" r="26" fill="#F4C7BA" /><P d="M22 46c8-12 18 8 28-2s10 4 12-4" fill="none" stroke="#fff" strokeWidth="5" opacity=".8" /><P d="M24 56c10-8 16 6 28-4" fill="none" stroke="#E9967A" strokeWidth="3" opacity=".7" /></g>);
const Fantasma = () => (<g><Camisa cor="#C9B8E8" /><P d="M35 25c1 3 4 5 7 5s6-2 7-5" fill="#fff" stroke="rgba(0,0,0,.1)" strokeWidth="1" /></g>);
const Flat = () => (<g transform="rotate(-8 42 42)"><Camisa cor="#E8A5B8" /><circle cx="64" cy="66" r="6" fill="#F6E2A8" stroke="#E9C46A" strokeWidth="1.5" /></g>);


// ---- partes do corpo e cenas dos novos estilos ----
const Pulso = () => (<g>
  <rect x="-4" y="35" width="52" height="20" rx="8" fill="#D9A98B" />
  <P d="M44 33c10-6 24-4 31 4 4 5 5 13 2 18-5 7-17 8-33 3z" fill="#D9A98B" />
  <P d="M62 38c3 3 4 8 2 12 M69 41c3 3 3 7 1 11" fill="none" stroke="#C48E70" strokeWidth="1.4" />
  <rect x="22" y="29" width="14" height="32" rx="4" fill="#3A3A42" />
  <circle cx="29" cy="45" r="11" fill="#D9DADF" stroke="#A9AAB3" strokeWidth="2.2" /><circle cx="29" cy="45" r="8" fill="#17171B" />
  <P d="M29 45v-5M29 45l4 2" stroke="#fff" strokeWidth="1.6" /><circle cx="29" cy="45" r="1.3" fill="#fff" />
</g>);
const Orelha = () => (<g>
  <P d="M64 84V48C64 28 54 17 40 17S16 29 16 44c0 10 4 17 10 21l-3 19z" fill="#D9A98B" />
  <P d="M24 24C30 8 54 6 62 24l2 14c-8-4-15-10-19-19-7 5-14 7-21 5z" fill="#2A1B14" />
  <ellipse cx="44" cy="45" rx="6.5" ry="9.5" fill="#C98F6F" /><P d="M44 39c3 3 3 9 0 12" fill="none" stroke="#B57858" strokeWidth="1.4" />
  <circle cx="44" cy="55.5" r="1.8" fill="#E9C46A" /><P d="M44 57v9" stroke="#E9C46A" strokeWidth="1.6" /><circle cx="44" cy="69.5" r="4" fill="#F4F0E8" stroke="#E9C46A" strokeWidth="1.4" /><circle cx="43" cy="68.4" r="1.2" fill="#fff" />
</g>);
const Dedo = () => (<g>
  <P d="M20 84V54c0-7 5-9 9-6V22c0-6 9-6 9 0v22c0-5 9-5 9 0v3c0-4 9-4 9 0v5c0-3 8-3 8 3v33z" fill="#D9A98B" />
  <P d="M29 24c2-3 7-3 9 0" fill="none" stroke="#C48E70" strokeWidth="1.2" />
  <rect x="29" y="32" width="9" height="5" rx="1.8" fill="#E9C46A" /><circle cx="33.5" cy="30" r="3.6" fill="#8FD3F4" stroke="#E9C46A" strokeWidth="1.3" /><circle cx="32.4" cy="28.9" r="1" fill="#fff" />
</g>);
const Pescoco = () => (<g>
  <rect x="31" y="-2" width="22" height="52" rx="8" fill="#D9A98B" />
  <P d="M8 84c1-18 10-28 24-31 4 8 16 8 20 0 14 3 23 13 24 31z" fill="#EDE6E0" />
  <P d="M34 52c3 6 13 6 16 0" fill="#C98F6F" opacity=".5" />
  <P d="M31 44c2 14 20 14 22 0" fill="none" stroke="#E9C46A" strokeWidth="1.8" /><circle cx="42" cy="58.5" r="3.6" fill="#E9C46A" /><circle cx="42" cy="58.5" r="1.6" fill="#8FD3F4" />
</g>);
const Busto = () => (<g>
  <circle cx="42" cy="26" r="13" fill="#D9A98B" /><P d="M28 24c0-12 28-12 28 0-5-5-23-5-28 0z" fill="#2A1B14" />
  <P d="M12 84c1-20 12-30 30-30s29 10 30 30z" fill="#EDE6E0" /><rect x="37" y="36" width="10" height="14" rx="4" fill="#D9A98B" />
  <circle cx="28.5" cy="32" r="2.2" fill="#E9C46A" /><circle cx="55.5" cy="32" r="2.2" fill="#E9C46A" /><P d="M35 52c3 7 11 7 14 0" fill="none" stroke="#E9C46A" strokeWidth="1.6" />
</g>);
const Serum = ({ pedras = true, brilho = false }) => (<g>
  {SOMBRA}
  {pedras && <><ellipse cx="27" cy="72" rx="15" ry="5.5" fill="#9AA79B" /><ellipse cx="58" cy="73" rx="12" ry="4.6" fill="#B8C2B6" /></>}
  <rect x="33" y="37" width="18" height="33" rx="5" fill="#C98B3C" /><rect x="36" y="48" width="12" height="13" rx="2" fill="#FAF2E4" opacity=".92" />
  <rect x="35" y="31" width="14" height="7" rx="1.5" fill="#C9A24B" /><rect x="38" y="19" width="8" height="13" rx="3.5" fill="#2B2B30" />
  {brilho && <P d="M36 40v26" stroke="#fff" strokeWidth="2" opacity=".55" />}
  {pedras && <P d="M64 70c-2-14 4-22 12-26 0 12-2 20-12 26z" fill="#6B8E4E" />}
</g>);
const Pes = () => (<g>
  <rect x="20" y="-2" width="13" height="46" rx="5" fill="#D9A98B" /><rect x="51" y="-2" width="13" height="46" rx="5" fill="#D9A98B" />
  <P d="M14 52h22v7c0 6 7 5 10 11v4H12c-2 0-3-2-3-4 0-8 5-9 5-18z" fill="#F4F4F6" stroke="#B9BAC4" strokeWidth="1.6" />
  <P d="M45 52h22v7c0 6 7 5 10 11v4H43c-2 0-3-2-3-4 0-8 5-9 5-18z" fill="#F4F4F6" stroke="#B9BAC4" strokeWidth="1.6" />
  <P d="M20 66h12M51 66h12" stroke="#E5352B" strokeWidth="2.4" /><rect x="9" y="74" width="40" height="4" rx="2" fill="#B9BAC4" /><rect x="40" y="74" width="40" height="4" rx="2" fill="#B9BAC4" />
</g>);
const Dobrada = () => (<g>
  {SOMBRA}
  <rect x="17" y="46" width="50" height="23" rx="5" fill="#9FB3D9" /><P d="M30 46c3 6 21 6 24 0" fill="#7F95C4" />
  <rect x="19" y="26" width="46" height="22" rx="5" fill="#E8A5B8" /><P d="M31 26c3 6 19 6 22 0" fill="#D98BA0" /><circle cx="42" cy="40" r="2" fill="#fff" opacity=".7" />
</g>);
const Tigela = () => {
  const cx = (x, y) => <g transform={`translate(${x - 42 * 0.36} ${y - 41 * 0.36}) scale(.36)`}><Coxinha /></g>;
  return (<g>{SOMBRA}
    <P d="M12 42h60c0 17-13 28-30 28S12 59 12 42z" fill="#F4F4F6" stroke="#D5D6DB" strokeWidth="2" />
    <ellipse cx="42" cy="42" rx="30" ry="7" fill="#E6E6EC" />
    {cx(27, 36)}{cx(42, 31)}{cx(57, 36)}{cx(35, 42)}{cx(50, 42)}
  </g>);
};
const Fresco = () => (<g>
  <rect x="8" y="58" width="68" height="14" rx="6" fill="#C9A06B" /><P d="M14 62h56M14 67h56" stroke="#B48850" strokeWidth="1" />
  <g transform="translate(0 -8) scale(1)"><Salada /></g>
  <P d="M10 52c-2-12 4-20 13-23 0 11-3 19-13 23z" fill="#6B8E4E" /><circle cx="68" cy="52" r="5" fill="#E53935" /><P d="M68 47c1-3 3-4 5-4" stroke="#558B2F" strokeWidth="1.6" fill="none" />
</g>);

// ---- cada estilo (id de fotoProfissionalLogica.js) → o produto que aparece ----
const POR_ESTILO = {
  branco: () => <Frasco />, estudio: () => <Frasco />, contextual: () => <><Frasco /><P d="M60 70c0-12 4-18 8-22 0 8 2 14-2 22z" fill="#6B8E4E" /></>, reflexivo: () => <Frasco />, flutuante: () => <><ellipse cx="42" cy="72" rx="14" ry="2.4" fill="rgba(255,255,255,.12)" /><g transform="translate(0 -6)"><Frasco /></g></>,
  fantasma: () => <Fantasma />, cabide: () => <Camisa cabide cor="#F0B8A8" />, flat: () => <Flat />, modelo_fem: () => <Pessoa camisa="#E8A5B8" calca="#4A3F6B" saia cabelo="#5A3A22" />, modelo_masc: () => <Pessoa />,
  marmore: () => <Creme />, textura: () => <Texto />,
  veludo: () => <Relogio />, no_corpo: () => <Busto />,
  relogio_pulso: () => <Pulso />, tornozeleira: () => <Perna />, brinco_orelha: () => <Orelha />, anel_dedo: () => <Dedo />, colar_pessoa: () => <Pescoco />,
  spa: () => <Serum />, luz_dramatica: () => <Serum pedras={false} brilho />, modelo_pes: () => <Pes />, dobrada: () => <Dobrada />, tigela: () => <Tigela />, fresco: () => <Fresco />,
  rustico: () => <Coxinha />, lanchonete: () => <Hamburguer />, packshot: () => <Lata />, splash: () => <Pizza />,
};
// Variação por categoria só para as que não são "Geral" (o resto usa o produto padrão do estilo).
export const EXTRAS = { Bolsa, Batom, Salada };

// Desenho de um estilo: cabe em qualquer tamanho (viewBox 84). O fundo vem do CSS do estilo (quem chama pinta atrás).
export function ExemploEstilo({ id, tamanho = 84 }) {
  const Desenho = POR_ESTILO[id];
  if (!Desenho) return null;
  return <svg width={tamanho} height={tamanho} viewBox="0 0 84 84" aria-hidden="true" focusable="false" style={{ display: 'block', position: 'absolute', inset: 0 }} data-exemplo={id}><Desenho /></svg>;
}
