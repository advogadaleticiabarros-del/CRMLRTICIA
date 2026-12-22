# Documentação do CRM Jurídico — Visão geral

**Área:** Visão geral · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 03/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

> Documentação viva, escrita em blocos. Cada arquivo desta pasta cobre uma área do sistema. Versão web (mais fácil de ler, com navegação lateral): link compartilhado nas conversas — o conteúdo aqui é a fonte de verdade, sempre atualizado junto.

## TL;DR

O CRM Jurídico é o sistema único que roda toda a operação da Advocacia Letícia Barros — captação, atendimento, processos, dativo, financeiro e documentos, tudo integrado. Esta pasta documenta cada módulo em blocos separados, na ordem em que um caso realmente acontece.

## O que é este sistema

O CRM Jurídico é o sistema onde toda a operação do escritório da Dra. Letícia Barros acontece: da captação de um lead até o recebimento do honorário, passando pelo acompanhamento de processo, atendimento no WhatsApp e nomeações da Defensoria (Dativo). Foi construído sob medida para a prática solo dela — não é um CRM genérico adaptado.

Hoje roda para **1 advogada + 1 assistente** (Jessica), com uma camada de acesso separada para **correspondentes e parceiros** via portal próprio.

## Números atuais (levantado em 03/09/2026)

| Métrica | Valor |
|---|---|
| Clientes cadastrados | 177 |
| Processos (cases) | 41 |
| Demandas dativas | 24 |
| Leads no funil | 15 |
| Mensagens de WhatsApp | 2.739+ |
| Documentos guardados (MEGA) | 434 |

Estes números crescem todo dia — tratem como referência de escala, não contagem exata.

## Mapa dos módulos

Ordem de leitura recomendada (segue a jornada real de um caso: do primeiro contato ao fechamento, depois a operação interna, depois a base técnica):

0. [Fluxograma do sistema](00b-fluxograma.md)
0. [Dashboard (Cockpit e demais painéis)](00c-dashboard.md)
1. [Clientes e cadastro](01-clientes.md)
2. [Leads e comercial](02-leads.md)
3. [WhatsApp](03-whatsapp.md)
4. [Processos e prazos](04-processos.md)
5. [Dativo](05-dativo.md)
6. [Documentos e peças](06-documentos.md)
7. [Agenda e compromissos](07-agenda.md)
8. [Cobrança e parcelas](08-cobranca.md)
9. [Repasses e parcerias](09-repasses.md)
10. [Monitoramento automático](10-monitoramento.md)
11. [Briefing diário](11-briefing.md)
12. [Usuários e acesso](12-usuarios.md)
13. [Onde tudo roda (infraestrutura)](13-infraestrutura.md)
14. [Runbook — o que fazer quando algo quebra](14-runbook.md)
15. [Onboarding](15-onboarding.md)
16. [Ferramentas e acessos](16-ferramentas-acessos.md)
17. [Decision Log](17-decision-log.md)
18. [Pesquisa de Leis](18-pesquisa-de-leis.md)
19. [Assistente de voz](19-assistente-de-voz.md)

## Escritório virtual e Métricas da IA (desde 14/10/2026)

Menu **Escritório virtual**: uma sala em 3D (isométrica) com os **29 agentes** do escritório em estilo minifigura, trabalhando ao vivo:
- 🟢 **trabalhando:** o agente digita na mesa e mostra num balão o que acabou de fazer;
- 🟡 **disponível:** ele circula pela copa, biblioteca, pebolim e videogame;
- ⚪ **desligado:** cochila na mesa (inclui os agentes ainda em construção);
- 🔴 **com erro:** fica na mesa com ⚠️.

**Na sala:**
- a pessoa logada anda pelas setas ou clicando no chão;
- perto de um agente, pode **ver o trabalho dele** (histórico das últimas ações) ou **chamá-lo ao gabinete da Dra.**;
- **Reunir a equipe** leva todos para a sala de reunião;
- o relógio marca a hora real de Brasília e a janela muda de dia para noite.

**Nomes:** Dra. ou Dr. + nome (Dra. Clara, Dr. Lucas, Dr. Davi, Dra. Paula…), escolha da Jessica em 14/10/2026. A Laya (a IA) e o Enzo (estagiário) ficam sem título. **Visual:** todos de terno (desde 14/10/2026, pedido da Jessica). A cor de cada agente aparece na gravata dos homens, no lenço das mulheres e no crachá.

**Setores (desde 13/11/2026, pedido da Jessica):** cada setor é uma **sala separada**, com chão próprio, divisórias baixas na cor do setor, porta com tapete e uma placa com o nome. Entre as salas há corredores (carpete cinza): um no meio das duas colunas de salas, um entre cada sala e a seguinte e um na frente de todas, todos ligados ao corredor principal. Os agentes entram e saem pela porta e andam pelos corredores. Setor pequeno (até 2 agentes) divide o espaço com o vizinho, cada um na sua sala. As salas são:
- 🗂️ **Gestão e secretaria:** Laya, Dra. Clara, Dra. Aurora, Dra. Rita e o Cérebro (este na biblioteca);
- 🤝 **Comercial:** Dra. Carla, Dra. Bianca, Dr. Felipe, Dra. Camila, Dr. Rafael, Dr. Otávio e Dra. Helena;
- 💬 **Atendimento:** Dr. Wagner e Dra. Lívia;
- ⚖️ **Produção jurídica:** Enzo, Dra. Júlia, Dr. Augusto, Dr. Lucas e Dra. Vera;
- 📡 **Controladoria jurídica:** Dr. Davi, Dra. Tereza, Dr. Edu, Dr. Vítor, Dra. Paula e Dra. Agnes;
- 💰 **Financeiro:** Dr. Fábio e Dra. Pietra;
- 🛡️ **Qualidade e TI:** Dr. Bento e Dr. Tomás.

