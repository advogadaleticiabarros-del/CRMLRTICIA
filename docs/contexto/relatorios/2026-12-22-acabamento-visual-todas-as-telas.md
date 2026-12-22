# Acabamento visual em todas as telas e larguras — 22/12/2026

## Pedido
Jessica, com prints do A Receber (valor cortado), de Clientes (etiquetas diferentes) e do quadro de Produção (faixas coloridas, "21.7d"): "não está 100% responsivo ao utilizar em uma tela vertical"; "mesmo na horizontal existem inconsistências visuais"; "analise todas as janelas, todos os módulos"; "nada com inconsistência visual, com cara de IA e disfuncional".

## Feito
- **Auditor visual** (`.claude/skills/previa-visual/auditar.mjs`): percorre as 26 telas e todas as abas em 1536×864, 1920×1080, monitor em pé 1080×1920, tablet 820×1180 e celular 390×844, e mede os defeitos (lista na skill). Dados extremos em `semear-extremo.mjs`.
- **Largura:** saiu a regra que deixava os cartões a 85%/90% centralizados (1024–1439 e 768–1023 px). Tabela que não cabe rola dentro do cartão; células mais justas até 1366 px; tabela com largura mínima fixa não vale no celular.
- **Indicadores:** `kpi(rótulo, valor, classe, apoio)`; a linha "Total · parceira" fica fora do número. Fileiras equilibradas (8 = 4 + 4).
- **Escrita:** `public/texto.js` (`plural`, `nomePessoa`, `docFormatado`, `telefoneFormatado`) e `src/utils/plural.ts`; 270 "(s)" convertidos (tela e servidor). As 6 leituras de frases de agentes no servidor aceitam a escrita nova e a antiga (histórico no banco).
- **Produção:** sem faixa colorida; "Dia 6 de 10", "Atrasado · 14 dias", "média 21 dias"; etiquetas legíveis e em linha própria; filtro sem corte.
- **Clientes e listas:** etiqueta única `.etiqueta`; nome em caixa alta exibido como nome próprio; CPF/CNPJ e telefone com máscara.
- **Abas:** `abrirAba()` acaba com "Cannot set properties of null" ao trocar rápido (Dashboards, Financeiro, Dativo, Controladoria, Documentos). No celular e tablet, abas numa faixa que desliza.
- **Topo e botão da Lívia:** topo sem quebra entre 881 e 1279 px; celular sem saudação cortada e sem tela cheia; botão da Lívia menor e espaço reservado no fim de cada tela.
- **Sem cara de IA:** 90 emojis tirados da interface (Escritório virtual; o desenho da cena e os temas festivos ficaram), degradê, maiúsculas espaçadas, letra mínima de 11 px, "utm_campaign", "VENCIDO", "s/ número", "0/10d".
- **Tablet em pé:** campo de busca visível (antes sem borda e da cor da página) e filtros em duas colunas.

## Verificado
- Auditor antes × depois (todas as telas e abas, 5 larguras): ver a tabela no fim.
- `npm run lint`: 0 erros. `npm test` com banco descartável: 2.107 testes, 0 falhas (11 asserções de texto passaram a esperar a escrita nova; 2 testes ajustados para compilar com `--rootDir src`).
- Fotos de antes e depois na pasta de rascunho da sessão.

## Decisões e porquês
Ver o decision log de 22/12/2026: formatar na tela, não no banco; tabela rola no computador (não vira cartão); botão da Lívia continua no canto.

## Pendente
- **Jessica:** aprovar a prévia antes de publicar (mudança visual ampla, regra da skill `previa-visual`).
- Seta ↗ dos links externos (e-Flow, e-Docs, Sefaz) mantida de propósito.
- WhatsApp: telefones dentro das conversas ainda sem máscara (fora do escopo para não mexer em endereços internos).

## Próxima sessão
Toda mudança de tela passa pelo `auditar.mjs` antes de publicar. Skills: `previa-visual`, `impeccable`, `web-design-guidelines`.
