## Contexto do projeto — LEIA PRIMEIRO (regra desde 09/10/2026)

Qualquer sessão ou perfil novo do Claude começa lendo **`docs/contexto/LEIA-PRIMEIRO.md`** (quem é a usuária, regras de trabalho e de negócio, mapa do sistema) e **`docs/contexto/ESTADO.md`** (onde paramos e pendências). `docs/contexto/PROCEDIMENTOS.md` só quando a tarefa precisar.

**Ao terminar cada tarefa:** atualize `docs/contexto/ESTADO.md` (o que entrou, pendências novas ou resolvidas), escreva o **relatório da tarefa** em `docs/contexto/relatorios/AAAA-MM-DD-assunto.md` (skill `relatorio-final`: pedido, feito, verificado, decisões, pendente, próxima sessão; sem dados pessoais) e faça **commit + push automáticos**. O push publica na VPS sozinho; acompanhe com `gh run watch`. Acessos à VPS: arquivo local `C:\Users\prosy\CLAUDE.md`, fora do git.

## Todo processo vira skill do projeto (regra desde 11/12/2026, pedido da Jessica)

"Tudo que formos fazer aqui precisa ser construído uma skill, para não ficar refazendo e relendo processos que já têm rotas prontas."
- **Antes de começar:** confira se já existe skill em `.claude/skills/` para o pedido, e siga a skill em vez de investigar do zero.
- **Ao terminar uma tarefa que é um processo repetível** (operação no CRM, consulta, relatório, correção de dado, rotina com a Dra. ou o parceiro): crie a skill do processo em `.claude/skills/<nome>/SKILL.md`. Ela traz:
  - quando usar;
  - onde fica cada informação (tabela, rota, serviço);
  - o passo a passo com os comandos;
  - o que pede o "sim" da Jessica;
  - como conferir.
  Se o processo tiver várias etapas ou mexer no banco, deixe um script ou uma rota pronta para a skill chamar.
- **Aprimore a cada uso:** ao fazer de novo uma atividade que já tem skill, atualize a skill com o que mudou ou faltou, na mesma tarefa: caso novo, decisão da Jessica, erro encontrado.
- A skill entra no mesmo commit e é citada no relatório da tarefa.

## Uso obrigatório das skills

Antes de iniciar qualquer tarefa, analise quais skills instaladas são realmente aplicáveis. Ative somente as necessárias para a tarefa atual. Não use todas simultaneamente.

### Design e interface

- Use `frontend-design` ao criar ou redesenhar telas, dashboards, kanbans, formulários, tabelas, menus, páginas e componentes visuais. A interface deve ter identidade própria, aparência empresarial e não parecer um template genérico produzido por IA.

- Use `web-design-guidelines` ao criar, revisar ou finalizar qualquer interface. Verifique acessibilidade, contraste, responsividade, hierarquia, espaçamento, formulários, estados de erro, carregamento e interação.

- Use `vercel-react-best-practices` sempre que criar, revisar ou modificar código React, independentemente da hospedagem utilizada. Verifique desempenho, requisições, renderizações desnecessárias, carregamento e tamanho dos componentes.

- Use `vercel-composition-patterns` quando criar ou refatorar componentes React reutilizáveis, especialmente tabelas, filtros, formulários, modais, dashboards e componentes com muitas propriedades ou responsabilidades.

### Arquitetura e regras de negócio

- Use `domain-modeling` ao criar ou alterar entidades, relacionamentos, regras de negócio, bancos de dados ou fluxos envolvendo clientes, processos, contratos, parcelas, receitas, pagamentos, repasses, acordos, dativos, parcerias, correspondentes e usuários. Antes de modificar, identifique a fonte verdadeira de cada informação e evite duplicidade de regras.

- Use `improve-codebase-architecture`, caso esteja instalada, somente quando houver pedido de análise arquitetural, refatoração ampla, módulos excessivamente acoplados, duplicidade de serviços ou dificuldade de manutenção. Não faça grandes refatorações sem explicar impactos e riscos.

### Erros e correções

- Use `diagnosing-bugs` sempre que houver erro, comportamento inesperado, falha de integração, divergência financeira ou funcionalidade que parou de funcionar. Primeiro reproduza e identifique a causa raiz. Não faça alterações por tentativa e erro.

- Antes de corrigir um bug, registre:
  1. comportamento esperado;
  2. comportamento encontrado;
  3. causa provável;
  4. arquivos envolvidos;
  5. risco da alteração;
  6. forma de verificar a correção.

### Testes e validação

