# 01 · Clientes e cadastro

**Área:** Atendimento e captação · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 03/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

Todo cliente tem uma ficha única que consolida processos, financeiro, documentos e histórico — inclusive uma checagem opcional de conflito de interesses antes de cadastrar alguém novo. Módulo central: quase todo o resto do sistema se pendura em um registro de cliente.

## Contexto

Consulte este documento sempre que precisar saber o que o cadastro de cliente guarda, como a ficha consolidada é montada, ou quando um lead/demanda dativa cria (ou não) um cliente sozinho.

## O que é um "cliente" aqui

Cadastro com: nome, tipo (Pessoa Física ou Jurídica), CPF/CNPJ, e-mail, telefone, data de nascimento, endereço, observações internas e status (**ativo**, **inativo** ou **prospecto** — usado para pré-cadastros automáticos, ver [Monitoramento automático](10-monitoramento.md)).

## Ficha do cliente

Ao abrir um cliente, o sistema monta uma **ficha consolidada** com tudo que existe sobre ele em um lugar só:

- **Qualificação jurídica pronta pra copiar** — o sistema já monta a frase de qualificação da parte (nome, nacionalidade, estado civil, profissão, RG, CPF, endereço) a partir do que foi cadastrado, pronta pra colar numa petição.
- Todos os processos vinculados, com fase e etapa de produção de cada um.
- Parcelas e receitas — o que já foi pago e o que ainda falta receber.
- Documentos do cliente.
- Linha do tempo — histórico de tudo que aconteceu (mensagens, mudanças de etapa, notas), mais recente primeiro.

## Visão completa do cliente (desde 18/10/2026)

**Onde:**
- na **página inicial** (Dashboards), no campo "🔎 Pesquisar cliente", que fica acima das abas;
- na ficha do cliente, no botão "🔎 Tudo do cliente".

**A busca acha o cliente por:** nome, CPF/CNPJ, telefone, número do processo (do caso, do processo monitorado ou da nomeação dativa) e nome do assistido do dativo. O resultado diz por qual desses o cliente foi encontrado. O papel `comercial` não vê a busca, porque ela mostra o financeiro.

**O que aparece:**
- **Rótulos:** Dativo (com as comarcas), Parceria (com o nome do parceiro) e/ou Próprio. Um cliente pode ter os três.
- **Alertas:**
  - prazo vencido ou nos próximos 7 dias;
  - parcela vencida;
  - repasse ao cliente pendente;
  - audiência nos próximos 7 dias.
- **Totais:**
  - a receber (só a parte do escritório, sem a do parceiro), vencido e recebido;
  - acordos e seus honorários;
  - repasse ao cliente pendente;
  - dativo a receber do Estado;
  - parte do parceiro.
- **Abas:**
  - **Processos:** casos (próprio ou parceria), processos monitorados nos tribunais e nomeações dativas, com os números.
  - **Financeiro**.
  - **Acordos e repasses:** ao cliente, ao parceiro e pagamentos do Estado.
  - **Movimentações**.
  - **Prazos e audiências**.
  - **Propostas e contratos**.
  - **Documentos**.
  - **Linha do tempo:** tudo junto, do mais novo para o mais antigo.
  - **Cadastro:** inclui RG, estado civil e profissão vindos do atendimento, a autorização LGPD e a última conversa no WhatsApp.

**Os números batem com o Financeiro:** o financeiro da visão usa a mesma conta da tela A Receber (`montarAReceber` com filtro por cliente).

**LGPD:** abrir a visão fica registrado no log de acesso (`visao_cliente`), igual à ficha.

**Código:**
- regras em `visaoCliente.ts` (testes em `tests/visaoCliente.test.mjs`);
- banco em `visaoClienteServico.ts` (teste com banco de verdade em `tests/visaoClienteServico.test.mjs`, que roda no CI);
- tela em `public/visaoCliente.js`;
- rotas `GET /api/clients/busca-360` e `GET /api/clients/:id/visao`.

## Checagem de conflito de interesses

Antes de cadastrar alguém novo, o sistema pode checar o nome/CPF contra: clientes já cadastrados, leads no funil, títulos/descrições de processos existentes (onde a parte contrária costuma aparecer escrita) e assistidos de demandas dativas. É um **aviso**, não um bloqueio — a decisão final é sempre da advogada.

