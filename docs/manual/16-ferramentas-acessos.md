# 16 · Ferramentas e acessos

**Área:** Sistema · **Autor:** Claude (levantado do código-fonte e das variáveis de ambiente reais) · **Última atualização:** 04/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que uma integração nova entrar ou uma existente sair

## TL;DR

Lista única de tudo que o CRM depende por fora dele mesmo — pra que serve cada coisa, e o que quebra se ela cair. Consolidado a partir do que já estava espalhado pelos 13 blocos de módulo.

## Contexto

Consulte antes de mexer em qualquer integração externa, pra saber o que depende dela — ou quando precisar lembrar "onde é que configuro X".

## Integrações externas

| Ferramenta | Pra que serve | O que quebra se cair |
|---|---|---|
| **Satelis Central (licença)** | Só nas cópias de escritórios assinantes: diz se o CRM está liberado, o plano e os limites (`SAAS_LICENCA_URL`, `SAAS_LICENCA_CHAVE`). O CRM da Dra. não usa | Nada por 7 dias (o CRM segue com a última licença); depois disso a cópia do assinante fica só leitura |
| **Uazapi** | WhatsApp real do escritório | Toda a central de atendimento e todos os avisos automáticos (ver [WhatsApp](03-whatsapp.md)) |
| **MEGA** | Armazenamento de documentos e backup do banco | Upload/visualização de documento; backup diário (continua rodando local, só não sobe a cópia externa) |
| **DJEN (Comunica CNJ)** | Descoberta de processo por OAB, movimentações, prazos; desde 17/11/2026 também a busca diária pelo **nome** de cada cliente ativo (`nomeParte`, pelo navegador) para achar ação nova | Descoberta automática de processo, nomeação dativa, alertas de marco processual |
| **DataJud (CNJ)** | Consulta de processo já cadastrado manualmente | Sincronização de processos cadastrados manualmente |
| **MNI dos tribunais** (ligação oficial do CNJ, gratuita, com o login da Dra.): PJe do TJES 1º grau (`pje.tjes.jus.br/pje/intercomunicacao`), 2º grau (`/pje2g/intercomunicacao`), eproc da JFES (`eproc-ws.jfes.jus.br`) e, desde 09/12/2026, eproc do TRF2 (`eproc-ws.trf2.jus.br`) | Intimações pendentes (sem abrir) e movimentações direto do tribunal. Login em Configurações → Ligação com os tribunais, guardado criptografado em `mni_credenciais` | Só essa fonte: DJEN, DataJud e e-mail continuam. Login recusado desliga o sistema e avisa no sino (ver [Monitoramento](10-monitoramento.md)) |
| **Ponte do Obsidian** (desde 25/11/2026): tarefa do Windows "CRM - ponte do Obsidian" no computador do escritório (`scripts/ponte-obsidian/ponte.mjs`, copiado para `%LOCALAPPDATA%\crm-ponte-obsidian`, onde ficam também `ponte.log` e `estado.json`) | Mantém o cofre e o CRM em dia sozinha (Cérebro, modelos de peça, `Clientes/`, manual). Chave `OBSIDIAN_PONTE_TOKEN` no `.env` da VPS = `%USERPROFILE%\.crm-ponte-obsidian.json` (com o caminho do cofre); separada da chave do TJES | Só com o computador ligado e a sessão aberta; ao ligar, põe em dia o que ficou para trás. Reinstalar com `scripts\ponte-obsidian\instalar.ps1 -Token <chave>` |
| **Ponte do escritório → TJES** (desde 18/11/2026): tarefa do Windows "CRM - ponte do TJES" no computador do escritório (`scripts/ponte-escritorio/ponte.mjs`, copiado para `%LOCALAPPDATA%\crm-ponte-escritorio`) | O TJES bloqueia o IP da VPS; a consulta MNI ao TJES sai pela rede do escritório. Chave `MNI_PONTE_TOKEN` no `.env` da VPS = `%USERPROFILE%\.crm-ponte-escritorio.json` | Só com o computador ligado e a sessão aberta. Reinstalar com `scripts\ponte-escritorio\instalar.ps1` |
| **SGT do CNJ** (`sgt.cloud.cnj.jus.br/api/v1/soap`, reserva `www.cnj.jus.br/sgt/sgt_ws.php`, público, sem chave) | Nome por extenso dos códigos de movimento que o PJe manda (guardado em `tpu_movimentos`) | A movimentação entra como "Movimento (código N)" |
| **Sites do PJe-JT (robô)**: TRT17 desde 18/11/2026; **TRT9, TRT4 e TST desde 09/12/2026** (`pje.trt9.jus.br`, `pje.trt4.jus.br`, `pje.tst.jus.br/tst`): `pje.trt17.jus.br` + login nacional `sso.cloud.pje.jus.br`, com o CPF e a senha da Dra., pela ponte do escritório | O MNI do TRT17 exige credenciamento; o robô lê "Meus Expedientes" e os andamentos como ela veria. Login em Configurações → Ligação com os tribunais (`trt17_pje1g`, `trt17_pje2g`), criptografado em `mni_credenciais` | Só leitura. Para com código no celular, captcha ou site mudado. Ver [Monitoramento](10-monitoramento.md) |
| **APIs públicas de tribunal** (TJES, TRT17, TRF2, TJPR, TRT9, TRF4, STJ, TST) | Alternativa ao DataJud pra tribunais específicos | Sincronização dos processos daquele tribunal |
| **Google (OAuth/Calendar/Gmail)** | Agenda sincronizada; leitura de e-mail de monitoramento judicial | Sincronização de agenda; descoberta de movimentação por e-mail |
| **Asaas** | Cobrança Pix/cartão, baixa automática de parcela | Emissão de cobrança nova; baixa automática (baixa manual continua funcionando) |
| **Groq** | IA rápida — resumo de movimentação, qualificação de lead | Resumos automáticos de movimentação no briefing; qualificação automática de lead |
| **Gemini** | IA de visão — leitura de documento/imagem | Classificação automática de documento por foto (Dativo) |
| **OpenAI** | IA usada em extrações específicas (ex.: parte/CPF em e-mail de tribunal) | Scripts de extração que dependem especificamente dela |
| **Claude Desktop e Claude Code (extensão do CRM)** | Desde 30/11/2026 (v0.2) o Claude **lê e grava** no CRM com as permissões da pessoa: identifica o caso, registra pasta para protocolo, protocolo, prazo cumprido, tarefas e envia as peças produzidas. Excluir, financeiro, administração e mensagem a cliente só com o "sim" na conversa; login, segurança e chaves ficam fora | Configurações → Claude (extensão) gera a chave de cada pessoa (`claude_chaves`, migration 195). A chave vale na API inteira (`authenticate` em `src/middleware/auth.ts`); a trava fica em `src/services/acessoClaude.ts`; consultas próprias em `/api/claude/*` (inclui `/rotas`). Desde 11/12/2026, `/casos/:id/plano` e `/casos/:id/dossie` são as ferramentas `crm_plano_do_cliente` e `crm_dossie_da_peca`: o CRM prepara a peça bancária (leitura única, contratos do banco e da tese, cálculos, modelo, regras) e o Claude só redige, sem reler os documentos. Também desde 11/12/2026, `crm_preparar_protocolo` e `crm_registrar_protocolo` (extensão 0.3) levam a peça pronta até o protocolo, pelas rotas da tela; na extensão, o kit vai para `Downloads\Protocolo - <cliente> x <banco>`, sem ponto no fim. Desde 11/12/2026 (extensão 0.3.1), `crm_regras_acao_bancaria` devolve as 14 regras do escritório para ação bancária (texto em `extensao-claude/server/regrasAcaoBancaria.js`), que o Claude lê antes de analisar contratos, redigir, montar o kit ou protocolar. Desde 17/12/2026 (extensão 0.4.0 e conector), mais 10 ferramentas para qualquer peça:
- **Leis:** `crm_conferir_citacoes` e `crm_pesquisar_lei`, sobre o acervo de leis.
- **Biblioteca e modelos:** `crm_perguntar_cerebro` e `crm_modelos_de_peca`.
- **Processo e agenda:** `crm_intimacoes`, `crm_calcular_prazo` e `crm_agenda`.
- **Aprendizado:** `crm_registrar_licao`, que vira lição pendente em `peca_licoes` pela rota `POST /api/claude/licoes`.
- **Tempo:** `crm_meu_desempenho` e `crm_lancar_tempo`.

