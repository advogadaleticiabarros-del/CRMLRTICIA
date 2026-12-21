---
name: cadastrar-processos-do-email
description: Cadastrar de uma vez os processos do quadro "Processos que chegam por e-mail do tribunal e não estão no CRM" (Andamentos → Ações novas de clientes), cada um ligado ao cliente certo e à demanda dativa, e tirar da lista os que não são da Dra. Use quando pedirem "cadastre esses processos e tire da lista" ou "esses processos do e-mail estão certos?".
---

# Cadastrar processos que chegam por e-mail

## Quando usar
- O quadro "Processos que chegam por e-mail do tribunal e não estão no CRM" tem itens e pedem para cadastrar todos ou
  limpar a lista.
- O botão "Cadastrar processo" da tela faz um por vez e não escolhe o cliente. Esta skill descobre o cliente e liga
  tudo em lote.

## Onde fica cada informação
- **Lista:** `processosSemCadastroPorEmail()` em `src/services/courtEmailMonitorService.ts`. Ela traz os e-mails
  (`court_email_messages`) com `status='sem_processo_identificado'` cujo número (só dígitos) não existe em
  `legal_processes`. Rota: `GET /api/court-email-monitor/processos-sem-cadastro`.
- **Não duplica:** o `POST /api/processes` e o `confirmarAcaoNova` conferem o número pelos dígitos antes de gravar.
  O script faz o mesmo.
- **Partes do processo:**
  - TJES: `node .claude/skills/registrar-dativo-pelo-tribunal/consultar-tjes.mjs <número>` (MNI). Processo de família
    ou criminal em segredo volta "não encontrado".
  - Outros tribunais: DJEN público,
    `https://comunicaapi.pje.jus.br/api/v1/comunicacao?numeroProcesso=<20 dígitos>`, com os destinatários e o advogado.
- **Cliente e dativo:**
  - `clients`: a varredura de e-mail costuma pré-cadastrar uma parte como `prospecto`, com o número na observação.
    **Cuidado:** esse pré-cadastro pode ser a **parte contrária** (caso real em 18/12/2026). Quando outra parte do
    processo já for cliente ativo, ela é a cliente. Na dúvida, pergunte antes de ligar.
  - `dative_cases`: procure pelo número, só dígitos. A demanda dativa já diz o cliente (`client_id`). Processo de
    dativo em segredo se resolve assim.

## Passo a passo
1. Liste os itens e os e-mails, com o assunto (`subject`). Assuntos como "CERTIDÃO DATIVO" e "NOMEAÇÃO DATIVO" indicam
   dativo.
2. Para cada número, ache o cliente pela ordem: `dative_cases`, depois `clients` pelo nome das partes (MNI/DJEN).
3. Monte o JSON (modelo no topo de `cadastrar.js`):
   - `cadastrar`: número, `client_id`, área, `dative_case_id` se houver, `sigilo: true` para família/infância;
   - `ignorar`: o que não é da Dra., com o motivo (ex.: outro advogado, parte que não é cliente).
4. Simule primeiro (`"simular": true`), depois grave sem essa linha:
   ```
   scp -i ~/.ssh/id_ed25519_crmvps .claude/skills/cadastrar-processos-do-email/cadastrar.js root@179.199.128.68:/home/crmapp/app/_cadastrar.js
   scp -i ~/.ssh/id_ed25519_crmvps <scratchpad>/lista.json root@179.199.128.68:/home/crmapp/app/_lista.json
   ssh -i ~/.ssh/id_ed25519_crmvps root@179.199.128.68 'cd /home/crmapp/app && chown crmapp _cadastrar.js _lista.json && sudo -u crmapp node ./_cadastrar.js ./_lista.json; rm -f _cadastrar.js _lista.json'
   ```
   Tudo roda numa transação: se um item falhar, nada é gravado.
   - Número com dígito verificador errado é pulado. Se for digitação na demanda dativa (ex.: "8.20" no lugar de
     "8.08"), confirme o número certo no MNI e use `corrigir_numero_do_dativo` com o número antigo.
   - `dative_case_id` aceita lista: duas demandas com o mesmo processo.

## O que pede o "sim" da Jessica
- O pedido "cadastre e tire da lista" já é o "sim" para cadastrar e ignorar.
- Peça o "sim" quando o cliente for duvidoso, por exemplo duas partes de lados opostos que são clientes. Ou cadastre
  e avise na resposta.
- Desfazer um "ignorar": volte o status do e-mail para `sem_processo_identificado`.

## Como conferir
- `processosSemCadastroPorEmail()` na VPS deve voltar só o que sobrou de propósito.
- `select id, client_id, court_alias, confidential from legal_processes where id in (...)`.
- `select id, legal_process_id from dative_cases where id in (...)`.

## O que já é automático (desde 21/12/2026)
- Demanda dativa com número vira processo sozinha antes de cada rodada do MNI (`src/services/dativoNoProcesso.ts`).
  Então, no quadro do e-mail, processo de dativo some sozinho em poucas horas.
- O quadro sugere o cliente só pela demanda dativa e avisa para conferir o cliente.

## Histórico
- 18/12/2026: criada. 9 itens: 8 cadastrados (processos 223 a 230; 5 dativos ligados às demandas 27, 34, 12, 2 e 20)
  e 1 ignorado (Justiça Federal, processo de outro advogado).
  - Erro corrigido no mesmo dia: o 5019672-27.2026.8.08.0024 foi ligado à Jenifer, pré-cadastrada pela varredura.
    A Jessica avisou que a Jenifer é a parte contrária e que a cliente é a Daniela (cliente 44, ativa).
    - O processo 225 passou para a Daniela.
    - A ficha da Jenifer (122) virou `inativo`, com a observação "PARTE CONTRÁRIA". Não foi apagada.
- 21/12/2026: o script passou a conferir o dígito verificador CNJ, a aceitar lista de demandas e a corrigir o número
  da demanda. Usado para ligar 16 demandas dativas sem processo (processos 231 a 244, mais 192 e 203).
