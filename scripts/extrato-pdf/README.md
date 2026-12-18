# Leitor de extrato Nubank em PDF

`ler_extrato_nubank.py` lê o texto dos PDFs de extrato da conta Nubank e devolve cada movimentação (data, entrada/saída, tipo, contraparte, CPF parcial, CNPJ, valor). `conferir()` compara o que foi lido com os totais impressos em cada mês; tem de bater ao centavo.

A classificação (cliente, acordo, repasse) usa dados de clientes e fica fora do git: ver a skill `separar-extrato-bancario`.
