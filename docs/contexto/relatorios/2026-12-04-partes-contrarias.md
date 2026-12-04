# 04/12/2026 — Aba "Partes contrárias" em Andamentos

## Pedido
"Medir contra quem tenho mais processos [...] tipo de processo, data inicial do protocolo, última movimentação, temperatura do processo, tudo isso"; "se precisar crie campos"; "Sim, faça isso e mais detalhado possível, qual nós mais ganhamos etc."

## Feito
- Serviço `src/services/partesContrarias.ts`:
  - `grupoDaParte` junta as empresas do mesmo grupo (BMG, Itaú, INSS, Agibank, Pan, C6, Facta etc.) e arruma o nome das outras;
  - `resumoPartesContrarias` monta o ranking: processos, ativos, encerrados, parados há mais de 100 dias, a favor/sem decisão/contra (temperatura), taxa de êxito, valor em causa, clientes, período de ajuizamento e divisão por área, tipo de ação e juízo, com a lista dos processos;
  - `partesContrariasDoBanco` só lê o banco.
- Rota `GET /api/andamentos/partes-contrarias` (equipe).
- Tela em Andamentos → "Partes contrárias": 4 indicadores, 4 destaques (onde mais ganhamos, onde mais perdemos, melhor taxa, maior valor), tabela com busca, filtro por área, 6 ordenações e detalhe que abre ao clicar. Usa os componentes e cores que o CRM já tinha.
- Processo em segredo de justiça entra em "Em segredo de justiça", sem nome da parte.
- Nenhum campo novo: todos os dados já tinham coluna (decision log de 04/12).

## Verificado
- `tests/partesContrarias.test.mjs`: 5 testes passando.
- `npm test`: 1.852 testes, 0 falhas (35 pulados, são de banco e rodam no CI). Lint sem erros.
- Cálculo rodado no banco de produção, só leitura: 181 processos, 13 sem parte contrária, 91 grupos, êxito geral de 57% (39 a favor, 29 contra, 113 sem decisão). Topo: BMG 24 (êxito 40%), INSS 22 (17%), Agibank 16 (80%), Pan 10 (67%), Estado do ES 6 (100%).

## Decisões
- Calcular na hora em vez de guardar o grupo numa coluna, porque a temperatura muda 2 vezes por dia.
- Agrupar por regra fixa, sem IA.

## Pendente
- A Jessica conferir a aba e dizer se alguma empresa deve entrar num grupo.
- Os 4 processos sem lado definido (relatório da manhã) ainda não têm parte contrária.

## Próxima sessão
- Se pedirem, levar o ranking para os Dashboards ou exportar em planilha.
