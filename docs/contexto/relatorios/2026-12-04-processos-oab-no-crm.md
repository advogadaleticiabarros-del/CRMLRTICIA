# 04/12/2026 — Processos da OAB da Dra. conferidos e completados no CRM

## Pedido
1. "Entre no TJES e separe todos os processos do cliente [ficha 198]", depois "me dê todos que são do 4º Juizado".
2. "Busque pelo nome também, para verificar se deixamos de registrar no CRM algum processo"; "registre apenas os que a Dra. Letícia é a advogada".
3. "Pesquisei todos os processos da Dra. Letícia; organize o CRM com todos os dados possíveis"; "não coloque duplicado, o que já estiver lá apenas complete"; partes contrárias, contra quem há mais processos, tipo, data do protocolo, última movimentação, temperatura.

## Feito
- **Cliente da ficha 198**: 6 processos no TJES, conferidos pelo MNI deste computador. 4 no 4º JEC de Cariacica (5028066-59, 5028083-95, 5028180-95, 5028252-82), 1 no 2º e 1 no 1º. DJEN pelo nome: os mesmos 6. No 5028180-95, prazo do cliente decorrido em 02/12.
- **Consulta do TJES pelo nome:** o PJe do TJES agora manda para a consulta nacional do CNJ (portaldeservicos.pdpj.jus.br), que busca por CPF, CNPJ ou OAB, não por nome. A Jessica buscou pela OAB ES39948: 160 processos (TJES 100, TRT17 30, TRF2 26, TRT9 2, TRT4 1, TST 1). Lidos pela tela (copiar texto, 2 páginas).
- **No banco (produção), só dados, sem código, com transação e backup** (`/root/backups/processos-antes-oab-20261204.sql`):
  - 5 processos que não estavam no CRM, ligados às fichas de cliente que já existiam (fichas 99, 194, 22, 21 e 176), `source = consulta_oab`;
  - classe, assuntos e órgão julgador em 154 processos e data de ajuizamento em 21, sempre só onde estava vazio (`COALESCE`);
  - partes de 68 processos que não tinham nenhuma (`process_parties`, `fonte = consulta_oab`) e `polo_cliente`: o lado da cliente é o que tem o nome da ficha; contra INSS ou União, o polo ativo;
  - última movimentação em 6 que estavam sem;
  - rotina `classificarProcessos` (sem DataJud) nos 181: 39 quentes, 113 mornos e 29 frios; 74 áreas preenchidas.

## Verificado
- Os dois scripts rodados de novo em simulação dão zero mudanças: sem duplicados.
- Contagem de temperatura conferida no banco depois da rotina.

## Números (181 processos no CRM)
- Contra quem há mais processos (agrupado por grupo econômico): BMG 24, INSS 22, Agibank 16, Pan 10, Estado do ES 6, Capital Consig 4, Facta 4, C6 4, Municípios 4, União 3, Daycoval 3.
- Justiça: estadual 120, trabalho 34, federal 27. Área: consumidor 65, trabalhista 40, cível 32, previdenciário 19.
- Tipo: JEC 66, Procedimento Comum 26, Recurso Inominado 20, Trabalhista sumaríssimo 16.
- Ajuizados em 2026: 144; em 2025: 34.

## Decisões
- Nada foi sobrescrito; só campos vazios.
- A cliente duplicada (fichas 22 e 210, mesmo CPF) não foi unida: o processo novo foi para a ficha 22, que já tinha processo.
- Os 21 processos que estão no CRM mas não vieram na busca da OAB (8 em segredo de justiça) ficaram como estavam.

## Pendente
- Dizer o lado da Dra. em 4 processos: 0000002-18.2021.5.17.0007, 0001437-33.2026.5.17.0013, 5005722-23.2026.8.08.0000 e 0000873-52.2026.5.09.0021.
- Unir as fichas 22 e 210 (só com ordem).
- `court_alias` errado nos processos 48 (TJMG marcado TJMT) e 16 (TJPR marcado TJPE).
- Não há tela no CRM com o ranking "contra quem tenho mais processos"; proposta de painel aguardando decisão da Jessica.

## Próxima sessão
- Se a Jessica aprovar, criar o painel de partes contrárias (Andamentos → Termômetro), lendo `process_parties` com `nossa_parte = 0`.
