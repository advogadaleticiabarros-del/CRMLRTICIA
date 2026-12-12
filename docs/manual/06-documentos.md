# 06 · Documentos e peças

**Área:** Atuação jurídica · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 03/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

Documentos podem ser gerados por template (preenchimento automático) ou redigidos por IA (com sistema anti-invenção: dado não confirmado nos autos vira `[colchete]` visível e contado antes de abrir). Arquivo digital organizado em pastas por cliente, guardado no MEGA, com assinatura eletrônica integrada.

## Contexto

Consulte pra entender a diferença entre os dois jeitos de gerar documento, como funciona a camada anti-invenção da IA, ou onde um documento fica guardado.

## Duas formas de gerar um documento

- **Modelo com preenchimento automático** — um template com marcadores (`{{cliente_nome}}`, `{{advogada_oab}}`, etc.) que o sistema preenche sozinho com os dados do cliente, do caso e da advogada responsável ao gerar. Bom pra documentos padronizados: procuração, contrato, declaração.
- **Peça redigida por IA** — petições e minutas montadas pela IA a partir do caso (Estagiário IA e gerador de petição). Nesses casos, tudo que a IA **não conseguiu confirmar nos autos** aparece marcado entre colchetes no texto — o sistema conta essas pendências e mostra quantas e quais são antes de você abrir o documento, pra nunca protocolar algo com um dado inventado sem perceber.

## Arquivo digital (GED)

Pastas automáticas por cliente: contratos, procurações, documentos pessoais, processos, financeiro, audiências, e (específico do Dativo) nomeação, certidão de audiência, comprovante de atuação, outros. Documentos têm status (pendente, recebido, assinado, arquivado) e ficam guardados no MEGA (armazenamento externo, não ocupa disco do servidor).

## Esteira de produção (tela Produção)

Acompanha o trabalho de **redigir e protocolar** uma peça, por etapa: Em análise → Separação de docs → Criação inicial → Revisão inicial → Aguardando protocolo → Protocolado → **Concluído** (ou Recusado, que trava o card até reverter). SLA de 10 dias corridos, pausado automaticamente enquanto houver pendência aberta no card.

**Mover o card (desde 21/10/2026):**
- o quadro ocupa a altura da tela e cada coluna rola por dentro, então a barra lateral e as setas ficam sempre à vista;
- a roda do mouse sobre uma coluna desce os cards; sobre o título das colunas, anda para o lado;
- ao arrastar um card até a borda, o quadro anda sozinho para a coluna seguinte;
- também dá para trocar a etapa pelo seletor do próprio card.

**Mesa do caso (desde 22/10/2026).** Clicar num card abre a mesa do caso em tela cheia (antes era um modal com 17 blocos empilhados e a peça só para ler). Pedido da Jessica: "preciso estar imersa caso a caso, ter uma visão clara do início, meio e fim, e poder usar o CRM plenamente, sem precisar sair de lá de dentro, a não ser para copiar a versão final e conferir dentro do Jusbrasil".
- **Topo:** cliente, caso, prazo (10 dias), "Recusar caso" e "Avançar para…" (protocolo pede o número do processo, como antes).
- **Régua:** Preparação (Em análise, Separação de documentos), Produção (Criação inicial, Revisão inicial) e Protocolo (Aguardando protocolo, Protocolado, Concluído). Clicar numa etapa mostra "o que fazer" e "pronto para avançar quando", com o que já está cumprido. A régua orienta, não trava.
- **Esquerda, o caso:** partes (editar), valor da causa, prescrição, resumo dos documentos (checklist, quantos há no caso, mensagens ao cliente esperando aprovação), responsável e etiquetas. "Prazos e movimentações" abre a ficha do processo.
- **A mesa abre no trabalho de cada etapa** (desde 22/10/2026, à tarde):
  - Em análise: aba **Caso**;
  - Separação de documentos: aba **Documentos**;
  - Criação inicial e Aguardando protocolo: **Peça**;
  - Revisão inicial: **Peça com o parecer da revisão ao lado** (botão "Esconder o parecer");
  - Protocolado e Concluído: aba **Caso**, com o resumo do protocolo.

  Ao avançar a etapa, a mesa muda junto.
- **Aba Caso:**
  - resumo do protocolo, quando já protocolado: nº do processo, data, versão protocolada, valor da causa e se o acompanhamento nos tribunais está ativo;
  - relato do atendimento e relato escrito pela Dra. Camila a partir do WhatsApp;
  - análise da Dra. Helena, com os pontos graves primeiro e a fonte de cada um. "Analisar de novo" roda em segundo plano, sem avisar no WhatsApp da Dra.; pedido de reenvio ao cliente vira rascunho para aprovar.
  - A análise lê as fotos e os PDFs do WhatsApp e os documentos do caso, tanto os guardados no CRM quanto os que vieram da pasta do Google Drive só com o link (baixados na hora). Se nenhum arquivo pôde ser lido, o aviso diz quantos estão só no Drive e pede para conferir se a pasta está compartilhada com a conta Google do CRM.
- **Aba Documentos:**
  - aviso de mensagens ao cliente esperando aprovação, com atalho;
  - checklist grande, em que clicar marca o que chegou;
  - coleta da Dra. Camila: o que pediu, o que chegou e as cobranças preparadas;
  - enviar arquivos (escolher ou arrastar; PDF, foto ou Word, até 15 MB);
  - pasta do Drive e a lista dos documentos do caso. **A pasta é lida sozinha** a cada 30 minutos (7h–21h) enquanto o caso está em produção, antes do protocolo: arquivos novos, inclusive de subpastas, entram no caso já lidos pela IA. **"Atualizar da pasta"** puxa na hora (em segundo plano, com aviso no sino) e, se o Google recusar, o sino diz o motivo e o que fazer (por exemplo, compartilhar a pasta com a conta Google do CRM). No caso que vem do e-mail da parceria, o link da pasta já fica gravado no card e é a mesma pasta onde os anexos do e-mail foram salvos (desde 30/10/2026). Código: `src/services/pastaDrive.ts`.
- **Centro, abas Caso, Documentos, Peça, Revisão, Cálculos e Dossiê da peça.** A aba **Cálculos** mostra a planilha do Calculista (ver Esteira da petição inicial) com o botão "Baixar planilha (.xlsx)". Na Peça:
  - o texto abre como folha de papel e é editável: negrito, itálico, sublinhado, alinhamento, listas, recuo, títulos e citação;
  - os campos a preencher ficam em amarelo, e "Próximo" pula entre eles;
  - salva sozinho (ou Ctrl+S);
  - colar do Word ou de um PDF mantém só a formatação de peça.
- **Versões:** a 1ª edição de uma versão da equipe cria a versão da Dra. ("v3 · edição da Dra."); a da equipe fica intacta. "Comparar com a versão da equipe" mostra só os trechos que mudaram (laranja saiu, azul entrou).
- **O que a equipe aprende:** comparando as versões, o redator e a Laya anotam lições ("o que mudou" e "regra proposta"). "Aprovar como regra" vale para as próximas peças da área; "Só neste caso" vale só para o caso. As regras entram na redação das próximas petições. A comparação roda sozinha ao marcar a versão final, ou pelo botão.
- **Versão final:** "Marcar como versão final" trava a edição (há "Destravar"). "Copiar para o Jusbrasil" copia com a formatação (Times 12) e avisa se ainda há campos em amarelo; "Copiar sem formatação" copia o texto puro. A cópia fica registrada na linha do tempo.
- **Direita:** pendências (pausam o prazo), recado no portal do cliente, observação do card e uma linha do tempo única (equipe, agentes e jornada).
- **Segurança:** o texto formatado é limpo no servidor por lista fechada (parágrafo, negrito, itálico, sublinhado, títulos, listas, citação, tabela e alinhamento). Script, link, imagem e estilo extra nunca são gravados. A versão em texto puro continua sendo a que a revisão e a Dra. Vera leem.
- Código: `public/mesa.js`, `src/routes/mesa.ts`, `src/services/mesaCaso.ts`. Migration 168 (`documents.content_html`, `versao_de`, `final_em` e a tabela `peca_licoes`). Testes: `tests/mesaCaso.test.mjs` e o teste de ponta a ponta "Mesa do caso" em `e2e/essencial.spec.mjs`.

**Importante — "Concluído" aqui não é o caso encerrado.** Significa só que a peça foi protocolada e o trabalho de produção daquela demanda terminou — o **caso em si continua ativo**, seguindo dali em diante pela esteira processual normal (acompanhamento de movimentação, prazos, audiências — ver [Processos e prazos](04-processos.md)), não pela esteira de produção. "Concluído"/"Protocolado" só tiram o card da contagem de "Em produção" e param o relógio do SLA de redação — não mudam o status do processo.

## Card único do cliente: várias ações, um card (desde 30/10/2026)

Pedido da Jessica (caso real com 6 bancos): "preciso de tudo centralizado em um único card, pois está bem bagunçado criar vários cards diferentes, mesmo que vamos fazer vários processos distintos para protocolar... 80% o CRM deve me entregar pronto, organizado, com os documentos renomeados e as peças prontas para que eu revise e protocole um a um".

**Regra de divisão (Jessica, 30/10):** cada banco (parte contrária) tem a **sua peça**. RMC e RCC **do mesmo banco** podem ir juntos (faixa "processo único"). Empréstimo consignado e cartão consignado (RMC/RCC) do mesmo banco são **peças diferentes** por padrão (regra de 22/10, confirmada pela Jessica em 30/10), mas **a Dra. pode juntá-los à mão** numa inicial só (desde 31/10/2026, ver "Juntar em uma inicial", abaixo). Bancos diferentes nunca se juntam.

**No quadro:** cliente com **2 ou mais ações antes do protocolo** aparece como **um card** ("6 ações", com os bancos embaixo), na etapa da ação mais atrasada, com o maior prazo e a soma das pendências. **Arrastar o card do cliente (desde 30/10/2026):** para a frente, avançam as ações que ficaram para trás (a que já está à frente fica onde está); para trás, voltam todas. Cada ação passa pela mudança de etapa normal (com as mesmas travas, o histórico e a peça gerada com IA ao entrar em Criação inicial, que pede confirmação). Protocolar e recusar continuam uma ação por vez, na tela do cliente. A lista do que mover vem do servidor (`acoesParaMover`, em `loteProducao.ts`). Ação protocolada volta a ter card próprio (já é um processo, com nº).

