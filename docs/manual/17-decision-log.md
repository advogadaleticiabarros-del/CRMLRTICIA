# 17 · Decision Log

**Área:** Sistema · **Autor:** Claude (levantado do código-fonte, commits e conversas) · **Última atualização:** 04/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** adicionar uma linha a cada decisão não óbvia de arquitetura/produto — nunca reescrever uma entrada antiga, só adicionar uma nova se a decisão mudar

## TL;DR

Registro cronológico de decisões que não são óbvias só lendo o código — o "por quê" por trás de escolhas de arquitetura e de produto, pra ninguém perder tempo revertendo algo que já foi decidido de propósito.

## Contexto

Consulte antes de "corrigir" algo que parece estranho à primeira vista — pode ser uma decisão deliberada, não um descuido. Também consulte pra entender por que o sistema é do jeito que é, não só o que ele faz.

## Regra desta página

Nunca editar uma entrada antiga pra "consertar" — se uma decisão mudou, adiciona uma entrada nova referenciando a antiga. O log é a história real, não uma versão final polida.

## Registro

### 04/12/2026 — Partes contrárias agrupadas por regra fixa de grupo econômico, calculadas na hora (sem tabela nova)
**Decisão:** a aba Andamentos → Partes contrárias lê `process_parties` e `legal_processes` a cada abertura e junta as empresas por uma lista fixa de padrões (`GRUPOS` em `partesContrarias.ts`). Não há campo nem tabela nova.
**Por quê:**
- Todos os dados pedidos pela Jessica (tipo, data do protocolo, última movimentação, temperatura, partes) já tinham campo; faltava preencher (feito em 04/12 pela consulta da OAB) e mostrar.
- Calcular na hora evita um placar que fica velho quando a temperatura muda (a rotina `processos:classificar` roda 2x/dia). São ~200 processos, leitura leve.
- Regra fixa, não IA (economia: resolver no código e no banco antes da IA): os grandes litigantes são poucos e conhecidos (bancos de consignado, INSS, entes públicos). Empresa nova aparece pelo nome até alguém acrescentar o padrão.
- "Ganhar/perder" usa a temperatura que já existe, para a aba e o Termômetro nunca discordarem.
**Alternativas descartadas:** guardar o grupo em coluna nova de `process_parties` (mais uma coisa para manter em dia); pedir à IA para agrupar nomes.

### 25/11/2026 — Cofre e CRM em dia por um programa no computador do escritório, não por sincronização de arquivos na nuvem
**Decisão:** a "ponte do Obsidian" (`scripts/ponte-obsidian/ponte.mjs`, tarefa do Windows) vigia o cofre e conversa com o CRM por HTTPS com uma chave própria (`OBSIDIAN_PONTE_TOKEN`). Substitui a decisão de 23/09/2026 (escolher a pasta no navegador a cada vez), que continua como reserva nos botões.
**Por quê:**
- Pedido da Jessica (25/11/2026): "deixar tudo automático sem depender de comando". O espelho feito à mão já estava defasado (2 arquivos do manual diferentes no cofre).
- Não cria serviço novo na VPS (o motivo para descartar a sincronização em 23/09): quem chama é o computador, como na ponte do TJES. As gravações já existiam (`importarNotas`, `removerAusentes`, `importarFichaModelo`).
- Cada pasta tem um único dono (CRM: `Clientes/`, `Documentação Técnica/`, `Escritório Virtual.md`, `Mapa do cofre.md`; Dra.: o resto), então não há conflito de edição. O programa recusa escrever fora dessas pastas e fora do cofre.
- O manual vem do servidor (o que está publicado), não da pasta de código deste computador, que pode estar em outro branch ou com mudança sem commit.
- Travas: não apaga notas do Cérebro se o cofre "encolher" mais de 50% de uma vez; não apaga `Clientes/` se o CRM devolver lista vazia.
**Alternativas descartadas:** Syncthing, rclone ou Drive nos dois lados (serviço a mais na VPS e cópia do cofre inteiro no servidor); plugin do Obsidian (só roda com o Obsidian aberto); manter os botões (era o problema).

### 18/11/2026 — Temperatura do processo por regra sobre o nome das decisões; partes do tribunal em tabela própria
**Decisão:** a temperatura (quente/morno/frio) sai de regra fixa sobre o nome oficial das movimentações (TPU), em `classificacaoProcesso.ts`, não da IA. As partes vindas do tribunal ficam em `process_parties`; só as contrárias que faltam são copiadas para `case_partes`. O DataJud é consultado no máximo 30 vezes por rodada.
**Por quê:**
- A regra é reproduzível, testável e de graça; a IA leria o mesmo título curto. O que é ambíguo (recurso sem sentença conhecida, tutela sem dizer se foi concedida) fica morno ou "conferir", em vez de chute. Testada em produção antes de ligar: 41 quentes, 24 frios e 100 mornos.
- `process_parties` é o retrato do que o tribunal diz, atualizado a cada rodada; `case_partes` continua sendo o bloco que a equipe edita e que as peças usam. Copiar só o que falta evita duas versões da mesma parte.
- A primeira rodada com os 165 processos levou cerca de 45 s por processo e recebeu HTTP 429 do DataJud. Classe e assuntos mudam pouco; a temperatura, que só lê o banco, roda para todos.
**Ver:** manual 04, seções "Classificação e temperatura do processo" e "Partes vindas do tribunal".

### 13/11/2026 — Prazo da intimação por regra fixa, com duas datas e "revisão humana"
**Decisão:** o prazo de cada intimação do DJEN sai de regra fixa (`prazoIntimacao.ts`), nunca da IA. A IA só resume o "do que se trata". A contagem parte da **publicação** (1º dia útil após a disponibilização; Lei 11.419/2006, art. 4º, §§3º e 4º; CPC, art. 224, §§2º e 3º). O resultado mostra **duas datas**: a data limite legal e o "protocolar até", um dia útil antes. Quando o texto não permite saber o prazo, aparece "revisão humana", com o motivo, e não uma data padrão.
**Por quê:**
- A Dra. tomou o Égide como referência. Ele conta a partir da disponibilização e entrega um dia útil antes do limite legal (Valci: Égide 30/11, CPC 01/12).
- Mostrar só a data do Égide esconderia o limite real. Mostrar só a legal tiraria a margem a que ela está acostumada. As duas juntas resolvem.
- A IA erra número de dias. Regra fixa com teste não erra calada.
- "15 dias por padrão" (o comportamento antigo) dava data errada com cara de certa. Isso é pior que admitir que precisa conferir.
**Ver:** runbook "prazo das intimações do DJEN com dias errados"; manual 04, seção "Prazo certo de cada intimação do DJEN".

### 13/11/2026 — A CEO no Escritório virtual não é um agente; temas festivos ficam no navegador
**Decisão:** a Dra. Letícia aparece na sala como **CEO** (advogada chefe), fora da lista `AGENTES`. A Mesa da Chefe só **soma o que já existe** (rascunhos, propostas, contratos, prazos, fichas, erros, leituras, análises, qualificação, avisos e recados) em `mesaDaChefe.ts`, sem tabela nova.
**Motivo:** o status de agente sai de rotinas e ações (`job_runs`, `agente_acoes`), e a CEO não roda rotina: ela confere. Como agente, ela apareceria "desligada". Uma caixa de entrada nova duplicaria filas que já têm dono e tela própria (Mensagens para aprovar, Prazos, Contratos), por isso cada item da mesa só leva para essas telas.
**Total da mesa:** conta só o que espera decisão dela ("Para conferir"). As avaliações informam, mas não somam.
**Temas festivos:** o calendário é regra fixa no próprio `escritorio.js` (`temaDoDia`, Páscoa pelo algoritmo de Meeus). A escolha manual fica no `localStorage` do navegador, porque é enfeite e não precisa valer para a equipe toda.
**Setores:** `depto` (texto livre) virou `setor` (id de `SETORES`), para a sala desenhar uma área por setor e os cartões agruparem sem depender da grafia.

### 31/10/2026 — Devolução em dobro de todos os descontos (Tema 929 do STJ)
**Decisão:** a planilha e a peça devolvem em dobro todos os descontos, sem o marco de 30/03/2021 (`MARCO_DOBRO = null` em `pecaCalculos.ts`).
**Motivo:** a Corte Especial do STJ concluiu o Tema 929 em 15/09/2026 sem modulação: a dobra não depende de má-fé e não fica restrita às cobranças posteriores a 30/03/2021 (Migalhas, "Tema 929: Como fica a repetição do indébito em dobro?"; Cálculo Jurídico, 21/09/2026). A Jessica pediu o cálculo "100% assertivo".
**Ressalva:** a fonte lida não é o acórdão; conferir a tese publicada pelo STJ. Para voltar à regra antiga, basta `MARCO_DOBRO = '2021-03'`.

### 31/10/2026 — Juros pela Taxa Legal publicada pelo Bacen
**Decisão:** de 09/2024 em diante, os juros de mora são a Taxa Legal mensal da série SGS 29543, somada mês a mês; sem a taxa do mês, Selic − IPCA com aviso.
**Motivo:** a Resolução CMN 5.171/2024 define a metodologia (razão entre a Selic e o IPCA-15 do mês anterior, piso zero, juros simples). A conta que o sistema fazia (Selic − IPCA do próprio mês) dá outro número. Fonte: estudo da Divisão de Cálculos da JFRS publicado pelo TRF4.
**Convenção de agosto/2024:** 1% ao mês até 08/2024, inclusive; Taxa Legal a partir de 09/2024 (a mesma do programa de cálculos da Justiça Federal).

### 31/10/2026 — Calculista liga os descontos aos contratos em código, na leitura
**Decisão:** a IA só copia cada desconto do histórico de créditos com a rubrica; a atribuição ao contrato (rubrica + parcela + período) é feita em código (`contabilista.ts`), e a planilha de cada banco é salva já na leitura.
**Motivo:** o histórico de créditos não mostra o banco. Pedir à IA o banco de cada desconto gerava descontos sem dono, que a regra "uma peça por banco" descartava: a peça do Valmirio saiu com R$ 0,00. A regra em código é testável e não inventa: o que é ambíguo fica sem dono, com o motivo.

### 30/10/2026 — Geração da peça registrada no banco para ser retomada (revê em parte a entrada seguinte)
**Decisão:** a trava continua na memória, mas cada geração em andamento também fica em `geracoes_peca_pendentes`; no início do CRM, o que sobrou é gerado de novo (no máximo 2 retomadas por pedido).
**Motivo:** a entrada seguinte supunha que perder a geração num reinício era aceitável. Na prática, as publicações reiniciam o CRM várias vezes por dia e a Jessica ficou sem a versão e sem aviso. Retomar sozinho é o que ela espera; o limite de 2 evita repetir sem fim uma geração que derruba o servidor.
**Alternativa considerada:** só avisar no sino que a geração foi interrompida. Descartada: obriga a pedir de novo algo que o sistema pode refazer sozinho.

### 30/10/2026 — Trava da geração da peça na memória do servidor
**Decisão:** a trava "esta peça já está sendo gerada" e a etapa da barra de progresso ficam num mapa em memória (`travaGeracaoPeca.ts`), não numa tabela.
**Motivo:** o CRM roda num único processo (PM2 `crm-juridico`) e a geração também vive nesse processo: se ele reiniciar, a geração se perde junto com a trava, então não há o que proteger no banco. Sem migration e sem consulta a cada 4 s ao banco. Trava esquecida solta em 30 min.
**Rever se:** o CRM passar a rodar em mais de um processo (cluster) ou a geração virar uma fila de trabalhos.

### 30/10/2026 — Juros desde cada desconto: critério confirmado
**Decisão:** confirmado o critério da entrada de 28/10 ("Planilha de cálculos"): juros de mora e correção monetária contam **desde cada desconto**, nunca desde a citação. A planilha, o demonstrativo e o valor da causa saem sempre com os juros atualizados até a data-base.
**Quem decidiu:** a Jessica, em 30/10/2026 ("sim, sempre juros atualizados").
**Efeito:** nenhuma mudança de código; o padrão de `planilhaCalculos.ts` já é este. Deixa de ser pendência.

