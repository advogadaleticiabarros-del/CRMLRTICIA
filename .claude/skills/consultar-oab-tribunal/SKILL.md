---
name: consultar-oab-tribunal
description: Levantar todos os processos com a OAB da Dra. (39948/ES) num tribunal, incluindo 2º grau e recursos (TRT17, TST, TJES, TRF2...), pelo DJEN público. Use quando pedirem "procure tudo da OAB no TRT17", "quais processos a Dra. tem no tribunal X", "inclusive segundo grau e recursais".
---

# Consultar a OAB da Dra. num tribunal (DJEN)

## Quando usar
- "Procure no TRT17 tudo que tenha a OAB 39948-ES, inclusive 2º grau e recursais."
- Conferir se o CRM tem todos os processos de um tribunal.

## Onde está a informação
- **DJEN** (`comunicaapi.pje.jus.br/api/v1/comunicacao`): público, sem login, responde deste computador. Filtros:
  `numeroOab`, `ufOab`, `siglaTribunal`, `nomeAdvogado`, `pagina`, `itensPorPagina` (máx. 100).
- O campo `link` da publicação diz o grau: `instancia=1` vara, `instancia=2` TRT (turma, recurso ordinário,
  análise de recurso de revista), `instancia=3` TST.
- O nome da Dra. nas publicações: **LETICIA ELIAS BARROS**. A busca por "LETICIA BARROS" só traz homônimas
  (Luma Letícia Barros de Sousa/PI, Letícia Barros de Araújo/PE): não usar.
- Recurso ao **TST** sai com o número de origem (ex.: `...5.09.0091` é do TRT9). Por isso, para "recursais",
  inclua sempre `TST` na lista de tribunais.
- O código do CRM que já usa o DJEN: `src/services/djen.ts` (`fetchDjenByOAB`, `fetchDjenByNome`).

## Passo a passo
1. `node .claude/skills/consultar-oab-tribunal/buscar.mjs --tribunais TRT17,TST`
   (opcional: `--oab 39948 --uf ES --saida <scratchpad>/oab.json`). Só lê, não grava nada.
2. Leia a lista (um processo por linha, com graus, classe, intimados e datas). Para o trecho da última
   publicação, use o JSON de `--saida` (`ultimoTrecho`).
3. Separe na resposta: em recurso (grau 2 ou 3), em andamento na vara, encerrados (execução extinta,
   acordo pago, arquivado).
4. **Cruzar com o CRM** (SSH na VPS, só leitura): compare os números sem pontuação com
   `REPLACE(REPLACE(process_number,'-',''),'.','')` em `legal_processes`. Em 12/12/2026 os 30 já estavam
   cadastrados, desde a conferência da OAB de 04/12.
5. **Cadastrar o que faltar** (com o "sim" da Jessica): mesma forma da conferência de 04/12
   (`source = 'consulta_oab'`, ligado à ficha que já existe; ver relatório `2026-12-04-processos-oab-no-crm.md`).
6. **Fase, temperatura e chance de êxito** (pedido "coloque na fase correta, temperatura e chance de ganhar"):
   - leia o dispositivo das publicações. Os acórdãos do TRT17 não trazem o resultado no DJEN; deduza pelo que
     veio depois (execução iniciada = ganhou; improcedência mantida = perdeu) e pelas movimentações do CRM
     (`process_movements`);
   - fases: `inicial`, `instrucao`, `sentenca`, `recurso`, `execucao` (inclui acordo em pagamento) e
     `encerrado` (execução extinta, arquivado);
   - grave com `temperatura_confianca = 'manual'`, a decisão, a data e o motivo, com até 255 caracteres e
     começando por "Revisado em DD/MM/AAAA pelo DJEN. Chance de êxito: ...";
   - a data da revisão não pode ser anterior à última decisão já registrada em `process_movements`: senão a
     rotina devolve o cálculo automático na próxima rodada;
   - na Justiça do Trabalho a cliente é quase sempre a **reclamante** (`polo_cliente = 'ativo'`). Quando a
     empresa recorre, ela aparece como "recorrente" (veja o runbook de 12/12/2026);
   - antes de gravar, faça backup das linhas com `mysqldump --no-create-info --no-tablespaces --where=...`
     em `/root/backups/` e grave tudo em uma única transação. Fase gravada direto no banco não dispara
     automação nem mensagem a cliente;
   - para conferir, rode `classificarProcessos({datajud:false})` na VPS e veja se a confiança continua `manual`.

## Limites (dizer sempre na resposta)
- O DJEN só mostra processo que teve **publicação** com a OAB (no TRT17, a partir de 2024). Processo em
  segredo, sem intimação pelo diário ou mais antigo não aparece.
- A lista completa do acervo vem do PJe-JT com o login da Dra. (robô do TRT17, ainda pendente) ou da consulta
  nacional do PDPJ (logada como a Dra.).

## O que pede o "sim" da Jessica
- Cadastrar processo novo ou mudar fase, temperatura e partes no banco de produção (um pedido como "cadastre e
  coloque a fase" já é o "sim").

## Como conferir
- O total de publicações impresso por tribunal bate com o `count` do DJEN.
- Busca por nome (`nomeAdvogado=LETICIA ELIAS BARROS`) devolve o mesmo total da busca por OAB.

## Histórico
- 12/12/2026 (2): cruzamento com o CRM (os 30 já cadastrados) e revisão de fase, temperatura e chance de êxito
  em 29 deles. O do TST ficou no automático: não dá para saber pelo DJEN quem recorreu.
- 12/12/2026: criada. TRT17 + TST: 261 publicações, 30 processos (9 passaram pelo 2º grau do TRT17, 1 no TST vindo do TRT9).
