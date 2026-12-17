# Aviso "Unexpected token '<'… is not valid JSON" durante o deploy — 17/12/2026

## Pedido
A Jessica pediu "atualize o meu app" e eu recarreguei o programa do CRM. Logo depois ela mandou o print do aviso vermelho: "Unexpected token '<', "<html> <h"... is not valid JSON".

## Feito
- **App:** o programa para Windows já estava na versão mais nova (0.3.0, conferida no `latest.yml` do servidor). Recarreguei a janela com Ctrl+Shift+R pelo Agent Desktop. Parei quando vi uma movimentação aberta com texto selecionado, porque havia alguém usando o CRM.
- **Diagnóstico:**
  - no nginx da VPS, às 22:15:45 UTC (19h15 em Brasília) apareceram 502 em `/api/processes/85/sync`, na ponte do TJES e no status do WhatsApp;
  - o PM2 reiniciou nesse mesmo segundo, por causa do deploy do commit 524a947, só de documentação, de outra sessão;
  - a função `api()` (`public/app.js`) fazia `res.json()` na página HTML do 502.
- **Correção na tela** (`public/app.js`, `api()`):
  - a resposta é lida como texto e só depois convertida;
  - com 502, 503 ou 504 sem JSON, ou com a conexão caída, um GET espera e tenta de novo até 3 vezes;
  - POST, PUT e DELETE não são repetidos e mostram um aviso claro;
  - uma resposta que não é JSON vira mensagem clara e entra nos erros da tela.
- **Correção no deploy** (`.github/workflows/deploy.yml`, nas 3 tentativas): se só mudou `docs/` ou `*.md` desde o último deploy completo (`~/.ultimo-deploy-completo`), o deploy atualiza os arquivos e não reinicia o CRM. A marca é gravada depois de cada `pm2 save`.
- **Testes:** `tests/apiReinicioServidor.test.mjs` (novo, com 6 casos). O simulador de `tests/sessaoEntreAbas.test.mjs` ganhou `text()`.
- **Documentação:** runbook (incidente novo), `13-infraestrutura.md` (seção Deploy), decision log e ESTADO.

## Verificado
- Testes novos e o de sessão entre abas: 14 de 14 passando. Lint e bateria completa: ver o commit e a CI.
- A regra do `git diff` foi testada em commits reais:
  - 8ef2e7a..524a947 (só documentação): pula o reinício;
  - 7d48ab7..16ba0be e f19920a..0ebd958 (com código): reinicia.
- O YAML do workflow é válido (`js-yaml`).
- **Não verificado:**
  - o primeiro deploy depois desta mudança ainda reinicia, porque a marca não existe; isso é esperado;
  - o pulo só vale a partir do próximo commit só de documentação, que precisa ser acompanhado no log do Actions ("Só documentação desde…").

## Decisões e porquês
Ver o decision log de 17/12/2026:
- só GET é repetido, para não salvar duas vezes;
- a comparação é com o último deploy completo, e não com o commit anterior, por causa das novas tentativas;
- o PM2 em modo cluster foi descartado, porque os agendadores rodam dentro do processo.

## Pendente
- Acompanhar o próximo deploy só de documentação: o log precisa mostrar "CRM sem reiniciar".
- Ainda há 5 `res.json()` diretos em `public/app.js` (uploads e similares) fora de `api()`. Durante uma reinicialização, eles ainda podem mostrar o texto técnico. Baixa prioridade.

## Próxima sessão
Se o aviso voltar, siga o runbook ("Unexpected token '<'"). Skills: `diagnosing-bugs`, `verification-before-completion`.