### 28/10/2026 — Contratos do cliente guardados um a um, e a Dra. diz em qual processo cada um entra
- Pedido da Jessica, depois da peça do Itaú com contratos do PAN e da FACTA: "uma forma de você me trazer tudo que ele tem e eu poder associar e produzir uma peça só", relacionando o tipo (RCC, RMC, empréstimo) e a parte contrária.
- **Os contratos são do cliente, não do caso** (`cliente_contratos`). O extrato do INSS é um só e alimenta vários processos. Guardar por caso duplicaria os mesmos contratos em cada card.
- **A decisão é por contrato** (`case_id` ou `fora`), não por peça. Assim a escolha sobrevive a novas leituras e a novas versões da peça.
- **Sem decisão, a regra é conservadora:** só o banco do réu e a mesma tese. Um contrato a menos aparece na mesa como "Fora desta peça" e pode ser corrigido. Um contrato a mais na peça é o erro que motivou a mudança.
- **Banco comparado pelo nome próprio** ("Itaú Consignado" = "Banco Itaú"), porque o HISCON não traz CNPJ. Empresas do mesmo grupo com nomes diferentes (ex.: Olé e Santander) não batem sozinhas: a Dra. associa à mão.
- **Alternativa descartada:** filtrar só pelo prompt ("fale apenas do réu"). A IA já tinha recebido a regra implícita no título e mesmo assim citou os outros bancos; e o cálculo, feito em código, continuaria somando os descontos deles.

### 22/10/2026 — Processo único por banco e por família de tese, com confirmação
- Regra da Jessica: RMC e RCC do mesmo banco vão numa peça; vários empréstimos consignados do mesmo banco, numa peça; "empréstimo pessoal é diferente de empréstimo consignado, outro processo. Mesmo que do mesmo réu, são teses muito diferentes".
- Respostas dela: cartão consignado + empréstimo consignado do mesmo banco ficam **separados**; juros abusivos são sempre pedido **dentro** da peça; refinanciamento e portabilidade são da família do consignado; cartão comum é separado do consignado.
- **Muda a decisão anterior (mesma data):** a esteira juntava sozinha pela parte contrária. Agora só junta o que a Dra. confirmou (`cases.unido_ao_caso`). Juntar ou separar é estratégia: teto do Juizado, dano moral por processo, tese.
- **O banco também sai do título** ("RCC — Banco PAN"), porque muitos casos não têm a parte contrária cadastrada.
- **Tese não identificada não é sugerida:** só junta o que tem certeza.

### 22/10/2026 — Mesa do caso: a edição da Dra. vira versão nova e ensina a equipe
- Pedido da Jessica: a 1ª edição cria a v2, e "o agente responsável aprende junto com a Laya a maneira correta de produção e as regras, assim eles podem comparar as versões e anotar onde errou".
- **A versão da equipe nunca é sobrescrita** (`documents.versao_de`). Sem ela, não há o que comparar nem de onde aprender.
- **Lição só vira regra com o "Aprovar" da Dra.** A IA propõe; regra errada aprovada sozinha estragaria todas as peças seguintes da área. "Só neste caso" fica restrita ao caso.
- **Texto formatado em coluna própria** (`content_html`), limpo por lista fechada no servidor. O `content` continua texto puro para a revisão, a Dra. Vera, a contagem de [colchetes] e as buscas, que não precisam mudar.
- **Tela cheia em vez de modal**, por baixo dos modais (camada 90 < 100), para perguntas, confirmações e documentos abrirem por cima dela.
- **Alternativa descartada:** editor de terceiros (CKEditor/TinyMCE). Mais peso e outra superfície de ataque, para uma formatação de peça que cabe em poucas marcações.

### 22/10/2026 — Petição inicial pela esteira dos agentes, com cálculo em código
- Pedido da Jessica: documentos lidos de fato, cálculos feitos de fato, peça com contexto, e os agentes de cada função atuando na produção.
- **Cálculo nunca pela IA.** A IA só extrai os números das fontes (com a fonte de cada um); a soma, a modulação simples/dobro do EAREsp 600.663/RS e a tabela Price são código testado. O redator recebe os valores prontos e a peça é conferida contra eles. Motivo: IA erra conta e arredonda sem avisar.
- **Peça conjunta automática** para mesmo cliente + mesma área + mesma parte contrária antes do protocolo (regra do escritório: "o que for correlacionado da mesma parte contrária é na mesma peça inicial"). Identidade da parte: raiz do CNPJ (8 dígitos) ou nome normalizado; CNPJs diferentes são empresas diferentes mesmo com nome igual. Outra área não junta (trabalhista e consumidor contra o mesmo banco são ações distintas).
- **Modelo escolhido pelo guia do cofre**, não só por semelhança de texto: no RMC/RCC a estratégia (nulidade, conversão, inexistência) depende de fatos da triagem (sacou o dinheiro? recebeu o cartão?), e o guia "Como escolher" do escritório já diz isso.
- **Esforço de raciocínio:** médio para ler documentos, alto para redigir; o resto do sistema segue no baixo (custo).
- **Dano moral e taxa média do Bacen não são inventados:** sem valor nas fontes, ficam em [colchete] e o dossiê avisa.
- **Alternativa descartada:** só aumentar os limites do prompt antigo. Não resolveria cálculo, escolha de estratégia nem a junção dos casos.

### 20/10/2026 — Automações antigas a cliente também passam pela aprovação
- A ordem da Jessica de 19/10 foi geral: "Não envie mais nenhuma mensagem sem consentimento". Os agentes já estavam na fila; faltavam as automações antigas (acompanhamento, expiração e recusa de proposta, newsletter, aceite com PIX, e-book).
- **O que muda no sistema continua automático** (status, prazo extra, inscrição, contrato). Só a mensagem ao cliente espera alguém aprovar.
- **Botões e PIX preservados:** o rascunho guarda como a mensagem sai (`atendente_rascunhos.envio`). A pendência dos botões só nasce no envio, para a janela de resposta contar a partir dele.
- **O e-mail do e-book continua automático:** é o material que a própria pessoa pediu no formulário. Só o aviso no WhatsApp vai para a fila.
- **Alternativa descartada:** desligar essas automações. Elas continuam úteis como lembrete; o custo é a equipe aprovar algumas mensagens por dia.

### 16/10/2026 — Ficha automática grava sozinha, mas só o vazio
- A Jessica pediu que o CRM preencha sozinho o que o lead manda ("sempre tenho que completar manualmente"). Vale também a regra da casa: "todo dado enviado vai inteiro para a ficha, sem perguntar".
- **Por isso grava sem confirmação**, mas só campo **vazio** e lido com segurança.
- **Sobrescrever nunca é automático:** o que diverge do cadastro vira pendência para alguém aplicar. Um dado errado na ficha vai para o contrato e para a petição; um campo vazio só atrasa.
- **Os dados do escritório são descartados por regra, sem lista fixa no código:** nome da advogada, CPF, e-mail e CEP que o próprio escritório escreveu, e arquivos enviados pelo escritório. Assim não é preciso pôr o CPF da Dra. no repositório.
- **Alternativa descartada:** manter a tela de sugestões com confirmação campo a campo, que já existia e ninguém usava. A Jessica quer automático.

### 16/10/2026 — Portão de qualidade: o que entrou e o que ficou de fora de propósito
**Entrou:**
- **CI antes do deploy:** tipos, lint, banco do zero, testes com banco, vulnerabilidades e ponta a ponta. Antes, o deploy publicava sem rodar nenhum teste.
- No primeiro dia o CI já achou três problemas reais: a função duplicada da dativa, o executor de migrations que não recriava o banco e dois testes errados que nunca tinham rodado.

**Rastreador de erros próprio em vez do Sentry:** os erros carregam contexto de clientes. Mandar para um serviço de fora seria tratamento de dado pessoal por terceiro (LGPD), e exigiria conta. O próprio CRM agrupa, mascara e avisa pelo canal que já existe (o do backup). Se um dia precisar de mais (desempenho, rastreio entre serviços), o Sentry pode entrar com a máscara já pronta.

**Lint só com erros de verdade:** ligar todas as regras geraria milhares de avisos de estilo e o lint seria ignorado. As regras que travam são as de bug: função ou variável duplicada, código inalcançável, chave repetida, atribuição em condição.

**Ficaram de fora de propósito:**
- **BDD (Gherkin):** o escritório é pequeno e os testes já descrevem a regra em português. O glossário (`GLOSSARY.md`) cumpre o papel de alinhar o vocabulário.
- **Pull Request obrigatório e proteção de branch:** só a Jessica e o Claude mexem no código. A revisão seria do próprio autor, e as contas logadas não podem mudar as configurações do repositório. O CI faz a parte automática da revisão.
- **OpenAPI/Swagger completo:** 460 rotas escritas à mão iam desatualizar. Em vez disso, `docs/api/rotas.md` é gerado do código e conferido no CI.
- **Atualizar `googleapis` e `node-cron` de versão principal** (5 vulnerabilidades moderadas na `uuid`): a falha só aparece num uso que o CRM não faz, e trocar as duas mexe no Google Agenda e em todas as rotinas. Fica para uma tarefa própria, com teste.

### 16/10/2026 — Qualificação em % por regra fixa, copiloto só para a Dra. e OAB/RJ como parâmetro
**Qualificação em %:**
- A IA só lê os sinais da conversa (situação de trabalho, salário, verbas, valor da causa, quem decide, pagamento preferido).
- A porcentagem sai de pesos fixos e testados. Assim dá para explicar à Dra. por que deu aquele número (lista de motivos) e ajustar os pesos depois.
- Alternativa descartada: pedir a % direto à IA, que daria um número sem explicação e diferente a cada vez.

**Copiloto:**
- Pedido da Jessica: um atendimento só, conduzido pela Dra. Por isso o Dr. Otávio nunca fala com o cliente. Ele sugere à Dra., em particular, e só quando ela (ou alguém da equipe) está na conversa.
- Quando a conversa é só da Lívia, a esteira normal segue.
- Uma sugestão por dia por conversa, para não virar ruído.

**OAB/RJ:**
- Parâmetro escolhido pela Jessica para as propostas. Fica acima do histórico e abaixo da tabela própria da Dra.
- O piso ético continua sendo o da OAB/ES (CED, art. 48, §6º), cuja tabela é em URH. Comparar com a OAB/ES fica para quando ela trouxer essa tabela.
- O pagamento (1/3 de entrada e 4x) é provisório até as regras de pagamento serem estudadas.

### 16/10/2026 — Negociação ética (Dr. Rafael) e análise de documentos por regras (Dra. Helena)
**Dr. Rafael:**
- As regras de resposta vêm do Código de Ética da OAB (arts. 7º, 9º e 48, §6º) e do Provimento 205/2021, e as técnicas de venda foram adaptadas a eles: acolher, entender o que está por trás, esclarecer e propor o próximo passo.
- Ficou de fora a pressão por urgência ou escassez, porque o Provimento proíbe.
- Pedido explícito da Jessica: dizer sempre que "o processo tem dia para começar, mas não tem dia para terminar".
- **Desconto nunca é do agente:** só a Dra. muda valores (o piso é a tabela da OAB/ES). O agente avisa a Dra., e ela usa o comando "ajustar" que já existia.
- Usa a mesma fila de rascunhos da Lívia (coluna `agente`), em vez de uma tela nova: um lugar só para aprovar.

**Dra. Helena:**
- **A IA só lê o documento.** As conferências (nome, CPF, empresa, datas, salário, FGTS, gestação, prescrição) são regras fixas e testadas. Assim, um ponto grave não depende de a IA "lembrar" de olhar.
- A IA entra num segundo olhar, sempre marcado "conferir".
- **Nunca acusa o cliente:** indício de alteração e divergência vão só para a Dra. Ao cliente sai apenas o pedido neutro de reenvio.

**Alternativa descartada:** um prompt único pedindo à IA para "achar inconsistências". Seria caro, sem garantia de cobertura e difícil de testar.

### 15/10/2026 — Atendente em modo rascunho e "sociedade" dos agentes ancorada no trabalho real
**Atendente (Dra. Lívia):**
- Começa em **modo rascunho**: nenhuma mensagem sai sem alguém da equipe enviar. A primeira semana serve para calibrar o tom.
- Depois de aprovado, o caminho para responder sozinha é trocar o envio do rascunho por envio direto, mantendo as travas de "promete resultado" e "fala de valores".
- **Ela para quando a equipe fala:** não entra se uma pessoa respondeu nas últimas 2 horas.
- **Tom de voz** aprendido só das mensagens escritas por pessoas: as dos agentes saem com "Agente" no `sent_by` e não entram no estudo, para ela não aprender com ela mesma. Dados pessoais são mascarados antes de ir à IA.

**Sociedade:**
- As conversas entre agentes saem de **modelos de frase preenchidos com os fatos da ação real**, sem IA. Assim não há como inventar caso ou número.
- A IA só escreve a **reunião diária**, a partir das ações e dos números do dia, com instrução explícita de não inventar.
- A "consciência" pedida é uma simulação: personalidade constante e memória persistente (`agente_memorias`), não consciência de verdade. Foi dito assim à Jessica.

**Alternativa descartada:** conversas livres geradas por IA a todo momento. Seria caro e com risco de inventar fatos sobre clientes.

