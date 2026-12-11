# 11/12/2026 — Peças bancárias pelo Claude com o dossiê do CRM

## Pedido
Jessica: gastam muitos tokens lendo os mesmos documentos para iniciar peças. A maioria é o mesmo tipo de processo, cada cliente tem 2 ou mais empréstimos (às vezes cartão RMC/RCC) e os documentos são os mesmos para 1 a 5 processos de bancos diferentes. Ela quer que funcione em qualquer conta do Claude ligada ao CRM pelo MCP. Depois acrescentou: o que for protocolado deve ir para o Obsidian e, quando possível, virar modelo.

## Feito
- **Esteira separada** em `prepararPeca` (leitura única, contratos do banco e da tese, cálculos, modelo, fundamentos e regras) e redação. `produzirPeticao` continua igual por fora.
- **`briefingDaPeca`:** a peça preparada para o Claude redigir, sem o texto bruto dos documentos. Com `trechos`, vai até 20 mil caracteres das fontes.
- **`src/services/planoDoCliente.ts`:** quais contratos vão em cada ação e o que está sem ação, sem IA.
- **Rotas** `GET /api/claude/casos/:id/plano` e `/dossie`.
  - Trabalho demorado fica em segundo plano (`src/services/preparoEmSegundoPlano.ts`, guardado por 10 min).
  - Antes de terminar, a rota responde "preparando".
- **Conector e extensão:**
  - ferramentas `crm_plano_do_cliente` e `crm_dossie_da_peca`;
  - instruções "não releia os documentos; peça o dossiê";
  - manifesto atualizado.
- **Skill do projeto** `.claude/skills/peca-bancaria-pelo-claude`.
- **Documentação:**
  - manual: 06, 16 e 17;
  - README da extensão;
  - `docs/api/rotas.md`.

## Verificado
- Testes novos: briefing (3, inclusive "uma leitura serve às peças seguintes"), plano (5) e espera em segundo plano (4).
- Os 39 testes antigos da esteira continuam passando.
- `npm test`: 1950 testes, 0 falhas. `npm run lint`: 0 erros.
- Em produção, com dados reais:
  - o plano de um cliente com 39 contratos e 6 ações separou os contratos por ação, apontou 17 contratos sem ação e uma ação sem contrato, sem IA;
  - o dossiê de uma ação veio com 33 documentos, 1 contrato da ação, 25 fora, 91 descontos, os cálculos e 2 modelos, em 79 s na primeira leitura; o pedido tem cerca de 80 mil caracteres;
  - **bug achado no teste:** a 2ª ação do mesmo cliente leu de novo. Causa e correção no runbook: ações protocoladas ficavam fora da leitura única.

## Decisões
- As rotas prontas ficam dentro do conector, e não em skills locais, para valer em qualquer conta do Claude (decision log 17).
- Sem o texto bruto dos documentos por padrão: é o que mais gasta, e a ficha de fatos já traz a fonte de cada dado.

## Complemento (pergunta da Jessica: "incluiu os cálculos, a planilha de cada contrato e por quanto tempo?")
- O dossiê já mandava ao Claude os números por contrato: período, quantos descontos, total descontado, em dobro, atualizado e juros abusivos.
- **Lacuna corrigida:** a planilha .xlsx mês a mês e o demonstrativo PDF só eram gravados pela esteira do CRM. Agora o dossiê também grava os dois (`src/services/calculosDaPecaClaude.ts`), e o kit leva os da peça.

## Pendente
- Peças protocoladas → Obsidian e modelos, pedido da Jessica nesta tarefa. O cofre já tem `Modelos de Peças/` com fichas por área, e a ponte já leva as fichas para o CRM. Falta o caminho de volta: a versão final protocolada vira ficha de modelo.
- Teste com a Dra. ou um advogado no Claude Desktop.

## Próxima sessão
Skill `peca-bancaria-pelo-claude`. Para o Obsidian: `scripts/ponte-obsidian/ponte.mjs` (CRM → cofre).