**Tolerância a erro de digitação (desde 24/09/2026):** além da busca exata, a checagem contra clientes e leads também pega nomes com grafia parecida (ex.: uma letra trocada) — aparece marcado como "grafia parecida" no resultado. Não resolve apelido nem nome de solteira/casada (isso exigiria uma lista de sinônimos por pessoa, que o sistema não tem).

## Onde os dados de cliente aparecem em outros módulos

- **Leads**: quando um lead vira cliente, o histórico de qualificação (RG, estado civil, profissão, resumo do caso) migra junto.
- **WhatsApp**: cada conversa pode estar vinculada a um cliente (painel de detalhes do contato mostra a ficha resumida).
- **Financeiro**: parcelas e receitas sempre pertencem a um `client_id`.
- **Dativo**: demandas dativas podem ou não ter cliente vinculado (quando descobertas automaticamente via DJEN sem nome claro, ficam sem vínculo até revisão manual).

## LGPD

Todo acesso à ficha completa de um cliente ou processo é registrado (quem acessou, quando, IP) — grava sozinho, sem precisar de nenhuma ação de quem está usando o sistema. Desde 23/09/2026 dá pra consultar em **Configurações → Log de acesso a dados pessoais (LGPD)**: total de registros, acessos hoje, ranking por pessoa, e uma busca por nome de cliente. Antes desse painel, só dava pra ver rodando SQL direto no banco — os dados já vinham sendo gravados desde bem antes (migration 059), só não existia tela pra consultar.

**Retenção (desde 24/09/2026):** esse log é apagado automaticamente depois de **5 anos** (mesma faxina mensal de LGPD que já cuida de outras tabelas, ver `src/services/retentionService.ts`). Prazo escolhido porque é o mesmo prazo prescricional que a própria LGPD usa pra apuração administrativa da ANPD (art. 52, §5º) — o log precisa sobreviver esse tempo pra provar conformidade se for cobrado, mas guardar pra sempre depois disso só aumenta o risco (o log carrega IP e nome de cliente). Antes dessa correção, `access_logs` não tinha prazo nenhum — crescia indefinidamente.

**Correção (24/09/2026):** até então, só a tela simples de detalhe do cliente gerava esse log — mas o sistema abre o cliente pela ficha completa (`/ficha`, que traz CPF, endereço, financeiro e documentos), e essa rota nunca tinha gerado registro nenhum. Ou seja, o dado mais sensível de todos não tinha trilha de auditoria. Agora a ficha completa também registra o acesso.

## CEP preenche o endereço sozinho

Desde 24/09/2026, digitar um CEP completo no cadastro/edição de cliente preenche o campo Endereço sozinho (rua, bairro, cidade/UF), usando a ViaCEP (API pública, gratuita). Número e complemento continuam manuais — a ViaCEP não devolve isso. Se o CEP não existir ou a busca falhar, nada trava: o campo de endereço continua editável normalmente.

## CNPJ preenche razão social e endereço sozinho

Desde 24/09/2026, com Tipo = Pessoa Jurídica, digitar um CNPJ completo preenche nome e endereço automaticamente (BrasilAPI, gratuita). Só preenche o nome se o campo ainda estiver vazio — nunca sobrescreve um nome já digitado. Se o CNPJ não existir ou a busca falhar, nada trava.

## Consentimento LGPD

Desde 24/09/2026, o cadastro/edição de cliente tem uma marcação explícita: "Cliente autorizou o tratamento dos dados pessoais (LGPD)". Marcar registra a data (mostrada ao lado, ex.: "registrado em 24/09/2026") — marcar de novo depois não muda essa data, ela é sempre a da primeira vez. Desmarcar registra a revogação (a data some). Antes disso, só existia opt-in de newsletter para lead — nada formalizava o consentimento do cliente em si.

## Enviar documento direto da ficha

Desde 24/09/2026, a ficha do cliente tem um botão **"Enviar documento"** — envia foto/PDF direto pra pasta "documentos pessoais" do GED (mesmo mecanismo da Central de Documentos), sem precisar sair da ficha e ir até a tela de Documentos.

## Baixar dados do cliente (LGPD)

