# 14 · Runbook — o que fazer quando algo quebra

**Área:** Sistema · **Autor:** Claude (levantado do código-fonte e de incidentes reais) · **Última atualização:** 04/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** toda vez que um incidente novo acontecer, adicionar aqui — nunca deixar um bug real sem entrada

## TL;DR

Procedimento passo a passo pra reconhecer e resolver os problemas que já aconteceram de verdade neste sistema. Cada entrada tem sintoma, causa raiz e correção — pra qualquer pessoa ou IA resolver sem precisar investigar do zero.

## Contexto

Consulte assim que algo parecer errado (mensagem duplicada, deploy que não "pegou", processo que não sincroniza, WhatsApp fora do ar) — antes de investigar do zero, veja se já é um caso conhecido aqui.

## Regra de ouro

**Toda correção de bug real de produção vira uma entrada nova aqui**, mesmo pequena. Documentação sem isso é inútil na segunda vez que o mesmo problema acontece.

---

## Incidente: financeiro com números errados, mesmo dinheiro contado duas vezes (até 12/12/2026)

**Sintoma:** "Todo o meu financeiro está errado". A despesa da empresa em agosto/2026 aparecia como R$ 23.450,01, sendo R$ 5.892,00 a real, e o Fluxo de caixa mostrava entradas a mais.

**Causa raiz:** cada tela filtrava `cashflow_entries` de um jeito.
- A transferência para a reserva RDB (R$ 11.804,66), marcada como transferência interna, contava como despesa em todas as telas, menos no Fluxo de caixa.
- O extrato do Nubank repetia o que já estava no CRM: pagamento da fatura do cartão (R$ 4.503,35 + R$ 550, já lançada à mão como "Nubank Leticia"), repasse ao cliente do acordo (R$ 700) e créditos de clientes (R$ 8.251,34).
- O Fluxo de caixa somava `agreements.honorarium_value` além dos lançamentos que o acordo já gera.
- O "Adiantamento Jessica" estava na categoria "Honorários iniciais".

**Correção:** regra única `caixaConta()` em `src/services/regrasCaixa.ts` em todo relatório, com teste estático que barra consulta nova sem ela (`tests/regrasCaixa.test.mjs`). Acordo sem dobro e Fluxo de caixa com escolha escritório/pessoal. Categorias do salário e do adiantamento da Jessica corrigidas para "Salário cônjuge" e 1 lançamento duplicado de R$ 0 cancelado. Cópia de antes: `/root/backups/financeiro-auditoria-antes-20261212.sql`.

**Como reconhecer de novo:** rode a skill `auditar-financeiro`. Se uma tela nova somar `cashflow_entries` sem `caixaConta()`, o teste falha no CI.

