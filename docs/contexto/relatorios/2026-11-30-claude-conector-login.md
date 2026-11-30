# 30/11/2026 — Conector do Claude pelo login (MCP remoto com OAuth)

## Pedido
A Jessica perguntou como usar WebAssembly e WebGPU para um "ambiente de produção em MCP para o CRM, ligado ao login do Claude". A resposta: quem liga o CRM ao Claude é o **MCP remoto com OAuth**, e não WASM nem WebGPU (estes só rodam processamento no computador). Ela aprovou ("vamos fazer", "sim"): o conector entra no branch `feat/claude-conector-login` e só vai para produção com a aprovação dela.

## Feito (branch `feat/claude-conector-login`, worktree `.claude/worktrees/conector-login`)
- **Regra do login:** `src/services/conectorClaude.ts`
  - OAuth 2.1 com PKCE S256 e registro dinâmico.
  - O registro só aceita retorno do Claude (`https://claude.ai|claude.com/api/mcp/auth_callback`) ou do computador (`http://localhost`/`127.0.0.1`).
  - Código vale 10 min e uma vez só.
  - Tokens: `crm_oa_` (1 h) e `crm_or_` (30 dias, trocado a cada uso). No banco, só o hash.
  - O acesso cai ao revogar, ao desativar a pessoa ou ao trocar a senha (`token_version`).
- **Repositório MySQL:** `src/services/conectorClaudeMysql.ts`. Inclui `autenticarCredencialClaude`, que aceita tanto a chave `crm_` quanto o token `crm_oa_`.
- **Protocolo MCP:** `src/services/mcpServidor.ts` (JSON-RPC, Streamable HTTP sem sessão, resposta em JSON).
- **Rotas:** `src/routes/conectorClaude.ts`
  - `/.well-known/*`, `/oauth/registrar|token|revogar`, `/claude/autorizar` e `/mcp`;
  - `/api/claude-conector/*`, usado pela tela de autorizar, com o login normal;
  - conexões em `/api/claude-chaves/conexoes`.
- **Ferramentas:** `FERRAMENTAS_CONECTOR` e `INSTRUCOES_CONECTOR` em `extensao-claude/server/`. São as mesmas da extensão, sem `crm_enviar_arquivo` e com `crm_guardar_documento` (texto `.md`/`.txt`).
- **Como o `/mcp` chega ao CRM:** chama a própria API em 127.0.0.1 com o token da pessoa, então a trava de `acessoClaude.ts` vale igual. `/api/claude-conector` entrou na lista de bloqueados do Claude.
- **Banco:** `migrations/196_claude_conector_oauth.sql`, só tabelas novas.
- **Telas:**
  - `public/claude-autorizar.html`;
  - Configurações → Claude (`public/app.js`): endereço para copiar e lista de conexões com Revogar;
  - depois de entrar, o CRM volta sozinho para a tela de autorizar (`claude_voltar`).
- **Testes:** `tests/conectorClaude.test.mjs` (17 testes de regra e protocolo) e `tests/conectorClaudeHttp.test.mjs` (de ponta a ponta com banco).
- **Documentação:** `docs/manual/16-ferramentas-acessos.md`, `docs/manual/17-decision-log.md`, `extensao-claude/README.md`, `docs/api/rotas.md`.

## Verificado
- `tsc` sem erro; `npm run lint` com 0 erros.
- `npm test` com 1817 testes passando, num MySQL 8.4 descartável no Docker, migrado do zero (202 migrations, inclusive a 196) e semeado como no CI.
- Ponta a ponta (teste HTTP), com resultado esperado em cada passo:
  - descoberta, registro e recusa de retorno de outro site;
  - autorizar, trocar o token e `initialize`/`tools/list`;
  - `crm_quem_sou` respondendo pela própria API;
  - `DELETE` pedindo "PRECISA DE CONFIRMAÇÃO";
  - token do Claude barrado na tela de autorizar e nas chaves;
  - token de renovação recusado na API;
  - revogação derrubando o `/mcp`.
- No navegador (Playwright), com capturas:
  - tela "Entre no CRM primeiro" → login → volta para autorizar → Autorizar redireciona para `claude.ai` com `code` e `state`;
  - painel de Configurações → Claude.
- Em produção, hoje, `/mcp`, `/oauth/token` e `/.well-known/...` respondem com a página do CRM: o nginx repassa tudo ao app.
- **Não verificado:** a ligação real com o claude.ai e o Claude Desktop (só é possível depois do deploy) e o CI do GitHub no branch.

## Decisões e porquês
- **MCP e OAuth escritos à mão, sem o SDK:** o app é CommonJS com Express 4, e o SDK é ESM com Express 5. O código ficou pequeno e testado pela mesma interface.
- **A extensão continua:** o conector roda no servidor e não lê arquivos do computador. A extensão segue para enviar PDF, DOCX e prints.
- **Sem `.html` no `crm_guardar_documento`:** o CRM serve o arquivo com o tipo gravado, e um HTML rodaria no endereço do CRM.

## Publicação
Publicado em 30/11 a pedido da Jessica ("PUBLIQUE"): `main` avançou para `9238320` e o deploy passou. Conferido em produção:
- `/.well-known/oauth-authorization-server` e `/.well-known/oauth-protected-resource/mcp` devolvem JSON;
- `/mcp` sem login responde 401 com o cabeçalho `WWW-Authenticate`;
- `/claude/autorizar` responde 200;
- o registro recusa o retorno de outro site;
- as 3 tabelas `claude_oauth_*` existem no banco.

## Pendente
- **Depois do deploy:** teste real com a Dra. Letícia no Claude Desktop e no celular.
- **Risco anterior a esta tarefa, não corrigido aqui:** `GET /api/documents/:id/file` devolve o arquivo `inline` com o tipo gravado. Um `.html` enviado pela extensão ou pela tela poderia rodar no endereço do CRM. Sugestão: forçar `attachment` ou `Content-Security-Policy: sandbox` para tipos que não sejam PDF ou imagem.
- `CRM_URL_PUBLICA` é opcional. Sem ela, o CRM usa o domínio do pedido com https.

## Próxima sessão
1. Piloto: adicionar o conector no Claude da Dra. Letícia, autorizar e testar "o CRM está conectado?" e "o que tenho esta semana?". Conferir a conexão em Configurações → Claude.
2. Skills: `verification-before-completion`, `security-threat-model`.
