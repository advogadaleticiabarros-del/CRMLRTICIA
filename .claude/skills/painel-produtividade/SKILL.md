---
name: painel-produtividade
description: Consultar ou corrigir o tempo trabalhado e a produtividade da equipe no CRM (painel Produtividade, contador automático, lançamento manual, desempenho das ferramentas do Claude). Use quando pedirem "quanto fulano trabalhou", "lança o tempo da audiência", "o tempo não contou", "o Claude está lento", ou para montar relatório de produtividade.
---

# Painel de produtividade e tempo trabalhado

## Quando usar
- Para responder sobre horas trabalhadas, jornada, tempo por caso ou cliente, atividades e prazos no prazo de alguém.
- Para lançar ou apagar tempo feito fora do CRM: audiência, reunião, diligência.
- Quando alguém disser que o tempo "não contou" ou "contou demais".
- Para ver quais ferramentas do Claude estão lentas ou com erro.

## Onde fica cada coisa
- **Regras puras:** `src/services/atividades.ts`.
  - `classificarAtividade`: diz o que conta como atividade.
  - `tempoTrabalhado`: pausas de até `FOLGA_MIN` = 10 min contam.
  - `montarPainel`: calcula os indicadores.
  - `desempenhoFerramentas`: mede o tempo de resposta de cada ferramenta do Claude.
- **Gravação e leitura:** `src/services/atividadesMysql.ts`. O middleware `registrarAtividade` fica montado em `/api` no `app.ts`.
- **Rotas** (`src/routes/atividade.ts`):
  - `POST /api/atividade/presenca`;
  - `GET /api/atividade/painel?de&ate&user_id`;
  - `GET /api/atividade/equipe` (admin);
  - `GET /api/atividade/claude` (admin);
  - `POST` e `DELETE /api/atividade/ajustes`.
- **Tabelas** (migration 200):
  - `atividade_minutos`: um registro por pessoa, minuto e origem (tela ou Claude);
  - `atividade_eventos`: as gravações, com tipo, rota sem números, caso, ferramenta e `duracao_ms`;
  - `atividade_ajustes`: o tempo lançado à mão.
- **Tela:** Dashboards → Produtividade (`public/produtividade.js`). O sinal de presença sai a cada 60 s, só com a aba visível e interação nos últimos 2 min.
- **Claude:** `crm_meu_desempenho` (painel) e `crm_lancar_tempo` (ajuste).

## Passo a passo
1. **Consultar uma pessoa:** na tela, Dashboards → Produtividade. A administração escolhe a pessoa no seletor. Pela API: `GET /api/atividade/painel?de=AAAA-MM-DD&ate=AAAA-MM-DD&user_id=N`.
2. **Lançar tempo de fora:**
   - pela tela, "Lançar tempo fora do CRM";
   - pela API, `POST /api/atividade/ajustes` com `{dia, minutos, tipo, case_id?, descricao?, user_id?}`;
   - tipos aceitos: audiencia, reuniao, diligencia, atendimento, peca, estudo, deslocamento, outro;
   - máximo de 960 minutos, e só até a data de hoje.
3. **"O tempo não contou":** confira no banco de produção, só leitura:
   ```sql
   SELECT origem, COUNT(*) FROM atividade_minutos WHERE user_id = ? AND minuto >= ? GROUP BY origem;
   SELECT tipo, acao, status, ocorreu_em FROM atividade_eventos WHERE user_id = ? ORDER BY id DESC LIMIT 30;
   ```
   - Sem nenhum minuto de origem "tela": o navegador não mandou o sinal. Pode ser aba em segundo plano, sem interação, ou `produtividade.js` não carregou.
   - Papel parceiro ou cliente não é medido (`PAPEIS_MEDIDOS`).
4. **Claude lento:** abra `GET /api/atividade/claude?de&ate` (ou o quadro no painel). Ferramenta com o p95 acima de 2 s é a que precisa de otimização (cache, preparo em segundo plano, resposta menor).

## O que pede o "sim" da Jessica
- Apagar ajuste de outra pessoa ou mexer direto nas tabelas `atividade_*`.
- Mudar a regra de contagem (`FOLGA_MIN`, papéis medidos, o que conta como atividade). Isso muda os números de todo mundo: registre no decision log.
- Mostrar o painel de uma pessoa para outra que não seja da administração.

## Como conferir
- Testes: `tests/atividades.test.mjs` (regras) e `tests/mcpJuridico.test.mjs` (ferramentas do Claude).
- Na produção, depois de usar o CRM por alguns minutos, o painel "Hoje" mostra o tempo e o início da jornada.

## Cuidados (LGPD)
- A equipe precisa ser avisada por escrito de que a atividade é medida, para quê e quem vê.
- A rota é guardada sem números. Não grave texto de peça nem dado de cliente nos eventos.
