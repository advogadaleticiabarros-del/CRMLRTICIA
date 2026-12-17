# Contador de tempo e produtividade + MCP jurídico fase 1 (17/12/2026)

## Pedido
Jessica:
> "Quero um contador de atividades e tempo trabalhado também, que vai para um painel de atividades e performance, tempo etc. [...] Precisa ser jurídico e profissional, temos o CRM, temos o Obsidian como um segundo cérebro, precisamos usar tudo que temos, e tornar o escritório funcional de alta performance, com responsabilidade para 2027."

Decisões dela:
- o tempo é contado **automaticamente, com ajuste manual**;
- **cada pessoa vê o seu e a administração vê todos**;
- as duas frentes (contador e MCP) andam **em paralelo**.

Este relatório continua o plano em `2026-12-17-pesquisa-mcp-juridico.md`.

## Feito
### 1. Contador de atividades e tempo trabalhado
- **Regras puras:** `src/services/atividades.ts`, com 15 testes em `tests/atividades.test.mjs`.
  - **Minuto ativo:** gravação no CRM, chamada do Claude ou sinal da tela.
  - **Pausas:** até 10 min contam; pausa maior fecha o bloco.
  - **Tempo por caso:** o minuto vai para o último caso aberto ou mexido no bloco.
  - **Atividades:** 14 tipos jurídicos, com a rota guardada sem números.
  - **Indicadores:** tempo, jornada, origem, % em casos, produção, prazos no prazo, vencidos abertos, atividades por hora e % pelo Claude.
  - **Desempenho do Claude:** mediana e p95 de cada ferramenta.
- **Banco:** migration `200_atividades.sql`, com 3 tabelas novas (`atividade_minutos`, `atividade_eventos`, `atividade_ajustes`). Nada do que já existia muda.
- **Gravação:** middleware `registrarAtividade` em `/api`.
  - Grava depois da resposta, então não atrasa ninguém.
  - Grava o minuto no máximo uma vez por pessoa e origem.
  - Erro de gravação nunca derruba o pedido.
  - As chamadas pela chave do Claude (`/api/claude/*`) passaram a ser marcadas como Claude.
- **Rotas:** `src/routes/atividade.ts` (presença, painel, equipe, Claude, ajustes).
  - Quem não é da administração só vê o próprio painel e só lança o próprio tempo.
- **Tela:** Dashboards → **Produtividade** (`public/produtividade.js`).
  - O sinal de presença só sai com a aba visível e mouse ou teclado nos últimos 2 min.
  - Cartões, tempo por dia com início e fim, origem do tempo, atividades por tipo, tempo por caso e lançamentos à mão.
  - Formulário "Lançar tempo fora do CRM".
  - A administração vê também a tabela da equipe e o desempenho das ferramentas do Claude.

### 2. MCP jurídico, fase 1 (extensão 0.4.0 e conector)
- **10 ferramentas novas:**
  - `crm_conferir_citacoes`, `crm_pesquisar_lei`;
  - `crm_perguntar_cerebro`, que consulta o cofre Obsidian;
  - `crm_modelos_de_peca`, `crm_intimacoes`, `crm_calcular_prazo`, `crm_agenda`;
  - `crm_registrar_licao`, com a rota nova `POST /api/claude/licoes`, que grava em `peca_licoes` como pendente;
  - `crm_meu_desempenho`, `crm_lancar_tempo`.
- **Instruções:** valem para qualquer peça. O Claude parte do ato, calcula o prazo pelo CRM, usa Cérebro, modelos e leis, confere citações antes de dar a peça como pronta e registra as correções da Dra. como lição. Também ganharam as regras de desempenho e de tempo trabalhado.
- **Alta performance:**
  - cada pedido leva o cabeçalho `X-Claude-Ferramenta`, e o painel mede o tempo de resposta de cada ferramenta;
  - as listas vêm curtas (modelos sem o texto, 30 intimações, agenda enxuta);
  - `/api/andamentos` aceita `limite`.
- **Pacote:** 22 ferramentas, em `Downloads\crm-juridico-0.4.0.mcpb`. O conector por login atualiza sozinho com o deploy.

## Verificado
- `npx tsc`: sem erros. `npm run lint`: 0 erros; os avisos são antigos, de outros arquivos.
- `npm test`: **1.987 passam, 0 falham**. Os 36 pulados precisam de banco e rodam no CI, junto com a migration 200 aplicada num banco do zero.
- Testes novos: `tests/atividades.test.mjs` (15) e `tests/mcpJuridico.test.mjs` (14). Dois testes antigos foram atualizados para as ferramentas novas: o do manifesto e o das instruções do conector.
- `npm run docs:api`: 571 rotas.
- **Não verificado no navegador nem em produção** nesta sessão. Conferir depois do deploy:
  - na aba Produtividade, o tempo de hoje aparece depois de alguns minutos de uso;
  - o Claude responde com as ferramentas novas.

## Decisões
- **Tempo pelo uso, sem cronômetro.**
  - Consulta em segundo plano (sino, alertas) **não** conta, para não medir aba esquecida.
  - Pausa de até 10 min conta.
  - Registrado em `docs/manual/17-decision-log.md`.
- **A Controladoria → Equipe continua.** Ela conta movimentos do mês a partir do histórico. O painel Produtividade é a fonte do tempo.
- **Parceiro externo e cliente não são medidos.**

## Pendente
1. **Aviso à equipe (LGPD, transparência)**, antes de olhar números de alguém. Sugestão de texto:
   > "A partir de agora o CRM registra o tempo de trabalho no sistema e no Claude (minutos em que há uso real, pausas de até 10 min contam) e as atividades feitas (peças, prazos, protocolos, documentos). Serve para organizar a carga de trabalho, prazos e honorários. Cada pessoa vê os próprios números em Dashboards → Produtividade; a administração vê os de todos. Audiências, reuniões e diligências podem ser lançadas à mão."
2. Instalar a extensão **0.4.0** no Claude Desktop de cada computador.
3. **Prazo de guarda** das tabelas `atividade_*`. Sugestão: eventos detalhados por 13 meses, resumos para sempre. Precisa da decisão da Jessica para entrar na rotina de retenção.
4. **Próximas fases do plano:**
   - réplica bancária com a biblioteca de defesas por banco (a Dra. precisa mandar 3 a 5 contestações com as réplicas);
   - dossiê do recurso;
   - protocolo de petição no processo que já existe;
   - jurisprudência própria do TJES e do TRT17;
   - atalhos no menu do Claude.
5. **Produtividade, próximos passos:**
   - meta de horas e de produção por pessoa na aba Metas (OKR);
   - tempo por cliente para conferir os honorários;
   - relatório semanal automático para a Jessica.

## Próxima sessão
- Conferir em produção o painel e a gravação do tempo.
- Começar a Fase 2 (réplica bancária) assim que chegarem as contestações.

## Skills
- Nova: `.claude/skills/painel-produtividade`.
- Atualizada: `.claude/skills/conectar-claude-ao-crm` (versão 0.4.0 e como gerar o pacote de novo).
