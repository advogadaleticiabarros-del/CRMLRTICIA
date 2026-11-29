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
