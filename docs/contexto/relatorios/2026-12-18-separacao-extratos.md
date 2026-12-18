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

## Atualização: ano completo (18/12/2026)
- Chegaram jan, fev, mar, nov e dez (até 17/12) em OFX. São 846 movimentações no ano. O saldo final de cada mês é o saldo inicial do seguinte; a única diferença é R$ 0,03 de rendimento em outubro.
- **Entrada real da advogada em 2026: R$ 78.490,48**, dividida em:
  - honorários de clientes: R$ 26.290,32;
  - acordos/alvarás: R$ 16.618,50;
  - correspondente: R$ 17.690,00;
  - parcerias: R$ 14.397,41;
  - sucumbência: R$ 3.494,25.
- Dinheiro de clientes que passou pela conta: R$ 49.731,28, todo repassado.
- 89 linhas a conferir: entradas de R$ 2.175,30 e saídas de R$ 4.145,11.
- Os dativos que o CRM registra como recebidos em 12/12 não caíram nesta conta (outra conta?).
- Planilha nova (local): `Extratos 2026 - separacao (ano completo).xlsx`.
- A leitura do OFX entrou em `scripts/extrato-pdf/ler_extrato_nubank.py`.

## Respostas da Dra. e correção no CRM (18/12/2026)
- Dativos de 12/12 (R$ 2.875,23) recebidos em dinheiro: entram na planilha como "fora do extrato".
- O pagamento de R$ 1.340,11 ao BB (04/12) foi a devolução de FGTS depositado por engano numa execução trabalhista. O honorário real ficou em R$ 92,43; o CRM foi corrigido com o "sim" da Dra. (acordo nº 10, repasse nº 11, lançamento nº 66 e auditoria). Cópia de antes: `/root/backups/carlos-fgts-antes-20261218.sql`.
- Pix pequenos e frequentes a três pessoas eram gastos pessoais (beleza).
- Dois pagamentos de escritório parceiro (R$ 5.000 e R$ 600) foram confirmados como parceria em consultoria extrajudicial, valor inteiro da Dra.
- **Entrada real de 2026 (até 17/12): R$ 81.458,14**, com o dinheiro em mãos. Ficaram 64 linhas a conferir.
- Pendente: faturas dos cartões (a Dra. vai enviar) e o extrato de 18 a 31/12.