Desde 22/12/2026 (extensão 0.7.0 e conector), o escritório pelo Claude: `crm_ficha_do_cliente`, `crm_conversa_whatsapp`, `crm_preparar_mensagem` (só deixa pronta; a equipe envia), `crm_prazos`, `crm_tratar_prazos` (mais de um item pede o "sim"), `crm_financeiro`, `crm_dados_whatsapp` e `crm_cofre_de_respostas`. Código em `extensao-claude/server/escritorio.js` e `src/services/claudeEscritorioMysql.ts`. A ficha não leva CPF, telefone, e-mail nem endereço.

Desde 17/12/2026 (extensão 0.5.0), a Fase 2 trata das peças do meio do processo:
- **`crm_dossie_da_proxima_peca`** (`GET /api/claude/casos/:id/proxima-peca`): o CRM prepara, sem IA, a próxima peça do caso. Traz o ato e o prazo pela análise da intimação, o tipo de peça com a estrutura e os cuidados (`src/services/pecasIntermediarias.ts`), o documento a responder, as defesas do réu, os modelos e as regras da Dra.
- **`crm_defesas_do_reu`** (`POST /api/claude/defesas/detectar`): reconhece as defesas do banco no texto da contestação e devolve a resposta do escritório. São 13 defesas de base, sugeridas; a Dra. aprova cada uma.
- **`crm_registrar_defesa`** (`POST /api/claude/defesas`): registra a resposta nova da Dra.
- **Aprovação:** `PATCH /api/claude/defesas/:chave`, só a administração. Tabela `defesas_reu`, migration 201.