**Conferência "uma peça por banco" (desde 30/10/2026, pedido da Jessica: "se forem RCC e RMC de banco diferentes devem ser duas peças... isso precisa ser confirmado também na leitura dos documentos"):** os cartões RMC/RCC lidos nos extratos (`cliente_contratos`) são conferidos contra as ações do cliente (`conferirPecasPorBanco`, em `contratosDoCaso.ts`). Cada banco com cartão é uma peça. O CRM avisa quando:
- **falta ação:** há RMC/RCC de um banco sem ação contra ele ("precisa de uma peça própria", ou tirar o contrato das peças na mesa, se não for contestado);
- **bancos misturados:** uma ação está contra dois bancos, ou a Dra. pôs um contrato numa ação de outro banco ("cada banco é uma peça");
- **ação sem contrato:** a ação de cartão é contra um banco que não aparece nos cartões lidos (conferir o extrato ou o réu);
- **banco não identificado:** o contrato foi lido sem o banco (conferir no extrato de empréstimos do INSS);
- **mesmo banco separado:** duas ações de cartão contra o mesmo banco, que podem ir numa peça só ("Ver e juntar").
**Leitura única dos documentos do cliente (desde 30/10/2026, pedido da Jessica: "os documentos de todos os processos do Valmiro são os mesmos, quero que leia uma vez só... isso vale para as outras produções similares também... se for a mesma pasta, uma leitura só"):** vale para qualquer cliente com mais de uma ação em produção (antes do protocolo, mesma área).
- **Arquivo:** o arquivo do Drive que outra ação já leu (mesmo ID, ou seja, a mesma pasta) tem a leitura **copiada**, sem baixar e sem IA. Arquivo com o mesmo conteúdo (cópia em outra pasta, PDF juntado em cada ação) também é lido uma vez: a memória é pelo conteúdo (`documento_leituras`, `leituraUnica.ts`).
- **Ficha de fatos:** a Dra. Helena lê os documentos de **todas as ações do cliente juntas** (o mesmo conteúdo entra uma vez) e lista tudo, de todos os bancos. A ficha fica guardada. Enquanto os documentos forem os mesmos, as outras peças e o "Ler os contratos" usam a ficha guardada, e cada peça separa o que é do seu banco. Mensagem nova no WhatsApp ou anotação nova **não** obriga a ler de novo. Documento novo ou diferente, sim. Peças pedidas ao mesmo tempo esperam a mesma leitura. Leitura que falhou não fica guardada.
- **Continua por peça:** a escolha do modelo, os fundamentos e a redação, que usam os documentos da própria ação (já lidos, sem IA de novo). A nota da produção e o aviso do sino dizem quando a leitura foi reaproveitada.

Contrato tirado das peças pela Dra. não conta, e empréstimo consignado fica fora desta conferência. **Onde aparece:** na tela do cliente (bloco "Uma peça por banco"), na Mesa → aba Caso → "Contratos nos documentos", no aviso do sino depois de "Ler os contratos agora" e no "A conferir" do dossiê de cada peça gerada. Só avisa: quem decide é a Dra.

**Ao clicar, abre a tela do cliente** (reorganizada em 31/10/2026, pedido da Jessica: "ao abrir o card, preciso de uma introdução do caso, está muito bagunçado"):
- **Sobre o caso (primeiro bloco)** (refeito em 31/10/2026; a 1ª versão mostrava a descrição da ação do Itaú como se fosse o caso inteiro, que tem 6 bancos): a síntese é do **cliente inteiro** e sai só do que foi **lido nos documentos**, sem IA e sem completar nada (`sinteseCaso.ts`):
  - **assunto**, número de ações e etapa, e um **parágrafo de síntese**: quantos contratos e com quantas instituições o extrato de empréstimos do INSS mostra, por tipo (empréstimo consignado, refinanciamento, cartão RMC/RCC), quantas ações há, se alguma instituição está sem ação, e por qual parceria e quando o caso chegou. Sem o extrato lido, diz que os contratos ainda não foram lidos e pede "Ler os contratos" na mesa;
  - **relato do cliente no atendimento** (o do lead, com a senha do Meu INSS retirada). A descrição de cada ação, gerada a partir do e-mail do parceiro (uma por banco), **nunca** é usada como relato do caso;
  - **próximo passo** do card inteiro (travado / gerar / revisar / protocolar, com os bancos) e **alertas**: instituição com contrato lido e sem ação; ação sem nenhum contrato daquele banco no extrato lido;
  - **instituições e contratos:** por instituição, a ação e a situação dela, cada contrato do extrato (tipo, nº, data de inclusão, parcela × quantidade, desde quando desconta, situação) e os **descontos lidos no benefício** (total, meses e período), ligados ao contrato pelo Calculista. Os meses estimados pela parcela aparecem à parte. Contratos que a Dra. tirou das peças só são contados;
  - **pontos de fato** da triagem da ficha (nunca contratou, não recebeu o cartão, não houve saque, idoso...), **o que o cliente pede**, os documentos comuns que faltam e a conferência "uma peça por banco" (recolhida quando está certa);
  - **linha do tempo** (fatos datados lidos nos documentos) e **o que falta apurar** (lacunas da ficha), recolhidas.
  - Fontes: `cliente_contratos`, a ficha de fatos mais recente da leitura única (`documento_leituras`), `leads.case_summary`, a parceria do caso e a data de chegada do e-mail (`email_imports`). Código: `src/services/sinteseCaso.ts` (regra) e `sinteseCasoMysql.ts` (banco). Testes: `tests/sinteseCaso.test.mjs`.
- **O que falta:** os documentos comuns que faltam. O **extrato de empréstimos consignados do INSS** (HISCON) **trava** as ações de consignado e cartão consignado: é o único documento que liga cada desconto ao banco e ao contrato; sem ele o cálculo sai zerado (foi o que aconteceu com a peça do Itaú em 28/10). Também avisa procuração, declaração, identidade, comprovante de residência e histórico de créditos.
- **Ações para protocolar, uma a uma:** uma linha por banco com a tese, a etapa, a situação (Faltam documentos / Peça ainda não gerada / Peça para revisar / **Pronta para protocolar** / Protocolada), a versão da peça e o kit. Botões:
  - **Abrir a mesa:** a Mesa do caso daquela ação (por cima; ao fechar, volta para o cliente);
  - **Baixar o kit (.zip):** `00 - Petição inicial - <banco>.docx` (Times 12, espaçamento 1,5, recuo de 2,5 cm; a versão marcada como final, senão a mais nova), os anexos **na ordem do protocolo, numerados e renomeados** (`01 - Procuração - Cliente.pdf`, `02 - Declaração de hipossuficiência...`, `04 - Histórico de créditos do INSS (1 de 6)...`), **fotos convertidas em PDF**, a planilha de cálculos e o `LEIA-ME.txt` (ordem, nome de chegada de cada arquivo, o que ficou fora por estar só no Drive e o que falta). Documento que está só no Google Drive (importado da pasta do caso, só com o link) é **baixado do Drive na hora** e entra no kit; se o Drive falhar, o LEIA-ME avisa. Baixar fica na linha do tempo da ação;
  - **Marcar a vN como final:** a peça da equipe (ou a editada na mesa) vira a versão final, sem abrir a mesa;
  - **Colar a peça revisada (versão final)** (desde 30/10/2026, pedido da Jessica: "eu só quero colar lá, para que deixe no papel timbrado e deixe na formatação correta para peças"): abre uma folha; a Dra. cola a peça (do Word, do Jusbrasil ou de onde estiver). O CRM lê negrito, itálico, sublinhado, alinhamento, títulos e citações (no Word, o recuo de 4 cm) e monta o .docx no **papel timbrado** (`assets/timbrado/papel-timbrado.docx`, o timbrado da Dra. com o corpo vazio): Times New Roman 12, espaçamento 1,5, justificado, recuo de 2,5 cm; endereçamento e títulos (linhas em maiúsculas) centralizados em negrito; citação com recuo de 4 cm e letra 10; do "Nestes termos" (ou da data) até a assinatura, tudo centralizado e preso, sem quebrar de página, com espaço para assinar antes do nome. A tela só manda ao servidor a lista de parágrafos (nunca HTML). Código: `src/services/papelTimbrado.ts`, testes em `tests/papelTimbrado.test.mjs`. **"Baixar a peça (timbrado)"** baixa a versão final (ou a mais nova) no timbrado; a peça da equipe no kit também sai no timbrado. A API ainda aceita o arquivo Word/PDF (`file_base64`): a Dra. revisou no Word e envia o .docx (ou o PDF). Vira a versão seguinte ("Petição Inicial — Cliente (v3 · versão final da Dra.)"), já marcada como final (as outras deixam de ser), e **vai no kit exatamente como ela mandou**. Do Word, o texto é lido para a revisão e a conferência. Com a versão final, a ação fica "Pronta para protocolar" mesmo que ainda falte documento (o que falta continua listado). Fica na linha do tempo da ação;
  - **Protocolar:** pede o nº do processo (avisa se a peça não está marcada como versão final). A ação vira "Protocolada" e a próxima fica à vista.
  - **Juntar em uma inicial (desde 31/10/2026, pedido da Jessica: "um checkbox e um botão que unifica os processos que eu achar necessário... manter a regra atual e só junta se eu analisar"; regra: "pode misturar teses diferentes (empréstimo consignado com cartão RMC/RCC) apenas, não os réus"):** cada ação ainda não protocolada tem uma caixinha. Com duas ou mais marcadas, aparece "Juntar em uma inicial"; o CRM confirma mostrando banco e tese de cada uma. Viram **um processo**: a ação mais adiantada fica como card do processo, as outras seguem a etapa dela, com uma peça, um kit e um protocolo. **Pode:** teses diferentes contra o mesmo banco (empréstimo consignado + cartão RMC/RCC). **Não pode:** bancos diferentes (o servidor recusa: "cada banco é uma peça"), ação sem parte contrária cadastrada, ação protocolada ou de outro cliente. O mesmo banco é reconhecido pela raiz do CNPJ ou pelo nome do banco (`conferirJuncao`, em `loteProducao.ts`, usada também pela faixa "processo único" do quadro). A linha da ação passa a mostrar as duas teses ("Empréstimo consignado + Cartão consignado (RMC/RCC)") e "Na mesma inicial: #N — título", com **Separar** em cada pedido unido. A conferência "uma peça por banco" e a planilha do Calculista contam as teses dos pedidos unidos (o cartão do Itaú unido à ação de empréstimo do Itaú não aparece mais como "sem ação"). **Depois de juntar, gere a peça de novo na mesa** para ela trazer os contratos das duas teses. Testes: `tests/juncaoManual.test.mjs`.
- **Documentos do cliente:** agrupados por tipo (vários do mesmo tipo, como os históricos de créditos, ficam numa linha que abre). Cada arquivo aparece **uma vez**: o topo diz quantos repetidos saíram da lista e do kit (ver "Documentos repetidos" abaixo). Cada documento com o tipo reconhecido e o **nome padrão** ("Procuração - Cliente.pdf"), com o nome de chegada embaixo. **Comuns** servem a todas as ações; **de um banco** (contrato, consulta de cartões, reclamação) vão só para as ações do banco que o documento cita, mesmo que tenham sido anexados no card de outro banco (o print "PAN e FACTA" anexado no card do Itaú vai para os kits do PAN e da Facta, e não para o do Itaú). Documento de banco que não cita banco nenhum fica na ação onde foi anexado; sem ação, aparece "anexe no card do banco certo". "Dar o nome padrão" renomeia no CRM e guarda o nome de chegada (`documents.nome_original`). Também dá para enviar documentos do cliente por ali (valem para todas as ações).
- **Enviar uma pasta inteira (desde 30/11/2026, pedido da Jessica: "importar pasta completa para a mesa do cliente, para que eu possa usar em todas as produções"):** no fim de "Documentos do cliente", além de "Enviar documento do cliente", há "Enviar uma pasta inteira". O navegador pede a pasta e o CRM pega todos os arquivos, inclusive das subpastas, e sobe cada um para o **cliente** (sem ação), então valem para todas as ações dele. Ficam de fora sem aviso os arquivos ocultos, `desktop.ini`, `Thumbs.db` e os temporários do Word (`~$…`). Ficam de fora com aviso, antes de confirmar: formato que não é PDF, imagem ou Word, arquivo maior que 15 MB e cópia repetida na pasta (mesmo nome e tamanho). O envio mostra "Enviando 3 de 20" e, no fim, quantos subiram. Documento que já estava no CRM continua sendo tratado como repetido (fora da lista e do kit). Regra de escolha em `arquivosDaPasta` (`public/loteCliente.js`).