- Use `tdd` ao desenvolver regras críticas relacionadas a valores, parcelas, pagamentos, vencimentos, permissões, autenticação, webhooks, integrações, cálculos e movimentações financeiras. Não é obrigatório para pequenos ajustes exclusivamente visuais.

- Use `webapp-testing` quando for necessário testar fluxos reais no navegador, como login, cadastro, edição, filtros, pesquisas, formulários, pagamentos, kanban, responsividade e permissões.

- Use `verification-before-completion` antes de afirmar que qualquer tarefa foi concluída. Execute os testes, build, lint e verificações aplicáveis. Nunca informe que algo funciona sem evidência recente.

- **Nenhuma mensagem a cliente sem consentimento (desde 19/10/2026, ordem da Jessica):**
  - **Agentes:** só preparam rascunho com contexto (`prepararParaAprovacao`, em `src/services/aprovacaoMensagens.ts`), e a equipe envia, edita ou descarta em Escritório virtual → "Mensagens para aprovar". Nunca chame `sendText` para cliente num agente; o teste `tests/semEnvioSemConsentimento.test.mjs` barra isso no CI.
  - **Rodar agente à mão em produção:** nunca dispare envio a cliente; só mostre o que seria feito e peça confirmação.
  - **Extensão do Claude (desde 30/11/2026, decisão da Jessica):** o Claude ligado ao CRM pela chave `crm_` envia a cliente **só depois do "sim" da pessoa na conversa**. A trava fica no servidor (`src/services/acessoClaude.ts`, conferida em `uazapiClient` e `EmailService`); não a afrouxe sem nova ordem.

- **Portão de qualidade (desde 16/10/2026):** o push na `main` só publica se o workflow **Testes** passar (tipos, lint, banco do zero, testes com banco, vulnerabilidades, ponta a ponta). Antes do push, rode `npm run lint` e `npm test`. Criou ou mudou rota? Rode `npm run docs:api`. Mudança grande ou arriscada? Teste antes num branch (o CI roda sozinho em qualquer branch, sem publicar). Ver `docs/manual/13-infraestrutura.md`.

### Banco de dados

- Use `supabase-postgres-best-practices` ao criar ou alterar tabelas, migrations, consultas SQL, índices, relacionamentos, políticas de acesso, funções, triggers ou rotinas de banco de dados. A skill deve ser usada para Postgres mesmo que o sistema não esteja hospedado no Supabase.

- Antes de alterar o banco:
  1. verifique a estrutura existente;
  2. analise compatibilidade com dados atuais;
  3. evite perda de dados;
  4. apresente estratégia de migration;
  5. verifique índices, permissões e desempenho;
  6. não execute operação destrutiva sem autorização.

### Segurança

- Use `security-threat-model` ao implementar ou revisar autenticação, permissões, documentos, dados pessoais, dados jurídicos, financeiro, APIs, webhooks, integrações externas, uploads, sessões e acessos administrativos.

- Verifique especialmente:
  - separação de dados entre usuários e organizações;
  - controle de acesso por função;
  - exposição de dados pessoais;
  - LGPD;
  - vazamento de tokens e credenciais;
  - validação de webhooks;
  - uploads maliciosos;
  - SQL injection;
  - XSS;
  - acesso indevido a documentos;
  - registros de auditoria.

### Combinações recomendadas

- Nova tela ou redesign:
  `frontend-design` + `web-design-guidelines` + `vercel-react-best-practices`.

- Componente React complexo:
  `vercel-react-best-practices` + `vercel-composition-patterns`.

- Nova funcionalidade com regras de negócio:
  `domain-modeling` + `tdd` + `verification-before-completion`.

- Erro em produção:
  `diagnosing-bugs` + `verification-before-completion`.

- Alteração financeira:
  `domain-modeling` + `tdd` + `supabase-postgres-best-practices` + `verification-before-completion`.

- Integração com API ou webhook:
  `domain-modeling` + `security-threat-model` + `tdd` + `verification-before-completion`.

- Alteração no banco de dados:
  `supabase-postgres-best-practices` + `security-threat-model` + `verification-before-completion`.

- Revisão completa de uma funcionalidade:
  skill específica da área + `webapp-testing` + `verification-before-completion`.

### Procedimento obrigatório

Ao iniciar uma tarefa, informe brevemente:

"Skills ativadas: [nomes das skills] — Motivo: [justificativa]."

Se nenhuma skill for necessária, informe:

"Nenhuma skill especializada precisa ser ativada para esta tarefa."

