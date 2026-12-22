# 22/12/2026 — Erros do CRM revisados e corrigidos

## Pedido
Jessica: "busque os erros que estão no CRM e corrija todos", colando os avisos: transcrição de áudio do WhatsApp no limite do Groq, `nada.yml`, ponte do Obsidian sem sinal, MEGA "API is closed", `#cases`, `#dativo` e WhatsApp `classList`/`scrollTop`.

## Feito
- Lista tirada de `erros_sistema` em produção: 8 em aberto, mais o aviso da transcrição.
- **Transcrição (Groq, 10/min):** limitador de 9 por minuto e nova tentativa no 429 em `src/services/whatsappTranscricao.ts` (`criarLimitador`, `segundosParaTentarDeNovo`). Teste `tests/transcricaoLimite.test.mjs`.
- **`#cases`:** `load()` em `public/app.js` para se a tela já foi trocada.
- **MEGA "API is closed":** ignorado no aviso de erro (só log) em `src/index.ts`.
- **Já corrigidos antes, só marcados como resolvidos:**
  - `nada.yml` (`b014fb9`);
  - dativo com duas pessoas no nome (`bcb8f45`);
  - WhatsApp fora da tela (19/10);
  - ponte do Obsidian (último sinal em 22/12, tarefa rodando).
- Runbook e ESTADO.md atualizados. Skill nova: `revisar-erros-do-crm`.

## Verificado
- `npm run build`, eslint (só avisos que já existiam) e 37 testes passando (1 pulado), incluindo os 3 novos.
- Produção: `/programa-windows/nada.yml` responde 404; ponte do Obsidian com sinal hoje; backup diário e envio ao MEGA ok hoje.
- Deploy e baixa dos erros: ver o commit deste relatório e a resposta da sessão.
- **Não verificado:** um lote real de mais de 10 áudios passando pelo limitador em produção.

## Decisões e porquês
- 9 por minuto em vez de 10: uma de folga para chamadas de outro processo (voz, assistente).
- Limitador dentro do processo (memória), não no banco: o CRM roda num processo só (PM2 `crm-juridico`).
- Espera acima de 60 s não é repetida: é sinal do limite diário, que tem de aparecer como falha.

## Pendente
- Nenhuma decisão da Jessica.

## Próxima sessão
Se aparecer erro novo, liste `erros_sistema` com `resolvido = 0` (consulta neste relatório) e use `diagnosing-bugs`.
