# 30/11/2026 — Enviar uma pasta inteira no card do cliente

## Pedido
Jessica: "Além de documentos eu preciso importar pasta completa para a produção para a mesa do cliente, para que eu possa usar em todas as produções do respectivo cliente."

## Feito
- Card do cliente → "Documentos do cliente": novo campo **"Enviar uma pasta inteira (com as subpastas; vale para todas as ações)"** (`<input webkitdirectory>`).
- Regra pura `arquivosDaPasta` em `public/loteCliente.js`: aceita PDF, imagens (png/jpg/webp) e Word; pula calado oculto, `desktop.ini`, `Thumbs.db`, `~$` do Word; avisa formato não aceito, mais de 15 MB e cópia repetida na pasta (mesmo nome e tamanho).
- Antes de enviar, confirmação com quantos sobem e quais ficam de fora; durante, "Enviando N de M"; no fim, quantos subiram.
- Cada arquivo vai para `POST /api/documents` com `client_id` e sem `case_id`, igual ao envio de arquivo solto: vale para todas as ações. O servidor não mudou; repetidos de documentos já existentes continuam fora da lista e do kit.
- O envio de arquivos soltos passou a usar o mesmo laço (com progresso) e conta só os que subiram.

## Verificado
- `tests/lotePasta.test.mjs` (4 testes, escritos antes do código): subpastas, lixo do sistema, formato, 15 MB, repetido, botão na tela.
- `npm run lint`: 0 erros. `npm run build` + `npm test`: 0 falhas.

## Decisões
- Só na tela, sem rota nova: a rota de documentos já aceita documento do cliente sem ação, e o envio um a um respeita o limite de 15 MB por requisição.
- Nome guardado é o nome do arquivo (sem a subpasta); o "Dar o nome padrão" continua valendo depois.

## Pendente
- Conferir na produção com uma pasta real de cliente (o seletor de pasta funciona no Chrome/Edge).

## Próxima sessão
- Se ela quiser arrastar a pasta para a tela (em vez de escolher), dá para acrescentar soltar-arquivo usando a mesma `arquivosDaPasta`.