Desde 24/09/2026, a ficha do cliente tem um botão **"Baixar dados (LGPD)"** — gera um arquivo com tudo que o escritório guarda sobre aquela pessoa (cadastro, processos, parcelas/receitas, metadados de documento, histórico), pra atender um pedido de portabilidade (LGPD art. 18) sem precisar consultar o banco na mão. O próprio download fica registrado no log de acesso (Configurações → Log de acesso a dados pessoais).

## Validação de CPF/CNPJ

Desde 24/09/2026, o cadastro/edição de cliente confere o dígito verificador do CPF/CNPJ digitado (o mesmo cálculo usado pela Receita Federal) — um número com dígito errado (ex.: digitado errado sem querer) é recusado com aviso claro, antes de salvar. Campo continua opcional: deixar vazio é permitido. Isso não muda a checagem de conflito de interesses (que continua um aviso, nunca bloqueio) — é uma validação de formato, diferente.

## Portal do cliente como hub (desde 30/09/2026)

O cliente resolve sozinho, sem sair do portal:

- **Documentos para assinar** — faixa dourada no topo quando há assinatura pendente (de documento ou contrato do cliente). "Assinar" abre a mesma página de assinatura eletrônica numa janela sobreposta, dentro do portal.
- **Checklist de documentos por processo** — para cada processo ativo com item faltando: ✅ enviado / ⏳ pendente, com botão **Enviar** (câmera no celular). Aceita só PDF e foto (JPG, PNG, WEBP, HEIC) até 10MB, sempre no processo do próprio cliente e para um item que existe no checklist. O arquivo entra em *Documentos pessoais* do caso como "recebido" (não fica visível no portal até a equipe conferir) e avisa a equipe no sino.
- **Agendar reunião** — abre a página de agendamento (horários livres da agenda) dentro do portal.
- **Mensagens com o escritório** — canal registrado junto do cadastro, alternativa ao WhatsApp. Mensagem do cliente avisa a equipe no sino (com som). A equipe responde em *Ficha do cliente → Mensagens do portal*; a resposta mostra "lida" quando o cliente abre o portal. Tabela `portal_messages`.

Regras em `src/services/portalRegras.ts` (testadas).

## Portal do cliente: atualizar os próprios dados de contato

Desde 24/09/2026, o Portal do Cliente tem uma seção "Meus dados de contato" onde o próprio cliente atualiza e-mail, telefone e endereço sozinho — antes precisava pedir pra advogada fazer manualmente. Escopo restrito de propósito: nome, CPF/CNPJ e status **não** ficam editáveis pelo cliente (mudam a identificação jurídica/qualificação da parte — continuam só no cadastro interno, feito pela equipe).

## Senha do Meu INSS (desde 07/10/2026)

Na edição do cliente há o campo **Senha do Meu INSS**, com o botão **Mostrar/Digitar**. A senha:
- fica só no banco do CRM, na tabela própria `client_credentials` (migration 152), separada de `clients`. Por isso não aparece em listas, exportações, CSV, nas notas do Obsidian nem no que é mandado para a IA;
- nunca vai para o Git (o repositório só tem código);
- só é vista e alterada por **admin, advogado e equipe interna** (`staff`). Comercial, estagiário, parceiro e cliente não veem;
- é carregada só quando alguém clica em **Mostrar**, e cada visualização fica no log de acesso (`access_logs`, ação `ver_senha_inss`).

API: `GET/PUT /api/clients/:id/senha-inss`. `GET /api/clients/:id` só informa `tem_senha_inss` (sim/não), nunca o valor. Regras em `src/services/senhaInssCliente.ts` (testes em `tests/senhaInssCliente.test.mjs`).

**Não escreva senhas na descrição do caso nem nas observações**: esses textos aparecem em vários lugares. Use sempre este campo.

## Uma pessoa = uma ficha (desde 07/10/2026)

Regra da Dra. Letícia: **cada pessoa tem uma ficha só**. Se tem mais de um processo, os processos ficam na mesma ficha.

Toda rotina que cria cliente usa `encontrarOuCriarCliente` (`src/services/fichaUnica.ts`): publicações (DJEN), e-mail de parceria, dativo, cadastro pelo parceiro, proposta aceita, contrato assinado, lead convertido, atendimento convertido e conferência de cliente do processo. Antes de criar, procura a ficha existente:
1. mesmo CPF/CNPJ;
2. mesmo nome, ignorando acento, maiúscula e pontuação (se o CPF não diverge);
3. mesmo telefone (8 últimos dígitos) e mesmo primeiro nome;
4. mesmo e-mail.

