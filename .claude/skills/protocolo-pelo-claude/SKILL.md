---
name: protocolo-pelo-claude
description: Do "a peça está pronta" ao protocolo pelo Claude ligado ao CRM. A pasta do kit é montada com os arquivos renomeados, a ação vai para Aguardando protocolo, o Claude pede o print, e com ele registra o protocolo, move a esteira, lança o financeiro da parceria e informa a mesa do cliente. Use quando a peça ficar pronta de qualquer jeito que a pessoa disser, quando chegar o print do protocolo, ou para mexer nesse fluxo.
---

# Protocolo pelo Claude

## Guardar a peça pela API (11/12/2026)
O caminho certo é `crm_preparar_protocolo` com `texto`. Se gravar por `POST /api/documents`:
- mande `name` (ou `title`), `case_id` e `folder: "processos"`;
- mande o texto em `content`.

Desde 11/12/2026 o CRM também aceita `title`, põe a petição sem pasta em "processos", lê o texto de um .md/.txt e reconhece o nome "Inicial - …". Ver o runbook.

## Gatilhos
O gatilho não é uma frase fixa. Qualquer sinal de que a peça está pronta ou é a final vale: "pronta", "final", "aprovada", "ficou boa", "pode protocolar", "finalizei", "manda pra pasta", "organiza pra protocolo". Chame `crm_preparar_protocolo` na hora, sem perguntar.

## Fluxo
1. **`crm_preparar_protocolo(cliente_id, caso_id, texto?)`.** Mande o `texto` se a peça final foi escrita na conversa; sem ele, vale a versão final já guardada no CRM. O fluxo:
   - `POST /api/lote/:c/acao/:k/versao-final {texto}`, que gera a peça no papel timbrado;
   - `POST /api/lote/:c/padronizar`, com os nomes padrão;
   - `PATCH /api/cases/:k/production-stage {stage:'aguardando_protocolo'}`, só se a ação estiver antes dessa etapa;
   - kit `GET /api/lote/:c/acao/:k/kit`. Na extensão do computador, a pasta é gravada em `Downloads\Protocolo - <cliente> x <banco>`, nunca terminando com ponto (o "S.A." do fim sai; regra 12 do escritório). As 14 regras da ação bancária, inclusive a ordem do kit e o passo a passo do PJe, vêm de `crm_regras_acao_bancaria`. Pelo conector, o kit fica para baixar no CRM.
2. **Diga à pessoa:** a pasta, os arquivos na ordem e o que falta. Depois peça o print do protocolo.
3. **`crm_registrar_protocolo(cliente_id, caso_id, numero_processo, valor_causa?, comprovante)`.** Leia o número no print.
   - **Na extensão:** `comprovante` é o caminho do arquivo e vai para os documentos do caso.
   - **No conector:** `comprovante_texto` é a transcrição do print.
   - **O que dispara:** o `PATCH production-stage protocolado` aciona as automações da rota: a entrada da parceria (`entrada_parceria` na resposta), o monitoramento do processo, o aviso ao parceiro e a mensagem ao cliente na fila. A mensagem só sai com um clique da equipe.
4. **Diga à pessoa:**
   - o que foi para o financeiro;
   - quantas ações da mesa faltam e qual é a próxima;
   - marque o prazo ligado como cumprido.

## Regras
- Cada ação anda sozinha na esteira. A mesa, o card do cliente, só fica "protocolada" quando todas as ações estão protocoladas. Essa regra é `etapaDoLote`, em `src/services/loteProducao.ts`, e não deve ser duplicada.
- Nunca envie mensagem a cliente: a do protocolo fica na fila.
- Sem peça na ação, não prepare. Peça o texto da final.

## Código
- `extensao-claude/server/protocolo.js` (fluxo e resumo da mesa) e `zip.js` (abre o kit sem dependência).
- `extensao-claude/server/ferramentas.js`: versões local e conector.
- `instrucoes.js`: gatilhos.
- Servidor: `texto` em `src/routes/lote.ts` (versão final) e `entrada_parceria` em `src/routes/cases.ts` (production-stage).
- Testes: `tests/protocoloPeloClaude.test.mjs`.

## Aprimorar
A cada protocolo que precisar de passo à mão, ponha esse passo no fluxo, com teste.
