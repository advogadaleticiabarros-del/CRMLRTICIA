# Visual sem cara de IA (prévia para aprovação) — 21/12/2026

## Pedido
Jessica: "Analise todas as telas do CRM, preciso tirar toda a aparência de desenvolvimento de IA, mas sem tirar as cores padrão" e "analise os gráficos e o que podemos implementar a mais".

## Feito
Só na branch `visual/sem-cara-de-ia`, **não publicado**: o design system 3.0 foi revertido em 17/11 por mudar o uso, então mudança ampla passa por prévia aprovada.
- `public/styles.css`: saíram filetes, faixas laterais, degradês, maiúsculas espaçadas, entradas em cascata e cartões que sobem. Cantos numa escala só. Layout, larguras e cores iguais.
- `public/app.js`, `whatsapp.js`, `visaoCliente.js`, `portal-parceiro.js`, `okr.js`: emojis viraram ícones (`svgIcon`); `rotulo()` traduz códigos do banco; `money()` com 2 casas e sinal antes do R$; seta do quadro só com coluna escondida.
- Gráficos corrigidos: funil (dava "500%"), barra em valor zero, mês cortado na reserva, área e fase em barras.

## Verificado
- 62 telas e abas, mais janelas, celular e tema escuro, numa cópia isolada (banco descartável, dados fictícios), sem erro de JavaScript.
- 2.072 testes locais sem falha antes dos últimos ajustes de gráfico; depois deles, sintaxe e telas. CI: ver a branch.
- Não verificado: telas com dados reais.

## Decisões e porquês
- Urgência foi da faixa lateral para a cor do ícone (Hoje) e da hora (WhatsApp), para não perder o aviso.
- Escritório virtual ficou de fora: outra sessão tem mudança não enviada em `escritorio.js`.

## Pendente
- Jessica: aprovar a prévia e escolher os gráficos.
- **Dashboards → Financeiro:** "Fluxo mensal" e "Resultado por área" leem `financial_records`, não `cashflow_entries` (extrato). Regra financeira: corrigir com teste.
- Ao publicar: manual, decision log e ESTADO.

## Próxima sessão
Com o "sim", atualizar a branch com a `main`, rodar os testes e publicar. Skills: `impeccable`, `dataviz`, `tdd`, `verification-before-completion`.
