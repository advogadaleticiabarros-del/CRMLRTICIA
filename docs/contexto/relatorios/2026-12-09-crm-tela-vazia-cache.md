# 09/12/2026: CRM com tela vazia no navegador e no programa (Cache Storage corrompida)

## Pedido
Jessica: "não estou conseguindo acessar o CRM desse computador, navegador nem instalado, ajuste isso agora".

## Diagnóstico
- O servidor estava bem: a página abria por `curl` deste computador com código 200 em 0,3 s, e o nginx não tinha bloqueio.
- No `access.log`, deste IP só chegavam a ponte e o `curl`; nenhum pedido do navegador ou do programa.
- Num Chrome limpo, a tela de login aparecia e os pedidos chegavam. Então o problema estava nos dados guardados no computador.
- No programa, a página não respondia nem à pausa do depurador, e não havia processo de página. O log mostrou: `Terminating render process for bad Mojo message ... blink.mojom.CacheStorageCache` e `Renderer process crashed`.
- Causa: a cópia do site que o service worker (`public/sw.js`) gravava na Cache Storage. Mesmo com a pasta limpa, o service worker antigo recriou a cópia e a página caiu de novo em cerca de 1 minuto. A falha vem da própria gravação (`cache.put`), não de um arquivo velho. O disco C:, com 3,9 GB livres de 474 GB, pode ter contribuído.

## Verificado depois do deploy
- O programa trocou sozinho para o `sw.js` v4 e apagou a cópia (CacheStorage de 3,3 MB para 5 KB, `caches.keys()` vazio). A página caiu uma última vez na troca. Reaberta, ficou de pé, logada, sem nenhuma queda em mais de 1 minuto.

## Feito
- Programa: a pasta `%APPDATA%\CRM Jurídico\Service Worker` foi movida para um backup em `%TEMP%\crm-sw-backup-*`. Ele voltou a abrir já logado.
- `public/sw.js` v4: sem Cache Storage e sem `fetch` próprio (pedidos direto à rede); ao ativar, apaga toda cópia antiga. O Web Push e o clique na notificação continuam. O navegador troca o service worker sozinho na próxima abertura (`updateViaCache: 'none'` + `update()` em `app.js`).
- Teste `tests/swSemCacheStorage.test.mjs` (3): falhou antes e passou depois.
- Runbook `14-runbook.md` e espelho no Obsidian.

## Decisões
- Tirar a cópia do site em vez de consertá-la: o CRM não funciona sem internet de qualquer forma (tudo vem da API), e a cópia só servia de reserva. Ela agora causou uma queda total.

## Pendente
- **Liberar espaço no disco C:** (3,9 GB livres). Com o disco cheio, outras gravações podem falhar.
- Conferir o Chrome deste computador depois do deploy. Se continuar vazio: cadeado → Configurações do site → Excluir dados.