**Documentos repetidos (desde 31/10/2026, caso do Valmirio: 52 documentos, o mesmo histórico de créditos várias vezes e 39 anexos no kit de cada banco).** Jessica: "quando atualizo a pasta deve vir apenas os documentos que não estão".
- **Mesmo arquivo** = mesmo arquivo do Google Drive (ID) ou mesmo conteúdo (md5, que o Drive informa; para o arquivo guardado no CRM, o md5 dele), em **qualquer ação do cliente**. Mesmo nome só conta na própria ação, porque pastas de bancos diferentes podem ter arquivos diferentes com o mesmo nome.
- **Ao atualizar a pasta** (botão ou leitura automática), só entra o que o cliente ainda não tem; cópias "(2)", "(3)" com o mesmo conteúdo na própria pasta entram uma vez. A leitura da pasta é uma por cliente de cada vez (antes, o botão e a leitura automática ao mesmo tempo gravavam o mesmo arquivo duas vezes). A pasta usada por mais de uma ação do cliente grava o documento **no cliente** (vale para todas as ações).
- **Os que já estavam:** a cada leitura da pasta, o CRM guarda o md5 dos arquivos e **marca** os repetidos (`documents.duplicado_de`). Nada é apagado. O repetido sai da tela do cliente, do kit, da Mesa e das leituras (esteira da peça, análise da Dra. Helena). Fica o que já tem o texto lido, para não ler de novo. O arquivo que estava em mais de uma ação passa a ser do cliente. Mesmo antes da marca, a tela e o kit já mostram cada arquivo do Drive uma vez.
- **Nunca contam como repetidos:** peças, planilhas, demonstrativos, dossiês e análises gerados pelo CRM (cada versão é própria).
- Código: `src/services/documentosDuplicados.ts` (regra), `documentosDuplicadosMysql.ts` (banco), `pastaDrive.ts` e `peticaoBuilder.ts` (`importDriveFolder`). Migration 176. Testes: `tests/documentosDuplicados.test.mjs`, `pastaDrive` e `loteProducao`.

**Como o tipo é reconhecido:** primeiro pelo "Tipo do documento" que a leitura por IA escreve no texto (um "EXTRATO_DE_EMPRESTIMO" que na verdade é histórico de créditos é tratado como histórico de créditos), depois pelo nome do arquivo. Peça, dossiê, revisão e análise são internos e nunca vão para o kit.

**Senha do Meu INSS:** colada na observação do card (ex.: o e-mail do parceiro), vai para o cofre do cliente (`client_credentials`) e sai do texto, que é lido pela IA. Vale ao salvar a observação e, para o que já existia, a cada início do CRM. Ver o runbook.

Código: `src/services/loteProducao.ts` (regras: classificação, nome, kit, situação, agrupamento do quadro), `kitProtocolo.ts` (.zip, .docx, foto em PDF), `loteProducaoMysql.ts` (banco), `src/routes/lote.ts` (`GET /api/lote/:clientId`, `GET /api/lote/:clientId/acao/:caseId/kit`, `POST /api/lote/:clientId/acao/:caseId/versao-final`, `POST /api/lote/:clientId/padronizar`), `public/loteCliente.js`. Migration 173 (`documents.nome_original`). Testes: `tests/loteProducao.test.mjs`, `tests/kitProtocolo.test.mjs` e o de ponta a ponta "Card do cliente".

## Esteira da petição inicial: os agentes montam a peça (desde 22/10/2026)

Pedido da Jessica: "preciso que os documentos sejam lidos de fato, os cálculos sejam realizados de fato, a peça seja produzida com contexto". Antes, a petição recebia só o resumo do lead, os documentos cortados em 4.000 caracteres e **um** modelo buscado entre as 40 primeiras peças do cofre. Agora, ao mover o card para **Criação inicial** (ou no botão "Gerar nova versão da petição"), a equipe trabalha em ordem:

1. **Processo único (desde 22/10/2026, regra da Jessica):** a peça junta só os pedidos que a Dra. **confirmou** como um processo.
   - **Quando juntar:** mesmo cliente, mesma área, **mesmo banco** (CNPJ, nome ou o banco escrito no título, como "RCC — Banco PAN") e **mesma família de tese**:
     - **cartão consignado:** RMC e RCC;
     - **empréstimo consignado:** um ou vários contratos, refinanciamento e portabilidade;
     - **empréstimo pessoal:** crédito pessoal e CDC;
     - **cartão de crédito comum:** anuidade, cartão não solicitado.
   - **Não sugere juntar:** famílias diferentes, mesmo contra o mesmo banco (teses muito diferentes). Cartão consignado com empréstimo consignado também fica separado, **a menos que a Dra. junte à mão** na tela do cliente (desde 31/10/2026; só contra o mesmo banco).
   - **Juros abusivos:** sempre um pedido dentro da peça da família, nunca processo à parte.
   - **Como confirmar:** o quadro mostra a faixa "processos únicos possíveis". Em "Ver e juntar", a Dra. desmarca o que deve ficar separado e clica em "Juntar em um processo".
   - **Depois de juntar:** os pedidos unidos somem do quadro e aparecem no card do processo como "+N pedidos". Seguem a etapa e o nº do processo dele, com uma peça e um protocolo.
   - **Separar:** na aba Caso da mesa, "Separar" devolve o card próprio.
   - Código: `src/services/pecaConsolidacao.ts`, coluna `cases.unido_ao_caso` (migration 169).
   - **Contratos da peça (desde 28/10/2026):** o extrato do INSS traz **todos** os contratos do cliente, de todos os bancos. Na peça só entram os contratos do **banco do réu** e da **mesma família de tese**, ou os que a Dra. escolheu. Ver "Contratos nos documentos", abaixo.
