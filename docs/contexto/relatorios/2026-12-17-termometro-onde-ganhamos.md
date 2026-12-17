# Termômetro: onde ganhamos mais e onde ganhamos menos — 17/12/2026

## Pedido
Jessica, depois do gráfico "Visão geral" de 12/12: "Faça tudo, tribunal, por fase, preciso saber onde ganhamos mais e onde ganhamos menos."

## Feito
- **Servidor** (`src/services/termometroCasos.ts`):
  - `tribunalDoProcesso(numero)` tira o tribunal do número CNJ: TJES, TJMG etc., Justiça Federal (TRFn), TRTn, STJ e STF. O 1º e o 2º grau ficam juntos.
  - `desempenhoPorGrupo(processos)` soma a favor, sem decisão e contra, e calcula a taxa de êxito por área, tribunal, fase e instância. Monta também o ranking dos melhores e dos piores grupos.
  - `montarTermometro` passa a devolver o campo `desempenho`, calculado sobre **todos** os processos, com os encerrados. A rota continua a mesma: `GET /api/andamentos/termometro`.
- **Tela** (`public/app.js`): `graficoGeralTermometro` e `ligarGraficoGeralTermometro` foram reescritas. No cartão "Visão geral" entraram:
  - o êxito geral;
  - as colunas "Onde ganhamos mais" e "Onde ganhamos menos";
  - "Desempenho por", com os botões Área, Tribunal, Fase e Instância; a última escolha fica guardada no aparelho.

  Cada grupo é uma linha fina dividida em partes, com a dica de quantidade e % ao passar o mouse, e a taxa de êxito à direita. As linhas Decisões e Movimentação continuam filtrando a lista ao clicar. O desempenho só mostra a dica, porque inclui encerrados e a lista é só de ativos.
- **Testes:** `tests/termometroCasos.test.mjs` ganhou 3 testes: tribunal pelo CNJ; desempenho com encerrados, ranking e grupo sem informação; `montarTermometro` com `desempenho`.
- **Documentação:**
  - `docs/manual/10-monitoramento.md` e `docs/manual/04-processos.md`, com o texto e uma linha no Changelog de cada um;
  - `docs/manual/17-decision-log.md`: por que os encerrados contam e por que o ranking pede no mínimo 3 decisões;
  - `docs/contexto/ESTADO.md`.

## Verificado
- `npm run build` passou; `tests/termometroCasos.test.mjs` passou inteiro. O lint e a bateria completa estão no commit e na CI.
- Montei uma página de teste com 220 processos fictícios, passados pelo cálculo real do servidor (`dist/`), e abri no Playwright em 1000px e em 390px (celular):
  - a dica mostrou "Consumidor · A nosso favor: 27 de 64 (42%)";
  - a troca de Área, Tribunal e Fase funcionou;
  - o clique em Decisões filtra, e o clique nas linhas do desempenho não filtra.
- **Não verificado:** os números reais da produção. O pedido para copiar as colunas dos processos da VPS para conferir antes do deploy foi negado pela trava de permissão. Conferir na tela depois do deploy.

## Decisões e porquês
Ver o decision log de 17/12/2026. Resumo:
- os encerrados contam, porque o resultado final está neles;
- o ranking só entra com 3 decisões ou mais, para que 1 caso não vire 100%;
- grupos sem informação ficam fora do ranking;
- o tribunal junta os graus, e a Instância mostra o grau.

## Pendente
- **Jessica e Dra.:** olhar o ranking real. Se a temperatura de algum processo estiver errada, a taxa sai errada também. A temperatura vem do nome da última decisão (regra de 18/11/2026); os casos de confiança "média" aparecem como "conferir" na lista.
- Muitos processos sem área ou instância vão aparecer como "Não classificada" ou "Não informada". Se forem muitos, vale completar a classificação.

## Próxima sessão
Abrir Andamentos nos tribunais → Termômetro em produção, conferir o ranking com a Dra. e, se ela pedir, levar o desempenho também para os Dashboards. Skills: `webapp-testing`, `verification-before-completion`.
