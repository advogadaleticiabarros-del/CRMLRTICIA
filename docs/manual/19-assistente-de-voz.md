# 19 · Assistente de voz

**Área:** Produtividade · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 29/11/2026 · **Versão:** 1.9 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dona do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

O botão redondo com a logo, no canto de baixo à direita, abre o **assistente de voz**, a **Ravena** (atalho **Alt+V**). Com o painel aberto, basta dizer **"Ravena"** e perguntar. Você pergunta falando, do seu jeito ("o que eu tenho amanhã?", "como está o caso da Maria?"), e ele responde em voz feminina, com os dados do CRM. Também dá para digitar. Ele **só consulta**: não grava, não muda nada e não manda mensagem a ninguém.

**Quem entende a pergunta é a IA** (desde 29/11, porque o interpretador por palavras-chave errava muito). Ela entende a frase do jeito que foi falada, escolhe as consultas do CRM (só leitura), lê o resultado e responde. Ela não inventa: só fala o que as consultas devolveram. Também lembra a conversa ("e ela tem prazo correndo?").

- **Custo:** GPT Luna sem raciocínio extra, cerca de 2 a 4 mil tokens por pergunta. Mil perguntas custam por volta de R$ 1.
- **Tempo:** cerca de 3 a 5 segundos por resposta.
- **Se a IA falhar**, sem chave ou fora do ar, responde o interpretador antigo por palavras-chave. Para desligar a IA: `VOZ_IA=0` no `.env`.

## Palavra de ativação: "Ravena"

Com o painel aberto, não precisa tocar em nada: **diga "Ravena"**.
- **"Ravena", pausa:** ela faz um som curto e ouve a pergunta.
- **"Ravena, o que eu tenho amanhã?", tudo de uma vez:** ela aproveita o que veio depois da palavra e responde direto.
- **Fechou o painel:** o microfone desliga. Para desligar a palavra, desmarque **Palavra "Ravena"** no rodapé; fica salvo no navegador.
- **Privacidade:** a palavra é reconhecida **dentro do computador** (Vosk, em português). Nada vai para a internet até "Ravena" ser dita; depois, só a pergunta vai ao servidor.
- **TV e conversas:** só vale o reconhecimento final da palavra, com confiança alta. Nos testes, a fala de um "jornal" nunca acordou a Ravena, nem uma pergunta comum sem a palavra.
- **Técnico:**
  - biblioteca `vosk-browser@0.0.8` (Apache 2.0), carregada da jsdelivr;
  - modelo `vosk-model-small-pt-0.3` (Apache 2.0, 32 MB), servido pelo próprio CRM em `/vendor/vosk/`, fora do git (`.gitignore`);
  - se o arquivo sumir do servidor, a tela usa a cópia pública do projeto vosk-browser;
  - o reconhecedor só conhece a palavra e "desconhecido"; o modelo grafa a pronúncia como "ravenna";
  - para reinstalar o modelo no servidor: `mkdir -p /home/crmapp/app/public/vendor/vosk && curl -sSL -o /home/crmapp/app/public/vendor/vosk/vosk-model-small-pt-0.3.tar.gz https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-pt-0.3.tar.gz && chown -R crmapp:crmapp /home/crmapp/app/public/vendor/vosk`.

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
| A receber (só admin) | "quanto tenho a receber este mês?", "quem está devendo?" | este mês; os números são os mesmos da tela A Receber (a receber, já recebido e vencido no período, total em aberto, atrasados por cliente, dativo disponível) |
| Contas a pagar (só admin) | "quais contas vencem amanhã?" | próximos 7 dias |

**Períodos que ele entende** (no sábado e no domingo, "esta semana" é a semana que começa):
hoje, amanhã, depois de amanhã, ontem, esta semana, semana que vem, este mês, mês que vem, um dia da semana ("sexta"), "dia 15", "dia 3 de dezembro", um mês ("janeiro") e "próximos N dias".

