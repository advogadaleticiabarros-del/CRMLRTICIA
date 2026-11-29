# 29/11/2026: assistente de voz do CRM

## Pedido
Jessica: "quero fazer um assistente de voz para o meu CRM em WebAssembly e/ou WebGPU, totalmente interativo, com voz, onde eu pergunto e ele responde com agilidade e inteligência; não precisa ser perguntas engessadas, ele tem que entender e buscar no banco a informação". Animação com micropartículas cor de ouro, que muda conforme a voz: inativo, falando, respondendo e com o mouse em cima.

Pedidos que chegaram depois, na mesma tarefa:
- "siga o nosso design system; quando estiver inativo, podem ser micropartículas no formato da logo da Dra. Letícia";
- "vá até o final e me entregue pronto [...] focar em economia, usar o menos possível a chave da OpenAI, tentar fazer nativo";
- "quero uma voz feminina, mais humanizada".

## Feito
- **Botão com a logo** no canto de baixo à direita (Alt+V). Abre um painel escuro (espresso e dourado do design system) com a animação, o texto ouvido, a resposta, as linhas de detalhe, o botão "Abrir caso", o campo para digitar e as opções (falar as respostas, conversa contínua, escolha da voz).
- **Voz nativa do navegador**, sem custo: reconhecimento em português (Chrome e Edge) e fala com voz feminina. A ordem é: neural Natural (Francisca, depois Thalita, no Edge), a voz do Google, a Maria do Windows. Voz masculina nunca é escolhida. A fala sai frase por frase, com pausa, e pode ser interrompida.
- **Interpretador próprio, sem IA** (`src/services/assistenteVoz.ts`):
  - entende o assunto: agenda, audiências, semana, prazos, caso, andamento, intimações, números, a receber, contas;
  - entende o período: hoje, amanhã, sexta, dia 15, semana que vem, mês que vem, próximos N dias;
  - acha o cliente pelo nome, com erro de fala (busca tolerante do assistente do WhatsApp), ou pelo nº do processo, mesmo falado com espaços;
  - lembra o último cliente da conversa ("e os prazos dela?");
  - nome ambíguo: lista as pessoas e pergunta de quem se fala.
- **IA só de reserva:** quando o interpretador não entende, o GPT Luna (esforço baixo) recebe só o texto da pergunta e devolve a classificação em JSON, que o código filtra. A resposta continua saindo do banco. Para desligar: `VOZ_IA_RESERVA=0`.
- **Banco** (`assistenteVozMysql.ts`): reaproveita as consultas do assistente do WhatsApp e da extensão do Claude. As consultas novas são três, todas só leitura: números do escritório, intimações a confirmar e processo pelo número.
- **Rota** `POST /api/voz/perguntar`:
  - só a equipe interna (parceiro e cliente não entram);
  - financeiro só para a admin;
  - compromissos pessoais só para a admin;
  - no máximo 30 perguntas por minuto.
- **Animação** (`public/vozAssistente.js`): simulação de partículas num compute shader WebGPU, com 26 mil partículas. Sem WebGPU, a mesma física roda em Canvas 2D com 4.200. Estados:
  - inativo: forma a logo, lida pixel a pixel de `logo-sem-fundo.png`, com o brilho do relevo dourado;
  - ouvindo: anel que pulsa com o volume real do microfone;
  - consultando: galáxia;
  - respondendo: onda circular que pulsa a cada palavra;
  - mouse em cima: as partículas fogem do cursor e giram em volta dele.

  O brilho se ajusta ao estado e ao tamanho da tela. A animação só roda com o painel aberto. Quem ativou "reduzir movimento" vê menos partículas.
- **Manual novo:** `docs/manual/19-assistente-de-voz.md`. Também atualizados: o mapa em `00-visao-geral`, o decision log e `docs/api/rotas.md`.

## Verificado
- **Em produção, com o banco real**, só leitura, sem chamar a OpenAI. Nove perguntas responderam entre 2 e 108 ms: agenda de amanhã, prazos, audiências, números, intimações, a receber, contas, semana e saudação. A rota sem login responde 401 e o script da tela é servido (200).
- **Os testes em produção acharam quatro erros, corrigidos e publicados no segundo commit:**
  - "como está minha semana?" caía em "caso";
  - no domingo, "esta semana" era só o próprio dia;
  - as intimações falavam o tamanho da lista (30), e não o total (87);
  - a voz lia o nº do processo dígito por dígito.
