# 19 · Assistente de voz

**Área:** Produtividade · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 29/11/2026 · **Versão:** 1.2 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dona do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

O botão redondo com a logo, no canto de baixo à direita, abre o **assistente de voz** (atalho **Alt+V**). Você pergunta falando, do seu jeito ("o que eu tenho amanhã?", "como está o caso da Maria?"), e ele responde em voz feminina, com os dados do CRM. Também dá para digitar. Ele **só consulta**: não grava, não muda nada e não manda mensagem a ninguém.

Para economizar, quem entende a pergunta é o próprio CRM, sem IA. A IA da OpenAI só entra quando o CRM não entende, e mesmo assim só para classificar a pergunta. Nenhum dado do banco vai para ela.

## O que dá para perguntar

| Assunto | Exemplos | Período padrão |
|---|---|---|
| Agenda | "o que eu tenho amanhã?", "e na sexta?", "minha agenda dia 15" | hoje |
| Audiências | "tenho audiência essa semana?" | próximos 30 dias |
| Semana | "como está minha semana?" | até domingo |
| Prazos | "quais prazos vencem esta semana?", "prazos da Maria", "e os prazos dela?" | próximos 7 dias, mais os atrasados |
| Caso | "como está o caso da Maria Aparecida?", "Maria Aparecida", nº do processo | — |
| Andamento | "teve andamento no processo do João?", "andamento do processo 5001234…" | última movimentação |
| Intimações | "tem intimação para confirmar?" | — |
| Números | "quantos clientes temos?", "panorama do escritório" | hoje |
| A receber (só admin) | "quanto tenho a receber este mês?", "quem está devendo?" | este mês |
| Contas a pagar (só admin) | "quais contas vencem amanhã?" | próximos 7 dias |

**Períodos que ele entende** (no sábado e no domingo, "esta semana" é a semana que começa):
hoje, amanhã, depois de amanhã, ontem, esta semana, semana que vem, este mês, mês que vem, um dia da semana ("sexta"), "dia 15", "dia 3 de dezembro", um mês ("janeiro") e "próximos N dias".

**Nome com erro de fala:** a busca de clientes é a mesma do assistente do WhatsApp, que tolera erro ("Maira" acha "Maria"). Se houver mais de uma pessoa com o nome, ele lista e pergunta de quem você está falando.

**Conversa:** ele lembra o último cliente. Depois de "como está o caso da Maria?", basta perguntar "e os prazos dela?".

## A animação: três movimentos e uma cor para cada reação

**Movimento** (escolha no rodapé do painel; fica salvo no navegador):
- **Sinapse:** uma rede de neurônios ligados por fios, com impulsos de luz correndo de um a outro. Com voz, a rede dispara mais. O cursor vira um neurônio e se liga aos que estão perto.
- **Tear:** fios de luz que tecem os traços da logo e ondulam como uma trama quando ele ouve ou fala.
- **Enxame:** um enxame de grãos com rastro de movimento, que circula como uma revoada.

Nos três, nada fica parado: cada grão desliza entre pontos vizinhos da logo e é levado por uma correnteza que muda com o tempo.

**Cor de cada reação** (troca suave, com um brilho holográfico que corre pela forma):

| Reação | Forma | Cor |
|---|---|---|
| Inativo | a logo da Dra. Letícia, respirando | dourado |
| Mouse em cima | as partículas fogem do cursor e giram em volta dele | holográfico (perolado, ciano e violeta) |
| Ouvindo | anel que pulsa com o volume do microfone | ciano elétrico |
| Consultando o CRM | galáxia girando | violeta e magenta |
| Respondendo | onda circular que acompanha a fala | âmbar e coral |

O fundo do painel ganha um leve tom da cor do momento.

**Motor:** no Chrome e no Edge a animação roda em **WebGPU**, com cerca de 26 mil partículas calculadas na placa de vídeo. A rede da Sinapse e os fios do Tear são desenhados numa segunda camada, por cima. Sem WebGPU, a mesma física roda em Canvas 2D, com cerca de 4 mil partículas. O canto de baixo do painel mostra qual está em uso. A animação só roda com o painel aberto, para não gastar bateria. Quem ativou "reduzir movimento" no sistema vê menos partículas, mais lentas.

## Voz

- **Ouvir:** reconhecimento de voz do próprio navegador, em português. Funciona no **Chrome e no Edge**; no Firefox e no Safari, digite a pergunta. Na primeira vez, o navegador pede para usar o microfone.
- **Falar:** voz do próprio navegador, sem custo. Ele escolhe sozinho uma voz **feminina** e nunca uma masculina, nesta ordem:
  1. vozes neurais ("Natural"), por exemplo Francisca e Thalita no Edge;
  2. a voz do Google, no Chrome;
  3. a Maria, do Windows.

  A **melhor voz é a do Edge** (Francisca Natural). Para trocar: "Voz", no rodapé do painel (fica salvo no navegador).
