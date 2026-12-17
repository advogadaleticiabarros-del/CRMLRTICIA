# Pesquisa: o que falta no MCP do CRM para ser um MCP jurídico completo (17/12/2026)

## Pedido
Jessica: "pesquise em todos os lugares possíveis o que mais precisamos ter nesse MCP, considerando que é jurídico, para produção de peças, protocolos, resposta a contestações, contestações etc. Tudo conectado ao CRM da Dra. Letícia."

## Onde se pesquisou
- **No projeto:** as 13 ferramentas do MCP (`extensao-claude/server/ferramentas.js`), a trava (`src/services/acessoClaude.ts`), o dossiê (`src/services/pecaDossie.ts`), as rotas e serviços que já existem no CRM, o `ESTADO.md` e a memória do projeto (desenho do MCP para os advogados, 28/11).
- **No mercado:**
  - Claude for Legal, da Anthropic: plugin de contencioso, feito para os EUA.
  - jus-mcp: cerca de 270 ferramentas brasileiras, entre DJEN, DataJud, cálculos e certidões.
  - advogado-br: verificação de citação sobre a base ctresb/leis, a mesma do nosso acervo de leis.
  - TecJustiça: skills e MCP do PDPJ do CNJ.
  - Jus IA e comparativos de IA jurídica no Brasil.

## Diagnóstico
O MCP de hoje é excelente para **uma peça só: a petição inicial bancária**, que vai do dossiê ao kit e do kit ao protocolo. Ficaram de fora:
1. **Todo o resto do processo:** réplica, recurso, contrarrazões, embargos, manifestações e cumprimento de sentença.
2. **O que o CRM já tem e o Claude só alcança pelo `crm_chamar` genérico.** Sem ferramenta própria e sem instrução, o Claude não sabe que pode usar:
   - acervo de leis (`/api/leis`: buscar, conferir citações, fundamentos);
   - Cérebro, a biblioteca do escritório (`/api/cerebro/perguntar`);
   - modelos de peça (`/api/peca-modelos`);
   - intimações e andamentos (DJEN, MNI);
   - contador de prazos com feriados (`DeadlineCounterService`);
   - lições da Dra. (`peca_licoes`);
   - briefing de audiência.
3. **Jurisprudência:** o acervo tem lei e súmula, mas não tem acórdãos do TJES, das Turmas Recursais, do TRT17 nem do TRF2. Isso já estava pendente no ESTADO.

## O que propomos, por prioridade

### Fase 1: dar ao Claude o que o CRM já tem (ferramentas novas em cima de rotas prontas, baixo risco)
| Ferramenta nova | Usa | Para quê |
|---|---|---|
| `crm_conferir_citacoes` | `POST /api/leis/conferir` | Antes de gravar qualquer versão final, confere cada artigo, súmula e tema da peça. Mostra o que não existe ou foi revogado. Vira **passo obrigatório** dentro do `crm_preparar_protocolo`. |
| `crm_pesquisar_lei` | `/api/leis/buscar`, `/dispositivo`, `/fundamentos` | Texto oficial do artigo, citação formatada e fundamentos por área. Evita lei inventada. |
| `crm_perguntar_cerebro` | `/api/cerebro/perguntar` | Teses, modelos e decisões do escritório (cofre Obsidian) sobre o assunto. |
| `crm_modelos_de_peca` | `/api/peca-modelos` | Catálogo de modelos de **qualquer** tipo de peça (réplica, recurso, contrarrazões etc.). |
| `crm_intimacoes` | Caixa de entrada de Andamentos, DJEN e MNI | O que chegou, o teor e o prazo de cada processo. É o ponto de partida de toda peça intermediária. |
| `crm_calcular_prazo` | `DeadlineCounterService` | Prazo em dias úteis com feriados e suspensões, e regra própria do Juizado, do trabalho e do penal. A IA lê o ato e a conta sai do CRM. |
| `crm_registrar_licao` | `peca_licoes` | Quando a Dra. corrige a peça na conversa, a correção vira lição pendente para ela aprovar. É a regra de que os agentes aprendem com o trabalho manual. |
| `crm_agenda` | agenda e briefing de audiência | Próximas audiências e o roteiro de cada uma (fatos, provas, perguntas, proposta de acordo). |

### Fase 2: as peças do meio do processo (o núcleo do pedido)
Mesma ideia da inicial: **o CRM prepara um dossiê e o Claude só redige.**