- `tests/assistenteVoz.test.mjs` (18 testes):
  - períodos;
  - frases soltas;
  - nome separado das palavras do pedido;
  - nº falado com espaços;
  - formatação para a voz;
  - agenda sem IA;
  - nome com erro de fala e "e os prazos dela?";
  - nome ambíguo;
  - andamento pelo nº;
  - financeiro só para admin;
  - IA só quando o CRM não entende;
  - IA fora do ar;
  - JSON da IA filtrado;
  - pergunta vazia;
  - os erros achados em produção (incluindo "minha semana" no domingo e o "e mais" das intimações, num terceiro commit).
- `tests/vozAssistenteFrontend.test.mjs` (4 testes): sintaxe, só a rota de leitura, WGSL e reserva em Canvas, ordem no `index.html`.
- **Suíte completa:** 1.715 passaram, 0 falhas (34 pulados dependem do banco e rodam no CI). Build e lint sem erros.
- **No navegador** (página de teste com o CRM simulado, Edge com WebGPU):
  - motor "WebGPU · 26.000 partículas", sem erro de shader;
  - prints da logo em partículas, do mouse em cima, de "consultando", da resposta e do celular (390 px);
  - no navegador sem WebGPU, a reserva em Canvas 2D funcionou.
- **Seletor de voz:** a voz masculina (Daniel) ficou fora da lista.
- **Não verificado:**
  - a fala e o reconhecimento de voz em si (o teste automático não tem microfone nem caixa de som);
  - as vozes "Natural" (só aparecem no Edge com o perfil da pessoa).

## Decisões e porquês
- **Sem WebAssembly:** não havia cálculo pesado no navegador que precisasse dele. O WebGPU faz a animação e o reconhecimento de voz nativo é grátis. Whisper local em WASM pesaria cerca de 75 MB por aparelho e seria mais lento.
- **IA só classifica, nunca responde:** é mais barato (cerca de 200 tokens), não manda dado do banco para fora e evita resposta inventada. Os números sempre vêm do banco.
- **Voz do navegador, e não a TTS da OpenAI:** custo zero e resposta instantânea. As vozes neurais do Edge já soam humanas.

## Pendente
- A Dra. testar no **Edge** (melhor voz) e dizer quais perguntas ele ainda não entende. Cada uma vira uma linha em `SINAIS` e um teste.
- Próximas ideias, se ela quiser:
  - ações por voz com confirmação (criar tarefa, marcar compromisso), seguindo a regra de nada enviar a cliente;
  - palavra de ativação ("Ei, CRM").

## Próxima sessão
Ler `docs/manual/19-assistente-de-voz.md`. Para ensinar pergunta nova, seguir "Para ensinar uma pergunta nova" no manual.

## Atualização (mesmo dia): três movimentos, cores por reação e erro do "JSON.parse"
- **Pedidos da Jessica:**
  - "as micropartículas estão engessadas; quero coisas fluidas, estilo sinapse, tear e enxame, para eu escolher";
  - "futurista, surreal, que vende pela aparência; mudanças de cores a cada reação";
  - "o idioma nativo e obrigatório é português (Brasil)";
  - "é algo que já existe, você não precisa inventar";
  - "procure alguma skill em skills.sh".
- **Erro em produção (print da Jessica no Firefox):** "JSON.parse: unexpected character". A tela chamava `/voz/perguntar` sem o `/api` (no nginx: `POST /voz/perguntar 404`).
  - Corrigido e publicado.
  - Teste novo confere o caminho da tela contra a rota do servidor.
  - Erro técnico do navegador (em inglês) não aparece mais na tela.
  - Incidente registrado no runbook.
- **Movimentos:**
  - **Sinapse:** rede de neurônios com impulsos de luz; o cursor vira um neurônio.
  - **Tear:** fios que tecem a logo.
  - **Enxame:** grãos com rastro.

  A escolha fica no rodapé do painel. A técnica é a conhecida para partículas na placa de vídeo: correnteza (curl noise), cada grão deslizando entre pontos vizinhos da logo e força de atração diferente para cada grão. Parada, a logo continua nítida.
- **Cores por reação:**

  | Reação | Cor |
  |---|---|
  | Inativo | dourado |
  | Mouse em cima | holográfico |
  | Ouvindo | ciano |
  | Consultando | violeta/magenta |
  | Respondendo | âmbar/coral |

  A troca é suave, com brilho holográfico, e o fundo segue a cor do momento.
- **skills.sh (pesquisado):**
  - `cazala/webgpu-skill` (guia de WebGPU) e `ultraui/webgl-particle-systems` (guia de partículas): ensinam a mesma técnica usada aqui (partículas na placa de vídeo, correnteza, rastros). Não foram instaladas, porque não trazem nada além do que já está no código.
  - O componente pronto "Voice Orb" (21st.dev, MIT) exige chave da plataforma e não mostra o código; ficou de fora.
