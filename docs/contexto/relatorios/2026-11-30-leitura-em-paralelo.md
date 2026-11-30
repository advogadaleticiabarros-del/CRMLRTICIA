# 30/11/2026 — Geração da peça parada ~20 min na leitura (transcrição em paralelo)

## Pedido
Jessica, com prints do card da Lucia Elena Pinto Dias: "está demorando muito para concluir as tarefas". "Ler os contratos" e "Gerar a peça" ficaram de 18 a 20 minutos em "Etapa 2 de 9: Dra. Helena lendo os documentos".

## Feito
- **Diagnóstico em produção:** o servidor ficou ocioso, só esperando a IA. Às 13h39 (horário de Brasília) subiu a pasta inteira da cliente, com ~28 PDFs. O `documento_leituras` mostra transcrições chegando **uma por vez** das 13h45 às 14h02 (de 10 s a 4 min 19 s cada). Depois veio a ficha de fatos, às 14h03 (1 min). A RMC v1 e a revisão saíram às 14h05. As tarefas terminaram sem erro.
- **Correção:**
  - `src/services/leituraUnica.ts`: nova `emParalelo` (limite de tarefas, ordem preservada, valor de reserva quando um item falha) e `lerUmaVez`, que agora junta pedidos do mesmo conteúdo em curso.
  - `src/services/esteiraPecaMysql.ts`: `fontes()` transcreve documentos e mídias do WhatsApp até `TRANSCRICOES_JUNTAS = 4` ao mesmo tempo.
- **Testes:** `tests/leituraEmParalelo.test.mjs`.
- **Documentação:** runbook (incidente) e changelog do `06-documentos.md`.

## Verificado
- `npm run build` ok e `npm run lint` com 0 erros.
- `npm test`: 1.796 testes, 0 falhas.
- Deploy acompanhado pelo `gh run watch` (resultado na resposta final).
- **Não verificado:** o ganho real de tempo numa geração nova em produção. A pasta da Lucia já está transcrita e guardada, então a próxima geração dela será rápida de qualquer jeito. A estimativa para uma pasta nova parecida é de ~17 min para ~5 min, porque o tempo passa a ser limitado pelo arquivo mais longo.

## Decisões e porquês
- **Limite de 4 e não "todos de uma vez":** o Gemini gratuito e a OpenAI têm limite por minuto. Com 4, o ganho já é grande e o risco de erro 429 é baixo. Um erro 429 cai na reserva da OpenAI (`aiLerArquivo`).
- **Juntar pedidos em curso:** a pasta tinha cópias do mesmo PDF (368 KB repetido 3 vezes). Em paralelo, cada cópia iria para a IA. Agora vão uma vez só.
- **O que não mudou:** a "Análise dos documentos" (`doc:<id>`, ~3 min também em fila) segue sequencial. Ela faz resumo por documento, não transcrição, e é outro fluxo.

## Pendente
- Se outra pasta grande ainda demorar, aplicar o mesmo `emParalelo` à análise dos documentos e ao `extractCaseDocuments` do Drive.

## Próxima sessão
- Na próxima "pasta inteira" de um cliente novo, conferir os horários em `documento_leituras`: devem chegar ~4 por vez. Skills: `diagnosing-bugs`, `verification-before-completion`.
