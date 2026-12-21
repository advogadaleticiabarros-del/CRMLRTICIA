# 21/12/2026 — Fichas de clientes revisadas para 2027

## Pedido
"Preciso que para o ano que vem isso esteja correto, com a ficha do cliente o máximo preenchido possível."
Veio depois da correção do 5019672-27.2026.8.08.0024, em que a parte contrária tinha sido ligada como cliente.

## Diagnóstico (produção, 177 clientes ativos)
- **Fichas incompletas:** 85 sem CPF, endereço ou nascimento.
  - 56 não tinham processo no CRM.
  - Nas outras, o processo estava num tribunal que a consulta oficial (MNI) não lê: TRT17, eproc da JFES ou de fora
    do ES.
- **Fontes internas:** partes dos processos, leads, contratos e WhatsApp não tinham nenhum dado a mais para
  aproveitar.
- **Contato:** 139 sem telefone e 158 sem e-mail. Só o cliente ou a equipe têm esses dados.
- **Fichas erradas:**
  - "EM SEGREDO DE JUSTIÇA" com 7 processos de pessoas diferentes;
  - 15 fichas órfãs de empresas, INSS e "SIGILO", criadas pelo DJEN em junho;
  - 8 pessoas marcadas como PJ.
- **Defeito ainda ativo:** `representanteDoNome("EM SEGREDO DE JUSTIÇA")` devolvia o próprio texto, então podia criar
  outra ficha falsa.
- **Dativos:** 17 demandas tinham número e nunca viraram processo, então o tribunal nunca era consultado. Três
  números tinham dígito verificador errado.

## Decisões da Jessica
- Fichas órfãs: **inativar com aviso** (não apagar).
- Rian: **não é cliente**. O processo foi tirado do monitoramento e a ficha inativada.
- Criar a lista **Fichas incompletas**.

## Feito
- **Dados** (scripts em transação, simulados antes):
  - 5 processos religados ao adulto que a Dra. representa (`process_parties.nossa_parte`), e as demandas dativas 37
    e 40 também;
  - processos 96 e 108 ficaram sem cliente, porque estão em segredo total;
  - 15 fichas órfãs inativadas, 8 trocadas de PJ para PF, e o Rian inativo com o processo 223 arquivado.
- **Dativos:** 16 demandas ligadas a processos (14 processos novos, de 231 a 244; e os existentes 192 e 203).
  - Números corrigidos: demanda 36, confirmado no TJES pelas partes; demandas 4 e 17, corrigidos o "8.20"/"8.04"
    para "8.08". Esses dois são de família e o tribunal não mostra, então ainda falta confirmar.
- **Código:**
  - `ehNomeOculto` (`src/services/fichaUnica.ts`): nome escondido não abre ficha.
  - `src/utils/cnj.ts`: confere o dígito verificador do número do processo.
  - `src/services/dativoNoProcesso.ts`: a demanda dativa vira processo antes de cada rodada do MNI
    (`src/crons/index.ts`).
  - Quadro de processos do e-mail: sugere o cliente só pela demanda dativa e avisa para conferir o cliente.
  - Aba Clientes → **Fichas incompletas**. Mostra o que falta e quem completa: "o tribunal completa" ou "pedir"
    (`src/services/fichasIncompletas.ts`, `GET /api/clients/fichas-incompletas`).
- **Skills:** `revisar-fichas-clientes` (nova) e `cadastrar-processos-do-email` (o script confere o número, aceita
  lista de demandas e corrige o número da demanda).
- **Documentação:**
  - `docs/manual/01-clientes.md`, `05-dativo.md` e `10-monitoramento.md`;
  - `14-runbook.md` (incidente) e `17-decision-log.md`;
  - todos copiados para o espelho do Obsidian.
  - `docs/api/rotas.md` foi regenerado.

## Verificado
- Testes novos: `fichaUnica` (12), `dativoNoProcesso` (4) e `fichasIncompletas` (5), todos passando.
- Build sem erro e lint sem erro (só avisos que já existiam).
- `npm test`: 2038 passaram e 1 falhou. A falha é o `extensaoClaude.test.mjs`, que vem dos arquivos da extensão
  alterados por outra sessão e ainda não commitados. Esses arquivos ficaram fora deste commit.
- Na produção, depois das correções:
  - nenhum processo continua na ficha 15;
  - sobraram 2 dativos sem processo, ambos sem número válido.

## Validação sem a Dra. (mesmo dia, pedido da Jessica: "valide isso sozinho")
- **Processos 96 e 108:** são do **Joadson Figueiredo Almeida** (cliente 164, que passou de prospecto para ativo).
  - No 96 (alimentos), o DJEN traz a OAB da Dra. no polo do requerido Joadson.
  - O 108 tem a mesma vara, a mesma criança (iniciais E. S. F.) e a mesma advogada contrária, com a Dra. do lado do
    requerente. O e-mail push do 108 já tinha pré-cadastrado o Joadson.
- **Demanda 4 (Jackson):** o número corrigido existe no DJEN, na 4ª Vara de Família de Vitória, a vara da nomeação.
  Confirmado.
- **Demanda 26 (Igor):** o número tinha 19 dígitos. O certo é 5007366-17.2025.8.08.0006, confirmado no MNI (2ª Vara
  Criminal de Aracruz, réu Igor dos Santos Maciel). A rotina criou o processo 259 e ligou a demanda.
- **Demanda 17 (Gisele):** o dígito verificador do número corrigido está certo, mas o MNI e o DJEN não mostram o
  processo. Fica a confirmar com a nomeação.
- **Demanda 9 (Jefferson):** não tem número. O processo não aparece nos e-mails, nos andamentos nem nas 383
  intimações do DJEN pela OAB da Dra. desde junho.
- A skill `revisar-fichas-clientes` ganhou o método (texto do DJEN, consulta de número com 19 dígitos).

## Pendente
- Demanda 17: conferir o número na nomeação (a Dra. ou a equipe).
- Demanda 9: informar o número do processo do Jefferson.
- A equipe completar telefone e e-mail pela aba nova, em janeiro.
- As fichas de clientes com processo no TRT17 ou no eproc continuam dependendo da equipe. A consulta oficial só lê
  as partes no TJES 1º grau.

## Próxima sessão
- Depois da rodada do MNI, ver quantas fichas a aba ainda mostra como "o tribunal completa".
- Para repetir a revisão, use a skill `revisar-fichas-clientes`.