2. **Dra. Helena lê tudo:** relato, documentos do caso (Drive e arquivos guardados), PDFs e fotos que o cliente mandou no WhatsApp, a conversa inteira (áudios já transcritos) e as anotações da produção. Cada arquivo é transcrito por inteiro uma única vez (fica guardado), venha do Drive ou do CRM; desde 31/10/2026 o Drive também (antes era só resumido, e o extrato de empréstimos perdia parcela, início e inclusão). Ela monta a **ficha de fatos** com a fonte de cada dado: réus, contratos (nº, tipo, valor, parcela, taxa, início e fim do desconto), descontos mês a mês, fatos, respostas da triagem (sacou o dinheiro? recebeu o cartão?) e o que falta.
3. **Cálculos em código, não pela IA:**
   - **Calculista na leitura (desde 31/10/2026, pedido da Jessica: "a planilha deve ser calculada no momento da leitura... para que a peça não fique zerada e para separar o cálculo das próximas peças"):** o histórico de créditos do INSS (HISCRE) mostra cada desconto só pela **rubrica** ("216 CONSIGNACAO EMPRESTIMO BANCARIO 43,64"), sem banco nem contrato. A ficha de fatos copia a rubrica de cada desconto e os meses que o extrato cobre. O sistema (`contabilista.ts`, sem IA) liga cada desconto ao contrato do extrato de empréstimos (HISCON):
     - rubrica 216 → empréstimo, com a **parcela do mesmo valor** e ativo naquele mês; 217 → cartão RMC; 268 → cartão RCC (o valor do cartão varia: vale o único cartão daquele tipo ativo no mês);
     - parcela igual em contratos de bancos diferentes com um só desconto no mês, ou valor que não bate com nenhuma parcela: fica **sem dono**, fora do cálculo, com o motivo no dossiê ("decidir à mão"). Nada some calado;
     - meses que **nenhum** extrato de pagamento cobre são estimados pela parcela do contrato (do início do desconto até o fim, o nº de parcelas ou o último mês fechado), com aviso. Mês coberto pelo extrato sem desconto não é estimado;
     - "Ler os contratos" (e a leitura nova na geração da peça) já salva a **"Planilha de cálculos — Cliente · Banco · Modalidade (leitura dos documentos)"**, **uma por banco e modalidade**, que é uma por peça: empréstimo consignado e cartão consignado do mesmo banco têm cálculos separados; RMC e RCC do mesmo banco ficam no mesmo cálculo (a mesma peça), cada contrato na sua linha. Fica na ação daquele banco e modalidade (tabela + .xlsx). O aviso do sino diz quantos descontos e quanto a restituir em cada uma. Cada peça usa só os descontos dos seus contratos.
   - devolução do indébito por contrato **em dobro, em todos os meses** (art. 42, parágrafo único, do CDC; **STJ, Tema 929**, Corte Especial, 15/09/2026, sem modulação). Até 31/10/2026 o sistema usava a modulação antiga (EAREsp 600.663/RS: simples até 03/2021). O marco fica em `MARCO_DOBRO` (`pecaCalculos.ts`). Mês repetido em dois documentos conta uma vez;
   - **só os últimos 5 anos (desde 11/12/2026, regra da Jessica):** entram no cálculo só os descontos dos últimos 60 meses, contando o mês do cálculo (prescrição quinquenal, art. 27 do CDC), mesmo com o contrato ainda descontando. Os mais antigos ficam como "prescritos" (aviso, linha no bloco de cálculos e no demonstrativo) e a peça não pede a restituição deles. O "pago a mais" dos juros também conta só as parcelas desse período (`parcelasNaJanela`). Corte em `corteDaPrescricao` (`src/services/analiseContratos.ts`);
   - **análise crítica dos contratos (desde 11/12/2026, `src/services/analiseContratos.ts`, em código, sem IA):** cada contrato sai como ainda descontando ou encerrado, com a prescrição (nenhuma, parcial, total). **Refinanciamento que não acaba** vira cadeia: um contrato que termina e outro do mesmo banco que começa até 2 meses depois, quando há sinal de refinanciamento (o novo diz "refinanciamento", o antigo saiu por refinanciamento ou acabou antes do previsto, ou o nº de origem está escrito). A peça pede a nulidade da cadeia desde o contrato de origem, mesmo prescrito. Sai também a lista **"pedidos que os dados exigem"**: nulidade (no cartão, cancelar a reserva de margem), dobro dos últimos 5 anos, tutela para suspender o que ainda desconta, as parcelas vincendas, a proibição de novo refinanciamento ou averbação, a revisão dos juros (taxa de 1,5 vez a média ou mais), o dano moral e a exibição do contrato e da TED. Os **alertas** vão para a equipe:
     - contrato todo prescrito;
     - refinanciamento sem a origem nos documentos (juntar o HISCON completo);
     - portabilidade;
     - desconto depois do fim do contrato;
     - desconto antes da data do contrato;
     - valor liberado a conferir no extrato bancário;
     - descontos quase todos estimados;
     - ação sem nada a restituir.

     A leitura dos documentos passou a pedir, do HISCON, também os contratos excluídos, a origem da averbação, o motivo da exclusão e o nº do contrato de origem;
   - **Meu INSS, conta do crédito e margem (desde 11/12/2026, regras da Jessica):**
     - **Meu INSS:** só fornece o contrato e os dados de identificação de empréstimos feitos a partir de 17/04/2023 (`DATA_MEU_INSS`). Os anteriores aparecem como "contrato indisponível no Meu INSS" na análise e no plano do cliente. Não são pedidos à advogada: a existência está provada pelo HISCON, e o pedido de exibição da inicial cita cada um.
     - **Conta do crédito:** a leitura traz a conta em que caiu o valor de cada contrato (`conta_credito`) e o banco que pagava o benefício em cada período (`pagamento_beneficio`, do HISCRE). Se o crédito caiu na conta do próprio benefício, sai um alerta "ATENÇÃO": o banco vai alegar recebimento, e é preciso pedir o extrato dessa conta do mês do crédito aos dois seguintes. Se caiu em outra conta, o alerta aponta sinal de fraude, a confirmar com o cliente. Sem a conta, o alerta diz onde achá-la: os dados de identificação do Meu INSS ou o comprovante da TED, que o banco exibe.
     - **Margem:** a "Declaração de retenção de portabilidade" é achada no texto dos documentos, por código (`eventosNoTexto`), e também pela leitura (`eventos_margem`). Contratos de bancos diferentes que começam a descontar com até 1 mês de diferença, na mesma margem (empréstimo com empréstimo, cartão com cartão), são relatados como disputa pela mesma margem;
   - **pedidos: lista fechada da Dra. (desde 11/12/2026):** a peça bancária pede só gratuidade, tutela de urgência, citação, inversão do ônus, declaração de inexistência de relação jurídica, restituição em dobro, dano moral e custas/honorários em caso de recurso, nessa ordem (`analiseContratos.ts`). Nada de pedido subsidiário que admita a validade do contrato (revisão, compensação) nem "ainda que se considerasse…". As práticas abusivas (portabilidade com refinanciamento, seguro embutido, taxa acima da média) entram como argumento direto. Por isso a comparação dos juros com a taxa média **não entra mais no valor da causa** (`jurosPagosAMais` = 0) e aparece no bloco de cálculos marcada "ARGUMENTO, NÃO É PEDIDO". A suspensão e a proibição de novas averbações ficam dentro da tutela; as parcelas descontadas no curso do processo, dentro da restituição;
   - **consumidor e Juizado (desde 11/12/2026, Jessica: "todos os processos desse âmbito são consumidor e juizado, não é civil, a responsabilidade é sempre do banco"):** o prompt da peça leva a regra fixa da relação de consumo: responsabilidade objetiva do banco (art. 14 do CDC; Súmulas 297 e 479 do STJ), sem tese de responsabilidade civil comum. O endereçamento de consumidor é "AO DOUTO JUÍZO DO ___º JUIZADO ESPECIAL CÍVEL DA COMARCA DE (CIDADE)/(UF)", e uma "VARA CÍVEL" escrita pela IA é trocada (`enderecamentoPeca.ts`). Valor da causa acima de 40 salários mínimos (R$ 64.840,00 em 2026; tabela `SALARIO_MINIMO`, atualizar todo janeiro) gera aviso, e a peça deixa a renúncia ao excedente para a Dra. decidir;
   - sem nenhum desconto apurado, a peça **não** escreve R$ 0,00: deixa [valor a apurar] e pede a exibição dos descontos pelo réu;
   - contrato só com parcela e mês de início: o sistema monta os meses até o fim do contrato ou até hoje e avisa que é estimativa;
   - juros: parcela recalculada pela tabela Price com a taxa média do Bacen (quando a taxa média está em algum documento) e o que foi pago a mais;
   - valor da causa: soma do que foi calculado, com a restituição **atualizada** pela planilha do Calculista (abaixo). Sem valor de dano moral definido, a peça deixa **[valor do dano moral]**.
   - **Planilha de cálculos (Dr. Augusto, Calculista — desde 28/10/2026, pedido da Jessica: "algum agente analise os extratos e faça planilhas de cálculos para colocar nas peças"):** cada desconto lido nos extratos vira uma linha: competência, contrato, valor descontado, devolução (simples ou em dobro), fator de correção, valor corrigido, juros de mora e total. Critério padrão, escrito na própria planilha:
     - **correção monetária** desde cada desconto (Súmula 43/STJ), com os índices do mês seguinte ao desconto até a data-base: **INPC até 08/2024** e **IPCA a partir de 09/2024** (Lei 14.905/2024). Índice negativo não reduz o valor original;
     - **juros de mora** simples desde cada desconto (Súmula 54/STJ; critério confirmado pela Jessica em 30/10/2026: "sempre juros atualizados", nunca desde a citação), sobre o valor corrigido: **1% ao mês até 08/2024** e, desde 09/2024, a **Taxa Legal mensal publicada pelo Banco Central** (art. 406 do CC; Resolução CMN 5.171/2024, que usa a Selic e o IPCA-15 do mês anterior, nunca negativa), somada mês a mês (juros simples, art. 6º da Resolução). Desde 31/10/2026; antes o sistema fazia a conta Selic − IPCA do mês, que não é a metodologia oficial. Mês sem Taxa Legal publicada: usa Selic − IPCA, com aviso;
     - **prescrição:** cinco anos (art. 27 do CDC), contados do último desconto indevido (Turmas de Direito Privado do STJ). Com o desconto ainda ativo, todos os meses entram; o critério vai escrito na planilha;
     - **data-base:** o último mês fechado com índice publicado (o IPCA sai por volta do dia 10 do mês seguinte);
     - **índices:** API SGS do Banco Central (INPC 188, IPCA 433, Selic acumulada no mês 4390 e **Taxa Legal 29543**, esta desde 08/2024), guardados na tabela `indices_economicos` (migration 172; 6 casas decimais desde a migration 175). Só se busca o que falta; o mês corrente nunca entra. Bacen fora do ar: usa o que já está guardado; sem nada guardado, a planilha sai nominal, com aviso;
     - os juros pagos a mais da revisão da taxa (tabela Price) continuam nominais;
     - **para mudar o critério** (ex.: juros desde a citação ou outro índice), basta mudar `atualizarIndebito` e `CRITERIOS` em `planilhaCalculos.ts`; os testes mostram o efeito.
   - **Demonstrativo de descontos (desde 30/10/2026, pedido da Jessica):** documento à parte, em PDF, que separa do extrato do INSS só o que é desta peça. É a demonstração individual do que já foi descontado e a base do valor da causa. **O extrato original continua indo inteiro no protocolo**; o demonstrativo não o substitui nem o recorta.
     - **Contratos:** os que entraram na peça (mesmo banco do réu e mesma tese, ou escolhidos pela Dra.), com nº, tipo (Cartão RMC, Cartão RCC, empréstimo…), banco, data de inclusão, quantidade de meses, período e total descontado de cada um;
     - **mês a mês, por contrato:** competência, valor descontado e a **fonte** (o documento de onde saiu o desconto);
     - **base do valor da causa:** total descontado (nominal), a restituir (em dobro, Tema 929), a restituição atualizada até a data-base (quando há planilha), dano moral e o valor da causa. São os mesmos números da planilha e da petição, porque saem do mesmo cálculo;
     - desconto sem nº de contrato: vai para o único contrato da peça, ou para "Contrato não identificado", com aviso. Contrato sem desconto lido fica listado, também com aviso. Os contratos que "ficaram fora" aparecem só na versão de tela (aba Cálculos), não no PDF do protocolo;
     - **onde fica:** "Demonstrativo de descontos — Cliente (vN)", salvo a cada versão da peça. Mesa do caso → aba **Cálculos** → "Baixar demonstrativo de descontos (PDF)". Vai no **kit da ação** logo antes da planilha (só a versão mais nova). Código: `demonstrativoDescontos.ts`; testes: `tests/demonstrativoDescontos.test.mjs`.
4. **Cérebro escolhe a estratégia** pelo guia do próprio cofre ("🧭 Como escolher" e o roteiro de triagem da área), entre **todas** as peças da área, e traz as notas de tese (ex.: "Repetição do indébito em dobro").
5. **Dra. Júlia** separa os fundamentos que existem, com o texto oficial.
6. **Redação com raciocínio alto** (GPT-6 Sol, esforço alto, desde 31/10/2026; se o Sol for recusado pela API, cai sozinho no Luna com esforço alto — `openaiModelos.ts`), com os cálculos prontos ("use exatamente estes valores"), os modelos inteiros e as teses. Desde 31/10/2026 a regra também exige que os fatos sejam **deste caso** (cada contrato com nº, banco, valor e parcela, desde quando descontam, quantos meses, quanto foi descontado), com uma tabela por contrato em "Dos cálculos", e que os avisos para a equipe não sejam copiados para a peça. Depois o sistema confere se os valores calculados aparecem na peça.
7. **Revisão automática de toda versão nova** (desde 31/10/2026): também a pedida em "gerar nova versão". Antes só a 1ª versão era revisada, e a revisão mais recente do caso podia ser de uma versão antiga.

**O que fica no caso:** o **"Dossiê da peça"** (fontes lidas e as que não deu para ler, ficha de fatos com a fonte de cada dado, cálculos, modelo escolhido e o motivo, o que falta e a conferência dos valores), a **"Planilha de cálculos — Cliente (vN)"** (tabela para ler no CRM e arquivo .xlsx com fórmulas e a aba "Índices", para anexar; a petição diz que o detalhamento está na planilha anexa e a conferência checa o total atualizado) e a **"Petição Inicial — Cliente (vN)"** (ou "Petição Inicial conjunta"). A nota da produção resume: fontes lidas, modelo, valor a restituir, valor da causa e quantos valores conferem. Nos outros casos da peça conjunta entra a nota "Este caso entrou na petição inicial conjunta do caso #N"; mover esses cards para Criação inicial não gera outra peça.

A geração leva alguns minutos e roda em segundo plano: o aviso chega no sino. A revisão automática roda em seguida, sobre a petição (nunca sobre o dossiê).

**Confirmação, trava e barra de progresso (desde 30/10/2026, pedido da Jessica: "trave o botão depois do primeiro clique, até chegar a versão, e sempre confirme antes" e "uma barra mostrando que a versão está sendo gerada"):**
- "Pedir nova versão à equipe" (Mesa) e "Gerar nova versão da petição" (painel da produção) **sempre pedem confirmação**.
- Depois do clique, o botão fica **travado** até a versão chegar. O servidor também recusa um segundo pedido da mesma peça enquanto ela está sendo gerada (erro 409), inclusive o gatilho de "Criação inicial". Peças de ações diferentes continuam gerando ao mesmo tempo.
- **Barra de progresso** no painel de tarefas (canto da tela, ver abaixo): etapa atual (lendo os documentos, cálculos, estratégia, fundamentos, redação, conferência, salvando, revisão automática), "Etapa X de 9" e o tempo decorrido. Atualiza a cada 4 s. Quando termina, a mesa abre a versão nova sozinha ("A nova versão chegou (vN)") ou avisa que terminou sem versão nova (o motivo fica no sino). No painel da produção, o próprio botão mostra a etapa.
- A trava fica na memória do servidor (`src/services/travaGeracaoPeca.ts`); trava esquecida solta sozinha em 30 min.
- **Atualização do sistema no meio da geração (desde 30/10/2026):** cada geração fica registrada no banco (`geracoes_peca_pendentes`) até terminar. Se o CRM reiniciar no meio (publicação, queda), ela é **retomada sozinha** quando o CRM volta, e o sino avisa "Retomada depois de uma atualização do sistema". A barra mostra "Retomando…" no intervalo. Se a mesma geração cair 2 vezes, o sino pede para gerar de novo. Código: `src/services/geracaoPeca.ts` (ponto único das duas entradas: botão e etapa "Criação inicial") e `geracaoPecaMysql.ts`. Rota `GET /api/cases/:id/peticao-inicial/status`. Testes: `tests/travaGeracaoPeca.test.mjs` e a ordem das etapas em `tests/esteiraPeca.test.mjs`.