Se achar, usa a mesma ficha e só completa o que estiver vazio. Nome com **várias pessoas juntas** ("FULANA; BELTRANA", "FULANO e CICLANA") não vira ficha. `unirFichas(de, para)` junta duas fichas: move processos, casos, financeiro, documentos e conversas, completa os campos vazios e registra a união nas observações. Testes em `tests/fichaUnica.test.mjs`.

O cadastro manual (botão "+ Novo cliente") continua com o aviso de possível duplicata na tela.

## E-mails da parceria aguardando revisão (data de chegada, desde 23/10/2026)

Na tela Parcerias, a tabela "Importados do e-mail — aguardando revisão" tem a coluna **Chegou em**: dia e hora em que o e-mail chegou no Gmail (`email_imports.received_at`, vinda do `internalDate` do Gmail). A lista vem do mais novo para o mais antigo.
- Os e-mails que já estavam na fila têm a data buscada no Gmail ao abrir a tela.
- Importação colada à mão, ou e-mail apagado do Gmail: aparece a data da importação, com "importado em" embaixo.
- Migration 170.

## FAQ

**Se eu cadastrar o mesmo CPF duas vezes, o sistema bloqueia?** Não bloqueia — a checagem de conflito de interesses é um aviso, mostrado antes de salvar, mas a decisão final é sua.

**Um CPF/CNPJ com dígito errado é aceito?** Não, desde 24/09/2026 — o sistema confere o dígito verificador antes de salvar. Isso é diferente de duplicidade: pega número inválido/digitado errado, não impede reaproveitar um CPF já cadastrado em outro registro.

**Posso ter um cliente sem processo nenhum?** Sim — o cadastro de cliente é independente de ter processo, caso ou demanda dativa vinculada.

**A qualificação jurídica pronta pra copiar sempre vem completa?** Só com o que já foi preenchido — campos vazios (RG, estado civil, profissão) simplesmente não entram na frase montada.

## Links relacionados
- [Leads e comercial](02-leads.md) — como um lead vira cliente
- [Dativo](05-dativo.md) — quando uma demanda dativa cria cliente automaticamente
- [Cobrança e parcelas](08-cobranca.md) — financeiro do cliente

## Qualificação vinda do tribunal (desde 18/11/2026)

A ficha tem também **RG, sexo, nome da mãe, nome do pai, naturalidade e nacionalidade** (migration 184; aparecem ao editar uma ficha existente). Com o login do PJe salvo, a rodada do MNI preenche esses campos, além de CPF, nascimento e endereço, **só quando estão vazios** e só quando o nome da ficha é idêntico ao da parte (regras em `src/services/mni/fichaPeloTribunal.ts`). Fichas criadas automaticamente a partir do tribunal trazem a observação "Cadastrado automaticamente com os dados do tribunal".

## Fichas incompletas (desde 21/12/2026)

Clientes → aba **Fichas incompletas**: cada cliente ativo com dado faltando (CPF, telefone, e-mail, endereço, nascimento, nome da mãe e RG; empresa só CNPJ, telefone, e-mail e endereço). Cada item diz quem completa:
- **o tribunal completa** (azul): o cliente tem processo ativo do TJES 1º grau que a consulta oficial (MNI) ainda não leu. CPF, endereço, nascimento, mãe e RG chegam sozinhos na próxima rodada (7h10, 11h10, 15h10, 19h10);
- **pedir** (cinza): só o cliente ou a equipe sabe. Telefone e e-mail são sempre "pedir".

Clientes com processo ativo vêm primeiro; dentro disso, quem falta mais. "Completar" abre a ficha para editar. O topo mostra quantos processos ativos estão sem cliente ligado. Regras em `src/services/fichasIncompletas.ts`; rota `GET /api/clients/fichas-incompletas`.

**Nome escondido pelo tribunal não vira ficha (desde 21/12/2026):** "EM SEGREDO DE JUSTIÇA", "SIGILO" e "***" não são nome de pessoa (`ehNomeOculto`, `src/services/fichaUnica.ts`). Antes, o DJEN criou uma ficha "EM SEGREDO DE JUSTIÇA" com 7 processos de pessoas diferentes.

## Ficha completa (desde 22/12/2026)