### 14/10/2026 — Esteira comercial: valor de tabela pelo histórico e aprovação só da Dra.
**Valor de tabela:** o CRM não tinha tabela de honorários. A Dra. Bianca usa a tabela configurada (`office_settings.tabela_honorarios`) e, sem ela, a **mediana das propostas aceitas da área nos últimos 12 meses**: é a prática real do escritório, não um valor inventado. Sem histórico para a área, propõe só êxito (30% + sucumbência).
**Política de parcelamento:** ponto de partida provisório (sem entrada mínima, até 10 parcelas, parcela mínima de R$ 100) até a Dra. definir a dela em `office_settings.politica_parcelamento`. Como toda proposta passa pela aprovação dela, o provisório nunca chega ao cliente sem ser visto.
**Aprovação:** o comando "aprovar/ajustar/recusar" é reconhecido antes da IA do assistente e só vale vindo do número da Dra.
**Conflito de interesses:** checado em `case_partes` antes de propor (ideia do agente Legal Client Intake, do repositório agency-agents).
**Ao cliente:** só saem pedidos de dados e documentos e lembretes, como decidido na manhã de 14/10.

### 14/10/2026 — Laya volta para o CRM jurídico (revê a decisão de 23/09/2026)
**Decisão:** a Jessica pediu a Laya ("nossa assistente") no CRM jurídico, como já funciona no CRM comercial. A decisão de 23/09 ("não usar a Laya") fica revista.
**O que mudou desde 23/09:** a Laya já roda em produção no CRM comercial como serviço local (`systemone`, PM2 `laya`). O custo de ter mais um serviço deixou de ser hipotético, e o ganho medido lá é poupar chamadas de IA paga.
**Como entrou:** a Laya é perguntada primeiro, sem custo, na qualificação do possível cliente. Ela só decide sozinha com confiança de 0,75 ou mais nas três respostas (área, urgência e valor); senão a IA paga qualifica como antes. Sem `LAYA_URL`, nada muda.
**Pendente:** instalar o serviço na VPS do jurídico. Ver [Ferramentas e acessos](16-ferramentas-acessos.md).

### 14/10/2026 — Escritório virtual no próprio CRM, não com o ExpxAgents
**Decisão:** a sala dos agentes e as Métricas da IA são uma tela do CRM (`public/escritorio.js` e `/api/escritorio`). Os agentes são as rotinas automáticas e os serviços que já existem.
**Motivo:** o status de cada agente sai do que aconteceu de verdade (`job_runs`, `agente_acoes`, `automation_runs`), sem simulação. Uma ferramenta à parte não enxergaria esses dados.
**Status:**
- trabalhando: rodou com sucesso nos últimos 15 min;
- erro: a última execução falhou nas últimas 26h;
- parado: rodou nas últimas 26h;
- desligado: nada nas últimas 26h, ou agente ainda em construção.

### 14/10/2026 — Escritório virtual: 5 decisões da Dra. e o Leitor de sentença
**Decisões da Dra. (ela aprovou "tudo de acordo com a sugestão"; mapa em `docs/escritorio-virtual/`):**
1. **Ao cliente sem revisão da Dra.:** só status neutro e lembretes (documento, audiência, parcela). Conteúdo jurídico passa por ela.
2. **Jurisprudência:** começar só com fontes oficiais gratuitas (Pangea/BNP, Dados Abertos do STJ, portais dos tribunais, Planalto/LexML). Base paga fica para depois.
3. **Certificado digital no servidor:** não. Quem tivesse acesso ao servidor assinaria como ela. O protocolo continua sendo o toque dela, com o pacote pronto.
4. **Área-piloto dos especialistas:** trabalhista.
5. **Aviso de uso de IA no contrato:** `AVISO_USO_IA` em `contractTemplates.ts`, presente nos 4 contratos padrão (Recomendação 001/2024 do CFOAB).

**Leitor de sentença: o recurso e o prazo NÃO vêm da IA.** A IA só lê a decisão (resultado, ganhos e perdas, valor, sucumbência). O recurso cabível sai de uma tabela fixa: CLT 8 dias, Juizados 10 dias, CPC 15 dias e embargos 5 dias. O vencimento sai de `contarPrazo`.
**Motivo:** prazo errado é o pior erro possível, e uma tabela testada não alucina. O tipo (sentença ou acórdão) vem da leitura da IA, não do gatilho de palavras, porque uma sentença que cita um "acórdão" enganaria o gatilho.
**Alternativa descartada:** pedir o prazo à IA.
**Quando reconsiderar:** quando o calendário forense por tribunal existir (feriados municipais e portarias). Aí o vencimento passa a usá-lo.

### 24/09/2026 — `cases` e `legal_processes` continuam separados; overlap conhecido não é "consertado" por migration
**Decisão:** ao investigar o achado de prioridade baixa da auditoria do módulo Clientes ("resolver sobreposição de schema entre `cases` e `legal_processes`"), decidido **não fundir nem migrar as tabelas** — a separação já é proposital e já tem um FK de ligação (`legal_processes.case_id → cases.id`, migration 011). `cases` é o processo/caso do escritório (financeiro, fase, documentos, cliente); `legal_processes` é a camada de **monitoramento automático** (DataJud/DJEN: movimentações, sincronização, nº do processo no tribunal) — nem todo `legal_process` tem um `case` (descoberta automática por OAB antes de alguém confirmar o caso) e nem todo `case` tem monitoramento ligado (processo antigo, cadastrado manualmente, sem acompanhar).
**Risco real encontrado (não é o problema descrito originalmente):** o vínculo entre as duas nem sempre passa por `case_id` — em pelo menos 3 lugares (`src/routes/partner-portal.ts:160`, `src/routes/processes.ts:160`, `src/scripts/seed-partner-portal.ts:17`) o código faz um "ou" manual: `lp.case_id = c.id OR c.case_number = lp.process_number`, reimplementado de forma levemente diferente em cada arquivo. Isso é dívida técnica real (lógica de matching duplicada, nenhuma garantia de que os dois números continuem iguais se um for editado depois), mas trocar o schema pra resolver isso é uma refatoração de risco alto (FK em produção, múltiplas rotas dependentes) sem pedido explícito da usuária.
**Alternativa considerada:** migrar tudo pra uma tabela única, ou forçar sempre `case_id` preenchido — descartada por agora: exigiria migração de dado em produção e reescrever ~5 arquivos, por um ganho (eliminar duplicação de lógica de match) que não afeta a advogada no dia a dia hoje.
**Quando reconsiderar:** se aparecer um bug real de dessincronia (nº do processo editado num lado só, e o outro lado "perder" o vínculo), ou se a usuária pedir uma consolidação explícita — nesse caso, o caminho mais seguro é extrair o matching duplicado pra uma função única compartilhada primeiro, antes de mexer no schema.

