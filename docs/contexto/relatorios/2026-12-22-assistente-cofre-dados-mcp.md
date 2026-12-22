# Assistente ligada, cofre de respostas, dados do WhatsApp e MCP — 22/12/2026

## Pedido
- Ligar a assistente para responder dúvidas jurídicas básicas com pesquisa, guardando cada resposta num cofre com índice.
- Dados do WhatsApp: quantos vieram, de qual canal, quais assuntos e o que mais der para aprender.
- MCP: ficha do cliente, conversas do WhatsApp, prazos e financeiro ("RESOLVA ISSO").

## Feito
- **Cofre de respostas** (`cofre_respostas`, `cofre_usos`, migration 204): pergunta em termos gerais, resposta, fonte oficial e usos. Reaproveita a mesma dúvida, pesquisa de novo depois de 180 dias, no máximo 40 pesquisas por dia. Conferir, corrigir ou bloquear pela tela. Cópia com índice no Obsidian.
- **Regras de envio mais firmes:** não entra em conversa que a equipe já atende, nem com contato pessoal, parceiro ou parte contrária; dúvida sem fonte oficial não sai; link não sai; percentual ou valor só se estiver no cofre.
- **Dados do WhatsApp** (`whatsapp_conversa_dados`): tipo, canal, área, assunto e cidade, de hora em hora, com dados pessoais ocultos. Anúncio clicado é registrado na chegada.
- **Tela** `public/assistente.js`, com as abas Atendimento, Cofre de respostas e Dados do WhatsApp.
- **MCP:** 8 ferramentas novas em `extensao-claude/server/escritorio.js`, sobre as rotas que já existiam e `/api/claude/{whatsapp,prazos,financeiro}`. Mais de um prazo por vez exige o "sim", conferido no servidor.

## Decisões
Ver o decision log de 22/12/2026. A assistente se apresenta como assistente virtual, não como a Dra.

## Próxima sessão
Skill `assistente-e-dados-whatsapp`. A pasta principal tem a extensão 0.6.0 de outra sessão sem commit: ver o ESTADO.