"Ficha" abre uma janela grande com a **visão geral**: processos e casos (clique abre), últimas movimentações, conversa no WhatsApp, pagamentos, avisos enviados e próximos prazos. As abas trazem cada assunto inteiro. No topo: editar cadastro, conversar, enviar documento, portal, imprimir e baixar dados (LGPD). O papel comercial, que não vê financeiro, continua na ficha simples. Dados: `GET /api/clients/:id/visao`.

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 22/12/2026 | Claude | Ficha completa do cliente numa janela só, com WhatsApp, avisos e pagamentos |
| 21/12/2026 | Claude | Aba "Fichas incompletas" (o que falta e se o tribunal completa ou é preciso pedir); "segredo de justiça"/"sigilo" não abrem ficha |
| 18/11/2026 | Claude | Ficha com RG, sexo, mãe, pai, naturalidade e nacionalidade, preenchidos pelo tribunal (MNI) só se vazios; fichas novas cadastradas a partir das partes que a Dra. representa |
| 23/10/2026 | Claude | Fila de e-mails da parceria mostra a data em que o e-mail chegou (coluna "Chegou em") |
| 18/10/2026 | Claude | Visão completa do cliente: busca na página inicial e tudo dele num lugar só (dativo/parceria/próprio, processos, financeiro, acordos, movimentações, prazos, documentos) |
| 07/10/2026 | Claude | Uma pessoa = uma ficha: todas as rotinas automáticas reaproveitam a ficha existente (CPF, nome sem acento, telefone, e-mail) |
| 07/10/2026 | Claude | Campo protegido "Senha do Meu INSS" na ficha (tabela própria, só admin/advogado/equipe, leitura registrada); senhas tiradas das descrições de casos |
| 30/09/2026 | Claude | Portal como hub: assinatura, checklist com envio, agendamento e mensagens dentro do portal |
| 03/09/2026 | Claude | Criação do documento |
| 23/09/2026 | Claude | Log de acesso LGPD ganha tela própria em Configurações (antes só existia gravação, sem consulta) |
| 24/09/2026 | Claude | Ficha completa do cliente (`/ficha`) passa a gerar log de acesso LGPD — só a tela simples de detalhe gerava, mas é a ficha completa que o sistema realmente usa pra abrir o cliente |
| 24/09/2026 | Claude | Campo de data de nascimento no formulário de cadastro/edição de cliente — a coluna já existia no banco (usada no aniversariante do briefing), mas só era preenchida por fluxos específicos |
| 24/09/2026 | Claude | CPF/CNPJ passa a ter o dígito verificador conferido antes de salvar (`src/utils/cpfCnpj.ts`) — antes aceitava qualquer texto |
| 24/09/2026 | Claude | Botão "Baixar dados (LGPD)" na ficha do cliente — atende pedido de portabilidade (art. 18) sem precisar de SQL manual; conclui as 5 ideias de prioridade alta da auditoria do módulo Clientes |
| 24/09/2026 | Claude | Campo de CEP no cadastro/edição — preenche o endereço sozinho via ViaCEP (1ª ideia de prioridade média) |
| 24/09/2026 | Claude | CNPJ (Pessoa Jurídica) preenche razão social e endereço sozinho via BrasilAPI |
| 24/09/2026 | Claude | Checagem de conflito de interesses ganha tolerância a erro de digitação (distância de edição) contra clientes e leads — `src/utils/nomeSimilar.ts` |
| 24/09/2026 | Claude | Botão "Enviar documento" direto na ficha do cliente — reaproveita o upload já existente da Central de Documentos |
| 24/09/2026 | Claude | Consentimento LGPD explícito no cadastro (`clients.lgpd_consent_at`, migration 134) — conclui as 5 ideias de prioridade média da auditoria do módulo Clientes |
| 24/09/2026 | Claude | `access_logs` ganha política de retenção (5 anos) na faxina mensal de LGPD — antes não tinha prazo nenhum e crescia pra sempre (`src/services/retentionService.ts`) |
| 24/09/2026 | Claude | Portal do Cliente ganha autoatendimento pra atualizar e-mail/telefone/endereço (`PUT /api/portal/me`) — antes o portal só consultava, qualquer correção dependia de pedir pra advogada |

---
◀ [Dashboard](00c-dashboard.md) · [Visão geral](00-visao-geral.md) · Próximo: [Leads e comercial](02-leads.md) ▶