Os setores ficam em `SETORES` (`src/services/escritorioVirtual.ts`) e cada agente tem o campo `setor`. Para mudar alguém de setor, troque esse campo. A planta se refaz sozinha (`planejarSala` em `public/escritorio.js`: as salas maiores entram primeiro, cada uma na coluna mais curta, e o andar fica mais fundo se precisar). Os caminhos saem pela porta (`saidaDaSala`), e um teste confere que nenhum caminho atravessa parede. Os cartões abaixo da sala também vêm agrupados por setor.

**A CEO (desde 13/11/2026):** a **Dra. Letícia, advogada chefe**, senta no gabinete (placa "Diretoria"). Ela é negra, de cabelo black grande caindo para baixo (pedido da Jessica), e usa terno preto, lenço dourado, óculos e coroa, conferindo papéis. Ela não é um agente: é quem recebe tudo o que a equipe entrega.
- Envelopes voam das mesas até a mesa dela o tempo todo (mais de quem está trabalhando), com o ícone do setor de quem mandou.
- O número em cima dela é o que espera a conferência dela (vermelho quando há mensagem urgente).
- Clicar nela, no botão **👑 Mesa da Chefe** ou no cartão "Diretoria" abre a **Mesa da Chefe**:
  - **Para conferir:** mensagens para aprovar, propostas para aprovar, contratos para revisar, prazos para confirmar, dados da ficha para conferir e erros do sistema;
  - **Avaliações da equipe:** sentenças lidas, documentos com ponto grave, possíveis clientes com chance alta e avisos da carteira (7 dias);
  - **Ideias da última reunião** e **recados da equipe** (o que cada agente fez nas últimas 24h).
- Cada item abre a tela certa. Regras em `src/services/mesaDaChefe.ts` (testes em `tests/mesaDaChefe.test.mjs`); dados em `GET /api/escritorio/chefe`.

**Temas festivos (desde 13/11/2026):** a sala se decora sozinha pela data de Brasília:
- Réveillon (27/12 a 06/01): fogos na janela, confete dourado, chapéu de festa;
- Natal (01/12 a 26/12): árvore com presentes, luzes no varal, neve, gorro de Papai Noel;
- Carnaval (sexta a Quarta-feira de Cinzas): serpentina, confete, máscaras;
- Páscoa (semana da Páscoa): ovos, coelho, orelhas de coelho;
- Dia da Mulher (06 a 08/03) e Dia das Mães (sexta a domingo do 2º domingo de maio): flores e pétalas;
- Festa Junina (01/06 a 10/07): bandeirinhas, fogueira, chapéu de palha;
- Dia do Advogado (09 a 11/08): balões, bolo, confete dourado;
- Independência (01 a 07/09): bandeirinhas verde e amarelo e a bandeira do Brasil.

O seletor **🎉 Tema** na barra escolhe à mão (Automático, Sem tema ou qualquer tema). A escolha fica guardada só naquele navegador. Com "reduzir movimento" ligado no computador, confete, neve e envelopes não aparecem.

**Quadro de cartões** (abaixo da sala), um por agente, agrupados por setor:
- status: Trabalhando agora, Parado, Desligado ou Com erro;
- o que ele faz, em uma linha;
- os números reais do dia, por exemplo: decisões lidas hoje, prazos a confirmar, publicações novas no DJEN, minutas do estagiário, parcelas atrasadas, cópias de segurança;
- a última ação, com "há X min".

Clicar no cartão abre o histórico do agente. Os números vêm de `metricasDosAgentes` em `src/routes/escritorio.ts`.

**Cérebro** (desde 14/10/2026): a biblioteca do escritório. Fica numa mesa dentro da biblioteca, com um 🧠 em cima. Clicar nele abre três abas:
- **Perguntar:** responde com base nas notas do Obsidian, citando a nota usada; se não achar, diz "não encontrei".
- **Atualizar do Obsidian:** você escolhe a pasta do cofre e ele lê as notas `.md` (só o que mudou; nota apagada no cofre sai da biblioteca). Desde 25/11/2026 isso acontece sozinho pela **ponte do Obsidian** (ver abaixo); a aba fica para atualizar à mão.
- **Organizar o cofre:** links quebrados, títulos repetidos, notas soltas, sem etiqueta ou vazias, e o "Mapa do cofre.md" para baixar e colocar no Obsidian.

