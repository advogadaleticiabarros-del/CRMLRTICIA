# MCP jurídico, Fase 2: peças do meio do processo e defesas do réu (17/12/2026)

## Pedido
Jessica:
> "Você tem várias produções dela, já pode acessar o CRM e olhar, não preciso enviar nada, tem Obsidian também... Vamos seguir com o desenvolvimento."

A Fase 2 do plano (`2026-12-17-pesquisa-mcp-juridico.md`) trata da réplica, dos recursos e das demais peças intermediárias.

## O que o levantamento mostrou (CRM e Obsidian, só leitura)
- **CRM:** 198 iniciais, 87 documentos de recurso e manifestação, 11 "contestações" e 17 regras aprovadas pela Dra. em `peca_licoes`.
  - Quase todas as peças intermediárias são **minutas automáticas do Estagiário IA**: OpenAI, de 1 a 12 mil caracteres, com uma "Revisão da Petição".
  - As **contestações dos bancos não estão no CRM**: os documentos com "contestação" no nome são minutas da IA. A contestação fica no PJe.
- **Obsidian:** modelos e fichas ("Como escolher — Consumidor (RMC-RCC)", réplica RMC, contrarrazões, agravo), sem as teses preenchidas.
- **Conclusão:** em vez de outra esteira com IA, o Claude ganhou um dossiê preparado **sem IA**, que reaproveita a análise de prazo da intimação (`analisarPrazoIntimacao`) e uma biblioteca de defesas do réu.

## Feito
- **`src/services/pecasIntermediarias.ts`** (regras puras, 9 testes):
  - `PECAS`: 12 tipos de peça, com prazo e fundamento por rito (Juizado, Trabalho, CPC), estrutura e cuidados;
  - `tipoDaPeca`, `classificarDocumento` (a minuta da IA nunca conta como peça da parte) e `pedidoDeRedacao`;
  - `DEFESAS_BANCARIAS`: 13 defesas que os bancos repetem (contrato assinado, biometria, crédito em conta, prescrição, decadência, incompetência ou perícia, interesse de agir, ilegitimidade, gratuidade, má-fé, mero aborrecimento, portabilidade e refinanciamento, litispendência). Cada uma traz a resposta na linha da tese do escritório (ausência de prova de contratação válida) e os fundamentos;
  - `detectarDefesas`: reconhece as defesas por expressões, na ordem da contestação, com o trecho onde aparecem.
- **Migration 201 (`defesas_reu`):** guarda a decisão da Dra. sobre cada defesa (aprovada ou descartada, com a resposta dela) e as defesas novas registradas pelo Claude.
- **`src/services/pecasIntermediariasMysql.ts`:** `dossieDaProximaPeca`, que junta:
  - caso e rito;
  - prazo e ato, pela análise da intimação;
  - tipo de peça;
  - documento a responder, com o texto;
  - começo da nossa inicial;
  - defesas reconhecidas;
  - minuta da IA (só como referência);
  - modelos do cofre, regras aprendidas da área e pedido de redação.

  Também ficam aqui `catalogoDeDefesas`, `registrarDefesa` e `decidirDefesa`.
- **Rotas em `/api/claude`:** `casos/:id/proxima-peca`, `defesas/detectar`, `defesas` (GET e POST) e `defesas/:chave` (PATCH, só admin).
- **MCP 0.5.0** (25 ferramentas):
  - `crm_dossie_da_proxima_peca`, `crm_defesas_do_reu`, `crm_registrar_defesa`;
  - as instruções começam qualquer peça pelo dossiê e mandam responder as defesas na ordem.
  - Pacote em `Downloads\crm-juridico-0.5.0.mcpb`. O conector por login atualiza com o deploy.
- **Contador:** a gravação de lição e de defesa conta como atividade do tipo "peça".

## Verificado
- `npx tsc` sem erros; lint com 0 erros.
- `npm test`: 1.999 passam e 1 falha. A falha é `leituraEmParalelo` ("é mais rápido que um por vez"), um teste de tempo que falha com a máquina carregada; rodado sozinho, passou 3 de 3 vezes. Não tem relação com esta mudança.
- Testes novos: `tests/pecasIntermediarias.test.mjs` (9) e 4 a mais em `tests/mcpJuridico.test.mjs`.
- `npm run docs:api`: 576 rotas.
- **Em produção, só leitura, 5 casos reais com prazo pendente:** dossiê em 11 a 99 ms; tipo de peça, rito, ato e "protocolar até" corretos; 13 defesas reconhecidas no texto de teste. Nenhum modelo vinha sugerido (o cofre não tem recurso nem manifestação nas áreas de consumo e previdenciária); corrigido: o mesmo tipo de outra área serve, marcado `outraArea`, com palavras-chave próprias de cada tipo.

## Decisões
- As 13 respostas de base são **sugeridas** até a Dra. aprovar. Cada citação passa pelo `crm_conferir_citacoes` antes de ir para a peça. Registrado no decision log.
- A contestação continua no PJe. O Claude lê o PDF uma vez e manda o texto. Na extensão, guarda o PDF no caso, para o próximo dossiê achar sozinho.

## Pendente
1. **A Dra. revisar e aprovar as 13 respostas de base.** Pode ser pelo Claude ("aprova a resposta X") ou por `PATCH /api/claude/defesas/:chave`. Ainda não há tela para isso; se ela preferir, uma lista na Mesa é o próximo passo.
2. Instalar a extensão 0.5.0 nos computadores.
3. Respostas para defesas **trabalhistas** (justa causa, horas extras, rescisão indireta). A base de hoje é a bancária; o `crm_registrar_defesa` já aceita outras áreas.
4. **Fase 3:** protocolo de petição no processo que já existe (dar baixa no prazo daquela intimação).

## Skills
- Nova: `.claude/skills/peca-intermediaria-pelo-claude`.
- Atualizada: `conectar-claude-ao-crm` (0.5.0).
