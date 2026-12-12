# Termômetro: gráfico "Visão geral" — 12/12/2026

## Pedido
Jessica: "onde está o termômetro dos casos?" (fica em Andamentos nos tribunais → aba Termômetro) e depois "eu quero um gráfico geral... escolha um gráfico bonito em linhas horizontais, que não tome muito espaço e fique legal; ao passar o mouse mostra a porcentagem de cada um".

## Feito
- `public/app.js`: funções novas `graficoGeralTermometro` (monta o cartão) e `ligarGraficoGeralTermometro` (dica do mouse e clique), chamadas em `andamentosTermometro`. Cartão "Visão geral", logo abaixo da temperatura da carteira:
  - **Decisões:** a favor, sem decisão e contra (cores de `TEMP_PROC`);
  - **Movimentação:** faixas de dias parados (cores de `FAIXAS`);
  - **Decisões por área:** uma linha por área, com o total à direita.
- Cada linha é uma barra fina (10px) dividida em partes. Passar o mouse ou focar pelo teclado mostra "rótulo: N de total (X%)". Clicar aplica o mesmo filtro dos botões já existentes e desce até a lista. Na área, filtra área e decisão juntas.
- Sem mudança no servidor: tudo vem do retorno atual de `GET /api/andamentos/termometro`.
- Manual: `docs/manual/10-monitoramento.md` e `docs/manual/04-processos.md`, com o texto e uma linha no Changelog de cada um. `docs/contexto/ESTADO.md` também foi atualizado.

## Verificado
- `node --check public/app.js` passou, e o eslint terminou sem erros. Os 3 avisos que aparecem já existiam em outras linhas.
- Montei uma página de teste com dados fictícios (165 processos) e abri no Playwright:
  - a dica do mouse mostrou "A nosso favor: 41 de 165 (25%)";
  - o clique numa parte de área devolveu área e decisão;
  - o print saiu com as linhas alinhadas, sem sobreposição.
- `npm run lint` e `npm test`: resultado no commit e na CI (workflow Testes).
- **Não verificado:** a tela real com os dados de produção depois do deploy, e a largura de celular dentro do CRM. A página de teste tinha largura fixa.

## Decisões e porquês
- Escolhi barras de 100% empilhadas em linha fina, em vez de rosca ou barras grandes. A Jessica pediu linhas horizontais e pouco espaço, e cabe tudo em cerca de 300px de altura.
- Mantive as cores que o CRM já usa: o quente é vermelho, mesmo sendo a favor, porque é a convenção de `TEMP_PROC` em toda a tela. Por isso as legendas e a dica sempre trazem o texto, e a cor nunca aparece sozinha.
- Usei uma dica própria (`#tg-tip`) em vez do `title` do navegador, que demora a aparecer e não mostra pelo teclado.

## Pendente
- Jessica: dizer se quer mais alguma linha no gráfico, por exemplo por sistema ou tribunal, ou por fase.

## Próxima sessão
Abrir Andamentos nos tribunais → Termômetro em produção e conferir o gráfico no celular. Skills: `webapp-testing` e `verification-before-completion`.