**Painel de tarefas: barra e confirmação de conclusão (desde 30/10/2026, pedido da Jessica: "toda ação preciso de confirmação de conclusão, pode colocar barras também para acompanhamento, exemplo leitura de documentos, atualização de pasta, tudo que eu precise esperar para finalizar"):**
- Toda ação demorada aparece num **painel fixo no canto inferior direito**, em qualquer tela (também por cima da Mesa): "Atualizar da pasta"/"Analisar" do Drive, "Ler os contratos", "Analisar" (Dra. Helena), "Revisar" e a geração da peça (manual ou pela etapa "Criação inicial").
- Cada tarefa mostra o nome do caso, a **barra**, a etapa e o tempo. Na leitura da pasta a barra anda arquivo por arquivo ("Pasta: lendo HISCON.pdf (4 de 11)", depois "Lendo o texto de … (2 de 5)" e "Montando a análise"); na peça, "Etapa X de 9". Quando não há contagem (contratos, análise, revisão), a barra fica em movimento.
- Ao terminar, a tarefa vira **"✓ Concluído"** (com o resultado: quantos arquivos e documentos, quantos contratos…) ou **"✕ Não concluído"** (com o motivo, ex.: pasta não compartilhada). A confirmação **fica na tela até a pessoa clicar em OK** ("OK em todas" quando há várias) e tem "Abrir o caso". Também sai um aviso rápido, e o sino continua avisando como antes.
- A Mesa aberta se atualiza sozinha quando uma tarefa do caso termina.
- **Barra dentro da própria seção da Mesa** (print da Jessica: a "Análise dos documentos" ficava só com o botão apagado): Análise dos documentos, Contratos nos documentos, Atualizar da pasta e Revisar mostram a barra logo abaixo do título, com o que está sendo feito ("Lendo RG frente.jpg (3 de 6)") e o tempo; o botão fica travado com a porcentagem ("Analisando… 38%"). Reabrir a mesa no meio da tarefa mostra a barra de novo. A análise da Dra. Helena conta arquivo por arquivo (`analisarCaso`, opção `etapa`).
- O painel recolhe num clique (fica só "2 tarefas em andamento"). Cada pessoa vê só as tarefas que ela pediu.
- Se o CRM for atualizado no meio, a tarefa aparece como "Não concluído: o sistema foi atualizado no meio" (a peça é retomada sozinha; as outras é preciso pedir de novo). Tarefa sem resposta por 2 h vira falha; confirmação não lida some depois de 1 dia.
- Os avisos rápidos (toast) agora ficam 5 s (erros, 9 s), em vez de 3 s, e sobem acima do painel.
- Código: `src/services/tarefasEmAndamento.ts` (registro na memória do servidor), rota `src/routes/tarefas.ts` (`GET /api/tarefas`, `POST /api/tarefas/:id/ok`, `POST /api/tarefas/ok`), tela `public/tarefas.js`. Testes: `tests/tarefasEmAndamento.test.mjs`, andamento da pasta em `tests/pastaDrive.test.mjs` e o painel na geração em `tests/geracaoPeca.test.mjs`.

**Cabeçalho da petição inicial (regras da Jessica):** toda petição inicial abre com **"AO DOUTO JUÍZO"** (desde 13/11/2026), em qualquer área. Na área trabalhista (e gestante) o cabeçalho é fixo (desde 30/10/2026): `AO DOUTO JUÍZO DA ___ VARA DO TRABALHO DE (CIDADE) – (ESTADO)`. A vara fica em branco (sai na distribuição). Cidade e UF entram quando constam das fontes (a competência é o local da prestação do serviço, art. 651 da CLT); senão ficam os marcadores (CIDADE) e (ESTADO) para a Dra. preencher. Nas outras áreas, o juízo competente é o que a IA escreveu (vara cível, juizado, Justiça Federal…), e o sistema só garante a abertura: "AO JUÍZO DE UMA DAS VARAS CÍVEIS…" vira "AO DOUTO JUÍZO DE UMA DAS VARAS CÍVEIS…"; "EXCELENTÍSSIMO SENHOR JUIZ DE DIREITO DA 1ª VARA…" vira "AO DOUTO JUÍZO DA 1ª VARA…"; "AO JUIZADO…" vira "AO DOUTO JUÍZO DO JUIZADO…". A regra vai no pedido à IA e, depois da redação, o sistema confere a 1ª linha. Na trabalhista, se a peça vier sem endereçamento, o cabeçalho entra no topo; nas outras áreas, sem endereçamento reconhecível, o texto fica como veio. Vale para a esteira e para a "Petição Inicial" do Assistente de IA (os outros modelos do Assistente não mudam). A versão que a Dra. cola ou edita na Mesa não é alterada. Código: `src/services/enderecamentoPeca.ts`; testes: `tests/enderecamentoPeca.test.mjs`.

Código: `src/services/esteiraPeca.ts` (ordem dos agentes), `contabilista.ts` (Calculista na leitura: HISCON × HISCRE, planilha por banco), `pecaCalculos.ts`, `planilhaCalculos.ts` (Calculista), `indicesEconomicos.ts` e `indicesEconomicosMysql.ts` (Bacen), `xlsxSimples.ts` (arquivo .xlsx), `pecaConsolidacao.ts`, `pecaDossie.ts`, `esteiraPecaMysql.ts` (banco). Testes: `tests/esteiraPeca.test.mjs`, `tests/contabilista.test.mjs` e `tests/planilhaCalculos.test.mjs`. Tabela `pecas_conjuntas` (migration 167).

### Contratos nos documentos: o que entra em cada peça (desde 28/10/2026)

Caso real (pedido da Jessica): a peça do Valmirio contra o **Banco Itaú** (empréstimo consignado) saiu com um empréstimo do **BANCO PAN** e um cartão **RMC da FACTA**, lidos no extrato do INSS. Os dois também entravam no cálculo do indébito.

**Como funciona agora:**
- **Todos os contratos lidos ficam guardados no cliente**, uma vez cada (pelo nº do contrato; sem número, banco + tipo + data), com o tipo (RMC, RCC, empréstimo consignado, empréstimo pessoal, refinanciamento, portabilidade, cartão comum) e o banco.
- **Mesa do caso → aba Caso → "Contratos nos documentos":** os contratos agrupados por banco, com o banco do réu primeiro ("réu deste processo"). Cada linha mostra "Entra nesta peça" ou "Fora desta peça", com o motivo. No seletor, a Dra. escolhe o destino:
  - **Automático (banco e tese):** vale a regra abaixo;
  - **Este processo / Processo #N:** o contrato entra na peça daquele processo (pedido unido conta como o processo dele);
  - **Fora de qualquer peça.**
- **"Ler os contratos agora" / "Ler de novo":** a Dra. Helena lê os documentos e só lista os contratos, sem redigir a peça. Roda em segundo plano e avisa no sino. A geração da peça também guarda os contratos que ler.
- **Regra automática (sem escolha da Dra.):** entra só o contrato do **mesmo banco do réu** (nome tolerante: "Itaú Consignado S.A." = "Banco Itaú S.A.") **e** da **mesma família de tese** do processo. Contrato **sem banco** no documento fica fora até a Dra. decidir. Caso **sem réu** (nem cadastrado nem no título) usa todos os contratos e avisa.
- **A escolha da Dra. vale acima da regra.** Contrato escolhido para a peça entra mesmo que a leitura seguinte não o encontre. Contrato de outro banco escolhido para a peça vira aviso: "conferir o polo passivo".
- **Descontos seguem os contratos:** desconto de contrato que ficou fora sai do cálculo. Desconto sem nº de contrato só fica se o banco dele for o do réu; sem contrato nem banco, sai do cálculo (com aviso) quando há contratos de outros bancos no extrato.
- **Na peça:** o redator recebe a lista "CONTRATOS QUE NÃO SÃO DESTA PEÇA", com a ordem de não mencioná-los. Os réus lidos de outros bancos também saem da ficha de fatos.
- **No dossiê:** a seção "Ficaram fora desta peça" mostra cada contrato com o motivo. Se nenhum contrato do réu aparece nos documentos, a lacuna "Nenhum contrato de <réu> aparece nos documentos lidos" vai para o dossiê e para a peça.
- **Mudou o destino de um contrato?** Vale na próxima versão: "Gerar nova versão" na aba Peça. Ao associar um contrato a um processo, entra uma nota na linha do tempo dele.

Código: `src/services/contratosDoCaso.ts` (regra), `levantarContratos` em `esteiraPeca.ts`, `contratosSalvos`/`guardarContratos` em `esteiraPecaMysql.ts`, rotas `GET /api/mesa/:caseId/contratos`, `POST /api/mesa/:caseId/contratos/levantar` e `PUT /api/mesa/contrato/:id`. Tabela `cliente_contratos` (migration 171). Testes: `tests/contratosDoCaso.test.mjs`, `tests/esteiraPeca.test.mjs` e o teste de ponta a ponta "contratos de outro banco ficam fora da peça".

## Revisão automática da peça (desde 30/09/2026)

A revisão (checagens estruturais + parecer de mérito por IA) agora roda sozinha logo depois que a IA gera:
- a **petição inicial** (ao mover para *Criação inicial*) — o aviso "Petição inicial gerada" já traz "X/Y itens OK, N pendência(s) crítica(s)";
- a **minuta automática da intimação** (Estagiário IA), quando o processo tem caso e cliente.

Mover para *Revisão inicial* continua revisando de novo (útil se você editou a peça). Nada é protocolado sem sua aprovação.

Correção junto: o revisor escolhia "o documento de IA mais recente do caso" — e o próprio parecer é um documento de IA, então uma segunda revisão revisava o parecer. Agora documentos "Revisão da Petição…" são ignorados na escolha.

## Leis conferidas na produção e na revisão (desde 21/10/2026)

As peças agora usam o acervo de leis (ver [Pesquisa de Leis](18-pesquisa-de-leis.md)):
- **Antes de redigir**, a **Dra. Júlia** entrega a quem redige só os artigos, súmulas e temas que existem, com o texto oficial e a fonte. Vale para a minuta do Enzo, a petição inicial, a análise do caso e o Assistente de IA (petição inicial, contestação e parecer). Citação fora da lista sai marcada **[conferir]**.
- **Na revisão**, a **Dra. Vera** confere cada citação da peça. O parecer "Revisão da Petição" ganha a seção "CONFERÊNCIA DAS CITAÇÕES", e a nota da produção mostra "citações: X/Y conferem". Para cada citação:
  - ✓ confere;
  - ✗ revogada, ou artigo que não existe naquela norma;
  - ? fora do acervo;
  - ⚠ o texto oficial não sustenta, ou sustenta só em parte, o que a peça afirma (análise da IA com o texto ao lado).
