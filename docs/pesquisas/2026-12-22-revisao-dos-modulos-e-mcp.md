# Revisão do CRM, módulo por módulo

Feita em 22/12/2026 com as contagens reais do sistema, sem abrir conteúdo de clientes, e uma pesquisa de sistemas parecidos. A conclusão principal: o CRM já tem mais recursos do que a equipe usa. O maior ganho agora é religar o que parou e esvaziar as filas. Tela nova vem depois.

## Precisa de você primeiro

- **Os e-mails dos tribunais não entram desde 06/11.** O Google cancelou a autorização. As publicações continuam chegando pelo Diário (a última do TRT17 é de 17/12) e pelo TJES, mas a segunda via de segurança está desligada. Para voltar: Configurações → Monitoramento por e-mail → Reconectar.
- **A Agenda Google não sincroniza desde 24/11.** Vale para as duas contas. O que foi marcado de um lado pode não estar no outro. Para voltar: Agenda → Reconectar Google, em cada conta.
- **96 prazos detectados esperam confirmação, todos sem data.** Só 5 são dos últimos 15 dias; o mais antigo é de 05/10. Alguém precisa conferir se algum ainda corre.

**Por que o Google cai sempre:** a autorização termina 7 dias depois de cada reconexão. Aconteceu em 20/11, 24/11 e 15/12, e a conexão da parceria, refeita em 21/12, deve cair em 28/12. É o comportamento do Google para aplicativo em modo de teste. Antes de reconectar, entre em console.cloud.google.com, no projeto do CRM, abra a tela de consentimento OAuth (“Público-alvo”) e clique em “Publicar aplicativo”. O Google pode mostrar um aviso de aplicativo não verificado ao entrar.

## Como está cada módulo

| Módulo | O que os números mostram | O que melhorar | Valor |
|---|---|---|---|
| Prazos e tarefas | 125 das 134 tarefas pendentes estão vencidas, 94 há mais de 30 dias. | Tela de faxina: concluir, remarcar ou cancelar várias de uma vez. Uma lista toda vermelha esconde o que é urgente. | Alto |
| Andamentos | 326 alertas abertos e 10 resolvidos. | Fechar sozinho o alerta sem ação e deixar aberto só o que pede decisão. | Alto |
| Clientes | 125 dos 163 clientes ativos estão sem telefone. Só 20 clientes têm conversa ligada à ficha. | Sugerir o telefone a partir das conversas do WhatsApp e dos documentos, para confirmar com um clique. Sem telefone não há aviso, cobrança nem portal. | Alto |
| WhatsApp | Espelho no ar desde hoje. 79 sugestões da Lívia paradas. Etiquetas e notas internas nunca usadas. | Descartar sugestões antigas, respostas prontas por assunto e tempo médio de resposta. | Alto |
| Comercial | 28 contatos no total. O gasto com anúncios nunca foi preenchido. | Lançar o gasto por canal. Sem ele, não dá para saber quanto custa cada cliente que chega. | Alto |
| Peças e documentos | 1.268 documentos e 178 modelos. Preparar protocolo é a ferramenta do Claude mais usada. | A Dra. aprovar as 13 respostas às defesas dos bancos, para a réplica sair pronta. | Alto |
| Portal do cliente | 5 clientes com acesso e nenhuma mensagem trocada. | Mandar o link quando o contrato é assinado e mostrar a fase do processo em linguagem simples. | Médio |
| Financeiro | Extrato e faturas de 2026 lançados. 3 parcelas atrasadas. | Previsão de caixa dos próximos 90 dias e boleto ou Pix com baixa automática. | Médio |
| Dativo | 42 demandas e 7 pagamentos registrados. | Lista do que já pode ser cobrado do Estado, com o tempo de espera de cada um. | Médio |
| Agenda | 783 compromissos; Google parado. | Mostrar na própria agenda, em destaque, que a sincronização parou e desde quando. | Médio |
| Processos | 222 processos. TJES em dia; os outros tribunais entram em fila de poucos por rodada. | Dar prioridade a quem tem prazo ou audiência perto. | Médio |
| Contratos e assinatura | 4 pedidos de assinatura, 3 assinados. | Mandar contrato e procuração juntos, com lembrete para quem não assinou. | Médio |
| Cópia de segurança | Diária e funcionando. | Acentos de alguns campos técnicos saem trocados na cópia. Dá para recuperar, mas o certo é trocar o programa da cópia, com teste de restauração. | Médio |
| Espaço | As mídias do WhatsApp ocupam 811 MB do banco. | Guardar as mídias fora do banco. Deixa a cópia mais rápida. O disco está em 55%, então não há pressa. | Baixo |

