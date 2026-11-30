# 30/11/2026: Claude com ligação completa ao CRM (extensão v0.2)

## Pedido
A Jessica perguntou como o MCP do CRM ajuda hoje e se liga no Claude Code. Depois: "não quero MCP só para leitura, quero produzir dentro do Claude e que ele vá para o CRM, quero fazer tudo e ligação completa com todas as autorizações".

Decisões dela (perguntadas antes de programar):
- **mensagem a cliente:** o Claude envia **depois de confirmar na conversa**;
- **excluir e mexer no financeiro:** o Claude **pergunta antes**.

## Feito (branch `feat/claude-escrita`)
- **A chave `crm_` vale na API inteira**, com as permissões da pessoa: `authenticate` em `src/middleware/auth.ts` reconhece a chave (`autenticarChaveDoClaude`). Tudo o que a tela faz, o Claude faz.
- **Trava no servidor**, em `src/services/acessoClaude.ts`:
  - bloqueado: `/api/claude-chaves`, `/api/auth`, `/api/security` (403);
  - pedem confirmação, respondendo 428 sem o cabeçalho `X-Claude-Confirmado: sim`: todo DELETE, gravação no financeiro (financial, receitas, parcelas, acordos, repasses, payments, cashflow, extratos, auditoria financeira, pagamentos do Dativo) e na administração (users, backup, office-settings, automation, retention, lawyers);
  - o resto passa direto.
- **Mensagem a cliente:** a marca do pedido (AsyncLocalStorage) é conferida no ponto de envio:
  - em `uazapiClient.request` (todo `/send/*`) e em `EmailService.sendEmail`;
  - sem confirmação, só sai para a equipe (os números do assistente e os e-mails de usuários ativos);
  - a marca vale até 2 min depois da resposta;
  - `uazapiInstance` repassa o erro, e o tratador global responde 428.
- **Histórico:** toda gravação do Claude fica em `access_logs`, com a ação `claude[✓] MÉTODO status caminho`.
- **Mapa da API para o Claude:** `GET /api/claude/rotas?grupo=` (`filtrarMapaRotas` em `claudeConsultas.ts`), que mostra a trava de cada rota.
- **Extensão 0.2** (`extensao-claude/`):
  - ferramentas novas: `crm_rotas`, `crm_chamar` (qualquer rota, com `confirmado`) e `crm_enviar_arquivo` (arquivo do computador vai para `/api/documents`, ligado ao caso, até 15 MB);
  - instruções novas: registrar sozinho a pasta para protocolo, o protocolo, o prazo cumprido e as tarefas, e pedir o "sim" antes do que é sensível;
  - README com o comando do Claude Code.
- Texto do cartão em Configurações → Claude (`public/app.js`).
- Documentação:
  - manual `16-ferramentas-acessos.md` e `17-decision-log.md`;
  - regra nova no `CLAUDE.md` (exceção da extensão na regra de mensagens);
  - `docs/api/rotas.md`.

## Verificado
- Testes novos `tests/acessoClaude.test.mjs` (14) e `tests/extensaoClaude.test.mjs` (9, reescrito).
- Suíte completa: 1780 passaram, 0 falhas, 34 pulados (os que pedem banco rodam no CI).
- Tipos sem erro; lint sem erros (os avisos são antigos).
- `mcpb validate`: o manifesto é válido.
- O servidor MCP abre por stdio e lista as 7 ferramentas (5 de leitura, 2 que gravam).
- Deploy e teste em produção: ver o ESTADO.md desta data.

## Decisões e porquês
- **Chave na API inteira, e não uma rota nova por ação:** "fazer tudo" com 554 rotas não caberia em rotas sob medida, e a regra de cada ação continua num lugar só (a rota da tela).
- **A trava no envio, e não numa lista de rotas:** 28 serviços enviam WhatsApp ou e-mail, e uma lista deixaria algum escapar.
- **A marca expira:** uma rotina iniciada durante o pedido não fica marcada para sempre.
- **A confirmação vem por cabeçalho, que só a ferramenta manda com `confirmado: true`:** o servidor recusa mesmo que o Claude esqueça de perguntar. O Claude ainda pode mentir sobre o sim; o histórico mostra o `✓`.
- **Efeito parcial possível:** uma rota que grava e depois tenta avisar um cliente pode gravar e devolver 428. Hoje, ao protocolar, o aviso ao cliente só entra na fila (envio manual), então isso não acontece.

## Pendente
- **Jessica:** gerar a chave e ligar no Claude Code (comando no README) ou instalar o `.mcpb` novo no Claude Desktop da Dra. (`npm run pack` gera o arquivo).
- "Desfazer" a última gravação do Claude e o resumo diário à Jessica do que o Claude registrou.

## Próxima sessão
1. Com a chave ligada, testar um fluxo real: identificar o caso, enviar a peça e mudar para Aguardando protocolo. Depois, conferir em Acessos.
2. Skills: `tdd`, `security-threat-model`, `verification-before-completion`.
