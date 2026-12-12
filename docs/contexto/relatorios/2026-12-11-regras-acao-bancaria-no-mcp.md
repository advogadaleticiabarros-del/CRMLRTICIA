# 11/12/2026 — Regras do escritório para ação bancária no MCP

## Pedido
Jessica: "atualize o mcp", com o texto "REGRAS DO ESCRITÓRIO — AÇÃO BANCÁRIA", em 14 seções, da chegada dos documentos ao protocolo.

## Feito
- `extensao-claude/server/regrasAcaoBancaria.js`: o texto das 14 regras, como veio. Uma única troca: o caminho fixo `C:\Users\advog\Downloads\...` virou "pasta Downloads do computador", para valer em qualquer computador.
- Ferramenta nova `crm_regras_acao_bancaria` em `ferramentas.js`. É só de leitura, não chama o CRM e vale na extensão e no conector por login. Ela também entrou no `manifest.json`.
- `instrucoes.js`:
  - uma linha nova manda o Claude chamar as regras uma vez por conversa, antes de analisar contratos, redigir, montar o kit ou protocolar. Na forma, as regras valem acima do modelo; os valores vêm do dossiê;
  - a regra do [colchete] foi ajustada: dado que existe em documento ou no CRM não fica em colchete.
- `protocolo.js` → `pastaDoKit`, pela regra 12: o kit da extensão vai para `Downloads\Protocolo - <cliente> x <banco>`. Antes ia para `Documentos\Protocolos\Kit ...`. O nome sai sem ponto no fim, então o "S.A." ou "S/A" do fim também sai.
- Extensão 0.3.1: `manifest.json` e `package.json`. O `.mcpb` foi copiado para `Downloads\crm-juridico-0.3.1.mcpb`.
- Documentação atualizada:
  - `docs/manual/16-ferramentas-acessos.md` (texto e Changelog);
  - as skills `protocolo-pelo-claude` e `peca-bancaria-pelo-claude`;
  - `extensao-claude/README.md`;
  - `ESTADO.md`.

## Verificado
- Testes novos:
  - `tests/extensaoClaude.test.mjs`: as 14 regras na extensão e no conector, e as instruções citando a ferramenta;
  - `tests/protocoloPeloClaude.test.mjs`: nome da pasta do kit.
- `npm run build` ok. `npm run lint` sem erros (só avisos antigos).
- `npm test`: 1937 passam e 0 falham. A rodada foi feita com o trabalho não commitado de outra sessão na pasta.
- `npm run pack` gerou o `.mcpb` 0.3.1.
- Não verificado: a conversa real no Claude Desktop com a 0.3.1 instalada.

## Decisões e porquês
- Regras numa ferramenta, não nas instruções: o texto é longo (cerca de 11 mil caracteres) e só serve para ação bancária. Nas instruções, iria em toda conversa.
- O dossiê (`esteiraPeca.ts`) ficou sem mexer. Outra sessão está alterando esse arquivo, e por isso o commit leva só os meus trechos de `instrucoes.js`, `ESTADO.md` e da skill `peca-bancaria-pelo-claude`.
- O kit montado pelo servidor (`kitProtocolo.ts`, ordem e nomes dos anexos) não foi alterado. A regra 12 fica como instrução ao Claude. Ainda não foi conferido se a ordem do servidor bate item por item com a regra.

## Pendente
- Jessica: instalar a extensão 0.3.1 no Claude Desktop de cada computador. O conector por login se atualiza sozinho com o deploy.
- Jessica ou Dra.: a regra 14 manda criar na agenda a audiência que aparece no print. Isso pode duplicar o que o monitoramento automático cria (regra do LEIA-PRIMEIRO). Decidir se fica.
- Conferir se a ordem e os nomes do kit em `kitProtocolo.ts` seguem a regra 12. A regra pede a planilha em PDF, os HISCRE só dos anos relevantes e os nomes descritivos dos contratos.

## Próxima sessão
Comparar `src/services/kitProtocolo.ts` com a seção 12 de `regrasAcaoBancaria.js` e ajustar o kit com teste. Skills: `protocolo-pelo-claude` e `tdd`.
