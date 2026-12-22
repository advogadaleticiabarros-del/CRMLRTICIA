# WhatsApp espelhado, atendente, ficha do cliente e janelas largas — 22/12/2026

## Pedido
Jessica: ficha com tudo do cliente; "odeio janelas estreitas em desktop, revise todas"; WhatsApp "inteiramente espelhado", porque a resposta da Dra. não aparecia; assistente de IA que atenda quem vem de campanha, menos indicação, "como se fosse a Dra. de fato".

## Feito
- **Espelho:** `espelhoWhatsapp.ts`, webhook, rotas e rotinas `whatsapp:espelhar` (3 min) e `whatsapp:espelhar-tudo` (4h20).
- **Tela:** envio com "enviando" e "não enviada", aba Sem resposta, texto guardado por conversa, colar e arrastar arquivo, tela inteira no celular.
- **Lívia:** sugestão na conversa e atendimento automático desligado (`atendimentoAutomatico.ts`).
- **Ficha:** `visaoCliente.js` com visão geral, WhatsApp e avisos; `fichaCliente` abre a mesma janela.
- **Janelas:** regra única em `styles.css` para mais de 100 janelas.

## Verificado
- Com uma Uazapi de mentira e conversa de 400 mensagens: 15 passos de uso passaram, no computador e no celular, sem erro de JavaScript.
- Suíte completa: 2.098 testes passam; CI e deploy verdes (c42489e).
- Em produção: webhook corrigido, atendimento automático sem registro (desligado) e espelho com 2 mensagens recuperadas e 103 status.
- Em produção, só contagens antes da correção (runbook).

## Decisões e porquês
Ver o decision log de 22/12/2026. A assistente **não** se passa pela Dra.: usa o tom dela e se apresenta como assistente virtual.

## Pendente
- **Jessica:** preencher as informações do escritório e ligar a assistente quando quiser; revisar as sugestões antigas paradas.
- Conferir no WhatsApp real, com uma mensagem da equipe para a própria equipe, se o ✓✓ chega.

- **Revisão dos módulos, mercado e MCP:** `docs/pesquisas/2026-12-22-revisao-dos-modulos-e-mcp.md`. Só levantamento; nada dela foi construído.
- **Conexão Google cai a cada 7 dias:** ver o runbook.

## Próxima sessão
Acompanhar `whatsapp:espelhar` nas rotinas e as primeiras respostas da assistente. Skills: `diagnosing-bugs`, `previa-visual`.