Cada pedido do Claude leva o cabeçalho `X-Claude-Ferramenta`, e o painel Produtividade mede o tempo de resposta de cada ferramenta. Gravações ficam em Acessos (`access_logs`, ação "claude ..."). Extensão em `extensao-claude/` (README) |
| **Claude conectado pelo login (conector MCP remoto)** | Desde 30/11/2026: a pessoa cola `https://crm.advogadaleticiabarros.com.br/mcp` no Claude (Configurações → Conectores → Adicionar conector personalizado, no Desktop, no navegador ou no celular; no Claude Code, `claude mcp add --transport http crm <endereço>`) e entra com o login do CRM. Mesmas ferramentas e mesma trava da extensão, sem chave e sem instalar nada. Não lê arquivos do computador: guarda o texto das peças com `crm_guardar_documento` | OAuth 2.1 com PKCE e registro dinâmico, só para retorno do Claude (claude.ai/claude.com) ou do computador (localhost). Tela `/claude/autorizar`; tokens `crm_oa_` (1 h) e `crm_or_` (30 dias, trocado a cada uso), só o hash no banco (migration 196: `claude_oauth_clientes`, `claude_oauth_codigos`, `claude_oauth_conexoes`). Cai na hora ao revogar (Configurações → Claude), desativar a pessoa ou trocar a senha. Código: `src/services/conectorClaude.ts` (regra), `src/services/mcpServidor.ts` (protocolo), `src/routes/conectorClaude.ts`. Variável opcional `CRM_URL_PUBLICA` fixa o endereço anunciado (sem ela, usa o domínio do pedido com https) |
| **Programa CRM Jurídico para Windows** | CRM instalável: janela própria, ícone perto do relógio, inicia com o Windows e faz a ponte do TJES no computador do escritório. Desde 09/12/2026 (v0.2.0), instalador guiado com boas-vindas, Termos de Uso, escolha de para quem e onde instalar e "Executar" no fim, com a logo do escritório; microfone liberado só para o assistente de voz | Código em `desktop/` (Electron; ver o README dela). Instalador `CRM-Juridico-Instalador-<versão>.exe`, gerado com `npm run instalador`, sem assinatura de código por enquanto. As telas do CRM se atualizam sozinhas a cada deploy; o programa em si só muda com um instalador novo |
| **DataJud API Key** | Autenticação da consulta pública do CNJ | — (chave própria, ver variável `DATAJUD_API_KEY`) |
| **Resend / SMTP (Gmail)** | Envio de e-mail (briefing, notificações) | Todo e-mail automático do sistema |
| **GitHub** | Código-fonte + deploy automático (GitHub Actions) | Nenhum push novo chega em produção sem isso |
| **Banco Central — API SGS** (api.bcb.gov.br, pública, sem chave) | INPC, IPCA e Selic mensais da planilha de cálculos do Calculista (séries 188, 433 e 4390), guardados em `indices_economicos`. Desde 17/11/2026 o IPCA também corrige parcela vencida pela cláusula do contrato (aviso de vencimentos, cobrança e Pix do portal; ver [Cobrança](08-cobranca.md)) | Só a atualização dos índices: a planilha usa os já guardados; sem nenhum, sai nominal com aviso (ver [Documentos](06-documentos.md)) |
| **Acervo de leis (github.com/ctresb/leis)** | Leis, súmulas, OJs e temas da Pesquisa de Leis, da Dra. Júlia e da Dra. Vera (repositório público, sem chave) | Só a atualização semanal; a busca continua com o acervo já baixado (ver [Pesquisa de Leis](18-pesquisa-de-leis.md)) |
| **Hostinger VPS** | Onde o sistema roda de fato | Sistema inteiro fora do ar (ver [Onde tudo roda](13-infraestrutura.md)) |
| **VAPID (push)** | Notificação push do navegador | Notificação push no navegador (o resto do sistema continua normal) |
| **Laya** (modelo de decisão local, grátis) | Qualifica o possível cliente (área, urgência, valor) antes da IA paga. Endereço na variável `LAYA_URL` (ex.: `http://127.0.0.1:8765`), serviço `laya` no PM2 | Nada quebra: sem a Laya, a qualificação volta para a IA de sempre. No Escritório virtual ela aparece "desligada" |
| **e-Flow, e-Docs e Sefaz-ES** (sites do governo do ES, acesso da Dra.; o CRM só leva o link) | Pagamento do dativo: cadastrar a certidão (e-Flow, gera o protocolo), acompanhar o deferimento (e-Docs) e ver a lista de pagamento OPV (Sefaz). Links no topo da Advocacia Dativa e na ficha da demanda | Nada no CRM: os campos (protocolo, decisão, lista) são preenchidos à mão. Se um link mudar, troque em `src/services/fluxoPagamentoDativo.ts` e em `DATIVE_LINKS` (`public/app.js`) (ver [Dativo](05-dativo.md)) |