## O que os outros sistemas oferecem

Boa parte destas informações vem de comparativos e notícias dos próprios fornecedores. Não testei os sistemas.

- **Andamento traduzido para o cliente.** O Astrea divulga IA que passa o andamento para linguagem simples, com portal e aplicativo ([comparativo](https://nextcasebr.com/blog/melhores-softwares-juridicos-2026)). Nós já lemos e resumimos os andamentos; falta levar o resumo ao cliente, com a sua aprovação.
- **Atendente que faz a triagem fora do horário.** O Clio lançou uma que responde, colhe os dados que o escritório definiu e conduz o interessado ([Clio](https://www.clio.com/about/press/clio-unveils-legal-ai-product-launches/)). A nossa está pronta e desligada.
- **Conexão com o Claude.** O Clio já tem conector oficial ([diretório](https://claude.com/connectors/clio)) e o MyCase anunciou o dele em setembro ([LawNext](https://lawnext.com/2026/09/at-its-user-conference-in-las-vegas-8am-announces-mcp-integration-and-new-ai-tools-for-mycase-plus-new-law-firm-funding-program-through-lawpay.html)). O nosso já redige com o dossiê do caso e prepara o protocolo.
- **Domicílio Judicial Eletrônico.** Sistemas brasileiros passaram a reunir essas comunicações num painel ([Folha Vitória](https://www.folhavitoria.com.br/geral/publicacoes-online-e-promad-expandem-servicos-para-apoiar-profissionais-juridico/)). Serve mais a clientes empresa; para o escritório, interessa quando sair o CNPJ da sociedade.

## O que eu desenvolveria, nesta ordem

- **Faxina das filas** (prazos, tarefas, alertas e sugestões), numa tela só, para decidir em lote. Esforço pequeno.
- **Telefones sugeridos** a partir das conversas e documentos. Esforço pequeno, e destrava avisos, cobrança e portal.
- **Aviso forte quando o Google cair:** faixa visível em todas as telas, com o que parou e o botão para voltar. Esforço pequeno.
- **Aviso de andamento em linguagem simples:** o CRM escreve, a equipe aprova e o cliente recebe no WhatsApp. Esforço médio.
- **Triagem completa da Lívia:** colhe os dados do caso, cria o contato no Comercial e oferece horário na agenda. Esforço médio, depois de algumas semanas acompanhando as respostas dela.
- **Custo por cliente e por canal,** juntando gasto, origem e contrato. Esforço pequeno.
- **Previsão de caixa de 90 dias** com parcelas, dativos, RPV e contas fixas. Esforço médio.
- **Cobrança com Pix e baixa automática.** Esforço médio; depende de escolher o serviço de pagamento.

## O que falta para usar o CRM pelo Claude Code

A conexão já funciona e tem 25 ferramentas, fortes em peças e protocolo. Desde que a medição começou, em 17/12, só 8 foram usadas. O resto do CRM só é alcançado por uma ferramenta genérica, que obriga o Claude a procurar o caminho toda vez. Faltam:

| Ferramenta | Para quê | Situação |
|---|---|---|
| Ficha do cliente | Processos, movimentações, conversa, avisos e pagamentos numa chamada. | Dados prontos desde hoje; falta expor. |
| Conversa do WhatsApp | Ler a conversa e deixar um rascunho para aprovação, sem enviar. | Dados prontos; falta expor. |
| Fila de prazos | Listar os detectados, confirmar com data ou descartar. | Dados prontos; falta expor. |
| Tarefas em lote | Criar, concluir e remarcar várias. | Hoje só uma a uma. |
| Resumo financeiro | Entrou, saiu, a receber e atrasados. Só leitura; gravar continua pedindo o seu sim. | Dados prontos; falta expor. |
| Comercial e dativo | Contatos por etapa e canal; demandas a cobrar. | Dados prontos; falta expor. |
| Saúde do sistema | Dizer o que está falhando, como o Google parado. | Dados prontos; falta expor. |
| Atalhos no menu | “Ver intimações de hoje”, “Fazer réplica”, “Preparar audiência”, sem decorar nomes. | A fazer. Deve aumentar o uso. |
| Petição em processo que já existe | Registrar o protocolo e baixar o prazo certo. | Em andamento em outra conversa. |
| Jurisprudência do TJES e do TRT17 | Achar decisão com link oficial. | A fazer; é a maior. |

Para ligar no Claude Code: `claude mcp add --transport http --scope user crm-juridico https://crm.advogadaleticiabarros.com.br/mcp` e depois `/mcp` para entrar.