**Nome com erro de fala:** a busca de clientes é a mesma do assistente do WhatsApp, que tolera erro ("Maira" acha "Maria"). Se houver mais de uma pessoa com o nome, ele lista e pergunta de quem você está falando.

**Conversa:** ele lembra o último cliente. Depois de "como está o caso da Maria?", basta perguntar "e os prazos dela?".

## A animação: o orbe e as partículas desconstruídas

É o **orbe da ElevenLabs** (componente aberto, licença MIT), adaptado ao CRM: curvas de luz que giram e se deformam com a voz, **sem contorno**. Não há círculo nem borda: a luz se desfaz no fundo. O painel também não tem linhas nem caixas com borda. Quanto mais forte a voz, mais rápido as curvas se movem e mais o anel de luz cresce. Atrás dele há um halo na cor do momento.

Em volta do orbe, **partículas desconstruídas** se desprendem dele e se desfazem no espaço. Elas somem antes da beira da tela, sem quadrado nem limite.

| Reação | Cor | O que acontece |
|---|---|---|
| Inativo | dourado | a logo da Dra. Letícia no centro; o orbe respira devagar e solta uma poeira dourada |
| Mouse em cima | holográfico (violeta e verde-água) | as curvas aceleram; as partículas fogem do cursor |
| Ouvindo | ciano elétrico | as curvas seguem o volume do microfone; as partículas são puxadas de fora para dentro |
| Consultando o CRM | violeta e magenta | as partículas orbitam em espiral |
| Respondendo | âmbar e coral | as curvas pulsam e as partículas explodem para fora a cada palavra |