**Laya: instalada na VPS do jurídico em 16/10/2026.**
- **Onde está:** `laya` 0.4.8 + torch CPU em `/opt/laya`, PM2 `laya` do usuário crmapp, só em 127.0.0.1:8765. O modelo `multilingual` (cerca de 650 MB) fica em `/home/crmapp/.cache/huggingface`. `LAYA_URL=http://127.0.0.1:8765` está no `.env`.
- **Para reinstalar:** `bash scripts/instalar-laya-vps.sh` como root. O script testa a Laya antes de mexer no CRM.
- **Problema já visto:** se a Laya aparecer "online" no PM2 sem PID e sem log, ela foi iniciada a partir de `/root`, que o crmapp não abre. Inicie de `~` com `--cwd /home/crmapp` (o script já faz).
- **No primeiro teste**, ela respondeu com confiança baixa (0,38). Abaixo de 0,75 o CRM não aceita a resposta dela e usa a IA paga (`CONFIANCA_MINIMA` em `laya.ts`). É de propósito: a Laya só decide quando tem certeza.

Atenção: o repositório `aayushch/laya` é outro projeto com o mesmo nome (app de computador que junta notificações) e não é este serviço.

**Ferramentas de desenvolvimento (Claude Code), instaladas em 14/10/2026:**
- **Agentes do agency-agents** (`.claude/agents/`): `legal-client-intake`, `legal-document-review`, `sales-proposal-strategist` e `customer-success-manager`. São subagentes do Claude Code para estudar e melhorar o atendimento, a revisão de documentos, as propostas e o pós-venda. Licença MIT (AgentLand Contributors); a fonte está no fim de cada arquivo. Foram escritos para os EUA: no escritório, valem as regras brasileiras e da OAB.
- **codebase-memory-mcp 0.11.0**: mapa do código, só no computador da Jessica. Fica em `%LOCALAPPDATA%\Programs\codebase-memory-mcp`, configurado no perfil `.claude-conta-2` do Claude Code (servidor MCP, hooks e a skill `codebase-memory`). Ajuda o Claude a achar o código certo gastando menos. Não roda na VPS e não envia código para fora. Para remover: `codebase-memory-mcp uninstall`.

**Ferramentas de qualidade (desde 16/10/2026), todas no CI antes do deploy** (ver [13-infraestrutura](13-infraestrutura.md), "Portão de qualidade"):

| Comando | O que faz |
|---|---|
| `npm run typecheck` | Confere os tipos do TypeScript. |
| `npm run lint` | ESLint 9 (`eslint.config.mjs`): barra só erro de verdade; o estilo é aviso. |
| `npm test` | Testes unitários e de integração. Os de integração precisam de MySQL; sem banco eles se pulam. |
| `npm run test:e2e` | Playwright: o navegador entra no CRM, abre 9 telas e cadastra um cliente (`e2e/`). Precisa de banco e de `npx playwright install chromium`. |
| `npm run docs:api` | Gera `docs/api/rotas.md` (mapa das rotas e do acesso a cada uma). Rode quando criar ou mudar uma rota. |
| `npm audit --omit=dev` | Vulnerabilidades das bibliotecas. Em 16/10 eram 0 críticas e 0 altas. Restam 5 moderadas na `uuid`, usada por dentro do `googleapis` e do `node-cron`; corrigir exige trocar a versão principal dessas duas, e a falha só aparece num uso que o CRM não faz. |

