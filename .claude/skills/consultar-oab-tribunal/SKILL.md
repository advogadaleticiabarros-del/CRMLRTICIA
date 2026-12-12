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
4. Para cruzar com o CRM: o banco de produção (`legal_processes`) pede o "sim" da Jessica para o acesso SSH.

## Limites (dizer sempre na resposta)
- O DJEN só mostra processo que teve **publicação** com a OAB (no TRT17, a partir de 2024). Processo em
  segredo, sem intimação pelo diário ou mais antigo não aparece.
- A lista completa do acervo vem do PJe-JT com o login da Dra. (robô do TRT17, ainda pendente) ou da consulta
  nacional do PDPJ (logada como a Dra.).

## O que pede o "sim" da Jessica
- Acesso ao banco de produção para cruzar ou cadastrar processos faltantes.
- Qualquer cadastro no CRM a partir desta lista.

## Como conferir
- O total de publicações impresso por tribunal bate com o `count` do DJEN.
- Busca por nome (`nomeAdvogado=LETICIA ELIAS BARROS`) devolve o mesmo total da busca por OAB.

## Histórico
- 12/12/2026: criada. TRT17 + TST: 261 publicações, 30 processos (9 passaram pelo 2º grau do TRT17, 1 no TST vindo do TRT9).