Ao finalizar, apresente:
- skills utilizadas;
- arquivos modificados;
- testes executados;
- resultado do build;
- riscos ou pendências existentes.

Não considere uma tarefa concluída se houver erro de build, teste não executado, migration não validada ou comportamento não verificado.

### Documentação obrigatória (auto-manutenção, sem precisar pedir)

A pasta `docs/manual/` é a documentação viva do sistema (13 blocos de módulo + visão geral, fluxograma, runbook, onboarding, ferramentas/acessos, decision log — ver `docs/manual/00-visao-geral.md` pro mapa completo). A partir de 04/09/2026, ela precisa ser mantida em dia **junto** de qualquer alteração real no sistema, na mesma tarefa, sem que a usuária precise pedir ou invocar a skill de documentação — isso vale pra qualquer sessão, humana ou IA, que mexer neste repositório.

Sempre que uma tarefa:
- **mudar comportamento** de um módulo (nova regra, novo campo, fluxo alterado) → atualize o bloco correspondente em `docs/manual/` (conteúdo + linha do Changelog daquele arquivo) na mesma sessão, antes de considerar a tarefa concluída.
- **corrigir um bug ou incidente real** (algo que já estava quebrado em produção, não um ajuste de código ainda não lançado) → registre em `docs/manual/14-runbook.md`: sintoma observado, causa raiz, correção aplicada, e como qualquer pessoa ou IA reconhece e resolve se acontecer de novo. Isso vale mesmo pra correções pequenas — o pedido explícito da usuária foi "qualquer vírgula, erro e correção de erro deve ser documentado".
- **adicionar/remover uma integração, ferramenta ou acesso externo** → atualize `docs/manual/16-ferramentas-acessos.md`.
- **envolver uma decisão de arquitetura/produto não óbvia** (por que X em vez de Y) → adicione uma linha em `docs/manual/17-decision-log.md`.

Isso não é uma skill a mais pra ativar — é parte de terminar a tarefa, igual a rodar teste ou build. Ao apresentar o resumo final da tarefa (linha 106-111 acima), inclua também: **documentação atualizada** (qual arquivo, ou "não se aplicava — mudança sem impacto documentável").

### Espelho no Obsidian (leitura da usuária — desde 22/09/2026)

A pasta `docs/manual/` **continua sendo a fonte oficial** (git, deploy, regra acima) — mas existe uma cópia de leitura no cofre Obsidian da Dra. Letícia, em `C:\Users\prosy\Documents\CRM LETICIA\CRMLeticia\Documentação Técnica\`, com os mesmos 18 arquivos (mesmo nome, mesmo conteúdo). É só pra ela navegar com mais conforto — nunca edite esse espelho como se fosse a fonte, e nunca leia dele para tomar decisão técnica (leia sempre `docs/manual/` no repositório).

**Desde 25/11/2026 a cópia é automática:** a ponte do Obsidian (tarefa do Windows no computador do escritório) copia o manual publicado no servidor para o espelho depois de cada deploy. Só copie à mão se a ponte estiver parada (Configurações → Biblioteca de modelos de peça mostra a situação).

Sempre que um arquivo de `docs/manual/` for criado ou alterado nesta sessão (regra acima), **copie a mesma alteração pro arquivo correspondente no espelho** (mesmo nome de arquivo) antes de considerar a tarefa concluída — é o mesmo conteúdo, só em dois lugares. Se o caminho do Obsidian não existir nesta máquina/sessão (ambiente diferente do computador da Dra. Letícia), pule esse passo silenciosamente — a fonte em `docs/manual/` já está correta e é o que importa.

Antes de começar a mexer num módulo a pedido da usuária, ela pode esperar que você já tenha lido o contexto — não é preciso pedir pra ela reexplicar o que o módulo faz; leia o arquivo correspondente em `docs/manual/` (ou o espelho, se for mais conveniente na sessão) primeiro.

## Agent skills

### Issue tracker

Issues no GitHub Issues do repo (`gh` CLI). Ver `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` na raiz (criados sob demanda, não antecipadamente). Ver `docs/agents/domain.md`.

### Design de código (obrigatório)

Use a skill `codebase-design` em **todo** trabalho que crie ou reestruture código (módulo novo, refatoração, integração, feature que toque mais de um arquivo): projete módulos profundos (muito comportamento atrás de interface pequena), com dependências externas injetadas (APIs, banco, envio) pra permitir testar pela mesma interface que o resto do sistema usa. Combine com TDD. Pedido explícito da usuária (29/09/2026): "vamos usar em tudo que der".