**Ponte do Obsidian** (desde 25/11/2026): um programa no computador do escritório (tarefa do Windows "CRM - ponte do Obsidian", `scripts/ponte-obsidian/ponte.mjs`) mantém o cofre e o CRM em dia sem botão nem comando: ao ligar, 30 s depois de qualquer mudança no cofre e a cada 10 min.
- **cofre → CRM:** toda nota `.md` vai para o Cérebro; toda ficha em `.../Fichas/` vai para a biblioteca de modelos de peça (com o texto do `.docx`);
- **CRM → cofre:** `Clientes/` (uma nota por cliente, com todos os casos e os anexos), `Documentação Técnica/` (o manual publicado no servidor), `Escritório Virtual.md` (de `docs/escritorio-virtual/ficha-escritorio-virtual.md`) e `Mapa do cofre.md`.

Cada pasta tem um único dono: o CRM só escreve nessas pastas e arquivos; o resto do cofre é da Dra. A situação aparece em Configurações → Biblioteca de modelos de peça; 24 h sem sinal vira erro do sistema (rotina `obsidian:ponte-vigia`). Rotas em `/api/obsidian-ponte` (chave `OBSIDIAN_PONTE_TOKEN`); regras em `obsidianPonte.ts`.

**Dentro do programa para Windows (desde 22/12/2026, versão 0.4.0):** a mesma ponte (`rodarPonteObsidian`) roda no programa "CRM Jurídico", no computador que tem `%USERPROFILE%\.crm-ponte-obsidian.json`. O ícone perto do relógio mostra "Obsidian: em dia (hora)" e tem "Atualizar o Obsidian agora". Uma **trava** (`%LOCALAPPDATA%\crm-ponte-obsidian	rava.json`, renovada a cada minuto, velha depois de 3 min) faz só uma ponte escrever no cofre. Enquanto a tarefa antiga do Windows estiver rodando (a cópia dela não conhece a trava), o programa não liga a dele e mostra "a tarefa antiga do Windows está cuidando"; desligada a tarefa, ele assume em até 10 min.

Ele também repassa as teses da casa ao **Enzo** antes de cada minuta. A rotina `cerebro:indexar` (a cada 10 min) calcula o sentido de cada trecho para a busca. Código em `cerebro.ts` (regras), `cerebroServico.ts` e `routes/cerebro.ts`; tabelas `cerebro_notas` e `cerebro_trechos` (migration 157).

**Dra. Júlia e Dra. Vera** (desde 21/10/2026; antes "em construção"), com o acervo de leis da tela **Pesquisa de Leis** (ver [18-pesquisa-de-leis](18-pesquisa-de-leis.md)):
- **Dra. Júlia, pesquisa de leis e jurisprudência:**
  - mantém o acervo atualizado (rotina `leis:atualizar`, domingo 5h15);
  - antes de cada minuta, petição ou análise do caso, entrega ao redator só os artigos, súmulas e temas que existem, com o texto oficial.
- **Dra. Vera, verificadora de citações:** separada de quem redige, confere na revisão cada citação da peça. Diz se a citação existe, se está em vigor e se o texto oficial sustenta o que a peça afirma.

**Esteira comercial** (desde 14/10/2026), de hora em hora das 8h às 19h, com trava para nada sair duas vezes (`esteira_avisos`, migration 158):
- **Dra. Bianca, produtora de propostas:**
  - pega o possível cliente em "documentação pendente" ainda sem proposta;
  - prepara o pedido dos dados que faltam para o contrato (rascunho para aprovar) e checa conflito de interesses (se a pessoa é parte contrária em algum caso);
  - puxa o valor de tabela: a tabela da Dra. em `office_settings.tabela_honorarios` ou, sem ela, a mediana das propostas aceitas da área; êxito de 30%;
  - aplica a política de parcelamento (`office_settings.politica_parcelamento`) e manda o resumo **só para a Dra.** no WhatsApp;
  - ela responde **aprovar 123**, **ajustar 123 total 1500, entrada 500, 5x, êxito 30%** ou **recusar 123**; só depois do "aprovar" a proposta vai ao cliente.
- **Dr. Felipe, fechador de contratos:**
  - assim que a proposta é aceita, avisa a Dra. "🤝 Contrato fechado" para revisar e gerar o link (desde 19/10/2026), e de novo se passar 1 dia sem revisão;
  - com o link enviado (`enviado_assinatura`), prepara o lembrete de assinatura ao cliente em D+1 e D+3 (rascunho para aprovar) e avisa a Dra. se parar 7 dias.
- **Dra. Camila, coletora de documentos e provas:**
  - desde 19/10/2026, já no aceite da proposta (contrato de até 3 dias), sem esperar a assinatura, **prepara para a equipe aprovar** o pedido de documentos e provas conforme o **tipo da causa**. Reclamante recebe: documento com foto, comprovante de endereço, Carteira de Trabalho em PDF mostrando o contrato, extrato do FGTS em PDF, as provas conforme o assunto (ponto, prints, áudios, testemunhas, CAT…), conversas do WhatsApp e a transcrição da reunião;
  - quem está sendo processado (defesa, conciliação, execução) recebe outra lista: a notificação ou citação recebida e os documentos do que estão cobrando;
  - confere o que chegou e prepara a cobrança em D+2, D+5 e D+10, sempre como rascunho para aprovar;
  - **desde 19/10/2026, nenhum agente manda mensagem ao cliente sozinho:** tudo vai para Escritório virtual → "Mensagens para aprovar", com o contexto;
  - completo, escreve o **relato do cliente** a partir das conversas do WhatsApp e avisa a Dra.
