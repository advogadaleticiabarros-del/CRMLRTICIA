# 04 · Processos e prazos

**Área:** Atuação jurídica · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 03/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

O sistema acompanha processos sozinho (DataJud/API do tribunal para cadastro manual, DJEN para descoberta automática por OAB), detecta prazo por palavra-gatilho e avisa sentença/acórdão por WhatsApp uma única vez por processo — sem duplicar aviso mesmo vindo de fontes diferentes.

## Contexto

Consulte pra entender de onde vem um processo que apareceu sozinho no sistema, por que um prazo foi criado (ou não), ou como funciona o aviso de marco processual.

## Duas formas de entrar um processo no radar

- **Cadastro manual** — você mesma cadastra um processo específico pra acompanhar. Nesse caso ele é consultado no **DataJud** (base pública do CNJ) ou na API pública do tribunal específico (TJES, TRT17, TRF2, TJPR, TRT9, TRF4, STJ, TST — o provedor certo é escolhido pelo número do processo).
- **Ligação oficial com o tribunal (desde 17/11/2026)** — com o login da Dra. cadastrado em Configurações → Ligação com os tribunais, o CRM busca direto no PJe do TJES e no eproc da JFES as intimações pendentes (com a data da ciência automática) e as movimentações. Processo de intimação que não existia no CRM é cadastrado sozinho. Ver [Monitoramento](10-monitoramento.md#ligação-oficial-com-os-tribunais-mni-desde-17112026).
- **Descoberta automática por OAB** — o sistema varre o **DJEN** (Diário de Justiça Eletrônico Nacional) periodicamente atrás de qualquer publicação endereçada ao seu número de OAB, mesmo em processos que você nunca cadastrou. Quando acha um processo novo, cadastra sozinho.

## Vínculo automático com cliente

Quando uma publicação do DJEN identifica com segurança quem é a parte representada (você é a única advogada intimada, ou só existe uma parte no processo), o sistema **cria o cliente automaticamente** e já vincula ao processo. Quando há ambiguidade (mais de uma parte possível), ele deixa em aberto pra cadastro manual — nunca chuta.

## Detecção automática de prazo

Toda movimentação nova é lida em busca de palavras-gatilho (sentença, acórdão, citação, embargos, intimação, decisão/despacho, publicação). Quando acha uma, o comportamento depende da fonte:

- **DJEN** → cria um "prazo a confirmar" na tela de Prazos, com o tipo sugerido e a data de início — fica pendente até alguém confirmar ou descartar.
- **DataJud/API do tribunal** → cria um alerta (sem presumir prazo automaticamente, essas fontes são menos confiáveis pra isso).

Uma vez confirmado ou descartado, o mesmo prazo não é recriado nas sincronizações seguintes.

**Como o tipo do prazo é escolhido (desde 28/09/2026):** antes valia a PRIMEIRA palavra-gatilho da lista que aparecesse no texto. Agora: (1) gatilhos **específicos** (sentença, acórdão, citação, embargos) vencem os **genéricos** (intimação, decisão/despacho, publicação), mesmo que o genérico apareça antes no texto; (2) entre específicos vence o que aparece primeiro no texto; (3) o **título** do ato pesa mais que a descrição; (4) acento e maiúscula não importam. Regras em `src/utils/deteccaoPrazo.ts`, com teste. Continua sendo só sugestão — a advogada confirma.

**Data do vencimento ao confirmar (corrigido 28/09/2026):** a data é calculada em dias úteis pelo mesmo cálculo da calculadora de prazos (CPC arts. 219/220/224): pula sábado, domingo, feriados nacionais e forenses (Carnaval, Quinta/Sexta-feira Santa, Corpus Christi, 11/08, 01/11, 08/12 etc.) e a suspensão de 20/12 a 20/01. Feriado **municipal** da comarca não entra — em data apertada, confira o calendário do tribunal. Antes dessa correção, a confirmação só pulava fim de semana.

### Prazo certo de cada intimação do DJEN (desde 13/11/2026)

**Por quê:** a Dra. comparou com o relatório do Égide (13/11/2026). O CRM dava "apelação, 15 dias" para a sentença do Juizado Federal (o certo é recurso inominado, 10 dias), dava "manifestação, 15 dias" para homologação de cálculos e ata de julgamento, e só calculava a data depois de alguém confirmar. Termo dado: 07/12. Termo certo: 01/12.

**Como funciona agora** (`src/services/prazoIntimacao.ts`, regra fixa e sem IA, com teste):
- **Tipo de justiça:** Justiça do Trabalho pelo nº CNJ (segmento 5) ou pelo tribunal (TRT/TST); Juizado pelo órgão ou pela classe; senão, CPC.
- **Recurso pela tabela do Leitor de decisão:**
  - sentença: recurso inominado (10) no Juizado, recurso ordinário (8) no Trabalho, apelação (15) no rito comum;
  - acórdão: revista (8) no Trabalho, pedido de uniformização ou RE (15) no Juizado, REsp/RE (15) no rito comum;
  - contrarrazões: 10, 8 ou 15;
  - embargos de declaração da outra parte: 5;
  - réplica e laudo, no rito comum: 15.
- **Prazo escrito na decisão** ("no prazo de 5 (cinco) dias", "em quinze dias") vale, **desde que se dirija a nós** (desde 10/12/2026). Antes valia o primeiro "N dias" do texto, de quem fosse. Agora cada um é lido com o trecho da frase antes dele:
  - **outra parte** (requerida, ré, reclamada, executada, devedor, INSS, perito, cartório) → não é nosso;
  - **nossa parte ou "as partes"** → é nosso;
  - **condicional, relato de ato antigo ou "depois de outro ato"** ("não havendo resposta em 3 dias, cite-se", "caso não compareça", "foi proferido despacho… concedendo", "findo o prazo, intime-se o autor") → não conta desta publicação;
  - **sem destinatário claro** → continua prazo, com o aviso "confira a quem se dirige".

  O lado do cliente vem das partes da publicação (`poloDoCliente`). Se a Dra. defende a ré, o prazo "da requerida" é nosso. Sem cliente no CRM, presume o autor.
- Prazo **em horas** vai para "ler com atenção".
- **Processo suspenso** ("determino a suspensão deste feito", "permanecendo o feito suspenso") vem antes das outras regras e não gera prazo.
- **"Audiência designada"** só quando há audiência futura com data e hora. Audiência já passada não conta.
- **Sem prazo para nós:** ata de julgamento (o recurso conta do acórdão), alvará, retorno ou remessa dos autos, arquivamento, acordo homologado, audiência designada, trânsito em julgado e "apenas ciência". Não viram prazo; aparecem só no relatório diário.
- **Revisão humana:** homologação de cálculos, citação (o prazo conta da audiência ou da juntada) e qualquer texto que não deixe claro o prazo. Nunca sai data inventada; aparece o motivo.
- **Contagem** (Lei 11.419/2006, art. 4º, §§3º e 4º; CPC, art. 224, §§2º e 3º):
  - publicação = 1º dia útil após a disponibilização no DJEN;
  - a contagem começa no dia útil seguinte, em dias úteis, com feriados nacionais, forenses e do ES e o recesso de 20/12 a 20/01.
- **Duas datas:** a **data limite** (último dia pela lei) e o **protocolar até** (um dia útil antes, por segurança). O Égide entrega uma data só, equivalente ao "protocolar até".
- **Embargos de declaração:** vêm como alerta, com data própria (5 dias úteis).
- O prazo detectado já nasce com a data limite (`detected_deadlines.due_date`), o `protocolar_ate` e a análise completa (`analise`, JSON; migration 178). A tarefa "Analisar …" vence no "protocolar até". `start_date` passou a ser a data da **publicação**, e confirmar ou o mutirão contam a partir dela.
- Na tela, o cartão "Prazos detectados" mostra o ato, os dias, a data limite, o protocolar até, os alertas e a explicação da contagem. Prazos detectados antes de 13/11 continuam no formato antigo.

### Relatório diário de intimações (desde 13/11/2026; refeito em 10/12/2026)

**Refeito em 10/12/2026** (Jessica: "o mais bem estruturado possível, sem cara de IA, inclusive os anexos"):
- **E-mail:**
  - abre com uma linha do dia e os números (prazos, audiências, ler com atenção, só acompanhar);
  - depois vêm as **Próximas datas**, prazos e audiências juntos e em ordem;
  - cada publicação aparece na sua seção (**Prazos**, **Audiências**, **Ler com atenção**, **Só acompanhar**), com "O que aconteceu", "O que fazer", o quadro do prazo, "Atenção", "Como contamos", a base legal e os links.
- **Estilo:** sem emojis e sem rótulos em caixa alta. "Polo ativo/passivo" virou Autor/Réu; "inteiro teor" virou texto completo; "revisão humana" virou ler com atenção.
- **Padronização:** número do processo sempre formatado, nome de pessoa padronizado (empresa e ente público como vieram), vara sem repetir. Quando a IA não resume, "O que aconteceu" pula o cabeçalho do tribunal (`trechoDoAto`).
- **WhatsApp:** a mesma ordem, em texto curto.
- **Anexos:**
  - "Intimacoes DD-MM-AAAA - relatorio.pdf", com cabeçalho do escritório, mesma ordem do e-mail e rodapé com página;
  - "... - planilha.csv", com colunas em português simples (Situação, Autor, Réu, O que aconteceu, O que fazer, Último dia, Dias até o último dia, Audiência, Link no CRM...);
  - "... - texto completo.pdf", com uma publicação por página e os dados do processo no topo.

Todo dia às **7h25**, depois da busca no DJEN das 7h, rotina `intimacoes:relatorio-diario`. **Dia útil sem publicação nova (desde 10/12/2026):** vai só um e-mail curto, "nenhuma publicação nova", para a equipe saber que a busca rodou; sem WhatsApp. Fim de semana e feriado nacional: nada. No recesso (20/12–20/01) o aviso continua, porque o DJEN continua.
- **E-mail** para os usuários admin/advogado ativos com e-mail: resumo (publicações, processos, prazos, para revisar), quadro e a análise de cada publicação. Cada análise traz polo ativo e passivo, cliente no CRM, do que se trata (resumo da IA), providência, prazo, data limite, protocolar até, alertas, como a data foi contada e o link. Anexos: **relatório em PDF**, **planilha CSV** (Excel) e **recorte em PDF** (inteiro teor, sem análise).
- **Melhorias de 10/12/2026** (ideias do relatório do Égide, adaptadas):
  - **Resumo do dia** no topo: prazos agrupados por data limite e audiências designadas, com dia, hora, tipo e modalidade.
  - **Faltam N dias corridos** em cada data limite e audiência, contados do dia do relatório.
  - Cada audiência diz se **já está na agenda do CRM** (`audiencias_detectadas`) ou pede para conferir.
  - Linha de critério e período (OAB e datas de disponibilização), avisando que publicação já enviada não se repete.
  - Botão **"Abrir o processo no CRM"** em cada publicação. Leva a `/#monitor?processo=ID`, endereço direto que abre o detalhe do processo; pede login se precisar.
  - Publicação achada pelo nome vem com "Achada pelo nome: confira".
  - Seção **"Com o nome da Dra., sem a OAB dela"** para os processos fora do CRM achados pelo nome. Ver [Monitoramento](10-monitoramento.md#busca-pelo-nome-da-advogada-desde-10122026).
  - Audiência na coluna "Data limite" do quadro, no PDF e no WhatsApp (bloco 🗓️ AUDIÊNCIAS); sai do bloco "sem prazo" para não repetir.
- **WhatsApp** da Dra. e da Jessica: versão curta, com os prazos e as datas primeiro. Nunca vai para cliente.
- Cada relatório traz só o que entrou depois do anterior (`relatorio_intimacoes_envios`).
- A IA só escreve o "do que se trata"; prazo e data são sempre da regra fixa.
- Admin: `GET /api/relatorio-intimacoes/previa?dias=N` (HTML, sem enviar; `&formato=json`) e `POST /api/relatorio-intimacoes/enviar` (manda agora).
- **E-mail que não sai:** o motivo (nenhum usuário com e-mail, e-mail não configurado no servidor ou erro do Resend/SMTP) vai para o resumo da rotina e para o log, e o WhatsApp do relatório ganha uma linha de aviso (`motivoFalhaEmail`).
- Código: `relatorioIntimacoes.ts` (montagem), `relatorioIntimacoesJob.ts` (banco e envio).

## Cliente certo na descoberta por OAB (corrigido 02/10/2026)

Quando a advogada é a única intimada, todas as partes da intimação viravam candidatas a cliente e a primeira da lista ganhava — muitas vezes a empresa ré ou o INSS (16 casos encontrados). Agora `escolherCliente` (`src/services/djen.ts`, testado): uma parte só → ela; senão ignora ente público (INSS, União, Estado, Município, Fazenda) e, havendo pessoa física, ignora empresas; sobrando várias, fica a do polo ativo; ambíguo → sem cliente (cadastro manual).

**Conferir cliente dos processos** (topo de *Monitoramento Processual*): lista os processos cujo cliente parece empresa/ente público, com as partes das intimações e um botão "Cliente é Fulano" (sugestão em dourado), "Outro…" ou "Está certo". Trocar cria o cliente se não existir e corrige também o caso e os prazos detectados que estavam com o cliente errado. Coluna `legal_processes.cliente_conferido`.

## Processos duplicados (corrigido 02/10/2026)

O mesmo número entrava com e sem máscara e virava dois cadastros (13 grupos). Agora toda busca/criação de processo compara só os dígitos (descoberta por OAB, protocolo na esteira, e-mail do tribunal, cadastro manual — este devolve 409 se já existe). Os existentes aparecem em **Processos cadastrados em duplicidade** (topo de *Monitoramento Processual*): **Unir** junta movimentações, prazos detectados, logs, avisos, e-mails, dativos e acordos detectados no cadastro mais antigo, remove movimentações repetidas e apaga as cópias, numa transação. Se as cópias têm clientes ou casos diferentes, é preciso escolher qual fica — o sistema não decide. Testado numa cópia do banco de produção antes de liberar.

## Tarefa "Analisar …" fecha sozinha (corrigido 02/10/2026)

Cada intimação detectada cria a tarefa "Analisar <tipo> — proc. <nº>". Antes ela nunca fechava — em 02/10/2026 eram 109 das 114 tarefas vencidas. Agora a tarefa fica ligada ao prazo detectado (`tasks.detected_deadline_id`) e é concluída automaticamente quando o prazo é confirmado ou descartado (individual ou no mutirão). As antigas foram ligadas pelo nº do processo e as já resolvidas fechadas (script `sanearTarefasAnalisar`).

## Mutirão de prazos detectados (desde 02/10/2026)

Quando há mais de 3 prazos a confirmar, o cartão "⚠ Prazos detectados" mostra **Resolver em lote (mutirão)**. A janela traz todos com o vencimento já calculado (CPC, feriados e suspensão de fim de ano) em três grupos: **vencem em até 5 dias**, **demais** e **vencimento já passou** (provavelmente tratados fora do CRM). Duplicados (mesmo processo em dois formatos + mesmo tipo) aparecem marcados e desmarcados.

- **Confirmar marcados** faz exatamente o mesmo que a confirmação individual (prazo no caso, alertas 30/15/7/3/1, agenda/Google, playbooks).
- **Marcar como já tratados** tira da lista sem criar prazo.

Motivo: em 02/10/2026 havia 61 prazos a confirmar, o mais antigo de 17/08. Regras em `src/services/mutiraoPrazos.ts` (testadas); rotas `GET /api/prazos-detectados/mutirao` e `POST /api/prazos-detectados/lote`.

## Avisos de prazo que ficam mais fortes (desde 28/09/2026)

- **Prazo próximo (caso vinculado):** o aviso de "prazo em até 3 dias" agora escala — a partir de 2 dias o título ganha 🚨, e em menos de 24h vira "🚨 URGENTE". Com mais de 24h sobrando, o aviso repete a cada 6 horas; com menos de 24h, a cada hora (antes repetia igual toda hora, desde 3 dias).
- **Prazo vencido:** no momento em que um prazo pendente passa da data, sai UM aviso "🚨 PRAZO VENCIDO" (sino + Telegram, quando ligado), uma única vez por prazo. Só considera vencidos há até 2 dias, pra não despejar aviso de prazos antigos.
- **Prazo confirmado em processo sem caso vinculado:** esses prazos não entram na lista de Prazos nem nos avisos de 30/15/7/3/1 (que dependem de caso). Todo dia às 7h20 o sistema avisa os admins de cada um que vence nos próximos 30 dias, com título cada vez mais forte (semana / poucos dias / urgente), até alguém vincular o processo a um caso. O prazo também entra na Agenda normalmente, com ou sem caso.

## Avisos de alto valor no WhatsApp

Sentença publicada ou acórdão publicado avisam o escritório por WhatsApp **imediatamente**, além de qualquer prazo. Cada processo só avisa **uma vez** por tipo de marco — mesmo que o mesmo evento apareça de novo por outra fonte ou seja republicado pelo tribunal. Quando o processo não tem cliente vinculado, a mensagem tenta mostrar as partes identificadas na publicação em vez de só o número.

## Leitor de sentença e Secretária particular (desde 14/10/2026)

Quando chega a **íntegra** de uma sentença ou acórdão (DJEN), o **Leitor** lê a decisão inteira. A **Secretária particular** manda à Dra. e à Jessica, no WhatsApp, uma mensagem com:

- **resultado para o cliente:** ✅ favorável, 🟡 em parte, ❌ desfavorável ou ⚪ sem cliente vinculado;
- resumo em linguagem simples;
- o que **ganhamos** e o que **perdemos**;
- valor da condenação, sucumbência e justiça gratuita;
- **pontos de atenção**, como pedido não analisado, omissão (cabe embargos) ou erro material;
- **prazos de recurso com data:**
  - embargos: 5 dias úteis;
  - recurso principal: RO ou RR 8 dias na JT; recurso inominado 10 dias no JEF/JEC; apelação ou REsp/RE 15 dias no rito comum; PU/TNU 15 dias contra acórdão de Turma Recursal do JEF;
- sugestão de próximo passo.

**Como funciona por dentro:**
- **O recurso e o prazo vêm de uma tabela fixa, não da IA.** O vencimento é calculado com `contarPrazo`, em dias úteis com feriados e a suspensão de 20/12 a 20/01. É contado a partir da data da publicação, por isso é uma estimativa conservadora. **O prazo oficial continua sendo o "prazo a confirmar"** da tela Prazos.
- **Andamento curto** (DataJud traz só "Julgado procedente"): segue o aviso curto de antes, "⚖️ Sentença publicada". Quando a íntegra chegar pelo DJEN, o Leitor manda a leitura completa.
- **IA fora do formato:** nada é enviado como leitura, e vale o aviso curto. Ninguém recebe um resumo inventado.
- **Decisão republicada** com o mesmo texto: não manda de novo. A trava é a tabela `decisao_leituras`, que guarda cada leitura (migration 155).
- **IA usada:** OpenAI (Luna), com Groq/Gemini de reserva.
- **Decisões que já estavam no banco** (rotina `leitor:decisoes-recentes`, desde 14/10/2026):
  - quando roda: ao ligar o servidor e todo dia às 7h50;
  - o que lê: sentenças e acórdãos dos últimos 15 dias que ainda não foram lidos, com no máximo 12 envios por rodada;
  - quem já foi lido é pulado sem gastar IA;
  - também refaz as leituras que falharam na hora porque a IA estava fora do ar.

Regras em `src/services/leitorDecisao.ts` e `src/services/secretariaParticular.ts`, com testes em `tests/leitorDecisao.test.mjs`.

## Agente de prazos — Dra. Paula (desde 18/11/2026)

Pedido da Jessica: "um agente que lê, avisa a advogada, define os prazos e coloca o prazo como cumprido, interpretando direito o que está sendo lido", pelo menos 3 vezes ao dia. Rotina `prazos:agente` às **7h40, 13h40 e 19h40**, depois das buscas no DJEN e do e-mail do tribunal. Ela aparece no Escritório virtual como Dra. Paula (Controle de prazos).

1. **Intimações "a confirmar"** (Prazos detectados), até 40 por rodada, as mais novas primeiro:
   - prazo identificado pela regra do tipo de justiça (`prazoIntimacao.ts`) → **vira prazo** sozinho, com a data limite e o "protocolar até" da regra. A movimentação fica como tratada na Central de andamentos;
   - sem prazo seguro ("revisão humana") → a **IA lê** o texto e diz o que é (sentença, acórdão, contrarrazões, réplica, laudo, prazo escrito, citação, sem prazo, incerto) e para quem é a ordem. A **data continua saindo do código**: o tipo escolhido passa pela mesma regra. O prazo definido assim vai marcado "lido pela IA: conferir";
   - ordem para a outra parte, citação, incerto → vai para a Dra. ler (nada é descartado);
   - prazo que já venceu sem registro → não vira prazo; vai para a Dra. conferir se foi cumprido.
   O exame fica gravado (`detected_deadlines.agente_em/agente_nota`) e não se repete.
2. **Prazos pendentes:** a IA lê as movimentações do processo depois da intimação e diz se a nossa parte já cumpriu. Só marca **cumprido** com prova: a movimentação existe, é posterior, a IA diz que foi a nossa parte **e** o texto cita a Dra., a OAB ou o cliente (`deadlines.cumprido_em/cumprido_evidencia`). Sem isso, pergunta à Dra. ("parece cumprido, confirme"). A IA só é chamada quando há movimentação nova (`deadlines.agente_ultimo_mov`).
   - **Prova pelo tribunal (desde 28/11/2026):** no PJe do TJES o movimento vem só como "Petição", sem citar ninguém. O CRM lê a lista de documentos pelo MNI e sabe **quem juntou** (`mni_documentos`, ver [Monitoramento](10-monitoramento.md#lista-de-documentos-das-petições-desde-28112026)). Se a IA diz que a nossa parte cumpriu **e** há documento juntado pela Dra. no **mesmo dia** do movimento, vira **cumprido** ("petição juntada pela Dra. no tribunal em dd/mm"). Se a IA ficou em dúvida ou atribuiu à outra parte, mas a Dra. juntou naquele dia, vira "parece cumprido, confirme". Regra em `avaliarCumprimento` (`agentePrazos.ts`).
3. **WhatsApp à Dra. e à Jessica** só quando há novidade: prazos definidos, cumpridos, os que parecem cumpridos, os para ler e os vencidos sem registro. Na rodada da manhã, também os que vencem em até 2 dias.

Regras puras em `src/services/agentePrazos.ts` (testes em `tests/agentePrazos.test.mjs`); banco, IA (GPT Luna, Groq de reserva) e WhatsApp em `agentePrazosMysql.ts`. Migration 182. Para conferir sem gravar nem enviar: `rodarAgentePrazosAgora({ simular: console.log })`.

## Estagiário IA

Quando um prazo é detectado via DJEN, o sistema pode acionar um "estagiário IA" — análise automática da intimação com sugestão do que fazer, seguindo os mesmos playbooks configurados pra cada tipo de prazo.

## Fase sugerida do processo

O sistema tenta manter uma sugestão de fase processual (inicial, instrução, sentença, recurso, execução, encerrado) recalculada a partir do texto das movimentações mais recentes — é uma sugestão, não substitui a fase que você define manualmente no caso.


**Aviso de divergência (desde 28/09/2026):** se a fase sugerida pelas movimentações ficar À FRENTE da fase cadastrada por 3 dias ou mais, os admins recebem um aviso no sino ("Fase do processo pode estar desatualizada"), repetido a cada 14 dias enquanto persistir — antes só aparecia um selo na tela de Processos, que ninguém via sem abri-la. A fase nunca é alterada sozinha. Regras de sugestão em `src/utils/faseProcesso.ts`, com teste. Desde 07/10/2026, frases que só mencionam um ato futuro (ex.: "venham conclusos para sentença", "recurso apropriado do e-Proc", "eventual sentença") são ignoradas na sugestão.
## Classificação e temperatura do processo (desde 18/11/2026)

Rotina `processos:classificar` (5h20 e 14h20; regras em `src/services/classificacaoProcesso.ts`, banco em `classificacaoProcessoMysql.ts`, migrations 184 e 185). Grava em `legal_processes`:

- **Justiça** pelo número CNJ (estadual, federal, trabalho...).
- **Instância** (juizado, 1º grau, turma recursal, 2º grau, superior), **classe**, **assuntos**, **órgão julgador** e data de ajuizamento pelo **DataJud**. O DataJud limita consultas (HTTP 429): no máximo 30 processos por rodada, primeiro os nunca consultados (`datajud_classificado_em`), depois os com mais de 7 dias; se o DataJud recusar, a rodada para de consultar e segue só com o banco.
- **Área** (`judicial_area`) pela justiça + classe + assuntos, **só quando estiver vazia** (nunca troca o que a equipe escolheu).
- **Temperatura pelas decisões**: quente (a nosso favor), frio (contra), morno (sem decisão de mérito). Lê o nome oficial das movimentações (TPU): procedência total ou parcial, acordo homologado e cumprimento de sentença iniciado = favor; improcedência, inicial indeferida e extinção sem mérito = contra. Recurso: quem recorre costuma ser quem perdeu, então "não provido" mantém e "provido" inverte (confiança média, aparece "conferir"). Se a cliente é ré (`polo_cliente = passivo`), inverte. "Antecipação de tutela" e "Liminar" não contam (o nome é o mesmo para concedida e negada). Polo desconhecido = considera autora, confiança média.
- Primeiro teste em produção (18/11): 41 quentes, 24 frios e 100 mornos, de 165 processos.
- **Temperatura revisada pela equipe (desde 12/12/2026):** quem leu a decisão grava `temperatura_confianca = 'manual'`, com a decisão, a data (`temperatura_decisao_em`) e o motivo. A **chance de êxito** fica escrita no motivo, que aparece na janela do processo. A rotina mantém a revisão até sair decisão de mérito com data **mais nova** que a revisada; aí o cálculo automático volta. Para voltar já, troque a confiança para vazio (NULL). Motivo: a regra automática erra em casos como recurso provido em parte depois de improcedência (lê como derrota) e cliente marcada como ré só porque a empresa recorreu. Função `temperaturaComRevisao` em `classificacaoProcesso.ts`.

Onde aparece: janela do processo (quadro com temperatura, justiça, instância, classe, assuntos, valor da causa e partes) e Andamentos → Termômetro (gráfico "Visão geral", com decisões no geral, porcentagem ao passar o mouse, onde ganhamos mais e menos e êxito por área, tribunal, fase e instância, contando também os encerrados; quadro "Como estão as decisões", coluna Decisões, filtro por área).

## Partes vindas do tribunal (desde 18/11/2026)

Com o login do PJe salvo, a rodada do MNI grava **todas** as partes do processo em `process_parties` (polo, nome, CPF/CNPJ válido, RG, nascimento, endereço, nome da mãe), marcando `nossa_parte` quando um advogado da parte tem a OAB de uma advogada do escritório (`lawyers.oab_number`). Com isso:

- `legal_processes.polo_cliente` (e `cases.polo_cliente`, se vazio) recebe o lado da cliente;
- processo **sem cliente** é ligado à ficha da parte representada: pelo CPF/CNPJ; senão pelo nome idêntico (sem CPF diferente); se houver mais de uma ficha possível, não liga; se não houver nenhuma, **cadastra** a ficha com os dados do tribunal e a observação "Cadastrado automaticamente... Confira telefone e e-mail";
- as **partes contrárias** entram também no bloco "Partes do processo" do caso (`case_partes`, papel contrária), sem repetir quem já está lá e nunca a própria cliente. Sem saber o lado da cliente, nada é copiado.

Em 04/12/2026 as partes de 68 processos que não tinham nenhuma vieram da consulta nacional do CNJ pela OAB da Dra. (`fonte = consulta_oab`), com o lado da cliente pelo nome da ficha.

## Partes contrárias: contra quem e onde mais ganhamos (desde 04/12/2026)

**Andamentos → Partes contrárias.** Junta as partes contrárias de `process_parties` (`nossa_parte = 0`, polo ativo ou passivo) por **grupo econômico**: Banco BMG e BMG Consignado viram "BMG", Itaú Unibanco e Itaú Consignado viram "Itaú", INSS, União e Estado do ES têm grupo próprio, e o resto aparece pelo nome. Cada processo conta **uma vez por grupo**.

- **Topo:** número de partes, processos com parte contrária, taxa de êxito geral e decisões a favor/contra/sem decisão.
- **Destaques:** onde mais ganhamos, onde mais perdemos, melhor taxa de êxito (pelo menos 2 decisões de mérito) e maior valor em causa. Clicar abre a parte na tabela.
- **Tabela:** processos (e ativos), a favor, sem decisão, contra, barra do resultado, taxa de êxito, valor em causa, clientes e áreas. Busca por parte, cliente ou número; filtro por área; ordenar por processos, ganhos, perdidos, taxa, valor ou ativos.
- **Ao abrir a parte:** nomes das empresas do grupo, ativos, encerrados, parados há mais de 100 dias, clientes, período de ajuizamento, decisões só dos ativos, divisão por área, tipo de ação e juízo, e a lista dos processos (cliente, decisão, tipo, juízo, ajuizamento, última movimentação, valor), que abre a janela do processo.

A favor/contra vêm da **temperatura** de cada processo (ver "Classificação e temperatura"): quente = a favor, frio = contra, morno = sem decisão. **Taxa de êxito** = a favor ÷ (a favor + contra); sem nenhuma decisão de mérito fica "—". Processo em **segredo de justiça** entra no grupo "Em segredo de justiça", sem o nome da parte.

API: `GET /api/andamentos/partes-contrarias` (equipe). Regras puras em `src/services/partesContrarias.ts` (`grupoDaParte`, `resumoPartesContrarias`; testes em `tests/partesContrarias.test.mjs`). Para juntar outra empresa a um grupo, acrescente o padrão na lista `GRUPOS` do serviço.

## Prescrição do caso (desde 30/09/2026)

Na ficha do caso, **Prescrição → informar**: data do fato gerador, botão *Sugerir data-limite pela área* e a data-limite. A sugestão é só ponto de partida (o sistema nunca decide prescrição):

| Área | Sugestão | Base |
|---|---|---|
| Trabalhista / Gestante | 2 anos do fato gerador | CF art. 7º, XXIX |
| Consumidor | 5 anos | CDC art. 27 |
| Cível | 3 anos | CC art. 206, §3º, V |
| Família (alimentos vencidos) | 2 anos | CC art. 206, §2º |
| Previdenciário / outras | sem sugestão | fundo de direito não prescreve — informar manualmente se for o caso |

Com a data preenchida, o vigia da carteira avisa a 90/60/30/15/7 dias. Depois de ajuizar, apague a data para parar os avisos.

## Automações (Configurações → Automações)

Regras prontas, cada uma liga/desliga na tela de Automações. Toda execução fica em `automation_runs` (ok/erro). Nenhuma delas manda mensagem ao cliente sozinha.

| Regra | Quando dispara | O que faz |
|---|---|---|
| Estagiário IA na intimação | Intimação detectada | Análise + minuta para revisão |
| Aviso no Telegram | Intimação detectada | Resumo aos admins (desligada por padrão) |
| Tarefa para vincular processo sem caso | Prazo confirmado | Tarefa com a data-limite real |
| Agendar o prazo | Prazo confirmado | Evento na agenda/Google no dia do prazo |
| **Tarefas iniciais do contrato** (30/09/2026) | Contrato assinado | "Enviar boas-vindas e lista de documentos" (D+1) e "Conferir documentos recebidos" (D+5), com a lista de documentos da área (trabalhista, previdenciário, família, gestante, consumidor ou genérica) |
| **Avisar cliente da mudança de fase** (30/09/2026) | Fase alterada manualmente (ficha do caso ou processo monitorado) | Tarefa para o dia seguinte com rascunho de mensagem em linguagem simples, pronto para revisar e enviar |

Regras em `src/services/playbooksNegocio.ts` (puras, testadas); motor em `src/services/automationService.ts`.

## Tarefa aguardando terceiro (desde 30/09/2026)

Em *Prazos & Tarefas*, o botão **Aguardando terceiro** marca a tarefa como travada esperando alguém (pergunta quem: cliente, perito, cartório). Ela aparece com o selo "Aguardando <quem>" e num bloco separado no fechamento do dia. **Retomar** volta para pendente.

## FAQ

**Por que um processo apareceu no sistema sem eu ter cadastrado?** Foi descoberto pela varredura DJEN por OAB — qualquer publicação endereçada à sua OAB entra automaticamente, mesmo sem cadastro prévio.

**Um processo pode ficar sem cliente vinculado pra sempre?** Só até alguém vincular manualmente — acontece quando a publicação tem mais de uma parte possível e o sistema não arrisca adivinhar.

**Se a mesma sentença aparecer de novo numa sincronização futura, avisa de novo?** O aviso curto ("Sentença publicada"/"Acórdão publicado") sai uma vez por processo, para sempre. A leitura completa do Leitor sai uma vez por decisão: a mesma decisão republicada não repete. Uma decisão nova no mesmo processo, como a de embargos, é lida e enviada.

**O texto das movimentações sempre vem limpo?** A partir de 03/09/2026 sim — antes disso, publicações do DJEN podiam chegar com HTML bruto e entidades não decodificadas; hoje são limpas automaticamente na entrada (ver [Monitoramento automático](10-monitoramento.md)).

## Links relacionados
- [Dativo](05-dativo.md) — nomeação dativa é um tipo específico de publicação detectada
- [Monitoramento automático](10-monitoramento.md) — como a varredura funciona por baixo
- [WhatsApp](03-whatsapp.md) — onde os avisos de marco processual chegam

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 17/12/2026 | Claude | Taxa de êxito por área, tribunal, fase e instância no Termômetro (com encerrados) |
| 12/12/2026 | Claude | Temperatura revisada pela equipe (`temperatura_confianca = 'manual'`) não é sobrescrita pela rotina até sair decisão mais nova; chance de êxito no motivo. Aplicada aos 29 processos trabalhistas da OAB conferidos no DJEN |
| 10/12/2026 | Claude | Prazo escrito só vale se dirigido à nossa parte (outra parte, condicional e relato antigo ficam de fora); processo suspenso e audiência passada; relatório e anexos refeitos em linguagem simples |
| 10/12/2026 | Claude | Relatório: botão "Abrir o processo no CRM" (endereço direto `#monitor?processo=ID`), publicações achadas pelo nome e seção para conferir |
| 10/12/2026 | Claude | Relatório de intimações: resumo do dia (prazos por data e audiências), "faltam N dias", audiência "já na agenda", critério/período; e-mail "nenhuma publicação nova" em dia útil |
| 04/12/2026 | Claude | Aba Andamentos → Partes contrárias: ranking por grupo econômico, decisões a favor/contra, taxa de êxito, valor em causa, áreas, tipos, juízos e lista dos processos. CRM completado com os 160 processos da OAB da Dra. (consulta nacional do CNJ): 5 cadastrados, classe/assuntos/órgão em 154, partes em 68 |
| 28/11/2026 | Claude | Dra. Paula: petição juntada pela Dra. no TJES (pelo MNI) no dia do movimento passa a ser prova de cumprimento |
| 18/11/2026 | Claude | Classificação (justiça, instância, classe, assuntos, área se vazia) e temperatura pelas decisões (quente/morno/frio); partes do tribunal em `process_parties`, cliente vinculado ou cadastrado pela OAB e partes contrárias no caso |
| 18/11/2026 | Claude | Agente de prazos (Dra. Paula): 3 rodadas ao dia definem o prazo das intimações (data pela regra; a IA só interpreta), marcam cumprido só com prova e avisam a Dra. e a Jessica no WhatsApp |
| 17/11/2026 | Claude | Processo também entra pela confirmação de "Ação nova de cliente" (source `acao_nova`); ver [Monitoramento](10-monitoramento.md#ação-nova-envolvendo-cliente-desde-17112026) |
| 17/11/2026 | Claude | Terceira forma de um processo entrar no radar: ligação oficial com o tribunal (MNI), com intimações pendentes e movimentações direto do PJe/eproc |
| 13/11/2026 | Claude | Relatório de intimações: quando o e-mail não sai, o motivo aparece no resumo da rotina, no log e no WhatsApp do relatório |
| 13/11/2026 | Claude | Prazo certo de cada intimação do DJEN (tipo de justiça, contagem da publicação, data limite e protocolar até, revisão humana) e relatório diário de intimações (e-mail com PDF, CSV e recorte + WhatsApp da equipe) |
| 14/10/2026 | Claude | Leitor aplicado também às decisões dos últimos 15 dias (`leitor:decisoes-recentes`, no boot e às 7h50); a Dra. ainda não tinha recebido nenhuma leitura |
| 14/10/2026 | Claude | Leitor de sentença e Secretária particular: sentença/acórdão chegam à Dra. resumidos, com ganhos/perdas, valor e prazos de recurso (tabela fixa + `contarPrazo`) |
| 07/10/2026 | Claude | Fase sugerida ignora menções a atos futuros nas intimações do DJEN; "julgado (im)procedente" conta como sentença e "contrarrazões" como recurso |
| 28/09/2026 | Claude | Tipo de prazo por gatilho específico/título (`deteccaoPrazo.ts`), aviso de fase divergente (`processos:fase-divergente`), busca nacional por OAB passa a reportar falha por tribunal, testes de fase e tribunal — ideias 6, 7, 8 e 9 da auditoria |
| 28/09/2026 | Claude | Avisos de prazo escalonados (título 🚨 e repetição por urgência), aviso único ao vencer (`prazos:vencidos`) e alerta diário de prazo em processo sem caso (`prazos:sem-caso`) — ideias 2, 4 e 5 da auditoria |
| 30/09/2026 | Claude | Status de tarefa "aguardando terceiro" (com quem) |
| 02/10/2026 | Claude | Tarefa "Analisar" fecha ao confirmar/descartar o prazo detectado |
| 02/10/2026 | Claude | Cliente certo na descoberta + conferência; processos duplicados: prevenção + unir |
| 02/10/2026 | Claude | Mutirão de prazos detectados (confirmar/dar baixa em lote) |
| 30/09/2026 | Claude | Prescrição do caso com sugestão por área e avisos do vigia da carteira |
| 30/09/2026 | Claude | Automações: tabela das regras + novas regras de contrato assinado e mudança de fase |
| 28/09/2026 | Claude | Confirmação de prazo detectado passa a usar o cálculo com feriados/suspensão (`contarPrazo`) — antes só pulava fim de semana (achado crítico da auditoria) |
| 03/09/2026 | Claude | Criação do documento; registrada a correção de dedup de avisos e limpeza de HTML/entidades |

---
◀ [WhatsApp](03-whatsapp.md) · [Visão geral](00-visao-geral.md) · Próximo: [Dativo](05-dativo.md) ▶

## Partes do processo (parte contrária, testemunhas, perito) — 02/10/2026

Quem está do outro lado do processo **não é cliente** e não entra no cadastro de clientes. Na janela do caso há o bloco **Partes do processo**, onde ficam:

- **A cliente é autora (reclamante) ou ré (defesa)**: campo `cases.polo_cliente` (`ativo`/`passivo`). Use "ré (defesa)" quando o escritório defende a empresa, como no caso Stilo Pet.
- **+ Adicionar parte**: parte contrária, perito, testemunha ou outro interessado, com CPF/CNPJ, endereço, e-mail e o advogado da parte com a OAB. Fica gravado na tabela `case_partes` (migration 150).
- O sistema **recusa** cadastrar a própria cliente como parte contrária (mesmo CPF/CNPJ ou mesmo nome).

API: `GET /api/cases/:id` devolve `partes`; `POST /api/cases/:id/partes`; `DELETE /api/cases/:id/partes/:parteId`. Regras puras em `src/services/partesProcesso.ts` (testes em `tests/partesProcesso.test.mjs`).
