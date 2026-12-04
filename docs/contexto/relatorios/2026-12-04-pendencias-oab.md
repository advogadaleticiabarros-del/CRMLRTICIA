# 04/12/2026 — Pendências da conferência da OAB resolvidas

## Pedido
"Faça tudo que falta" (pendências dos relatórios `2026-12-04-processos-oab-no-crm.md` e `2026-12-04-partes-contrarias.md`).

## Feito
- **Lado da Dra. em 4 processos** (ids 166, 157, 7, 47). Pelo DJEN (intimações com a OAB dela) e pelas fichas existentes:
  - 166: ficha 197, defesa;
  - 157: ficha 108, autora;
  - 7: ficha 131, autora;
  - 47: ficha 214, ré em recurso de plano de saúde.
  Gravados o cliente (só onde estava vazio), o `polo_cliente` e as partes (`fonte = consulta_oab`).
- **21 processos fora da busca da OAB:** 18 têm intimação para a OAB da Dra. no DJEN; os 3 restantes (177, 178, 184) têm a cliente marcada pelo MNI com a OAB dela (família em segredo e uma execução fiscal). Todos são da Dra.; nada removido.
- **Bug do tribunal pelo número CNJ** (`TJ_BY_CODE` em `datajud.ts`): estava em ordem alfabética; corrigido para a tabela da Res. CNJ 65/2008, com teste dos 27 códigos. Dados: processos 16 (TJPR) e 48 (TJMG) corrigidos. Ver runbook.
- **Ficha duplicada** (22 e 210): mesma pessoa (nome, nascimento, RG, mãe, endereço). O CPF da 22 era inválido (dois dígitos trocados) e o da 210, vindo do tribunal, é válido. A 22 ficou com o CPF certo, a ligação da 210 passou para a 22 e a 210 foi apagada. Conferidas as 135 fichas PF: nenhum outro CPF inválido; nenhuma outra duplicata por nome.
- **14 demandas dativas** ligadas ao processo (`dative_cases.legal_process_id`, mesmo número e mesmo cliente). A ficha do cliente usa isso para não mostrar o mesmo processo duas vezes.
- **Pelo DJEN:** classe e órgão julgador em 19 processos (só vazios); partes contrárias em 2 (48: Ministério Público de MG; 78: INSS).
- Temperatura recalculada: 38 quentes, 113 mornos, 30 frios; 16 áreas preenchidas.

## Complemento (conferência final)
- Lado da Dra. gravado em mais 3 processos (16 e 108: autora; 96: ré), pela OAB dela nas intimações do DJEN (no 16: 20 intimações no polo ativo contra 2 no passivo). Backup: `/root/backups/polo-3-processos-20261204.sql`.
- Ficam sem lado só 158 e 165 (ações penais em que as clientes são vítimas, não autoras nem rés).
- Conferência no banco: 181 processos, 181 números distintos (sem duplicata), todos com cliente, última movimentação e temperatura; 2 sem classe/órgão (família em segredo) e 1 sem data de ajuizamento (184, execução fiscal antiga).

## Fichas dos clientes (conferência pedida depois)
- Completados só campos vazios com os dados das partes vindas do tribunal (`process_parties`, nossa parte, um valor só por pessoa): 1 CPF, 1 RG, 4 nascimentos, 3 endereços, 4 nomes de mãe. Backup: `/root/backups/clients-antes-completar-20261204.sql`.
- Situação dos 119 clientes com processo: 21 sem CPF, 90 sem telefone, 102 sem e-mail, 22 sem endereço, 43 sem nascimento; 86 sem nenhum contato.
- Telefone e e-mail não existem em outra parte do CRM: nenhuma conversa de WhatsApp ligada a cliente, nada em leads, propostas, atendimentos ou agenda; pelo nome, o WhatsApp casa com segurança só 1 cliente. A fila `ficha_pendencias` parte de um telefone, então não serve para achar telefone.
- Para completar: documentos da Dra. (procurações, contratos, fichas de atendimento) ou cadastro pela equipe.

## Verificado
- Consultas depois de cada gravação (resultados acima). Restam 2 processos sem classe (177 e 178: família em segredo, sem nada público).
- Testes: `faseETribunalDeterministicos` falhou antes da correção e passou depois; suíte completa e lint antes do push.

## Decisões
- Sem parte contrária ficam as nomeações de advogado dativo (não têm parte contrária) e os processos em segredo.
- Na troca do CPF valeu o do tribunal, porque é válido e os outros dados batem.

## Pendente
- O prazo decorrido em 02/12 no 5028180-95 (ficha 198): a Dra. abrir no PJe.
- A Jessica conferir os grupos na aba Partes contrárias.

## Backups (VPS)
`/root/backups/antes-pendencias-oab-20261204.sql` (processos, partes, clientes) e `/root/backups/dative_cases-antes-ligar-20261204.sql`.