- A fala sai frase por frase, com pausa curta entre elas. Tocar na animação enquanto ele fala interrompe a resposta.
- **Opções no rodapé:**
  - "Falar as respostas": desligada, ele só mostra o texto.
  - "Conversa contínua": depois de responder, ele volta a ouvir sozinho.

## Quem usa e o que vê

- Equipe interna: admin, advogado, estagiário, staff e comercial. **Parceiro externo e cliente não veem o botão**, e a rota recusa (mesma regra do WhatsApp, por LGPD).
- A receber e contas a pagar só aparecem para a **admin**.
- Compromissos pessoais da agenda (pessoal, remédio, recado) só aparecem para a admin.
- Respostas sem CPF, telefone ou endereço (reaproveitam as consultas da extensão do Claude).
- No máximo 30 perguntas por minuto por pessoa.

## Como funciona (técnico)

- **Tela:** `public/vozAssistente.js` (botão, painel, voz, animação WebGPU/Canvas) e o bloco "Assistente de voz" no fim de `public/styles.css`, com as cores do design system (`--ink`, `--gold`, `--gold-soft`, `--gold-bright`).
- **Rota:** `POST /api/voz/perguntar` (`src/routes/voz.ts`), com `{ pergunta, contexto }`. Devolve:
  - `fala`: o texto falado;
  - `detalhes`: as linhas mostradas na tela;
  - `links`: atalhos para abrir o caso;
  - `contexto`: o último cliente e caso;
  - `entendeu`: `crm`, `ia` ou `nao`.
- **Interpretador e respostas:** `src/services/assistenteVoz.ts`, código puro com 18 testes em `tests/assistenteVoz.test.mjs`. As funções:
  - `interpretar()`: assunto, período, nome e nº do processo;
  - `lerPeriodo()`: as datas;
  - `criarAssistenteVoz()`: monta a resposta com o banco injetado.
- **Banco:** `src/services/assistenteVozMysql.ts`. Reaproveita as consultas do assistente do WhatsApp (agenda, prazos, andamento, a receber, contas) e as da extensão do Claude (casos e resumo do caso). As consultas novas são três: números do escritório, intimações a confirmar e processo pelo número. A lista de clientes fica 1 minuto em memória.
- **Reserva com IA:** quando o interpretador não entende, `promptClassificacao()` manda só a pergunta ao GPT Luna, com esforço baixo e cerca de 200 tokens. A resposta é JSON, filtrado por `lerClassificacao()`, que descarta assunto desconhecido. Para desligar a reserva: `VOZ_IA_RESERVA=0` no `.env`.
- **Para ensinar uma pergunta nova:**
  1. inclua a palavra em `SINAIS` (e em `VOCAB`, para não virar nome de cliente) em `assistenteVoz.ts`;
  2. crie a resposta em `executar()`;
  3. escreva um teste.

## Problemas comuns

| Sintoma | Causa | O que fazer |
|---|---|---|
| "Este navegador não reconhece voz" | Firefox ou Safari | Usar Chrome ou Edge, ou digitar |
| "O microfone está bloqueado" | Permissão negada | Cadeado da barra de endereço → Microfone → Permitir |
| Voz robótica | Navegador sem voz neural | Usar o Edge (Francisca Natural) ou escolher outra em "Voz" |
| Rodapé mostra "Canvas 2D" | Placa de vídeo ou navegador sem WebGPU | Funciona igual, com menos partículas |
| "Não encontrei nenhum cliente parecido" | Nome não reconhecido | Falar nome e sobrenome, ou o nº do processo |

## Changelog

| Data | Versão | O que mudou |
|---|---|---|
| 29/11/2026 | 1.0 | Primeira versão: voz nativa (ouvir e falar), interpretador próprio com IA só de reserva, partículas WebGPU com a logo, voz feminina neural |
| 29/11/2026 | 1.2 | Três movimentos à escolha (Sinapse, Tear, Enxame), mais fluidos, e uma cor para cada reação (dourado, holográfico, ciano, violeta, âmbar/coral). Corrigido: a tela chamava `/voz/perguntar` sem o `/api` e mostrava "JSON.parse" em inglês (runbook) |
| 29/11/2026 | 1.1 | Conferido em produção com o banco real. Corrigido: "como está minha semana?" caía em "caso"; no domingo, "esta semana" era só o dia; as intimações falavam o tamanho da lista (30), e não o total (87); a voz lia o nº do processo dígito por dígito |

---
◀ [Pesquisa de Leis](18-pesquisa-de-leis.md) · [Visão geral](00-visao-geral.md) ▶
