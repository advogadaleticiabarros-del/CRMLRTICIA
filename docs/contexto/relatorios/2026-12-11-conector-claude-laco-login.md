# 11/12/2026 — Conector do Claude em laço na hora de autorizar

## Pedido
A Jessica não conseguia fazer o login do conector MCP do CRM no Claude: na hora de autorizar, não entrava no CRM.

## Feito
- Causa achada no nginx: `/claude/autorizar` → `/api/claude-conector/pedido` com 401 ("Token inválido ou expirado", login vencido guardado no navegador) → `/` → o CRM via o token guardado, abria sem conferir e voltava para autorizar (`claude_voltar`), em laço.
- `public/claude-autorizar.html`: no 401, apaga `crm_token`/`crm_user` (só se ainda for o mesmo token) antes de pedir o login.
- Teste novo `tests/claudeAutorizarLogin.test.mjs` (falha sem a correção, passa com ela).
- Runbook (`docs/manual/14-runbook.md`) e espelho no Obsidian.

## Verificado
- `npm run lint`: 0 erros. `npm test`: 1929 testes, 0 falhas (os de banco pulados sem MySQL local).
- Deploy acompanhado pelo `gh run watch`.

## Decisões
- Correção mínima na tela de autorizar, sem mexer no início do CRM (`app.js`), por ser urgente e de menor risco.

## Pendente
- A Jessica conectar e testar no Claude.
- Melhoria possível: o CRM conferir o login com `/api/auth/me` antes de mandar de volta para autorizar.

## Próxima sessão
Conferir em Configurações → Claude se a conexão apareceu.
