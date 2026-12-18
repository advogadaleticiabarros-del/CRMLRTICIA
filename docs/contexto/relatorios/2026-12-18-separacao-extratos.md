# Separação dos extratos bancários abr–out/2026 (18/12/2026)

## Pedido
Jessica: separar entradas, saídas, repasses e categorias dos extratos; entender o que foi para o cliente; "detalhado e correto, não deixe passar nada". Depois: dizer quais extratos faltam para saber a entrada real de 2026.

## Feito
- Leitura dos 7 PDFs (abril a outubro) da conta Nubank: 509 movimentações.
- Cruzamento com o CRM: clientes pelo CPF parcial, acordos e repasses, correspondente, parceria.
- Classificação em 10 grupos, com nível de confiança.
- Planilha na pasta de documentos da Dra. (tem nomes de clientes, por isso fica fora do git).
- Skill `separar-extrato-bancario` e leitor genérico `scripts/extrato-pdf/ler_extrato_nubank.py`, sem dado pessoal.

## Verificado
- Em cada mês, as entradas e as saídas lidas batem ao centavo com os totais impressos pelo Nubank.
- Na planilha, em cada mês, as partes somam o total de entradas.
- Nos acordos com registro no CRM, o repasse do extrato confere com o do CRM.

## Resultado (abr–out/2026, só totais)
- Entrada real da advogada: R$ 45.553,27, dividida em:
  - honorários de clientes: R$ 16.287,00;
  - honorários de acordos/alvarás: R$ 11.737,43;
  - sucumbência: R$ 3.494,25;
  - correspondente: R$ 11.370,00;
  - parceria: R$ 2.664,59.
- Repassado a clientes: R$ 25.708,53.
- A conferir: 59 linhas. Um caso de execução de sentença tem repasse registrado no CRM que não saiu desta conta; há 2 depósitos de banco sem nome.

## Pendente
- Extratos de jan, fev, mar, nov e dez/2026; faturas detalhadas do cartão; outras contas, se houver.
- Respostas da Dra. na aba "A conferir".
- Lançar no CRM o que está no banco e falta no CRM (aba "Conferência com o CRM"), com o "sim" dela.
