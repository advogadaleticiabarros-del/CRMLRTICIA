# Pedidos da peça bancária na lista fechada da Dra. e peça gravada pelo Claude — 11/12/2026

## Pedido
A Dra. Letícia mandou duas coisas.
- **Regra dos pedidos:**
  - não incluir pedidos subsidiários que admitam a validade do contrato (revisão, compensação) nem "ainda que se considerasse…";
  - os pedidos são só: gratuidade, tutela, citação, inversão do ônus, declaração de inexistência, restituição em dobro, dano moral e custas/honorários em caso de recurso;
  - as práticas abusivas entram como argumento direto.
- **Dois problemas do MCP:**
  - a API exige `name` e recusa `title`;
  - sem `folder`, a peça vai para "outros" e o `preparar_protocolo` diz que a ação não tem peça.

## Feito
- **`analiseContratos.ts`:**
  - os pedidos saem só na lista fechada e nessa ordem;
  - a suspensão e a proibição de novas averbações ficam dentro da tutela;
  - a declaração de inexistência alcança cada contrato e a cadeia de refinanciamento inteira;
  - a restituição em dobro inclui o que for descontado no curso do processo;
  - a revisão de juros deixou de ser pedido e virou alerta de argumento.
- **`pecaCalculos.ts`:** os juros pagos a mais saíram do valor da causa.
- **`pecaDossie.ts`:** a linha dos juros saiu marcada como "ARGUMENTO, NÃO É PEDIDO", e a regra dos pedidos e a de "sem DAS PROVAS" entraram na regra fixa de consumo do prompt.
- **`regrasAcaoBancaria.js`** (regras do escritório no Claude): saíram os "pedidos subsidiários obrigatórios"; entraram a lista fechada e as práticas abusivas como argumento direto. Em `instrucoes.js`, entraram a lista dos pedidos e o jeito certo de guardar a peça.
- **MCP (diagnóstico pelos documentos do caso em produção, só leitura):** a primeira tentativa foi gravada como arquivo .md, sem texto, e o kit não monta peça a partir disso. As minutas "Inicial - …" não eram reconhecidas como petição. Correções:
  - `POST /api/documents` aceita `title`;
  - sem pasta válida, petição, peça e minuta vão para "processos";
  - um arquivo .md/.txt também vira texto;
  - o kit monta a peça a partir de um arquivo de texto;
  - "Inicial - …" conta como petição.

## Verificado
- `tests/analiseContratos.test.mjs`: 17 testes. Um deles confere que os pedidos saem só na lista fechada, na ordem, sem revisão, compensação, "ainda que" ou nulidade.
- `tests/documentosPeloClaude.test.mjs` (novo, 3 testes).
- Ponta a ponta com o banco (`tests/protocoloPeloClaudeHttp.test.mjs`): uma peça gravada com `title`, sem pasta e em .md vai para "processos" e entra no kit como "00 - Petição inicial".
- **Suíte inteira contra um MySQL descartável, igual ao CI:** 1982 passaram, nenhum falhou ou foi pulado. Lint: 0 erros. O contêiner foi removido.

## Decisões
- Os juros acima da média continuam calculados, mas só como argumento. Ver o decision log.
- **Pasta padrão:** só para nomes de peça. Os demais documentos sem pasta continuam em "outros".

## Pendente
- **Peças já gravadas como .md em "outros":** agora o kit também as acha. Não mexi nos documentos existentes.

## Próxima sessão
Se o Claude gravar a peça de outro jeito que o kit não ache, acrescente o caso ao teste de ponta a ponta.
