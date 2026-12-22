---
name: assistente-e-dados-whatsapp
description: Assistente Lívia que responde sozinha no WhatsApp, cofre de respostas e dados do atendimento. Use quando perguntarem quantos clientes vieram, de qual canal, quais os assuntos, o que a assistente respondeu ou por que não respondeu, ou para ligar, desligar, conferir ou corrigir respostas.
---

# Assistente, cofre de respostas e dados do WhatsApp

## Onde fica
| O quê | Tela | Código | Banco |
|---|---|---|---|
| Ligar, horário, o que pode informar | WhatsApp → Assistente → Atendimento | `atendimentoAutomatico.ts` (regras), `atendenteServico.ts` | `office_settings.atendente_automatico` |
| Dúvidas respondidas, com fonte | aba Cofre de respostas | `cofreRespostas.ts`, `cofreRespostasServico.ts` | `cofre_respostas`, `cofre_usos` |
| Pessoas novas, canais, assuntos | aba Dados do WhatsApp | `dadosWhatsapp.ts`, `dadosWhatsappServico.ts` | `whatsapp_conversa_dados` |
| Cópia do cofre no Obsidian, com índice | pasta `Cofre de Respostas` | `notasDoCofre`, pela ponte | não se aplica |

Pelo Claude: `crm_dados_whatsapp` e `crm_cofre_de_respostas`.

## Como a dúvida é respondida
1. A IA tira da mensagem a pergunta em termos gerais. Com CPF, telefone ou nº de processo, não guarda.
2. Procura no cofre: pergunta igual usa direto; parecida, a IA confirma se é a mesma.
3. Sem resposta: pesquisa só em gov.br, jus.br e leg.br, e guarda com a fonte. Limite de 40 por dia; vale 180 dias.
4. A resposta sai sozinha só se passar em `podeResponderSozinha`. Senão vira sugestão, com o motivo.

## Por que ela não respondeu
O motivo está em `atendente_rascunhos.alertas` ("não respondi sozinha: ..."). O total por motivo está na aba Dados.

## O que pede o "sim" da Jessica
Ligar, afrouxar qualquer regra de `podeResponderSozinha`, deixá-la responder a clientes ou indicações.
Nunca rode `gerarRascunho` à mão em produção com ela ligada: pode enviar mensagem de verdade.

## Desligar
Na tela (admin). Emergência: `ATENDENTE_DESLIGADO=1` no `.env` e `pm2 restart crm-juridico --update-env`.

## Conferir
- `tests/cofreNoAtendimento.test.mjs` faz o caminho todo com IA e WhatsApp falsos.
- Rotina `whatsapp:dados`, de hora em hora (minuto 25), classifica as conversas.
- Sem canal: a pessoa não disse e o lead não tem origem. Complete a origem no lead.

## Histórico
- 22/12/2026: criada e ligada a pedido da Jessica.
