# Acabamento das páginas avulsas e das janelas — 22/12/2026

## Pedido
Jessica, depois de aprovar a primeira parte: "SIM PUBLICA - E DEPOIS REVISE AS DEMAIS PAGINAS".

## Feito
- Publicado o acabamento das 26 telas (commit `6a7ee89`, deploy na VPS conferido: `texto.js` e o CSS novo servidos em produção).
- **Auditor novo** `.claude/skills/previa-visual/auditar-paginas.mjs`: páginas abertas por link (proposta, assinatura, verificação, agendamento, autorização do Claude, TV, termos, privacidade, links inválidos) e 13 janelas do CRM, em 4 larguras.
- **Botão da Lívia** some enquanto uma janela está aberta (cobria "Cadastrar", "Criar prazo", "Lançar", "Criar contrato" no tablet e no celular, em 12 janelas).
- **Proposta para o cliente** (só na tela; a impressa não muda): rótulos em escrita normal no lugar das MAIÚSCULAS espaçadas, letra mínima de 12 px, cartões e botão lisos, sem a numeração decorativa 01–05.
- **Assinatura:** botão liso; texto do contrato quebra linha no celular em vez de rolar para o lado. **Verificação** e **agendamento:** rótulos em escrita normal e botões lisos.

## Verificado
- Auditor antes × depois: botão coberto 12 → 0; degradês 9 → 0; maiúsculas espaçadas 25 → 1 (a marca "Advocacia & Consultoria", de propósito).
- Testes das páginas e de texto: 26 passaram.

## Pendente
- Publicada em 22/12 (commit `393a147`, testes e deploy com sucesso; produção conferida: CSS da Lívia, proposta e assinatura servidos).
- Página da TV: letra pequena só em tela em pé; é feita para televisão deitada, ficou como estava.
- "audiência(s)" no modelo de contrato: linguagem jurídica do modelo, mantida.

## Próxima sessão
Rodar `auditar.mjs` e `auditar-paginas.mjs` antes de publicar qualquer mudança de tela. Skill `previa-visual`.
