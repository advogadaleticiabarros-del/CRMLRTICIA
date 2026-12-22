---
name: zerar-prazos-detectados
description: Dar baixa em lote nas intimações "a confirmar" da tela Prazos e nas tarefas "Analisar" ligadas. Use quando a Jessica ou a Dra. disser que os prazos detectados já foram cumpridos ou pedir para zerar a fila.
---

# Zerar a fila de prazos detectados

## Onde fica
- `detected_deadlines`: intimações lidas pelo robô. Situações: `a_confirmar`, `confirmado`, `descartado` (não existe "cumprido").
- `tasks.detected_deadline_id`: a tarefa "Analisar" de cada uma.
- `deadlines`: prazos já confirmados na agenda. **É outra lista: só mexa se a pessoa pedir.**
- Rota: `POST /api/prazos-detectados/lote` com `{ "acao": "descartar", "ids": [...] }` (até 200), em `src/routes/detected-deadlines.ts`. Já fecha as tarefas.

## Passo a passo
1. Conte os `a_confirmar`, por data de criação, e as tarefas abertas ligadas. Veja se há itens dos últimos 30 dias, sobretudo citações.
2. Mostre a contagem e tenha o "sim" da Jessica ou da Dra. de que estão cumpridos.
3. Salve id, situação e nota de cada prazo e tarefa na VPS, fora da pasta do app e com permissão 600.
4. Numa transação, e só se a contagem bater: prazo vira `descartado`, com a nota "Cumprido: baixa em lote confirmada por ... em ..." no início de `agente_nota`; tarefa vira `concluida`. A rota faz a baixa, mas não grava a nota.
5. Nunca use `DELETE /antigos`: apaga também os confirmados, e o detector pode criar o prazo de novo.

## Conferir
`a_confirmar` igual a 0 e `deadlines` com os mesmos números de antes.

## Desfazer
Volte situação e nota pela cópia, por id.

## Histórico
- 22/12/2026: 96 prazos e 96 tarefas.
