---
name: previa-visual
description: Ver e fotografar todas as telas do CRM com dados fictícios, numa cópia isolada, antes de publicar mudança visual ou de gráfico. Use quando pedirem "melhore o visual", "analise as telas", "deixe os gráficos mais bonitos", "está cortando no celular", ou antes de publicar mudança de tela.
---

# Prévia visual do CRM

## Regras
- **Mudança ampla só com prévia aprovada** (o design 3.0 foi desfeito em 17/11/2026). Layout, larguras, divisões e cores não mudam sem pedido.
- **Sem cara de IA:** nada de faixa colorida lateral ou no topo do cartão, degradê, MAIÚSCULA ESPAÇADA, emoji, cartão que sobe com o mouse, animação em cascata.
- **Código do banco nunca aparece na tela:** use `rotulo()`. Dinheiro sempre com `money()`. Ícone sempre com `svgIcon()`.
- **Escrita da tela (`public/texto.js`):** nunca "processo(s)" (use `plural(n, 'processo(s)')`), nunca "21.7d" ou "~" (escreva "21 dias", "média 21 dias"), nome em CAIXA ALTA passa por `nomePessoa()`, CPF/CNPJ por `docFormatado()`, telefone por `telefoneFormatado()`. Etiqueta é sempre `.etiqueta` (`.escura`, `.alerta`).
- **Largura:** cartão nunca tem largura em % nem `margin: auto`; tabela no computador rola dentro do cartão. Indicador com linha de apoio usa o 4º parâmetro de `kpi()`, nunca HTML dentro do valor.
- **Abas:** tela nova com abas usa `abrirAba(conteiner, desenhar)`.
- **Gráfico sai de `public/graficos.js`:** `graficoMeses` (por mês ou dia), `barraPartes` (temperatura, decisões) e `chartHBars` (categorias). Não desenhe SVG à mão na tela.
- **Dinheiro em gráfico** vem de `getMonthlyCashflow` (`src/services/graficosGestao.ts`); o extrato do banco só confere (ver `auditar-financeiro`).

## Passo a passo
1. `git worktree add -b visual/<assunto> <pasta> origin/main`. A cópia nasce **sem `.env`**: nada sai para WhatsApp, e-mail ou IA. Rode `npm ci` nela.
2. Banco descartável (Docker): `docker run -d --name crm-visual-mysql -e MYSQL_ROOT_PASSWORD=ci-somente-teste -e MYSQL_DATABASE=crm_juridico_ci -p 127.0.0.1:3399:3306 mysql:8.0`.
3. Variáveis do `ci.yml`, com `DB_PORT=3399`, `PORT=3055` e `CRONS_DESLIGADOS=1`. Depois `npx tsc`, `npm run migrate`, `npm run seed:admin:prod`, `node scripts/ci-semear.mjs` e `semear-visual.mjs` (copie os scripts desta pasta para a raiz da cópia).
4. Casos extremos (nomes longos em caixa alta, parceria, lotes): `node semear-extremo.mjs`. `node dist/index.js` em segundo plano (reinicie depois de mexer no `index.html`: o servidor guarda a versão da partida).
   **Auditor (obrigatório antes de publicar):** `node auditar.mjs <pasta> [rotas|-] [larguras|-] 1` percorre todas as telas e abas em 1536×864, 1920×1080, 1080×1920 (monitor em pé), 820×1180 e 390×844 e lista por tipo: rola-lateral, passa-da-tela, texto-cortado, rolagem-em-caixa-pequena, faixa-colorida (inclusive `::before`), maiúscula-espaçada, fonte < 11 px, degradê, emoji, "(s)", abreviação de dias, código do banco, "null/undefined", botão flutuante cobrindo botão no fim da tela e erro de JavaScript com a tela onde ocorreu. Com `1` no fim, fotografa cada tela.
    `fotos.mjs <pasta> - 1536x864` fotografa todas as telas e abas. `graf.mjs <pasta>` fotografa os gráficos em computador, tablet, celular e tema escuro, e avisa se algo passa da largura.
5. **Não use foto de página inteira** para julgar o menu: a janela fica "em pé" e o menu aparece espremido só na foto.
6. Fotografe antes e depois, mostre à Jessica e só então publique.

## O que pede o "sim" da Jessica
Publicar mudança ampla de visual, mudar cor padrão, largura ou ordem das seções.

## Como conferir
`npm run lint`, `npm test` com o banco descartável e `graf.mjs` com "sem erros". Depois do deploy, confira que `/graficos.js` e `/styles.css` do site têm a mudança.

## Histórico
- **22/12/2026 (2):** páginas avulsas e janelas. Achados: botão da Lívia por cima do botão de salvar das janelas no tablet e celular; proposta e assinatura com maiúsculas espaçadas, degradês e letra de 10 px. A página da TV fica pequena em tela em pé, mas é feita para televisão deitada.
- **22/12/2026:** passada com o auditor em 5 larguras (Jessica: "não está 100% responsivo na tela vertical"; "cara de IA"). Achados: cartões a 85% centralizados (1024–1439 px), tabelas cortadas no monitor em pé, linha de apoio do KPI cortada, faixas no cartão da Produção, 270 "(s)", etiquetas em 3 estilos, botão da Lívia cobrindo botões, erro ao trocar de aba rápido, abas empilhadas no celular. Os scripts copiados para fora da cópia não acham o Playwright: rode-os de dentro dela.
- **22/12/2026:** primeira passada em 74 telas e motor único de gráficos. Na atualização da `mysql2`, a cópia mostrou que as versões depois da 3.25 recusam a senha do MySQL 8 sem TLS: teste sempre com o banco recém-reiniciado.
