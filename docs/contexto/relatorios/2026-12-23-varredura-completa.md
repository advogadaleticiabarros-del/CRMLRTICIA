# 23/12/2026 — Varredura completa do CRM (pente fino)

## Pedido
Jessica: "faça uma varredura completa no CRM jurídico, destaque todos os erros, excesso de linhas, erros de comunicação entre os módulos, erros nos fluxos, o que falta ligar [...] compare com outros do mercado [...] olhe a segurança [...] para que eu possa receber outros assinantes [...] escritório virtual [...] agentes [...] leitura de movimentações, o que de fato o advogado tem que se envolver". No meio: "todos você precisa criar cards dentro da Central Satelis".

## Feito
- Documento completo: `docs/pesquisas/2026-12-23-varredura-completa.md` (achados, correções, agentes, Escritório virtual, mercado, plano para assinantes).
- Correções (ramo `auditoria/pente-fino`, depois `main`):
  - XSS: `esc()` em `field()` e em ~70 pontos de `public/app.js` e `public/assistente.js`.
  - Prova do backup em fluxo, com limite de tempo e erro real: `src/services/restoreService.ts`, `src/services/restoreFluxo.ts` (`executarSqlEmFluxo`).
  - `requireFinanceiro` em `src/middleware/auth.ts` e nas 13 rotas de dinheiro em `src/app.ts`.
  - Telefone com DDD: `src/utils/telefone.ts`, usado em `whatsapp-webhook.ts` e `uazapiInstance.ts`.
  - Caractere 0x08 trocado por `\b` em `briefingAudienciaRegras.ts` e `pjeJt/clientePjeJt.ts`.
  - Rotinas sem agente: `src/services/escritorioVirtual.ts`.
  - "Precisa de você": `quemPrecisaAgir` e filtros em `src/services/centralAndamentos.ts`; tela em `public/app.js` (`andamentosCaixa`).
- Manual: `14-runbook.md` (6 incidentes), `10-monitoramento.md`, `12-usuarios.md`, `13-infraestrutura.md`, `17-decision-log.md`.
- Satelis Central: #191, #192, #202 a #205 e #308 (em andamento nesta tarefa); #309 a #326 (pendências e desenvolvimento).

## Verificado
- Linha de base antes de mexer: build ok, lint 0 erros (32 avisos), 2.140 testes, 0 falhas.
- Travas novas falham no código antigo e passam no novo (`travasDeSeguranca`).
- Produção (só contagens): OOM do kernel em 20/12 03:36 matando o CRM (3 GB); a cópia do MEGA tem 1.021 MB; 987 falhas `invalid_grant` da agenda em 7 dias; 1.796 andamentos em 30 dias; a regra nova medida nos dados reais deu 218 para decidir, 50 para a equipe e 1.528 rotina.
- Bateria completa, CI e deploy: ver o fim deste relatório.

## Decisões e porquês
- Triagem por regra fixa, não por IA: os títulos dos tribunais se repetem, não há custo, e sem regra o andamento vai para a equipe, nunca some como rotina.
- Financeiro: `admin`, `advogado` (é o papel da Dra.) e `staff`.
- Telefone: o mesmo número em duas fichas fica na mais antiga, para não perder documento; DDD diferente não liga.
- O Escritório virtual 2.0 ficou como proposta com prévia, por causa da regra de 17/11 (visual sem mudar o uso).
- Trabalho feito num worktree separado (`C:\Users\prosy\crm-pente-fino`), porque a pasta principal está no ramo `feat/intimacao-na-hora`, com arquivos de outra sessão.

## Pendente
- Jessica: publicar o app do Google e reconectar (#309); assuntos que a Lívia pode enviar sozinha (#316); aprovar a prévia do Escritório virtual 2.0 (#318).
- Conferir a prova do backup de domingo, 27/12 (#322).
- Ao juntar `feat/intimacao-na-hora`, pôr `mni:intimacoes` no agente Dra. Tereza (#323).
- Desenvolvimento para assinantes: #203 (permissões por módulo), #313 (sessão em cookie), #69, #70, #71 e #73.

## Próxima sessão
1. Ver o cartão #322 depois de 27/12.
2. Atacar #203 (matriz de permissões): é o maior bloqueio para vender.
3. Skills sugeridas: `satelis-central`, `security-threat-model`, `tdd`, `codebase-design`.