### 23/09/2026 — Não usar o Laya (motor de decisão local) para triagem de WhatsApp/qualificação de lead
**Decisão:** pesquisado o projeto [Laya](https://github.com/NandhaKishorM/laya) (motor de classificação local, sem chamada de IA externa) para dois usos possíveis — qualificar lead automaticamente e separar "só cumprimento" de "relato de caso real" na primeira mensagem do WhatsApp — e decidido **não integrar**, mantendo os dois fluxos como estão hoje (Groq/Gemini via API).
**Motivo:** rodar o Laya de verdade não é só "chamar uma função nova" — exige instalar Python na VPS e manter um segundo serviço rodando o tempo todo (`laya-serve`), carregando um modelo de ~600MB-1,6GB em memória, porque os pesos publicados são só PyTorch (sem versão `.onnx` pronta que o Node pudesse carregar direto). Isso é infraestrutura nova (mais um processo pra monitorar, mais RAM ocupada na VPS, mais uma peça que pode quebrar) por um ganho pequeno: o benefício do Laya é velocidade bruta (~33ms contra as poucas centenas de milissegundos do Groq hoje), mas isso não é um problema real — ninguém espera esse tempo, é processamento em segundo plano. Some a isso o projeto ser recente e mantido por uma pessoa só (o próprio README admite que o empacotamento pra Node/TypeScript é "não testado").
**Alternativa considerada:** manter os dois fluxos como já funcionam (Groq pra triagem rápida, Gemini como reserva) — mantida, por já resolver o problema sem custo de manutenção adicional.
**Quando reconsiderar:** se o volume de mensagens/leads crescer o suficiente para o custo das chamadas de IA externas pesar de forma relevante no orçamento, ou se o Laya publicar pesos `.onnx` prontos (removendo a necessidade do serviço Python separado).

### 23/09/2026 — Reimportar peças do Obsidian pelo seletor de pasta do navegador, não por sincronização automática de arquivos
**Decisão:** o botão "Importar do Obsidian…" em Configurações usa `<input type="file" webkitdirectory>` — a Dra. Letícia escolhe a pasta manualmente cada vez, em vez de o CRM enxergar o cofre sozinho e sincronizar em segundo plano.
**Motivo:** o servidor do CRM roda na VPS Hostinger; o cofre Obsidian vive no computador dela. Não existe caminho de rede entre os dois sem um serviço de sincronização de arquivos (Dropbox/OneDrive/rclone) rodando nos dois lados — infraestrutura nova, ponto a mais pra quebrar, e ela teria que configurar e manter. O seletor de pasta resolve o mesmo problema (parar de depender de terminal/SSH) sem exigir nenhuma peça de infraestrutura nova: ela clica, escolhe a pasta de sempre, o navegador já dá acesso a todos os arquivos daquela pasta pro JavaScript ler.
**Alternativa considerada:** sincronizar o cofre via nuvem (Google Drive/Dropbox) e o servidor ler de lá periodicamente — descartada por agora por exigir montar um serviço de sincronização na VPS; fica como opção se algum dia o processo manual (escolher a pasta) incomodar.

### 22/09/2026 — Reconhecer parceiro por telefone (comparação direta), não por IA
**Decisão:** a etiqueta automática "Parceiro" numa conversa do WhatsApp vem de comparar o telefone de quem manda mensagem com a ficha de parceiros cadastrados — não de pedir pra uma IA "adivinhar" pelo conteúdo da mensagem.
**Motivo:** é uma pergunta de identidade (esse número é ou não é de um parceiro conhecido?), não de interpretação — comparação exata é 100% confiável, não custa chamada de IA, e não pode "errar" como uma classificação probabilística poderia. IA entra só onde a pergunta É de interpretação (separar cumprimento de relato de caso, numa mensagem de número desconhecido).
**Alternativa considerada:** pedir pra IA analisar a mensagem e decidir se "parece" ser de um parceiro — descartada por ser uma solução mais cara e menos confiável pra um problema que já tem resposta exata disponível (o telefone).

### 04/09/2026 — Documentação passa a ser mantida automaticamente, sem precisar pedir
**Decisão:** toda mudança de comportamento, correção de bug real ou troca de integração atualiza `docs/manual/` na mesma tarefa — virou regra do `CLAUDE.md`, não depende de a usuária lembrar de pedir.
**Motivo:** o mesmo dia já tinha mostrado o risco de "documentação/aviso que só existe se alguém lembrar" (ver entrada do Railway abaixo) — a usuária decidiu que o mesmo problema não podia se repetir com a documentação em si.

### 03/09/2026 — Railway desligado; VPS Hostinger é a única produção
**Decisão:** parar (`railway down`) e depois autorizar a exclusão do projeto Railway, que hospedava o sistema até 21/08/2026.
**Motivo:** a migração pra VPS já tinha acontecido, mas o Railway continuou de pé — seu trial expirou silenciosamente, bloqueando deploy novo sem aviso, e mesmo assim seus robôs internos continuaram rodando contra um banco separado, chegando a duplicar um aviso real (fechamento do dia enviado duas vezes).
**Alternativa considerada:** manter o Railway como "backup" — descartada, porque um ambiente parado que ninguém desliga de propósito é exatamente o que causou o problema.

### 03/09/2026 — GitHub Actions substitui o webhook automático do Railway
**Decisão:** deploy passou a ser um workflow explícito (`.github/workflows/deploy.yml`), visível na aba Actions do GitHub, em vez de um webhook automático de plataforma.
**Motivo (comentário original no arquivo):** "o webhook automático do Railway... quebrava com frequência, sem aviso — várias vezes um push ficava dias sem ir pro ar sem ninguém perceber." Com o workflow, dá pra ver se o deploy rodou e se falhou.
**Reforçado em 04/09/2026:** adicionada uma 3ª tentativa de deploy depois de um cluster de 3 falhas por instabilidade de rede na mesma noite — mesma filosofia (visibilidade e resiliência > confiar cegamente numa plataforma).

### 03/09/2026 — Aviso de marco processual: 1 por processo, para sempre (não por dia/semana)
**Decisão:** cada processo manda no máximo um aviso de WhatsApp de "Sentença publicada"/"Acórdão publicado" na vida inteira dele, não um limite por período de tempo.
**Motivo:** o problema era duplicidade do mesmo evento (fontes diferentes captando a mesma decisão), não excesso de eventos genuinamente diferentes. Um limite por processo+tipo resolve isso sem esconder um evento novo de verdade.
**Trade-off aceito:** no caso raro de duas sentenças reais no mesmo processo (ex.: anulação e nova sentença), a segunda não gera aviso automático — fica visível só na tela de Processos. Aceito porque é um caso raro e o custo de errar pro outro lado (spam) é maior.

### 03/09/2026 — Financeiro do Dativo é separado do financeiro normal do escritório
**Decisão:** pagamentos de demanda dativa (nomeação da Defensoria) vivem numa projeção financeira própria, não misturados com parcelas de cliente.
**Motivo:** o pagamento dativo vem do Estado, não do cliente — misturar os dois faria a projeção de caixa do escritório e a expectativa de recebimento do Estado parecerem a mesma coisa, quando têm prazos, confiabilidade e origem completamente diferentes.

### Data original não registrada — Correspondente jurídico e Repasses são módulos próprios, não "financeiro genérico"
**Decisão:** dinheiro de correspondente (Letícia atuando pra outro escritório) e de repasse (dinheiro saindo pra quem indicou/atuou) ficam em tabelas e telas dedicadas, não dentro do financeiro de cliente.
**Motivo (inferido do desenho do sistema, ver [Repasses e parcerias](09-repasses.md)):** evita contar duas vezes — dinheiro que passa pelo caixa mas não é honorário do escritório, ou honorário que já nasce comprometido com repasse.

### Data original não registrada — Documentos ficam no MEGA, não em disco do servidor
**Decisão:** todo documento do GED é armazenado numa conta MEGA externa, referenciada pelo CRM, nunca salvo localmente na VPS.
**Motivo (inferido):** desacopla o crescimento de armazenamento de documentos da capacidade de disco do servidor de aplicação, e mantém os arquivos recuperáveis independente do servidor estar de pé.

### 03/09/2026 — Uazapi é o único provedor de WhatsApp; skill "whatsapp" (Green API) descartada
**Decisão:** ao encontrar uma skill instalada chamada `whatsapp` (automação via Green API/WAHA), decidiu-se **não usar** — não é a integração que o CRM usa.
**Motivo:** o CRM já tem uma integração real e funcional com Uazapi, profundamente integrada (WhatsApp-instance, webhooks, health panel). Trocar ou adicionar um segundo provedor sem necessidade criaria confusão e risco, sem ganho.

### 29/09/2026 — Todo código novo ou refatorado segue a skill `codebase-design` (módulos profundos)
**Decisão:** instaladas as skills `codebase-design` e `setup-matt-pocock-skills` (github.com/mattpocock/skills). Toda criação ou reestruturação de código passa a seguir os princípios de módulo profundo: muito comportamento atrás de interface pequena, dependências externas (APIs, banco, envio de WhatsApp) injetadas, teste pela mesma interface que o sistema usa. Regra registrada no `CLAUDE.md` (seção "Agent skills"); configuração em `docs/agents/`.
**Motivo:** pedido da usuária ("vamos usar em tudo que der"). Arquivos grandes como `app.js`/`whatsapp.js` misturam responsabilidades; módulos profundos concentram mudança e bug num lugar só e se encaixam com o TDD já adotado.

### 08/10/2026 — Assistente do WhatsApp: a IA só interpreta, quem grava é o código, e sempre com "sim"
**Decisão:** o assistente pessoal (03-whatsapp) usa a IA só para **entender o pedido e ler documentos**, sempre em JSON validado por regras puras (`assistenteRegras.ts`). Gravar (contas a pagar, gastos, baixa) só acontece depois do **"sim"** de uma comandante. Baixa de comprovante de cliente **nunca é automática**: a decisão foi da Dra. Letícia, entre "confere e me pergunta" e "baixa sozinho se bater exato".
**Motivo:** a IA lê valor e data errados de vez em quando, e comprovante falso é golpe comum. Errar um lançamento custa caro, e confirmar custa uma palavra. Só a Dra. Letícia e a Jessica comandam (lista em `office_settings`). Qualquer outro número segue como cliente/lead.
**Alternativa considerada:** agente de IA com ferramentas que gravam direto (*function calling*). Foi descartada porque é mais difícil de testar e limitar, e um erro de interpretação viraria lançamento real.
**Revisão (08/10/2026, mesmo dia):** a Dra. Letícia pediu "só peça confirmação em lançamentos de financeiros, fora isso não precisa pedir". O "sim" ficou só para conta a pagar, gasto, pagar conta, recebimento e baixa.
- **Feitos direto:** agenda, lembrete, tarefa, cadastro e recado a cliente, com resposta detalhada do que foi feito.
- **Trade-off aceito por ela:** um recado mal interpretado vai direto ao cliente.
- **Cadastro:** continua sem duplicar, porque cada documento completa a ficha achada por CPF ou nome.

### 09/10/2026 — Assistente do WhatsApp interpreta pela OpenAI (Luna), Groq de reserva
**Decisão:** inverter a ordem só no assistente: OpenAI GPT-5.6 Luna primeiro, Groq JSON depois. Nas outras partes do CRM continua valendo Gemini/Groq como base gratuita.
**Motivo:** a conversa real de 08/10 teve respostas erradas vindas da Groq. No teste de 09/10, a Groq bateu no limite gratuito por minuto depois de 7 perguntas seguidas (o prompt tem cerca de 3 mil tokens), e o Gemini estava sem cota. A Luna acertou o caso que faltava. O custo fica em torno de US$ 0,0006 por mensagem.
**Alternativa considerada:** manter a Groq primeiro e só reduzir o prompt. Foi descartada porque o prompt longo, com exemplos, é justamente o que faz entender pedido escrito errado.

### 21/10/2026 — Acervo de leis num índice SQLite à parte, fora do MySQL e do backup
**Decisão:** o acervo (76 mil normas, 440 mil artigos) fica em `/home/crmapp/leis/acervo.db`, um SQLite com busca FTS5 (o `node:sqlite` embutido no Node, sem biblioteca nova). Não entra no MySQL nem no backup diário.
**Motivo:**
- o backup no MEGA já lota entre novembro e dezembro; meio GB a mais por cópia anteciparia isso;
- o acervo é público e se refaz do GitHub em minutos, então não precisa de backup;
- a busca sem acento, com ranking e trecho destacado, sai pronta no FTS5.
**Alternativas consideradas:**
- tabela FULLTEXT no MySQL: entraria no backup e a busca sem acento em português é pior;
- Meilisearch ou Elasticsearch: mais um serviço rodando na VPS.

### 28/10/2026 — Planilha de cálculos: critério padrão de atualização e .xlsx próprio
**Decisão:** a planilha da peça atualiza cada desconto com correção desde o desconto (Súmula 43/STJ) e juros de mora também desde o desconto (Súmula 54/STJ), em vez de deixar tudo para a liquidação. Até 08/2024: INPC + 1% a.m.; a partir de 09/2024: IPCA + taxa legal (Selic − IPCA, mínimo zero), pela Lei 14.905/2024. O valor da causa passa a usar a restituição atualizada. O .xlsx é gerado por um escritor próprio (`xlsxSimples.ts`, sobre o `jszip`, que já vinha com o `docx`).
**Motivo:**
- em desconto indevido sem contratação válida, a responsabilidade é extracontratual: juros desde o evento danoso é o pedido mais favorável e defensável. Valor nominal subestima a causa;
- a Lei 14.905/2024 mudou correção e juros a partir de 30/08/2024. Em base mensal, a virada fica em 09/2024;
- índice negativo aplicado sem reduzir o principal segue a orientação do STJ;
- índices oficiais do Bacen guardados no banco: a planilha não depende de a API estar no ar e mostra a fonte de cada mês.
**Alternativas consideradas:**
- juros desde a citação: menor e típico de relação contratual. Fica fácil de trocar se a Dra. preferir;
- biblioteca `exceljs`: pesada e com dependências antigas, um risco na auditoria de vulnerabilidades do CI. O que a planilha precisa (texto, número, fórmula, 8 estilos) cabe em 100 linhas.

### 21/10/2026 — A IA sugere a lei, mas só entra na peça o que existe no acervo
**Decisão:** a Dra. Júlia pede à IA os dispositivos do caso e confere cada um no índice; o que não existe ou foi revogado é descartado antes de chegar a quem redige. A Dra. Vera, separada do redator, confere as citações da peça pronta por regra (existe, vigente, artigo certo). A IA só opina se o texto oficial sustenta a afirmação, e esse resultado aparece como "a rever", sem bloquear nada.
**Motivo:** número de artigo ou súmula inventado pela IA é o erro mais grave numa peça. Com o texto oficial no prompt e a conferência depois, o erro deixa de passar em silêncio.
**Alternativa considerada:** deixar a IA citar livremente e só avisar no fim. Foi descartada porque a revisão humana pega menos erro quando a peça já vem "convincente".

### 21/10/2026 — Decretos federais só de 1988 em diante
**Decisão:** dos 84 mil decretos federais do repositório, o CRM baixa só os de 1988 em diante, mais os regulamentos consolidados (RPS e outros).
**Motivo:** as áreas do escritório (trabalhista, previdenciário, família e consumidor) quase nunca citam decreto anterior à Constituição. Os decretos-leis antigos que importam (CLT, CP, CPP, LINDB) estão em outra pasta, que vem inteira.

### 31/10/2026 — Documentos repetidos marcados, não apagados; introdução do card pelas regras
**Decisão:** o documento repetido do cliente fica **marcado** (`documents.duplicado_de`) e sai da tela, do kit e das leituras; nunca é apagado. "Mesmo arquivo" é o mesmo ID do Drive ou o mesmo md5 (conteúdo idêntico), em qualquer ação do cliente. O **nome** igual só conta dentro da própria ação. O arquivo que está em mais de uma ação passa a ser do cliente (`case_id` NULL). A introdução do card do cliente ("Sobre o caso") é montada pelas regras, sem IA.
**Motivo:** marcar dá para desfazer e não perde documento por engano de comparação. Nome igual em pastas de bancos diferentes pode ser arquivo diferente. A esteira, a análise e a Mesa já leem os documentos do cliente para todas as ações, então uma linha só basta, sem copiar o documento por ação. A introdução pelas regras é instantânea, não custa leitura e não inventa fatos.

### 31/10/2026 — "Sobre o caso" sai do que foi lido, nunca da descrição de uma ação
**Decisão:** a síntese do card do cliente é montada pelas regras a partir dos contratos do extrato de empréstimos (`cliente_contratos`), da ficha de fatos da leitura única (descontos, triagem, fatos, pedidos, lacunas), do relato do atendimento (lead) e da origem (parceria, data do e-mail). Não usa IA para escrever o texto e não usa a descrição das ações.
**Motivo:** a descrição de cada ação é gerada por banco a partir do e-mail do parceiro: mostrar uma delas descreve um pedaço do caso como se fosse o todo. Um resumo jurídico precisa de cada contrato com número, datas e parcela, e isso já está lido e guardado. Escrever pelas regras é instantâneo, não custa leitura e não inventa: o que não foi lido aparece como "ainda não lido".

### 17/11/2026 — Monitoramento direto do tribunal pelo MNI, sem empresa paga, e só leitura
**Decisão:** para chegar perto dos sistemas pagos (andamento sem atraso, intimação pendente antes da ciência), o CRM usa o MNI, canal oficial e gratuito que os tribunais oferecem, com o login da própria advogada. O módulo só lê (avisos pendentes e processo sem documentos); não tem as operações que abrem a intimação nem a de protocolo. Login recusado desliga o sistema na hora, sem nova tentativa automática.
**Motivo:** a Dra. pediu melhora "sem custo". As APIs de captura (JUDIT, Escavador, Codilo) cobram por processo. Abrir a intimação pelo sistema pode registrar a ciência e começar o prazo sem ela decidir; insistir com senha errada pode bloquear a conta no tribunal (o TRE-ES avisa isso).
**Alternativa considerada:** contratar API de captura (custo mensal, decisão dela) ou raspar a consulta pública (captcha, frágil). Ficam como opção para tribunais sem MNI liberado (TRT17 exige credenciamento).

### 17/11/2026 — Central de andamentos com situação da equipe; ação nova pelo navegador; audiência só com hora
**Decisão:** (1) "lida" e "tratada" são da equipe, gravadas na própria movimentação (não por usuário): a pergunta do escritório é "alguém já cuidou disso?". (2) A busca de ação nova pelo nome do cliente roda no navegador, uma vez por dia, como a busca por OAB, e só guarda nome EXATO em processo desconhecido; a equipe confirma ou descarta. (3) Audiência só vai para a agenda com data e hora no texto e no futuro.
**Motivo:** (1) evita trabalho em dobro entre a Dra. e a Jessica. (2) O DJEN bloqueia o IP do servidor; nome parecido gera homônimo demais, e cadastro automático de processo errado polui a carteira. (3) Hora inventada na agenda é pior que nenhuma.
**Alternativa considerada:** leitura por usuário (cada um com a sua caixa) e busca por CPF (só em API paga). Ficam para depois se a equipe pedir.

### 18/11/2026 — TJES consultado pelo computador do escritório (ponte), não por proxy nem disfarce
**Decisão:** como o TJES bloqueia o IP da VPS (CloudFront, 403), a consulta MNI ao TJES sai pelo computador do escritório, onde o tribunal já aceita. O servidor guarda o pedido só em memória; o computador busca, envia aos dois endereços oficiais do TJES (lista fixa) e devolve a resposta.
**Motivo:** escolha da Jessica entre as opções (pedir liberação ao TJES, ponte no escritório, ou esperar). Não tentar driblar o bloqueio trocando a identificação do programa ou usando proxy de terceiros: o firewall é do tribunal. A ponte usa a mesma rede de onde a Dra. já acessa o PJe.
**Custo:** só consulta com o computador do escritório ligado e com a sessão aberta. Pedir ao TJES a liberação do IP do servidor continua sendo o caminho definitivo; quando sair, basta tirar `viaEscritorio`.

### 18/11/2026 — Termômetro não muda a fase sozinho; ficha pelo tribunal só com nome exato
**Decisão:** (1) O termômetro mostra a fase sugerida pelos andamentos como "conferir", sem gravar. (2) Os dados das partes vindos do tribunal (MNI) só preenchem campo vazio da ficha, e só quando o nome é idêntico ao de uma única pessoa no processo. (3) Processos duplicados com o mesmo número foram fundidos num só, e os pedidos do mesmo número (RMC + RCC do mesmo banco) foram unidos pelo `unido_ao_caso` que já existia.
**Motivo:** (1) a sugestão erra em casos comuns: no eproc da JFES, "Baixa definitiva" costuma ser só a volta do recurso ao juizado, e o processo segue para o pagamento. Fechar o processo por engano tira ele do monitoramento. (2) A regra "uma pessoa, uma ficha": nome parecido junta pessoas diferentes; e o que a equipe gravou vale mais que o cadastro do tribunal. (3) Um número de processo é uma ação só; a regra "uma peça por banco" já junta RMC e RCC do mesmo banco.
**Alternativa considerada:** aplicar a fase sugerida automaticamente; buscar dados por nome aproximado. Rejeitadas pelo risco de erro silencioso.

### 18/11/2026 — Agente de prazos: IA interpreta, código conta, "cumprido" só com prova
**Decisão:** a Dra. Paula define o prazo sozinha quando a regra identifica o ato. Quando não identifica, a IA escolhe o tipo do ato numa lista fechada e o código conta a data. Ela só marca "cumprido" com uma movimentação posterior que a IA atribui à nossa parte e cujo texto cita a Dra., a OAB ou o cliente. Nunca descarta intimação.
**Motivo:** havia 104 prazos detectados parados em "a confirmar" e só 1 prazo registrado: o gargalo era a confirmação manual. Data errada vinda da IA ou baixa errada de um prazo fazem perder o prazo; prazo a mais só custa um clique.
**Alternativa considerada:** deixar a IA calcular a data (rejeitada: ela erra feriado, rito e contagem) e dar baixa sempre que houver "Juntada de petição" depois da intimação (rejeitada: pode ser da outra parte).

### 18/11/2026 — TRT17 pelo Push por e-mail, sem forçar o MNI
**Decisão:** sem o credenciamento, o TRT17 entra pelo Push do PJe (e-mail que o tribunal manda à advogada), lido em código linha a linha da tabela, mais DJEN e DataJud. O 403 do MNI não é contornado. Processo do Push que não está no CRM vai para uma lista de cadastro e não é cadastrado sozinho.
**Motivo:** é a via que o próprio tribunal oferece sem pedido. Contornar o bloqueio do MNI (outro IP, raspagem do PJe com captcha) violaria a regra do tribunal e quebraria sem aviso. Cadastrar sozinho criaria processo sem cliente e sem conferência.
**Alternativa considerada:** robô no PJe-JT com o login da Dra. pelo computador do escritório (rejeitado por agora: o login gov.br/PDPJ pede código no celular e a tela muda sem aviso); resumir o e-mail pela IA (era o caminho antigo, que perdia os movimentos de um mesmo e-mail).

### 18/11/2026 — TRT17 pelo site do PJe-JT com o login da Dra. (robô), por escolha dela
**Decisão:** além do Push, o TRT17 entra pelo site do PJe-JT com o CPF e a senha da Dra., pela ponte do escritório, na mesma tela e na mesma rodada do TJES. Só leitura; para (sem contornar) com código no celular, captcha ou site mudado. Os endereços foram tirados do código público do site.
**Motivo:** a Dra. pediu "o login direto exatamente igual fizemos TJES" depois de ouvir os riscos. O MNI do TRT17 responde 403 a qualquer rede (não é bloqueio de IP como no TJES), então o único login direto sem credenciamento é o do site. Ler por JSON (as mesmas chamadas que a tela do site faz) é mais estável que copiar HTML e não precisa de navegador no escritório.
**Alternativa considerada:** só o Push por e-mail (decisão anterior do mesmo dia, mantida como fonte extra); navegador automatizado (Playwright) no escritório (rejeitado: mais pesado e frágil, e o login nacional é um formulário simples); credenciamento no MNI (continua recomendado; quando sair, troca-se o sistema `trt17_*` por MNI).

### 18/11/2026 — CRM gera o código do autenticador do TRT17 (guarda a chave do 2º fator)
**Decisão:** o login nacional do PJe da Dra. pede o código do autenticador. A pedido dela, o CRM guarda a chave do autenticador (criptografada, como a senha) e gera o código sozinho a cada login (TOTP, RFC 6238).
**Motivo:** o robô precisa entrar sozinho 4 vezes por dia; pedir o código a uma pessoa a cada sessão vencida deixaria o TRT17 parado sempre que ninguém respondesse.
**Alternativa considerada:** digitar o código na hora e manter a sessão aberta (oferecida como mais segura: o CRM nunca guardaria o segundo fator). A Dra. escolheu a automática sabendo que, com a chave e a senha juntas no CRM, quem invadir o CRM entra no PJe dela.

### 23/11/2026 — Sessão conferida no banco a cada pedido (token_version), e não lista negra de tokens
**Decisão:** cada JWT leva a versão da sessão; o servidor confere usuário ativo e versão em cada pedido, com 30 s de memória.
**Motivo:** derruba todos os aparelhos de uma vez (troca de senha, desativação) sem guardar uma lista de tokens. O custo é uma consulta por usuário a cada 30 s. Se o banco cair, a resposta é 503 e ninguém passa sem conferência.
**Alternativa considerada:** trocar o login para cookie httpOnly (protege melhor contra roubo de token por injeção de script). É a próxima etapa, mas exige proteção CSRF e mexe na tela inteira.

### 23/11/2026 — CSP mínima (sem restringir scripts) e aceite de termos exigido pelo servidor
**Decisão:** a CSP proíbe só embutir o CRM em outra página, plugins e troca de `<base>`. O aceite dos Termos é exigido no servidor (403 `TERMOS_PENDENTES`), não só na tela.
**Motivo:** a tela tem `onclick` inline em centenas de pontos; uma CSP de scripts quebraria o sistema. Termo exigido só na tela seria contornável chamando a API direto.
**Alternativa considerada:** CSP completa com `script-src 'self'` (fica para quando os `onclick` inline forem migrados).

## FAQ

**Uma decisão registrada aqui pode ser revertida?** Sim — decisões de produto não são imutáveis. Só não edite a entrada antiga: adicione uma nova, datada, explicando a mudança.

**Por que algumas entradas dizem "data original não registrada"?** Porque a decisão já existia no desenho do sistema antes deste log existir (criado em 04/09/2026) — o log não reescreve o passado que não presenciou, só marca honestamente o que é inferido do código versus o que foi observado ao vivo.

## Links relacionados
- [Onde tudo roda](13-infraestrutura.md)
- [Runbook](14-runbook.md)
- [Repasses e parcerias](09-repasses.md)
- [Dativo](05-dativo.md)

## 09/12/2026 — Todos os tribunais: reaproveitar o robô do PJe-JT, sem credenciamento em cada TRT

Pedido da Jessica: "ligue tudo, eu preciso de todos os tribunais". A Dra. tem processos no TRT9, TRT4 e TST, além do TRT17. O MNI da Justiça do Trabalho exige credenciamento em cada tribunal (o do TRT17 ainda não saiu). Todos os TRTs e o TST usam o mesmo site PJe-JT e o **mesmo login nacional** (PDPJ, `sso.cloud.pje.jus.br`), conferido em 09/12: só muda o endereço. Por isso o robô do TRT17 virou genérico (endereço e sigla por sistema), com os mesmos riscos já aceitos pela Dra. em 18/11. A ponte do escritório só libera os sites desses tribunais (lista fechada; TRT3 e outros continuam barrados). O TST atende qualquer número trabalhista porque o recurso de revista mantém o número do TRT de origem. TRF2 (apelação federal) entrou pelo MNI oficial, idêntico ao da JFES. TJPR (Projudi) e TJMG criminal ficaram de fora: sem ligação oficial aberta, seguem pelo DJEN.

## 10/12/2026 — Busca pelo nome não cadastra processo sozinha

A busca no DJEN pelo nome da Dra. (com variações de grafia) existe para pegar publicação com a OAB errada ou sem OAB.
- **Processo que já está no CRM:** a publicação entra como as da OAB, marcada "achada pelo nome".
- **Processo que não está no CRM:** não é cadastrado sozinho. Vai para `djen_achados_nome` e sai no relatório diário para conferir, porque pode ser de uma homônima.

A regra do nome é rigorosa:
- primeiro e último nome iguais, aceitando uma letra trocada;
- nomes do meio só se forem os dela;
- OAB do ES ou sem OAB.

Com "Leticia Barros", o DJEN devolve centenas de advogadas de outros estados. Nos dados reais de 30 dias, nenhuma passou no filtro. Cadastrar processo de outra pessoa seria pior do que pedir uma conferência.

## 11/12/2026 — O Claude redige com a peça preparada pelo CRM, em vez de ler os documentos

**Contexto:** os advogados produzem as peças no Claude Desktop, e cada peça custava muitos tokens com a leitura dos mesmos extratos, HISCON, HISCRE e contratos. O mesmo cliente costuma ter de 1 a 5 ações de bancos diferentes com os mesmos documentos.

**Decisão:** o conector expõe a preparação que a esteira já fazia: leitura única por cliente, contratos do banco e da tese, cálculos em código, modelo, fundamentos e regras. O Claude só redige.

**Por quê:** a leitura e as contas já existiam no servidor, testadas, e a leitura é feita uma vez por cliente. Mandar o Claude reler seria pagar duas vezes e arriscar números diferentes dos cálculos do sistema.

**Alternativa descartada:** skills locais do Claude Code para cada tipo de peça. Funcionariam só no computador onde estão, e não em qualquer conta ligada ao CRM.

## 17/12/2026 — Onde ganhamos: êxito conta os encerrados e o ranking pede 3 decisões

**Contexto:** a Jessica pediu para saber onde ganhamos mais e onde ganhamos menos, por tribunal, fase, área e instância. O Termômetro só contava os processos ativos.

**Decisão:** o desempenho (`desempenhoPorGrupo` em `src/services/termometroCasos.ts`) conta todos os processos, ativos e encerrados, e usa a temperatura da última decisão de mérito. Êxito é a favor ÷ (a favor + contra); quem não tem decisão de mérito fica de fora da taxa. O ranking só usa grupos com pelo menos 3 decisões de mérito e deixa de fora os grupos sem informação (sem área, instância, fase ou número CNJ). O tribunal sai do número CNJ, com 1º e 2º grau juntos; o grau aparece na Instância.

**Por quê:** o resultado final está no processo encerrado; contar só os ativos esconderia os casos já ganhos ou perdidos. Com 1 ou 2 decisões, qualquer grupo daria 0% ou 100% e ocuparia o topo do ranking por acaso.

**Alternativa descartada:** calcular no navegador com a lista de ativos, que já vem na tela. Seria mais simples, mas daria a taxa errada pelo motivo acima.

## 17/12/2026 — Reinicialização do deploy: leitura repete sozinha, ação não; só documentação não reinicia

**Contexto:** a cada deploy o CRM fica alguns segundos fora, e quem estava usando via "Unexpected token '<'". Várias sessões publicam só documentação ao longo do dia, e cada uma reiniciava o CRM.

**Decisão:** na tela, só pedidos GET são repetidos (até 3 vezes, com espera crescente). POST, PUT e DELETE nunca são repetidos; a tela avisa para conferir. No deploy, se só mudou `docs/` ou `*.md` desde o último deploy **completo**, o CRM não reinicia.

**Por quê:** repetir uma ação poderia salvar, cobrar ou enviar duas vezes, porque o pedido pode ter sido processado antes da queda. A comparação usa o último deploy completo, e não o commit anterior, porque uma nova tentativa depois de um build que falhou veria "nada mudou" e pularia o build.

**Alternativa descartada:** PM2 em modo cluster com `pm2 reload`, sem queda nenhuma. Os agendadores e a ponte rodam dentro do processo e duplicariam com duas instâncias; fica para quando forem separados.

## 21/12/2026 — Saldo da reserva por pontos informados; extrato do cartão e da família só para conferência

**Contexto:** o extrato do Nubank traz as aplicações e os resgates do RDB, mas não o saldo. A Jessica pediu o gráfico da evolução da reserva com meta e supermeta. Na mesma tarefa entraram as saídas do extrato de 2026.

**Decisão:**
- O saldo da reserva vem de pontos informados à mão (`reserva_registros`). Entre dois pontos, a curva soma as aplicações, tira os resgates e espalha o rendimento a uma taxa diária constante, passando exatamente pelos dois saldos.
- No extrato, o pagamento da fatura do cartão continua só para conferência. O gasto do cartão entra num lançamento mensal pessoal; o Jusbrasil, como despesa do escritório.
- O Pix entre a Dra. e a cônjuge, nos dois sentidos, é transferência dentro da casa. O salário da cônjuge já entra no lançamento mensal "salário cônjuge", e as faturas do Itaú dela, como gasto pessoal.

**Por quê:** somar o saldo pelo extrato daria R$ 118 mil "aplicados", porque o mesmo dinheiro vai e volta da reserva muitas vezes. Os Pix da casa e o cartão contariam duas vezes: o Pix como gasto e de novo a fatura que ele paga.

**Alternativa descartada:** estimar o rendimento pelo CDI. Exige saber o saldo dia a dia; com os pontos informados, a conta fecha com o que o banco mostra.

## 22/12/2026 — Gráficos num motor só, caixa pela regra única e `mysql2` fixada

**Contexto:** a Jessica pediu tirar a aparência de IA, melhorar todos os gráficos e responsividade. No caminho, a checagem de segurança travou as publicações por causa da `mysql2`.

**Decisão:**
- Todo gráfico sai de `public/graficos.js`, desenhado no tamanho real da caixa, com movimento só na entrada e no destaque.
- "Entrou, saiu e sobrou" usa `getMonthlyCashflow` com escopo do escritório. O "Fluxo mensal" antigo lia só `financial_records`. O extrato continua **só conferindo**, como decidido em 12/12.
- `mysql2` fica em **3.25.0 exata**.

**Por quê:** a 3.25.0 já corrige a falha (GHSA-f763-mv98-7rv9). As versões seguintes recusam a senha `caching_sha2_password` do MySQL 8 em conexão sem TLS, que é a da produção: o CRM poderia não subir depois de reiniciar o banco.

**Alternativa descartada:** biblioteca de gráficos pronta. Traria peso e outro visual; o motor próprio usa as cores do CRM e tem menos de 300 linhas.

## 22/12/2026 — Atendente virtual pode responder sozinha, com chave na mão da administradora

**Contexto:** em 19/10 a ordem foi "nenhuma mensagem sem consentimento". Em 21/12 a Jessica pediu uma assistente que atenda quem vem do site, blog, Google e campanhas, menos indicação, "como se fosse a Dra. de fato".

**Decisão:** a exceção existe, mas nasce **desligada**; ligar na tela é o consentimento. As regras ficam em `podeResponderSozinha`, e na dúvida ela não envia. Ela usa o tom da Dra., mas se apresenta como assistente virtual.

**Por quê:** uma resposta errada a um contato novo não tem volta, e passar-se pela advogada engana o cliente e expõe a inscrição na OAB (Provimento 205/2021, só dúvidas iniciais; Recomendação 001/2024, supervisão).

**Alternativa descartada:** ligar direto na publicação, de madrugada, sem ninguém acompanhar as primeiras respostas.

## 23/12/2026 — Triagem de andamentos por regra fixa; financeiro por papel no servidor; telefone com DDD

**Contexto:** varredura completa (`docs/pesquisas/2026-12-23-varredura-completa.md`). 1.749 de 1.796 andamentos do mês ficaram sem abrir; as rotas de dinheiro respondiam a qualquer papel da equipe; a conversa do WhatsApp era ligada pelos 8 últimos dígitos.

**Decisões:**
- **Quem precisa agir sai de uma regra fixa, não da IA.** Os títulos dos tribunais são poucos e repetidos ("Petição", "Juntada", "Conclusos"); a regra acerta sem custo e sem depender de cota. A IA, quando já leu, só ajuda e nunca rebaixa sentença, decisão, citação ou prazo para rotina. Sem regra, vai para a equipe, nunca some como rotina.
- **Financeiro: admin, advogado e staff.** A Dra. usa o papel `advogado`, então ele precisa ver tudo; `staff` é a secretaria, que cobra. Estagiário, parceiro e comercial ficam fora no servidor, não só no menu.
- **Telefone: final e DDD iguais.** O final de 8 dígitos continua (cobre o 9º dígito), mas DDD diferente não liga. Mesmo número em duas fichas é a mesma pessoa duplicada: fica a mais antiga, para não perder o documento.

**Alternativas descartadas:** pedir à IA a triagem de cada andamento (custo e cota para 1.800 por mês); esconder só no menu; exigir o número completo (quebraria fichas antigas sem DDD ou sem o 9).

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 23/12/2026 | Claude | Triagem de andamentos por regra fixa, financeiro por papel no servidor e telefone com DDD |
| 22/12/2026 | Claude | **Acabamento visual: escrever, não abreviar; formatar na tela, não no banco.** Plural por `plural()` em vez de "(s)"; nome em CAIXA ALTA exibido como nome próprio por `nomePessoa()` só na tela (o cadastro fica como veio do tribunal, para a busca e o casamento com o DJEN não mudarem); empresas e siglas ficam como vieram. No computador, tabela que não cabe **rola dentro do cartão** em vez de virar cartões: o monitor em pé tem largura de computador e a Dra. compara colunas. Botão da Lívia mantido no canto (é como ela chama a assistente), menor e com espaço reservado no fim da tela, em vez de ir para o topo. Enfeites dos temas do Escritório virtual ficam dentro do desenho; só a interface em volta perdeu os emojis. |
| 22/12/2026 | Claude | Atendente virtual com resposta automática, desligada até a administradora ligar |
| 22/12/2026 | Claude | Gráficos num motor só e caixa pela regra única; `mysql2` fixada em 3.25.0; visual sem enfeites |
| 21/12/2026 | Claude | Reserva por pontos informados; cartão e Pix da casa só para conferência no extrato |
| 21/12/2026 | Claude | Ficha errada inativada (não apagada); sugestão de cliente só pela demanda dativa |
| 17/12/2026 | Claude | Deploy: leitura repete na reinicialização, ação não; só documentação não reinicia |
| 17/12/2026 | Claude | Onde ganhamos: êxito conta os encerrados; ranking com 3 decisões no mínimo |
| 11/12/2026 | Claude | O Claude redige com a peça preparada pelo CRM (dossiê e plano do cliente pelo conector) |
| 10/12/2026 | Claude | Busca pelo nome não cadastra processo fora do CRM: vai para conferência |
| 09/12/2026 | Claude | Todos os tribunais: robô do PJe-JT reaproveitado em vez de pedir credenciamento a cada TRT |
| 23/11/2026 | Claude | Sessão por token_version; CSP mínima e aceite de termos exigido no servidor |
| 18/11/2026 | Claude | Temperatura por regra sobre as decisões; partes do tribunal em tabela própria; DataJud com cota por rodada |
| 18/11/2026 | Claude | CRM gera o código do autenticador do TRT17 |
| 18/11/2026 | Claude | TRT17 pelo site do PJe-JT com o login da Dra. (robô) |
| 18/11/2026 | Claude | TRT17 pelo Push por e-mail, sem forçar o MNI |
| 18/11/2026 | Claude | TJES pelo computador do escritório (ponte), sem drible do bloqueio |
| 18/11/2026 | Claude | Agente de prazos: IA interpreta, código conta, cumprido só com prova |
| 18/11/2026 | Claude | Termômetro sem troca automática de fase; ficha pelo tribunal só com nome exato; fusão de processos repetidos |
| 17/11/2026 | Claude | Central de andamentos, ação nova pelo navegador e audiência só com hora |
| 17/11/2026 | Claude | MNI direto do tribunal, gratuito e só leitura |
| 16/11/2026 | Claude | Dativo no A Receber só a partir da lista da Sefaz e sem data: antes disso o Estado ainda pode negar e não há previsão de caixa. Sem data, o item seria escondido pelo filtro do mês; por isso "disponível" fura o filtro de período enquanto estiver em aberto (acumulado), em vez de inventar um vencimento |
| 13/11/2026 | Claude | Pagamento do dativo como etapas do próprio status (não uma tabela à parte): uma demanda tem um único pedido de pagamento, então o status já é o lugar certo. Os campos de cada passo (certidão, protocolo, decisão, lista) avançam a etapa sozinhos e nunca voltam; os nomes antigos do banco (`aguardando_liberacao_requerimento`, `a_receber`) foram mantidos, só ganharam rótulos novos, para não migrar dados |
| 31/10/2026 | Claude | "Sobre o caso" pelo que foi lido, nunca pela descrição de uma ação |
| 31/10/2026 | Claude | Documentos repetidos marcados, não apagados; introdução do card do cliente pelas regras |
| 31/10/2026 | Claude | Tema 929 (tudo em dobro), Taxa Legal oficial do Bacen e Calculista na leitura (HISCON × HISCRE em código) |
| 30/10/2026 | Claude | Geração da peça registrada no banco e retomada depois de reinício (máx. 2 vezes) |
| 30/10/2026 | Claude | Trava da geração da peça em memória (processo único), com etapa para a barra de progresso |
| 30/10/2026 | Claude | Juros desde cada desconto confirmados pela Jessica (sempre atualizados, nunca desde a citação) |
| 28/10/2026 | Claude | Planilha de cálculos: correção e juros desde cada desconto (Lei 14.905/2024 a partir de 09/2024), índices do Bacen em cache, .xlsx próprio |
| 28/10/2026 | Claude | Contratos guardados por cliente; a Dra. associa cada um a um processo; regra automática conservadora (banco do réu + mesma tese) |
| 22/10/2026 | Claude | Processo único por banco e família de tese, sugerido pelo quadro e confirmado pela Dra. (substitui a junção automática) |
| 22/10/2026 | Claude | Mesa do caso: edição da Dra. vira versão nova; lição só vira regra com aprovação; HTML limpo em coluna própria |
| 22/10/2026 | Claude | Petição inicial pela esteira dos agentes: cálculo em código, peça conjunta por parte contrária, modelo pelo guia do cofre |
| 21/10/2026 | Claude | Acervo de leis em SQLite à parte; a IA sugere e o índice confere; decretos de 1988 em diante |
| 20/10/2026 | Claude | Automações antigas a cliente passam pela aprovação (o que muda no sistema continua automático) |
| 04/09/2026 | Claude | Criação do documento — 8 decisões registradas |
| 23/09/2026 | Claude | Registrada decisão de não integrar o Laya (motor de decisão local) — custo de infraestrutura (serviço Python separado na VPS) maior que o ganho (velocidade que ninguém sente) frente ao Groq/Gemini já em uso |
| 24/09/2026 | Claude | Registrada decisão de manter `cases` e `legal_processes` separados (achado de prioridade baixa da auditoria do módulo Clientes) — overlap já tem FK de ligação, risco real é lógica de matching duplicada em 3 arquivos, não a separação em si |
| 29/09/2026 | Claude | Registrada adoção da skill `codebase-design` (módulos profundos) para todo código novo/refatorado |
| 15/10/2026 | Claude | Atendente em modo rascunho e sociedade dos agentes ancorada no trabalho real |
| 14/10/2026 | Claude | Laya volta (revê 23/09) e escritório virtual dentro do CRM |
| 14/10/2026 | Claude | Registradas as 5 decisões do escritório virtual e por que o prazo de recurso do Leitor de sentença vem de tabela fixa, não da IA |
| 07/10/2026 | Claude | Backup tratado como crítico (pedido da usuária): retenção avô-pai-filho (3 dias inteiros + 30 diários + 12 mensais no MEGA, cabe na conta gratuita de 21 GB hoje), conferência do arquivo antes de salvar e de apagar antigos, aviso diário. Próximo passo avaliado: tirar as mídias do WhatsApp (~80% de cada cópia) de dentro do banco, guardando-as como arquivos com backup próprio — reduziria cada cópia de ~280 MB para ~60 MB e evitaria estourar o MEGA com o crescimento (~18 MB/dia) |
| 07/10/2026 | Claude | Provisão de honorários = valor da causa × taxa de sucesso × % médio obtido × honorário do caso (30% ou a parte do escritório na parceria). Escolhida por usar só dados que o CRM já tem e ser explicável na própria tela; dativo e defesa ficam fora porque não seguem a lógica de êxito |
| 30/10/2026 | Claude | Demonstrativo de descontos como documento gerado à parte, não recorte do extrato do INSS: um documento oficial recortado pode ser contestado pelo banco, e a Jessica confirmou que o extrato original vai inteiro no protocolo. O demonstrativo sai do mesmo cálculo da peça (CalculoPeca + contratos que entraram), para que demonstrativo, planilha e petição nunca divirjam. A lista "ficaram fora" só aparece na tela, para o PDF de protocolo não falar de outros bancos |
| 30/10/2026 | Claude | Card único do cliente sem tabela nova: cada ação continua sendo um caso (depois do protocolo cada uma tem nº e acompanhamento próprios) e o "lote" é calculado na hora a partir dos casos do cliente antes do protocolo. Descartado criar uma entidade de lote agora: mais migração e sincronização sem ganho para o uso atual. Se o cliente voltar com outra leva de ações enquanto a primeira está aberta, as duas aparecem juntas (aceitável hoje). O tipo do documento vem primeiro do texto lido e depois do nome do arquivo, porque os nomes que chegam enganam ("EXTRATO_DE_EMPRESTIMO" que é histórico de créditos) |
| 30/10/2026 | Claude | Painel de tarefas com o registro **na memória do servidor**, sem tabela nova: o CRM roda num só processo (PM2) e a tarefa só interessa enquanto a pessoa espera. O que precisa sobreviver a um reinício já tem registro próprio (a geração da peça, em `geracoes_peca_pendentes`); para as demais, a tela percebe que a tarefa sumiu e avisa "o sistema foi atualizado no meio, peça de novo". A tela consulta a cada 2,5 s só enquanto há tarefa rodando (20 s parada), em vez de abrir socket novo. O sino continua: o painel é para quem está esperando, o sino é o registro |
| 30/10/2026 | Claude | Leitura única guardada pelo **conteúdo** dos documentos, não por tempo nem por botão: a chave da ficha é o resumo (hash) dos textos dos documentos do cliente, então documento novo força nova leitura e nada fica velho. Conversa do WhatsApp e anotações ficam fora da chave (mudam toda hora e anulariam a economia), mas entram na leitura e na redação. "Ler os contratos" passou a usar a mesma ficha de fatos (o prompt só de contratos foi removido), para "ler contratos e depois gerar a peça" custar uma leitura. Sem tabela nova: a memória usa `documento_leituras`, que já guardava a transcrição dos arquivos. A redação continua por peça, com os documentos da própria ação: misturar relatos e anotações de outras ações na peça de um banco traria fatos que não são dela |
| 26/10/2026 | Claude | Iniciais = menor em segredo de justiça, sempre junto do representante (regra da Dra.). A ficha é do representante; iniciais nunca abrem ficha nem servem para achar uma, porque menores diferentes têm as mesmas iniciais. No dativo vale o primeiro nome completo; na captura do DJEN, só se houver exatamente um, para não criar ficha errada quando são dois adultos |
| 31/10/2026 | Claude | Junção à mão pode juntar teses diferentes do mesmo banco, nunca bancos diferentes (regra da Jessica). A sugestão automática continua só com a mesma tese; a regra fica numa função só (`conferirJuncao`) usada pela rota `/api/mesa/juntar`, e as teses do processo passam a ser a do título mais as dos pedidos unidos (`familiasDaAcao`) |
| 31/10/2026 | Claude | IA paga por nível (Jessica: "qualidade e economizar ao mesmo tempo"): só a redação da peça vai para o GPT-6 Sol (US$ 2/10 por milhão de tokens, ≈ US$ 0,14 por peça); todo o resto no GPT-6 Luna (US$ 0,10/0,50, mais barato que o GPT-5.6 Luna). Terra e Astra descartados (Terra 4–5× o Luna sem ganho claro na peça; Astra 5× o Sol). Cada nível tem lista de reserva (`openaiModelos.ts`): modelo recusado pela API cai no GPT-5.6 e não é tentado de novo até reiniciar; os nomes podem ser trocados por `OPENAI_MODEL`, `OPENAI_MODEL_REDACAO` e `OPENAI_MODEL_SMART` |
| 31/10/2026 | Claude | Dano moral padrão de R$ 10.000,00 (Jessica: "para todas as peças desse mesmo perfil") nas ações de descontos de banco no benefício do INSS: empréstimo consignado e cartão consignado (RMC/RCC). Fica numa regra só (`danoMoralPadrao`, `pecaCalculos.ts`), usada pela peça e pelas planilhas de cada banco na leitura; entra no valor da causa e na conferência dos valores. Outras teses continuam com [valor do dano moral]. Para mudar o valor: `DANO_MORAL_PADRAO` |
| 13/11/2026 | Claude | Contratação por ato (Jessica: "só sai contrato para o Ato + Procuração"): minuta própria e curta em vez de adaptar a de cada área, porque o objeto, o preço e o risco são outros (ato fechado, valor fixo, sem êxito). Liga sozinha só quando a proposta tem apenas "Diligência / atos isolados" (qualquer êxito, fixo ou parcelamento = minuta completa); a escolha feita no contrato vale por cima da proposta. Sem declaração de hipossuficiência; procuração ad judicia et extra mantida (a equipe edita se quiser limitar ao ato) |
| 13/11/2026 | Claude | Contrato por ato refeito sobre o contrato geral (Jessica: "faça baseado no meu contrato geral, as cláusulas que der para usar"). A 1ª versão tinha cláusulas escritas pela IA (ato não realizado, deslocamento fora da Grande Vitória), que saíram. Agora as cláusulas comuns são as mesmas constantes do contrato geral (`CL_*`), sem cópia: a prova é o teste que compara cláusula por cláusula e o contrato geral, que saiu idêntico byte a byte. Ficou fora só a vedação a acordos desassistidos, porque o parágrafo dela cobra o êxito |
| 13/11/2026 | Claude | Fechamento de parceria com RPV: a receita do escritório é o honorário inteiro e o repasse é só a parte da parceria (mesmo modelo do botão "Êxito"); o dinheiro da cliente, que só passa pela conta da Dra. a caminho da parceira, fica registrado em `parceria_fechamentos` e não vira receita nem repasse, para não inflar o faturamento nem as saídas. Recibo e vídeo vão para o Drive do caso (o vídeo em fluxo, até 500 MB, com exceção só nesse endereço no nginx) e não para o banco, porque o banco vai inteiro no backup diário. "Finalizado" = `cases.status = encerrado`, não a etapa "Concluído" da esteira (que significa peça protocolada) |
| 17/11/2026 | Claude | Cobrança ao cliente nunca automática: o escritório recebe os vencimentos no WhatsApp e a cobrança vira rascunho em "Mensagens para aprovar" (mesma fila dos agentes), recalculado todo dia enquanto pendente, para sair com os juros do dia da aprovação. Encargos pela cláusula dos contratos (multa 2% + juros 1% a.m. pro rata die), não pela configuração do portal (5% + 2%), porque a cobrança cita o contrato; IPCA fica para depois |
| 17/11/2026 | Claude | Encargos lidos do contrato de CADA cliente ("sempre calcule de acordo com cada contrato do cliente"), não de uma regra fixa nem de Configurações: texto da cláusula de atraso → multa, juros e IPCA. Sem cláusula = sem encargo (com alerta), em vez de aplicar um padrão que o contrato não prevê. IPCA pro rata die pela série 433 do BCB, lido da mesma tabela `indices_economicos` do Calculista (uma fonte só); mês sem índice usa o último publicado; deflação não reduz o valor; multa e juros sobre o valor corrigido |
| 17/11/2026 | Claude | Design system 3.0 desfeito por inteiro a pedido da Jessica: limitou a largura das telas e mudou as divisões, deixando o sistema inconsistente ("estava melhor antes, estava tudo mais organizado"). Voltou ao visual de 9a1b801 por git revert, sem manter partes. Ela aceitaria um ajuste leve que não mude o uso; mudança visual ampla só com prévia de cada tela real e aprovação antes de publicar |
| 19/11/2026 | Claude | Painel da TV (`/tv`) como página à parte do CRM, e não como mais uma tela do `app.js`: navegador de TV é antigo e lento, o controle remoto só tem setas e OK, e a tela não pode ter menus, cliques ou risco de alterar dado. Usa o mesmo login (sem criar um "usuário da TV" nem link com chave na URL, que vazaria). WhatsApp em **modo discreto por padrão** (primeiro nome + inicial, sem o texto; telefone nunca sai do servidor), porque a TV fica à vista de clientes (LGPD); o modo completo desliga sozinho em 2 minutos. Rota própria `/api/tv/whatsapp` em vez de reaproveitar `/api/whatsapp-instance/chats`, que manda telefones e mensagens inteiras. |
| 19/11/2026 | Claude | TV **sem login** ("não quero precisar fazer o login"), revendo a decisão acima de usar só o login. A Jessica escolheu entre duas opções: **código na TV** (escolhido) ou link secreto. O código é como em TV de streaming: a TV mostra 6 números/QR, alguém logado libera pelo celular e a TV guarda uma chave só dela (no banco, só o hash). Descartado o link secreto, porque quem copiar o link vê o painel, e o link curto público (is.gd/tvleticia) é fácil de adivinhar. A chave da TV só faz GET em `/api/tv` (as leituras do escritório e do Hoje são repassadas ali, nunca as ações), herda o acesso de quem liberou (desativou = TV para) e pode ser desligada em `/tv/liberar`. O pedido de código é público e limitado a 30 por 10 minutos. |
| 19/11/2026 | Claude | Dr. Vítor: **um raio-x diário consolidado** em vez de mais avisos soltos. O sino já recebia um aviso por processo (fase divergente a cada 14 dias, parado por marco), e a Dra. via "divergentes: 54" sem saber quais. Agora cada pendência tem gravidade, o que fazer e um colega responsável; o sino só recebe o que é grave e novo (ou o resumo de segunda) e o resto fica na ficha do Vítor e no briefing. O repasse a colegas usa o mecanismo que já existia (ação registrada → conversa no mural), sem criar tarefa nem prazo sozinho (regra: monitoramento não cria trabalho sem a Dra.). As rotinas antigas ficaram, para não mexer em avisos que a Dra. já conhece. |
| 23/11/2026 | Claude | DataJud com freio único e pausa, em vez de só repetir: o 429 é sobrecarga do Elasticsearch do CNJ (fila cheia), repetir só piorava e o monitoramento de hora em hora consultava a carteira inteira (rodadas de 1h43 sobrepostas). Lote de 25 por rodada, dos mais antigos, cobre os 136 processos em ~6h, o que basta porque intimações e publicações chegam antes pelo MNI e pelo DJEN; o clique manual tem prioridade porque é a equipe pedindo agora. Busca por OAB no DataJud ficou fora do freio (a descoberta automática usa o DJEN) |
| 25/11/2026 | Claude | Ponte do Obsidian (programa no computador, chave própria, um dono por pasta) no lugar do seletor de pasta |
| 29/11/2026 | Claude | Programa para Windows com **Electron** (e não Tauri, nem só o app do navegador): a ponte do TJES e a do Obsidian já são Node e entram sem reescrever (`rodarPonte` reaproveitado); o Ravena já usa Electron. O app pelo navegador (PWA) continua valendo, mas não consegue rodar a ponte nem acessar pastas. O programa abre o CRM do servidor (não guarda dados localmente): funcionar sem internet foi descartado por enquanto pelo risco de conflito de dados |
| 29/11/2026 | Claude | Assistente de voz **sem IA no caminho normal**: o navegador ouve e fala (Web Speech, grátis) e um interpretador próprio do CRM (palavras-chave + datas + busca tolerante de clientes) entende a pergunta e responde do banco. A OpenAI só classifica o que o interpretador não entendeu, recebendo apenas o texto da pergunta (nada do banco). Motivo: pedido de economia ("usar o menos possível a chave da OpenAI") e as respostas já estão no banco. Animação em WebGPU com reserva em Canvas 2D; WASM não foi usado porque não havia cálculo pesado no navegador que precisasse dele (reconhecimento de voz local com Whisper em WASM pesaria ~75 MB por aparelho) |
| 29/11/2026 | Claude | Assistente de voz: **orbe da ElevenLabs (MIT) no lugar das partículas próprias**. As partículas (mesmo em três estilos) foram reprovadas pela Jessica ("amador", "pontilhado"), que pediu "algo que já existe". O shader do orbe foi adaptado para WebGL2 puro, porque o CRM não usa React nem three.js e uma biblioteca inteira só para isso pesaria. A textura de ruído é gerada no navegador, para não depender do servidor da ElevenLabs |
| 29/11/2026 | Claude | Assistente de voz: **a IA entende toda pergunta**, e o interpretador próprio fica só de reserva. Ele errava muito com fala solta ("o entendimento está péssimo"). O GPT Luna com ferramentas só de leitura custa cerca de R$ 1 a cada mil perguntas. Detalhe técnico: no chat da OpenAI, ferramentas só funcionam com `reasoning_effort: 'none'` nesses modelos (o padrão é recusado) |
| 29/11/2026 | Claude | Palavra de ativação "Ravena" com **Vosk no navegador**, e não openWakeWord nem Porcupine. Os modelos prontos do openWakeWord têm licença não comercial (o CRM pode virar SaaS), e um modelo próprio exigiria treinar com dados sintéticos. O Porcupine pede chave e licença paga. O Vosk em português (Apache 2.0) reconhece a palavra sem treino e sem mandar áudio para fora. Só o resultado final com confiança ≥ 0,85 dispara: o parcial deu falso positivo com fala de TV no teste |
| 30/11/2026 | Claude | **Claude com ligação completa ao CRM** (Jessica: "quero produzir dentro do Claude e que ele vá para o CRM [...] todas as autorizações"). A chave `crm_` passou a valer na API inteira, com as permissões da pessoa, em vez de criar uma rota nova para cada ação: tudo que a tela faz, o Claude faz. Decisões dela: mensagem a cliente o Claude **envia depois do sim na conversa** (exceção à regra de 19/10, só para o Claude e só com confirmação explícita); excluir e financeiro **perguntam antes**. A trava fica no servidor, não nas instruções: rotas sensíveis devolvem 428 sem o cabeçalho `X-Claude-Confirmado`, e o envio de WhatsApp/e-mail confere a marca do pedido (AsyncLocalStorage) no ponto de envio (`uazapiClient`, `EmailService`), porque são 28 serviços que enviam e uma lista de rotas deixaria algum escapar. A marca vale até 2 min depois da resposta, para uma rotina iniciada no pedido não herdá-la para sempre. Login, segurança e as próprias chaves ficam fora do alcance do Claude. |
| 30/11/2026 | Claude | **Conector do Claude por login, mantendo a extensão.** A ligação com o Claude não usa WebAssembly nem WebGPU (isso só roda processamento no computador); quem liga é o MCP remoto com OAuth. Protocolo MCP escrito à mão (JSON-RPC, sem sessão, resposta em JSON) e OAuth próprio, em vez do SDK: o app é CommonJS/Express 4 e o SDK é ESM/Express 5, e o código fica pequeno e testável. As ferramentas e o manual são os mesmos arquivos da extensão (`extensao-claude/server`), e o `/mcp` chama a própria API com o token da pessoa (127.0.0.1), para a trava nunca divergir. Registro dinâmico aberto, mas só com retorno do Claude ou do computador, para ninguém montar um "Autorizar" que mande o código a outro site. A extensão continua para quem envia arquivos do computador; o conector não guarda HTML (rodaria no endereço do CRM) |
| 30/11/2026 | Claude | **OKRs: medir "prazos vencidos sem baixa" em vez de "% de prazos cumpridos"** (Jessica: "vamos fazer"). Nos dados de produção quase nenhum prazo recebia baixa (21 de 22 pendentes, 8 já vencidos), então a porcentagem de cumpridos mediria o hábito de dar baixa, não o cumprimento. A contagem de vencidos sem baixa é verdadeira e dá para agir; a porcentagem pode entrar quando a baixa virar rotina. A Jessica pediu baixa em lote nos 8 vencidos para começar do zero; foram marcados com a anotação "sem conferência no tribunal", e não apagados. **WhatsApp: % respondidos em até 30 min, e não a mediana:** em produção a mediana dava 2 a 3 min mesmo contando só o início de cada atendimento (conversas em andamento respondem rápido), e escondia os demorados (1 em cada 10 passava de 2h e 17 ficaram sem resposta). A porcentagem no prazo mostra esses casos. Atendimento novo = depois de 4h sem conversa. As metas padrão (3 meses, 10%, 25%, 0, 15 dias, 0, 90%, 30%) são ponto de partida; a Dra. ajusta por trimestre na tela. |
| 10/12/2026 | Claude | **Resumo do dia: vitórias do Leitor de decisões, só dos últimos 7 dias, uma vez por pessoa.** As vitórias vêm de `decisao_leituras` (a IA já leu cada sentença/acórdão), sem nova leitura. A janela de 7 dias evita estrear mostrando as 17 decisões favoráveis antigas. "Visto" fica no servidor (`decisao_vitorias_vistas`), para a Dra. não ver de novo em outro aparelho; "já abriu hoje" fica no aparelho (localStorage), porque é só conveniência. Parabéns só para advogado e admin (Jessica: "só as duas"); parcial entra mostrando só o que ganhamos. Visual de papel de sentença com carimbo, escolhido com a Jessica pela prévia (a primeira versão, com faixa escura e troféu, "estava com muita cara de IA"). |
| 11/12/2026 | Claude | **Programa para Windows: atualização automática pelo próprio servidor do CRM, e instalação só do usuário** (Jessica: "não pode ser instalado ou reinstalado a cada atualização"). `electron-updater` com fonte genérica em `/programa-windows/` no CRM, e não GitHub Releases: o repositório é privado (o programa precisaria de token) e a VPS já é o servidor que o programa usa. Instalação por usuário, e não para todos: com a instalação para todos, cada atualização pede administrador no Windows, que é justamente o que se quer evitar. Reinício só com a janela escondida (madrugada ou depois de 24 h esperando), para nunca fechar o CRM no meio do trabalho; a ponte do TJES fica parada só os segundos do reinício. Sem assinatura de código ainda: a atualização funciona, só o primeiro instalador mostra o aviso do Windows. |
| 11/12/2026 | Claude | **Peça bancária: só os descontos dos últimos 5 anos entram, mesmo com o contrato ativo** (Jessica: "tudo que passar só pode ser calculado dos últimos 5 anos"). Antes, a planilha seguia a leitura de que, com o desconto ainda ativo, tudo entrava (prazo contado do último desconto). A regra nova é a conservadora (cada desconto prescreve em 5 anos, art. 27 do CDC): pede menos, mas tira do banco a defesa de prescrição. São 60 meses contando o mês do cálculo. A análise dos contratos (refinanciamento em cadeia, pedidos, alertas) é feita em código, sem IA, a partir da leitura já feita: sem custo novo e igual para o conector, a extensão e o redator do CRM. O salário mínimo do teto do Juizado fica numa tabela no código (e não na série do Bacen) para não mexer na tabela de índices; ano sem valor usa o último e avisa. |
| 11/12/2026 | Claude | **Peça bancária sem pedido subsidiário e sem revisão de juros** (Dra. Letícia: os pedidos são só gratuidade, tutela, citação, inversão do ônus, declaração de inexistência, restituição em dobro, dano moral e custas/honorários em caso de recurso). Pedido subsidiário (revisão, compensação, "ainda que se considerasse…") admite que o contrato pode valer e enfraquece a tese de inexistência. Por isso o "pago a mais" dos juros saiu do valor da causa: a taxa acima da média fica só como argumento de prática abusiva. As regras do Claude (`regrasAcaoBancaria.js`), que mandavam incluir subsidiários, foram corrigidas. |
| 12/12/2026 | Claude | **Extrato do banco só confere, não soma** (auditoria do financeiro). O CRM é a fonte da verdade de cada dinheiro: recebimento no módulo de origem, conta em Contas a Pagar. Do extrato do Nubank só conta o que não existe em outro lugar (gasto do dia a dia, estorno); reserva RDB, crédito de cliente, fatura de cartão e repasse ao cliente ficam só para conferência. Parceria segue com o valor cheio na Visão geral, com o repasse como saída (contábil), e só a parte do escritório no A Receber (pedido de 07/10): o saldo é o mesmo. Fluxo de caixa abre em "Só o escritório", com pessoal e tudo junto à escolha. |
| 17/12/2026 | Claude | **Tempo trabalhado contado pelo uso, sem cronômetro** (decisão da Jessica: automático com ajuste). O minuto vem de gravação, chamada do Claude ou sinal da tela, que só é mandado com interação real. Pausas de até 10 min contam. Por quê: advogado esquece cronômetro, e consulta em segundo plano (sino, alertas) contaria aba esquecida. O registro é feito depois da resposta e no máximo uma vez por minuto, para não deixar o CRM mais lento. Cada pessoa vê o seu e a administração vê todos. |
| 17/12/2026 | Claude | **Réplica e recursos pelo Claude com dossiê preparado sem IA, e defesas do réu reconhecidas por regra.** O Estagiário IA continua gerando minutas curtas com a OpenAI. Para o Claude, o CRM junta o ato, o prazo, o tipo de peça, o documento a responder, os modelos e as regras, e reconhece as defesas por expressões, sem custo. A contestação do banco não fica no CRM, vem do PJe: o Claude lê o PDF uma vez e manda o texto. As 13 respostas de base são **sugeridas** até a Dra. aprovar, e cada citação passa pelo `crm_conferir_citacoes`. |
| 17/12/2026 | Claude | **Impostos da reforma calculados na hora, sem coluna nova nas tabelas financeiras.** A lista vem do A Receber (todas as áreas de recebimento), e só a correção manual fica gravada (`fiscal_classificacao`): área nova entra sozinha e não há segunda verdade para divergir. Qual CNPJ recebe segue a regra "no CPF dela → pessoa física" (dativo, sucumbência, RPV/alvará) e "contratado depois da abertura → sociedade". A sucumbência fica "à parte" porque a LC 214 não a trata expressamente (tese da OAB: não incide). Alíquotas de 2026–2028 ficam no código (Res. Senado 61/2026); de 2029 em diante são estimadas e trocadas pelo administrador. |
| 21/12/2026 | Claude | **Ficha errada é inativada, não apagada; cliente sugerido só por fonte segura.** As 15 fichas órfãs do DJEN (empresas, INSS, "SIGILO") ficaram `inativo` com observação, decisão da Jessica, porque dá para desfazer. No quadro de processos do e-mail, o cliente só é sugerido pela demanda dativa com o mesmo número; a pessoa do e-mail não, porque em 18/12/2026 o pré-cadastro por e-mail ligou a parte contrária. Processo com segredo total fica sem cliente até a Dra. indicar. |
| 22/12/2026 | Claude | **Assistente ligada, com resposta só de fonte oficial guardada em cofre** (Jessica: responder dúvidas básicas "com base no conhecimento gerado pela internet", guardar "num cofre com um índice"). É a exceção à ordem de 19/10 (nada sem consentimento), dada por ela ao pedir para ligar. A pesquisa aceita só gov.br, jus.br e leg.br, porque blog erra e a responsabilidade é da Dra. A pergunta é guardada em termos gerais (LGPD). Resposta não conferida pode sair, porque explica a regra e não o caso; a Dra. pode bloquear. Ela não entra em conversa que a equipe já atende, para não falar com contato antigo ou pessoal. |
| 22/12/2026 | Claude | **Assinaturas: painel na Satelis Central, licença consultada pela cópia, Dra. em "modo casa".** O painel de planos, preços e escritórios fica na Satelis Central (o software é da Satelis; ela já tem login com código de 6 dígitos e histórico), não dentro do CRM. Cada escritório tem a sua cópia (decisão de 28/11), que pergunta à Central se está liberada. Sem as variáveis de licença, o CRM não muda nada: é o caso da Dra. Cada escritório usa a própria chave de IA (decisão da Jessica), e o limite de chamadas por plano protege a conta dele. Falta de pagamento deixa o CRM só para consulta, nunca apaga nem esconde dado (LGPD, e o escritório precisa ver os prazos). Central fora do ar não trava ninguém por 7 dias. |

---
◀ [Ferramentas e acessos](16-ferramentas-acessos.md) · [Visão geral](00-visao-geral.md) · Próximo: [Pesquisa de Leis](18-pesquisa-de-leis.md) ▶
