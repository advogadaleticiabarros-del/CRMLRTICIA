# 11/12/2026: programa para Windows com atualização automática

## Pedido
Jessica: "sobre atualizações, não pode ser instalado ou reinstalado a cada atualização, precisamos resolver isso de forma mais efetiva. Sobre notificações, quais irão subir no desktop de outros clientes".

## Feito
- **Programa 0.3.0 (`desktop/`) com `electron-updater` 6.8.11:**
  - procura `https://crm.advogadaleticiabarros.com.br/programa-windows/latest.yml` 1 min depois de abrir e a cada 4 h, e baixa sozinho;
  - reinicia para aplicar só com a janela escondida, pela regra `podeAplicarAtualizacao` em `desktop/regras.js`: das 2h às 5h, ou quando já espera há mais de 24 h. Volta escondido no relógio (marca `voltar-oculto`);
  - no menu do ícone: a versão instalada e "Reiniciar e atualizar (versão X)".
- **Instalação só do usuário** (`customInstallMode` em `desktop/instalador/instalador.nsh`): sem administrador. Assim a atualização não pede permissão do Windows.
- **Servidor:** rota estática `/programa-windows` em `src/app.ts`, que serve a pasta `/home/crmapp/programa-windows` (`PROGRAMA_WINDOWS_DIR`), fora do git.
- **Publicação:** `desktop/publicar.mjs` (`npm run publicar`) envia o instalador, o blockmap e, por último, o `latest.yml`.
- **Docs:**
  - `desktop/README.md`;
  - `docs/manual/13-infraestrutura.md` (seção nova e changelog);
  - `docs/manual/17-decision-log.md`;
  - ESTADO.

## Notificações: o que aparece no Windows de cada pessoa
O programa mostra como aviso do Windows os itens novos do **sino da própria pessoa logada**. Ele confere a cada 60 s e funciona mesmo com a janela escondida no relógio. Ficam de fora as movimentações de rotina (`nova_movimentacao`, `alerta_movimentacao`). Cada aviso vai só para quem é destinatário:
- **Responsável pelo prazo** (dono do prazo): prazo próximo e prazo vencido.
- **Só admins:**
  - publicações: prazo detectado, audiência detectada, dativo, valor arbitrado, OAB nova, DJEN bloqueado, achado pelo nome;
  - tribunal (MNI), ação nova de cliente, lead novo, proposta;
  - backup, rotina que falhou, Google desconectado, WhatsApp da instância, cobrança vencida;
  - documento ou mensagem do portal, pagamento informado;
  - protocolo e parcerias, revisão que falhou.
- **Admin + advogado:**
  - acordo detectado;
  - raio-x da carteira;
  - intimação citada no WhatsApp;
  - mensagem do portal;
  - Resumo da manhã.
- **Admin + advogado + equipe (staff):** mensagens para aprovar (rascunhos dos agentes) e pedidos do atendente, da ficha e do negociador.
- **Parceiro do portal:** só o que é do escritório parceiro (audiências e avisos da parceria).
- **Só no computador da ponte:** "ponte do TJES sem contato há 5 min" e "voltou", que vêm do próprio programa.

Outro escritório (cliente do SaaS) teria o próprio CRM e veria só o que é dele. Hoje o programa aponta só para o CRM da Dra. Letícia.

## Verificado
- `node --test tests/programaDesktop.test.mjs`: 12 de 12 (2 testes novos da regra de atualização).
- `npx tsc --noEmit` sem erro; `npm run lint` com 0 erros; `npm test` com 1926 testes, 0 falhas.
- `npm run instalador` gerou `CRM-Juridico-Instalador-0.3.0.exe` e `latest.yml` (version 0.3.0). O `app-update.yml` aponta para `/programa-windows/`, e o `electron-updater` está dentro do `app.asar`.
- **Não verificado:**
  - o teste rápido do programa, porque o programa instalado estava aberto com a ponte e não foi fechado;
  - um ciclo real de atualização (0.3.0 → 0.3.1) num computador.
- Volume de avisos por tipo em produção: não consultado.

## Publicação (11/12, "publique agora")
- O deploy automático do `3f8d74e` falhou 2x com `dial tcp :22 i/o timeout` (GitHub → VPS); a VPS estava no ar, sem banimento no fail2ban e com a 22 liberada. Publicado à mão deste computador com os mesmos passos do workflow (sem migration nova).
- 0.3.0 enviada com `npm run publicar`: `/programa-windows/latest.yml` responde `version: 0.3.0`.
- Correção `b014fb9`: arquivo inexistente na pasta respondia 500; agora 404. Esse deploy automático passou (a queda de rede foi passageira).

## Decisões e porquês
- **Fonte das atualizações:** a própria VPS, e não o GitHub Releases. O repositório é privado, e o programa precisaria de um token.
- **Instalação por usuário, e não para todos:** a instalação para todos pede administrador a cada atualização.
- **Reinício só com a janela escondida:** para nunca fechar o CRM no meio do trabalho.

## Pendente
- **Jessica, uma única vez em cada computador:**
  1. desinstalar a versão antiga se ela foi instalada "para todos os usuários";
  2. instalar a 0.3.0.

  Depois disso, nenhuma reinstalação.
- Certificado de assinatura de código: opcional, só tira o aviso do Windows no primeiro instalador.

## Próxima sessão
- Na próxima mudança do programa: subir a `version`, rodar `npm run instalador` e depois `npm run publicar`.
- Conferir em até 4 h que o menu do ícone mostra a versão nova.
- Skills: `verification-before-completion`.
