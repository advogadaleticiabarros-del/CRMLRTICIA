# 12/12/2026 — Processos trabalhistas da OAB: cruzamento com o CRM, fase, temperatura e chance de êxito

## Pedido
"Quais não estão cadastrados no CRM? Cadastre já na fase correta, complete a ficha e coloque a temperatura e se temos
a chance de ganhar de acordo com os resultados." (continuação do levantamento da OAB 39948/ES no TRT17 e no TST, mesmo
dia.)

## Feito
- **Cruzamento:** os 30 processos do DJEN (TRT17 e TST) **já estavam no CRM**, todos ligados à ficha certa, desde a
  conferência da OAB de 04/12. Nada a cadastrar.
- **Revisão de 29 processos** pelas publicações do DJEN e pelas movimentações do CRM:
  - fase corrigida em 17. Exemplos: 4 recursos ordinários estavam como instrução ou sentença; 6 acordos ou execuções
    em pagamento estavam como instrução ou encerrado;
  - temperatura gravada com `temperatura_confianca = 'manual'`, a decisão, a data e o motivo com a **chance de êxito**
    (alta, baixa, êxito obtido, sem chance);
  - `polo_cliente` corrigido em 2 processos em que a cliente aparecia como ré: o lado tinha sido lido do recurso da
    empresa (runbook);
  - 3 partes contrárias que faltavam (`process_parties`, `fonte = 'djen'`);
  - área "trabalhista" nas fichas e nos processos que estavam sem área.
- **Código:** a rotina `processos:classificar` (5h20 e 14h20) recalculava a temperatura e desfaria a revisão. Agora
  `temperaturaComRevisao` (`src/services/classificacaoProcesso.ts`) mantém a revisão manual até sair decisão de mérito
  mais nova que a revisada. Teste em `tests/classificacaoProcesso.test.mjs`.
- O processo no TST (AIRR, origem TRT9) ficou no automático: pelo DJEN não dá para saber quem recorreu.
- A skill `consultar-oab-tribunal` ganhou os passos de cruzamento, revisão e conferência.

## Verificado
- `npm run lint`: 0 erros. `npm test`: 1994 testes, 0 falhas. Deploy do commit 57311cd: testes e deploy com sucesso,
  função presente no `dist` da VPS.
- Depois de gravar, a rotina `classificarProcessos({datajud:false})` rodou de verdade na VPS (196 processos). Os 29
  revisados continuaram com confiança `manual`, a temperatura revisada e as datas certas.

## Decisões
- A chance de êxito ficou no motivo da temperatura, que a janela do processo já mostra. Assim não foi preciso criar
  campo novo nem mexer na tela, que tinha alteração de outra sessão.
- A revisão manual não congela o processo: decisão nova no tribunal devolve o cálculo automático.
- Os dados foram gravados direto no banco, em uma única transação. Isso não dispara automação de fase nem mensagem a
  cliente.
- Backup das linhas antes da mudança: `/root/backups/oab-trt17-revisao-20261212.sql` (processos, partes e fichas).

## Pendente
- **Fichas:** o diário não traz telefone, e-mail, RG nem nome da mãe. Três fichas estão sem CPF (135, 147 e 157). Para
  completar, falta o PJe-JT com o login da Dra. (robô do TRT17) ou a consulta nacional do PDPJ.
- Conferir no PJe:
  - processo da ficha 70 na 7ª Vara: a advogada da cliente renunciou em 03/09; confirmar se o processo ainda é do
    escritório;
  - resultado da audiência de 12/11 (ficha 192);
  - quem recorreu no TST (ficha 157).
- Prazos correndo:
  - contraminuta e contrarrazões no 0000343-93.2025.5.17.0010 (publicação de 11/12);
  - recurso da sentença parcialmente procedente no 0000212-84.2026.5.17.0010 (publicação de 10/12).

## Próxima sessão
- Quando o robô do PJe-JT rodar, completar as fichas e conferir os três pontos acima.
