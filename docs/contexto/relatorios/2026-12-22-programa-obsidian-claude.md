# 22/12/2026: programa para Windows 0.4.0 (ponte do Obsidian e "Ligar o Claude ao CRM")

## Pedido
Jessica, sobre os próximos passos do programa: "vamos fazer tudo isso". Os passos eram a ponte do Obsidian, a atualização automática, o Claude, o OCR e a transcrição locais, e o certificado. A atualização automática já existia desde 11/12 (0.3.0).

## Feito
- `scripts/ponte-obsidian/ponte.mjs` (versão 1.1.0):
  - o laço virou `rodarPonteObsidian(cfg, { aoMudar })`, com `parar()` e `agora()`;
  - a **trava** (`avaliarTrava`, `%LOCALAPPDATA%\crm-ponte-obsidian\trava.json`) faz só uma ponte escrever no cofre;
  - a tarefa do Windows chama o mesmo laço (`principal`).
- `desktop/` 0.4.0:
  - ponte do Obsidian no programa (só onde existe `.crm-ponte-obsidian.json`), com texto no ícone e "Atualizar o Obsidian agora";
  - **enquanto a tarefa antiga do Windows roda, o programa espera** (a cópia dela em `%LOCALAPPDATA%` não conhece a trava) e assume quando ela parar;
  - item "Ligar o Claude ao CRM…": copia `https://crm.../mcp`, mostra o passo a passo e abre o Claude Desktop (pacote da loja `Claude_pzs8sxrjxfjjc!Claude` ou `.exe`); sem Claude, abre o download;
  - o teste rápido usa uma pasta de dados própria e roda com o programa instalado aberto.
- Skill nova: `.claude/skills/programa-windows/SKILL.md`.
- Docs: `docs/manual/00-visao-geral.md`, `16-ferramentas-acessos.md` e `desktop/README.md`.

## Verificado
- Testes novos:
  - `tests/ponteObsidianTrava.test.mjs` (3): estados da trava; com outra ponte trabalhando, espera e não toca no cofre nem na trava; trava livre, pega, falha com servidor em erro e solta ao parar;
  - `tests/programaDesktop.test.mjs`: 2 novos, com as preferências do Obsidian e o passo a passo do Claude.
- Suíte completa: 2114 passaram, 0 falhas. Lint sem erros.
- Teste rápido no modo de desenvolvimento e no empacotado (0.4.0): carregou o CRM, com o conector `/mcp` mostrado.
- Detecção da tarefa antiga do Obsidian: respondeu "rodando", o certo, porque ela roda desde 22/12 às 9h31.
- **Não verificado:** o diálogo do Claude e a abertura do Claude Desktop clicando no ícone (não testei clicando); a ponte do Obsidian assumindo depois que a tarefa antiga for desligada.

## Decisões e porquês
- Trava no arquivo, e não "só desligar a tarefa": as duas versões podem conviver durante a troca sem escrever ao mesmo tempo no cofre.
- Conector pelo login, e não a extensão com chave, no menu do programa: é o caminho padrão, sem instalar nada (skill `conectar-claude-ao-crm`).

## Pendente
- **Jessica:** depois que a 0.4.0 entrar (sozinha, em até 4 h), desligar no Agendador de Tarefas as tarefas "CRM - ponte do Obsidian" e "CRM - ponte do TJES". O programa assume as duas.
- **OCR e transcrição no computador:** próxima etapa.
- **Certificado de assinatura:** compra da Jessica; o programa fica pronto para usar quando ele existir.

## Próxima sessão
Conferir no ícone "Obsidian: em dia" depois de a tarefa ser desligada. Seguir com o OCR e a transcrição locais (skill `programa-windows`).