1. **Réplica (resposta à contestação):** `crm_dossie_da_replica`.
   - A extensão envia a contestação, e o CRM extrai preliminares, prejudiciais (prescrição, decadência, incompetência do Juizado), fatos impugnados, documentos juntados pelo banco e pedidos.
   - Monta um quadro com três colunas: alegação do réu, nossa resposta, prova.
   - Usa uma **biblioteca de defesas repetidas por banco** com a resposta aprovada pela Dra. Exemplos: biometria facial, crédito na conta do benefício, Tema 1061, contrato juntado em PDF sem certificado, "cliente usou o dinheiro". Os bancos repetem a mesma contestação; cada réplica aprovada alimenta a biblioteca.
   - Confere os documentos do banco contra a análise dos contratos que já existe: datas impossíveis, biometria repetida, campos do dossiê de contratação em branco.
   - Tem regras do escritório próprias, do mesmo jeito que `crm_regras_acao_bancaria`.
2. **Recursos e contrarrazões:** `crm_dossie_do_recurso`.
   - Pega a sentença ou o acórdão pela intimação e separa o dispositivo, o que perdemos, o que ganhamos e o valor.
   - Indica o recurso cabível e o prazo: recurso inominado (10 dias, com preparo no Juizado), embargos de declaração (5 dias), apelação, agravo, recurso ordinário e agravo de instrumento trabalhista, contrarrazões.
   - Avisa sobre o preparo e a gratuidade.
   - Há prazos assim correndo hoje no TRT17 (ver ESTADO de 12/12).
3. **Contestação e defesa:** para os casos em que a Dra. defende, como trabalhista do lado do reclamado, família e dativo criminal (resposta à acusação, alegações finais). Mesmo desenho: a inicial da outra parte vira um quadro de impugnação.
4. **Manifestações simples:** ciência, juntada, especificação de provas, impugnação a laudo e manifestação sobre cálculo. Ficam como modelo curto e rápido.
5. **Cumprimento de sentença:** `crm_calculo_cumprimento`, que atualiza o valor da condenação com o motor de cálculos que já existe (`pecaCalculos`) e prepara a planilha.

### Fase 3: protocolo de qualquer peça, não só da inicial
- `crm_preparar_protocolo` passa a aceitar **petição no processo que já existe**: o número do processo, o tipo de documento no PJe e os anexos.
- Depois do print, `crm_registrar_protocolo` dá baixa **no prazo daquela intimação** e fecha a tarefa.
- Hoje o fluxo leva a ação para "Protocolado", o que só faz sentido para a inicial.

### Fase 4: jurisprudência própria
- O TJES tem consulta pública de jurisprudência em 1º e 2º grau, com filtros por órgão, relator e data. Usaremos a do TJES, com as Turmas Recursais e o TRT17.
- `crm_jurisprudencia` busca, guarda no Cérebro a decisão que a Dra. aprovar e sempre devolve o link oficial.
- Decisão sem link oficial não entra na peça.
- **Não recomendamos** usar MCPs de terceiros, como o jus-mcp, com dados de clientes. Os dados passariam por mais uma empresa, o que cria um problema de LGPD, e cada consulta é paga.
- Pesquisa pública, sem dado de cliente, pode ser avaliada caso a caso.

### Fase 5: facilidade para o advogado "acomodado"
- **Prompts do MCP**, que viram atalhos no menu do Claude Desktop: "Fazer réplica", "Ver intimações de hoje", "Recorrer da sentença", "Preparar audiência" e "Protocolar". O advogado escolhe no menu, sem saber o nome de nenhuma ferramenta.
- **Revisão antes da versão final:**
  - "advogado do banco": o Claude ataca a própria peça como o réu faria;
  - "juiz do Juizado": lê como o juiz;
  - os dois usam o dossiê, sem reler documentos.
  - A ideia vem do advogado-br e do Claude for Legal.
- **Cronologia do caso** a partir dos andamentos e documentos, para o advogado se situar em segundos.
- **Resumo para o cliente** em linguagem simples, sempre como rascunho em "Mensagens para aprovar". Nunca é enviado sozinho.

## Requisito: alta performance (Jessica, 17/12/2026: "quero de alta performance")
Vale para todas as fases. Alta performance aqui é a peça certa, no menor tempo, gastando a menor leitura possível do Claude.

1. **O CRM trabalha antes de o advogado pedir.**
   - Quando chega uma contestação, sentença ou acórdão pelo MNI ou pelo DJEN, o CRM já prepara o dossiê da réplica ou do recurso em segundo plano.
   - Quando o advogado abre o Claude, a resposta sai na hora, sem "preparando".
   - Hoje isso só acontece com a inicial, e só na primeira chamada.
2. **Uma chamada faz o trabalho inteiro.**
   - As ferramentas são compostas. Exemplo: `crm_dossie_da_replica` já traz o caso, a contestação analisada, as defesas conhecidas do banco, os modelos, os fundamentos conferidos e as lições da Dra.
   - O Claude não precisa encadear 6 chamadas.
   - Cada ida e volta custa segundos e leitura.