**Técnico:**
- Roda em WebGL2 (Chrome, Edge, Firefox e Safari recentes). Sem WebGL, aparece um orbe em gradiente que respira.
- É só uma camada com um shader, bem mais leve que as partículas de antes.
- A animação só roda com o painel aberto.
- O shader é o do arquivo `orb.tsx` de [github.com/elevenlabs/ui](https://github.com/elevenlabs/ui), levado de React/three.js para WebGL2 puro. Mudanças nossas:
  - textura de ruído gerada no navegador (o original baixa uma imagem do servidor da ElevenLabs);
  - fundo transparente para o painel escuro;
  - cores por reação;
  - volume real do microfone e da fala.
- O aviso da licença MIT está no topo do trecho, em `public/vozAssistente.js`.

## Voz

- **Ouvir:** funciona em **qualquer navegador**. Na primeira vez, o navegador pede para usar o microfone.
  - **Detector de voz humana (desde 29/11):**
    - usa o [ricky0123/vad](https://github.com/ricky0123/vad) (ISC), que roda o modelo **Silero VAD** em **WebAssembly** no navegador;
    - ele reconhece voz humana, e não só volume: começa a gravar quando você fala e para sozinho quando você termina;
    - som que não é voz (música, barulho, bipe) não aciona;
    - voz de longe (TV) precisa passar por uma certeza alta do modelo e por um volume bem acima do fundo, medido no começo; senão é ignorada e ele continua ouvindo;
    - o trecho de fala vai ao servidor, que transcreve com o Whisper da Groq e responde;
    - o detector carrega da CDN jsdelivr, com versões fixas, só quando o painel abre; se não carregar, valem os modos abaixo.
  - **Chrome e Edge:** reconhecimento de voz do próprio navegador, em português, de graça.
  - **Firefox, Safari e outros:** a tela grava a fala e para sozinha depois de cerca de 1 segundo de silêncio (máximo de 15 s); tocar na animação envia na hora. O servidor transcreve com o **Whisper da Groq**, o mesmo que já transcreve os áudios recebidos pelo CRM, e não usa a OpenAI. O custo é de centavos por mês, e o áudio não é guardado.
  - Se o reconhecimento do Chrome ou do Edge falhar (sem serviço), a tela passa sozinha a gravar e transcrever.
  - **Com TV ou outro som ligado:**
    - no modo de tocar, o assistente mede o barulho de fundo nos primeiros instantes e só conta como fala o som bem acima dele;
    - o ganho automático do microfone fica desligado, para não aumentar a TV nas pausas;
    - se houver 12 segundos de som sem pausa, ele entende que não é uma pergunta, descarta e pede para falar mais perto ou baixar o som.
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
- **Rotas** (`src/routes/voz.ts`):
  - `POST /api/voz/perguntar`, com `{ pergunta, contexto }`;
  - `POST /api/voz/falar`, com o áudio gravado no corpo e o contexto na URL; transcreve e responde, devolvendo também `pergunta`.

  As duas devolvem: Devolve:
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
| Fala e nada acontece no Firefox | (corrigido em 29/11) o reconhecimento do Firefox não devolvia texto | Agora o Firefox grava e o servidor transcreve; se repetir, ver o runbook |
| "O microfone está bloqueado" | Permissão negada | Cadeado da barra de endereço → Microfone → Permitir |
| Voz robótica | Navegador sem voz neural | Usar o Edge (Francisca Natural) ou escolher outra em "Voz" |
| Rodapé mostra "Canvas 2D" | Placa de vídeo ou navegador sem WebGPU | Funciona igual, com menos partículas |
| "Não encontrei nenhum cliente parecido" | Nome não reconhecido | Falar nome e sobrenome, ou o nº do processo |

## Changelog

| Data | Versão | O que mudou |
|---|---|---|
| 29/11/2026 | 1.0 | Primeira versão: voz nativa (ouvir e falar), interpretador próprio com IA só de reserva, partículas WebGPU com a logo, voz feminina neural |
| 29/11/2026 | 1.9 | Palavra de ativação "Ravena" (Vosk em português, no navegador), só com o painel aberto; aceita a pergunta junto com a palavra ou depois do som |
| 29/11/2026 | 1.8 | Detector de voz humana Silero VAD (WebAssembly, via ricky0123/vad) em todos os navegadores: ignora som que não é voz e voz de longe; o "segurar o microfone" foi retirado a pedido |
| 29/11/2026 | 1.7 | Financeiro com a mesma conta da tela A Receber (antes faltavam o recebido, o total em aberto e os atrasados por cliente). TV ao fundo: medição do ruído, ganho automático desligado e descarte de som sem pausa. A consulta escrita como texto pela IA passa a ser executada |
| 29/11/2026 | 1.6 | A IA passa a entender toda pergunta e a escolher as consultas (o interpretador por palavras-chave errava muito); ele fica de reserva. Partículas desconstruídas em volta do orbe, uma reação por estado |
| 29/11/2026 | 1.5 | Ouvir em qualquer navegador: Firefox e outros gravam a fala e o servidor transcreve (Whisper da Groq, rota `POST /api/voz/falar`), com filtro para as frases que o Whisper inventa no silêncio |
| 29/11/2026 | 1.4 | Sem limites (Jessica: "não quero limites, igual está aí, redondo em círculo"): o orbe perdeu o contorno redondo e se desfaz no fundo; o painel perdeu linhas e caixas com borda |
| 29/11/2026 | 1.3 | As partículas (Sinapse, Tear, Enxame) saíram: a Jessica achou amador (pontilhado, cortado num quadrado no Firefox). No lugar, o orbe da ElevenLabs (MIT), adaptado para WebGL2, com cor por reação e a logo no centro quando parado |
| 29/11/2026 | 1.2 | Três movimentos à escolha (Sinapse, Tear, Enxame), mais fluidos, e uma cor para cada reação (dourado, holográfico, ciano, violeta, âmbar/coral). Corrigido: a tela chamava `/voz/perguntar` sem o `/api` e mostrava "JSON.parse" em inglês (runbook) |
| 29/11/2026 | 1.1 | Conferido em produção com o banco real. Corrigido: "como está minha semana?" caía em "caso"; no domingo, "esta semana" era só o dia; as intimações falavam o tamanho da lista (30), e não o total (87); a voz lia o nº do processo dígito por dígito |

---
◀ [Pesquisa de Leis](18-pesquisa-de-leis.md) · [Visão geral](00-visao-geral.md) ▶
