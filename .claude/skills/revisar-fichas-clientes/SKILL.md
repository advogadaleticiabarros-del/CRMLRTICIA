---
name: revisar-fichas-clientes
description: Revisar as fichas dos clientes do CRM — achar fichas erradas (nome "segredo de justiça", empresa ou parte contrária como cliente, pessoa marcada como PJ, processo ligado à pessoa errada), dativos sem processo e o que falta preencher. Use quando pedirem "ficha do cliente o máximo preenchida", "confere os clientes", "essa pessoa é parte contrária" ou na virada do ano.
---

# Revisar fichas de clientes

## Quando usar
- Pedido para deixar as fichas certas e completas (ex.: preparar o ano seguinte).
- Alguém aponta que um "cliente" é a parte contrária ou que uma ficha junta processos de pessoas diferentes.

## Onde fica cada informação
- `clients`: ficha.
  - Campos: `cpf_cnpj`, `phone`, `email`, `address`, `birth_date`, `rg`, `sexo`, `nome_mae`, `nome_pai`,
    `naturalidade` e `nacionalidade`.
  - Status: `ativo`, `inativo` ou `prospecto`. `tipo` é PF ou PJ.
  - A observação "Cadastrado automaticamente a partir do DJEN/OAB" marca a ficha que o CRM criou sozinho.
- `process_parties`: partes de cada processo lidas pelo MNI, com CPF, nascimento, mãe e endereço.
  - `nossa_parte = 1` marca quem a Dra. representa (pela OAB). É a melhor prova de quem é o cliente.
- `legal_processes.dados_tribunal_em`: preenchido quando o MNI já leu o processo. Só o TJES 1º grau lê as partes.
- `dative_cases`: demanda dativa. `client_id` é o assistido e `legal_process_id` o processo ligado.
- **Tela:** Clientes → aba "Fichas incompletas" (`src/services/fichasIncompletas.ts`, `GET /api/clients/fichas-incompletas`).
- **Regras que já previnem erro:**
  - `ehNomeOculto` (fichaUnica): nome escondido não vira ficha;
  - `escolherCliente` (djen): ente público e empresa ficam de fora quando há pessoa;
  - `dativoNoProcesso`: o dativo vira processo.

## Passo a passo
1. **Medir** (só leitura, script na VPS como `crmapp`):
   - quantas fichas ativas têm cada campo vazio (para `birth_date` use `IS NULL`, porque `= ''` dá erro de DATE);
   - agrupar as incompletas pela causa: sem processo, processo que o tribunal não lê (`sistemaDoProcesso`), nome da
     ficha diferente da `nossa_parte`;
   - fichas suspeitas: nome com SEGREDO/SIGILO, empresa ou ente público criada pelo DJEN, `tipo='PJ'` com nome de
     pessoa (`isCompanyName` em `dist/services/djen`);
   - `dative_cases` com número e sem `legal_process_id`.
2. **Ficha com processos de várias pessoas:** para cada processo, pegue em `process_parties` quem tem
   `nossa_parte = 1`.
   - Com mãe e filho menor, a ficha é do adulto: compare `data_nascimento`.
   - Religue `legal_processes.client_id` e as `dative_cases` desse cliente.
   - Processo sem parte legível no MNI (segredo): leia o texto das intimações do DJEN em
     `process_movements.description`. Em família, o adulto costuma aparecer pelo nome, e a linha
     "Advogados do(a) REQUERIDO/REQUERENTE: ... LETICIA ELIAS BARROS" mostra de que lado a Dra. está. Também valem
     o pré-cadastro do e-mail push do mesmo número (`clients.notes`) e outro processo da mesma vara com a mesma
     criança (iniciais) e a mesma advogada contrária.
   - Só fica sem cliente, à espera da Dra., o processo em que nada disso mostra nome.
3. **Ficha órfã** (sem processo, caso, contrato, dativo, lead ou conversa) que é empresa, ente público ou nome
   escondido: inative com observação. Não apague.
4. **Pessoa marcada como PJ:** troque para PF quando `isCompanyName` e `isEntePublico` derem falso.
5. **Dativo sem processo:** a rotina liga sozinha. Para fazer na hora, use a skill `cadastrar-processos-do-email`.
   O número com dígito verificador errado precisa ser confirmado antes de ser corrigido:
   - MNI: `node .claude/skills/registrar-dativo-pelo-tribunal/consultar-tjes.mjs <num>`. Criminal costuma abrir.
   - DJEN: `comunicaapi.pje.jus.br/api/v1/comunicacao?numeroProcesso=<20 dígitos>`. Família em segredo aparece
     com o nome do órgão; confira se é a vara da nomeação.
   - Número com 19 dígitos: quase sempre falta um 0 no código da origem (`.0006`). Teste e confirme no MNI.
6. **Completar dados:** o MNI preenche só campos vazios e só com nome idêntico. Telefone e e-mail só a equipe ou o
   cliente preenchem, pela aba "Fichas incompletas".
7. Faça cada correção como script numa transação, com simulação antes de `--gravar`.

## O que pede o "sim" da Jessica
- Inativar ou apagar fichas: pergunte. Em 21/12/2026 ela escolheu **inativar com aviso**.
- Dizer que alguém não é cliente (ex.: o tribunal lista outros advogados): pergunte.
- Religar um processo à `nossa_parte` do tribunal e trocar PJ por PF: pode fazer e avisar.

## Como conferir
- `listarFichasIncompletas()` na VPS (`dist/services/fichasIncompletas`): o total deve cair.
- `SELECT COUNT(*) FROM legal_processes WHERE client_id = <ficha falsa>` deve dar 0 antes de inativar.
- Depois da próxima rodada do MNI (7h10, 11h10, 15h10, 19h10), os processos novos ganham `dados_tribunal_em` e as
  fichas recebem CPF, nascimento e endereço.

## Histórico
- 21/12/2026: criada ("para o ano que vem, a ficha do cliente o máximo preenchida").
  - **Dados:** 5 processos da ficha "EM SEGREDO DE JUSTIÇA" religados; 15 fichas órfãs inativadas; 8 PJ → PF; Rian
    e Jenifer inativos; 16 dativos ligados a processos.
  - **Código:** `ehNomeOculto`, `dativoNoProcesso` e a aba Fichas incompletas.
  - **Medição:** antes, 85 de 177 fichas ativas estavam sem CPF, endereço ou nascimento; 139 sem telefone; 158 sem
    e-mail. Leads, contratos e WhatsApp não tinham dado a mais para aproveitar.
- 21/12/2026 (mais tarde): a Jessica pediu para validar sozinho o que tinha ficado para a Dra.
  - Processos 96 e 108 → Joadson Figueiredo Almeida (cliente 164, de prospecto para ativo), pelo texto do DJEN.
  - Demanda 26 → 5007366-17.2025.8.08.0006, confirmado no MNI; virou o processo 259.
  - Demanda 4 confirmada no DJEN (mesma vara).
  - Ficaram abertas a demanda 17 (nem o MNI nem o DJEN mostram o processo) e a 9 (sem número; o processo não
    aparece nem pela OAB da Dra. no DJEN).
