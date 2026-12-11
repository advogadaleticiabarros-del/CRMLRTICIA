# 11/12/2026 — Baixa do recebimento da INFINITY LAW no CRM

## Pedido
Jessica: "Pode dar baixa dentro do CRM, já recebemos todos" (relatório de recebimento da INFINITY LAW, R$ 1.250,00). Depois: "salve essa rota para que tudo isso não precise ser feito novamente".

## Feito
- Comparado o relatório (10 clientes) com as entradas pendentes no CRM (`financial_records`, "Entrada parceria INFINITY LAW…"). 8 clientes batiam.
- Diferenças decididas pela Jessica:
  - **Cliente com 2 processos:** "salve da forma que recebemos" → R$ 200 (R$ 130 baixados + complemento de R$ 70).
  - **Cliente com 1 processo:** já estava paga desde 04/09 → "lançar todos como recebidos hoje", com complemento de R$ 100.
- Gravado em produção, com data de 11/12/2026: 12 baixas (ids 104–113, 116 e 117) e 2 complementos pagos (ids 118 e 119). Total R$ 1.250,00.
- Continuam em aberto (não estão no relatório): 2 entradas de R$ 100, com vencimento em 16/12.
- Rota salva para repetir:
  - `scripts/baixa-entrada-parceria.mjs`: plano sem gravar, `--aplicar` numa transação, cópia de antes e SQL para desfazer, sem duplicar na mesma data;
  - skill do projeto `.claude/skills/baixa-recebimento-parceria/SKILL.md`;
  - manual `09-repasses.md`.

- **Regra nova (Jessica):** todo processo vira skill do projeto, conferida antes de começar e aprimorada a cada uso. A regra está no `CLAUDE.md`. Skill criada também para ligar o Claude ao CRM e resolver erro de conexão (`.claude/skills/conectar-claude-ao-crm`).

## Verificado
- No banco: 14 lançamentos pagos em 11/12/2026, somando R$ 1.250,00.
- A conferência rodada de novo depois da gravação dá R$ 0,00 a baixar.
- `tests/baixaEntradaParceria.test.mjs` (6 testes) passando. `npm run lint` e `npm test` antes do push.

## Decisões
- Complemento, em vez de mudar a regra de `partnerEntry.ts`: a regra de R$ 130 para 2 ou mais casos continua valendo para os próximos, e a exceção fica registrada no lançamento.
- O script foi escrito porque o primeiro teste mostrou que rodar de novo lançaria os complementos outra vez. A trava "já pago nesta data" veio daí.
- Não foi usada skill do skills.sh: a skill do próprio projeto cobre o procedimento com as regras do CRM.

## Pendente
- Cliente com 1 processo e complemento: a entrada de 04/09 e a de agora somam R$ 200 para 1 caso. Vale a Jessica confirmar se foi pagamento em dobro.
- Apagar o PDF antigo `Relatorio-recebimento-INFINITY-LAW-final.pdf` (valores errados).

## Próxima sessão
Para a próxima baixa da parceria: skill `baixa-recebimento-parceria`.
