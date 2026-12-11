---
name: baixa-recebimento-parceria
description: Dar baixa no CRM das entradas que um parceiro (ex.: INFINITY LAW) pagou, a partir do relatório de recebimento. Use quando pedirem "dar baixa", "já recebemos", "marcar como recebido" ou montar/conferir o relatório de recebimento da parceria.
---

# Baixa do recebimento da parceria

A entrada da parceria é 100% do escritório. Ela fica em `financial_records`, como receita com descrição `Entrada parceria <PARCEIRO> — <cliente> (...)`. É lançada sozinha no protocolo por `src/services/partnerEntry.ts`: R$ 100 para 1 caso e R$ 130 no total para 2 ou mais casos. A regra está em `docs/manual/09-repasses.md`.

## Passos
1. **Lista do que entrou.** Leia o relatório de recebimento (HTML ou PDF enviado ao parceiro) e monte um JSON:
   `{ "parceiro": "INFINITY LAW", "data": "AAAA-MM-DD", "recebidos": [ { "cliente": "Nome", "valor": 130 } ] }`.
   - Uma linha por cliente, com o total recebido dele.
   - Some aqui os processos do mesmo cliente.
2. **Conferência, que não grava nada.** Copie o JSON para a VPS e rode:
   `sudo -u crmapp node scripts/baixa-entrada-parceria.mjs lista.json`, dentro de `/home/crmapp/app`.
   A saída marca cada cliente assim:
   - `BAIXA`: o recebido bate com o aberto; o script baixa o que está pendente.
   - `BAIXA` com complemento: o recebido é maior que o aberto, e a diferença entra como "complemento recebido".
   - `DECIDIR`: o recebido é menor que o aberto, ou o cliente não foi achado.
   - `ABERTO`: o lançamento está pendente e não está na lista; continua em aberto.
   - `FEITO`: o cliente já foi baixado nessa data.
3. **Mostre o plano à Jessica antes de gravar.** É mudança no financeiro e precisa do "sim" dela.
   - Pergunte sobre cada `DECIDIR` e sobre cada complemento, porque complemento quer dizer que o relatório diverge da regra do CRM.
   - Precedente de 11/12/2026, decisão dela: "salve da forma que recebemos". O valor recebido vale mais que a regra, e a diferença entra como complemento.
4. **Grave:** rode o mesmo comando com `--aplicar`.
   - A gravação é uma transação só.
   - A cópia de antes fica em `/home/crmapp/backups/baixa-parceria-*.json`.
   - O script imprime o SQL para desfazer.
5. **Confira:** rode a conferência de novo. O total a baixar tem que dar R$ 0,00, e sobram só os `ABERTO`.

## Cuidados
- Nunca use `sendText` nem avise o cliente: é baixa interna.
- Não mexa na regra de `partnerEntry.ts` para "acertar" um caso. Use o complemento, que fica registrado.
- O nome é comparado sem acento e sem diferença de maiúsculas. Se não achar o cliente, confira o cadastro e não invente o lançamento.
- Testes da regra: `tests/baixaEntradaParceria.test.mjs`.