3. **Respostas enxutas.**
   - Cada ferramenta devolve só o que a peça usa, em campos curtos.
   - Trechos de documentos e listas longas saem só quando pedidos (`trechos = true`, paginação).
   - Mede-se o tamanho de cada resposta, com um teto por ferramenta.
4. **Ler uma vez só.**
   - Todo documento, seja contestação, sentença ou laudo, é lido e transcrito uma vez pelo CRM e guardado.
   - As instruções proíbem o Claude de reler o PDF que o CRM já leu, como já acontece na inicial.
5. **Código no lugar de IA quando der.**
   - Prazo, cálculo, conferência de citação, partes, valores e datas saem do banco e de regras fixas, que são rápidos, de graça e não erram.
   - A IA fica para ler e redigir. É a regra "nativo antes da OpenAI".
6. **Cache e respostas reaproveitadas.**
   - Dossiê, conferência de citações e pesquisa de lei ficam guardados até um documento do caso mudar.
   - Pedir de novo não refaz nada.
7. **Qualidade travada, sem depender da memória do Claude.**
   - Ao gravar a versão final, o CRM confere sozinho as citações, os valores contra os cálculos, os pedidos contra a lista fechada da Dra. e as seções proibidas.
   - Devolve só o que está errado. A peça não chega ao kit com erro conhecido.
8. **Medir.**
   - Cada chamada do Claude registra o tempo, o tamanho da resposta e o erro, se houver.
   - Um painel em Configurações → Claude mostra as ferramentas lentas ou pesadas, para corrigir pelo número e não pela impressão.
   - Meta inicial: consulta em menos de 1 s; dossiê pronto em menos de 2 s quando foi preparado antes.
9. **Atalhos no menu (prompts do MCP).**
   - O advogado escolhe "Fazer réplica" no menu e o Claude já sabe qual ferramenta chamar e em que ordem.
   - Ninguém perde tempo explicando o pedido.

## Correções pequenas encontradas
- A estrutura genérica do dossiê (`pecaDossie.ts:353`) lista "DAS PROVAS". Na ação bancária, a `REGRA_CONSUMO` manda tirar, então hoje funciona. Mas qualquer peça nova que use essa estrutura vai sair com a seção. Ajustar quando entrar a Fase 2.
- Regra 14 das regras bancárias (audiência tirada do print do protocolo) contra o monitoramento automático: continua pendente de decisão desde 11/12.

## Segurança: o que não muda
- Tudo passa pela mesma trava (`acessoClaude.ts`): excluir, financeiro e administração pedem o "sim"; mensagem a cliente só com confirmação.
- As ferramentas novas são de leitura ou de gravação de trabalho. Nenhuma envia nada ao tribunal sozinha. O MNI do CRM, de propósito, **não** tem `entregarManifestacaoProcessual` nem `consultarTeorComunicacao`, porque abrir o teor dá ciência e começa a contar o prazo. Isso continua assim, e o protocolo segue nas mãos da advogada, com o certificado.

## Próximo passo sugerido
Começar pela **Fase 1**, que só expõe o que já existe e é rápida, junto com a **réplica bancária** da Fase 2, que é a peça de maior volume depois da inicial.
Antes da réplica, a Dra. precisa mandar **3 a 5 contestações reais de bancos diferentes** e as réplicas que ela fez para elas. Com isso montamos a biblioteca de defesas e respostas.

## Fontes
- Anthropic, Claude for Legal: https://github.com/anthropics/claude-for-legal
- LawNext, lançamento de maio/2026: https://www.lawnext.com/2026/05/anthropic-goes-all-in-on-legal-releasing-more-than-20-connectors-and-12-practice-area-plugins-for-claude.html
- jus-mcp: https://github.com/mcp-dir/jus-mcp
- advogado-br: https://github.com/eduardommss/advogado-br
- TecJustiça, skills com MCP: https://tecjustica.substack.com/p/o-poder-esta-nas-skills-com-mcp-como
- juscraper, API pública de jurisprudência do TJES: https://jtrecenti.github.io/juscraper/notebooks/tjes.html
- Conjur, Jus IA em todos os planos do Jusbrasil: https://conjur.com.br/2026-abr-13/ferramenta-de-ia-passa-a-integrar-todos-os-planos-do-jusbrasil/
- Jusbrasil, quadro fato × defesa × prova para contestação: https://www.jusbrasil.com.br/artigos/prompt-para-contestacao-no-chatgpt-como-estruturar-a-defesa-com-ia-sem-inventar-jurisprudencia/7709500518

## Feito nesta tarefa
Só a pesquisa e este relatório. Nenhum código mudou. O pacote da extensão 0.3.1 foi gerado de novo nesta mesma conversa, com as mudanças de 11/12, e copiado para `Downloads\crm-juridico-0.3.1.mcpb`.
