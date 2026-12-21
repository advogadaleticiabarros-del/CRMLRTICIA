---
name: lancar-fatura-cartao
description: Baixar do e-mail da Dra. as faturas do cartão Nubank, conferir com os pagamentos do extrato, separar escritório e pessoal, analisar os gastos e importar no CRM (Financeiro → Fatura do Cartão). Use quando pedirem "lance as faturas do cartão", "onde estamos gastando", no fechamento do mês ou quando perguntarem se dá para pegar as faturas no e-mail.
---

# Lançar a fatura do cartão

Faz parte do fechamento do mês (lembrete no dia 1º, ver `docs/manual/08-cobranca.md`). O extrato bancário segue a skill `separar-extrato-bancario`.

## Onde fica cada coisa
- **Faturas:** o Nubank manda o CSV por e-mail ("Extrato da fatura do Cartão Nubank", de todomundo@nubank.com.br) para a caixa da Dra. Nome do arquivo `Nubank_AAAA-MM-08.csv`, onde AAAA-MM é o **vencimento** (fatura de referência).
- **Acesso ao e-mail:** a ligação `email_integration` (gmail.readonly) funciona. A `court_email_integration` é só para os e-mails dos tribunais, e seu token caiu em 06/11/2026.
  - A Jessica autorizou em 21/12/2026 a leitura **só dos e-mails de fatura**. Nada se apaga nem se marca na caixa.
- **No CRM:**
  - `card_statement_entries` guarda o detalhe. O `row_hash` vem de data, loja, valor, mês e o número da repetição.
  - `card_statement_rules` guarda a regra por loja.
  - `card_statement_imports` registra cada importação.
  - O código está em `src/services/cardStatementService.ts`.
  - **O detalhe não entra no saldo:** o pagamento da fatura já é a saída "Pagamento de fatura" do extrato.
- **Categorias:**
  - pessoais: mercado, farmácia, alimentação, compras online, vestuário, combustível, transporte, viagem, assinaturas, pet, saúde, casa, lazer e outro;
  - escritório: **`ia_trabalho`** ("IA para trabalho (escritório)"), a única do escritório no cartão. Hoje cobre o Jusbrasil e o Claude Code.
- **Cartões:** o Nubank é da Dra. Os cartões Itaú são da Jessica e entram à mão no caixa, como pessoal da Jessica. O Claude Code da Dra. é pago no cartão da Jessica todo mês.

## Passo a passo
1. **Baixar:** copie `scripts/fatura-cartao/baixar-do-email.js` para `/tmp` da VPS e rode o comando abaixo, primeiro sem `baixar` (só lista) e depois com ele.
   ```
   cd /home/crmapp/app && sudo -u crmapp node /tmp/baixar-do-email.js AAAA/MM/DD baixar
   ```
   - Traga os arquivos com `scp` para `Downloads\PASTA DOCUMENTOS LETICIA\Faturas cartao <ano>\`.
   - Apague `/tmp/faturas-cartao` e o script.
   - Arquivos repetidos do mesmo mês vêm com conteúdo igual; use o mais novo.
   - A fatura do mês corrente ainda está aberta: reimportar depois completa, sem duplicar.
2. **Conferir com o banco:** cada "Pagamento recebido" da fatura tem de casar com uma saída "Pagamento de fatura" do extrato (mesmo valor, até 3 dias de diferença). Em 2026 todos bateram.
3. **Classificar:** use a categoria por loja. O que pode ser do escritório (viagem a trabalho, móveis, celular) vai para a aba "A confirmar" da planilha, para a Dra. responder.
4. **Mostrar e pedir o "sim":** mostre o resumo por categoria e a proposta. Os gastos ficam numa planilha local na pasta da Dra., nunca no git.
5. **Importar:**
   - faça antes a cópia das tabelas: `mysqldump ... card_statement_entries card_statement_rules card_statement_imports > /root/backups/cartao-antes-AAAAMMDD.sql`;
   - monte `/tmp/carga-cartao.json` com `{files, cls}` e rode `scripts/fatura-cartao/importar.js`;
   - o script aplica as categorias conferidas e cria as regras por loja que não entram em conflito.
6. **Conferir:** os totais de compras por mês no CRM têm de bater com a soma do CSV, e não pode sobrar nada pendente.

## O que pede o "sim" da Jessica
- Ler a caixa de e-mail (já autorizado para faturas em 21/12/2026; qualquer outro assunto pede de novo).
- Gravar no CRM e criar uma categoria nova.

## Histórico
- **21/12/2026:** primeira carga, faturas de fev/2026 a jan/2027, com as regras por loja.
  - Taxconfig (Amazon) e Evol Business (Frogpay) são compras online.
  - O Jusbrasil é IA para trabalho.
  - Achado e corrigido: duas compras idênticas no mesmo dia travavam a importação (runbook).