## Incidente: "DataJud HTTP 401" em todo processo, chave pública trocada pelo CNJ (09/12 a 12/12/2026)
- **Sintoma:** "Sincronizar agora" mostra "DataJud HTTP 401", e o monitoramento grava `erro` / `DataJud HTTP 401` em `monitoring_logs` para **todos** os processos. Começou em 09/12/2026, às 21h; até a correção foram ~830 recusas e nenhuma consulta ao DataJud funcionou. Diferente do 429 (fila cheia), que falha só às vezes.
- **Causa raiz:** o CNJ trocou a chave pública da API (publicada em https://datajud-wiki.cnj.jus.br/api-publica/acesso/). A chave antiga em `DATAJUD_API_KEY` no `.env` da VPS passou a ser recusada. Não houve mudança de código.
- **Correção:** chave nova da página do CNJ testada com curl na VPS (resposta 200), trocada no `.env`, CRM reiniciado com `pm2 restart crm-juridico --update-env` e consulta real feita pelo próprio código (processo encontrado com andamentos). Backup do `.env` antigo em `/root/backups/env-antes-chave-datajud-20261212`.
- **Como reconhecer e resolver de novo:** todos os `DataJud HTTP 401` a partir de um mesmo horário. Siga a skill `.claude/skills/trocar-chave-datajud/`. A página do CNJ recusa leitor automático: peça à pessoa para copiar a chave que vem depois de "APIKey".

## Incidente: leitura única não valia entre as ações de um cliente com ações protocoladas (11/12/2026)
- **Sintoma:** duas ações do mesmo cliente, com os mesmos documentos, pagavam duas leituras pela IA. No teste do dossiê do Claude, a ação #137 viu 40 documentos e a #139 viu 32, e as duas saíram com `leituraReaproveitada: false`.
- **Causa raiz:** `fontesDoCliente` (`src/services/esteiraPecaMysql.ts`) deixava fora as ações protocoladas ou concluídas, menos a de partida. Partindo de cada ação, o conjunto de documentos mudava, e a chave da leitura única (`chaveLeituraCliente`) também.
- **Correção:** a escolha das ações virou a regra `acoesDaLeituraUnica` (`src/services/leituraUnica.ts`): todas as ações da mesma área que já entraram na produção, menos as recusadas, e o mesmo conjunto partindo de qualquer uma. Teste em `tests/leituraUnicaCliente.test.mjs`.
- **Como reconhecer:** o dossiê ou a geração de peças do mesmo cliente demoram de novo, com `leituraReaproveitada: false`. Compare `chaveLeituraCliente` partindo de duas ações.

## Incidente: conector do Claude em laço na hora de autorizar (11/12/2026)
- **Sintoma:** ao conectar o CRM no Claude (Conectores → `/mcp`), a tela "Autorizar o Claude" pedia login, o CRM abria e voltava para ela sem mostrar a tela de login, sem parar. No nginx: `/claude/autorizar` e `/api/claude-conector/pedido` com 401 se repetindo a cada 1 a 3 segundos.
- **Causa raiz:** havia um login vencido guardado no navegador (`crm_token`). A tela de autorizar recebia 401 ("Token inválido ou expirado") e mandava para `/`. O CRM via o token guardado, abria sem conferir e devolvia para a tela de autorizar (`claude_voltar`).
- **Correção:** ao receber 401, `public/claude-autorizar.html` apaga o login guardado (só se ainda for o mesmo token) antes de mandar para `/`, que então mostra a tela de login. Segunda trava: o CRM (`voltarParaClaudeSeLoginValer` em `public/app.js`) só devolve para a tela de autorizar depois de conferir o login em `/api/auth/me`; se estiver vencido, mostra o login e volta depois de entrar. Testes das duas pontas em `tests/claudeAutorizarLogin.test.mjs`.
- **Se voltar a acontecer:** confira no nginx se o 401 é do `pedido`. Contorno imediato: clicar em Sair no CRM e entrar de novo antes de conectar o Claude.

## Incidente: prazos falsos de "Cumprir / manifestar" (10/12/2026)

**Sintoma:** o relatório de 10/12 dizia 7 prazos, e o Égide, 3. Vários eram de 3 dias, em processos dos Juizados de Cariacica que só tinham audiência marcada. Na lista de prazos da Dra. havia prazos "Cumprir / manifestar" vencendo sem motivo. Um deles estava ao contrário: o prazo da Elizangela, de 5 dias para falar sobre o laudo, estava anotado para 16/02. Os 30 dias eram do INSS.

**Causa:** a regra do "prazo escrito na decisão" (`prazoIntimacao.ts`) pegava o **primeiro** "N dias" do texto, de quem fosse. "Não havendo resposta em 3 dias, cite-se por carta" (rotina do cartório) e "cite-se a requerida para, em 15 dias…" viravam prazo nosso. Também caíam como prazo a réplica que aparecia na lista de documentos de um processo suspenso e o relato de despacho antigo.

**Correção:**
- Cada "N dias" é lido com a frase antes dele: outra parte, condicional, relato antigo ou "depois de outro ato" não contam (ver [Processos](04-processos.md#prazo-certo-de-cada-intimação-do-djen-desde-13112026)).
- Processo suspenso vem antes das outras regras.
- Em produção:
  - prazos falsos 21, 23, 26 e 27 → cancelados, com o motivo na descrição;
  - prazo 17 → data corrigida para 07/12/2026;
  - intimações a confirmar com o mesmo erro → descartadas, com nota.
- Testes em `tests/prazoIntimacao.test.mjs`, com frases reais.

**Como reconhecer de novo:** prazo "Cumprir / manifestar" em processo que só tem audiência marcada ou citação do réu. Abra a publicação e veja a quem a frase do prazo se dirige. Para conferir em massa, rode a regra atual sobre os `detected_deadlines` dos últimos 45 dias e compare com o `suggested_type`/`suggested_days` gravados.

## Incidente: CRM com tela vazia no navegador e no programa para Windows (Cache Storage corrompida, 09/12/2026)
- **Sintoma:** neste computador o CRM não abria nem no Chrome nem no programa instalado. Aparecia o título "CRM Jurídico — Advocacia Letícia Barros" e a tela ficava vazia (escura no programa). No servidor não chegava nenhum pedido do navegador, só os da ponte. Num Chrome limpo (perfil novo) abria normal.
- **Causa raiz:** o service worker (`public/sw.js`) guardava uma cópia do site na Cache Storage. Com a cópia corrompida, o Chromium derrubava a página a cada abertura. No log do programa (`--enable-logging=stderr`) aparece `Terminating render process for bad Mojo message ... blink.mojom.CacheStorageCache` e `Renderer process crashed`. Não era só arquivo estragado: com a pasta limpa, o service worker antigo recriou a cópia e a página caiu de novo em cerca de 1 minuto. A gravação da cópia (`cache.put`) dispara a falha do Chromium neste computador, que está com o disco C: quase cheio (3,9 GB livres de 474 GB). Com o `sw.js` v4, a cópia foi apagada sozinha (CacheStorage de 3,3 MB para 5 KB). A página caiu uma última vez na troca e, reaberta, ficou de pé sem quedas.
- **Correção:** `sw.js` v4 **não usa mais a Cache Storage**: sem `fetch` próprio, os pedidos vão direto à rede, e ao ativar ele apaga toda cópia antiga. O Web Push e o clique na notificação continuam. Teste `tests/swSemCacheStorage.test.mjs`. Neste computador, a pasta `%APPDATA%\CRM Jurídico\Service Worker` do programa foi movida para um backup no `%TEMP%`; o login continuou.
- **Como reconhecer e resolver:** título certo e página vazia, sem pedidos no `access.log` do nginx. Rode o programa com `--enable-logging=stderr` e procure `CacheStorageCache`/`bad Mojo message`. No programa, feche-o e apague `%APPDATA%\CRM Jurídico\Service Worker`. No Chrome, abra o CRM → cadeado → Configurações do site → **Excluir dados** (isso desloga). Depois libere espaço no disco.

## Incidente: tribunal errado pelo número CNJ em 10 estados (corrigido em 04/12/2026)

- **Sintoma:** processo `…8.13…` (TJMG) gravado como `api_publica_tjmt` e `…8.16…` (TJPR) como `api_publica_tjpe`; o DataJud era consultado no tribunal errado e nunca achava o processo.
- **Causa:** `TJ_BY_CODE` em `src/services/datajud.ts` estava em ordem alfabética da UF, mas o código TR da Res. CNJ 65/2008 não é alfabético. Errados: 03/04 (AP/AM), 11/13 (MT/MG), 16/17/18 (PR/PE/PI), 21/22/23 (RS/RO/RR). O teste antigo afirmava o erro (`8.18` = TJPR; o certo é TJPI). Vale também para os TREs (justiça 6).
- **Correção:** tabela oficial no código e teste com os 27 códigos, conferidos no DJEN (`tests/faseETribunalDeterministicos.test.mjs`). Dados: só 2 processos afetados (ids 16 e 48), corrigidos à mão.
- **Como reconhecer:** compare o `court_alias` com `aliasFromProcessNumber(número)` de todos os processos; diferença = dado antigo a corrigir.

## Incidente: deploy barrado por alerta novo de segurança no Socket.IO (04/12/2026)

- **Sintoma:** os pushes de 04/12 (`2f750bb`, `ae1ab04`) não publicaram. O workflow **Testes** falhou no passo `npm audit --omit=dev --audit-level=high`, com todos os testes passando.
- **Causa:** alertas publicados depois de 30/11: `engine.io` <= 6.6.12 (GHSA-v775-f652-7rv6) e `ws` 8.0.0–8.22.2 (GHSA-37g9-w4hg-h9qr), que vêm pelo `socket.io`. Nenhuma linha do CRM mudou; o portão de qualidade barra qualquer alerta alto novo.
- **Correção:** `npm audit fix` (sem `--force`): só o `package-lock.json` muda (`engine.io` 6.6.13, `ws` 8.23.1, `socket.io-adapter` 2.5.9).
- **Como reconhecer e resolver:** deploy pulado com o job `testes` vermelho e o log terminando no `npm audit`. Rode `npm audit --omit=dev --audit-level=high`. Se houver correção sem `--force`, aplique, rode `npm test` e faça commit do lockfile. **Cuidado:** `npm audit fix --omit=dev` tira o TypeScript e as outras ferramentas de desenvolvimento da pasta local, e ~32 testes passam a falhar com "This is not the tsc command you are looking for". Rode `npm install` depois.

## Incidente: "EOVERQUOTA (-17): Request over quota" como erro solto, e revisão dos agentes de IA (23/11/2026)

**Sintoma:** aviso "🐞 Erro no servidor do CRM — já aconteceu 7 vezes: EOVERQUOTA (-17)", sem local, só a pilha do `megajs`. Todas as 7 ocorrências caíram no horário do backup, de 21/11 a 23/11 às 02h04, ou seja, antes da correção do MEGA lotado (entrada abaixo).
**Causa raiz:** o backup desistia do envio ao MEGA depois de 25 min (`comTempoLimite`), mas o envio continuava rodando por baixo. Quando o MEGA recusava por falta de espaço, essa rejeição tardia não tinha quem a tratasse e virava `unhandledRejection`, registrada como erro solto.
**Correção:** `comTempoLimite` (`backupService.ts`) agora cancela o envio quando o tempo vence e registra o erro tardio. O envio ao MEGA ganhou um ouvinte de erro. Testes em `tests/backupService.test.mjs`. O erro 31 do rastreador foi marcado como resolvido.

**Achados na revisão dos agentes, no mesmo dia:**
1. **Pastas do Drive (`producao:pastas-drive`) falhando calada:** foram 72 rodadas na semana com `{"erros":4}` em 4 casos, todas registradas como "ok". O Google estava desconectado, e o aviso de reconexão não disparava por essa rotina. Agora, falha em todos os casos vira erro (`avaliarSincronizacaoPastas`), e a mensagem "conexão do CRM com o Google expirou" entra no aviso de queda do Google, com o texto do que parou.
2. **Mídia do WhatsApp com legenda nunca era recuperada:** quando falhava, a mensagem guardava só a legenda, sem a marca "falhou ao baixar" que a varredura `whatsapp:midias-falhadas` procura. Agora a marca vai sempre junto, e na recuperação a legenda volta inteira (`corpoMidiaWhatsapp.ts`). As falhas de antes, com legenda, não são recuperáveis: não guardaram o tipo da mídia.
3. **Chamadas de IA sem tempo limite e com resposta vazia contada como sucesso:** valia para Gemini, Groq, OpenAI, leitura de documentos, briefing da audiência e transcrição de áudio. Provedor travado deixava o agente esperando para sempre; texto vazio (bloqueio, limite de tamanho, raciocínio que gastou o limite) voltava como resposta "ok". Agora tudo passa por `src/services/iaHttp.ts`: tempo limite por tipo (45 s, 150 s, 330 s); vazio vira falha com o motivo e entra o provedor reserva; resposta de erro em HTML não quebra a leitura. Testes em `tests/iaHttp.test.mjs`.
4. **Clima do briefing:** "The service is overloaded" (34 vezes) agora ganha uma nova tentativa depois de 4 s.

**Já estava resolvido (só no log antigo):** "download sem base64" (o campo certo é `base64Data`, corrigido antes) e "[ficha] falhou … birth_date" (corrigido hoje cedo).
**Como reconhecer de novo:** em `job_runs`, rotina "ok" com erro dentro do resumo: `SELECT job, message FROM job_runs WHERE status='ok' AND message LIKE '%"erros":%' AND message NOT LIKE '%"erros":0%' ORDER BY id DESC LIMIT 20`.

## Incidente: brechas de segurança achadas na revisão "padrão SaaS" (corrigidas em 23/11/2026)

Nenhuma invasão foi encontrada. As brechas estavam abertas em produção e foram fechadas antes de serem usadas, até onde os registros mostram.

1. **Pulo do 2FA:** o passe temporário da 2ª etapa (`{id, purpose:'2fa'}`, emitido logo depois da senha certa) passava pelo `authenticate`. Quem soubesse só a senha conseguia chamar rotas com login simples, como cadastrar um Face ID próprio, e depois entrar sem o código. **Correção:** o `authenticate` recusa token com `purpose` ou sem `role`, e aceita só HS256. Teste: `tests/segurancaSaas.test.mjs`.
2. **Sessão eterna:** usuário desativado, ou com a senha trocada, seguia entrando com o token antigo, porque a renovação automática nunca deixava expirar. **Correção:** `users.token_version` conferido a cada pedido (`sessaoUsuario.ts`).
3. **Socket do WhatsApp aberto a qualquer login:** cliente do portal podia se conectar e ouvir eventos das conversas. **Correção:** só `WHATSAPP_ROLES` com sessão ativa.
4. **IP forjável no limite de login:** `trust proxy true` aceitava qualquer `X-Forwarded-For`. **Correção:** `trust proxy 1`.
5. **Servidor:** SSH aceitava senha (inclusive do root); `.env` legível por todos (664); nginx mostrava a versão e aceitava TLS 1.0/1.1. **Correção:** ver [Onde tudo roda](13-infraestrutura.md) → Segurança e LGPD.

**Como reconhecer de novo:** `curl -sI https://crm.advogadaleticiabarros.com.br/` precisa ter `Strict-Transport-Security` e `Content-Security-Policy`, e não pode ter `X-Powered-By` nem a versão do nginx; `stat -c %a /home/crmapp/app/.env` = 600; `sshd -T | grep passwordauthentication` = no.
**Se alguém ficar sem conseguir entrar por SSH:** o acesso é só por chave. Use o console do painel da Hostinger e adicione a chave pública em `/root/.ssh/authorized_keys`. Nunca reative a senha.

## Incidente: MEGA lotado, backup só no servidor desde 21/11/2026 (corrigido em 23/11/2026)

**Sintoma:** aviso diário do backup com "espaço do MEGA em 86%… 99%… 102%" (de 16/11 em diante) e, desde 21/11, "backup das 02h/09h/19h não chegou ao MEGA" e "Backup rodando em UM destino só — Envio ao MEGA passou de 25 min (travou)". No log, `EOVERQUOTA (-17): Request over quota`. A última cópia na nuvem era de 20/11, 22h. A cópia no servidor (`~/backups-crm`) continuou saindo normalmente.

**Causa raiz:** a cópia foi de 486 MB para 840 MB em três semanas (mídia do WhatsApp dentro do banco: `whatsapp_media` com 662 MB). A retenção do MEGA (3 dias + 30 diárias + 12 mensais) pedia cerca de 35 cópias, que não cabem nos 21,47 GB. A rotação só rodava **depois** de um envio bem-sucedido. Com o MEGA cheio, o envio falhava, a rotação nunca rodava e o MEGA não se esvaziava mais sozinho. O aviso de 85% chegou todo dia por uma semana, sem que ninguém agisse.

**Correção:** `planoEspacoMega` (`src/services/backupRegras.ts`), chamado em `enviarParaMega` **antes** do envio, abre espaço até a cópia nova caber com o MEGA em no máximo 80%. Ordem do que sai: as cópias que a rotação já descartaria, as extras de um mesmo dia, as diárias mais antigas e, por último, as mensais. As 3 mais recentes nunca saem. Testes em `tests/backupRegras.test.mjs`, com o retrato real das 35 cópias.

**Como reconhecer:** aviso diário com "MEGA em ≥ 85%" ou "não chegou ao MEGA"; `SELECT job, status, message FROM job_runs WHERE job LIKE 'backup%' ORDER BY id DESC LIMIT 10`. Para listar o MEGA, use um script com `megajs` e as credenciais do `.env`, rodando como `crmapp`.

**Se voltar:** "MEGA sem espaço… não cabe nem apagando as antigas" quer dizer que uma cópia sozinha passa do que cabe com folga. Saídas: tirar `whatsapp_media` do banco, ou assinar um plano maior do MEGA (decisão da Dra.).

## Incidente: ficha automática não gravava com data de nascimento vazia (corrigido em 23/11/2026)

**Sintoma:** no log, `[ficha] falhou: Incorrect date value: '' for column 'birth_date' at row 1`. A ficha daquele contato não era completada, e nenhum campo era gravado.
**Causa raiz:** `fichaServico.ts` montava `birth_date = COALESCE(NULLIF(birth_date, ''), ?)`. Comparar coluna DATE com `''` dá erro no MySQL estrito, e o UPDATE inteiro falha. O mesmo erro já tinha sido corrigido em `fichaUnica.ts`, mas não aqui.
**Correção:** `preencherSeVazio(col)` usa só `COALESCE` para `birth_date`. Teste: `tests/fichaServicoSql.test.mjs`. Regra para SQL novo: nunca `NULLIF(coluna_de_data, '')`.

## Incidente: logs do PM2 sem rotação (23/11/2026)

**Sintoma:** `~/.pm2/logs/crm-juridico-error.log` com 486 MB (3,4 milhões de linhas), quase tudo repetição de `invalid_grant` do Google.
**Correção:** `/etc/logrotate.d/pm2-crm-juridico` (diário ou ao passar de 50 MB, 14 cópias comprimidas, `copytruncate`). Rotação forçada uma vez em 23/11.
**Como reconhecer:** `ls -la /home/crmapp/.pm2/logs/`; arquivo `.log` acima de 50 MB = rotação parada (`systemctl status logrotate.timer`).

## Incidente: conexões Google caídas sem ninguém ver, e-mails do TRT17 parados (29/10 a 18/11/2026)

**Sintoma (achado 18/11/2026, ao ligar o TRT17 pelo Push):** a última leitura da caixa dos tribunais foi em 06/11. `job_runs` mostrava `invalid_grant` desde 29/10 em `monitoramento:processos-email`, `agenda:sync-incremental`, `agenda:sync-completa` e `parceria:sync-gmail`. Os e-mails Push do TRT17 desse período não entraram no CRM.

**Causa raiz:** o Google cancelou a autorização das três conexões (mesma causa do incidente de 02/10, abaixo). O CRM só avisava no sino (a cada 6 h) e no banner de Configurações, e ninguém viu por 12 dias. Por que o Google cancela de novo: não verificado. A suspeita principal é a tela de consentimento do app no Google Cloud estar em modo **Teste** (nesse modo o Google derruba a autorização a cada 7 dias); troca de senha da conta também derruba.

**Correção:** `src/services/avisoConexaoGoogle.ts`, chamado pelo `runJob`: falha de autorização Google manda aviso ao WhatsApp pessoal do escritório e ao sino, 1x a cada 24 h, dizendo o que parou e onde reconectar. Testes: `tests/avisoConexaoGoogle.test.mjs`.

**Para resolver quando acontecer:** reconectar as três (Configurações → Monitoramento por e-mail → Reconectar; Agenda → Reconectar Google; Parcerias → Reconectar), com a conta do escritório. Depois, em Configurações → Monitoramento por e-mail, "Verificar agora". Os e-mails do período parado são lidos na volta (60 por rodada, do mais novo para o mais antigo, sem repetir os já lidos). **Para não voltar:** no Google Cloud Console → Tela de consentimento OAuth, conferir se o app está "Em produção" e não "Teste".

**Voltou de novo (visto em 23/11/2026):** `invalid_grant` em `agenda:sync-incremental` (usuários 1 e 2) desde 16/11, em `parceria:sync-gmail` desde 20/11 e em `monitoramento:processos-email` desde 16/11. Foram três quedas em sete semanas, o que reforça a suspeita do modo **Teste** no Google Cloud. Reconectar não resolve de vez: é preciso publicar o app ("Em produção").

**Como reconhecer:** `SELECT job, MIN(ran_at) FROM job_runs WHERE status='erro' AND message LIKE '%invalid_grant%' GROUP BY job`; `court_email_integration.last_check_at` parado.

## Incidente: prazo das intimações do DJEN com dias errados e sem data final (corrigido em 13/11/2026)

**Sintoma:** comparando com o relatório do Égide de 13/11/2026, a sentença de improcedência do Juizado Federal saiu no CRM como "Recurso (apelação), 15 dias", com termo calculado em 07/12. O certo era recurso inominado, 10 dias úteis, com termo em 01/12. A homologação de cálculos (TRT17) e a ata de julgamento (TRF2) viraram "prazo de 15 dias". A data só aparecia depois que alguém confirmava.
**Causa raiz:** o detector (`deteccaoPrazo.ts`) escolhia o prazo só por palavra-chave ("sentença" = 15 dias, "intimação" = 15, "decisão" = 5), sem olhar o tipo de justiça. A contagem partia da data de disponibilização, e não da publicação. O "prazo a confirmar" nascia sem data.
**Correção:** `prazoIntimacao.ts` passou a ser o ponto único da regra. O recurso sai do tipo de justiça; o prazo escrito na decisão vale; atos sem prazo não viram prazo; texto ambíguo vai para revisão humana. A contagem parte da publicação (1º dia útil após a disponibilização) e o resultado traz duas datas: a data limite e o "protocolar até". `monitoringService.detectDeadline` grava as duas na hora. O relatório diário (7h25) leva tudo por e-mail e WhatsApp. Testes: `tests/prazoIntimacao.test.mjs`, que usa os 4 casos de 13/11, e `tests/relatorioIntimacoes.test.mjs`.
**Se acontecer de novo:**
- Prazo com número de dias estranho: rode `analisarPrazoIntimacao` com o texto da publicação, o nº do processo e o órgão (veja o teste) e confira se o tipo de justiça saiu certo (`ritoDoProcesso`).
- Ato novo sem regra: acrescente-o em `decidir()` com um teste.
- Prazos detectados **antes** de 13/11 têm `start_date` = disponibilização e não têm `analise`. Ao confirmar, o vencimento sai um dia útil antes, do lado seguro.

## Relatório de intimações: o e-mail não chegou (13/11/2026)

**Sintoma:** a Dra./Jessica não recebeu o e-mail do relatório de intimações.

**Causa no dia 13/11:** a rotina entrou no ar às 11h46, depois do horário do envio (7h25), e ainda não tinha rodado. Além disso, a falha do e-mail era silenciosa: `sendEmail` devolve `skipped` quando o servidor não tem `RESEND_API_KEY` nem SMTP no `.env`, e ninguém ficava sabendo.

**Correção:** `motivoFalhaEmail` (`relatorioIntimacoes.ts`). O motivo vai para o resumo da rotina `intimacoes:relatorio-diario`, para o log (`[relatorio-intimacoes] e-mail não enviado: ...`) e para o fim do WhatsApp do relatório.

**Como resolver se acontecer de novo:** leia a linha de aviso no WhatsApp ou o resumo da rotina.
- "não está configurado no servidor": preencha `RESEND_API_KEY` (e `EMAIL_FROM` num domínio verificado no Resend) ou `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS` no `.env` da VPS e reinicie o PM2.
- "recusou o envio": o texto traz o erro do provedor (por exemplo, domínio não verificado).
- "nenhum usuário": cadastre o e-mail no usuário admin/advogado.

Para mandar na hora: `POST /api/relatorio-intimacoes/enviar` (admin).

## Incidente: mesas do Escritório virtual invisíveis ou piscando (desde 22/10/2026, corrigido em 13/11/2026)

**Sintoma:** na sala do Escritório virtual apareciam os crachás e alguns agentes andando, mas as mesas (e quem estava sentado nelas) sumiam ou piscavam.
**Causa raiz:** as mesas da sala usavam a classe CSS `mesa`. Em 22/10/2026 a tela **Mesa do caso** criou em `styles.css` uma regra `.mesa` com animação de entrada, que começa com opacidade 0. A sala reordena as mesas a cada quadro em que alguém anda (para a profundidade ficar certa), e cada reordenação recomeçava a animação. As mesas ficavam quase sempre transparentes.
**Correção:** a mesa da sala passou a usar a classe `ev-mesa` (`public/escritorio.js`). O teste `tests/escritorioFrontend.test.mjs` falha se a classe `mesa` voltar.
**Se acontecer de novo:** elemento de tela que some ou pisca sem erro no console = procurar regra de CSS com o mesmo nome de classe em `styles.css` (principalmente `animation` ou `opacity`). Classes de uma tela devem ter o prefixo dela (`ev-` no escritório).

## Incidente: "Sobre o caso" mostrava só o Itaú; bancos estaduais confundidos entre si (31/10/2026)

**Sintoma:** no card do Valmirio (6 bancos), o "Sobre o caso" mostrava "Descontos indevidos... pelo Banco Itaú S.A. · Tipo: empréstimo consignado".
**Causa raiz:** a 1ª versão do bloco usava a descrição da primeira ação, que a IA gerou a partir do e-mail do parceiro, uma por banco. Ao refazer a síntese com os contratos do extrato, apareceu um 2º defeito: `nucleoBanco` (`contratosDoCaso.ts`) reduzia todo "Banco do Estado de ..." a "estado". O extrato do INSS traz o nome jurídico ("BANCO DO ESTADO DO RIO GRANDE DO SUL S.A."), então o contrato do Banrisul não batia com a ação "Banco Banrisul S.A." e, pior, Banrisul, Banese e Banpará eram tratados como o mesmo banco na conferência "uma peça por banco" e na escolha dos contratos de cada peça.
**Correção:** síntese do cliente inteiro pelo que foi lido (`sinteseCaso.ts`); tabela de nomes jurídicos → nome conhecido em `nucleoBanco` (Banrisul, Banese, Banpará, Banestes, BRB, BNB, Basa, Caixa, Sicredi, Sicoob), com testes em `tests/contratosDoCaso.test.mjs`.
**Se acontecer de novo:** banco que aparece como "sem ação" na síntese e cuja ação aparece "sem contrato" = o nome do extrato não bateu com o réu. Acrescente o nome jurídico em `APELIDOS` (`contratosDoCaso.ts`) com um teste.

## Incidente: documentos repetidos no card do cliente e 39 anexos no kit (31/10/2026)

**Sintoma:** o card do Valmirio mostrava 52 documentos, com o mesmo "historico-creditos (24).pdf" duas vezes e várias cópias do histórico de créditos; o kit de cada banco tinha 39 anexos. Cada atualização da pasta podia trazer mais.
**Causa raiz:** `importDriveFolder` (`peticaoBuilder.ts`) só conferia o **nome, dentro da mesma ação**. As 6 ações do cliente leem a mesma pasta, então cada arquivo entrava uma vez por ação; cópias com outro nome e o mesmo conteúdo também entravam; e o botão "Atualizar da pasta" e a leitura automática (a cada 30 min) podiam rodar juntos e gravar o mesmo arquivo duas vezes.
**Correção:** conferência no cliente inteiro pelo ID do Drive e pelo md5 (`clienteJaTem`, `documentosDuplicadosMysql.ts`); cópias da própria pasta pulam (`sincronizarPasta`); uma leitura de pasta por cliente de cada vez; os repetidos que já existiam são marcados em `documents.duplicado_de` (migration 176) a cada leitura da pasta e saem da tela, do kit, da Mesa e das leituras. Nada foi apagado.
**Se acontecer de novo:** conferir no banco `SELECT id, case_id, name, file_url, drive_md5, duplicado_de FROM documents WHERE client_id = ? ORDER BY drive_md5, id`. Repetido sem marca: rode "Atualizar da pasta" no caso (a marca é feita ao fim da leitura). Arquivo que não é repetido e foi marcado: `UPDATE documents SET duplicado_de = NULL WHERE id = ?` (o md5 do Drive é o mesmo só para conteúdo idêntico, byte a byte).

## Incidente: extrato de empréstimos nunca era lido (Gemini sem cota) (30/10/2026)

**Sintoma:** o extrato de empréstimos completo do Valmirio (caso #110) continuava sem texto depois de "Ler os contratos" e de gerar a peça; o contrato do Itaú vinha sem número e o cálculo, zerado. Nenhum erro na tela.
**Causa raiz:** `extractCaseDocuments` e `importDriveFolder` (`peticaoBuilder.ts`) liam os anexos do Drive só pelo Gemini gratuito (`aiExtractFromFile`, 20 leituras por dia). Com a cota esgotada, a leitura falhava calada e o documento ficava sem texto. A leitura com reserva (`aiLerArquivo`: Gemini e depois OpenAI com visão) já existia e leu o mesmo PDF sem problema.
**Correção:** as duas leituras passaram a usar `aiLerArquivo`. O teste `tests/leituraDriveComReserva.test.mjs` barra a volta da chamada só pelo Gemini nesse arquivo.
**Se acontecer de novo:** documento do Drive com `content` NULL depois de uma leitura = a IA recusou. Teste a leitura isolada do arquivo (`downloadDriveFile` + `aiLerArquivo`) para ver a mensagem. "You exceeded your current quota" é o Gemini; "no credits remaining" é a OpenAI sem crédito (recarregar em platform.openai.com → Billing).

## Incidente: a barra de progresso da Mesa não apareceu depois da publicação (30/10/2026)

**Sintoma:** depois do deploy da barra de progresso, a Jessica pediu nova versão e viu o aviso antigo ("A equipe está montando a nova versão. Você será avisada no sino."), sem barra e com o botão destravado.
**Causa raiz:** o `?v=<deploy>` que obriga o navegador a baixar a tela nova só era colocado em `app.js`, `whatsapp.js`, `portal-parceiro.js` e `styles.css` (lista fixa em `src/app.ts`). As telas criadas depois (`mesa.js`, `loteCliente.js`, `escritorio.js`, `leis.js`, `visaoCliente.js`) ficavam de fora e o navegador podia continuar com a versão antiga.
**Correção:** `src/utils/versionarIndexHtml.ts` versiona todo script da raiz de `public/` (fora `/vendor/` e `/socket.io/`). O teste `tests/versionarIndexHtml.test.mjs` lê o `index.html` real e falha se algum script próprio ficar sem versão, então uma tela nova nunca mais fica de fora.
**Se acontecer de novo:** `curl -s https://crm.advogadaleticiabarros.com.br/ | grep '.js'` deve mostrar `?v=` em todos os scripts próprios. Na hora, Ctrl+Shift+R resolve para quem está com a tela antiga.

## Incidente: pediu uma nova versão da peça e ela nunca chegou (30/10/2026)

**Sintoma:** a Jessica pediu "nova versão" da petição e ela não chegou: nenhuma versão nova, nenhum aviso no sino.
**Causa raiz:** a geração roda em segundo plano dentro do processo do CRM. Em 30/10 houve quatro publicações em 35 minutos (20:35, 20:48, 20:58 e 21:07 UTC); cada uma reinicia o PM2 `crm-juridico` (`pm2 describe` mostrou o processo criado às 21:10:29). A geração em andamento morreu junto, sem salvar nada e sem avisar. Não foi possível confirmar no banco o horário do pedido (consulta à produção bloqueada pela permissão da sessão); a causa foi confirmada pelos reinícios e pelo código.
**Correção:** cada geração fica registrada em `geracoes_peca_pendentes` (migration 174) até terminar. 20 s depois de o CRM iniciar, `geracaoPeca.retomar()` gera de novo o que ficou pela metade e o sino avisa "Retomada depois de uma atualização do sistema". Se a mesma geração já caiu 2 vezes, não volta mais e o sino pede para gerar de novo. Na tela, a barra mostra "Retomando depois de uma atualização do sistema" no intervalo. Código: `src/services/geracaoPeca.ts`, `geracaoPecaMysql.ts`; testes em `tests/geracaoPeca.test.mjs`.
**Se acontecer de novo:** `SELECT * FROM geracoes_peca_pendentes;` mostra o que está pendente; o log do PM2 mostra "📝 N geração(ões) de peça retomada(s)". O pedido feito antes desta correção não foi registrado e não é retomado: é só pedir de novo.

## Incidente: "Ler a pasta" do Drive travava em "Lendo…" e não trazia documento nenhum

**Sintoma (30/10/2026, caso do Valmirio, caso 115):** na Mesa do caso, aba Documentos, "Ler a pasta" ficava em "Lendo…" e o caso continuava com "Documentos do caso · 0", embora a pasta do Drive tivesse arquivos novos. O log do nginx mostrou `upstream timed out ... POST /api/cases/115/analisar-documentos`.

**Causas (eram quatro):**
1. **Tempo:** a rota baixava e lia cada arquivo com IA e ainda gerava a análise antes de responder. Passava dos 60 s do nginx.
2. **Erro escondido:** `listDriveFolderFiles` devolvia lista vazia em qualquer falha do Google (pasta não compartilhada, permissão faltando, conexão expirada). A tela não tinha como saber.
3. **Duas pastas e duas contas:** ao confirmar o caso vindo do e-mail, os anexos iam para "CRM Jurídico - Anexos → Cliente → Caso" (conta do Gmail da parceria), mas o card recebia **outra** pasta, criada vazia por `createProductionFolder` com a conta Google da agenda de quem confirmou. A conta que lê (Gmail da parceria) nem sempre enxerga essa pasta.
4. **Subpastas ignoradas** e **nada lia a pasta sozinho**: só o botão.

**Correção (30/10/2026):**
- `src/services/pastaDrive.ts`: lê a pasta com as subpastas, traz só o que é novo e traduz a falha do Google em mensagem ("compartilhe a pasta com a conta Google do CRM (e-mail)", "reconecte o Google em Parcerias → Gmail da parceria"). Testes: `tests/pastaDrive.test.mjs`.
- `POST /api/cases/:id/analisar-documentos` roda em segundo plano e avisa no sino ("Pasta do Drive lida" ou "Não consegui ler a pasta do Drive", com o motivo). O botão virou "Atualizar da pasta".
- Cron `producao:pastas-drive` (a cada 30 min, 7h–21h): casos em produção antes do protocolo, com pasta, recebem os arquivos novos sozinhos.
- Confirmação do e-mail: o card recebe a **mesma** pasta dos anexos (`getOrCreateCaseFolderUrl`), da conta que lê.

**Como reconhecer de novo:** aviso no sino "Não consegui ler a pasta do Drive". Se disser "não está compartilhada", abra a pasta no Drive e compartilhe (leitor) com o e-mail citado. Casos antigos com a pasta de outra conta (como o do Valmirio) precisam desse compartilhamento uma vez. Erros do cron ficam no log como `[pasta-drive] caso N ...`.

---

## Incidente: senha do Meu INSS em texto aberto na observação do card

**Sintoma:** em 30/10/2026, a observação de um card da produção (caso de parceria) tinha a senha do Meu INSS do cliente em claro, colada junto com o e-mail do parceiro ("DADOS DE ACESSO AO INSS / Senha Meu INSS: ...").

**Por que é grave:** a regra é a senha ficar só em `client_credentials`. A observação do card aparece no quadro e no menu do card, e entra nas "anotações da produção" que a Dra. Helena manda para a IA na esteira da peça.

**Correção (30/10/2026):**
- `retirarSenhaInss` (`src/services/senhaInssCliente.ts`) acha "senha (do) (meu) INSS: X", devolve a senha e troca no texto por "[guardada na ficha do cliente]" em todas as vezes que ela aparece (a 1ª versão trocava só a primeira, e o card real tinha a senha no topo e no corpo do e-mail: corrigido no mesmo dia);
- ao salvar a observação (`PATCH /api/cases/:id/production-meta`), a senha vai para o cofre do cliente e sai do texto;
- no início do CRM, `guardarSenhasDosCards` faz o mesmo com a observação e a descrição dos cards que já existiam. Se o cofre já tem **outra** senha, não mexe e escreve no log "Senha do Meu INSS no card difere da guardada na ficha (casos N): conferir".

**Como reconhecer de novo:** a palavra "senha" em observação, descrição, relato ou nota de produção. Outros formatos (ex.: "senha gov.br") não são pegos pela regra: mova à mão para a ficha do cliente (botão da senha do Meu INSS).

---

## Incidente: demanda dativa com mãe e filho menor dava erro 500

**Sintoma:** em 26/10/2026, ao cadastrar uma demanda dativa com o assistido "NOME DA MÃE e B. F. S. C." (mãe e menor só com as iniciais), o sistema respondeu com erro e o Dr. Bento registrou: `"…" junta mais de uma pessoa — cadastre cada uma separadamente` em `POST /api/dative/cases`. A demanda não era salva.

**Causa raiz:** a rota passava o nome inteiro do assistido para `encontrarOuCriarCliente` (regra "uma pessoa, uma ficha"). Essa regra recusa nomes que juntam pessoas com um erro comum, e o erro virava 500.

**Regra (confirmada pela Dra. em 26/10):** só iniciais significa menor em processo com segredo de justiça, e o nome vem sempre como **representante + iniciais do(s) assistido(s)**.

**Correção (26/10/2026), em `src/services/fichaUnica.ts`:**
- **Dativo** (`titularDoNome`): a ficha é do representante. As iniciais ficam só no campo "assistido" e entra na linha do tempo a nota "Segredo de justiça…". Só iniciais: aviso 400 pedindo o representante.
- **Captura do DJEN** (`representanteDoNome`): cria a ficha do representante quando há exatamente um nome completo; dois adultos juntos continuam sem ficha.
- **Iniciais nunca abrem ficha** (`encontrarOuCriarCliente` recusa) e **nunca identificam ninguém**: duas "B. F. S. C." não são a mesma pessoa (`escolherFichaExistente`). Antes, a captura do DJEN criava ficha com o nome em iniciais, e menores diferentes com as mesmas iniciais cairiam na mesma ficha.

**Como reconhecer de novo:** a mensagem "junta mais de uma pessoa" em outra rota (parceria, atendimento, lead, contrato), onde a recusa continua de propósito. Se o caso for representante + iniciais, use `titularDoNome` antes de criar a ficha. Fichas antigas com nome só em iniciais devem ser revistas e ligadas ao representante.

---

## Incidente: "Recado ao cliente" da produção não salvava

**Sintoma:** no painel de produção do caso, o recado ao cliente (portal) dava erro ou não aparecia no portal.

**Causa raiz:** a tela enviava `client_message` para `PATCH /api/cases/:id/production-meta`, mas a rota só gravava etiquetas, responsável, Drive e observação. Sem nenhum desses campos, respondia "Nada para atualizar".

**Correção (22/10/2026):** a rota grava `client_message` (vazio apaga). O recado agora fica na Mesa do caso, coluna da direita, e salva ao sair do campo.

**Como reconhecer de novo:** campo que "salva" na tela mas some ao reabrir. Confira se a rota do PATCH trata aquele campo.

---

## Incidente: petição inicial saía sem contexto, mesmo com as ferramentas no sistema

**Sintoma (21/10/2026):** a Jessica: "por que minhas peças saem sem contexto mesmo com todas as ferramentas" (OpenAI, cofre de peças no Obsidian, acervo de leis, equipe de agentes).

**Causa raiz** (montagem antiga do prompt em `peticaoBuilder.ts`):
1. **Busca de modelos com `LIMIT 40`** (`findPecaModelo`): com 128 peças trabalhistas, 88 nunca eram consideradas. Afetava também as minutas do Enzo.
2. **Teses das fichas chegavam vazias:** as fichas escrevem `teses:` em lista de várias linhas e o importador (`scripts/import-pecas-obsidian.mjs`) só lia `chave: valor` numa linha.
3. **Fontes ignoradas:** conversa do WhatsApp, PDFs e fotos mandados pelo WhatsApp, arquivos guardados no CRM (só os do Drive eram lidos), parte contrária, anotações da produção e o guia "Como escolher" do cofre. Documentos cortados em 4.000 caracteres (24.000 no total).
4. Nenhum cálculo: a IA estimava valores ou deixava sem.
5. Redação com esforço de raciocínio baixo.

**Correção (22/10/2026):** esteira da petição inicial (ver `docs/manual/06-documentos.md` → "Esteira da petição inicial"): leitura integral pela Dra. Helena, cálculos em código, escolha pelo guia, peça conjunta, raciocínio alto e "Dossiê da peça". Busca de modelos sem limite (o texto só é carregado da peça escolhida). Importador lê listas de várias linhas.

**Como reconhecer de novo:** abra o "Dossiê da peça" do caso.
- "Fontes lidas" com poucos itens ou muita coisa em "Não foi possível ler": a leitura de arquivos falhou (Gemini sem cota e OpenAI fora); veja `documento_leituras` (chaves `texto:doc:N` e `texto:media:N`).
- "Modelos do cofre: nenhum encontrado": `peca_modelos` vazio para a área ou o Cérebro sem o cofre importado (Configurações → importar modelos; rotina `cerebro:indexar`).
- "Conferência da peça" com ✗: o redator não usou o valor calculado; gere nova versão ou corrija à mão.

**Pendente:** reimportar o cofre para preencher as teses em `peca_modelos` (a esteira já lê as teses direto do Cérebro).

---

## Incidente: agente mandou lista de documentos errada ao cliente, sem consentimento

**Sintoma (19/10/2026):** ao ativar os agentes do contrato da Sandra, a Dra. Camila mandou sozinha a lista de documentos de reclamante trabalhista (CTPS, FGTS, holerite…):
- à **Sandra**, cuja proposta era "Conciliação e Execução" (ela está sendo processada);
- à **Rozimaria** ("Limbo previdenciário") e à **Mailza**, com contratos de 07/10, que já tinham mandado documentos.

A Jessica: "Não envie mais nenhuma mensagem sem consentimento. Principalmente sem contexto."

**Causa raiz:**
1. Os agentes mandavam mensagem ao cliente direto, sem aprovação.
2. A lista de documentos olhava só a área do contrato ("trabalhista"), não o tipo da causa: não distinguia quem processa de quem é processado.
3. A regra nova foi rodada à mão em produção e valeu para contratos antigos.

**Correção:**
- **Nenhum agente envia a cliente.** Pedido e cobrança de documentos, lembrete de assinatura, pedido de dados e pedido de reenvio viram rascunho com **contexto** ("por que esta mensagem") em Escritório virtual → **Mensagens para aprovar**. O teste `tests/semEnvioSemConsentimento.test.mjs` barra no CI qualquer envio direto novo.
- **Lista de documentos pelo tipo da causa:** defesa, execução e conciliação recebem outra lista (a notificação ou citação recebida e os documentos do que estão cobrando); limbo previdenciário pede a alta do INSS, o ASO e a recusa da empresa.
- As coletas da Mailza e da Rozimaria foram encerradas na hora. A da Sandra não gera mais cobrança automática: vira rascunho.

**Prevenção para quem mexer no código:** antes de rodar um agente à mão em produção, simule e mostre quem seria atingido. Envio a cliente só com o "sim" de uma pessoa.

**Complemento (20/10/2026):** as automações antigas a cliente também passaram para a fila: acompanhamento de 48 horas e 5 dias, expiração e recusa de proposta, newsletter, aceite com PIX e aviso do e-book. A trava do CI agora vigia esses arquivos e o `sendMenu`. A mensagem aprovada sai com os botões ou o PIX originais (`envioAprovado.ts`). Ver `docs/manual/03-whatsapp.md` → "Auto-envios para o cliente/lead".

---

## Incidente: tela do WhatsApp dava erro depois de sair dela

**Sintoma (achado pelo rastreador de erros, 19/10/2026):** "Cannot read properties of null (reading 'scrollTop')" e "(reading 'classList')", em `whatsapp.js` (`renderLista` e `abrirChat`). Aparecia nas telas Financeiro, Dashboard e Prazos, no computador e no iPhone.

**Causa raiz:** a atualização da lista de conversas (a cada 20 s e a cada aviso em tempo real) continuava ligada depois que a pessoa saía do WhatsApp para outra tela. Ela tentava redesenhar `#wal`, que não existe mais.

**Correção:** `atualizar()` confere se a lista do WhatsApp ainda está na tela; se não estiver, desliga o polling (`chatTimer`) e o tempo real (`waOnUpdate`) e para.

---

## Incidente: contrato fechado e nenhum agente agia; lembretes de assinatura nunca saíam

**Sintoma (19/10/2026):** a Sandra aceitou a proposta nº 20 às 9h07. O contrato nº 12 foi criado, mas nem a Dra. foi avisada nem a cliente recebeu o pedido de documentos.

**Causas:**
1. **Dr. Felipe** avisava a Dra. só depois de 1 dia com o contrato "em produção".
2. **Dra. Camila** só pedia os documentos depois da assinatura, quando o caso é criado.
3. **Lembretes de assinatura nunca saíam:** ao mandar o link, o CRM grava o contrato como `enviado_assinatura`, mas o Dr. Felipe só olhava `finalizado`. O contador "esperando assinatura" também contava errado.
4. **O aceite não ligava o lead à ficha nova** (`leads.client_id` vazio): RG, estado civil e profissão do atendimento ficavam de fora da ficha.

**Correção:**
- **Aviso na hora:** "🤝 Contrato fechado" (marco `revisao_d0`), só para contrato criado há até 2 dias; de novo em D+1.
- **Status certo:** o Dr. Felipe olha `enviado_assinatura` (e `finalizado`).
- **Coleta desde o aceite:** começa ligada ao contrato e ganha o caso quando ele nasce (migration 164: `coletas_documentos.case_id` opcional + `contract_id`). Vale só para contrato de até 3 dias. A Dra. Helena analisa quando o caso existir.
- **Lead ligado à ficha:** o aceite liga o lead; a migration 164 ligou os antigos.

**Efeito colateral da 1ª rodada (19/10, 9h46):**
- **Pedido de documentos atrasado:** a regra começou valendo para contratos de 30 dias. Mailza e Rozimaria (contratos de 07/10, que já tinham mandado arquivos) receberam o pedido de documentos. As coletas delas foram encerradas na hora (`concluido_em`) para não receberem as cobranças de D+2, D+5 e D+10, e a janela passou a ser de 3 dias.
- **Avisos de assinatura atrasada:** a Dra. recebeu, de uma vez, os avisos de 7 dias sem assinatura de Maryani, Rozimaria e Mailza, que antes nunca tinham saído.

---

## Incidente: os dados que o lead manda não entravam na ficha

**Sintoma:** o lead ou o cliente mandava CPF, endereço e fotos de documentos pelo WhatsApp, e a equipe sempre tinha que preencher a ficha à mão. Em 16/10/2026, dos leads dos últimos 60 dias, 5 estavam sem CPF e 4 deles tinham o CPF escrito na conversa. Entre os clientes do período, 36 de 73 estavam sem CPF.

**Causa raiz (duas):**
1. A leitura de fotos e PDFs (`lerDadosDosDocumentos`) só lia pelo Gemini, que estava sem cota. O botão falhava calado e nenhuma rotina a chamava.
2. A leitura do texto (`detectarDadosParaProposta`, no webhook) só rodava para lead na etapa "documentação pendente", lia **uma mensagem por vez** e só gravava se essa mesma mensagem tivesse **nome e CPF juntos**. Disparou 0 vezes em 60 dias.

**Correção:** ficha automática (`fichaAutomatica.ts` e `fichaServico.ts`; ver [02-leads](02-leads.md)). Lê a conversa inteira e os arquivos do cliente, para lead e cliente, a cada mensagem e de meia em meia hora. Só preenche o vazio; o resto vira pendência para a Dra. Camila.

**Cuidado descoberto na simulação com dados reais:** a primeira versão lia também os arquivos enviados **pelo escritório** (contrato, procuração) e aceitava o nome da Dra. citado pelo cliente. Ela teria gravado o nome da Dra. e um endereço que não era do cliente. Antes de qualquer gravação em produção, entrou a regra que descarta os dados do escritório.

**Como conferir se está funcionando:** Escritório virtual → Dra. Camila, onde aparecem "fichas completadas hoje", "dados para conferir" e o histórico. A rotina `ficha:completar` fica em `job_runs`. Para testar um contato sem gravar: `completarFicha(telefone, { simular: true })`.

---

## Incidente: editar audiência pela ficha da demanda dativa não salvava

**Sintoma:** na ficha de uma demanda dativa, clicar numa audiência para editar abria o formulário errado e, ao salvar, dava erro: o CRM tentava gravar em `/api/dative/hearings/undefined`. Pela lista geral de audiências funcionava.

**Causa raiz:** `public/app.js` tinha **duas funções com o mesmo nome**, `dativeHearingEditForm`, com os parâmetros em ordem trocada: `(h, onSave)` e `(onSave, h)`. No navegador vale a última. A chamada da ficha da demanda usava a ordem da primeira e passava os dados trocados.

**Como foi achado (16/10/2026):** pelo lint (regra `no-redeclare`), no primeiro dia do portão de qualidade.

**Correção:** ficou uma função só, a mais completa (`onSave, h`), e a chamada da ficha foi acertada. O lint no CI impede uma nova função duplicada.

---

## Incidente: `npm run migrate` falhava num banco novo (migration 127)

**Sintoma:** ao montar o banco do zero (CI de 16/10/2026), o `npm run migrate` parava na `127_card_statement_import.sql` com "error in your SQL syntax near 'positivo = compra".

**Causa raiz:** havia **dois executores de migrations**. O do boot (`src/config/migrations.ts`) divide os comandos respeitando aspas e comentários. O do `npm run migrate` (`src/scripts/migrate.ts`) era uma cópia antiga que cortava em todo `;`, inclusive o `;` dentro do texto de um COMMENT. Em produção não aparecia porque o boot aplicava a migration primeiro.

**Risco que existia:** recriar o banco do zero (ex.: desastre, servidor novo) pararia na 127.

**Correção:** o `npm run migrate` agora chama o mesmo `runMigrations` do boot. O teste em `tests/migrations.test.mjs` trava a regressão, e o CI monta o banco do zero a cada push.

---

## Incidente: testes de integração travavam o CI

**Sintoma:** com banco no CI, o `npm test` ficava parado para sempre logo depois dos testes de agenda pessoal.

**Causa raiz:** os testes que usam o banco abrem a conexão (pool do MySQL) e não fecham. O processo do arquivo de teste nunca termina.

**Correção:** `npm test` roda com `--test-force-exit` (termina ao fim dos testes mesmo com conexão aberta) e `--test-timeout=120000` (nenhum teste passa de 2 minutos).

**Junto:** dois testes da fatura do cartão nunca tinham rodado (sem banco, eram pulados) e estavam errados desde 01/09. O nome do arquivo de teste não tinha a data de vencimento, e o mês caía no atual. Foram corrigidos; o código estava certo.

---

## Incidente: disco do servidor cheio

**Sintoma (16/10/2026):** o disco da VPS estava em 81% (19 GB livres de 96 GB), sem nenhum aviso. Sem espaço, o backup e o banco param.

**Causa raiz:** 55 GB de cache de build do Docker do Orbit. Cada atualização do Orbit guarda as etapas da montagem para a próxima ficar mais rápida, mas o Docker nunca apaga as antigas (eram 110 registros). Não é conteúdo nem dado: o Orbit em uso, o banco dele e o CRM ficam fora disso.

**Como confirmar:** `df -h /` e `docker system df`. A linha "Build Cache" mostra o tamanho e quanto é "RECLAIMABLE" (pode sair).

**Correção:** `docker builder prune -f`, que apaga só o cache sem uso. Em 16/10 o disco foi de 81% para 27%. Efeito colateral: a próxima atualização do Orbit demora alguns minutos a mais.

**Cuidado:** os `.tar` em `/tmp` (capas, reels, vídeos `pxv*`, `subir*`) são **conteúdo do Orbit** copiado para o servidor, não pacotes de atualização. Não apague sem confirmar com a Jessica (somavam 1,8 GB em 16/10).

**Prevenção:**
- **Faxina semanal** no crontab do root: `0 4 * * 0 docker builder prune -f --filter until=168h`, que mantém só a última semana. Log em `/var/log/docker-builder-prune.log`.
- **Alarme de disco** no CRM: rotina `manutencao:disco`, todo dia às 8h05 (`discoServidor.ts`). Avisa no sino e no WhatsApp a partir de 85% e marca como urgente a partir de 92%.

### Segunda vez (30/10/2026): backup morrendo por falta de memória

**Sintoma:** alarme de disco em 89% (10 GB livres). `/tmp` com 21 GB: 23 arquivos `crm-backup-*.sql` de ~925 MB cada, **em claro**. Cache do Docker de volta a 44 GB.

**Causa raiz:** o banco cresceu (dump de 925 MB). O backup lia o dump inteiro, comprimia, cifrava e conferia **na memória**, e o processo do CRM chegava a 4,2 GB. A VPS tem 8 GB e nenhum swap, então o sistema operacional matava o CRM no meio da cópia (`Out of memory: Killed process ... node /home/crmapp/app/dist/index.js`, 9 vezes entre 29 e 30/10). Com o processo morto, o `finally` que apaga o .sql temporário nunca rodava, e a recuperação automática tentava de novo a cada 45 min, deixando mais um arquivo. Efeitos: **nenhum backup novo desde 28/10 22h** e o CRM caindo por cerca de 1 minuto a cada tentativa.

**Como confirmar:** `journalctl -k | grep "Killed process"` mostra o node do crmapp e `ls /tmp/crm-backup-*.sql` mostra as sobras. A pasta `~crmapp/backups-crm` fica sem arquivo novo.

**Correção (código):** o backup agora trabalha em fluxo (`cifrarArquivoEmFluxo` e `abrirBackupEmFluxo` em `src/utils/crypto.ts`). O dump é comprimido e cifrado direto num arquivo `.parcial-…` em `~/backups-crm`. Esse arquivo é conferido lendo do disco, depois renomeado para backup local, e o MEGA o envia lendo do disco. O formato do arquivo é o mesmo, então os backups antigos e a restauração continuam valendo. No teste de carga com um dump de 904 MB, o pico de memória foi de 187 MB. No começo de cada backup, `limparSobrasDeTentativas` apaga .sql órfãos do `/tmp` e parciais velhos.

**Correção (servidor):** apagar as sobras (`rm /tmp/crm-backup-*.sql`, sem backup em andamento) e `docker builder prune -f`.

**Ponto de atenção:** a faxina semanal com `--filter until=168h` não segurou o cache do Docker, que voltou a 44 GB em duas semanas. Considerar a faxina sem filtro ou com limite de tamanho.

**Ainda carrega tudo na memória:** a prova mensal de restauração (`restoreService.ts`) baixa o arquivo do MEGA com `downloadBuffer` e decifra na memória (cerca de 1 GB hoje). Vale passar para fluxo também, com `abrirBackupEmFluxo`.

---

## Incidente: Laya "online" no PM2, mas sem responder

**Sintoma (16/10/2026):** `pm2 ls` do crmapp mostra `laya` online, mas `pm2 pid laya` vem vazio, os logs estão vazios e `curl http://127.0.0.1:8765/` não conecta. No Escritório virtual a Laya aparece desligada.

**Causa raiz:** o serviço foi iniciado com `sudo -u crmapp pm2 start …` a partir de `/root`. O PM2 grava a pasta de onde foi chamado como pasta de trabalho, e o crmapp não tem permissão em `/root`. O processo nunca chega a nascer.

**Como confirmar:** `sudo -u crmapp -H bash -lc "pm2 describe laya" | grep "exec cwd"` mostra `/root`.

**Correção:** apagar e iniciar de novo a partir da pasta do crmapp: `sudo -u crmapp -H bash -lc "cd ~ && pm2 delete laya; pm2 start /opt/laya/bin/laya-serve --name laya --interpreter none --cwd /home/crmapp …"` (com as variáveis `LAYA_*` do script) e depois `pm2 save`. Na primeira vez ela baixa o modelo (cerca de 650 MB) e responde em cerca de 1 minuto.

**Prevenção:** o `scripts/instalar-laya-vps.sh` já entra em `~` e passa `--cwd /home/crmapp`.

---

## Incidente: mensagem automática chegando duas vezes

**Sintoma:** o mesmo aviso (briefing de fechamento, lembrete, notificação) chega duplicado no WhatsApp/e-mail, no mesmo dia.

**Causa raiz (caso real, 03/09/2026):** dois servidores rodando o sistema ao mesmo tempo, cada um com seu próprio banco de dados e seus próprios robôs — o Railway (antigo) continuou de pé mesmo depois da migração pra VPS, sem receber atualizações de código, mas com os robôs internos ainda ativos e mandando mensagem em paralelo.

**Como confirmar:** `railway status` (CLI já autenticado) — se aparecer um serviço "Online" que você não reconhece como produção atual, é esse o caso. Confirme qual servidor é o de verdade checando pra onde o domínio aponta: `curl -sI https://crm.advogadaleticiabarros.com.br` e veja o IP/host que responde.

**Correção:** `railway down --service web` pra parar a instância antiga (reversível — não apaga nada, só derruba o processo). Depois disso, é seguro considerar excluir o projeto de vez.

**Prevenção:** nunca deixar um ambiente antigo "de lado" depois de migrar — ou desliga de vez, ou exclui. "Vou deixar aí sem mexer" é como isso aconteceu.

---

## Incidente: mudança pusheda no GitHub não aparece em produção

**Sintoma:** código commitado e enviado pro GitHub, mas o comportamento no site continua o antigo.

**Causa raiz nº1 (mais comum):** o deploy automático (GitHub Actions → SSH → build → `pm2 restart`) leva de **2 a 5 minutos** — checar logo depois do push e não ver a mudança ainda não é sinal de problema.

**Como confirmar:** `gh run list --workflow=deploy.yml --limit 3` — se o run mais recente pro seu commit está "in_progress", só esperar. Se está "success", o deploy já rodou — recarregue a página (Ctrl+Shift+R pra ignorar cache).

**Causa raiz nº2 (real, 03/09/2026):** instabilidade de rede passageira entre o GitHub e a VPS, na porta 22 (SSH) — o workflow tentava 2 vezes e as duas falhavam com `dial tcp ...:22: i/o timeout`, dentro da mesma janela de minutos.

**Como confirmar:** `gh run view <run-id> --log-failed` no run que falhou — procure por "dial tcp" no log.

**Correção:** já resolvido de forma permanente em 04/09/2026 — o workflow (`​.github/workflows/deploy.yml`) agora tenta **3 vezes** antes de desistir. Se mesmo assim falhar 3x seguidas, é queda de verdade — nesse caso, faça manualmente:
```
ssh root@179.199.128.68
cd /home/crmapp/app
git fetch origin main && git reset --hard origin/main
npm install --include=dev && npm run build && npm run migrate
pm2 restart crm-juridico && pm2 save
```

**Causa raiz nº3 (histórica, antes de 21/08/2026):** o projeto rodava no Railway, cujo trial expirou e bloqueou novos deploys silenciosamente — o site continuou no ar com a última versão de duas semanas antes, sem nenhum aviso. **Não se aplica mais** — produção é a VPS desde então (ver [Onde tudo roda](13-infraestrutura.md)), mas fica registrado porque foi o pior caso: ninguém percebeu por semanas.

**Prevenção:** depois de um push importante, sempre checar `gh run list --workflow=deploy.yml --limit 1` antes de considerar "no ar" — nunca assumir silenciosamente.

---

## Incidente: demanda dativa (ou processo) duplicado

**Sintoma:** o mesmo processo/assistido aparece duas vezes — uma vez cadastrada manualmente, outra com origem "auto_djen".

**Causa raiz (caso real, corrigido 03/09/2026):** a comparação de número de processo pra evitar duplicata era exata (`=`), mas o cadastro manual guarda o número formatado (`0000000-00.0000.8.08.0000`) enquanto o DJEN manda só os dígitos — a comparação nunca batia, e a proteção contra duplicata falhava silenciosamente.

**Como confirmar:** já corrigido na raiz (`src/services/monitoringService.ts`, comparação agora ignora pontuação) — uma duplicata nova só aconteceria por um bug diferente. Se acontecer, comparar os dois `process_number` das linhas duplicadas.

**Correção manual se acontecer de novo:** identifique qual é a automática pelo campo `origem` (`manual` × `auto_djen`), confira que não tem audiência/pagamento/documento vinculado à automática, e apague-a (`DELETE FROM dative_cases WHERE id = ?` ou pela tela).

---

## Incidente: aviso de WhatsApp de processo chegando repetido

**Sintoma:** o mesmo "Sentença publicada"/"Acórdão publicado" chega mais de uma vez pro mesmo processo.

**Causa raiz (corrigido 03/09/2026):** o aviso disparava a cada movimentação nova que batesse no gatilho, sem checar se aquele processo já tinha avisado antes — se o mesmo evento chegava por DataJud E DJEN como movimentações tecnicamente distintas, ou era republicado pelo tribunal, cada uma gerava um novo envio.

**Correção:** tabela `marco_processual_avisos` (processo + tipo de marco, chave única) — antes de mandar, o sistema tenta inserir uma marca; se já existe, não manda de novo. Ver [Processos e prazos](04-processos.md).

## Incidente: aviso de "movimentação por e-mail" sem nome do cliente

**Sintoma:** WhatsApp "📧 Movimentação encontrada por e-mail (não veio pelo DJEN)" só mostra número do processo e um trecho — mesmo quando o processo já tem cliente vinculado no CRM (confirmado em produção 04/09/2026: 3 processos reportados, os 3 já tinham cliente cadastrado).

**Causa raiz (corrigido 04/09/2026):** a correção de nome de cliente feita em 03/09/2026 (ver incidente de marco processual acima) só cobriu o fluxo do DJEN (`monitoringService.ts`) — o fluxo separado de e-mail (`courtEmailMonitorService.ts`, "Plano B" quando a movimentação não vem pelo DJEN) tem sua própria montagem de mensagem, que nunca buscava o nome do cliente, mesmo já tendo `client_id` disponível.

**Correção:** `courtEmailMonitorService.ts` agora busca `clients.name` pelo `client_id` do processo antes de montar a mensagem, mesmo padrão do DJEN — mostra "Cliente: X" quando vinculado, ou avisa explicitamente que o processo ainda não tem cliente, nunca fica mudo.

**Se acontecer de novo (fluxo de aviso novo):** use `buscarNomeCliente(clientId)`, exportado de `monitoringService.ts` (extraído em 04/09/2026 depois da 2ª vez que essa mesma lógica foi copiada) — nunca reescreva a consulta na mão de novo.

---

## Incidente: texto de movimentação bagunçado (HTML, entidades soltas)

**Sintoma:** movimentação aparece com `&aacute;`, `&ordm;` no lugar de acentos, ou até tags `<table><tr><td>` inteiras no texto.

**Causa raiz (corrigido 03/09/2026):** o DJEN e e-mails de monitoramento às vezes mandam o texto como HTML bruto, e a limpeza antiga só colapsava espaços — não decodificava entidade nem removia tag.

**Correção:** `src/services/textCleanup.ts` (`limparTextoJudicial`) aplicado na entrada. Movimentações antigas já sujas foram corrigidas uma vez por `src/scripts/backfillLimparMovimentacoes.ts` (324 linhas corrigidas em 03/09/2026) — não precisa rodar de novo a menos que apareça sujeira nova (nesse caso, é sinal de que uma fonte nova de dado não está passando pela limpeza).

---

## Incidente: campo de valor em R$ rejeita centavos ("insira um valor válido")

**Sintoma:** ao digitar um valor com centavos (ex.: `595.19`) num campo de "Valor (R$)", o navegador recusa com a mensagem "Insira um valor válido. Os dois valores válidos mais próximos são 595 e 596" — só aceita número redondo.

**Causa raiz (corrigido 04/09/2026):** o helper compartilhado de formulário (`field()`, em `public/app.js`) gerava `<input type="number">` sem o atributo `step` — o padrão do HTML pra esse atributo é `1`, ou seja, só inteiro. Afetava todo campo de dinheiro construído com esse helper (financeiro, propostas, acordos, dativo, parcerias — qualquer "Valor (R$)" do sistema).

**Correção:** `field()` agora detecta campo de dinheiro pelo próprio texto do label (contém "R$" ou a palavra "Valor") e aplica `step="0.01"` automaticamente — sem precisar listar campo por campo, e sem afetar campos de contagem (nº de parcelas, meses, %, dias), que continuam aceitando só inteiro como antes.

**Se acontecer de novo (campo novo, fora do padrão):** confira se o campo usa `field(label, name, { type: 'number' })` — se sim, o label precisa conter "R$" ou "Valor" pra ganhar `step="0.01"` sozinho; senão, passe `step: '0.01'` explicitamente na chamada.

## Incidente: dropdown de multi-seleção não fecha ao clicar fora

**Sintoma:** o painel do filtro de "Pagador" (Correspondente) abre e fica preso aberto — clicar em qualquer outro lugar da tela não fecha.

**Causa raiz (corrigido 04/09/2026):** o listener de "clique fora" do componente (`multiSelectDropdown()`, `public/app.js`) estava registrado na fase de **bubble** (`document.addEventListener('click', fn)`). Várias telas do sistema chamam `event.stopPropagation()` no próprio clique (ex.: botões de ação em linha de tabela) — isso impede o evento de sequer chegar em `document` na fase de bubble, então o listener nunca era notificado quando o clique acontecia num desses lugares.

**Correção:** listener movido pra fase de **captura** (`addEventListener('click', fn, true)`) — captura roda de fora pra dentro, ANTES de qualquer `stopPropagation()` de um elemento descendente, então sempre é notificado. Também passou a se auto-remover quando o widget sai do DOM (evita acumular listener morto a cada re-render da tela).

**Se acontecer de novo (outro componente com "fechar ao clicar fora"):** sempre registrar esse tipo de listener em fase de captura (terceiro argumento `true`) neste projeto — nunca em bubble, por causa do padrão de `stopPropagation()` já espalhado em várias telas.

## Incidente: dropdown de multi-seleção (Pagador) continua preso aberto mesmo depois do fix acima

**Sintoma:** mesma tela (filtro de "Pagador" no Correspondente) reportada de novo continuando aberta sem fechar — depois de já ter sido corrigida em 04/09/2026 (listener de clique fora, ver incidente acima). Reportado 22/09/2026.

**Causa raiz:** bug diferente do anterior, puramente CSS — `.msel-panel { ...; display: flex; }` (`public/styles.css`) não tinha nenhuma regra pro estado `[hidden]`. Uma declaração de `display` de uma classe de autor **sempre vence** o `display: none` nativo do navegador pro atributo `hidden`, não importa a especificidade — é assim que a cascata do CSS prioriza origem antes de especificidade (estilo de autor > estilo padrão do navegador). Então `panel.hidden = true` no JavaScript (`multiSelectDropdown()`) marcava o atributo certinho, mas isso nunca teve efeito visual nenhum — o painel sempre esteve, de fato, sempre "aberto" visualmente, só que sem conteúdo selecionado costumava passar despercebido antes de alguém interagir.

**Como confirmar:** inspecionar o elemento `.msel-panel` no navegador — se ele aparece com `display: flex` computado mesmo com o atributo `hidden` presente no HTML, é este bug.

**Correção:** adicionada `.msel-panel[hidden] { display: none; }` — maior especificidade (classe + atributo) que a regra base (só classe), então vence e some de verdade.

**Se acontecer de novo (outro componente com `hidden` que "não esconde"):** toda classe que define `display` num elemento que também é escondido via atributo `hidden` PRECISA de uma regra irmã `.classe[hidden] { display: none; }` — senão o atributo nunca tem efeito nenhum. Conferido neste incidente: `.empty` e `.msel-empty` (as outras 2 classes usadas com `hidden` no projeto) não definem `display`, então não têm este problema.

## Incidente: KPI do Cockpit sempre abre a Visão geral do Financeiro, sem filtro

**Sintoma:** clicar no KPI "Inadimplência" (ou "A receber", "A pagar") no Cockpit sempre abre a tela Financeiro na aba "Visão geral" — que não tem filtro nenhum aplicado, então não dá pra ver especificamente o que está vencido. Reportado 22/09/2026.

**Causa raiz:** o roteador de hash (`function router()`, `public/app.js`) só faz correspondência exata de string com `location.hash` — nunca existiu um jeito de uma tela dizer "abra aqui, mas já na sub-aba X". O KPI só definia `location.hash = '#financeiro'`, e `ROUTES.financeiro` sempre chamava `show('geral')` incondicionalmente no fim, ignorando de onde veio o clique.

**Correção:** `router()` agora ignora tudo depois de `?` só pra achar a rota (`#financeiro?tab=inadimplencia` continua resolvendo pra `ROUTES.financeiro`), e um novo helper `hashParam(nome)` lê esse parâmetro. `ROUTES.financeiro` abre a sub-aba pedida (`hashParam('tab')`) em vez de sempre "geral". Os KPIs do Cockpit que fazem sentido apontar pra um relatório específico agora levam pra lá: "A receber até hoje"/"A receber (7 dias)" → aba Receitas, "A pagar (7 dias)" → aba Contas a Pagar, "Inadimplência" → aba Inadimplência.

**Se acontecer de novo (outro atalho que devia abrir numa sub-aba específica):** usar o mesmo padrão — `'#rota?tab=nome-da-aba'` no `location.hash`, e a tela de destino lendo `hashParam('tab')` pra decidir a aba inicial em vez de sempre a padrão.

**Atualização 22/09/2026 — auditoria completa do Dashboard encontrou um bug pior no mesmo estilo:** o KPI "Propostas em análise" contava `leads` parados na etapa "Negociação", mas levava pra tela de Propostas (honorários/parcelas) — entidade completamente diferente, sem relação com o número mostrado. Corrigido usando o mesmo mecanismo (`'leads?stage=proposta_em_analise'`), e `ROUTES.leads` ganhou lógica pra rolar até a coluna certa do Kanban e destacá-la por alguns segundos (`hashParam('stage')`, classe `.kanban-col-highlight`).

**Atualização 22/09/2026 (2) — resto dos achados da auditoria resolvidos na mesma tarefa:** "Inadimplência" (Cockpit + topo do Financeiro + aging) unificada numa função só (`getFinanceSummary()`); "Movimentações a verificar" ganhou fechamento de vez (`movement_alerts.status='resolvido'`, coluna que já existia e nunca era escrita); Processual e Agenda passaram a exibir listas que já eram calculadas no backend e nunca apareciam na tela; "Total a protocolar"/"Peças pendentes" pararam de duplicar a mesma consulta em dois arquivos. Ver `docs/manual/00c-dashboard.md` pro detalhe de cada um e os 2 pontos que ainda ficaram de fora (KPIs de "7 dias" sem filtro de data no destino; 5 painéis sem nenhum clique).

## Incidente: quadro Kanban com muitas colunas fica ilegível/inacessível

**Sintoma:** num quadro com várias etapas (Produção tem 8, Fases 6, Leads 9), as colunas mais à direita ficam cortadas na borda da tela sem nenhuma forma visível de rolar até elas — ou, no caso do quadro de Leads, quebram pra uma segunda linha desalinhada com os rótulos da primeira. Relatado como "não consigo ver os dados urgentes" e "erro besta que não deveria ter em nenhuma tela".

**Causa raiz (corrigido 04/09/2026):**
- **Produção e Fases dos processos** (`#prod-board`, `#fases-board`): usam `.kanban-fases` (flex + `overflow-x: auto`, rolagem horizontal real), mas sem nenhuma seta de navegação — e rolar a roda do mouse **sobre uma coluna** move os cards daquela coluna (scroll vertical), não desliza o quadro inteiro. Sem soltar o mouse numa área vazia bem específica, não tinha como descobrir que dava pra rolar. Essa exata combinação de causa já tinha sido resolvida antes, mas só no quadro de Contatos do WhatsApp (`wc-board`) — nunca foi replicada aqui.
- **Leads** (`#board`): usava `display: grid; grid-template-columns: repeat(5, 1fr)` fixo — com as 9 etapas reais do funil, as 4 últimas ("Negociação" em diante) quebravam pra uma 2ª linha da grade, sem nenhuma relação visual com a coluna de cima. Não é um problema de rolagem, é layout genuinamente quebrado.

**Correção:** as 3 telas agora usam o mesmo padrão — quadro com rolagem horizontal (`overflow-x: auto`, barra sempre visível) **+ duas setas fixas** (`◀ ▶`) que rolam uma coluna inteira por clique, funcionando não importa onde o mouse esteja. Um helper único e reutilizável (`wireKanbanNav(boardId)`, `public/app.js`) liga esse comportamento — qualquer quadro novo no sistema deve chamar essa função em vez de reinventar.

**Se acontecer de novo (quadro novo com muitas colunas):**
1. O container do quadro precisa da classe `kanban-fases` (ou, pro visual do funil comercial, `kanban`) — ambas já vêm com `overflow-x: auto` e largura de coluna fixa.
2. Envolva o quadro em `<div class="kanban-wrap"><button class="kanban-nav kanban-nav-esq">◀</button>...board...<button class="kanban-nav kanban-nav-dir">▶</button></div>`.
3. Chame `wireKanbanNav('id-do-board')` uma vez, logo depois de montar esse HTML — nunca a cada `load()`/recarregamento dos cards.
4. **Nunca** use `display: grid` com número de colunas fixo pra um quadro cuja quantidade de etapas pode crescer (leads, fases, status configuráveis) — sempre `flex` + rolagem.

## Incidente: espaço vazio DENTRO do quadro Kanban (colunas esticando pra igualar a mais cheia)

**Sintoma:** mesmo depois de corrigir a navegação entre colunas (incidente acima), o quadro de Produção continuava "horrível, cheio de espaço em branco" — uma coluna com poucos cards (ou nenhum, só "solte um card aqui") ficava com um vão enorme embaixo, sem nenhum card ali.

**Causa raiz:** `.kanban-fases`/`.kanban` são `display: flex` sem `align-items` declarado — o padrão do flexbox é `stretch`, que estica TODAS as colunas (`.kf-col`/`.kanban-col`) pra bater com a altura da coluna mais cheia da fileira. Isso já tinha sido notado antes em comentário no código ("como as colunas esticam pra altura da mais alta") mas nunca eliminado — só contornado localmente pro efeito não parecer tão ruim.

**Correção definitiva (04/09/2026):** `align-items: flex-start` na regra base de `.kanban-fases, .kanban` — cada coluna agora só cresce até onde o próprio conteúdo dela vai, independente das vizinhas. Corrige Produção, Fases e Leads de uma vez (as 3 usam essa mesma classe base).

**Se acontecer de novo (quadro Kanban novo):** nunca crie uma classe de quadro nova do zero — reaproveite `.kanban-fases` (ou `.kanban`, se for um funil no estilo comercial), que já vêm com scroll horizontal, largura de coluna e `align-items: flex-start` prontos.

## Incidente: tabelas cortadas sem rolagem (dezenas de telas, não só uma)

**Sintoma:** mesma família do incidente do Kanban acima — tabela larga (muitas colunas ou conteúdo comprido) fica com as últimas colunas cortadas dentro do card, sem nenhuma forma de rolar até elas. Já tinha acontecido antes (ranking da Controladoria, corrigido isoladamente) e continuava acontecendo de novo em outras telas.

**Causa raiz:** a correção anterior (classe `.table-scroll`) era **opt-in** — cada tela que renderiza uma tabela larga precisava lembrar de embrulhar ela manualmente. Na prática, só uma fração pequena das ~50 tabelas do sistema tinha isso; a maioria ficava exposta ao mesmo bug, um "ajuste de cada vez" sem fim. `.card` (o container mais comum ao redor de tabela) usa `overflow: hidden` por padrão — sem rolagem própria, o conteúdo que passa da largura do card simplesmente não existe pra quem olha a tela.

**Correção definitiva (04/09/2026), não mais uma-de-cada-vez:** regra CSS única usando `:has()` — `.card:has(table), .modal-card:has(table) { overflow-x: auto; }`. Qualquer card ou modal que contenha uma tabela, em qualquer profundidade, ganha rolagem horizontal sozinho, automaticamente — cobre as ~50 tabelas que já existem hoje **e** qualquer tabela nova que for criada depois, sem precisar de wrapper nenhum e sem depender de ninguém lembrar disso de novo.

**Se acontecer de novo:** não deveria — mas se acontecer, confirme que a tabela está dentro de um `.card` ou `.modal-card` (a regra só cobre esses dois containers). Se estiver num container solto sem uma dessas classes, ou dê a ele uma dessas classes, ou adicione o container à lista de seletores desta regra em `public/styles.css`.

## Incidente: botão de ação "flutuando" sozinho numa faixa própria

**Sintoma:** um botão (ex.: "+ Novo modelo", "+ Nova provisão", "+ Novo acordo") aparece isolado, numa faixa própria acima de um card, sem estar dentro de um cabeçalho, barra de ações ou agrupamento real — mesmo padrão do "+ Nova etapa" já corrigido antes na tela do WhatsApp.

**Causa raiz:** em telas com abas (Documentos, Controladoria, Financeiro), cada função de aba desenhava seu próprio botão de ação numa `<div>` separada, porque o cabeçalho da tela (compartilhado entre todas as abas) não tinha um lugar pra recebê-lo.

**Correção definitiva (04/09/2026):** cada cabeçalho de tela-com-abas agora tem um slot de ação (`<div class="tab-action-slot">`, ex.: `#ged-action`, `#ctrl-action`, `#fin-action`) — vazio quando a aba atual não precisa de nenhum botão (`:empty{display:none}`, sem abrir espaço vazio). A função de aba só marca seu botão com a classe `tab-action` em vez de embrulhá-lo numa faixa própria; um helper único (`moveTabAction()`, `public/app.js`) o transplanta pro slot do cabeçalho automaticamente, toda vez que a aba troca.

**Se acontecer de novo (aba nova com botão de ação):** nunca desenhe o botão numa `<div>` própria dentro da função de aba — dê a ele a classe `tab-action` (sem wrapper), e garanta que o cabeçalho da tela-mãe tem um `.tab-action-slot` e chama `moveTabAction(c, slotEl)` depois de renderizar cada aba. Se for uma tela SEM abas (página única), o padrão já era outro: colocar o botão direto dentro do `.page-header` existente (ver o caso "Exportar CSV" em Prazos & Tarefas, corrigido do mesmo jeito).

## Incidente: WhatsApp desconectado / mensagem não sai

**Sintoma:** conversas param de atualizar, ou envio falha.

**Como confirmar:** tela WhatsApp → menu de auditoria → **Saúde do WhatsApp** — mostra status da conexão em tempo real e falhas recentes.

**Correção:** o robô `whatsapp:reconectar` já tenta reconectar sozinho a cada 5 minutos (ver [Monitoramento automático](10-monitoramento.md)). Se persistir além disso, é provável instabilidade do lado da Uazapi (provedor) — aguarde/cheque o painel da Uazapi.

**Exceção — erro "session is not reconnectable" (30/10/2026):** o aviso crítico "Rotina automática falhou: whatsapp:verificar-conexao — WhatsApp disconnected: session is not reconnectable" quer dizer que o WhatsApp derrubou a sessão do lado dele (aparelho desconectado em "Dispositivos conectados", reinstalação, troca de celular ou celular muitos dias sem internet). Aí **esperar não resolve**: o religamento automático não consegue voltar. A única saída é escanear o QR de novo com o celular do escritório, em Configurações → Conexão do WhatsApp → Conectar ou direto no painel da Uazapi (foi assim em 30/10). Enquanto isso, nada entra nem sai pelo WhatsApp (assistente, lembretes, avisos); prazos e backup seguem normais. Depois de reconectar, confira em Saúde do WhatsApp e veja no sino se algum envio falhou durante a queda.

## Incidente: mídia do WhatsApp aparece como "Mídia recebida, mas falhou ao baixar"

**Sintoma (25/09/2026):** uma cliente mandou 7 fotos + 3 áudios + 1 áudio de voz em sequência e a conversa mostrou só avisos "⚠️ Mídia recebida, mas falhou ao baixar (tipo: image/audio/ptt)", sem os arquivos.

**Causa provável:** todas as 11 falharam juntas em ~2 minutos, o que aponta para instabilidade pontual do download do lado da Uazapi (o código de download em `storeMedia` segue a API documentada e o tratamento de falha funcionou como projetado: registrou o aviso na conversa e avisou os admins no sino). Causa exata não confirmada — sem acesso aos logs da VPS na hora.

**Correção (25/09/2026):** o `message_id` da Uazapi é gravado mesmo quando o download falha, então dá pra tentar de novo. Cada aviso de falha na conversa agora tem o botão **"Tentar baixar de novo"** (`POST /api/whatsapp-instance/messages/:id/reprocessar-midia`), que reaproveita a mesma `storeMedia` do webhook: se der certo, o arquivo entra na conversa e em Documentos do cliente.

**Correção definitiva (28/09/2026):** o download agora tenta 3 vezes com espera (0s/2s/6s), aceita `fileURL` quando a Uazapi não devolve base64, o aviso no sino traz o **motivo real** da falha, e uma varredura automática (`whatsapp:midias-falhadas`, a cada 10 min) recupera sozinha as mídias das últimas 48h. Ninguém precisa clicar em nada na maioria dos casos.

**Se acontecer de novo:** (0) veja o motivo no aviso do sino — é ele que diz se foi HTTP da Uazapi, arquivo vazio, etc.; (1) clique em "Tentar baixar de novo" em cada aviso; (2) se continuar falhando, a mídia provavelmente expirou do lado do WhatsApp — peça pro remetente reenviar; (3) se falhar pra várias pessoas ao mesmo tempo, veja Saúde do WhatsApp e o painel da Uazapi, e confira `getWebhookErrors` (diagnóstico da Uazapi, ainda sem tela no CRM).

## Incidente: prazo confirmado com data menor que a real (feriado ignorado)

**Sintoma (risco encontrado em auditoria, 28/09/2026 — sem prejuízo conhecido):** ao confirmar um prazo detectado na tela de Prazos, a data de vencimento podia sair antes da data correta quando havia feriado no meio da contagem. Exemplo: 3 dias úteis a partir de 01/04/2026 saía 06/04, e o correto é 08/04 (Quinta e Sexta-feira Santa).

**Causa raiz:** existiam dois cálculos. A calculadora manual (`src/utils/prazoUtil.ts`, `contarPrazo`) considera feriados nacionais/forenses e a suspensão de 20/12–20/01; a confirmação de prazo detectado (`src/routes/detected-deadlines.ts`) usava um `addBusinessDays` local que só pulava sábado e domingo.

**Correção:** a confirmação passou a usar `contarPrazo`. Teste `tests/prazoDetectadoConfirmarComFeriados.test.mjs` impede a volta do cálculo simples.

**Se acontecer de novo / prazos já confirmados antes de 28/09/2026:** os prazos confirmados antes da correção NÃO foram recalculados. Confira os que tenham feriado no intervalo (calculadora em Prazos) e corrija a data à mão se estiver menor. Nunca reintroduza uma segunda função de contagem de prazo — use sempre `contarPrazo`. Feriado municipal da comarca continua fora do cálculo.

## Incidente: processo trabalhista/federal não encontrado no DataJud (tribunal deduzido errado do número)

**Sintoma (achado por teste, 28/09/2026):** processo do TRT ou da Justiça Federal descoberto pelo DJEN ficava sem movimentação do DataJud ("não encontrado"). Sem prejuízo conhecido: estaduais (TJ) não eram afetados.

**Causa raiz:** `tribunalSlugFromNumber` (`src/services/datajud.ts`) tinha o segmento de justiça do número CNJ trocado — tratava J=5 como Federal e J=4 como Trabalho, e a Res. CNJ 65 diz o contrário (4 = Federal, 5 = Trabalho). Um processo do TRT17 virava `api_publica_trf17` (não existe). Além disso, um código de tribunal desconhecido devolvia o slug solto `tj`.

**Correção:** mapeamento corrigido, código desconhecido devolve `null`, e a migration 136 recalcula o `court_alias` das linhas já gravadas errado. Testes em `tests/faseETribunalDeterministicos.test.mjs`.

**Se acontecer de novo:** confira o `court_alias` do processo contra o número (`NNNNNNN-DD.AAAA.J.TR.OOOO`: J=4 → `trf<TR>`, J=5 → `trt<TR>`, J=8 → `tj<UF>`), e nunca duplique essa lógica — use `aliasFromProcessNumber`.

## Incidente: áudio/foto que a Letícia manda pelo celular não aparece no CRM

**Sintoma (reportado 28/09/2026):** só a mídia que o cliente envia aparecia na conversa; áudios mandados por ela pelo celular sumiam (texto mandado pelo celular aparecia normal).

**Causa raiz:** em `src/routes/whatsapp-webhook.ts`, o tratamento de mídia só rodava com `!msg.fromMe`, e como áudio/foto sem legenda não tem texto, a mensagem caía no `if (!body) return` e era descartada.

**Correção:** o webhook passa a baixar mídia `fromMe` também, pulando as que já foram gravadas pelo envio do CRM (mesmo `message_id`) pra não duplicar, e sem criar "documento recebido" para o cliente.

**Se acontecer de novo:** confira nos logs do servidor por "mensagem sem texto e sem tipo de mídia reconhecido" e o `messageType` que a Uazapi mandou — se for um tipo novo, acrescente em `ROTULOS`. Mídia enviada pelo celular antes de 28/09/2026 não foi recuperada.

## Incidente: prova mensal de restauração do backup falhando (sem impacto no backup em si)

**Sintoma:** notificação no sino "Teste de restauração do backup FALHOU" no dia 1 de cada mês, às 03h30 — mensagem: `Access denied for user 'crmapp'@'127.0.0.1' to database 'crm_restore_test'`.

**O que isso NÃO significa:** os backups diários (02h/09h/19h, MEGA + disco local) continuam rodando normalmente e protegendo os dados — este incidente é só na etapa de **prova** (restaurar o backup mais recente num banco temporário pra confirmar que ele de fato funciona), não no backup em si.

**Causa raiz:** o usuário de banco `crmapp` não tinha permissão pra criar/usar o banco temporário `crm_restore_test` — só tinha privilégio sobre `crmjuridico`. Aconteceu em 01/08/2026 e de novo em 01/09/2026 (2 meses seguidos sem prova real de restauração, mesmo com aviso correto no sino nas duas vezes).

**Como confirmar:** `mysql -N -e "SHOW GRANTS FOR 'crmapp'@'127.0.0.1';"` na VPS — precisa aparecer uma linha `GRANT ALL PRIVILEGES ON \`crm_restore_test\`.* TO ...` além da linha de `crmjuridico`.

**Correção:** confirmado em 05/09/2026 que a permissão já está concedida (`GRANT ALL PRIVILEGES ON crm_restore_test.* TO 'crmapp'@'127.0.0.1'` e também `@'localhost'`) — rodei `npm run restore:test:prod` manualmente na VPS pra provar de verdade, e passou: **99 tabelas · 177 clientes · 41 casos · 8 usuários**, restaurados a partir do backup das 05h de hoje. Não achei registro de quando/quem corrigiu a permissão entre 01/09 e 05/09 — pode ter sido um ajuste manual anterior não documentado. O próximo teste automático (01/10, 03h30) deve passar; se falhar de novo com a mesma mensagem, a permissão caiu de novo — reaplique o GRANT acima.

**Prevenção:** se esse GRANT precisar ser reaplicado, adicionar a um script/migration versionado (hoje é só uma permissão manual no MySQL da VPS, fora do controle de versão) evitaria depender de alguém lembrar de novo.

## Incidente: espaço da assinatura sumindo em contrato/documento gerado

**Sintoma:** ao editar/aumentar o texto de um contrato (ou qualquer peça com bloco de assinatura), o espaço reservado acima da linha de assinatura (3cm) desaparece quando o bloco cai no topo de uma página nova — a assinatura fica colada no início da página, sem o respiro que deveria ter.

**Causa raiz (confirmado 20/09/2026):** o espaço era feito com `margin-top: 3cm` no CSS de impressão (`.content .sig-block`). Margem no topo de um elemento que inicia uma página impressa é descartada pelo motor de paginação do navegador (comportamento padrão da especificação de Paged Media, não é bug do navegador) — então o espaço só existia enquanto o bloco de assinatura permanecesse no meio da mesma página do texto anterior.

**Como confirmar:** gerar/editar um documento com bloco de assinatura (contrato, procuração, aceite) até o texto ficar longo o suficiente para empurrar a assinatura pra página seguinte, e ver se ela aparece colada no topo, sem espaço.

**Correção:** o espaço passou a ser uma `<div class="sig-spacer">` com `height: 3cm` **dentro** do próprio `.sig-block` (função `formatDocHtml` em `public/app.js`), em vez de `margin-top` no CSS. Altura de elemento não colapsa com paginação, então o espaço fica garantido não importa em que página o bloco caia.

**Prevenção:** em qualquer bloco que precise de espaço reservado e possa ser empurrado entre páginas na impressão, usar altura de um elemento filho, nunca margin/padding no topo do próprio bloco.

---

## Incidente: "Face ID não funciona" no celular

**Sintoma (relato 02/10/2026):** Face ID no smartphone "não funcionando".

**Causa encontrada:** o login por Face ID funciona (último uso 02/10 14h35), mas o único aparelho cadastrado (`user_passkeys` id 1, "iPhone", 30/08/2026) está ligado ao usuário **#1 Administrador** (admin@…), não ao **#2 Letícia Elias Barros** — o aparelho fica preso à conta logada no momento do cadastro. Resultado: o Face ID entra na conta genérica (o fechamento do dia chegou como "Dra. Administrador"). A tela de Configurações ainda dizia, errado, que o Safari comum bloqueia o Face ID.

**Correção:** texto da tela corrigido e explicando que o aparelho fica na conta logada; ao entrar por Face ID aparece "Entrou com Face ID como <nome>" (corrigido no mesmo dia: o aviso tinha ido por engano para o login por senha).

**Atualização (mesmo dia):** o aparelho é da administradora (conta #1 correta — nada a transferir). Sintoma real: "o Face ID gira e volta para o login". Causa: o iPhone só abre o Face ID se a chamada vier imediatamente do toque; o código buscava o desafio no servidor DEPOIS do toque e, com a rede um pouco lenta, o iOS cancelava (`NotAllowedError`) — e o erro era escondido. Por isso às vezes funcionava (21 logins com sucesso no log). Correção: o desafio é pedido antes do toque (ao abrir a tela de login, após sair da conta e a cada 4 min; validade aumentada de 2 para 5 min) e o toque chama o Face ID na hora; quando o Face ID não confirma, aparece mensagem pedindo para tocar de novo. Para resolver de vez: entrar com o e-mail/senha da própria conta → Configurações → "Cadastrar este aparelho" (e remover o cadastro antigo da conta Administrador), ou reatribuir `user_passkeys.user_id` com autorização da dona do aparelho (o login identifica o usuário pela credencial no banco, não pelo userHandle).

---

## Incidente: agenda do Google congelada desde 30/06 sem alerta

**Sintoma (achado 02/10/2026):** nenhum evento do Google entrava no CRM desde 30/06/2026; a rotina `agenda:sync-completa` registrava "ok" com `googleParaCrm: 0`. Briefing, fechamento do dia e agenda do CRM trabalhavam com agenda desatualizada.

**Causa raiz:** o Google revogou a autorização (`invalid_grant` — mesma causa do Gmail parado). `listUpcomingEvents` engolia o erro (de listar calendários e de cada calendário) e devolvia lista vazia; a rotina ainda ignorava `fromGoogle.errors`.

**Correção:** se nenhum calendário puder ser lido, o erro sobe; a rotina falha com "reconecte a conta Google" e avisa no sino. A tela já não mostrava como resolver — mostrava "conectado" em verde: agora a Agenda testa a conexão de verdade e exibe **"⚠ A conexão com o Google expirou" + Reconectar** (e há sempre um botão "Reconectar"). O mesmo aviso vale para o Gmail da parceria (Parcerias) e o Gmail do tribunal (Monitoramento), com base na última execução da rotina (`conexaoGoogle.ts`).

**Resolver de vez:** são 3 conexões Google separadas, todas com `invalid_grant` em 02/10/2026 — reconectar as três: **Agenda → Reconectar Google**, **Parcerias → Reconectar**, **Monitoramento (e-mail judicial) → Reconectar**.

**Como reconhecer:** `job_runs` com `agenda:sync-completa` em erro "invalid_grant"/"reconecte"; nenhum `calendar_events` com `source='google'` recente.

---

## Incidente: parte contrária como cliente e processos em duplicidade

**Sintoma (análise 02/10/2026):** 16 "clientes" eram a empresa ré/INSS; 13 processos cadastrados duas vezes.

**Causas raiz:** (1) `groupPublicationsByProcess` tratava todas as partes intimadas como candidatas e pegava a primeira; (2) a busca de processo existente comparava o número com máscara (`process_number = ?`), e o DJEN/DataJud manda o mesmo número com e sem máscara.

**Correção:** `escolherCliente` (PF > empresa, nunca ente público, polo ativo como desempate); busca por dígitos em todos os pontos; telas de conferência de cliente e de união de duplicados.

**Como reconhecer de novo:** cliente com LTDA/EIRELI/INSS no nome num processo trabalhista/previdenciário; o mesmo número aparecendo duas vezes em Monitoramento.

---

## Incidente: acordos realizados não eram "puxados" e formulários sem parte dos clientes

**Sintoma (relato 02/10/2026):** 3 acordos realizados não apareciam no CRM; registrar acordo era difícil.

**Causas raiz:**
1. Nenhuma regra lia homologação de acordo/transação nas movimentações — só 2 acordos haviam sido cadastrados (manualmente, até julho), enquanto 5 processos tinham acordo nas movimentações dos últimos 120 dias.
2. `GET /api/clients` tinha teto de 100 resultados e havia 185 clientes: em 19 formulários (acordo, agenda, tarefas, receitas, documentos, WhatsApp…) 85 clientes simplesmente não apareciam na lista.

**Correção:** detecção automática + fila "Acordos a registrar" com cadastro rápido; teto da lista de clientes para 2000 e todos os seletores pedindo a lista inteira.

**Tarefas vencidas (114):** 109 eram "Analisar …" de intimação que nunca fechavam — agora ligadas ao prazo detectado e concluídas junto com ele.

**Achado relacionado:** em processos trabalhistas a descoberta por OAB vinculou como "cliente" a empresa da parte contrária (ex.: Oliveira Saúde Vila Velha, M. A. M. Medeiros). O cadastro rápido de acordo avisa para conferir o cliente.

---

## Incidente: "Gerar proposta" não funcionava na conversa (botões desativados)

**Sintoma (relato 01/10/2026):** a cliente mandou nome, CPF, e-mail e endereço pelo WhatsApp, mas *Gerar proposta*, *Abrir cadastro* e *Ler dados dos documentos* não respondiam.

**Causa raiz:** o número não estava cadastrado como lead nem cliente (confirmado no banco). Esses botões só eram habilitados para lead/cliente, e a leitura automática de dados da conversa (`detectarDadosParaProposta`) também só roda para lead em "documentação pendente" — então os dados enviados não foram aproveitados.

**Correção:** *Gerar proposta* agora cadastra o lead na hora com os dados escritos na conversa e abre a proposta preenchida.

**Como reconhecer de novo:** ficha da conversa mostra "Número não cadastrado" no bloco Cadastro; os outros botões continuam exigindo lead/cliente — use *Gerar proposta* ou *+ Cadastrar como lead*.

---

## Incidente: revisor de petição revisando o próprio parecer

**Sintoma:** ao revisar a petição do caso uma segunda vez, o parecer falava do relatório de revisão anterior, não da petição.

**Causa raiz (confirmado 30/09/2026):** `revisarPeticaoDoCaso` pega o documento mais recente do caso com `type='ia'` — e o parecer de revisão também é salvo com `type='ia'`.

**Correção:** a busca ignora documentos cujo nome começa com "Revisão da Petição" (`src/services/peticaoReviewer.ts`).

**Como reconhecer de novo:** documento de revisão comentando "checagens estruturais" em vez de pedidos/fatos da peça.

---

## Incidente: fechamento do dia ignorava o retrato da manhã

**Sintoma:** tarefa que estava no briefing da manhã e foi reagendada durante o dia simplesmente não aparecia no fechamento das 18h30 — nem como concluída, nem como pendente.

**Causa raiz (confirmado 30/09/2026):** `compararSnapshotComEstadoAtual` recebia o retrato da manhã mas nunca o lia — só olhava as tarefas com vencimento hoje no estado atual.

**Correção:** o fechamento passou a usar `classificarDia` (`src/services/fechamentoDia.ts`), que une o retrato da manhã (com o estado atual de cada tarefa, buscado por id) às tarefas de hoje, sem duplicar.

**Como reconhecer de novo:** tarefa planejada de manhã some do e-mail da noite. Conferir se `briefing_snapshots` tem linha do dia para o usuário.

---

## Incidente: botão do WhatsApp sumiu do topo no celular

**Sintoma (relato 07/10/2026):** "a janela do WhatsApp sumiu do meu CRM". O WhatsApp não fica no menu lateral, só no ícone de balão no topo, ao lado do sino. No celular esse ícone não aparecia mais.

**Causa raiz:** em 02/10/2026 entrou o botão "+ Registrar" no topo, ao lado de "Descobrir processos". Os dois com texto ocupam ~220px; numa tela de 390px o ícone do WhatsApp passou a começar em x=366 e terminar fora da tela, junto com o sino. No computador continuava visível. Medido com Playwright nas larguras 390, 1366 e 1920.

**Correção:** no celular (≤880px) "+ Registrar" e "Descobrir processos" viram só ícone (42×42), a saudação encolhe com reticências e, abaixo de 380px, some o botão de tela cheia. Verificado em 360, 390, 1366 e 1920px: WhatsApp e sino dentro da tela.

**Como reconhecer de novo:** se algum ícone do topo "sumir" no celular depois de entrar um botão novo no topo, é falta de espaço. Meça a largura do `.topbar-actions` e mantenha os botões do topo só com ícone no celular (`public/styles.css`, bloco "Topo no celular").

---

## Incidente: balão do WhatsApp abria o Dashboard

**Sintoma (relato 07/10/2026, urgente):** clicar no balão do WhatsApp no topo abria uma aba nova em `?foco=1#dashboard`, com o Dashboard, em vez da tela do WhatsApp.

**Causa raiz:** em 02/10/2026 (Dashboard como primeira tela), o `bootApp()` passou a trocar o endereço para `#dashboard` em TODA abertura do CRM. O balão abre `?foco=1#whatsapp` numa aba nova, que é uma abertura, e era desviado. Achado junto: `showApp()` comparava a rota com o `?parâmetro` incluído (`financeiro?tab=x`), então todo link com parâmetro também caía na tela inicial.

**Correção:** o Dashboard só é forçado na abertura comum do CRM. São respeitados: link de tela cheia (`?foco=1`), link com parâmetro (`#tela?x=y`) e recarregar a página (F5). `showApp()` ignora o `?parâmetro` ao validar a rota. Testado no navegador (Playwright): balão → WhatsApp; abrir o CRM → Dashboard; endereço antigo `#cases` → Dashboard; `#financeiro?tab=repasses` → Financeiro; F5 mantém a tela.

**Como reconhecer de novo:** um link do CRM que deveria abrir uma tela específica cai no Dashboard. Veja `bootApp()` e `showApp()` em `public/app.js`.

---

## Incidente: backup travava em silêncio (sem arquivo e sem erro)

**Sintoma (achado em 07/10/2026, na conferência pedida pela usuária):** em 30 dias, 87 de 90 backups foram feitos. Faltaram 16/09 (19h), 02/10 (09h) e 05/10 (02h), e nenhum aviso foi dado. Não houve perda: o backup seguinte saiu horas depois.

**Causa raiz:** nenhuma etapa tinha tempo limite. Em 16/09 e 05/10 o sistema não reiniciou e não houve erro: a geração da cópia começou e nunca terminou (nem o arquivo local foi gravado). Como o registro em `job_runs` só acontece no fim, a falha não aparecia. O painel "Hoje" só acusava após 26 h sem backup, então uma falha isolada passava despercebida. Em 02/10 o horário coincidiu com vários deploys seguidos (`pm2 restart` no meio da cópia).

**Correção:** tempo limite em cada etapa; conferência do arquivo antes de salvar; nova tentativa automática; vigia 45 min depois de cada horário que refaz e avisa; aviso diário às 20h30; deploy espera a trava `~/backups-crm/.backup-em-andamento`. Ver [Onde tudo roda › Backup](13-infraestrutura.md).

**Como reconhecer de novo:** aviso ⚠️ "Backup das XXh não tinha sido feito" no sino/WhatsApp, ou o aviso diário com menos de "3 de 3". Verifique `SELECT * FROM job_runs WHERE job LIKE 'backup%' ORDER BY id DESC LIMIT 10;` e `ls -la ~/backups-crm` na VPS.

---

## Incidente: prova de restauração falhando com "Cannot create a string longer than 0x1fffffe8 characters"

**Sintoma (11/10/2026, aviso diário com ⚠️ "a última prova de restauração FALHOU"):** os backups das 02h, 09h e 19h continuavam sendo gravados no MEGA e no disco, e conferidos. Mas a prova semanal (domingo 03h30), que restaura a cópia num banco de teste, falhou com `Cannot create a string longer than 0x1fffffe8 characters`. **Risco real:** o caminho de restauração do sistema não conseguia mais abrir o backup.

**Causa raiz (medida em 12/10/2026):** `restoreService.ts` descomprimia o dump inteiro num **único texto** (`gunzipSync(...).toString()`). O Node aceita no máximo ~512 MB por texto, e o dump de 12/10 tem **656 MB de SQL** (o arquivo `.gz.enc` tem 321 MB). Quem fez crescer foi a mídia do WhatsApp guardada no banco: `whatsapp_media` tem 252 MB e entraram 112 MB em setembro e 131 MB em outubro. O "MB" do aviso diário é o tamanho comprimido, por isso o problema não aparecia nele.

**Correção:** a restauração lê o dump **em fluxo**, comando por comando (`src/services/restoreFluxo.ts` + `src/utils/divisorSql.ts`). A memória guarda só o comando atual, então o tamanho total do backup deixa de importar. Cada comando é conferido contra o `max_allowed_packet` do MySQL (64 MB): um registro maior que isso dá erro claro. Hoje o maior é um documento de 22,9 MB, que vira cerca de 46 MB em hex. As migrations usam o mesmo divisor; um teste prova que o resultado é idêntico ao do algoritmo antigo em todas as migrations. A primeira versão da correção (`9ba16ea`) restaurou o dump inteiro na prova real, mas acusou falsamente "Dump sem CREATE TABLE". A lib grava 3 linhas `# SCHEMA DUMP FOR TABLE` antes de cada tabela, e a conferência exigia o comando começando com `CREATE TABLE`. Corrigido no commit seguinte; o teste agora usa o formato real da lib. Validação a seco com o backup de produção de 12/10: 106 tabelas, 159.278 registros, maior comando de 45,8 MB, lido em 17 s.

**Como reconhecer de novo:** aviso diário com "a última prova de restauração FALHOU". Veja a mensagem em `SELECT message FROM job_runs WHERE job='backup:prova-de-restauracao' ORDER BY id DESC LIMIT 1;`. Para refazer a prova na hora: `cd ~/app && npm run restore:test:prod` (como `crmapp`). Se a mensagem for "maior que o limite", algum registro (documento ou mídia) passou de ~32 MB: aumente o `max_allowed_packet` do MySQL na VPS (`/etc/mysql/mysql.conf.d/mysqld.cnf`) ou tire esse arquivo do banco.

---

## Incidente: proposta gerada sem os dados que a cliente mandou

**Sintoma (relato 07/10/2026, urgente):** a cliente (Mailza) respondeu com nome, CPF, e-mail e endereço, mas ao clicar **Gerar proposta** os dados não vieram.

**Causa raiz:** ela já era lead (etapa "triagem"). A leitura automática só roda para leads em "Documentação pendente", e o botão só lia a conversa quando o número ainda não era lead — com lead existente, abria a proposta só com o que já estava na ficha.

**Correção:** o botão sempre lê a conversa e completa os campos vazios do lead (nunca sobrescreve; divergências viram aviso). Dados rotulados ("CPF: …") são lidos sem IA, então funcionam mesmo se a IA falhar.

**Como reconhecer de novo:** proposta aberta pela conversa sem CPF/e-mail que estão escritos nas mensagens do contato. Veja `POST /api/whatsapp-instance/chats/:phone/lead-para-proposta`.

---

## Incidente: "Editar proposta" não abria (propostas "apenas êxito")

**Sintoma (relato 07/10/2026):** clicar em **Editar proposta** não abria nada.

**Causa raiz:** em `propostaForm` (`public/app.js`), o pré-preenchimento de uma proposta marcada "Apenas êxito" usava a caixa `apenasEx` antes de ela ser declarada (`const` mais abaixo). O JavaScript parava com "Cannot access 'apenasEx' before initialization" e o formulário nunca abria. Só acontecia com propostas "apenas êxito"; as demais abriam.

**Correção:** a caixa é declarada antes do pré-preenchimento, e o formulário já abre com "Apenas êxito" marcado e o bloco de valor fixo escondido. Testado no navegador com uma proposta "apenas êxito" e uma comum.

**Como reconhecer de novo:** botão que "não faz nada" costuma ser erro de JavaScript; abra o Console do navegador (F12) e procure a mensagem vermelha.

---

## Incidente: lembrete de audiência enviado 2 vezes ao cliente

**Sintoma (relato 07/10/2026):** a cliente Larissa recebeu às 07:15 e às 07:17 o mesmo "Lembrete importante: sua audiência será em 08/10, 13:00 (amanhã)".

**Causa raiz:** a audiência estava na agenda de dois usuários (Administrador e Dra. Letícia), importada do Google para cada um (compromissos 694 e 772, mesmo `google_event_id`). A fila de WhatsApp travava repetição por **compromisso** (`aud_<id do evento>_1d`), então cada cópia gerou um lembrete. O aviso ao parceiro (portal) tinha a mesma falha. Em 07/10/2026 havia 34 audiências/compromissos futuros duplicados assim.

**Correção:** as rotinas que falam com o cliente e com o parceiro agrupam as cópias por cliente (ou caso) + horário (`src/services/audienciaUnica.ts`). A trava passou a ser `aud_<cliente>_<horário>_<marco>`, e as chaves antigas por evento continuam valendo, para não reenviar o que já foi.

**Como reconhecer de novo:** mensagem automática repetida minutos depois da primeira. Verifique `SELECT ref_key, created_at FROM whatsapp_queue ORDER BY id DESC LIMIT 20;` e se o compromisso aparece duplicado em `calendar_events` com o mesmo `google_event_id`.

---

## Incidente: card "Vencido" do A Receber sempre R$ 0,00

**Sintoma (achado em 07/10/2026, ao criar o filtro do mês):** o card **Vencido** em Financeiro › A Receber mostrava R$ 0,00, mas havia parcelas em aberto vencidas em setembro (ex.: R$ 800 do Vinicius, de 05/09; R$ 55 da Larissa, de 20/09). O filtro "Vencidos" também não as mostrava.

**Causa raiz:** em `montarAReceber` (`src/routes/financial.ts`), o vencimento vem do MySQL como objeto `Date`, e o código comparava `String(Date).slice(0, 10)` (algo como "Sat Sep 05") com a data de hoje em ISO. A comparação nunca dava verdadeira. A conciliação bancária (OFX) tinha a mesma falha nas datas de pagamento e vencimento, e por isso não sugeria baixas.

**Correção:** `marcarVencidos` e `dia()` (`src/services/aReceberFiltro.ts`) convertem a data para ISO antes de comparar; a conciliação usa o mesmo `dia()`. Teste com data vinda como `Date`.

**Como reconhecer de novo:** qualquer comparação de data feita com `String(campoDoBanco)` está errada. Use `toISOString()` ou o helper `dia()`.

---

## Incidente: fase sugerida "recurso"/"sentença" em processo ainda na perícia

**Sintoma (07/10/2026, conferindo os processos da Justiça Federal):** processos do JEF que ainda aguardavam perícia apareciam com fase **Recurso** (Jéssica, Lauriza, Gileno antes do recurso) ou **Sentença** (Elizangela, Wendel). A fase errada chegou a ser aceita no campo `phase`.

**Causa raiz:** `faseSugeridaDoTexto` (`src/utils/faseProcesso.ts`) lia o corpo inteiro da intimação do DJEN. O despacho de perícia da JFES traz frases-padrão que só *mencionam* atos futuros: "quesitos… por meio de **recurso** apropriado do e-Proc", "venham conclusos para **sentença**" e "eventual **sentença** de improcedência". Cada uma bastava para subir a fase.

**Correção:** antes de classificar, essas menções sem ato (recurso apropriado do sistema, "venham conclusos para sentença", "eventual/futura sentença ou recurso", "em caso de recurso") são apagadas do texto. Também passam a contar "julgado (im)procedente" (sentença) e "contrarrazões" (recurso). Os testes usam os textos reais em `tests/faseETribunalDeterministicos.test.mjs`. As fases sugeridas foram recalculadas e as fases erradas, corrigidas.

**Como reconhecer de novo:** a fase sugerida está à frente do que a tela do e-Proc mostra. Rode `faseSugeridaDoTexto` nas movimentações do processo para achar a frase que disparou e acrescente o padrão em `MENCOES_SEM_ATO`, com teste.

---

## Incidente: rodapé cobrindo o texto e assinatura partida entre páginas na impressão

**Sintoma (07/10/2026, ao trazer o novo contrato trabalhista):** no PDF do contrato, o rodapé do papel timbrado quebrava em 2 linhas e encostava na última linha de cada página. A assinatura da contratada saía partida: o nome ficava numa página e "CONTRATADA / OAB" na seguinte, sozinho.

**Causa raiz:**
1. O rodapé tem `position: fixed`, e na impressão isso é relativo à **área da página** (que já está dentro das margens do `@page`). Com `left: 3cm; right: 2cm` as margens eram descontadas duas vezes, e o rodapé ficava estreito e quebrava em 2 linhas. O espaço reservado no fim da página (tfoot, 1,15 cm) era menor que o rodapé (`bottom: 0.7cm` + altura).
2. `break-inside: avoid` **não é respeitado pelo Chrome dentro da célula** da tabela que monta o papel timbrado. Por isso o bloco de assinatura podia se dividir entre páginas.

**Correção:** rodapé com `left/right/bottom: 0`, sem quebra de linha, e espaço reservado de 1,4 cm. Assinatura e grupo de assinaturas viram `inline-block` (indivisível). Com até 2 assinaturas, o fecho, o local/data e as assinaturas vão no mesmo grupo. Títulos de cláusula ganharam `break-after: avoid`. A mesma correção do rodapé foi aplicada ao `printTablePDF`. Verificado imprimindo o contrato no Chrome headless e conferindo as 13 páginas.

**Como reconhecer de novo:** texto atrás do rodapé, ou nome/assinatura partidos entre páginas. Gere o PDF com `chrome --headless --print-to-pdf` a partir do HTML do `printDocs` e olhe o pé das páginas. Não confie em `break-inside: avoid` dentro da tabela do papel timbrado: use `inline-block`.

---

## Incidente: assistente do WhatsApp respondeu errado ou "não sei" (08/10/2026)

**Sintoma:** na primeira conversa real com a Dra. Letícia:
- "Qual o número do processo do Luiz Felipe" voltou a **agenda** da pergunta anterior; repetida com "?", veio uma resposta genérica;
- "Qual o vencimento do próximo acordo?" voltou a lista de **prazos**;
- "acordo do Huber" e "e dos acordos?" responderam "não tenho a informação";
- "Quais os meus próximos recebimentos?" **pediu o período** em vez de responder.

**Causa raiz:**
1. Não existia consulta de **acordos**, então a IA encaixava a pergunta em "prazos" ou dizia que não sabia.
2. A conversa recente ia **depois** das instruções e a mensagem atual não estava destacada. A IA (Groq) às vezes respondia à pergunta anterior.
3. O prompt não proibia pedir o período, e "a receber" só dava o total, sem a lista.

**Correção:**
- nova ação `acordos`, com busca por cliente;
- prompt com "PEDIDO ATUAL" por último, instrução de não repetir a resposta anterior, proibição de pedir período e exemplos dos pedidos que falharam;
- "a receber" passou a listar os próximos recebimentos.

Testes em `tests/assistenteAcordos.test.mjs`. Verificado repetindo as frases reais, com a mesma conversa anterior, na IA de produção.

**Como reconhecer de novo:** a resposta não bate com a pergunta. Puxe a conversa (`whatsapp_messages` do número da comandante) e rode `promptAssistente` + `parseAcao` com a frase e o histórico reais. Se faltar ação para o pedido, crie a ação. Se a IA confundir, acrescente a frase aos **Exemplos** do prompt, com teste.

## Incidente: "Fechamento do dia, Dra. Administrador"

**Sintoma (08/10/2026):** o fechamento do dia chegou no WhatsApp como "Dra. Administrador".

**Causa:** usava o primeiro nome do primeiro usuário da lista, que é o usuário técnico "Administrador".

**Correção:** `nomeSaudacao` (`eveningClosingService.ts`) usa o nome da advogada cadastrada e nunca "Administrador". Testes em `tests/fechamentoNomeSaudacao.test.mjs`.

---

## Incidente: Peças em produção — não dava para levar o card à coluna ao lado sem descer até o último card (21/10/2026)

**Sintoma:** relato da Dra.: "a rolagem da tela de produção não está funcionando", "preciso passar o card para a coluna ao lado sem precisar descer até o último card". Além disso:
- a roda do mouse em cima do quadro não descia nada;
- as colunas da direita e os indicadores do topo apareciam cortados.

**Causa raiz (medida no navegador):**
- `main.content` é item flex de `.app-view` e não tinha `min-width: 0`. Ele esticava até caber o quadro inteiro (8 colunas, cerca de 2.300 px), e o `body` cortava o excesso (`overflow-x: clip`).
- Para o quadro, "cabia tudo", então ele nunca rolava para o lado. As setas e a roda não tinham o que rolar.
- Junto disso:
  - o quadro não tinha altura (as colunas cresciam com os cards);
  - a roda do mouse sobre o quadro era sempre convertida em deslize lateral, com `preventDefault`;
  - arrastar até a borda não empurrava o quadro.

**Correção:**
- `.content { min-width: 0; }` em `styles.css`.
- `wireKanbanNav(id, { alturaTela: true })` no quadro de produção:
  - o quadro ocupa a altura da tela, e cada coluna rola por dentro (classe `.altura-tela`);
  - a roda sobre uma coluna que rola desce os cards;
  - arrastar um card até 90 px da borda rola o quadro.
- No celular (até 640 px) nada mudou.

**Teste:** `e2e/essencial.spec.mjs`, "Peças em produção: quadro na tela…", com 52 cards fictícios. Ele mede três coisas:
- a base do quadro fica dentro da tela;
- a roda desce a coluna;
- o arraste na borda rola o quadro.

**Se voltar:** no console do navegador, compare `document.querySelector('main.content').clientWidth` com a largura da janela menos o menu. Se `main` estiver mais largo, algum item flex perdeu o `min-width: 0`.

---

## Incidente: peça contra um banco citava contratos de outros bancos (28/10/2026)

**Sintoma:** a petição do Valmirio, contra o Banco Itaú (empréstimo consignado), trazia "O documento indica: instituição BANCO PAN S.A. … contrato nº 766659645-2" e um "Cartão de crédito — modalidade RMC" da FACTA FINANCEIRA. Depois, ela mesma dizia que "não há prova documental que vincule tais operações ao Banco Itaú".

**Causa raiz:**
- A Dra. Helena transcreve o extrato do INSS (HISCON) inteiro, e ele traz todos os contratos do cliente.
- A ficha de fatos levava **todos** esses contratos e descontos ao cálculo do indébito e ao redator. Nada filtrava pelo réu nem pela tese.
- O "processo único" de 22/10 junta *cards*; ele não escolhe *contratos*.

**Correção:**
- `separarParaPeca` (`contratosDoCaso.ts`) roda antes do cálculo. Entram só os contratos do banco do réu e da mesma família de tese, ou os que a Dra. associou. Os descontos dos que ficaram fora saem do cálculo.
- O redator recebe a lista "NÃO SÃO DESTA PEÇA", e o dossiê mostra o que ficou fora e por quê.
- Todos os contratos ficam no cliente (`cliente_contratos`, migration 171). A Dra. associa cada um ao processo certo em Mesa do caso → aba Caso → "Contratos nos documentos".

**As peças já geradas não mudam sozinhas.** Para o caso do Valmirio (e outros com extrato do INSS):
1. abrir a mesa;
2. "Ler os contratos agora";
3. conferir o destino de cada contrato;
4. "Gerar nova versão" da peça.

**Se voltar:** veja no dossiê a seção "Ficaram fora desta peça". Se um contrato de outro banco **entrou**, confira se a Dra. o associou ao processo (seletor da linha) e se o nome do banco bate com o réu (`mesmoBanco`). Se um contrato do réu **ficou fora**, provavelmente o banco não veio no documento ou o tipo foi lido como outra tese: associe à mão na mesa.

---

## Incidente: card do cliente não ia para "Separação de documentos" (30/10/2026)

**Sintoma:** em Peças em produção, o card do Valmirio (várias ações, um card só) não ia para a coluna "Separação de documentos". Ao arrastar, nada acontecia.

**Causa raiz:** o "card único do cliente" (30/10) foi feito sem arrastar (sem `draggable` e sem `data-case`). Ele fica na coluna da ação **mais atrasada** (`etapaDoLote`), e nenhuma tela mudava a etapa do grupo: o card ficava preso.

**Correção:** o card do cliente passou a arrastar. O servidor calcula, para cada coluna antes do protocolo, quais ações mover (`acoesParaMover`, em `loteProducao.ts`): para a frente, as que ficaram para trás; para trás, todas. O front chama a rota normal de etapa (`PATCH /api/cases/:id/production-stage`) para cada uma e avisa a que não moveu e o motivo. Protocolar e recusar continuam uma a uma, na tela do cliente.

**Se voltar:** veja se o card tem `data-mover` no HTML (`/api/cases/production-board` devolve `lote.mover`). Se uma ação não moveu, o aviso traz o número do caso e o motivo dado pela rota de etapa (ex.: caso recusado).

---

## Incidente: "Análise dos documentos" dizia que o cliente não mandou nada (30/10/2026)

- **Sintoma:** no painel de tarefas, "Análise dos documentos: Valmirio Pinto · empréstimo consignado — Banco Itaú S.A." terminou em "✕ Não concluído — O cliente ainda não mandou nenhuma foto ou PDF.", com os documentos já no caso.
- **Causa raiz:** `arquivosDoCliente` (`src/services/analistaServico.ts`) só pegava documento com o arquivo guardado no banco (`data IS NOT NULL`). Os documentos que vêm da pasta do Google Drive ficam só com o link (`file_url`), e eram ignorados. O kit e a petição já baixavam esses links; a análise, não.
- **Correção:** a análise passa a incluir os documentos com link do Drive e os baixa na hora da leitura (`comoLerDocumento` e `lidoPelaAnalise` em `analistaDocumentos.ts`; teste `tests/analiseDocumentosDoDrive.test.mjs`). Se nenhum arquivo for lido, a mensagem diz quantos estão só no Drive e pede para conferir o compartilhamento da pasta.
- **Junto:** a barra da análise criou uma função `marcar` dentro de `analisarCaso` com o mesmo nome da trava do pedido de reenvio ao cliente; a trava deixava de funcionar. Renomeada para `andamento`, e o teste barra a repetição.
- **Como reconhecer de novo:** "não mandou nenhuma foto ou PDF" num caso que tem documentos na aba Documentos. Confira se os documentos têm arquivo ou só link. Se a nova mensagem falar em "só no Google Drive", o problema é o compartilhamento da pasta (ver o incidente da pasta do Drive).

## Incidente: peça do Itaú com restituição de R$ 0,00 e revisão de outra versão (31/10/2026)

- **Sintoma:** a nova versão da peça do Valmirio contra o Itaú saiu com "Restituição: R$ 0,00", valor da causa "R$ 0,00 + [valor do dano moral]" e texto genérico ("não há individualização completa dos descontos"), mesmo com o histórico de créditos e o extrato de empréstimos no caso. A revisão anexada falava de Banco Pan, Facta e R$ 966,31, que não estavam na peça.
- **Causa raiz:**
  1. O histórico de créditos do INSS (HISCRE) mostra os descontos só pela rubrica, sem banco. A ficha de fatos devolvia esses descontos sem contrato e sem banco. Em `separarParaPeca` (`contratosDoCaso.ts`), desconto sem banco é descartado quando há contratos de outros bancos (Pan, Facta) no extrato. Sobrou zero desconto.
  2. O contrato do Itaú veio sem o "início do desconto", então nem a estimativa pela parcela rodou.
  3. A revisão automática só rodava na 1ª versão (etapa "Criação inicial"). A versão pedida à mão não era revisada, e a revisão mais recente do caso era de uma versão antiga.
- **Correção:** Calculista na leitura (`src/services/contabilista.ts`). A ficha copia a rubrica de cada desconto e os meses cobertos. O código liga cada desconto ao contrato do HISCON pela família da rubrica, pela parcela e pelo período, e estima só os meses sem extrato. A planilha de cada banco é salva já na leitura. Sem descontos, a peça usa [valor a apurar], nunca R$ 0,00. Toda versão nova é revisada. A chave da leitura guardada subiu de versão (`VERSAO_FICHA = 2`, em `leituraUnica.ts`), então a ficha antiga, sem rubricas, não é reaproveitada. Teste que reproduz o caso: "produzirPeticao (caso Valmirio)" em `tests/esteiraPeca.test.mjs` (dava 0 no código antigo).
- **Como reconhecer de novo:** peça com R$ 0,00 ou "[valor a apurar]". Abra o "Dossiê da peça" → "Faltando ou a conferir": o Calculista diz quais descontos ficaram sem dono e por quê (parcela que não bate, dois bancos com a mesma parcela) e quais contratos não têm desconto, parcela ou início. Se o extrato de empréstimos (HISCON) não estiver no caso, junte-o e clique em "Ler os contratos".

## Incidente: demonstrativo do Itaú com R$ 0,00 "mesmo com todos os documentos" (31/10/2026, 2ª vez)

- **Sintoma:** depois da correção do Calculista, o demonstrativo do Valmirio contra o Itaú continuou com o contrato 632706066 sem data de inclusão, 0 meses e R$ 0,00. A peça dizia que "não foram apurados descontos individualizados" e citava do histórico de créditos só alguns valores "entre outros".
- **Causa raiz:** os documentos do caso estão todos como **link do Google Drive**. O Drive era lido (`lerArquivoDoDrive`, em `peticaoBuilder.ts`) com um pedido de **resumo** ("extraia... em tópicos curtos"), não de transcrição. Do extrato de empréstimos (HISCON) sobrava o cabeçalho (10 contratos, comprometimento, margem), sem a parcela, o início e a inclusão de cada contrato. Do HISCRE sobravam alguns valores. O resumo ficava gravado em `documents.content` e na memória `documento_leituras`, então gerar de novo repetia o mesmo texto. A transcrição integral (`PROMPT_TRANSCRICAO`) só valia para arquivo guardado no banco.
- **Correção:** um pedido de leitura só para todos os caminhos (`src/services/transcricaoDocumento.ts`): PDF e foto, do banco ou do Drive, são transcritos na íntegra, com todas as colunas. O rótulo novo é "[Transcrito por IA de ...]", e a memória do Drive tem prefixo novo (`drive-integral`). Resumos antigos de **extratos** (rótulo "[Extraído por IA de ...]" com extrato, INSS, consignado, empréstimo, rubrica ou benefício) são transcritos de novo na próxima leitura do caso (até 10 por vez). Os outros resumos (RG, comprovante) ficam como estão. Como o texto muda, a ficha do cliente é lida de novo e os contratos guardados são atualizados. Rótulo do demonstrativo corrigido: "A restituir (em dobro)", pelo Tema 929. Teste: `tests/transcricaoDocumento.test.mjs`.
- **Segunda causa (achada no teste em produção, mesmo dia):** com o extrato já transcrito, o Calculista achou o contrato do Itaú (parcela de R$ 43,64 desde 05/2021) e 12 descontos, mas a peça v6 ainda saiu com "[valor a apurar]". O extrato do INSS escreve o banco com o código na frente ("341 - BANCO ITAU SA"), e `nucleoBanco` (`contratosDoCaso.ts`) pegava o "341" como nome. O contrato ficava de fora como "outro banco", e o PAN e o C6 apareciam em planilhas duplicadas. Agora número sozinho não conta como nome do banco. No Calculista, a disputa de parcela igual compara o banco pelo núcleo, não pelo texto. Teste em `tests/contratosDoCaso.test.mjs`.
- **Terceira causa (mesmo teste):** a v7 já saiu com R$ 865,98 do Itaú, mas só com os meses de 01/2026 a 09/2026. A leitura dividia o espaço igualmente entre as fontes (200 mil caracteres / 23 fontes ≈ 8.700 cada), e cada histórico de créditos (~19 mil) e o extrato de empréstimos (43 mil) chegavam cortados. Agora `montarFontes` (`pecaDossie.ts`) dá a cada fonte o que ela precisa: as pequenas inteiras, depois os extratos do INSS, depois o resto (mínimo de 2 mil cada); total de 260 mil. `VERSAO_FICHA = 3` força a nova leitura.
- **Quarta causa (mesmo teste):** com os extratos inteiros, a IA tinha de devolver na ficha todos os descontos de 6 anos (centenas de linhas) e parou em 2021: o Itaú ficou só com 05 a 12/2021 e os outros bancos zeraram. Agora os descontos do histórico de créditos são lidos **em código** da transcrição (`src/services/hiscre.ts`: linha da competência + tabela de rubricas 216/217/268; crédito não pago não conta; competência repetida em dois históricos conta uma vez) e substituem os que a IA listou do histórico. Teste: `tests/hiscre.test.mjs`.
- **Como reconhecer de novo:** contrato no demonstrativo sem "Inclusão" e com 0 meses; ou, em Documentos, o texto de um extrato começando com "[Extraído por IA de" e em tópicos. Resolve com "Ler os contratos" no caso (relê os extratos) e depois "gerar nova versão".

## Incidente: Dra. Helena acusava "data de emissão futura" em datas já passadas (31/10/2026)

- **Sintoma:** na Mesa → "Análise dos documentos", pontos graves "possível alteração" como "Data de emissão futura (20/10/2026)" na procuração e "Data de emissão (16/04/2025) é futura" no RG, numa análise feita em 31/10/2026.
- **Causa raiz:** o relógio do CRM estava certo. O pedido de leitura à IA (`PROMPT_LEITURA_CRITICA`, em `analistaDocumentos.ts`) mandava apontar "datas impossíveis" sem informar a data de hoje, e a IA usava a data do próprio treinamento (anterior a 2025). Cada leitura fica guardada em `documento_leituras`, então o aviso errado voltava em toda nova análise. O "hoje" da conferência também usava UTC (às 21h de Brasília o UTC já está no dia seguinte).
- **Correção:** o pedido virou `promptLeituraCritica()`, que leva "HOJE É dd/mm/aaaa (horário de Brasília)". Em `cruzar`, um indício que fala em "futura" só vira ponto grave se alguma data dele for posterior a hoje (sem data no texto, vale a data de emissão lida). Isso limpa também as leituras já guardadas, sem precisar ler de novo. "Hoje" passou a ser o dia de Brasília (`hojeBrasilia`). Testes em `tests/negociadorAnalista.test.mjs` (os 3 de data falhavam no código antigo).
- **Como reconhecer de novo:** a IA comparando datas com uma data errada de "hoje". Todo pedido à IA que julga se uma data é passada, futura ou recente precisa trazer a data de hoje no texto.

## Incidente: lembretes de vencimento não chegavam no WhatsApp, e cobrança saía ao cliente sem autorização (17/11/2026)

- **Sintoma:** a equipe não recebia aviso de parcela vencendo ou vencida (ex.: parcela 2/4 de contrato vencida em 16/11 apareceu só na tela A Receber). Ao mesmo tempo, existiam réguas que mandavam cobrança direto ao cliente, sem juros e sem aprovação.
- **Causa raiz:** o único aviso interno (`financeiro:vencidos`, 7h) olhava só `financial_records` e mandava só por **Telegram**; parcelas de contrato (`parcelas`) e de proposta (`installments`) nunca entravam, e nada ia para o WhatsApp. As cobranças ao cliente vinham de `sendBillingReminders` (e-mail, 8h30) e de `generateWhatsappQueue` (fila que se envia sozinha).
- **Correção:** novo job `financeiro:vencimentos-escritorio` (8h e 12h) em `src/services/vencimentosEscritorio.ts`, que manda o resumo ao WhatsApp do escritório com multa e juros do dia e prepara a cobrança como rascunho para aprovação. Régua de e-mail removida do cron, bloco de cobrança removido da fila de WhatsApp e o envio automático da fila passou a ignorar `context = 'cobranca'`.
- **Como reconhecer de novo:** se o aviso não chegar, veja em `job_runs` (ou no painel de jobs) o `financeiro:vencimentos-escritorio`. O marco do dia fica em `sent_reminders` (`vencimentos_escritorio_AAAA-MM-DD`) e é liberado sozinho quando o envio falha. Confira também se a instância do WhatsApp está conectada.

## Incidente: "O tribunal recusou a conexão (HTTP 403)" ao salvar o login do TJES (18/11/2026)

**Sintoma:** em Configurações → Ligação com os tribunais, "Testar e salvar" no TJES — PJe 1º grau dava "Não foi possível falar com o tribunal agora: O tribunal recusou a conexão (HTTP 403) — o serviço pode exigir credenciamento. Nada foi salvo." O mesmo login tinha funcionado no teste de 17/11.

**Causa raiz:** o teste de 17/11 foi feito do computador do escritório. Da VPS, o TJES (CloudFront da Amazon) responde "403 ERROR — Request blocked" para qualquer endereço, até para o WSDL, antes do login. Ou seja, bloqueio do IP do servidor, não senha nem credenciamento. O eproc da JFES responde 200 da VPS.

**Correção:** ponte do escritório (ver [Monitoramento](10-monitoramento.md#ponte-do-escritório-para-o-tjes-desde-18112026)). A consulta ao TJES sai pelo computador do escritório (tarefa do Windows "CRM - ponte do TJES"). A tela mostra se esse computador está conectado.

**Como reconhecer de novo:** `curl -s -o /dev/null -w "%{http_code}" "https://pje.tjes.jus.br/pje/intercomunicacao?wsdl"` na VPS dá 403 e no computador do escritório dá 200. Se a tela disser "computador do escritório não está conectado": ligar o computador, abrir a sessão do Windows e conferir a tarefa (`Get-ScheduledTask 'CRM - ponte do TJES'`) e o log `%LOCALAPPDATA%\crm-ponte-escritorio\ponte.log`. "Servidor recusou a ponte (HTTP 401/503)" no log = chave diferente ou ausente em `MNI_PONTE_TOKEN`.

## Incidente: a TV do escritório não pedia o código para entrar (19/11/2026)

**Sintoma:** na TV Samsung (navegador Tizen), is.gd/tvleticia abria a tela antiga do painel, que pedia login, em vez de "Liberar esta TV" com o código e o QR. A Jessica: "não está entrando".

**Causa raiz:** o navegador da TV continuou usando o `tv.js` antigo guardado no cache. O log do nginx mostrava `GET /tv` da TV sem nenhum `GET /tv.js` depois do deploy e nenhum `POST /api/public/tv/parear`, enquanto um computador Windows gerava o código normalmente. A página `/tv` chamava `/tv.js` sem versão.

**Correção:** `/tv` e `/tv/liberar` passaram a sair com o script versionado pelo `BUILD_ID` (`/tv.js?v=...`), igual ao `index.html` (`src/app.ts`, `paginaTvVersionada`). Cada deploy vira um endereço novo de script e nenhum cache usa o antigo.

**Como reconhecer de novo:** `grep "/tv" /var/log/nginx/access.log | grep Tizen` mostra `GET /tv` sem `GET /tv.js?v=` logo depois, ou sem `POST /api/public/tv/parear`. Se a página já sai versionada e ainda assim falhar: na TV, fechar o navegador e abrir de novo, ou apagar os dados de navegação nas configurações do navegador da TV.

## Incidente: o botão Voltar/Menu do controle tirava a TV do painel (19/11/2026)

**Sintoma:** na TV Samsung, ao apertar o botão para abrir o menu, o navegador saía do painel ("quando eu clico em MENU ele sai"). O painel seguia vivo no servidor (leituras de `/api/tv/*` continuavam), só a página tinha sido deixada.

**Causa raiz:** no navegador da TV, o botão Voltar do controle volta o histórico do navegador antes de o painel tratar a tecla (o `preventDefault` no keydown não basta). O botão MENU físico de controles antigos é da própria TV (abre as configurações dela) e nenhuma página consegue capturá-lo.

**Correção:** `public/tv.js` põe uma entrada extra no histórico ao abrir (`history.pushState`); quando o navegador "volta", o evento `popstate` repõe a entrada e abre ou fecha o menu (`acaoVoltar`). Para abrir o menu, use Voltar ou o número 0, não o MENU da TV.

**Como reconhecer de novo:** no Playwright, `page.goBack()` na página `/tv` deve continuar em `/tv` com o menu aberto.

**Recaída no mesmo dia ("eu clico e ele fecha, nem consegui atualizar"):** a página não saía mais (o log mostrava `/api/tv/*` contínuo desde 15:23), mas o menu abria e fechava na hora. A Samsung entrega o mesmo aperto duas vezes (keydown 10009 e `popstate`), em qualquer ordem; a trava de 600 ms só cobria tecla-depois-popstate. Correção: `acaoVoltar` ignora qualquer Voltar até 1,2 s depois do anterior (`VOLTAR_MESMO_APERTO_MS`). Junto: "Atualizar agora" passou a recarregar a página (antes só os dados) e a TV confere a cada 5 min se saiu versão nova (`verificarVersao`, compara o `?v=` do `tv.js`) e recarrega sozinha. Teste no Playwright: `Escape` + `goBack()` e `goBack()` + `Escape` devem deixar o menu ABERTO.

**Segunda recaída ("não consigo mexer no menu, ele sai"):** o log mostrou a TV ainda na versão das 16:46 (sem a correção, que não se atualiza sozinha). Reforço: menu recém-aberto (menos de 1,5 s) não fecha com Voltar, para um aperto repetido atrasado. Diagnóstico: a TV manda as teclas que recebeu para `GET /api/tv/diagnostico` a cada 10 s e elas aparecem no log do servidor (`pm2 logs crm-juridico | grep tv-teclas`), com a versão do painel; o rodapé da TV mostra "versão HH:MM". Para ver qual versão a TV carregou: `grep Tizen /var/log/nginx/access.log | grep tv.js`. Se a TV ainda sair, ver se o controle manda outra tecla (mostrar `e.keyCode` na tela) e incluir em `teclaDe`.

## Incidente: "DataJud HTTP 429" ao sincronizar processo (23/11/2026)

- **Sintoma:** ao clicar em **Sincronizar agora** num processo, aparecia o aviso vermelho "DataJud HTTP 429". Em `monitoring_logs`, de 400 a 650 erros 429 por dia desde 10/11, e quase o mesmo tanto de "Timeout na consulta DataJud"; a classificação de processos marcava `dataJudLimitou: true`.
- **Causa raiz:** o **DataJud do CNJ está sobrecarregado**. O corpo da resposta 429 é do Elasticsearch deles (`es_rejected_execution_exception`: "active threads = 10, queued tasks = 1000"), e a mesma consulta deste computador (outro IP) também ficou sem resposta. Não é um bloqueio do CRM. Do nosso lado o problema piorava porque `runMonitoringJob` consultava os 136 processos toda hora, das 7h às 20h, repetindo em cada 429 e esperando 20s em cada timeout. Cada rodada durava ~1h43 (`job_runs`: 6.214.966 ms) e se sobrepunha à seguinte, insistindo num serviço que já estava recusando.
- **Correção:** freio único em `src/services/freioDataJud.ts` (uma consulta por vez, 2s entre elas; depois de 429 ou timeout, as automáticas param 15 min; 429 não é repetido); monitoramento em lotes de 25 (os sincronizados há mais tempo), sem rodada por cima de rodada e parando no primeiro limite; o botão manual tem prioridade e mostra mensagem em português com o horário para tentar de novo.
- **Como reconhecer de novo:** muitos `erro` com "sobrecarregado e recusando" ou "429" em `monitoring_logs` por hora; ou `monitoramento:processos` com `limitado: true` em `job_runs`. Para saber se é o CNJ: uma consulta com `curl` devolvendo `es_rejected_execution_exception` = sobrecarga do lado deles; não há o que corrigir no CRM além de esperar (o freio já faz isso). Se for constante mesmo com o CNJ normal, reduza o lote (`MONITOR_LOTE`) ou aumente o intervalo (`DATAJUD_INTERVALO_MS`) no `.env` da VPS. Rodada pulada com `pulado` = a anterior ainda estava em andamento (normal se uma rodada demorar).

## Incidente: processo do TJES chegava sem valor da causa (26/11/2026)

- **Sintoma:** processos lidos pela ligação com o TJES (MNI) tinham as partes completas, mas `legal_processes.valor_causa` ficava vazio em todos, e o valor também não passava para o caso.
- **Causa raiz:** no padrão MNI 2.2, o valor da causa vem como **elemento** `<valorCausa>` dentro de `dadosBasicos`. O leitor (`lerProcesso`, em `src/services/mni/cliente.ts`) só procurava um **atributo** `valorCausa="..."`. O teste usava um XML de exemplo no formato errado e por isso passava.
- **Correção:** o leitor aceita os dois formatos e ignora valor zero. Teste novo em `tests/mniPartes.test.mjs`. Na rodada seguinte, `guardarDadosDoProcesso` grava o valor no processo e no caso ligado, se o caso estiver sem valor.
- **Como reconhecer de novo:** `SELECT COUNT(*) FROM legal_processes WHERE source='mni' AND valor_causa IS NULL AND partes_json IS NOT NULL` alto depois de uma rodada do MNI.

## Incidente: proposta nova de quem já é cliente não aparecia na conversa (26/11/2026)

- **Sintoma:** a cliente tinha processo e ganhou uma proposta nova, mas a ficha da conversa no WhatsApp não mostrava a proposta (nem nº nem status), e *Enviar proposta* ficava desligado.
- **Causa raiz:** o painel (`public/whatsapp.js`) só buscava proposta quando o contato **não** era cliente, e a busca (`GET /chats/:phone/proposta`) só olhava o telefone da proposta ou do lead, nunca o `client_id`.
- **Correção:** busca única `propostaDoContato` em `src/routes/whatsapp-instance.ts` (telefone da proposta, do lead ou do cliente); `/context` devolve `propostas` do cliente; a tela lista "Proposta nº N · status" em Vínculos no CRM e libera Enviar proposta para cliente.
- **Como reconhecer de novo:** conversa de cliente com proposta ativa em Propostas e "Vínculos no CRM" só com processos.

## Incidente: TJES sem leitura por um dia inteiro, sem aviso (27/11/2026)

- **Sintoma:** de 26/11 às 19h14 até 28/11 de manhã, nenhuma intimação ou movimentação do TJES entrou pelo MNI. Em Configurações → Ligação com os tribunais, o TJES mostrava "O computador do escritório não está conectado". Ninguém foi avisado.
- **Causa raiz:** o TJES só é lido pelo computador do escritório (a ponte), porque o tribunal bloqueia o servidor. Os eventos do Windows mostraram a tampa do notebook fechada às 20h46 de 26/11, o notebook fora da tomada e a bateria acabando em 27/11. Ele voltou às 20h48 de 27/11 (Jessica confirmou: "o computador ficou desligado"). A ponte estava saudável: o registro dela simplesmente não tem linhas nesse período. A falha da rodada só era gravada em `mni_credenciais.ultimo_erro`, sem aviso.
- **Correção:** rotina `mni:vigia-ponte` (a cada 10 min, 7h–21h). Avisa a equipe uma vez por queda e roda a rodada de novo quando o computador volta (ver [Monitoramento](10-monitoramento.md#vigia-da-ponte-do-tjes-desde-28112026)). No notebook: deixar na tomada e configurar a tampa para "Nada a fazer" na tomada.
- **Como reconhecer de novo:** WhatsApp "O CRM não está conseguindo ler o TJES". Ou: `SELECT ultimo_ok_em, ultimo_erro, ultimo_erro_em FROM mni_credenciais WHERE sistema='tjes_pje1g'`, com `ultimo_erro_em` mais novo que `ultimo_ok_em`. No computador: `%LOCALAPPDATA%\crm-ponte-escritorio\ponte.log` sem linhas no período e eventos 506/42 (Kernel-Power) no log de Sistema do Windows.

## Incidente: login no computador "não entrava", no celular sim (29/11/2026)

- **Sintoma:** no computador, a pessoa digitava e-mail e senha e voltava para a tela de login. No celular entrava normal.
- **Causa raiz:** uma aba ou janela antiga do CRM continuava aberta no computador, com a sessão de antes (o servidor reiniciou às 3h36). O sino dessa aba consulta o servidor a cada 60 s, recebia 401 e o `logout()` dela apagava `crm_token` do navegador, **inclusive a sessão nova** aberta em outra aba. No log do nginx: `POST /api/auth/login 200` seguido de `GET /api/notifications 401` no mesmo segundo.
- **Correção:** `api()` em `public/app.js`. No 401, se o navegador tem salva uma sessão diferente da que a aba usou (outra aba entrou depois), a aba adota a sessão nova e tenta de novo uma vez, sem logout. O logout só apaga a sessão salva se for a mesma que expirou. Testes: `tests/sessaoEntreAbas.test.mjs`.
- **Como reconhecer de novo:** login aceito (200) no `access.log` do nginx seguido de um 401 de outra chamada no mesmo segundo, vindo do mesmo navegador. Na hora: fechar todas as abas do CRM e entrar numa só.

## Incidente: assistente de voz mostrava "JSON.parse: unexpected character" (29/11/2026)

- **Sintoma:** ao perguntar (falando ou digitando), o painel do assistente de voz mostrava, em inglês, "JSON.parse: unexpected character at line 1 column 1 of the JSON data" (Firefox). No Chrome a frase é outra ("Unexpected token '<'").
- **Causa raiz:** `public/vozAssistente.js` chamava `api('/voz/perguntar')`. Em `public/app.js`, `API = ''`, e cada chamada precisa levar o `/api`. O servidor devolvia a página 404 em HTML, e a leitura como JSON quebrava. Os testes não pegaram porque a página de teste simulava a resposta e o teste da tela conferia o caminho errado.
- **Correção:**
  - a chamada passou para `api('/api/voz/perguntar')`;
  - novo teste em `tests/vozAssistenteFrontend.test.mjs` confere que o caminho da tela é o mesmo da rota montada em `src/app.ts`;
  - mensagem técnica do navegador não vai mais para a tela: no lugar dela aparece, em português, "Não consegui consultar o CRM agora".
- **Como reconhecer de novo:** no `access.log` do nginx aparece `POST /voz/perguntar ... 404`, sem o `/api`. Para qualquer tela nova: a chamada é sempre `api('/api/...')`.

## Incidente: no Firefox o assistente de voz "ouvia" mas não respondia (29/11/2026)

- **Sintoma:** a Jessica falava, o painel mostrava "Ouvindo…" e depois voltava ao início, sem resposta. No `access.log` do nginx não chegava nenhum `POST /api/voz/...`.
- **Causa raiz:** o Firefox tem `SpeechRecognition`, mas o reconhecimento dele não devolve texto: abre o microfone e termina sem resultado. A tela usava esse reconhecimento sempre que existia.
- **Correção:**
  - o reconhecimento do navegador agora só é usado no Chrome e no Edge;
  - nos outros navegadores, a tela grava a fala (`MediaRecorder`), para no silêncio e envia para `POST /api/voz/falar`, que transcreve com o Whisper da Groq (`transcreverAudio`, o mesmo dos áudios recebidos) e responde;
  - frases que o Whisper inventa no silêncio ("Legendas pela comunidade Amara.org") viram "não entendi".
- **Como reconhecer de novo:**
  - fala sem resposta e nenhum `POST /api/voz/` no nginx: problema na tela ou no reconhecimento do navegador;
  - `POST /api/voz/falar` com resposta "Não consegui entender o áudio agora": olhar o log do PM2 (`[voz] transcrição falhou`), em geral a `GROQ_API_KEY` ou o limite da Groq.

## Incidente: assistente de voz mostrou texto técnico ("functions.areceber{...}") (29/11/2026)

- **Sintoma:** perguntando sobre o financeiro, o painel mostrou e falou um texto com chaves: `{"de":"2026-11-30"...} functions.areceber{...} {"fala":"Você quer consultar o financeiro? ... Qual dos dois?"...}`.
- **Causa raiz:**
  - o modelo, às vezes, escreve a chamada da ferramenta no texto em vez de usar o mecanismo de ferramentas;
  - a leitura do JSON pegava do primeiro `{` ao último `}` e falhava, então o texto cru ia para a tela;
  - o prompt não proibia perguntar de volta numa pergunta ampla.
- **Correção** (`src/services/assistenteVozIa.ts`):
  - `chamadasVazadas()` lê do texto as consultas escritas (aceita nome sem `_`, como "areceber") e as executa de verdade;
  - `objetoComFala()` acha só o objeto JSON que tem `"fala"`;
  - texto com chaves ou `functions.` nunca é falado nem mostrado;
  - o prompt manda consultar tudo numa pergunta ampla (no financeiro, a receber e a pagar do mês) e nunca escrever ferramenta no texto.
  - Testes em `tests/assistenteVozIa.test.mjs` com o texto exato do print.
- **Como reconhecer de novo:** resposta com chaves, aspas ou `functions.` na tela. Ver o log `[voz] ia ok ... consultas:`: se vier "nenhuma" para uma pergunta que precisava de dados, o modelo não chamou as ferramentas.

## Incidente: assistente de voz com valores a receber diferentes da tela e ouvindo a TV (29/11/2026)

- **Sintomas** (Jessica):
  - "não acha os valores corretos a receber, não mostra os atrasados";
  - "cai o tempo todo";
  - "ela está ouvindo a televisão".
- **Causas:**
  1. O assistente usava a conta de a receber do WhatsApp, e não a da tela. Para novembro, ela dava R$ 1.030, contra R$ 1.430 na tela (faltava o dativo disponível), e não trazia o recebido (R$ 8.039), o total em aberto (R$ 25.273,90) nem os atrasados por cliente.
  2. A gravação considerava fala qualquer som acima de um nível fixo. Com a TV ligada, gravava a TV, o Whisper transcrevia e vinham respostas "não entendi" em sequência (dezenas de `POST /api/voz/falar` de 112 bytes no nginx).
- **Correções:**
  1. `aReceber` em `assistenteVozMysql.ts` usa `montarAReceber` + `filtrarAReceber` + `kpisAReceber`, igual a `GET /api/financial/a-receber`.
  2. Na tela:
     - mede o ruído de fundo e usa limiares relativos a ele;
     - deixa `autoGainControl: false`;
     - descarta 12 s de som sem pausa (a Jessica não quer segurar o microfone).
- **Como reconhecer de novo:**
  - resposta de financeiro diferente da tela: comparar `kpisAReceber` do mês com o que a IA recebeu (log `[voz] ia ok ... consultas: a_receber`);
  - muitos `POST /api/voz/falar` curtos (cerca de 112 bytes) em sequência: som de fundo.

## Incidente: "Gerando... etapa 2 de 9" parada por quase 20 minutos (30/11/2026)
- **Sintoma:** depois de subir uma pasta inteira no card da cliente (cerca de 28 PDFs novos), "Ler os contratos" e "Gerar a peça" ficaram de 18 a 20 minutos em "Dra. Helena lendo os documentos". Terminaram sozinhas, sem erro.
- **Causa raiz:** antes da leitura geral, `fontes()` (`src/services/esteiraPecaMysql.ts`) transcreve pela IA cada PDF ou imagem sem texto (até 30), **um por vez**. Pelo `documento_leituras`, foram 17 minutos de transcrições em fila (de 10 s a 4 min 19 s cada) e só 1 minuto da leitura (ficha de fatos). O servidor ficou ocioso, só esperando a IA.
- **Correção:** `emParalelo` (`src/services/leituraUnica.ts`) transcreve até 4 arquivos ao mesmo tempo (`TRANSCRICOES_JUNTAS`), mantendo a ordem das fontes. `lerUmaVez` junta pedidos do mesmo conteúdo em curso: cópias do mesmo PDF na pasta vão uma vez só para a IA. Testes em `tests/leituraEmParalelo.test.mjs`.
- **Como reconhecer de novo:**
  - o servidor está parado (`uptime` baixo) enquanto a barra não anda;
  - `SELECT ref, fonte, created_at FROM documento_leituras ORDER BY id DESC LIMIT 40` mostra transcrições chegando uma a uma;
  - a segunda geração dos mesmos documentos é rápida, porque as transcrições ficam guardadas pelo conteúdo.

## Incidente: TJES desligado sozinho, sem andamentos de 29/11 a 09/12 (09/12/2026)

- **Sintoma:** nada novo do TJES (1º grau, Turma Recursal) na Caixa de entrada desde 28/11; em Configurações → Ligação com os tribunais o TJES aparecia desligado, com o erro "Erro ao realizar login via MNI. Stack must not be null". A Dra. percebeu como "não recebo nada do 2º grau, em recurso".
- **Causa raiz:** essa mensagem é uma falha interna do servidor do PJe, não senha errada. Mas `ehRecusaDeLogin` (`src/services/mni/cliente.ts`) tratava como recusa qualquer mensagem com a palavra "login", e a rodada desliga o sistema (`ativo = 0`) para não bloquear a senha. Agravante: o DataJud, a outra fonte, está com o TJES parado desde 20/07/2026 e sobrecarregado (429), então nada chegou por fonte nenhuma, só o DJEN.
- **Correção:** falha interna do tribunal (`must not be null`, `NullPointer`, `Internal Server Error`, `erro interno`, `timeout`) não é recusa de login: registra o erro e tenta de novo na próxima rodada. Recusas de verdade (`loginFailed`, senha, bloqueada, não cadastrado, inválido) continuam desligando. Teste em `tests/mniTribunais.test.mjs`. Credencial religada no banco depois do deploy.
- **Como reconhecer de novo:** sistema desligado em Ligação com os tribunais com mensagem que não fala de senha nem usuário. Conferir `SELECT sistema, ativo, ultimo_erro, ultimo_erro_em FROM mni_credenciais`; se for falha interna, religar (`UPDATE mni_credenciais SET ativo = 1 WHERE sistema = ...`) e acompanhar a próxima rodada (7h10, 11h10, 15h10, 19h10). Recurso (Turma Recursal e 2º grau) do TJES só chega com o login do **PJe 2º grau** (`tjes_pje2g`) salvo, que é outra senha.

## Incidente: tela de login "piscando", entrava e voltava sozinha (09/12/2026)

- **Sintoma:** no navegador do computador do escritório, a pessoa entrava e a tela voltava ao login várias vezes por segundo. No registro do nginx: `POST /api/auth/login 200`, as telas carregando (`/api/tarefas`, `/api/dashboards/cockpit`), depois `GET /api/notifications 401` e `POST /api/push/subscribe 401`, e de novo `passkey/login/options` e `login`.
- **Causa raiz:** em `api()` (`public/app.js`), um único 401 em qualquer chamada, mesmo de fundo (sino, alertas do navegador), fazia logout na hora, sem conferir com o servidor. Nesse dia o disco C: do computador estava 100% cheio, e o navegador não conseguia guardar a sessão (`localStorage`). As chamadas de fundo saíam com um token que não era o da sessão viva e derrubavam o login. Com um token novo, as mesmas rotas respondiam 200 no servidor.
- **Correção:** antes de sair por causa de um 401, a tela confere `GET /api/auth/me` com o token atual. Se a sessão estiver viva, só aquela parte falha e a pessoa continua logada. Se a aba entrou de novo durante a chamada, ela tenta com o token novo. Ler ou gravar a sessão no navegador não quebra mais o login (`guardarSessao()`, com try/catch; a sessão fica em memória na aba). Enter repetido no login manda um pedido só. Testes em `tests/sessaoEntreAbas.test.mjs`.
- **Como reconhecer de novo:** procurar no `access.log` o IP da pessoa com `POST /api/auth/login 200` repetido em poucos segundos, seguido de 401 em rota de fundo. Conferir o espaço livre do disco do computador (no PowerShell, `Get-PSDrive C`) e fechar abas antigas do CRM. Se o 401 vier do `/api/auth/me`, a sessão caiu de verdade (senha trocada, acesso desativado ou "sair de todos").

## Incidente: "TJES perdendo conexão o tempo todo" (aviso da ponte a cada piscada, 10/12/2026)

- **Sintoma:** o programa CRM Jurídico mostrava várias vezes por dia "A ponte do TJES perdeu a conexão". Parecia que o TJES caía o tempo todo.
- **Causa raiz:** o TJES respondia normal (122 consultas com HTTP 200 na manhã de 10/12). O que caía era a ligação entre o computador do escritório e o CRM, por pouco tempo, e o programa (`desktop/main.js`) avisava **na primeira falha**. As falhas vinham de:
  - **deploy do CRM:** cada deploy reinicia o app, e o nginx devolve 502 por uns 30 s (3 deploys em 10/12 de manhã);
  - **Wi-Fi e internet do escritório:** 12 quedas do Wi-Fi em 3 dias. O IP público mudou duas vezes em 10/12 (o roteador reconectou). Quedas de 50 s a 2 min, todos os dias, desde 18/11;
  - **computador desligado ou sem bateria à noite** (07/12 e 08/12: suspensão por bateria; 10/12: ligado só às 08h33). A rodada das 7h10 falhou, e o vigia (`mni:vigia-ponte`) avisou no WhatsApp e leu o TJES de novo quando o computador voltou. Isso funcionou como previsto.
- **Correção:** a regra `criarAvisoDaPonte` (`desktop/regras.js`, testes em `tests/programaDesktop.test.mjs`) só avisa depois de **5 min seguidos** sem contato, uma vez por queda, e avisa "voltou" quando a ponte volta. Entrou no programa 0.2.1, que precisa ser reinstalado.
- **Como reconhecer de novo:**
  1. Leia `%LOCALAPPDATA%\crm-ponte-escritorio\ponte.log` no computador do escritório. "pedido … → HTTP 200" quer dizer que o TJES responde. "sem contato com o CRM (HTTP 502)" no horário de um deploy (`gh run list`) é o reinício. "timeout", "ECONNRESET" ou "UND_ERR_CONNECT_TIMEOUT" é a rede.
  2. No servidor, `grep mni-ponte/pedidos /var/log/nginx/access.log | awk '{print $1}' | sort | uniq -c`: vários IPs no mesmo dia indicam a internet do escritório reconectando.
  3. No Windows, as quedas do Wi-Fi ficam no log `Microsoft-Windows-WLAN-AutoConfig/Operational`, evento 8003.
  4. A última leitura boa do TJES fica em `mni_credenciais.ultimo_ok_em`.

## Incidente: processo trabalhista com a cliente "ré" e temperatura invertida (12/12/2026)

- **Sintoma:** no Termômetro, ação trabalhista ganha aparecia como **fria** ("Decisão contra nós — cliente é ré"), e ação que virou no recurso aparecia como perdida.
- **Causa:**
  1. Na conferência da OAB de 04/12, o lado da cliente foi lido da página do **recurso**. Quando a empresa recorre, ela aparece como "recorrente" (polo ativo) e o trabalhador como "recorrido". Dois processos ficaram com a cliente como ré: o 0000343-93.2025.5.17.0010 e a homologação de acordo 0001227-12.2026.5.17.0003.
  2. A regra automática lê "improcedência" seguida de "provimento em parte" como derrota, mesmo quando quem recorreu foi a cliente e ela ganhou parte no recurso.
- **Correção:** `polo_cliente` e `process_parties` corrigidos. Os 29 processos trabalhistas da OAB foram revisados pelo DJEN, com `temperatura_confianca = 'manual'` e a chance de êxito no motivo. A rotina `processos:classificar` agora mantém a revisão até sair decisão mais nova (`temperaturaComRevisao`). Backup: `/root/backups/oab-trt17-revisao-20261212.sql`.
- **Como reconhecer e resolver:**
  - Na Justiça do Trabalho, a cliente quase sempre é a **reclamante** (polo ativo). Se aparecer "cliente é ré", confira se não foi a empresa que recorreu.
  - Para revisar a temperatura de um processo, siga a skill `consultar-oab-tribunal`.

## Incidente: "Unexpected token '<', "<html> <h"... is not valid JSON" na tela (17/12/2026)

- **Sintoma:** aviso vermelho com esse texto técnico, por exemplo ao sincronizar um processo. Às 19h15 de 17/12/2026, o sincronizar do processo 85 e a ponte do TJES receberam 502.
- **Causa:** toda publicação reinicia o CRM (`pm2 restart`) por alguns segundos. Nesse intervalo, o nginx devolve a página **502 em HTML**, e a função `api()` da tela fazia `res.json()` direto: o navegador mostrava o erro de leitura em vez de uma mensagem. O deploy das 19h15 era de um commit **só de documentação** (524a947), que nem precisava reiniciar o CRM.
- **Correção:**
  1. `api()` em `public/app.js` lê a resposta como texto e só depois converte. Com 502, 503 ou 504 sem JSON, ou com a conexão caída, uma **leitura (GET)** espera e tenta de novo até 3 vezes (2,5 s, 5 s e 7,5 s). Uma **ação (POST/PUT/DELETE)** nunca é repetida sozinha e mostra "O CRM estava sendo atualizado e este pedido pode não ter terminado. Confira e tente de novo". Testes: `tests/apiReinicioServidor.test.mjs`.
  2. `.github/workflows/deploy.yml`: se nada mudou fora de `docs/` e `*.md` desde o **último deploy completo** (marcado em `~/.ultimo-deploy-completo` na VPS), o deploy só atualiza os arquivos e **não reinicia** o CRM. O servidor lê o manual a cada pedido (ponte do Obsidian, `/api/claude/rotas`).
- **Como reconhecer e resolver:**
  - Se a mensagem voltar, veja se coincide com um deploy (`gh run list`) e com 502 em `/var/log/nginx/access.log` na VPS.
  - Se não coincidir, é outra rota devolvendo HTML: procure "Resposta não-JSON" em Escritório virtual → Dr. Bento → Erros do sistema.
  - Para forçar um deploy completo com reinício, apague `~/.ultimo-deploy-completo` na VPS (como `crmapp`) e rode o workflow de novo.

## Incidente: fichas de cliente erradas criadas pelo DJEN e pelo pré-cadastro de e-mail (21/12/2026)

- **Sintoma:** ao revisar as fichas para 2027, apareceram:
  1. uma ficha "EM SEGREDO DE JUSTIÇA" com 7 processos de pessoas diferentes;
  2. empresas, INSS e "SIGILO" como clientes ativos, sem processo, caso ou contrato;
  3. pessoas cadastradas como empresa (PJ);
  4. a parte contrária como cliente no 5019672-27.2026.8.08.0024;
  5. 17 demandas dativas com número que nunca viraram processo, deixando a ficha do assistido vazia.
- **Causa:**
  1. Em 06/2026, a descoberta pela OAB no DJEN aceitava o texto "EM SEGREDO DE JUSTIÇA"/"SIGILO" como nome e escolhia a 1ª parte (às vezes a empresa ré).
  2. A heurística antiga de empresa casava "SANTOS" com S.A. e "MELO" com ME.
  3. O pré-cadastro avulso por e-mail (30/08/2026, `backfillClientesEmailMovimentacao.ts`) criou a parte do e-mail como prospecto, sem saber o lado.
  4. A demanda dativa não criava o processo.
- **Correção:**
  1. Os 5 processos da ficha "EM SEGREDO" foram ligados ao representante adulto que a Dra. representa (`process_parties.nossa_parte`), e os dativos 37 e 40 também.
  2. Os processos 96 e 108 ficaram sem cliente, porque estão em segredo total; a Dra. indica de quem são.
  3. 15 fichas órfãs ficaram `inativo`, com observação, sem apagar.
  4. 8 pessoas passaram de PJ para PF.
  5. O Rian (processo 223) e a Jenifer (parte contrária) ficaram inativos; o processo 223 foi arquivado.
  6. 16 demandas dativas foram ligadas a processos (14 novos). Os números errados das demandas 4, 17 e 36 foram corrigidos pelo dígito verificador; o 36 foi confirmado no TJES.
- **No código:**
  - `ehNomeOculto` recusa nome escondido;
  - `dativoNoProcesso` roda antes de cada MNI;
  - o quadro do e-mail sugere cliente só pela demanda dativa;
  - aba Clientes → Fichas incompletas.
- **Como reconhecer e resolver:**
  - Ficha com nome que não é de pessoa ("SEGREDO", "SIGILO", empresa ré) e vários processos: veja `process_parties` com `nossa_parte = 1` de cada processo e religue ao adulto representado.
  - Processo que o tribunal lista com outros advogados e sem a Dra.: pergunte se é cliente antes de manter.

## Incidente: estorno de Pix sumia na importação do extrato (21/12/2026)

- **Sintoma:** Pix estornado aparecia no CRM como gasto, sem a devolução. Foram 3 casos em 2026 (mar e set).
- **Causa:** o Nubank usa no estorno o mesmo Identificador do Pix original. O importador (`importStatement`) tomava o estorno por linha repetida e o descartava.
- **Correção:** o estorno (entrada cuja descrição começa com "Estorno") é gravado com `bank_ref = <identificador>#estorno`. Reimportar continua sem duplicar. Teste em `tests/bankStatementImport.test.mjs`.
- **Como reconhecer:** um Pix de saída com um "Estorno - ..." no mesmo dia no extrato do banco, e só a saída no CRM.

## Incidente: importação da fatura do cartão parava com "Duplicate entry" (21/12/2026)

- **Sintoma:** ao importar a fatura Nubank de jul/2026, a importação parou no meio com `Duplicate entry ... for key 'uq_card_row_hash'`. As linhas anteriores ficaram gravadas e o resto não.
- **Causa:** a "impressão digital" de cada linha (`row_hash`) era data + loja + valor + mês da fatura. Duas compras idênticas no mesmo dia (mesma loja, mesmo valor) davam o mesmo hash.
- **Correção:** `importCardStatement` numera as repetições dentro do arquivo; a 1ª mantém o hash antigo (não duplica o que já entrou) e a 2ª em diante leva `|2`, `|3`. Teste em `tests/cardStatementImport.test.mjs`.
- **Se acontecer de novo:** reimportar o mesmo CSV completa o que faltou; o que já entrou é pulado.

## Incidente: resposta da Dra. não aparecia na conversa do WhatsApp (22/12/2026)

- **Sintoma:** em algumas conversas, nada novo aparecia no CRM; mensagens nossas ficavam sempre com um ✓ só; envio que falhava dizia "Instância desconectada".
- **Causa:**
  1. `GET /chats/:phone` trazia as 300 mensagens mais **antigas** (`ORDER BY msg_time ASC LIMIT 300`): 7 conversas, 2.824 mensagens escondidas.
  2. O webhook assinava `message_status`, evento que não existe: 1.285 mensagens em 30 dias sem status.
  3. Mensagem que chegava durante o deploy (502) ou com a conexão caída não era reenviada: 61 fora do CRM nas 40 conversas mais recentes.
- **Correção:** ordem invertida, `messages_update`, espelho a cada 3 minutos (`espelhoWhatsapp.ts`) e motivo real da falha.
- **Como reconhecer e resolver:** compare com o celular. Se faltar mensagem, veja se a rotina `whatsapp:espelhar` está rodando (Configurações, rotinas) e se `GET /webhook` da Uazapi lista `messages_update`.

## Incidente: conexão Google cai 7 dias depois de cada reconexão (identificado em 22/12/2026)

- **Sintoma:** `invalid_grant` em `agenda:sync-*`, `parceria:sync-gmail`, `producao:pastas-drive` e `monitoramento:processos-email`.
- **Causa:** o histórico de `job_runs` mostra a queda 7 dias depois de cada reconexão (13→20/11, 17→24/11, 08→15/12). É a regra do Google para aplicativo OAuth em modo de teste ("Testing"). Falta confirmar no console do Google.
- **Correção (Jessica, no console do Google):** projeto do CRM → tela de consentimento OAuth → Publicar aplicativo. **Só depois** reconectar cada conta.
- **Como reconhecer:** agrupe `job_runs` por dia; se a queda vier 7 dias depois da volta, é isto.

## Incidente: botão da Lívia por cima do botão de salvar das janelas (corrigido em 22/12/2026)

- **Sintoma:** no tablet e no celular, em janelas como Novo cliente, Novo prazo e Nova receita, o botão redondo da Lívia ficava em cima de "Cadastrar", "Criar prazo" ou "Lançar".
- **Causa:** o botão fica fixo no canto, acima de tudo (`z-index` 190), e a janela no celular sobe da base da tela.
- **Correção:** `body:has(#modal:not(.hidden)) .voz-botao { display: none; }` em `public/styles.css`; o botão volta ao fechar a janela.
- **Como reconhecer:** `node .claude/skills/previa-visual/auditar-paginas.mjs` acusa "flutuante-cobre" em `janela/...`.

## Incidente: tabelas cortadas e desalinhadas no monitor em pé e em notebook (corrigido em 22/12/2026)

- **Sintoma:** no monitor vertical (1080 px de largura) a coluna "Processo" sumia à direita e as descrições quebravam em 4 linhas; entre 1024 e 1439 px as tabelas ficavam mais estreitas e centralizadas, fora do alinhamento dos indicadores e filtros acima.
- **Causa:** regra antiga em `public/styles.css` (`.card { width: 85% !important; margin: auto }` de 1024 a 1439 px e 90% de 768 a 1023 px), mais `overflow: hidden` no cartão, que cortava a tabela em vez de rolar.
- **Correção:** regra removida; no computador o cartão rola na horizontal quando a tabela não cabe; até 1366 px as células ficam mais justas.
- **Como reconhecer e resolver:** `node .claude/skills/previa-visual/auditar.mjs <pasta> - 1080x1920` acusa "passa-da-tela". Procure no CSS largura em % ou `margin: auto` em `.card`.

## Incidente: "Cannot set properties of null (setting 'innerHTML')" ao trocar de aba (corrigido em 22/12/2026)

- **Sintoma:** ao tocar numa aba do Financeiro, Dashboards, Dativo, Controladoria ou Documentos logo depois de outra, a aba nova aparecia só com essa mensagem (visto no celular em "A Receber").
- **Causa:** a aba anterior terminava de carregar depois da troca, procurava os seus elementos (já apagados) e o erro era escrito no lugar da aba nova.
- **Correção:** `abrirAba()` em `public/app.js`: cada aba desenha numa área nova; o que a anterior terminar depois cai numa área descartada, e ela não mexe mais no botão de ação da aba nova.
- **Como reconhecer:** a mensagem some ao clicar de novo na mesma aba. Tela nova com abas deve usar `abrirAba`.

## Incidente: valor de "A Receber" cortado à direita ("parceira R$ 8.275,1…") (corrigido em 22/12/2026)

- **Sintoma:** nos cartões de Financeiro → A Receber, a linha "total … · parceira …" saía cortada.
- **Causa:** a linha ia dentro do número grande, que não pode quebrar linha (`white-space: nowrap`), num cartão com `overflow: hidden`.
- **Correção:** `kpi()` ganhou o 4º parâmetro (linha de apoio, `.kpi-sub`), fora do número.
## Incidente: "prompt() is not supported" no programa para Windows (22/12/2026)

- **Sintoma:** no programa para Windows (Electron), Escritório virtual → Mensagens para aprovar → **Descartar** não fazia nada e o CRM registrava `Error: prompt() is not supported` (tela `#escritorio`). Na aba Metas (OKR), "mudar meta" quebrava do mesmo jeito.
- **Causa:** o Electron não implementa `window.prompt()` (o `confirm()` e o `alert()` funcionam). Dois botões usavam `prompt()`: o motivo do descarte (`public/escritorio.js`) e a meta do trimestre (`public/okr.js`).
- **Correção:** ajudante `pedirTexto(titulo, rotulo, valorInicial)` em `public/app.js`, uma janela própria por cima do modal aberto, que devolve o texto ou `null` (Cancelar, Esc ou clique fora). Cancelar o motivo agora **não** descarta; antes, cancelar descartava sem motivo. O teste `tests/semPromptNoFrontend.test.mjs` barra `prompt(` em `public/*.js`.
- **Como reconhecer e resolver:** erro com "prompt() is not supported" ou botão que não abre a pergunta só no programa: troque o `prompt()` por `await pedirTexto(...)`.

## Incidentes da varredura de 23/12/2026

### Prova do backup derrubava o CRM todo domingo (sem prova desde 22/11)
- **Sintoma:** `backup:prova-de-restauracao` sem registro em `job_runs` desde 22/11; o Dr. Bento seguia verde no Escritório virtual. No registro do sistema (`journalctl -k`): `Out of memory: Killed process ... (node /home/crma)` no domingo 20/12 às 03:36, com 3 GB.
- **Causa raiz:** a cópia passou de 1 GB (mídias do WhatsApp). A prova fazia `downloadBuffer()` do MEGA (1 GB na memória), decifrava em outra cópia e o sistema operacional matava o processo do CRM no meio. O CRM reiniciava e nada era gravado. Além disso, quando a prova falhava, `runRestoreCheckAndNotify` devolvia `{ ok: false }` sem lançar, e o `runJob` gravava "ok".
- **Correção:** `src/services/restoreService.ts` baixa em fluxo para um arquivo temporário, decifra e restaura em fluxo (`abrirBackupEmFluxo` + `executarSqlEmFluxo`): só o comando atual fica na memória. Limite de 90 min. Falha ou demora vira erro crítico da rotina, com aviso no sino.
- **Como reconhecer:** CRM reiniciando de madrugada no domingo, `pm2 describe crm-juridico` com reinícios, `journalctl -k | grep -i oom`. Rodar à mão, fora do CRM: `cd /home/crmapp/app && sudo -u crmapp npm run restore:test:prod`.

### Código malicioso pelo nome do lead (XSS)
- **Sintoma:** nenhum ataque visto; achado na revisão. O nome que chega pelo formulário do site, o nome do contato no WhatsApp, as movimentações do tribunal e os eventos do Google eram postos no HTML da tela sem escape.
- **Causa raiz:** interpolação `${x.name}` direto no HTML em cerca de 70 pontos de `public/app.js`, e o ajudante `field()` (todos os formulários) sem escape no `value` e nas opções. Como o token de sessão fica no `localStorage`, um `<img onerror>` no nome do lead podia levar a sessão de quem abrisse o lead.
- **Correção:** `esc()` em todos esses pontos e dentro de `field()`; tirados os `esc()` de quem já passava escapado para `field()` (sairia `&amp;`).
- **Trava:** `tests/travasDeSeguranca.test.mjs` falha se um campo de texto de fora entrar numa linha de HTML sem `esc()`, ou se alguém escapar antes de `field()`.

### Financeiro respondia a estagiário, parceiro e comercial
- **Sintoma:** achado na revisão; hoje só há usuários admin e advogado ativos.
- **Causa raiz:** o menu (`NAV_BY_ROLE`) escondia o financeiro, mas as rotas só exigiam `requireStaff`.
- **Correção:** `requireFinanceiro` (admin, advogado, staff) nas 13 rotas de dinheiro em `src/app.ts`. Teste `tests/permissaoFinanceiro.test.mjs`.

### Conversa do WhatsApp na ficha de outro cliente
- **Causa raiz:** `findClientByPhone` (webhook e instância) ligava o 1º cliente com os mesmos 8 últimos dígitos, de qualquer DDD.
- **Correção:** regra única em `src/utils/telefone.ts` (final e DDD iguais; ficha sem DDD só se for a única; mesmo número em duas fichas fica na mais antiga). Faltam as outras cópias (cartão #312).

### Caractere invisível desligava duas regras
- **Sintoma:** o briefing da audiência mandava RG, CPF e CNH para a IA ler; o robô do PJe-JT pegava a 1ª opção de rádio em vez da marcada.
- **Causa raiz:** o caractere 0x08 (backspace) no lugar de `\b` nas regex de `briefingAudienciaRegras.ts:30` e `pjeJt/clientePjeJt.ts:67`.
- **Trava:** `tests/travasDeSeguranca.test.mjs` barra caractere de controle em `src/` e `public/`.

### Rotinas sem agente no Escritório virtual
- **Sintoma:** Google parado e a sala não mostrava; o Dr. Fábio apontava a régua de cobrança desligada em 17/11.
- **Causa raiz:** 13 rotinas criadas depois do mapa não estavam no `jobs` de nenhum agente (`src/services/escritorioVirtual.ts`).
- **Trava:** `tests/escritorioRotinasDosAgentes.test.mjs` (toda rotina tem dono; nenhum agente aponta rotina inexistente).

## FAQ

**Como sei se um problema é "conhecido" ou preciso investigar do zero?** Procure o sintoma nesta página primeiro (Ctrl+F). Se não achar, siga a disciplina do CLAUDE.md (comportamento esperado → encontrado → causa provável → arquivos → risco → verificação) e, ao corrigir, **volte aqui e adicione a entrada**.

**Quem decide se algo vira entrada de Runbook?** Qualquer correção de bug real em produção — não é opcional, é regra do CLAUDE.md deste repositório desde 04/09/2026.

## Links relacionados
- [Onde tudo roda](13-infraestrutura.md) — infraestrutura por trás de todo incidente aqui
- [Monitoramento automático](10-monitoramento.md)
- [Processos e prazos](04-processos.md)
- [Ferramentas e acessos](16-ferramentas-acessos.md)

### Peça gravada pelo Claude não aparece no protocolo ("esta ação ainda não tem peça") — 11/12/2026
- **Sintoma:** a Dra., pelo Claude com o MCP, gravou a peça pela API e veio:
  - `POST /api/documents` recusava `title` ("O nome é obrigatório");
  - sem `folder`, a peça caía em "outros";
  - o `crm_preparar_protocolo` dizia que a ação não tinha peça.

  Ela trocou a pasta para "processos" e regravou, e funcionou.
- **Causa raiz:** a pasta não era o problema, porque o kit não olha pasta. Havia três causas:
  1. a rota só lia `name`;
  2. a peça subiu como **arquivo .md** (sem `content`), e o kit só monta a peça a partir de Word, PDF ou texto;
  3. o kit só reconhecia nomes começando com "Petição Inicial", e as minutas do Claude se chamavam "Inicial - Cliente x Banco (minuta…)".

  A regravação que funcionou mandou o texto em `content`.
- **Correção:**
  - `title` vale como `name`;
  - sem pasta válida, petição, peça e minuta vão para "processos" (`pastaPadrao`);
  - arquivo .md/.txt também vira `content` (`textoDoArquivo`);
  - o kit monta a peça de um arquivo de texto (`loteProducaoMysql.ts`);
  - "Inicial - …" é petição (`classificarDocumento`).

  Testes em `tests/documentosPeloClaude.test.mjs` e no ponta a ponta `tests/protocoloPeloClaudeHttp.test.mjs`.
- **Se acontecer de novo:**
  1. veja o documento no banco (`name`, `folder`, `mime`, `content` nulo?);
  2. o caminho certo é `crm_preparar_protocolo` com `texto`.

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 23/12/2026 | Claude | +6 incidentes da varredura: prova do backup derrubando o CRM (memória), XSS pelo nome do lead, financeiro aberto pela API, WhatsApp na ficha errada, caractere invisível, rotinas sem agente |
| 22/12/2026 | Claude | +1 incidente: botão da Lívia por cima do botão de salvar das janelas (tablet e celular) |
| 22/12/2026 | Claude | +3 incidentes: tabelas cortadas no monitor em pé (cartões a 85%), erro ao trocar de aba rápido, valor do A Receber cortado |
| 22/12/2026 | Claude | +1 incidente: conexão Google cai a cada 7 dias (aplicativo em modo de teste) |
| 22/12/2026 | Claude | +1 incidente: WhatsApp sem as mensagens novas em conversa longa, sem entrega e com perda no deploy |
| 21/12/2026 | Claude | +1 incidente: estorno de Pix descartado como duplicado na importação do extrato |
| 21/12/2026 | Claude | +1 incidente: importação da fatura do cartão parava com "Duplicate entry" em compras idênticas no mesmo dia |
| 21/12/2026 | Claude | +1 incidente: fichas erradas do DJEN ("EM SEGREDO DE JUSTIÇA", empresas, PJ trocado), parte contrária como cliente e dativos sem processo |
| 17/12/2026 | Claude | +1 incidente: "Unexpected token '<'" durante a reinicialização do deploy; leitura tenta de novo e deploy só de documentação não reinicia |
| 12/12/2026 | Claude | +1 incidente: trabalhista com a cliente "ré" (lado lido do recurso) e temperatura invertida; temperatura revisada pela equipe |
| 10/12/2026 | Claude | Incidente: prazos falsos de "Cumprir / manifestar" (prazo de outra parte lido como nosso); regra corrigida e prazos ajustados |
| 09/12/2026 | Claude | Incidente: CRM com tela vazia no navegador e no programa (Cache Storage do service worker corrompida; sw.js sem cópia do site) |
| 09/12/2026 | Claude | Incidente: tela de login piscando (401 de fundo fazia logout; disco do computador cheio) |
| 10/12/2026 | Claude | Incidente: "TJES perdendo conexão" era o aviso da ponte a cada deploy ou piscada do Wi-Fi; agora só depois de 5 min (programa 0.2.1) |
| 09/12/2026 | Claude | Incidente: TJES desligado sozinho por falha interna do PJe confundida com senha recusada |
| 30/11/2026 | Claude | Incidente: geração da peça parada ~20 min na leitura (PDFs transcritos um por vez; agora 4 ao mesmo tempo) |
| 29/11/2026 | Claude | Incidente: login no computador não ficava (aba antiga apagava a sessão nova) |
| 28/11/2026 | Claude | Incidente: TJES sem leitura por um dia inteiro (computador do escritório desligado), sem aviso |
| 26/11/2026 | Claude | Incidente: proposta de quem já é cliente não aparecia na conversa |
| 26/11/2026 | Claude | Incidente: valor da causa do TJES (MNI) lido como atributo, vinha sempre vazio |
| 23/11/2026 | Claude | Incidente DataJud HTTP 429 (monitoramento sobreposto esgotando o limite do CNJ) |
| 18/11/2026 | Claude | +1 incidente: TJES recusava o login com HTTP 403 (bloqueio do IP da VPS pelo CloudFront); consulta passa pelo computador do escritório |
| 31/10/2026 | Claude | Demonstrativo do Itaú ainda com R$ 0,00: o Drive era lido com resumo, sem as colunas do HISCON; agora tudo é transcrito na íntegra e os resumos antigos de extrato são relidos. Banco com código na frente ("341 - BANCO ITAU SA") volta a bater com o réu. Extratos não vão mais cortados para a leitura. Descontos do histórico de créditos lidos em código (hiscre.ts) |
| 31/10/2026 | Claude | Peça do Itaú com R$ 0,00: descontos do HISCRE sem banco eram descartados; Calculista liga cada desconto ao contrato. Revisão em toda versão nova |
| 30/10/2026 | Claude | Extrato de empréstimos nunca lido: leitura dos anexos do Drive passou a usar a reserva (Gemini → OpenAI) |
| 30/10/2026 | Claude | Card do cliente não ia para Separação de documentos: passou a arrastar e mover as ações dele |
| 30/10/2026 | Claude | WhatsApp "session is not reconnectable": só o QR resolve (reconectado pela Uazapi em 30/10) |
| 30/10/2026 | Claude | Disco cheio, 2ª vez: backup morto por falta de memória deixava dumps em claro no /tmp; backup passou a trabalhar em fluxo |
| 28/10/2026 | Claude | +1 incidente: peça contra o Itaú citava contratos do PAN e da FACTA lidos no extrato do INSS (agora só entram os contratos do réu e da tese, ou os que a Dra. associa) |
| 22/10/2026 | Claude | +1 incidente: recado ao cliente da produção não salvava (rota ignorava `client_message`) |
| 22/10/2026 | Claude | +1 incidente: petição inicial sem contexto (busca de modelos limitada a 40, teses vazias na importação, fontes ignoradas, sem cálculos) |
| 21/10/2026 | Claude | +1 incidente: quadro de Peças em produção sem rolagem lateral (página esticava; `min-width: 0` em `.content`) |
| 12/10/2026 | Claude | +1 incidente: prova de restauração do backup falhando (dump de 656 MB passou do limite de texto do Node) — restauração agora em fluxo |
| 09/10/2026 | Claude | +2 incidentes: assistente respondendo errado/sem resposta; fechamento do dia com "Dra. Administrador" |
| 07/10/2026 | Claude | +1 incidente: rodapé cobrindo o texto e assinatura partida na impressão |
| 07/10/2026 | Claude | +1 incidente: card Vencido do A Receber sempre zerado (data do banco comparada como texto) |
| 07/10/2026 | Claude | +1 incidente: lembrete de audiência enviado 2 vezes (cópias da agenda por usuário) |
| 07/10/2026 | Claude | +1 incidente: "Editar proposta" não abria para propostas "apenas êxito" |
| 07/10/2026 | Claude | +1 incidente: proposta gerada sem os dados que a cliente mandou (lead já existente) |
| 07/10/2026 | Claude | +1 incidente: backup travava em silêncio (3 horários perdidos em 30 dias sem aviso) |
| 07/10/2026 | Claude | +1 incidente: balão do WhatsApp abria o Dashboard (e links com parâmetro caíam na tela inicial) |
| 07/10/2026 | Claude | +1 incidente: botão do WhatsApp fora da tela no celular |
| 04/09/2026 | Claude | Criação do documento — 6 incidentes reais registrados a partir dos casos de 03/09/2026 |
| 04/09/2026 | Claude | +1 incidente: campo de Valor (R$) rejeitando centavos — corrigido no helper `field()` |
| 04/09/2026 | Claude | +1 incidente: dropdown de multi-seleção preso aberto — listener movido pra fase de captura |
| 04/09/2026 | Claude | +1 incidente: quadros Kanban (Produção, Fases, Leads) com colunas inacessíveis/quebradas — setas de navegação + rolagem horizontal padronizadas nas 3 telas |
| 04/09/2026 | Claude | +1 incidente: tabelas cortadas em dezenas de telas — regra CSS única (`:has()`) cobre todo `.card`/`.modal-card` com tabela, automaticamente, sem precisar de wrapper manual |
| 04/09/2026 | Claude | +1 incidente: botões de ação flutuando em telas com abas (Documentos, Controladoria, Financeiro) — slot de ação no cabeçalho + helper `moveTabAction()` únicos para as 3 telas |
| 04/09/2026 | Claude | +1 incidente: espaço vazio dentro do Kanban — colunas esticavam pra altura da mais cheia (`align-items:stretch` padrão do flex); `align-items:flex-start` corrige Produção/Fases/Leads de uma vez |
| 04/09/2026 | Claude | +1 incidente: aviso de "movimentação por e-mail" sem nome do cliente — mesmo fix do marco processual, agora extraído em `buscarNomeCliente()` compartilhado |
| 28/09/2026 | Claude | +1 incidente: mídia enviada pelo celular não aparecia no CRM — webhook passa a tratar fromMe |
| 28/09/2026 | Claude | +1 incidente: tribunal deduzido errado do número CNJ (TRF/TRT trocados) — corrigido + migration 136 |
| 28/09/2026 | Claude | +1 incidente: prazo detectado confirmado sem considerar feriado — passa a usar `contarPrazo` |
| 28/09/2026 | Claude | Mídia do WhatsApp: retry (3x), fallback fileURL, motivo no sino e varredura automática a cada 10 min |
| 25/09/2026 | Claude | +1 incidente: rajada de mídia do WhatsApp falhando ao baixar — botão "Tentar baixar de novo" reaproveita o messageId já gravado |
| 05/09/2026 | Claude | +1 incidente: prova mensal de restauração do backup falhando há 2 meses (permissão em `crm_restore_test`) — confirmado corrigido, restauração manual passou (99 tabelas · 177 clientes · 41 casos · 8 usuários) |
| 20/09/2026 | Claude | +1 incidente: espaço da assinatura sumindo quando o bloco cai no topo de página nova — `margin-top` trocado por altura de elemento filho (`.sig-spacer`), que não colapsa na paginação |
| 22/09/2026 | Claude | +1 incidente: dropdown de Pagador continuava preso aberto mesmo após o fix de 04/09 — causa raiz diferente (CSS: `display` de classe vencendo `[hidden]` nativo), corrigido com `.msel-panel[hidden]{display:none}` |
| 22/09/2026 | Claude | +1 incidente: KPIs do Cockpit sempre abriam a Visão geral do Financeiro sem filtro — roteador ganhou suporte a `#rota?tab=x` (`hashParam()`), Inadimplência/A receber/A pagar agora abrem direto na sub-aba certa |
| 22/09/2026 | Claude | Atualização do incidente acima: "Propostas em análise" levava pro board errado (Propostas em vez de Leads) — corrigido com o mesmo mecanismo + destaque de coluna no Kanban |
| 02/10/2026 | Claude | +1 incidente: Face ID ligado à conta Administrador |
| 02/10/2026 | Claude | +1 incidente: agenda do Google congelada desde 30/06 sem alerta |
| 02/10/2026 | Claude | +1 incidente: parte contrária como cliente e processos duplicados |
| 02/10/2026 | Claude | +1 incidente: acordos não puxados e seletores com só 100 clientes |
| 01/10/2026 | Claude | +1 incidente: Gerar proposta sem efeito para número ainda não cadastrado |
| 30/09/2026 | Claude | +1 incidente: revisor de petição revisando o próprio parecer |
| 07/10/2026 | Claude | +1 incidente: fase sugerida errada por frases-padrão do despacho de perícia (DJEN) |
| 30/09/2026 | Claude | +1 incidente: fechamento do dia ignorava o retrato da manhã |
| 22/09/2026 | Claude | Resto da auditoria do Dashboard resolvido: Inadimplência unificada, Movimentações a verificar fecham de vez, Processual/Agenda exibem dado que já era calculado, consulta duplicada de "peças pendentes" compartilhada |
| 19/11/2026 | Claude | +1 incidente: TV Samsung usava o tv.js antigo do cache e não pedia o código; páginas da TV agora com script versionado |
| 19/11/2026 | Claude | +1 incidente: Voltar do controle saía do painel da TV; histórico preso com popstate |
| 19/11/2026 | Claude | Recaída do Voltar da TV (menu abria e fechava): trava de 1,2 s; Atualizar recarrega a página; TV se atualiza sozinha com versão nova |
| 19/11/2026 | Claude | Menu da TV: Voltar não fecha menu recém-aberto; diagnóstico de teclas no log; versão no rodapé |
| 22/12/2026 | Claude | +1 incidente: "prompt() is not supported" no programa para Windows (descartar mensagem e meta do OKR); ajudante `pedirTexto` |

---
◀ [Onde tudo roda](13-infraestrutura.md) · [Visão geral](00-visao-geral.md) · Próximo: [Onboarding](15-onboarding.md) ▶
| 30/10/2026 | Claude | +1 incidente: "Análise dos documentos" dizia que o cliente não mandou nada (documentos só como link do Drive eram ignorados) |
