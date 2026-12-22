---
name: previa-visual
description: Ver e fotografar todas as telas do CRM com dados fictícios, numa cópia isolada, antes de publicar mudança visual ou de gráfico. Use quando pedirem "melhore o visual", "analise as telas", "deixe os gráficos mais bonitos", "está cortando no celular", ou antes de publicar mudança de tela.
---

# Prévia visual do CRM

## Regras
- **Mudança ampla só com prévia aprovada** (o design 3.0 foi desfeito em 17/11/2026). Layout, larguras, divisões e cores não mudam sem pedido.
- **Sem cara de IA:** nada de faixa colorida lateral ou no topo do cartão, degradê, MAIÚSCULA ESPAÇADA, emoji, cartão que sobe com o mouse, animação em cascata.
- **Código do banco nunca aparece na tela:** use `rotulo()`. Dinheiro sempre com `money()`. Ícone sempre com `svgIcon()`.
- **Gráfico sai de `public/graficos.js`:** `graficoMeses` (por mês ou dia), `barraPartes` (temperatura, decisões) e `chartHBars` (categorias). Não desenhe SVG à mão na tela.
- **Dinheiro em gráfico** vem de `getMonthlyCashflow` (`src/services/graficosGestao.ts`); o extrato do banco só confere (ver `auditar-financeiro`).

## Passo a passo
1. `git worktree add -b visual/<assunto> <pasta> origin/main`. A cópia nasce **sem `.env`**: nada sai para WhatsApp, e-mail ou IA. Rode `npm ci` nela.
2. Banco descartável (Docker): `docker run -d --name crm-visual-mysql -e MYSQL_ROOT_PASSWORD=ci-somente-teste -e MYSQL_DATABASE=crm_juridico_ci -p 127.0.0.1:3399:3306 mysql:8.0`.
3. Variáveis do `ci.yml`, com `DB_PORT=3399`, `PORT=3055` e `CRONS_DESLIGADOS=1`. Depois `npx tsc`, `npm run migrate`, `npm run seed:admin:prod`, `node scripts/ci-semear.mjs` e `semear-visual.mjs` (copie os scripts desta pasta para a raiz da cópia).
4. `node dist/index.js` em segundo plano. `fotos.mjs <pasta> - 1536x864` fotografa todas as telas e abas. `graf.mjs <pasta>` fotografa os gráficos em computador, tablet, celular e tema escuro, e avisa se algo passa da largura.
5. **Não use foto de página inteira** para julgar o menu: a janela fica "em pé" e o menu aparece espremido só na foto.
6. Fotografe antes e depois, mostre à Jessica e só então publique.

## O que pede o "sim" da Jessica
Publicar mudança ampla de visual, mudar cor padrão, largura ou ordem das seções.

## Como conferir
`npm run lint`, `npm test` com o banco descartável e `graf.mjs` com "sem erros". Depois do deploy, confira que `/graficos.js` e `/styles.css` do site têm a mudança.

## Histórico
- **22/12/2026:** primeira passada em 74 telas e motor único de gráficos. Na atualização da `mysql2`, a cópia mostrou que as versões depois da 3.25 recusam a senha do MySQL 8 sem TLS: teste sempre com o banco recém-reiniciado.