**Rastreador de erros próprio** (desde 16/10/2026), no lugar do Sentry:
- **Por que próprio:** os dados de clientes não saem do servidor (LGPD) e não precisa de conta.
- **O que pega:**
  - erro do servidor (tratador do Express, promessa sem tratamento);
  - erro da tela (JavaScript, promessa sem tratamento, resposta 5xx).
- **Como guarda:** tabela `erros_sistema` (migration 162). O mesmo erro vira um registro com contador, e CPF, telefone, e-mail, processo e token são mascarados.
- **Aviso:** pelo canal do backup (sino + WhatsApp), na 1ª vez e, se continuar, a cada 6 h.
- **Onde ver:** Escritório virtual → Dr. Bento → Erros do sistema.
- **Código:** `errosSistema.ts` (regras), `errosServico.ts` e `routes/erros.ts`.

**Contagem de uso de IA** (desde 14/10/2026): toda chamada que dá certo à OpenAI, Groq, Gemini ou Laya soma 1 em `ia_uso_diario`. É a base das "Métricas da IA" no Escritório virtual.

## Onde as chaves ficam

Nunca no código-fonte nem no Git — só em variáveis de ambiente na VPS (`.env`, fora do repositório). Um subconjunto (`OPENAI_API_KEY`, `MEGA_EMAIL`, `MEGA_PASSWORD`) é reinjetado a cada deploy automático a partir dos "Secrets" configurados no GitHub Actions — ver `.github/workflows/deploy.yml`.

## Descontinuado

**Railway** — hospedou o sistema até 21/08/2026. Migrado pra VPS Hostinger; a instância antiga foi mantida rodando por engano até 03/09/2026 (ver [Runbook](14-runbook.md), incidente de mensagem duplicada), quando foi desligada de vez. Não usar mais como referência pra nada.

## FAQ

**Se eu quiser trocar de provedor de IA (ex.: Groq por outro), preciso mexer em quê?** Depende de qual fluxo — cada um chama a IA de forma independente (não existe uma "chave mestra de IA" única). Consulte o módulo específico antes de trocar.

**Onde vejo se uma integração está com problema?** Painel de Saúde do WhatsApp (pra Uazapi); logs do servidor pra o resto — não há um painel único de status de todas as integrações hoje.

## Links relacionados
- [Onde tudo roda](13-infraestrutura.md)
- [Runbook](14-runbook.md)
- [WhatsApp](03-whatsapp.md)

## Código de terceiros no assistente de voz

