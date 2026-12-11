# 11/12/2026: esteira de produção conferida; 9 ações já protocoladas saíram da esteira

## Pedido
"Me fale como está a esteira de produção, consulte o que já foi protocolado e tire da esteira colocando como protocolado."

## Feito
- **Conferência:** todos os casos ativos da esteira (em análise, separação de documentos, revisão inicial) cruzados com os processos que o monitoramento da OAB trouxe do tribunal (`legal_processes` + `process_parties`, última leitura em 11/12, 12h), comparando o autor (cliente) e o réu (banco).
- **9 casos movidos para Protocolado** (#116, #117, #118, #119, #139, #145, #146, #148, #149), todos da parceria e de bancário em Juizado (Vitória e Cariacica). Feito por script único na VPS, que segue o caminho do botão Protocolar (`PATCH /api/cases/:id/production-stage`), **sem** WhatsApp ao cliente (regra de 19/10), igual ao lote de 26/11.
  - Cada caso recebeu: número do processo, data do protocolo (a da distribuição; nos 4 sem essa data no tribunal, a da 1ª leitura), etiquetas de tese e de juizado, nota na esteira, linha do tempo, processo ligado ao caso e aviso à parceira.
  - #146 e #149 são do mesmo banco e estão numa ação só (regra "uma peça por banco").
  - #118 (Inbursa): a ação também tem outras duas rés, uma delas a QI Sociedade de Crédito.
  - 3 processos que estavam numa ficha repetida do cliente (#228) foram ligados à ficha certa (#199).
- **Entrada da parceria:** um cliente ganhou R$ 100 + R$ 30 (R$ 130). Os outros dois já tinham os R$ 130 lançados.
- O script confere antes de gravar: autor, banco no réu e no caso, número não usado por outro cliente, caso ainda não protocolado. Na segunda rodada não fez nada.

## Verificado
- Banco: os 9 casos estão em Protocolado com o número, os 8 processos estão ligados ao caso e à ficha certa, há entrada de R$ 130 para cada um dos 3 clientes e **0** mensagens novas na fila do WhatsApp.
- Backup antes: `/root/backups/protocolar-lote-antes-20261211.sql` (cases, legal_processes, financial_records, production_notes, notifications).
- Sem mudança de código (não houve build nem teste).

## Decisões
- Só foram marcados os casos cuja ação foi **distribuída depois** que o caso entrou na esteira, com cliente e banco batendo.
- Não foram marcados os casos criados em 08–09/12 cujo banco **já tem ação antiga** do mesmo cliente. O tribunal não diz se o contrato novo está nessa ação, e marcar com o número antigo criaria um card repetido.

## Pendente (decisão da Dra./Jessica)
- **Cards criados ao confirmar a fila do e-mail (08–09/12) que repetem banco já em ação ou em outro card:**
  - #269 e #270: mesma tese e banco dos protocolados #134 e #135;
  - #268: repete o banco de #133, que ainda está em produção;
  - #185, #189 e #190: ações dos casos #6 e #7;
  - #260 e #261: ação dos casos #34 e #35;
  - #200 a #204: duas ações de junho (casos #98 e #99);
  - #240, #246 a #252: ações de 2025 do caso #95;
  - #225 e #226: ações já ligadas ao caso #108;
  - #227 a #232: duas ações de 2025 que não estão ligadas a nenhum caso.
- **Conferir se o pedido entrou na ação do mesmo banco:** #136 (× #137) e #44 (× #45).
- A ficha repetida #228 ficou sem processos: juntar à #199 ou apagar, só com autorização.

## Próxima sessão
`SELECT id, production_stage, case_number FROM cases WHERE id IN (116,117,118,119,139,145,146,148,149);` e, depois da decisão, tratar os cards repetidos listados acima.
