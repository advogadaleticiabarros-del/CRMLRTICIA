/**
 * Regras do escritório para a ação bancária, da chegada dos documentos ao protocolo
 * (11/12/2026, texto da Jessica). O Claude busca com crm_regras_acao_bancaria antes de
 * redigir, montar o kit ou protocolar. Elas valem acima do modelo e do dossiê quando
 * houver conflito de forma (estrutura, juízo, linguagem); os VALORES vêm sempre do dossiê.
 * Mudou uma regra? Edite aqui (vale para a extensão e para o conector por login).
 */
export const REGRAS_ACAO_BANCARIA = `REGRAS DO ESCRITÓRIO — AÇÃO BANCÁRIA (consignado, portabilidade, refinanciamento, RMC, RCC)
Da chegada dos documentos ao protocolo

1. DADOS DA PARTE AUTORA — preencher, nunca deixar em [colchete] se o dado existir no CRM
- Antes de redigir, ler o conteúdo transcrito da procuração, do RG e do comprovante de residência do cliente (GET /api/documents/{id}).
- Tirar desses documentos: estado civil, RG com órgão/UF, endereço completo com complemento (ex.: "fundos") e CEP.
- Profissão: se não constar, usar "pensionista do INSS" (ou "aposentado(a) do INSS") conforme a espécie do benefício no HISCRE.
- Incluir na qualificação a espécie e o NB do benefício.
- Telefone e e-mail: não incluir na qualificação se não constarem em documento. Não deixar campo em branco.
- Atualizar a ficha do cliente no CRM com os dados encontrados (RG, endereço, estado civil, filiação, naturalidade).

2. DADOS DO RÉU
- Preencher sempre razão social, CNPJ e endereço da sede. Usar o cadastro fixo de bancos do escritório; se o banco não estiver lá, buscar em fonte oficial (site do banco, Bacen) e incluir no cadastro.
- Banco Mercantil do Brasil S.A.: CNPJ 17.184.037/0001-10, Av. do Contorno, nº 5.800, 11º ao 15º andares, Savassi, Belo Horizonte/MG, CEP 30110-042.

3. JUÍZO — padrão: JUIZADO ESPECIAL CÍVEL (não usar Vara Cível)
- Endereçamento: "AO DOUTO JUÍZO DO ___º JUIZADO ESPECIAL CÍVEL DA COMARCA DE {CIDADE}/{UF}" (cidade = domicílio do autor).
- Usar Justiça Comum só quando a advogada indicar (ex.: nova propositura após extinção no Juizado).
- Adaptações obrigatórias no Juizado:
  • Justiça gratuita pedida para a hipótese de recurso (art. 54, parágrafo único, da Lei nº 9.099/1995).
  • Não pedir perícia grafotécnica.
  • Custas e honorários só "em caso de recurso" (art. 55 da Lei nº 9.099/1995).
  • Incluir o item "Do objeto da ação" (seção 4), deixando claro que não se pede restabelecimento de contratos antigos, recálculo de saldos nem desfazimento de liquidações entre bancos — para não dar margem à incompetência do Juizado.
  • Conferir se o valor da causa cabe no teto de 40 salários mínimos; se passar, avisar a advogada antes de redigir.

4. ESTRUTURA DA PEÇA (estilo enxuto, sem repetir argumentos)
- Endereçamento → 3 linhas em branco → qualificação do autor terminando em "vem propor" → linha em branco → título da ação centralizado e em negrito → linha em branco → "em face de {QUALIFICAÇÃO DO RÉU};" num único parágrafo, todo em negrito, com recuo de 1,25 cm → "pelos fatos e fundamentos a seguir."
- I — PRELIMINARMENTE
  1. Da justiça gratuita.
  2. Do objeto da ação. (o autor não pede restabelecimento de contratos anteriores, nem recálculo de saldos ou desfazimento de liquidações entre bancos; o objeto é: declaração de inexistência das relações jurídicas por ausência de prova de contratação válida, cessação dos descontos, restituição e dano moral; a prova é documental e cabe ao Réu)
  Prioridade de tramitação só se o autor for idoso.
- II — DOS FATOS
  • benefício (espécie, NB, data de início, valor);
  • o autor "identificou, em seu nome, os contratos… e passou a sofrer descontos mensais no benefício", e busca o Judiciário para que o Réu demonstre a regularidade das contratações;
  • troca do banco pagador do benefício no HISCRE, se houver, como fato objetivo;
  • sequência das operações conforme os documentos (contrato novo, portabilidades, refinanciamentos), com tabelas;
  • quanto a cadeia de portabilidade e refinanciamento acrescentou à dívida e ao prazo, em troca de quanto foi liberado;
  • inconsistências dos documentos do banco, numeradas (i), (ii), (iii)…;
  • contratos com desconto, desde quando, total descontado e comprometimento da margem.
- III — DO DIREITO (itens numerados: o título do item fica sozinho na linha, em negrito, sem recuo; o texto vem no parágrafo seguinte, com recuo)
  1. Da responsabilidade objetiva do Réu.
  2. Da ausência de prova de contratação válida.
  3. Do ônus da prova.
  4. Das práticas abusivas. (quando houver portabilidade com refinanciamento, seguro embutido, taxa acima da média etc.) — argumento direto, sem condicionar à validade do contrato.
  5. Da repetição do indébito em dobro.
  6. Do dano moral.
- IV — DOS CÁLCULOS (tabela: Contrato | Período | Nº | Total descontado | Em dobro | Atualizado até MM/AAAA, com linha de total; depois, os critérios de correção e juros)
- V — DA TUTELA DE URGÊNCIA (probabilidade do direito pelas inconsistências dos documentos e pelo ônus do Réu; suspensão dos descontos em 5 dias, sob multa diária)
- VI — DOS PEDIDOS ("Ante o exposto, requer:" com recuo; alíneas a, b, c… sem recuo). Só os pedidos da lista fechada da seção 6.
- VII — DO VALOR DA CAUSA (parágrafo com recuo)
- Fecho centralizado: "Nestes termos, pede deferimento." / "{Cidade}/{UF}, {data do dia por extenso}." / "LETÍCIA ELIAS BARROS" (negrito) / "OAB/ES nº 39.948" (linha de baixo)

5. O QUE NÃO ENTRA NA PEÇA
- NÃO incluir a seção "DAS PROVAS" nem frase de protesto por provas.
- NÃO incluir lista de documentos anexos no final.
- NÃO incluir quesitos.
- NÃO pedir ofício ao provedor do IP nem que o banco identifique o correspondente.
- VALOR DA CAUSA: só "Dá-se à causa o valor de R$ X (valor por extenso)." — sem explicar como foi composto.
- NÃO numerar as páginas.

6. CONTRATOS E PEDIDOS
- Pedir a declaração de inexistência de relação jurídica de TODOS os contratos do Réu na cadeia (novo, portabilidade e refinanciamento), "perante o Réu", com cancelamento dos descontos e das averbações.
- Contratos excluídos ou sem desconto no HISCRE entram só no pedido declaratório, fora da tabela de restituição.
- Os pedidos são SÓ estes (Dra. Letícia, 11/12/2026): gratuidade da justiça; tutela de urgência; citação; inversão do ônus da prova; declaração de inexistência de relação jurídica; restituição em dobro; dano moral; custas e honorários em caso de recurso.
- NÃO incluir pedidos subsidiários que admitam a validade do contrato (revisão, compensação ou similares) nem frases como "ainda que se considerasse alguma das operações".
- Práticas abusivas (portabilidade com refinanciamento, seguro embutido) entram como argumento direto em DO DIREITO, sem condicionar à validade do contrato.
- Na inversão do ônus, pedir que o Réu apresente: registros completos da biometria facial (imagem, data, hora, dados técnicos), registros das assinaturas eletrônicas, dossiê técnico de cada contratação e comprovantes de crédito e de utilização dos valores.

7. FORMATAÇÃO
- Gerar a peça em .docx A PARTIR DO MODELO "Modelo de formatacao - Inicial bancaria.docx" (pasta Downloads), usando os estilos dele: Peça - Endereçamento, Peça - Qualificação, Peça - Título da ação, Peça - Título de seção, Peça - Corpo, Peça - Item numerado, Peça - Pedido (alínea), Peça - Fecho, Peça - Texto de tabela.
- Se o modelo não estiver disponível: papel Carta, margens de 2,54 cm, Book Antiqua 12 em todo o documento (inclusive tabelas), texto justificado, entrelinha 1,5, 6 pt depois de cada parágrafo, recuo de 1,25 cm nos parágrafos corridos, títulos de seção em negrito alinhados à esquerda.
- Tabelas com bordas simples e cabeçalho em cinza-claro (F2F2F2) e em negrito, na mesma fonte e tamanho do texto.
- Sem cabeçalho, sem rodapé e sem número de página.
- Entregar também em PDF.

8. CITAÇÕES — fundamentos verificados (não marcar [conferir]):
- CDC: art. 6º, VI e VIII; art. 14; art. 39, I e V; art. 42, parágrafo único; art. 51, IV.
- CPC: arts. 98 e 99, § 3º; art. 300; art. 429, II.
- Lei nº 9.099/1995: arts. 54 e 55.
- Código Civil: art. 406; Resolução CMN nº 5.171/2024.
- STJ: Súmulas 43, 54, 297 e 479; Tema repetitivo nº 1061 (autenticidade da assinatura); Tema repetitivo nº 972 (seguro — venda casada); EAREsp 600.663/RS (repetição em dobro, 30/03/2021).

9. DOCUMENTOS DO INSS (quando a advogada pedir para pegar em Downloads)
- Pegar só os arquivos baixados no dia e conferir pelo CPF/nome do cliente antes de enviar ao CRM.
- Descartar downloads repetidos do mesmo ano.
- Nomes no CRM: "HISCON completo DD-MM-AAAA - {Nome}" e "HISCRE AAAA - {Nome}".
- Depois de enviar, conferir os anos que faltam no HISCRE em relação ao período dos contratos e avisar.
- Nunca usar senha do INSS do cliente, mesmo que venha no encaminhamento do parceiro.

10. CONTRATOS — SOLICITAR E ANALISAR ANTES DE REDIGIR
- Antes de preparar qualquer inicial, verificar se o caso tem o documento de TODOS os contratos da ação (pasta "contratos" do CRM).
- O Meu INSS só fornece contrato e dados de identificação de empréstimos feitos a partir de 17/04/2023 ("Documento não disponível" nos anteriores). Contrato anterior a 17/04/2023 NÃO se pede à advogada nem trava a redação: fica registrado no CRM como indisponível (o dossiê marca "contrato indisponível no Meu INSS"), a existência se comprova pelo HISCON e a inicial pede que o banco o apresente.
- Se faltar algum contrato de 17/04/2023 em diante, NÃO redigir ainda: avisar a advogada e pedir que baixe no Meu INSS esses contratos, INCLUSIVE os suspensos e encerrados (arquivo "contrato_emprestimo_consignado_DDMMAA.pdf"), listando os números que faltam.
- Só redigir sem contrato disponível se a advogada mandar seguir; nesse caso, pedir na inicial que o banco apresente o contrato e a prova da contratação.
- Ao receber os contratos: identificar cada arquivo pelo conteúdo (número do contrato; nos refinanciamentos, "Contratos Quitados" + parcela; nas portabilidades, banco e contrato de origem), enviar ao CRM na pasta "contratos" com o nome "{Banco} - {Tipo} {nº} ({data}) - {Cliente}" e conferir com o HISCON.
- Analisar e relatar à advogada, para cada contrato:
  • tipo da operação (nova, portabilidade, refinanciamento) e cadeia de origem (contrato e banco anteriores, pelo HISCON: "Exclusão por portabilidade/refinanciamento");
  • forma de "assinatura" (física, eletrônica, biometria facial) e se há prova técnica (selfie, IP, geolocalização, dispositivo, data/hora);
  • linha do tempo de cada operação (assinatura da proposta, biometria, geração do documento pelos códigos/carimbos, averbação no HISCON) e ordem impossível (ex.: refinanciamento assinado antes da portabilidade que ele quita; biometria depois da assinatura; vários contratos no mesmo segundo);
  • o mesmo código de biometria usado em mais de um contrato;
  • "Dossiê de Contratação": quais campos vieram em branco (geolocalização, ID do aparelho, sistema, modelo) — usar apenas como argumento de fragilidade da prova da contratação;
  • dados pessoais do contrato (estado civil, endereço, CEP, telefone, e-mail) comparados com os documentos do cliente; listar o telefone da assinatura para confirmar com o cliente;
  • valor liberado e conta de crédito (banco, agência, conta), comparada com o banco pagador do benefício no HISCRE da época: se o crédito caiu na conta do próprio benefício, avisar a advogada (o banco vai alegar recebimento) e pedir o extrato dessa conta no período; se caiu em outra conta, confirmar com o cliente se a conta é dele;
  • "Declaração de retenção de portabilidade" ou bancos disputando a mesma margem na mesma época: relatar à advogada;
  • seguro prestamista ou outros produtos embutidos (venda casada — STJ, Tema 972);
  • taxa de juros comparada com a média do Bacen na data;
  • troca do banco pagador do benefício no HISCRE na época do contrato;
  • em portabilidade seguida de refinanciamento: comparar o total a pagar só da portabilidade com o total após o refinanciamento e calcular a dívida acrescida em troca do "troco" liberado.
- Se houver portabilidade, conferir se o contrato de origem está em outra ação do cliente (para não cobrar em duplicidade — tirar da outra ação o período posterior à portabilidade) e se o banco de origem precisa de ação própria.
- Montar a lista de perguntas ao cliente (pediu a portabilidade ou a troca de banco? abriu conta? fez selfie? recebeu dinheiro? o telefone é dele? recebeu SMS ou cópia do contrato?).

11. LINGUAGEM — CAUTELA E RESPEITO AO CLIENTE
- Não afirmar que o cliente não contratou, não assinou, não recebeu ou não autorizou.
- Também NÃO usar "não reconhece", "não se recorda", "desconhece" ou expressões que exponham ou fragilizem a versão do cliente.
- Narrar de forma objetiva: o cliente "identificou, em seu nome, os contratos…", "passou a sofrer descontos…", e "busca o Judiciário para que o Réu demonstre a regularidade das contratações".
- Fatos tirados de documentos são atribuídos ao documento ("conforme HISCON anexo", "o documento indica", "constam como").
- A tese principal é a AUSÊNCIA DE PROVA DE CONTRATAÇÃO VÁLIDA (ônus do banco), sustentada pelas inconsistências dos documentos do banco.
- Evitar: "nunca contratou", "não assinou", "dívida que não contraiu", "empréstimo não contratado", "fraude comprovada".
- Fatos que dependem de confirmação do cliente (telefone, troca de banco, recebimento de valores) só entram na peça depois que ele confirmar.

12. KIT DE PROTOCOLO
- Quando a advogada disser que a peça está pronta, gravar a peça final no CRM como documento do tipo "peca" (nome "Petição Inicial — {CLIENTE} x {Banco} (versão final da Dra.)") e mover as minutas e versões antigas para a pasta "outros".
- Gravar o kit na pasta Downloads do computador, em "Protocolo - {Cliente} x {Banco}" (a extensão do CRM já grava lá com crm_preparar_protocolo; pelo conector, o kit fica no CRM para baixar).
  • o nome da pasta NUNCA pode terminar com ponto (ex.: tirar o "S.A." do final; usar "x Banco Mercantil").
- Conteúdo e ordem do kit (só isto, nada de minutas .md, versões antigas ou arquivos genéricos):
  00 - Petição inicial - {Cliente} x {Banco}.pdf (e o .docx do modelo, para conferência)
  01 - Procuração
  02 - Declaração de hipossuficiência
  03 - Documento de identidade
  04 - Comprovante de residência
  05… - Extratos de empréstimos consignados INSS (um por data, com a data no nome)
  … - Históricos de créditos INSS só dos anos relevantes (do ano anterior ao primeiro contrato da ação até o ano atual), com o ano no nome
  … - Contratos da ação, com nome descritivo: "Contrato {nº} - {Proposta/Portabilidade {banco de origem}/Refinanciamento} {data} - {Cliente}", na ordem: nova, portabilidades, refinanciamentos
  … - Demonstrativo de descontos
  … - Planilha de cálculos, CONVERTIDA PARA PDF
- Conferir que todos os documentos são do cliente (nome/CPF) antes de fechar o kit.
- Depois de montar, abrir a pasta para a advogada e passar as instruções de protocolo no PJe (seção 13).

13. INSTRUÇÕES DE PROTOCOLO (PJe TJES 1º grau — https://sistemas.tjes.jus.br/pje/login.seam)
- Entrar com certificado digital → Novo processo.
- Jurisdição: {cidade} - Juizado Especial Cível. Classe: Procedimento do Juizado Especial Cível (436).
- Assuntos: empréstimo consignado / contratos bancários + indenização por dano moral.
- Partes: autor (nome e CPF), réu (razão social e CNPJ), vincular a advogada.
- Justiça gratuita: sim. Pedido de liminar/tutela: sim. Valor da causa conforme a peça. Sem custas no Juizado.
- Anexar a petição (tipo "Petição inicial") e os anexos na ordem do kit, cada um com o tipo de documento correspondente; dividir PDFs que o sistema recusar por tamanho.
- Assinar tudo com o certificado → Protocolar → salvar o comprovante e mandar o print.

14. DEPOIS DO PROTOCOLO
- Com o print/recibo: chamar crm_registrar_protocolo com número do processo e valor da causa (caso vai para "Protocolado").
- Se o print informar audiência, criar o compromisso na agenda (tipo "audiencia", data/hora, órgão julgador, número do processo, cliente e réu).
- Informar à advogada: número, órgão julgador, audiência, o que foi lançado no financeiro, quantas ações da mesa do cliente faltam e qual é a próxima.
- Pedir que o comprovante seja enviado pela ficha do cliente, se veio só pelo chat.
- Antes da próxima ação da mesa, aplicar a seção 10 (contratos e duplicidade de portabilidade).`;