- **Orbe da ElevenLabs UI** (licença MIT, Copyright (c) 2025 Eleven Labs Inc.): o shader do componente Orb (`apps/www/registry/elevenlabs-ui/ui/orb.tsx` em [github.com/elevenlabs/ui](https://github.com/elevenlabs/ui)), adaptado em `public/vozAssistente.js`.
  - O aviso da licença fica no código; manter ao mexer.
  - Não usa conta, chave nem servidor da ElevenLabs: roda todo no navegador.
- **Detector de voz** [ricky0123/vad](https://github.com/ricky0123/vad) (`@ricky0123/vad-web@0.0.31`, ISC), com o modelo **Silero VAD** (MIT) e o **onnxruntime-web@1.22.0** (MIT). É carregado da CDN `cdn.jsdelivr.net`, com versões fixas, quando o painel do assistente abre. Não precisa de conta nem de chave. Se a CDN cair, o assistente usa o detector por volume.
- **Palavra de ativação "Ravena":** `vosk-browser@0.0.8` (Apache 2.0, jsdelivr) e modelo `vosk-model-small-pt-0.3` (Apache 2.0), servido em `/vendor/vosk/` a partir de `/home/crmapp/app/public/vendor/vosk/` na VPS (fora do git; como reinstalar: manual 19).
- **Transcrição da fala:** Whisper da Groq (`GROQ_API_KEY`, a mesma dos áudios recebidos), rota `POST /api/voz/falar`. O áudio não é guardado.


## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 22/12/2026 | Claude | Satelis Central como fonte da licença das cópias de assinantes |
| 22/12/2026 | Claude | `mysql2` fixada em 3.25.0: não subir sem testar conexão e backup com o banco recém-reiniciado (as seguintes recusam a senha do MySQL 8 sem TLS) |
| 17/12/2026 | Claude | Extensão 0.5.0: peças do meio do processo (`crm_dossie_da_proxima_peca`, `crm_defesas_do_reu`, `crm_registrar_defesa`) e biblioteca de defesas do réu (`defesas_reu`) |
| 17/12/2026 | Claude | Extensão 0.4.0 e conector: 10 ferramentas novas (leis, Cérebro, modelos, intimações, prazo, agenda, lição, tempo) e cabeçalho `X-Claude-Ferramenta` para medir o desempenho |
| 11/12/2026 | Claude | Extensão 0.3.1 e conector: `crm_regras_acao_bancaria` (regras do escritório para ação bancária) e kit em Downloads\Protocolo - … |
| 11/12/2026 | Claude | Extensão 0.3 e conector: `crm_preparar_protocolo` e `crm_registrar_protocolo` |
| 11/12/2026 | Claude | Conector do Claude: `crm_plano_do_cliente` e `crm_dossie_da_peca` (a peça preparada pelo CRM, sem reler documentos) |
| 09/12/2026 | Claude | eproc do TRF2 (MNI) e robô do PJe-JT também no TRT9, TRT4 e TST; ponte do escritório reinstalada com esses endereços |
| 09/12/2026 | Claude | Programa para Windows 0.2.0: instalador guiado (boas-vindas, Termos de Uso, logo) e microfone para o assistente de voz |
| 10/12/2026 | Claude | Programa para Windows 0.2.1: aviso de queda da ponte do TJES só depois de 5 min sem contato, e aviso quando volta |
| 30/11/2026 | Claude | Conector do Claude por login (MCP remoto com OAuth): sem chave e sem instalar, também no navegador e no celular |
| 30/11/2026 | Claude | Extensão do Claude v0.2: ligação completa (lê e grava) com trava de confirmação; também no Claude Code |
| 29/11/2026 | Claude | Programa CRM Jurídico para Windows (`desktop/`), com a ponte do TJES dentro |
| 28/11/2026 | Claude | Extensão do CRM para o Claude Desktop (fase 0): chaves por pessoa e API `/api/claude/*` |
| 23/11/2026 | Claude | Chamadas de IA (Gemini, Groq, OpenAI, transcrição) com tempo limite e resposta vazia tratada como falha, passando ao provedor reserva (`src/services/iaHttp.ts`) |
| 18/11/2026 | Claude | Robô do site do PJe-JT do TRT17 pela ponte do escritório |
| 18/11/2026 | Claude | Ponte do escritório para o TJES (tarefa do Windows + chave `MNI_PONTE_TOKEN`) |
| 17/11/2026 | Claude | DJEN também pesquisado pelo nome do cliente (ação nova) |
| 17/11/2026 | Claude | MNI dos tribunais (PJe TJES e eproc JFES) e SGT do CNJ |
| 17/11/2026 | Claude | API SGS do Banco Central: o IPCA passa a corrigir também parcela vencida, pela cláusula do contrato |
| 28/10/2026 | Claude | API SGS do Banco Central (índices da planilha de cálculos) |
| 21/10/2026 | Claude | Acervo de leis (github.com/ctresb/leis) como fonte da Pesquisa de Leis |
| 04/09/2026 | Claude | Criação do documento |
| 14/10/2026 | Claude | Agentes do agency-agents em `.claude/agents/` e codebase-memory-mcp no computador da Jessica |
| 16/10/2026 | Claude | Ferramentas de qualidade (lint, testes com banco, ponta a ponta, mapa da API, auditoria de bibliotecas) e rastreador de erros próprio; nodemailer 10 |
| 16/10/2026 | Claude | Laya instalada e ligada na VPS do jurídico (PM2 do crmapp); correção da pasta de trabalho no script |
| 14/10/2026 | Claude | Laya (`LAYA_URL`) na qualificação do possível cliente, com o serviço ainda a instalar na VPS; contagem de uso de IA por provedor |
| 25/11/2026 | Claude | Ponte do Obsidian (tarefa do Windows + chave `OBSIDIAN_PONTE_TOKEN`) |

---
◀ [Onboarding](15-onboarding.md) · [Visão geral](00-visao-geral.md) · Próximo: [Decision Log](17-decision-log.md) ▶
