# 29/11/2026: login no computador "não entrava"

## Pedido
Jessica: "Estou tentando fazer login no desktop e não entra" / "no celular entrou".

## Feito
- **Diagnóstico pelo log do nginx:** o login do Windows foi aceito (`POST /api/auth/login 200`, 14h15), e no mesmo segundo `GET /api/notifications` deu 401 e a tela voltou para o login. O mesmo middleware aceitou `/api/notifications/count`, então o 401 veio de **outra sessão**: uma aba antiga do CRM aberta no computador (o servidor reiniciou às 3h36), cujo sino, a cada 60 s, recebia 401 e fazia `logout()`, apagando o `crm_token` salvo, inclusive o da sessão nova.
- **Correção:** `api()` em `public/app.js` adota a sessão mais nova salva por outra aba e tenta de novo uma vez. O logout só apaga a sessão salva se for a mesma que expirou.
- Runbook: incidente registrado em `docs/manual/14-runbook.md`.

## Verificado
- `tests/sessaoEntreAbas.test.mjs` (3): aba antiga adota a sessão nova sem logout; sessão vencida de verdade continua fazendo logout; sem repetição infinita. Suíte completa: 1702 passaram, 0 falhas. Lint sem erros.
- **Não verificado:** a Jessica entrando de novo no computador depois da publicação.

## Decisões e porquês
- Não sincronizar abas por evento `storage`: a correção mínima resolve o caso (aba antiga apagando a sessão nova) sem mudar o comportamento de logout de propósito.

## Pendente
- **WhatsApp do CRM desconectado** desde a manhã de 29/11 ("session is not reconnectable", rotina `whatsapp:verificar-conexao`). Precisa ler o QR code de novo (ver o runbook de 30/10). Depende de pessoa.

## Próxima sessão
Confirmar com a Jessica que o login no computador ficou. Se o WhatsApp continuar desconectado, seguir o runbook de 30/10.
