# 11/12/2026 — Da peça pronta ao protocolo pelo Claude

## Pedido
Jessica: no Claude ligado ao CRM, quando a pessoa indicar que a peça está pronta ou é a final ("não tem que ser engessado: qualquer coisa nesse sentido gere a pasta"), o Claude:
1. organiza a pasta para protocolo com tudo renomeado pelas regras;
2. avisa que está pronto e pede o print do protocolo;
3. com o print, salva no CRM e põe a ação em Protocolado.

Cada ação anda na esteira; a mesa só fica protocolada com todas as ações protocoladas; o financeiro é lançado quando houver (parceria).

## Feito
- **Ferramentas** `crm_preparar_protocolo` e `crm_registrar_protocolo`, com uma versão para a extensão e outra para o conector. Elas encadeiam as rotas que a tela já usa: versão final, padronizar, etapa e kit.
  - **Extensão:** grava a pasta do kit no computador (`zip.js` abre o .zip sem dependência) e envia o print.
  - **Conector:** deixa o kit no CRM e guarda o print transcrito.
- **Servidor:**
  - a versão final aceita `texto`;
  - `production-stage` devolve `entrada_parceria`.
- **Instruções do Claude:** gatilho aberto para "peça pronta" e o passo a passo até o protocolo.
- **Extensão 0.3.0.** Skill `protocolo-pelo-claude`. Manuais 06 e 16, README.

## Verificado
- `tests/protocoloPeloClaude.test.mjs`: 8 testes. Cobrem o zip do JSZip, a mesa (só protocolada com todas), a pasta sem sair do diretório, a ordem das chamadas, que uma ação já aguardando não volta de etapa, que sem peça não segue, e o registro com financeiro e comprovante.
- Os testes da extensão e do conector foram atualizados.
- `npm test` e `npm run lint` antes do push; CI e deploy acompanhados.

## Decisões
- Encadear as rotas existentes, em vez de uma rota nova "faz tudo": continuam valendo as travas do Claude, o histórico e as automações do protocolo (parceria, monitoramento, aviso ao parceiro, mensagem ao cliente na fila).
- A pasta no computador só pela extensão: o conector roda no servidor e não grava no disco da pessoa.

- **De ponta a ponta, com o servidor e o banco** (`tests/protocoloPeloClaudeHttp.test.mjs`, MySQL 8.0 descartável no Docker, como no CI): a extensão de verdade, com uma chave do Claude, num cliente de parceria com 2 ações.
  - Peça final no timbrado, nomes padrão e Aguardando protocolo.
  - Pasta gravada com a peça e a procuração renomeadas.
  - Protocolo da 1ª ação: entrada de R$ 100, mesa aberta.
  - Protocolo da 2ª: +R$ 30, total de R$ 130, mesa completa.
  - Protocolar de novo não lança outra entrada.
- Bateria inteira contra esse banco: 1959 testes, 0 falhas, 0 pulados.
- **Instalador 0.3.0** (`crm-juridico.mcpb`, 3,1 MB):
  - o manifesto foi validado;
  - aberto e ligado pelo stdio, o servidor responde como `crm-juridico 0.3.0`, com 11 ferramentas e as instruções de protocolo, e sem chave dá o aviso certo;
  - o servidor agora lê a versão do `package.json`, porque estava escrita à mão como 0.2.0.
  - Cópia em Downloads: `crm-juridico-0.3.0.mcpb`. O `.mcpb` fica fora do git (`.gitignore`).

## Pendente
- **Uso real:** a primeira peça pronta e o primeiro protocolo de verdade no Claude da Jessica. Reabrir o Claude Code ou instalar o `.mcpb` 0.3 no Desktop.
- **Obsidian:** peças protocoladas viram modelos candidatos. Aguarda o "sim" da Jessica para o CRM escrever em `Modelos de Peças/Protocoladas (do CRM)/`.
