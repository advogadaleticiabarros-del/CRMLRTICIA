# 10/12/2026: "TJES perdendo conexão o tempo todo"

## Pedido
Jessica: "TJES PERDENDO CONEXAO O TEMPO TODO, VERIFIQUE".

## Feito
- **Diagnóstico:** o TJES estava funcionando. Na manhã de 10/12, 122 consultas tiveram resposta (HTTP 200) pela ponte. O que caía era a ligação entre o computador do escritório e o CRM, sempre por pouco tempo. Havia três causas:
  1. **Deploys:** 3 deploys entre 9h09 e 9h26 de 10/12. Cada um reinicia o app, e o servidor devolve 502 por ~30 s.
  2. **Wi-Fi e internet do escritório:** 12 quedas do Wi-Fi em 3 dias (log WLAN, evento 8003). Em 10/12 o IP público trocou 2 vezes. No servidor, três IPs chamaram a ponte no mesmo dia.
  3. **Notebook desligado ou sem bateria à noite:** 07/12 e 08/12 tiveram suspensão por bateria. Em 10/12 ele só foi ligado às 08h33, então a rodada das 7h10 falhou. O vigia avisou no WhatsApp e leu o TJES quando o computador voltou, como previsto.
- **Por que parecia "o tempo todo":** o programa CRM Jurídico (`desktop/main.js`) avisava "A ponte do TJES perdeu a conexão" na **primeira** falha de leitura.
- **Correção:** nova regra `criarAvisoDaPonte` em `desktop/regras.js`. Ela avisa só depois de 5 min seguidos sem contato, uma vez por queda, e avisa também quando a ponte volta. Versão do programa: **0.2.1**. Instalador em `desktop/dist/CRM-Juridico-Instalador-0.2.1.exe` (fora do git).
- **Documentação:** `docs/manual/14-runbook.md` (incidente novo), `docs/manual/16-ferramentas-acessos.md` (changelog) e o espelho do Obsidian.

## Verificado
- Os testes de `tests/programaDesktop.test.mjs` (4 novos) primeiro falharam e depois passaram.
- `npm run lint`: 0 erros. `npm run build`: ok. `npm test`: 1.850 passaram e 0 falharam. Na 1ª rodada houve 1 falha isolada que não se repetiu.
- O instalador 0.2.1 foi gerado e o `app.asar` contém a regra nova.
- **Não verificado:**
  - o programa 0.2.1 instalado e rodando (a instalação pede administrador);
  - o aviso aparecendo de fato numa queda real de 5 min.

## Decisões e porquês
- **Tolerância de 5 min:** cobre deploys (~30 s) e a maioria das piscadas do Wi-Fi (50 s a 2 min). Queda maior que isso é real e merece aviso.
- **O servidor não mudou:** o vigia do WhatsApp já só avisa quando uma rodada do TJES falha. Os deploys continuam como estão; a ponte já se reconecta sozinha.

## Pendente (Jessica)
- Instalar o 0.2.1 por cima do 0.2.0.
- Deixar o notebook na tomada à noite.
- Desligar a tarefa do Windows "CRM - ponte do TJES": hoje ela roda junto com o programa, e são duas pontes.
- Se as quedas do Wi-Fi incomodarem, ver o roteador da Vivo ou usar cabo de rede.

## Próxima sessão
- Depois da instalação, conferir em `%LOCALAPPDATA%\crm-ponte-escritorio\ponte.log` que só uma ponte inicia ("ponte iniciada" uma vez).
- Conferir que `mni_credenciais.ultimo_ok_em` acompanha as rodadas.
- Skills: `diagnosing-bugs`, `verification-before-completion`.
