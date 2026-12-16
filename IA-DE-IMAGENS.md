# IA de Imagens (cadastro de produto)

No cadastro/edição de produto, o botão **"IA de Imagens"** abre o painel que cria ou melhora a foto do produto.

## O que a pessoa faz
1. Escolhe a foto de partida: **câmera**, **galeria**, **uma imagem já cadastrada do produto** (principal, original ou versões) ou **criar só pelo nome** (sem foto; a IA inventa a aparência).
2. O app **identifica o produto** na foto (camiseta, calça, calçado, bebida…) e sugere o melhor tipo de imagem. A pessoa pode trocar o tipo.
3. Escolhe as opções: **produto isolado** (estilos de fundo) ou **em modelo** (masculino/feminino, tom de pele, cabelo, pose, corpo inteiro/meio corpo/detalhe, cenário branco/loja/estúdio/externo, estilo catálogo/editorial/natural/premium), finalidade **catálogo (1:1)** ou **redes sociais (4:5)** e um **texto livre** opcional.
4. Cria. Aparecem mensagens de andamento e o botão **Cancelar** (um resultado que chega depois de cancelar é ignorado).
5. Resultado (tela estilo "Antes/Depois"): imagem grande com "Depois", **segurar para ver o original**, botões Imagem da IA / Original / Comparar (controle deslizante), "Gostou do resultado?" (👍/👎), **Usar no produto**, **Descartar**, Gerar outra, Guardar na galeria, Baixar, Mudar opções.

## Regras
- **A original nunca se perde.** Ao usar uma imagem da IA como principal, a foto anterior vai para `fotoOriginal` (ou para a galeria). "Voltar à original" troca de volta sem apagar a versão da IA (guardada em `fotosIA`, até 4).
- Nada é trocado sem a pessoa tocar em "Usar no produto". Imagem com erro, cancelada ou descartada não é salva.
- A foto principal é reduzida (640 px, JPEG) antes de salvar, e a galeria usa 520 px: a loja online e o app continuam leves. A loja usa `foto` do produto, então **atualiza sozinha** quando a foto principal muda.
- A IA recebe a foto como referência e instruções para **preservar cor, estampa, logo, textura e detalhes**; para calça mostra as duas pernas; para calçado, os pés.
- Pessoas sempre **adultas, vestidas e fictícias**.

## Segurança e custo (tudo no servidor)
- A chave do provedor (`GEMINI_API_KEY`) fica só como secret do Supabase; o app nunca a vê.
- O app manda apenas **ids de listas fixas** + um **texto livre curto (200 caracteres)**. O texto é limpo (sem links/símbolos) e **barrado** se pedir nudez, sexo, violência, armas, drogas, crianças/bebês, pessoas famosas etc. O texto só serve para modelo, combinação de roupas, pose, fundo e clima — nunca altera o produto.
- Limites diários por conta, reservados de forma atômica no banco (tabela `foto_ia_uso`, função `inova_foto_ia_reservar`): **imagens** por plano (Inicial 5, Médio 15, Avançado 40) e **identificações** 40/dia; ritmo máximo de 3 imagens/min e 6 identificações/min. Falha do provedor devolve a cota.
- Cada comerciante só usa a própria conta (login obrigatório, acesso liberado conferido no banco).

## Peças
`src/IaImagensUI.jsx` (painel), `src/fotoProfissional*.js` (lógica e chamadas), `supabase/functions/foto-produto/` (Edge Function + `logica.mjs`), migração `0035_ia_imagens_analise.sql`, testes `unit_foto_profissional`, `e2e_foto_profissional`, `e2e_ia_imagens`.

## Para ativar
Definir o secret `GEMINI_API_KEY` no Supabase (nunca no chat nem no código). Opcionais: `FOTO_IA_MODELO` (modelo de imagem) e `FOTO_IA_MODELO_TEXTO` (identificação).
