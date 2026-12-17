---
name: conectar-claude-ao-crm
description: Ligar o Claude (Desktop, navegador, celular ou Claude Code) ao CRM pelo conector MCP ou pela extensão com chave, e resolver erro de conexão ou de login na hora de autorizar. Use quando perguntarem "como coloco o MCP do CRM em outro Claude", "deu erro no conector" ou "não entra na hora de autorizar".
---

# Conectar o Claude ao CRM

## Dois jeitos
- **Conector pelo login (padrão):** não instala nada. Mais detalhes em `extensao-claude/README.md`.
  - **No Claude (Desktop, navegador ou celular):** Configurações → Conectores → Adicionar conector personalizado → URL `https://crm.advogadaleticiabarros.com.br/mcp` → Conectar → entrar no CRM → Autorizar.
  - **No Claude Code:** `claude mcp add --transport http --scope user crm-juridico https://crm.advogadaleticiabarros.com.br/mcp`, depois `/mcp` para entrar.
  - **Limite:** não lê arquivos do computador.
- **Extensão com chave (para enviar PDF, DOCX e print):** a chave é gerada em Configurações → Claude (extensão), no CRM.
  - **No Claude Desktop:** instalar o arquivo `crm-juridico.mcpb`. A versão atual é a 0.5.0, de 17/12/2026, com 25 ferramentas.
  - **Gerar o pacote de novo depois de mudar a extensão:**
    1. em `extensao-claude/`, rodar `npm run validate` e depois `npm run pack`;
    2. copiar o pacote para `Downloads\crm-juridico-<versão>.mcpb`;
    3. subir a versão no `manifest.json` e no `package.json` (o teste confere se as duas batem);
    4. listar as ferramentas novas no `manifest.json`.
  - **Conferir se o pacote está velho:** `find extensao-claude/server -newer extensao-claude/crm-juridico.mcpb`.
  - **No Claude Code:** `claude mcp add crm-juridico --scope user -e CRM_URL=... -e CRM_CHAVE=... -- node <repo>/extensao-claude/server/index.js`.
- **Cada perfil do Claude Code guarda os seus MCPs à parte:** repita a ligação em cada perfil.
- **Plano Pro individual:** desligar o treino em Privacidade.

## Quando der erro
- **"Use POST.":** o link foi aberto no navegador. Ele só funciona colado em Conectores.
- **Servidor no ar?** Confira:
  - GET `/mcp` tem que dar 405;
  - um POST sem login tem que dar 401 com `WWW-Authenticate`;
  - `/.well-known/oauth-protected-resource/mcp` tem que dar 200 com JSON.
- **Ver em que passo falha:** no log do nginx da VPS, filtre por `mcp|oauth|well-known|claude/autorizar|claude-conector`.
  - O fluxo normal é: POST /mcp 401 → well-known → `/oauth/registrar` 201 → `/claude/autorizar` → `/api/claude-conector/pedido` 200 → `/aprovar` → `/oauth/token`.
  - **`pedido` com 401 em laço, a cada 1 a 3 s:** é login vencido guardado no navegador. Foi corrigido em 11/12/2026 com duas travas: `public/claude-autorizar.html` apaga o login vencido, e `voltarParaClaudeSeLoginValer` em `public/app.js` confere `/api/auth/me` antes de voltar. Testes em `tests/claudeAutorizarLogin.test.mjs`.
  - **Contorno:** clicar em Sair no CRM e entrar de novo.
  - Se o laço voltar, a trava quebrou: rode os testes e veja `docs/manual/14-runbook.md`.
- **Depois de ligar, confira** em Configurações → Claude, no CRM: a conexão aparece lá, e o botão Revogar a corta.

## Regras
- Qualquer mudança no login ou no redirecionamento: teste sem login, com login válido e com login vencido antes de publicar.
- O conector usa a mesma trava da extensão (`src/services/acessoClaude.ts`). Mensagem a cliente só sai com o "sim" na conversa.
