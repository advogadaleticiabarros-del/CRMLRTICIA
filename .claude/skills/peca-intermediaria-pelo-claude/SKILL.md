---
name: peca-intermediaria-pelo-claude
description: Produzir pelo Claude (MCP do CRM) as peças do meio do processo — réplica, contrarrazões, recurso inominado, apelação, embargos de declaração, recurso ordinário, recurso de revista, agravo, manifestação, laudo — e cuidar da biblioteca de defesas do réu (aprovar, ajustar, incluir). Use quando pedirem "faz a réplica", "responde o recurso do banco", "o que o banco alegou", "aprova a resposta", ou quando o dossiê da próxima peça vier errado.
---

# Peças do meio do processo pelo Claude

## Quando usar
- Para redigir qualquer peça depois da inicial. A inicial bancária tem a skill `peca-bancaria-pelo-claude`.
- Para aprovar, descartar ou mudar a resposta do escritório a uma defesa do réu.
- Quando o dossiê trouxer o tipo de peça errado, não achar o documento a responder ou não reconhecer uma defesa.

## Onde fica cada coisa
- **Regras puras:** `src/services/pecasIntermediarias.ts`.
  - `PECAS`: prazo e fundamento por rito, estrutura e cuidados de cada tipo de peça.
  - `tipoDaPeca`: o tipo a partir do ato da intimação.
  - `classificarDocumento`: o que é cada documento do caso.
  - `DEFESAS_BANCARIAS`: as 13 defesas de base.
  - `detectarDefesas`.
- **Banco:** `src/services/pecasIntermediariasMysql.ts` (`dossieDaProximaPeca`, `catalogoDeDefesas`, `registrarDefesa`, `decidirDefesa`). Tabela `defesas_reu` (migration 201).
- **O prazo e o ato:** vêm da análise da intimação (`analisarPrazoIntimacao`, em `prazoIntimacao.ts`), sobre o `deadlines.movement_id` → `process_movements`.
- **Rotas em `/api/claude`:**
  - `GET casos/:id/proxima-peca?prazo_id&trechos`;
  - `POST defesas/detectar`;
  - `GET defesas`;
  - `POST defesas`;
  - `PATCH defesas/:chave` (só admin).
- **Ferramentas do MCP:** `crm_dossie_da_proxima_peca`, `crm_defesas_do_reu`, `crm_registrar_defesa`.

## Passo a passo (o que o Claude faz)
1. `crm_identificar_caso` e, em seguida, `crm_dossie_da_proxima_peca`. Dizer em uma linha a peça e o "protocolar até".
2. **Sem `documentoRespondido`**, isto é, quando a contestação ou o recurso só está no PJe: pedir o PDF, ler uma vez e chamar `crm_defesas_do_reu` com o texto. Na extensão, guardar o PDF com `crm_enviar_arquivo` na pasta `processos`, para o próximo dossiê já achar.
3. Redigir seguindo a estrutura, os cuidados, as regras aprendidas, o modelo (`crm_modelos_de_peca`) e, na ação bancária, `crm_regras_acao_bancaria`. Responder cada defesa na ordem da contestação.
4. `crm_conferir_citacoes`, depois guardar no caso e, com o protocolo, marcar o prazo como cumprido.
5. Se a Dra. corrigir: `crm_registrar_licao` para a forma e `crm_registrar_defesa` para a resposta a uma defesa.

## O que pede o "sim" da Jessica ou da Dra.
- **Aprovar ou descartar uma resposta do escritório:** só a Dra. (`PATCH /api/claude/defesas/:chave`, com `{"status":"aprovada"}`). Nunca aprovar por conta própria.
- **Mudar as respostas de base no código:** vale para todas as peças, então registre no decision log.

## Como conferir
- Testes: `tests/pecasIntermediarias.test.mjs` (regras e defesas) e `tests/mcpJuridico.test.mjs` (ferramentas).
- Em produção, só leitura: `dossieDaProximaPeca(<caso>)` num caso com prazo pendente. Conferir o tipo de peça, o prazo e os documentos classificados.
- **Tipo errado:** ver o `ato` da análise e o `tipoDaPeca`. Ajuste com teste.
- **Defesa não reconhecida:** acrescentar sinais (pela `crm_registrar_defesa` com a `chave`, ou na base, com teste).