- A conferência também pode ser feita à mão: Pesquisa de Leis → Conferir citações.

## Contrato com mais de um contratante (desde 19/10/2026)

Exemplo: o casal no mesmo processo. O contrato sai **em nome dos dois** e cada um tem **a própria procuração e a própria declaração de hipossuficiência**.

**No contrato:** "CONTRATANTES: [titular]; e [outro], doravante denominados, em conjunto, CONTRATANTE." As cláusulas seguem dizendo "CONTRATANTE" (o conjunto), e cada contratante tem a sua linha de assinatura, antes da assinatura da advogada. Vale para os modelos padrão (trabalhista, cível, previdenciário, consumidor, família). O contrato de representação de menor não muda.

**De onde vêm os dados:** da **conversa do WhatsApp**. A IA lê o que o cliente mandou e lista todas as pessoas com os dados delas (nome, CPF, RG, estado civil, profissão, nacionalidade, endereço, e-mail). A advogada e a parte contrária nunca entram. CPF que não confere no dígito verificador aparece com aviso.

**Quando:**
- **No aceite da proposta:** o contrato já nasce com os contratantes da conversa.
- **No editor do contrato:** no botão **"🔎 Buscar contratantes na conversa"**.

Os dois **regeneram** o contrato, como o "Completar informações": o texto editado à mão é substituído. E os dois só mexem no rascunho interno; **nada é enviado ao cliente**.

**Ajustar:** em "Completar informações faltantes" → **"Outros contratantes"**:
- editar os dados de cada um (por exemplo, a profissão e o endereço, quando não vieram na conversa);
- marcar "mesmo endereço do titular";
- adicionar ou remover um contratante.

Fica salvo junto do complemento (`party_overrides.co_contratantes`).

**Opções do contrato** (no mesmo painel, desde 19/10/2026; valem para o titular e para os outros contratantes):
- **"Deixar sem profissão e e-mail quando não informados":** a qualificação sai sem esses trechos, em vez de "[profissão]" e "[e-mail]". Sem a opção, os colchetes continuam, para lembrar de preencher.
- **"Sem declaração de hipossuficiência":** o contrato sai só com o contrato e as procurações. As abas e o botão da declaração somem, e o "Baixar tudo" imprime só o contrato e as procurações.

Ficam em `party_overrides.omitir_vazios` e `party_overrides.sem_declaracao`, e regeneram os documentos ao marcar.

**Documentos:** abas "Procuração — Nome" e "Declaração — Nome" para cada um (editáveis). O "Baixar tudo" imprime todos. Ficam em `contracts.documentos_partes` (migration 165).

**Assinatura:**
- **Na tela do CRM:** com mais de um contratante, "Gerar link de assinatura" cria **um link para cada um**, com nome e CPF travados. O contrato só fica "assinado" (e cria o processo e os honorários) **quando todos assinarem**. Antes de 19/10/2026, a primeira assinatura já fechava o contrato. Contrato de uma pessoa só segue como antes.
- **No ZapSign:** cadastre os dois como signatários.

Código: regras em `partesContrato.ts` (`tests/partesContrato.test.mjs`), leitura da conversa em `partesContratoServico.ts`, geração em `contractReprocess.ts` (teste com banco em `tests/contratoVariasPartes.test.mjs`).

## Assinatura

Documentos podem ser enviados pra assinatura eletrônica direto pelo sistema, com acompanhamento de quem já assinou.

**Selfie do signatário — opcional, você escolhe (desde 28/09/2026):** ao gerar o link de assinatura de um documento ou contrato há a opção **"Exigir selfie do signatário"**. Desmarcada (padrão), a tela de assinatura nem mostra o campo de foto e o sistema descarta qualquer imagem enviada. Marcada, a selfie vira obrigatória: o botão "Assinar" só libera depois da foto, e o Termo de assinatura registra o evento "Selfie de verificação registrada". É só **registro/evidência** — o sistema não compara o rosto com nada. Foto do rosto é dado pessoal sensível (LGPD, art. 11), por isso a regra é pedir só quando fizer sentido. Cada link decide sozinho; links criados antes dessa mudança não pedem selfie. Atenção: a selfie aparece no Termo público de verificação (`/verificar.html?codigo=…`), acessível a quem tiver o código de verificação de 10 caracteres — não compartilhe o código fora dos envolvidos.

## Modelos de peça (banco de modelos do escritório)

Além dos templates de preenchimento automático, existe um banco de modelos de peça por área jurídica (`peca_modelos`) — a IA busca o modelo mais adequado ao caso na hora de montar uma minuta (por significado, quando o modelo já tem "índice" calculado; por palavra-chave do assunto/título, senão), em vez de escrever do zero toda vez. 176 modelos hoje, a maioria trabalhista. Desde 22/10/2026 a busca olha **todas** as peças da área (antes, só as 40 primeiras), e a petição inicial escolhe o modelo pelo guia "Como escolher" do cofre (ver Esteira da petição inicial, acima).

### De onde vêm os modelos — e como atualizar (desde 23/09/2026)

Os modelos são escritos e organizados no **cofre Obsidian** da Dra. Letícia (pasta "Modelos de Peças" — uma ficha `.md` por modelo, com o texto de verdade num `.docx` vinculado). **A IA nunca lê o Obsidian ao vivo** — ela lê uma cópia guardada no banco de dados, que só é atualizada quando alguém reimporta.

**Desde 25/11/2026 a reimportação é automática:** a **ponte do Obsidian** (programa no computador do escritório, ver [Visão geral](00-visao-geral.md)) envia cada ficha nova ou alterada (ou cujo `.docx` mudou) cerca de 30 s depois de salvar, pela mesma regra do botão (`importarFichaModelo`, em `src/services/pecaModelosImport.ts`). Ficha apagada no cofre continua na biblioteca, igual ao botão.

Para importar à mão, se precisar:
- **Pelo CRM (recomendado, sem terminal):** Configurações → card "Biblioteca de modelos de peça (IA)" → **Importar do Obsidian…** — escolhe a pasta "Modelos de Peças" no seletor do navegador, e o próprio CRM lê cada ficha, extrai o texto do `.docx` e recalcula o índice de significado, uma peça de cada vez (com barra de progresso).
- **Por script (technical, se precisar de algo fora do normal):** `node scripts/import-pecas-obsidian.mjs "<caminho do cofre>" "<mysql-url>"`, rodando de onde o cofre e o banco estejam acessíveis.

As duas formas são idempotentes (identificam o modelo pelo nome do arquivo — reimportar não duplica, só atualiza).

### Contrato padrão fixo — Família, pensão alimentícia

Desde 18/09/2026, toda proposta/contrato de área **família** cujo "Tipo de causa" contenha a palavra "pensão" (com ou sem acento — mesma detecção usada pra sugerir as observações da proposta) usa uma minuta fixa de **19 cláusulas** (`buildTemplateFamiliaPensao` em `src/services/contractTemplates.ts`), em vez do modelo genérico de 14 cláusulas por área. Cobre fixação/majoração de pensão alimentícia + guarda, até sentença em 1º grau.

O que muda por cliente/caso: dados do CONTRATANTE (Cláusula de qualificação) e os valores da Cláusula Segunda (honorários fixos — entrada + parcelas, vindos do parcelamento aceito na proposta) e da Cláusula Terceira (percentual de êxito, padrão 30% se a proposta não definir outro). O restante das 19 cláusulas é texto fixo do escritório e não deve ser reescrito caso a caso — inclusive a Cláusula Terceira, que cobra honorários de êxito **somente sobre as diferenças retroativas obtidas a maior**, nunca sobre o valor de pensão já pago ou sobre as parcelas futuras ordinárias.

Outras causas de família (divórcio, guarda isolada, inventário) continuam no modelo genérico por área.

### Contrato padrão fixo — Trabalhista (desde 07/10/2026)

Pedido: "Esse será nosso novo contrato". Toda proposta/contrato de área **trabalhista** (e **gestante**, que também é Justiça do Trabalho) usa uma minuta fixa de **22 cláusulas** (`buildTemplateTrabalhista` em `src/services/contractTemplates.ts`), no lugar do modelo genérico de 14 cláusulas. As outras áreas continuam com o modelo genérico, e família/pensão com o seu modelo próprio.

O que mudou em relação ao modelo genérico:
- **Objeto limitado ao 1º grau até a sentença.** Recurso, TRT/TST, liquidação e execução ficam de fora e exigem nova contratação.
- **Honorários de êxito** sobre o **proveito econômico bruto**, inclusive em acordo, pagamento espontâneo ou solução extrajudicial.
- **Sucumbência** é da advogada e **não abate** os honorários contratuais nem o êxito.
- **Retenção** dos honorários sobre o valor recebido em nome da cliente, com autorização expressa e **prestação de contas**.
- **Entrada não paga é descontada ao final do processo** junto com os honorários contratuais e de êxito (item 4.2). Essa regra existe só neste contrato.
- **Falta à audiência:** sai a multa de 20% sobre o valor da causa. Fica só o ressarcimento de **R$ 100,00** pelo ato frustrado, que não é cobrado se houver motivo comprovado.
- **Acordo direto:** sai a proibição de a cliente negociar. Ela pode decidir, deve avisar a advogada, e o êxito continua devido.
- **Rescisão:** honorários proporcionais e êxito posterior, na forma da Lei 8.906/94.
- **Dados bancários:** sem o campo "[Nº DA CONTA]" em branco. Só beneficiária, instituição e chaves PIX, e qualquer alteração é comunicada pelos canais oficiais.

**O que vem da proposta (o resto é texto fixo):**

| Item | Origem | Padrão quando a proposta não traz |
|---|---|---|
| Honorários iniciais | parcelamento aceito, ou valor do contrato, ou entrada/fixo | R$ 250,00 |
| Forma de pagamento da entrada | a do parcelamento | "na assinatura, por PIX/transferência" |
| % de êxito | campo êxito da proposta | 30% |
| % de cálculos | campo "Cálculos (contabilidade)" | 2% |

Os valores saem por extenso (`reaisPorExtenso`). Testes: `tests/contratoTrabalhistaTemplate.test.mjs`.

### Contratação por ato: contrato do ato + procuração (desde 13/11/2026)

Pedido da Jessica: "às vezes pego demanda de clientes por Ato, que só sai contrato para o Ato + Procuração". Exemplos: uma audiência avulsa, um protocolo, uma cópia de autos.