- **Dr. Otávio, copiloto comercial da Dra. (desde 16/10/2026):**
  - **Qualificação em %:** para cada possível cliente cadastrado, a IA só extrai os sinais da conversa. A conta é regra fixa (`copilotoComercial.ts`) e dá três números: **capacidade de pagar**, **potencial do caso** e **chance de fechar**, mais a forma sugerida (entrada + parcelas, entrada menor ou só êxito). Os sinais são:
    - situação de trabalho, salário e verbas a receber;
    - valor estimado da causa e urgência;
    - quem decide e engajamento;
    - forma de pagamento preferida e se achou caro.

    Fica gravada no lead (`capacidade_pct`, `potencial_pct`, `fechamento_pct`, `capacidade_sinais`; migration 161), é refeita no máximo a cada 20 minutos e aparece na mensagem de aprovação da proposta.
  - **Perguntas sutis:** a Dra. Lívia encaixa uma por vez, sem citar valores, o que ainda falta saber: se está trabalhando, o salário, se recebeu a rescisão ou o FGTS, se decide sozinha(o), se prefere Pix, cartão ou parcelado.
  - **Copiloto:** a cada mensagem nova, nos dois sentidos (inclusive a que a Dra. digita no celular ou envia pela tela do CRM), ele espera 2 minutos. Se a Dra. ou a equipe falou na conversa nas últimas 24 h e aparece a intenção de proposta, manda **só para a Dra.** no WhatsApp:
    - a %;
    - a sugestão de valores (tabela da Dra., senão a OAB/RJ, senão o histórico);
    - a forma de pagamento conforme a capacidade;
    - a próxima mensagem no tom dela;
    - o comando **montar proposta N**, que faz a Dra. Bianca montar na hora.

    A intenção é reconhecida por frases como "quanto custa?", "dá pra parcelar?", "quero contratar" ou, da Dra., "vou te mandar a proposta". O aviso sai uma vez por dia por conversa e nada vai ao cliente. Para desligar: `COPILOTO_DESLIGADO=1`.
  - **Painel:** Escritório virtual → Dr. Otávio, com os qualificados do maior para o menor e o porquê de cada %.
- **Tabela de honorários da OAB/RJ (desde 16/10/2026):** é o parâmetro das propostas (`tabelaOabRj.ts`), com 18 itens das áreas do escritório.
  - **Valor de cada item:** o mínimo da tabela e a sugestão média RJ/MG/SP. O sugerido é o maior dos dois.
  - **Ordem de uso:** a tabela da Dra. (`tabela_honorarios`), depois a OAB/RJ, depois a mediana das propostas aceitas e, por último, só êxito.
  - **Itens fixos:** 1/3 de entrada (art. 22, §3º, do Estatuto) e o resto em 4x. É provisório até a Dra. definir as regras de pagamento.
  - **Reclamante trabalhista (14.11 e 14.18):** cobrado sobre o valor econômico, então fica só êxito de 30%, com o mínimo da tabela.
  - **Piso ético:** o da OAB/ES, seccional onde o serviço é prestado (CED, art. 48, §6º). A tabela da OAB/ES é em URH, a "Unidade Referencial de Honorários", cujo valor muda todo mês (outubro/2026: R$ 216,22).
- **Dr. Rafael, negociação (desde 16/10/2026):** quando o possível cliente responde à proposta com objeção, ele prepara a resposta em rascunho. Detalhes em `03-whatsapp.md`.
- **Dra. Helena, analista de documentos (desde 16/10/2026):**
  - **Quando roda:** quando a Dra. Camila completa os documentos, de novo quando chega documento novo (rotina `analista:documentos-novos`, de hora em hora das 8h às 19h) e pelo botão "Analisar" na janela dela.
  - **O que lê:** cada foto e PDF do cliente, do WhatsApp e do CRM. A IA só lê; a leitura de cada arquivo é guardada em `documento_leituras` para não pagar duas vezes.
  - **O que cruza** com a história contada (relato da Dra. Camila, resumo do atendimento e falas do cliente no WhatsApp), por regras fixas em `analistaDocumentos.ts`:
    - nome e CPF;
    - empresa e CNPJ;
    - datas de entrada e saída: registro depois da data contada pode indicar período sem carteira;
    - salário: o contado maior que o do documento pode indicar pagamento por fora;
    - "sem carteira" contra uma CTPS com o contrato;
    - meses sem depósito de FGTS (a favor do cliente);
    - comprovante de endereço com mais de 3 meses ou em nome de outra pessoa;
    - gestação começando antes ou depois da dispensa, contando 30 dias de aviso;
    - prescrição de 2 anos, vencida ou a até 90 dias de vencer;
    - documento ilegível, cortado ou com sinal de alteração.
  - **Segundo olhar:** a IA aponta o que as regras não cobrem, marcado "conferir".
  - **Resultado:** relatório nos documentos do caso ("Análise dos documentos — Nome"), registro em `analises_documentos` (migration 160) e resumo à Dra. no WhatsApp (🔴 graves, 🟡 atenção, 🟢 a favor).
  - **Ao cliente:** só o pedido neutro de reenvio (ilegível, cortado, comprovante antigo), uma vez por dia. Divergência e prescrição vão só para a Dra. O botão da tela não manda nada ao cliente.

