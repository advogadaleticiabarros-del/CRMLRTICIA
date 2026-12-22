---
name: revisar-erros-do-crm
description: Listar e corrigir os erros que o CRM registrou (tela e servidor). Use quando a Jessica colar um erro do CRM ("Error: ...", "tela: #...", "navegador: ..."), pedir "busque os erros do CRM e corrija" ou quando chegar aviso do sino sobre erro do sistema.
---

# Revisar erros do CRM

## Onde fica cada informação
- Tabela `erros_sistema` (produção): `id, origem ('tela' | 'servidor'), mensagem, local, detalhe, usuario, vezes, primeiro_em, ultimo_em, resolvido`. O erro que volta depois de resolvido reabre sozinho (`src/services/errosServico.ts`).
- Gravação: `src/routes/erros.ts` (erros de tela) e `rastrear()` em `src/index.ts` (servidor).
- Avisos da transcrição do WhatsApp **não** entram aqui: vão como notificação (`whatsapp_transcricao_falhou`, `src/services/whatsappTranscricao.ts`).
- Rotinas e backups: tabela `job_runs` (`job, status, message, ran_at`).

## Passo a passo
1. **Listar os erros em aberto** (só leitura). Na VPS, grave um `.cjs` em `/home/crmapp/app` (o `dotenv` e o `mysql2` só resolvem lá; o `.env` não pode ser lido pelo bash):
   ```js
   require("dotenv").config({ path: "/home/crmapp/app/.env" });
   const mysql = require("mysql2/promise");
   (async () => {
     const url = process.env.DATABASE_URL || process.env.MYSQL_URL;
     const c = await mysql.createConnection(url);
     const [r] = await c.query("SELECT id, origem, vezes, ultimo_em, LEFT(mensagem,120) msg, LEFT(local,90) loc FROM erros_sistema WHERE resolvido=0 ORDER BY ultimo_em DESC");
     console.log(r); await c.end();
   })();
   ```
   Rode com `chown crmapp arquivo; cd /home/crmapp/app && sudo -u crmapp node arquivo.cjs`, depois apague o arquivo.
2. **Para cada erro**, use a skill `diagnosing-bugs` e antes de mexer veja se já foi corrigido:
   - `git log -S"<trecho>"` e a data do commit comparada com `ultimo_em`; erro que não volta desde a correção só precisa da baixa;
   - erro de tela com "Cannot read/set properties of null" quase sempre é `await` terminando depois de a pessoa trocar de tela: depois do `await`, verifique se o elemento ainda existe e pare se não existir.
3. **Corrigir** no código, com teste quando for regra (limite, cálculo, validação).
4. **Publicar** pelo fluxo normal (lint, testes, commit, push, `gh run watch`).
5. **Dar baixa** só depois do deploy: `UPDATE erros_sistema SET resolvido = 1 WHERE id IN (...)` (é o mesmo que o botão "resolvido" da tela de erros).

## Cuidados
- A pasta principal costuma ter trabalho sem commit de outras sessões: trabalhe numa worktree sobre `origin/main` e nunca use `git pull --autostash` na pasta principal.
- Na worktree, rode `npm run build` e, nos testes, passe `JWT_SECRET` de teste (a worktree não tem `.env`).

## O que pede o "sim" da Jessica
- Nada para listar, corrigir código e dar baixa.
- Apagar registro de erro ou mexer em dado de cliente para "fazer o erro sumir": pede o "sim".

## Como conferir
- A consulta do passo 1 volta vazia (ou só com erros novos).
- Para erro de tela, abra a tela no CRM e repita o caminho que deu erro.

## Histórico
- 22/12/2026: primeira revisão. 8 erros em aberto: 3 corrigidos (`#cases`, MEGA, transcrição no limite do Groq) e 5 que já estavam corrigidos receberam baixa.