- **Quando liga sozinho:** a proposta tem **só** a modalidade "Diligência / atos isolados", sem êxito, fixo nem parcelamento (`ehContratacaoPorAto`). Vale no aceite da proposta, no "fechar lead" e no "Regenerar com modelo atual".
- **À mão:** no contrato, "Completar informações faltantes" → **"Contratação por ato"**. Aparece o campo **"Qual é o ato"**, que entra na Cláusula Primeira (sem ele, usa a descrição da diligência da proposta; sem nenhuma, fica "[DESCRIÇÃO DO ATO]"). Desmarcar volta à minuta completa da área, mesmo que a proposta seja por ato.
- **O que sai (desde 13/11/2026, 2ª versão, pedido da Jessica: "faça baseado no meu contrato geral, as cláusulas que der para usar"):** o **contrato geral do escritório** com o mesmo texto, mudando só duas cláusulas:
  - **1ª, objeto:** "a prática do seguinte ato" + o ato. O parágrafo único é o do contrato de pensão, adaptado: outros atos, recursos ou ações ficam para nova contratação.
  - **2ª, preço:** o valor do ato por extenso e a forma de pagamento. Se a proposta marcar sucumbência, entra a mesma frase do contrato geral.
  - **Iguais ao contrato geral, palavra por palavra:** inadimplemento, despesas, obrigações da contratante, alterações e rescisão, cessão, extensão das obrigações, LGPD com aviso de IA, título executivo, canais oficiais e conta de pagamento, natureza da obrigação, comparecimento a atos e foro. O texto fica num lugar só (`CL_*` em `contractTemplates.ts`): mudar uma cláusula do geral muda no contrato por ato também.
  - **Sai:** a cláusula de vedação a acordos desassistidos, porque ela cobra o êxito, que não existe aqui. **Sem declaração de hipossuficiência.**
  - Total: 13 cláusulas e a 2ª-A.
- **Procuração:** a mesma ad judicia et extra de sempre (editável na aba, se quiser limitar ao ato).
- Testes: `tests/contratoPorAto.test.mjs`.

## Aviso de uso de IA nos contratos (desde 14/10/2026)

Todo contrato padrão gerado a partir de 14/10/2026 informa o cliente de que o escritório usa inteligência artificial como apoio, sempre com revisão e responsabilidade da advogada. A recomendação de transparência é da Recomendação 001/2024 do CFOAB. O texto é único (`AVISO_USO_IA` em `contractTemplates.ts`) e entra:
- no contrato trabalhista: item 14.4;
- no de pensão: parágrafo quarto da cláusula 13ª;
- no genérico: parágrafo único da cláusula 8ª;
- no de menor: parágrafo único da cláusula 9ª.

Contratos já gerados não mudam. Teste em `tests/contratoAvisoIa.test.mjs`.

## Impressão: rodapé e assinaturas (desde 07/10/2026)

Vale para todo documento impresso pelo CRM em papel timbrado (contrato, procuração, declaração etc., função `printDocs` em `public/app.js`):
- **Rodapé:** fica em uma linha só, encostado no fim da área da página. Cada página reserva 1,4 cm antes dele, então o texto muda de página antes de chegar ao rodapé e nada fica coberto. O PDF de tabelas (`printTablePDF`, como o A Receber) usa o mesmo rodapé.
- **Títulos de cláusula** não ficam sozinhos no pé da página.
- **Assinaturas:** com até 2 assinaturas (ex.: contratante e contratada), o fecho ("E, por estarem justas e contratadas…"), o local/data e as assinaturas formam **um bloco que não se divide**. Se não couber, o bloco inteiro vai para a página seguinte. Com 3 ou mais assinaturas, cada uma é um bloco indivisível separado.

Testes: `tests/impressaoRodapeAssinatura.test.mjs`.

## Proposta: percentual de cálculos da contabilidade (desde 07/10/2026)

Na **Produção da Proposta**, seção Honorários, há o campo **Cálculos (contabilidade)**: escolha de **1% a 5% sobre o valor dos proventos**, ou "Não cobrar". Fica gravado em `propostas.honorarios.taxa_calculos_pct`.

Quando escolhido, aparece **discriminado**:
- na **proposta** que o cliente abre: quadro próprio "Cálculos (contabilidade)" com o percentual e, embaixo da tabela, "Cálculos (contabilidade), sobre o valor dos proventos: X%";
- no **contrato** gerado a partir da proposta aceita (modelo geral, de menor e de pensão): "A CONTRATANTE pagará, ainda, o percentual de X% (por extenso) sobre o valor dos proventos recebidos, destinado ao custeio dos cálculos elaborados pela contabilidade."

Regra em `src/services/contractTemplates.ts` (`taxaCalculosPct`, `clausulaTaxaCalculos`); testes em `tests/taxaCalculos.test.mjs`. Valor fora de 1 a 5 é ignorado (não cobra).

## Excluir proposta criada errada (desde 07/10/2026)

Em **Propostas**, cada proposta não aceita tem o botão de lixeira na lista e **Excluir proposta** dentro do detalhe. Pede confirmação, porque não dá para desfazer: a proposta some e o link enviado ao cliente deixa de funcionar.

- **Proposta aceita não pode ser excluída**: ela já gerou contrato e parcelas no Financeiro. O botão nem aparece. Se foi erro, ajuste o contrato e as parcelas.
- Proposta com parcelas geradas também é bloqueada.
- Saem junto as visitas ao link (`proposta_visitas`). A exclusão fica registrada na jornada do lead/cliente (`journey_log`, evento `proposal_deleted`), com quem excluiu.

API: `DELETE /api/propostas/:id`. Regra em `src/services/excluirProposta.ts` (testes em `tests/excluirProposta.test.mjs`).

## FAQ

**Os colchetes `[assim]` num documento gerado por IA são um erro?** Não — é proposital. Marca exatamente o que a IA não conseguiu confirmar nos autos, pra você revisar antes de protocolar. Quantidade e exemplos aparecem antes de abrir o documento.

**Um documento gerado por template pode ter campo em branco?** Sim — se o dado não existir no cadastro do cliente/caso (ex.: profissão vazia), o marcador simplesmente vira texto vazio no documento final.

**Onde ficam os arquivos de verdade?** No MEGA (armazenamento externo), não no disco do servidor — o CRM guarda a referência e os metadados (pasta, status, cliente vinculado).

**Um card "Concluído" na esteira de produção significa que o caso foi arquivado?** Não — significa que a peça foi protocolada e o trabalho de redação terminou. O caso continua ativo, só passa a ser acompanhado pela esteira processual normal (Processos e prazos), não mais pela esteira de produção.

## Links relacionados
- [Clientes e cadastro](01-clientes.md) — dados usados no preenchimento automático
- [Dativo](05-dativo.md) — pastas específicas e upload por câmera
- [Leads e comercial](02-leads.md) — propostas comerciais geradas aqui

## Peça pelo Claude, sem reler documentos (11/12/2026)

A preparação da petição inicial (`prepararPeca`, em `src/services/esteiraPeca.ts`) é a mesma para a esteira do CRM e para o Claude ligado pelo conector. Ela faz:
- a leitura única dos documentos do cliente;
- os contratos do banco e da tese da ação;
- os cálculos e a planilha;
- a escolha do modelo, os fundamentos e as regras da Dra.

Na esteira, a IA do servidor redige (`produzirPeticao`). Pelo conector, o Claude recebe a peça preparada (`briefingDaPeca`, ferramenta `crm_dossie_da_peca`) sem o texto bruto dos documentos e redige ele mesmo. Cada dossiê grava na ação a planilha de cálculos e o demonstrativo de descontos da própria peça, `(vN · Claude)`, e são esses que vão no kit.

Para o cliente com vários bancos, `crm_plano_do_cliente` (`src/services/planoDoCliente.ts`) mostra antes quais contratos vão em cada ação e o que está sem ação. Ele usa os contratos já lidos, sem IA. O passo a passo está na skill do projeto `.claude/skills/peca-bancaria-pelo-claude/`.

## Da peça pronta ao protocolo pelo Claude (11/12/2026)

**Peça pronta.** Quando a pessoa diz no Claude, de qualquer jeito, que a peça está pronta, o Claude chama `crm_preparar_protocolo`. O CRM, pelas mesmas rotas da tela:
- guarda a versão final no timbrado (`POST /api/lote/:c/acao/:k/versao-final` aceita também `texto`);
- padroniza os nomes;
- move a ação para Aguardando protocolo;
- monta o kit. Na extensão do computador, ele vira a pasta `Documentos\Protocolos\<cliente x réu>`.

**Print do protocolo.** Com o print, `crm_registrar_protocolo`:
- põe a ação em Protocolado com o número e guarda o comprovante no caso;
- devolve a entrada da parceria lançada, que a rota `production-stage` agora informa em `entrada_parceria`;
- devolve a situação da mesa.