Regras em `esteiraComercial.ts`; banco e envio em `esteiraComercialServico.ts`. Ao cliente só saem pedidos e lembretes; a proposta, só com a aprovação da Dra.

**Sociedade dos agentes** (desde 15/10/2026): a equipe conversa, se reúne e lembra.
- **Conversas entre colegas:** a cada 10 minutos, as ações reais viram conversa. Exemplos:
  - o Dr. Lucas avisa a Dra. Paula do prazo da sentença que leu;
  - a Dra. Camila avisa o Enzo que os documentos estão completos;
  - a Dra. Bianca passa a proposta ao Dr. Felipe;
  - o Dr. Vítor passa cada pendência da carteira ao colega que cuida dela (Tereza, Paula, Lucas, Enzo, Fábio, Clara) e entrega o raio-x do dia à Dra. Clara (ver [Monitoramento](10-monitoramento.md#raio-x-da-carteira-do-dr-vítor-desde-19112026)).

  Os textos usam só os fatos da ação, sem inventar nada (`sociedadeAgentes.ts`). Aparecem em balões na sala, com uma linha até o colega, e no Mural.
- **Reunião da equipe:** todo dia às 18h15, ou pelo botão "Fazer a reunião agora" no Mural. A Dra. Clara conduz:
  - a IA escreve a ata, as falas e as ideias **só a partir do que cada agente fez no dia**;
  - o que cada um aprendeu vai para a memória.
- **Memória que não se apaga** (`agente_memorias`): aprendizados das reuniões e as correções que a equipe faz nas respostas da Dra. Lívia. Elas entram nas próximas respostas.
- **Botão "💬 Mural da equipe":** última reunião com ideias para a Dra., conversas e o que a equipe aprendeu.

Importante: os agentes não têm consciência. É uma simulação de equipe com memória persistente, baseada no trabalho real.

**Métricas da IA** (botão azul), por período de 7, 30 ou 90 dias:
- possíveis clientes e quantos a IA qualificou;
- decisões lidas;
- movimentações analisadas;
- suas intervenções (prazos confirmados e descartados);
- Laya acionada e % de IA sem custo;
- trabalho por agente, prazos detectados, resultado das decisões lidas, propostas e automações;
- gráficos por dia da IA paga (OpenAI), da Laya e da IA grátis (Groq e Gemini).

**De onde vêm os dados:**
- **agentes e status:** `src/services/escritorioVirtual.ts`; cada agente é dono de rotinas de `job_runs` e/ou registra ações em `agente_acoes` (migration 156);
- **API:** `GET /api/escritorio`, `/agente/:id` e `/painel-ia`;
- **contagem de IA:** `ia_uso_diario`;
- **tela:** `public/escritorio.js`.

Testes em `tests/escritorioVirtual.test.mjs`, `painelIa.test.mjs`, `laya.test.mjs` e `escritorioFrontend.test.mjs`.

## Dashboard abre primeiro e largura total (desde 02/10/2026)

- Ao abrir o CRM (e após entrar por senha ou Face ID), a primeira tela é sempre o **Dashboard** (cockpit: a receber/a pagar, prazos críticos, intimações, movimentações e agenda do dia). No menu: Dashboard e Hoje no topo.
- **Largura total em todas as telas:** removidos os tetos de largura (1200/1280/1400/1560px) que deixavam faixas vazias nas laterais em monitores largos. Margens fixas e enxutas (24–32px desktop, 16px celular); KPIs e painéis se esticam para preencher a linha inteira (sem buraco no fim da grade); janelas largas aproveitam até 1180px. Bloco "LARGURA TOTAL" no fim de `public/styles.css`.

## Botão "+ Registrar" (desde 02/10/2026)

No topo de toda tela (equipe do escritório). Pergunta "O que você quer registrar?" e abre o formulário curto certo: **Recebi um pagamento**, Prazo processual, Compromisso, Tarefa, Acordo, Cliente, Possível cliente.

## Menu enxuto e "?" em cada tela (desde 02/10/2026)

**Atualização (02/10/2026, mesmo dia):** a pedido da usuária, os títulos de seção foram removidos — o menu é uma lista única, sem divisões nem "Mais", na ordem: Dashboard, Hoje, Novo atendimento, Possíveis clientes, Propostas, Contratos, Clientes, Processos, Andamentos nos tribunais, Peças em produção, Dativo, Correspondente, Parcerias, Agenda, Prazos e tarefas, Financeiro, Documentos, Assistente de IA, Newsletter, Fases dos processos, Rentabilidade e custos, Advogados/OAB, Configurações. Versão anterior (substituída): O menu lateral deixou de ser uma lista de 24 itens e virou grupos: **Hoje · Atendimento** (novo atendimento, possíveis clientes, propostas, contratos) **· Clientes e processos** (clientes, processos, andamentos nos tribunais, peças em produção, dativo, correspondente, parcerias) **· Agenda e prazos · Financeiro · Documentos** (documentos, assistente de IA) **· Relatórios**, e **Mais** (recolhido: newsletter, fases dos processos, rentabilidade e custos, advogados/OAB) + Configurações. Nomes em português simples: Leads → "Possíveis clientes", Dashboard → "Relatórios", Monitoramento → "Andamentos nos tribunais", Produção → "Peças em produção", Fases (Kanban) → "Fases dos processos", Controladoria → "Rentabilidade e custos", IA Jurídica → "Assistente de IA". As rotas (#leads, #monitor…) não mudaram. Papéis com poucas telas (cliente, parceiro, estagiário) seguem com a lista simples.

Cada tela tem um **"?"** ao lado do título com uma ou duas frases dizendo para que ela serve e o que fazer (`AJUDA_TELAS` em `public/app.js`).

## Tela "Hoje" — página inicial (desde 02/10/2026)

Primeira tela ao entrar (admin/advogado/equipe). Uma lista só com tudo que precisa de você, do mais urgente para o mais tranquilo, cada item com o botão que resolve:

- 🔴 prazo que vence hoje, audiências de hoje, prazos a confirmar que vencem em até 5 dias, WhatsApp com alguém esperando 24h+;
- 🟠 WhatsApp aguardando resposta, leads sem resposta 24h+, parcelas atrasadas, repasses ao cliente, intimações para conferir;
- 🟡 propostas aguardando resposta (quantas ainda não foram abertas), tarefas atrasadas, processos com cliente a conferir, processos duplicados, acordos para registrar.

Lista vazia = "Tudo em dia 🎉". No topo, o **painel de saúde**: WhatsApp, Google Agenda, e-mail da parceria, e-mail do tribunal, consulta aos tribunais e cópia de segurança — verde quando funciona; vermelho com "o que fazer" quando cai. Regras em `src/services/hojeRegras.ts` (testadas); dados em `GET /api/hoje`.

## Busca global no celular ("assistente de bolso")

Desde 29/09/2026, a barra de abas do celular tem um botão **Buscar** — de qualquer tela, abre uma busca única que mostra **cliente OU processo** juntos, com a **última movimentação** de cada processo já na lista (sem precisar abrir a ficha). No computador, o mesmo atalho abre com **Cmd/Ctrl+K**. Toque no resultado abre a ficha direto (cliente) ou o detalhe do processo. A última movimentação usa a mais recente entre o que foi lançado manualmente e o que o monitoramento automático captou — o que for mais novo. Só aparece pra quem tem acesso a Clientes/Processos (não aparece no portal do cliente/parceiro).

**Corrigido em 29/09/2026 (relato real — busca lenta, resultado só com o nome):** a busca ficou mais rápida (o "contém, em qualquer posição" não usa índice do banco; agora tenta primeiro o começo do nome/processo, que é indexado) e mais confiável (uma resposta antiga não sobrescreve mais uma mais nova, se a rede oscilar). Cada resultado agora mostra telefone/CPF (cliente) ou última movimentação (processo) direto na lista, com uma seta indicando que dá pra tocar — tocar sempre abre a ficha completa.

## Barra de abas do celular reorganizada

Desde 29/09/2026, a barra de abas do celular (equipe do escritório) é: **Início, Prazos, Clientes, Buscar, Mais** — decisão da Dra. Letícia, que confirmou querer sempre à mão o resumo do dia, os prazos e a busca de cliente/processo. Processos, WhatsApp, Financeiro, Dativo e o resto continuam a 1 toque em "Mais" (o mesmo menu completo, não ficaram escondidos, só saíram da barra fixa — ela pediu explicitamente acesso a tudo, só não precisa disso sempre visível). Segue o padrão da Apple de no máximo 5 abas fixas.

## Modais viram "sheet" no padrão iOS (celular)

Desde 29/09/2026, todo modal do sistema (é um componente ÚNICO, reaproveitado por toda tela — cadastro, ficha, formulário, filtro) ganhou o comportamento de "sheet" do iOS no celular: sobe da base da tela (em vez de nascer do centro), tem a alcinha de arrastar no topo, e arrastar pra baixo pelo cabeçalho fecha o modal — mesmo gesto de qualquer app nativo da Apple. Respeita "reduzir movimento" (acessibilidade) e não muda nada no computador nem nas cores/fontes/espaçamentos do sistema (design system intocado, só a posição/animação/gesto no celular). Como é um componente único, a mudança já vale pra toda tela que usa modal, sem precisar mexer tela por tela.

## Mais padrões iOS aplicados de uma vez (29/09/2026)

Pedido direto da Dra. Letícia — "está difícil gerir" pelo celular. Aplicado via componentes ÚNICOS e compartilhados (não telas isoladas), então já vale pra todo lugar do sistema de uma vez:

- **Título grande que encolhe ao rolar ("Large Title")** — o título de cada tela (ex.: "Clientes", "Processos") começa grande e encolhe assim que a lista começa a rolar, sobrando mais espaço de leitura. Some junto o subtítulo e o filete dourado. Troca de tela sempre volta com o título grande. **Completo em 29/09/2026:** o título não só encolhe — ele "migra" pra barra do topo (troca de lugar com a saudação "Bom dia, Letícia..."), igual ao comportamento real do Large Title do iOS, não uma aproximação.
- **Abas em "segmented control"** — toda `.tabs` do sistema (usada em dezenas de telas) virou o "pill" cinza com aba ativa em branco/destacada, igual ao seletor de segmentos do iOS, em vez do sublinhado do desktop. Só no celular.
- **Campo de busca/filtro** — os campos de texto dentro da barra de ferramentas (`.toolbar`) ganharam o visual preenchido/arredondado de barra de busca do iOS, igual ao campo da busca global.

Nada de cor, fonte ou raio novo foi inventado — tudo reaproveita as variáveis que já existiam no sistema (`--bg`, `--surface`, `--gold`, `--navy`, `--border`). Só a forma, a posição e o comportamento no celular mudaram.

## Muitos botões de ação viram "Ações ⋯" (celular)

Pedido da Dra. Letícia: revisar como otimizar listas com muitos botões. **Investigação (29/09/2026):** "arrastar pra revelar" (padrão comum em apps de lista) entraria em conflito com o cartão mobile que já existe — a coluna de ações já vira botões largos e sempre visíveis no rodapé do cartão, não fica escondida competindo espaço. Implementado, em vez disso, o equivalente correto do iOS: quando uma lista tem **3 ou mais** botões de ação (Editar/Abrir/Excluir etc.), eles somem e viram um único botão **"Ações ⋯"**, que abre uma folha (o mesmo modal-sheet) listando cada ação. Automático — qualquer tabela nova do sistema já ganha isso sozinha, sem precisar mexer na tela que a criou. Com 1 ou 2 botões, nada muda (não precisa condensar). Só no celular; no computador os botões continuam lado a lado, como sempre.

## Acabamento visual em todas as telas e larguras (desde 22/12/2026)

Pedido da Jessica: "nada com inconsistência visual, com cara de IA e disfuncional", inclusive no monitor em pé. Medido por programa em todas as telas e abas, em cinco tamanhos: computador (1536 e 1920 px), monitor em pé (1080×1920), tablet em pé e celular.

- **Cartões e tabelas na largura toda.** Saiu a regra antiga que deixava os cartões com 85% ou 90% da largura, centralizados, entre 768 e 1439 px. As tabelas ficavam desalinhadas dos indicadores acima e cortadas. Se a tabela não couber (monitor em pé), ela rola dentro do cartão; até 1366 px as células ficam mais justas para caber sem rolar.
- **Indicadores (KPI).** A linha de apoio ("Total … · parceira …") fica abaixo do número, quebra linha e nunca é cortada (`kpi(rótulo, valor, classe, apoio)`).
- **Escrita.** Nenhuma tela escreve "processo(s)": `plural(n, 'processo(s) novo(s)')` escreve "1 processo novo" / "3 processos novos" (`public/texto.js` na tela, `src/utils/plural.ts` no servidor). Nomes que vieram inteiros em CAIXA ALTA aparecem como nome próprio (`nomePessoa`; o cadastro não muda; nome digitado em caixa mista fica como foi digitado), CPF/CNPJ e telefone com máscara (`docFormatado`, `telefoneFormatado`).
- **Etiquetas.** Um estilo só (`.etiqueta`, `.etiqueta.escura`, `.etiqueta.alerta`) para área, Dativo, Parceria, Defesa e Movimentação; sem caixa alta.
- **Produção.** Sem a faixa colorida no topo do cartão. O prazo é escrito: "Dia 6 de 10", "Atrasado · 14 dias"; média da etapa "média 21 dias"; "Nenhuma peça nesta etapa". Etiqueta da parceria legível.
- **Botão da Lívia.** Menor, e toda tela reserva espaço no fim para o último botão nunca ficar atrás dele.
- **Abas.** Trocar de aba rápido não mostra mais "Cannot set properties of null" (`abrirAba`). No celular e tablet, as abas ficam numa faixa que desliza, e a aba tocada vem para o meio.
- **Topo.** De 881 a 1279 px, saudação numa linha e "Descobrir processos" só com o ícone; no celular, sem a saudação cortada e sem "tela cheia".
- **Sem enfeite.** Sem emojis na interface do Escritório virtual (os enfeites dos temas continuam dentro do desenho), sem degradê, sem maiúsculas espaçadas, letra mínima de 11 px.

- **Páginas que o cliente abre** (proposta, assinatura, verificação, agendamento): mesmas regras só na tela, rótulos em escrita normal, botões e cartões lisos, sem numeração decorativa; a versão impressa da proposta não muda. Botão da Lívia some enquanto uma janela está aberta.

Para conferir qualquer mudança visual futura: skill `previa-visual`, scripts `auditar.mjs` (telas) e `auditar-paginas.mjs` (páginas avulsas e janelas).

## FAQ

**Essa documentação é gerada automaticamente ou alguém escreveu?** Foi escrita lendo o código-fonte real do sistema (rotas, regras de negócio, banco de dados) — não é um chute nem um template genérico preenchido. Cada afirmação aqui corresponde a um comportamento que existe de fato no CRM em 03/09/2026.

**E se o sistema mudar depois de hoje?** Desde 04/09/2026, atualizar a documentação faz parte de terminar qualquer tarefa neste repositório (regra em `CLAUDE.md`) — não precisa mais pedir separadamente. Mesmo assim, trate a data de "última atualização" de cada arquivo como referência de confiança, e avise se notar algo desatualizado.

**Onde vejo isso de um jeito mais bonito de ler?** No link do artefato publicado (peça pra Claude te passar de novo se perdeu) — mesmo conteúdo, com menu lateral e navegação por clique.

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 22/12/2026 | Claude | Ponte do Obsidian dentro do programa para Windows (0.4.0), com trava para só uma ponte escrever no cofre |
| 22/12/2026 | Claude | Acabamento visual em todas as telas e larguras (monitor em pé, tablet, celular): cartões na largura toda, tabelas que rolam em vez de cortar, plural e nomes escritos direito, etiqueta única, Produção sem faixa colorida, abas sem erro ao trocar rápido |
| 25/11/2026 | Claude | Ponte do Obsidian: cofre e CRM em dia sozinhos (Cérebro, modelos de peça, Clientes/, manual, ficha do Escritório Virtual, Mapa do cofre) |
| 19/11/2026 | Claude | Dr. Vítor com raio-x diário da carteira e repasse aos colegas, que vira conversa no mural |
| 13/11/2026 | Claude | Escritório virtual: cada setor numa sala separada (divisórias, porta e corredores) e a CEO negra de cabelo black |
| 13/11/2026 | Claude | Escritório virtual: setores com área própria na sala, a CEO (Dra. Letícia) com a Mesa da Chefe, temas festivos automáticos e conserto das mesas que sumiam |
| 21/10/2026 | Claude | Pesquisa de Leis (bloco 18) e Dra. Júlia e Dra. Vera em funcionamento |
| 16/10/2026 | Claude | Dr. Otávio (qualificação em % e copiloto da Dra. nas conversas, comando "montar proposta N") e tabela da OAB/RJ como parâmetro das propostas |
| 16/10/2026 | Claude | Dr. Rafael (objeções à proposta, ética da OAB, modo rascunho) e Dra. Helena (análise crítica dos documentos contra a história contada) |
| 15/10/2026 | Claude | Dra. Lívia (atendente, modo rascunho, tom de voz da Dra.) e sociedade dos agentes (conversas, reunião diária, memória, Mural) |
| 14/10/2026 | Claude | Cérebro (biblioteca do Obsidian) e esteira comercial (Dra. Bianca, Dr. Felipe, Dra. Camila) |
| 14/10/2026 | Claude | Nomes com Dr./Dra. (menos Laya e o estagiário) |
| 14/10/2026 | Claude | Agentes de terno e quadro de cartões (status, o que faz, números do dia, última ação) abaixo da sala |
| 14/10/2026 | Claude | Escritório virtual (sala com 20 agentes ao vivo) e Métricas da IA |
| 02/10/2026 | Claude | Menu sem títulos de seção (lista única) |
| 02/10/2026 | Claude | Dashboard como primeira tela; largura total em todas as telas |
| 02/10/2026 | Claude | Botão "+ Registrar" único |
| 02/10/2026 | Claude | Menu enxuto em grupos + "?" de ajuda em cada tela |
| 02/10/2026 | Claude | Tela "Hoje" como página inicial, com painel de saúde |
| 03/09/2026 | Claude | Criação do documento — visão geral e mapa dos 13 blocos |
| 04/09/2026 | Claude | Adicionados fluxograma, Runbook, Onboarding e Ferramentas/acessos; documentação auto-mantida virou regra do projeto (CLAUDE.md) |
| 04/09/2026 | Claude | Adicionado Decision Log (bloco 17) — documentação completa, 17 de 17 blocos |
| 29/09/2026 | Claude | Listas com 3+ botões de ação condensam num "Ações ⋯" (folha) no celular — automático em toda tabela do sistema, sem mudar tela por tela |
| 29/09/2026 | Claude | Título compacto migra pra barra do topo ao rolar (em vez de só sumir) — comportamento completo do Large Title do iOS |
| 29/09/2026 | Claude | Título grande que encolhe ao rolar, abas em "segmented control" e campo de busca/filtro em estilo iOS — reaproveitando só as variáveis de cor/espaçamento já existentes |
| 29/09/2026 | Claude | Modal vira "sheet" no padrão iOS no celular (sobe da base, alça de arrastar, arrastar fecha) — componente único, vale pra toda tela do sistema |
| 29/09/2026 | Claude | Busca global mais rápida (prioriza prefixo indexado) e mais informativa (telefone/CPF e última movimentação já na lista, resultado antigo não sobrescreve mais o novo) — relato real da Dra. Letícia |
| 29/09/2026 | Claude | Busca global no celular ("assistente de bolso", `GET /api/busca`, Cmd/Ctrl+K no computador) e barra de abas do celular reorganizada (Início/Prazos/Clientes/Buscar/Mais) — 1ª etapa do redesenho mobile pedido pela Dra. Letícia |
| 22/09/2026 | Claude | Adicionado Dashboard (bloco 00c) — auditoria completa dos 8 painéis, 19 blocos no total |

---
Próximo: [Clientes e cadastro](01-clientes.md) ▶