- **Português:**
  - reconhecimento em `pt-BR`;
  - só vozes `pt-BR` femininas;
  - textos da tela em português;
  - erros técnicos trocados por mensagem em português.
- **Verificado:**
  - no Edge com WebGPU (26.000 partículas): prints dos três movimentos parados e com o mouse em cima, e da Sinapse consultando (violeta) e respondendo (coral);
  - a página de teste agora recusa caminho sem `/api`;
  - suíte completa sem falhas.

## Atualização 2: orbe da ElevenLabs no lugar das partículas
- **Jessica:** "não ficou bom, está péssimo". Ela respondeu às perguntas:
  - referência: **orbe da ElevenLabs**;
  - problemas: parecia pontilhado, cores feias, lento/travando, sem cara futurista ("travado em uma única linha, parecendo amador; quero movimento, curvas ao falar, arte, estrutura de fato");
  - print do Firefox: o Enxame cortado num quadrado.
- **Feito:**
  - as partículas e a escolha de movimento saíram;
  - entrou o shader do componente Orb de github.com/elevenlabs/ui (MIT), adaptado para WebGL2 puro, com o aviso da licença no código;
  - textura de ruído gerada no navegador;
  - modo escuro com fundo transparente;
  - halo na cor do momento;
  - cor por reação (dourado, holográfico, ciano, violeta, âmbar/coral);
  - logo da Dra. no centro quando parado;
  - volume real do microfone e da fala movendo as curvas.
- **Verificado:**
  - prints no **Firefox** (o navegador dela) e no Edge, sem erro no console: parado com a logo, mouse em cima, ouvindo, consultando, respondendo;
  - suíte completa sem falhas.
- **Não verificado:** o movimento em si visto por pessoa (os prints são quadros parados).

## Atualização 3: sem limites
- **Jessica:** "não quero limites" / "igual está aí, redondo em círculo".
- **Feito:**
  - o orbe perdeu o contorno: a área cresceu, a luz se desfaz do meio para fora e o véu escuro saiu;
  - o painel perdeu linhas e contornos (lista de detalhes, sugestões, campo de digitar, botão de fechar, seletor de voz), que agora só têm um fundo levemente mais claro.
- **Verificado:** prints no Firefox, parado com a logo, ouvindo e respondendo com o painel completo; sem círculo nem bordas, sem erro no console.

## Atualização 4: ouvir no Firefox
- **Jessica:** "não está funcionando, estou falando mas ela não está me dando a resposta".
- **Diagnóstico:** nenhum `POST /api/voz/...` chegou ao servidor depois da correção do `/api`. O reconhecimento de voz do Firefox abre o microfone e não devolve texto.
- **Feito:**
  - reconhecimento do navegador só no Chrome e no Edge;
  - no Firefox e nos outros, a tela grava, para sozinha no silêncio e manda para `POST /api/voz/falar`, que transcreve com o Whisper da Groq (sem OpenAI, centavos por mês; o áudio não é guardado) e responde na mesma chamada;
  - filtro para as alucinações do Whisper no silêncio.
- **Verificado:**
  - no Firefox de teste com microfone simulado: grava, percebe a fala e envia 55 KB de `audio/webm` para `/api/voz/falar`;
  - testes novos (rota, filtro de alucinação, escolha do modo);
  - suíte completa: 1.720 passaram, 0 falhas.

## Atualização 5: IA no entendimento e partículas desconstruídas
- **Jessica:** "o entendimento está péssimo, e eu gosto de partículas desconstruídas; por que não está conseguindo me ajudar com isso?"
- **Entendimento:**
  - a IA (GPT Luna) entende toda pergunta, escolhe as consultas do CRM (só leitura; financeiro só para admin) e responde com os dados, lembrando a conversa;
  - o interpretador antigo ficou de reserva.
  - **Achado em produção:** a primeira versão caía sempre na reserva, porque a OpenAI recusa ferramentas com o raciocínio padrão. Com `reasoning_effort: 'none'` funcionou (é também o modo mais rápido e barato).
- **Verificado em produção** (banco real, sem dados pessoais aqui): seis perguntas soltas, todas entendidas, de 3 a 5 s cada:
  - "o que tá rolando amanhã";
  - "tem algo urgente hoje?";
  - "o processo da Valci teve novidade?";
  - "e ela tem prazo correndo?" (entendeu "ela");
  - "quantas audiências até sexta";
  - "qual cliente tá devendo mais?".
- **Partículas desconstruídas** em volta do orbe:
  - parado: poeira dourada;
  - ouvindo: puxadas para dentro;
  - consultando: em espiral;
  - respondendo: explodem para fora;
  - mouse: fogem do cursor.

  Elas somem antes da beira. Prints no Firefox: parado, ouvindo, respondendo.
