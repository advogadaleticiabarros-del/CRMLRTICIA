# 22/12/2026 — "prompt() is not supported" no programa para Windows

## Pedido
Jessica: "o crm está apontando alguns erros", com o erro `Error: prompt() is not supported` em `escritorio.js` (tela `#escritorio`, programa CRMJurídico 0.2.1 / Electron 45).

## Feito
- O Electron não implementa `window.prompt()`. Dois botões usavam: **Descartar** em Escritório virtual → Mensagens para aprovar (`public/escritorio.js`) e mudar meta em Dashboards → Metas (`public/okr.js`).
- Novo ajudante `pedirTexto(titulo, rotulo, valorInicial)` em `public/app.js`: janela própria (classe `.modal`, z-index 150) por cima do modal aberto; devolve o texto ou `null` (Cancelar, Esc, clique fora).
- Os dois usos trocados por `await pedirTexto(...)`. No descarte, cancelar agora **não** descarta (antes descartava sem motivo).
- Teste-trava `tests/semPromptNoFrontend.test.mjs`: falha se algum `public/*.js` chamar `prompt(`.
- Runbook (`docs/manual/14-runbook.md`) e `ESTADO.md` atualizados.
- O `public/escritorio.js` tinha trabalho sem commit de outra sessão; o commit leva só a troca do `prompt` (montado a partir do HEAD). O resto continua só na pasta.

## Verificado
- Teste-trava passa; `eslint` sem erros nos arquivos mudados; `node --check` ok.
- Janela testada no Chrome (Playwright): devolve o texto digitado, mostra o valor inicial, Esc devolve `null` e o modal de baixo continua aberto.
- Suíte completa (`npm test`) e CI: ver a resposta final da sessão/`gh run`.
- **Não verificado:** clique real dentro do programa para Windows depois do deploy.

## Decisões e porquês
- Janela própria em vez do `#modal`: a lista de rascunhos já está no `#modal`, e reaproveitá-lo apagaria a lista.
- `confirm()` e `alert()` ficaram: funcionam no Electron.

## Pendente
- Jessica: conferir no programa para Windows que Descartar abre a pergunta e some o rascunho.

## Próxima sessão
Se aparecer outro erro do programa para Windows, veja o runbook ("prompt() is not supported") e use `diagnosing-bugs`.