Cada ação anda sozinha na esteira, e o card do cliente só fica protocolado quando todas estão (`etapaDoLote`). Passo a passo: skill do projeto `.claude/skills/protocolo-pelo-claude/`.

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 11/12/2026 | Claude | Pedidos da peça bancária na lista fechada da Dra. (sem subsidiários, sem revisão de juros; juros fora do valor da causa). Peça gravada pelo Claude via API: `title` vale como `name`, petição sem pasta vai para "processos", arquivo .md/.txt vira texto e o kit monta a peça dele; "Inicial - …" reconhecida como petição |
| 11/12/2026 | Claude | Peça bancária: só os últimos 5 anos no cálculo (prescritos à parte, juros também); análise crítica dos contratos (ativo/encerrado, cadeia de refinanciamento, pedidos que os dados exigem, alertas); leitura do HISCON pede excluídos, origem e motivo da exclusão; consumidor é Juizado Especial Cível com responsabilidade objetiva do banco e aviso do teto de 40 salários mínimos; contrato anterior a 17/04/2023 indisponível no Meu INSS (o banco apresenta); conta do crédito comparada com o banco pagador do benefício; retenção de portabilidade e disputa de margem relatadas |
| 11/12/2026 | Claude | O dossiê do Claude grava a planilha de cálculos e o demonstrativo da peça (o kit leva os que batem com ela) |
| 11/12/2026 | Claude | Da peça pronta ao protocolo pelo Claude (pasta do kit, registro do protocolo, entrada da parceria e mesa); versão final aceita texto |
| 11/12/2026 | Claude | Preparação da peça separada da redação (`prepararPeca`); o Claude redige pelo conector com o dossiê pronto, e o plano do cliente mostra os contratos de cada ação |
| 30/11/2026 | Claude | Leitura da peça: os PDFs e imagens sem texto são transcritos pela IA 4 de cada vez (antes, um por vez: ~17 min numa pasta de 20 arquivos); cópias do mesmo arquivo vão uma vez só para a IA |
| 30/11/2026 | Claude | Card do cliente: "Enviar uma pasta inteira" (com subpastas) para os documentos do cliente, que valem para todas as ações; pula lixo do sistema, formato não aceito, mais de 15 MB e cópia repetida, com progresso |
| 31/10/2026 | Claude | Dano moral padrão de R$ 10.000,00 nas peças de empréstimo consignado e cartão consignado (RMC/RCC): entra na peça, na planilha de cada banco e no valor da causa. Banco com o código na frente ("341 - BANCO ITAU SA") bate com o réu; extratos inteiros na leitura; descontos do histórico de créditos lidos em código |
| 31/10/2026 | Claude | Redação da peça no GPT-6 Sol (esforço alto); leituras e o resto no GPT-6 Luna. Modelo recusado cai no GPT-5.6 Luna sozinho |
| 31/10/2026 | Claude | Anexos do Drive transcritos na íntegra (antes, resumo em tópicos); resumos antigos de extratos são relidos na próxima leitura do caso. Demonstrativo: "A restituir (em dobro)" |
| 31/10/2026 | Claude | "Sobre o caso" refeito como síntese do cliente inteiro pelo que foi lido (contratos do extrato por instituição, descontos, triagem, pedidos, linha do tempo, lacunas, alertas); o relato de uma ação deixou de aparecer como relato do caso. Nome jurídico do banco no extrato = nome conhecido da ação (Banrisul, Banese, Banpará, BRB, BNB, Caixa, Sicredi, Sicoob) |
| 31/10/2026 | Claude | Card do cliente reorganizado: bloco "Sobre o caso" no topo (assunto, relato, próximo passo, bancos com a situação, o que falta, conferência por banco recolhida) e documentos agrupados por tipo, cada arquivo uma vez |
| 31/10/2026 | Claude | Documentos repetidos do cliente: arquivo do Drive já existente em qualquer ação (mesmo ID ou mesmo conteúdo/md5) não entra de novo; cópias "(2)" da pasta ficam de fora; o repetido é marcado (`documents.duplicado_de`, migration 176), não apagado, e sai da tela, do kit e das leituras |
| 31/10/2026 | Claude | Análise da Dra. Helena: a leitura de cada documento leva a data de hoje (Brasília); "data futura" só é apontada se a data for mesmo posterior a hoje |
| 31/10/2026 | Claude | Planilha da leitura separada por banco **e modalidade** (empréstimo consignado ≠ cartão RMC/RCC), igual às peças |
| 31/10/2026 | Claude | Calculista na leitura: descontos do HISCRE ligados aos contratos do HISCON pela rubrica, parcela e período; planilha por banco salva na leitura; tudo em dobro (Tema 929 do STJ); juros pela Taxa Legal oficial do Bacen (SGS 29543); peça sem descontos não escreve R$ 0,00; revisão automática em toda versão nova; a peça lê também os documentos guardados só no cliente |
| 30/10/2026 | Claude | A análise da Dra. Helena passa a ler os documentos do caso que estão só como link do Google Drive (antes dizia "O cliente ainda não mandou nenhuma foto ou PDF") |
| 30/10/2026 | Claude | Barra também dentro da seção da Mesa (análise, contratos, pasta, revisão), com o botão mostrando a porcentagem; a análise da Dra. Helena conta arquivo por arquivo |
| 30/10/2026 | Claude | Painel de tarefas: toda ação demorada (pasta do Drive, contratos, análise, revisão, geração da peça) mostra barra e etapa no canto da tela e termina com confirmação "Concluído"/"Não concluído" que fica até o OK; avisos rápidos ficam mais tempo |
| 30/10/2026 | Claude | Cabeçalho fixo da peça trabalhista: "DOUTO JUÍZO DA ___ VARA DO TRABALHO DE (CIDADE) – (ESTADO)", no pedido à IA e conferido na 1ª linha depois da redação (`enderecamentoPeca.ts`) |
| 30/10/2026 | Claude | Leitura única dos documentos do cliente: arquivo do Drive já lido em outra ação é copiado (mesmo ID ou mesmo conteúdo); a ficha de fatos é lida uma vez para todas as ações do cliente e reaproveitada nas outras peças e no "Ler os contratos" enquanto os documentos não mudam |
| 30/10/2026 | Claude | Geração da peça retomada sozinha depois de um reinício do CRM (registro em `geracoes_peca_pendentes`, migration 174) |
| 30/10/2026 | Claude | Conferência "uma peça por banco": os cartões RMC/RCC lidos nos extratos são conferidos contra as ações do cliente (banco sem ação, ação com dois bancos, contrato na ação de outro banco, ação sem contrato, banco não identificado, duas ações do mesmo banco); aparece na tela do cliente, na aba Caso da mesa, no aviso da leitura dos contratos e no dossiê da peça |
| 30/10/2026 | Claude | Geração da peça: confirmação sempre, botão travado até a versão chegar (trava também no servidor) e barra de progresso com a etapa |
| 30/10/2026 | Claude | Juros da planilha desde cada desconto: critério confirmado pela Jessica |
| 30/10/2026 | Claude | Card do cliente arrasta no quadro: move as ações dele para a coluna (para a frente, só as atrasadas; para trás, todas); protocolo e recusa seguem uma a uma |
| 30/10/2026 | Claude | Pasta do Drive do caso: lida sozinha a cada 30 min (com subpastas, só o que é novo); "Atualizar da pasta" em segundo plano com aviso no sino e o motivo quando o Google recusa; o caso vindo do e-mail já grava a pasta dos anexos no card |
| 30/10/2026 | Claude | Demonstrativo de descontos (PDF) por peça: contratos do réu (nº, RMC/RCC, banco, inclusão), o que já foi descontado mês a mês com a fonte e a base do valor da causa; salvo a cada versão da peça, na aba Cálculos da mesa e no kit da ação antes da planilha. O extrato original continua inteiro no protocolo |
| 30/10/2026 | Claude | Colar a peça revisada: vira o .docx no papel timbrado da Dra., na formatação das peças (Times 12, 1,5, recuo 2,5 cm, títulos centralizados, citação recuada, fecho preso à assinatura); "Baixar a peça (timbrado)"; a peça da equipe no kit também sai no timbrado |
| 30/10/2026 | Claude | Card do cliente: "Enviar a peça revisada (versão final)" em Word ou PDF (vai no kit como veio e deixa a ação pronta) e "Marcar a vN como final"; o kit baixa do Google Drive os documentos que só têm link; a leitura da pasta do Drive não reimporta documento renomeado |
| 30/10/2026 | Claude | Card único do cliente: cliente com 2+ ações antes do protocolo vira um card no quadro; a tela do cliente mostra o que trava (extrato de empréstimos do INSS), as ações por banco com a situação, o kit de protocolo (.zip com a peça em Word e os anexos renomeados, na ordem, fotos em PDF) e "Protocolar" uma a uma; documentos com nome padrão (migration 173); senha do Meu INSS sai da observação do card para o cofre |
| 28/10/2026 | Claude | Dr. Augusto (Calculista): planilha de cálculos da peça com correção (INPC/IPCA) e juros de mora (1% a.m./taxa legal) desde cada desconto, índices do Bacen guardados no banco (migration 172), .xlsx para anexar, aba Cálculos na mesa; o valor da causa usa a restituição atualizada |
| 28/10/2026 | Claude | Contratos nos documentos: todos os contratos lidos ficam no cliente (tipo e banco); na peça só entram os do banco do réu e da mesma tese, ou os que a Dra. associa na aba Caso da mesa; descontos seguem os contratos; dossiê mostra o que ficou fora |
| 22/10/2026 | Claude | Processo único: o quadro sugere juntar pedidos do mesmo cliente, banco e família de tese (cartão consignado; empréstimo consignado; empréstimo pessoal; cartão comum) e a Dra. confirma; a peça junta só o confirmado |
| 22/10/2026 | Claude | Mesa do caso abre no trabalho de cada etapa: aba Caso (relato, análise da Dra. Helena, resumo do protocolo), aba Documentos (checklist, coleta da Dra. Camila, envio de arquivos), parecer da revisão ao lado da peça |
| 22/10/2026 | Claude | Mesa do caso: card abre a tela cheia com régua de etapas, peça editável e formatável, versões da Dra. (a da equipe fica intacta), comparação, lições que viram regras, versão final e cópia para o Jusbrasil; recado ao cliente volta a salvar |
| 22/10/2026 | Claude | Esteira da petição inicial: Dra. Helena lê todas as fontes (inclusive WhatsApp), cálculos em código (indébito simples/dobro, juros, valor da causa), Cérebro escolhe pelo guia do cofre, peça conjunta por parte contrária, "Dossiê da peça"; busca de modelos sem o limite de 40 |
| 21/10/2026 | Claude | Quadro de produção na altura da tela, com rolagem lateral, roda descendo a coluna e arraste até a borda (relato da Dra.) |
| 21/10/2026 | Claude | Dra. Júlia (fundamentos conferidos no acervo de leis) na minuta, petição inicial, análise do caso e Assistente de IA; Dra. Vera (conferência das citações) no parecer de revisão |
| 19/10/2026 | Claude | Opções do contrato: sem profissão/e-mail não informados (sem colchetes) e sem declaração de hipossuficiência |
| 19/10/2026 | Claude | Contrato com mais de um contratante (ex.: casal), dados buscados na conversa, procuração e declaração individuais |
| 14/10/2026 | Claude | Aviso de uso de IA (`AVISO_USO_IA`) nos 4 contratos padrão: trabalhista 14.4, pensão § 4º da cl. 13ª, genérico § único da cl. 8ª, menor § único da cl. 9ª |
| 07/10/2026 | Claude | Novo contrato padrão trabalhista (22 cláusulas, `buildTemplateTrabalhista`), com a entrada não paga descontada ao final do processo; impressão com rodapé que não cobre o texto e assinaturas sempre juntas |
| 07/10/2026 | Claude | Excluir proposta criada errada (só as não aceitas) |
| 07/10/2026 | Claude | Proposta: campo "Cálculos (contabilidade)" de 1% a 5% sobre os proventos, discriminado na proposta e no contrato |
| 30/09/2026 | Claude | Revisão automática logo após gerar petição inicial e minuta da intimação; revisor não revisa mais o próprio parecer |
| 28/09/2026 | Claude | Selfie do signatário opcional por link (`signature_requests.require_selfie`, migration 137) — exigida pela advogada, obrigatória quando exigida, descartada quando não |
| 03/09/2026 | Claude | Criação do documento |
| 04/09/2026 | Claude | Adicionada seção "Esteira de produção" — corrige entendimento: "Concluído" é a peça protocolada, não o caso encerrado |
| 18/09/2026 | Claude | Novo padrão fixo de 19 cláusulas pra contratos de família/pensão alimentícia (`buildTemplateFamiliaPensao`), roteado automaticamente quando área = família e tipo de causa contém "pensão" |
| 23/09/2026 | Claude | Botão "Importar do Obsidian…" em Configurações — reimporta a biblioteca de modelos de peça sem terminal/SSH (antes só dava pra atualizar rodando o script manualmente; editar um modelo no Obsidian não chegava na IA sozinho) |
| 31/10/2026 | Claude | Juntar em uma inicial: caixinha em cada ação da tela do cliente; a Dra. junta teses diferentes (empréstimo consignado + cartão RMC/RCC) do mesmo banco; bancos diferentes nunca; a conferência por banco e a planilha contam as teses dos pedidos unidos |
| 13/11/2026 | Claude | Toda petição inicial abre com "AO DOUTO JUÍZO" (todas as áreas); o cabeçalho trabalhista passa a "AO DOUTO JUÍZO DA ___ VARA DO TRABALHO DE (CIDADE) – (ESTADO)" (`enderecamentoPeca.ts`) |
| 13/11/2026 | Claude | Contratação por ato: minuta curta só do ato + procuração, sem declaração; liga sozinha com proposta só de "Diligência / atos isolados" ou pela caixinha "Contratação por ato" no contrato |
| 13/11/2026 | Claude | Contrato por ato refeito com as cláusulas do contrato geral, com o mesmo texto (só objeto e preço mudam; sai a vedação a acordos, ligada ao êxito). As cláusulas comuns ficam num lugar só (`CL_*`) |
| 25/11/2026 | Claude | Reimportação automática dos modelos pela ponte do Obsidian; a regra de importar uma ficha passou para `pecaModelosImport.ts` (botão e ponte usam a mesma) |

---
◀ [Dativo](05-dativo.md) · [Visão geral](00-visao-geral.md) · Próximo: [Agenda e compromissos](07-agenda.md) ▶