- **Testes:** 8 novos do agente (ferramentas por perfil, recusa do financeiro, memória, limite de rodadas, JSON) e 1 da tela.

## Atualização 6: texto técnico na tela ao perguntar do financeiro
- **Print da Jessica:** a tela mostrou `functions.areceber{...}` e um JSON, e a IA perguntou "receber ou pagar?".
- **Corrigido:**
  - consultas escritas como texto agora são executadas;
  - só o JSON com "fala" é lido;
  - texto técnico nunca é falado;
  - pergunta ampla busca tudo.
- Runbook atualizado; 3 testes novos com o texto do print.

## Atualização 7: valores da tela A Receber e a TV ao fundo
- **Jessica:**
  - "não acha os valores corretos a receber, não mostra os atrasados";
  - "não está consultando e cai o tempo todo";
  - "tem que pegar a minha voz em primeiro plano, está ouvindo a televisão".
- **Achados:**
  - a conta usada era a do WhatsApp (R$ 1.030 contra R$ 1.430 da tela, sem o recebido, sem o total em aberto e sem os atrasados por cliente);
  - no nginx, dezenas de gravações curtas com "não entendi": era a TV.
- **Feito:**
  - financeiro com a mesma conta da tela, mais os atrasados por cliente;
  - a IA sempre cita os atrasados;
  - medição do ruído de fundo, ganho automático desligado e descarte de 12 s de som sem pausa;
  - **segurar o microfone para falar**.
- **Verificado no Firefox de teste:**
  - som contínuo de fundo não foi enviado e apareceu o aviso.

## Atualização 8: projetos estilo Jarvis e o detector de voz humana
- **Jessica:**
  - "não quero segurar microfone, não foi isso que eu pedi": o segurar foi removido;
  - "procure no GitHub algum projeto estilo Jarvis para usarmos algumas coisas".
- **Pesquisa no GitHub:**
  - os repositórios chamados "Jarvis" são pequenos e sem manutenção (o maior, com 145 estrelas, é um app Python de desktop);
  - as peças maduras que os bons assistentes usam são: ricky0123/vad (2 mil estrelas, detector de voz no navegador), openWakeWord (3 mil, palavra de ativação), RealtimeSTT (10 mil), pipecat (17 mil) e livekit agents (15 mil), estes dois de servidor.
  - O projeto Ravena/Jarvis da Jessica (`jarvis-nucleo`) usa o Porcupine da Picovoice, que exige chave e licença comercial e só roda em Node; não serve para o navegador.
- **Usado:** ricky0123/vad, com o Silero VAD em WebAssembly, em todos os navegadores. Ele reconhece voz humana, ignora som que não é voz e exige certeza alta e volume acima do fundo (TV de longe fica de fora).
- **Verificado:**
  - Firefox com som simulado que não é voz: não disparou ("Não ouvi nada");
  - Edge com a frase falada em português como microfone: detectou a voz, encerrou sozinho e enviou 4,7 s de áudio WAV a `/api/voz/falar`.
- **Pendente** (decisão dela): palavra de ativação ("Ei, Letícia" ou outra) com o openWakeWord, para ouvir sem tocar. Exige treinar um modelo para a palavra em português.

## Atualização 9: palavra de ativação "Ravena"
- **Jessica:** "quero uma palavra de ativação" → escolheu **Ravena**, **só com o painel aberto**.
- **Escolha técnica:** Vosk no navegador (Apache 2.0), modelo em português de 32 MB servido pelo CRM. openWakeWord ficou de fora (modelos prontos não comerciais; treinar exigiria dados sintéticos), e Porcupine também (chave e licença paga).
- **Testes determinísticos** (áudio tocado direto no reconhecedor, voz Maria do Windows), no Firefox e no Edge:
  - "Ravena": acordou 3 de 3, confiança 1,00;
  - fala de "jornal da TV": nunca acordou no resultado final (só no parcial, que é ignorado);
  - pergunta comum sem a palavra: não acordou;
  - no painel: TV ignorada; "Ravena" e pausa → som e pergunta enviada; "Ravena, quais prazos vencem esta semana?" de uma vez → o trecho enviado foi transcrito pelo Whisper de produção como "Quais prazos vencem esta semana?".
- **Achados no caminho:**
  - o modelo grafa a palavra como "ravenna";
  - os tempos das palavras "desconhecidas" cortavam a frase (0,8 s de 2 s), por isso o fim da fala passou a ser medido pelo volume do áudio guardado.
- **Servidor:** modelo em `/home/crmapp/app/public/vendor/vosk/` (fora do git); reinstalação no manual 19.
- **Não verificado:** a voz real da Jessica na sala dela (os testes usaram voz sintética).
