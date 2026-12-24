# Varredura completa do CRM (pente fino)

Feita em 23/12/2026 (pedido da Jessica: "destaque todos os erros [...] compare com outros do mercado [...] segurança [...] para que eu possa receber outros assinantes"). Fontes: o código da `main`, os registros de produção (só contagens, sem abrir dado de cliente), o registro do sistema operacional da VPS e sites dos concorrentes. Cada item virou cartão no Satelis Central (projeto `crm-leticia`).

## Resumo em 5 linhas

1. **Três falhas graves corrigidas hoje:** código malicioso pelo formulário do site (XSS), prova do backup que derrubava o CRM todo domingo e financeiro aberto pela API a estagiário, parceiro e comercial.
2. **Quatro rotinas do Google estão paradas** pela mesma causa: o aplicativo do Google está em "modo de teste" e a autorização vence a cada 7 dias. Só a Jessica resolve, no console do Google.
3. **A Dra. recebe ~1.800 andamentos por mês e só ~220 pedem decisão dela.** A aba nova "Precisa de você" mostra só esses.
4. **Os agentes trabalham, mas quase nada do que preparam é usado:** a Lívia tem 81 rascunhos parados e 4 enviados de 298. O gargalo é a aprovação, não a IA.
5. **Para vender a outros escritórios faltam 5 coisas:** permissões por módulo, tirar a Dra. do código (66 pontos em 38 arquivos), script de nova cópia, cobrança automática e termo de uso e LGPD.

## O que foi corrigido nesta varredura

| Problema | Gravidade | O que estava errado | Correção | Trava |
|---|---|---|---|---|
| XSS (código malicioso na tela) | Urgente | Nome de lead do site, nome do contato no WhatsApp, movimentações do tribunal e eventos do Google entravam no HTML sem escape. Quem pusesse `<img onerror=...>` no nome rodava código no navegador da equipe e levava a sessão (o token fica no `localStorage`). O ajudante `field()`, usado em ~300 formulários, também não escapava o valor. | `esc()` em `field()` e em cerca de 70 pontos de `public/app.js` e `assistente.js`; tirados 6 escapes duplos. | `tests/travasDeSeguranca.test.mjs` |
| Prova do backup derrubava o CRM | Urgente | A cópia passou de 1 GB. A prova semanal baixava o arquivo inteiro na memória e o sistema operacional matava o CRM (registro do kernel: 20/12, 03:36, 3 GB). Sem prova desde 22/11, sem aviso. E quando a prova falhava, a rotina era gravada como "ok". | Download e restauração em fluxo (só o comando atual fica na memória), limite de 90 min, falha vira erro crítico com aviso. | `tests/restoreFluxo.test.mjs` |
| Financeiro aberto pela API | Alta | O menu escondia o financeiro de estagiário, parceiro e comercial, mas as 13 rotas de dinheiro (extrato, cartão da casa, repasses, auditoria...) respondiam a qualquer papel da equipe. | `requireFinanceiro` (admin, advogado, staff). A Dra. e a Jessica não perdem nada. | `tests/permissaoFinanceiro.test.mjs` |
| Mensagem do WhatsApp na ficha errada | Alta (LGPD) | A mensagem recebida procurava o cliente só pelos 8 últimos dígitos: com dois clientes de DDD diferente e final igual, conversa e documentos iam para o outro. | Regra única em `src/utils/telefone.ts`: final e DDD iguais; DDD diferente não liga. Aplicada na entrada das mensagens. | `tests/telefoneMesmaPessoa.test.mjs` |
| Caractere invisível em duas regras | Alta | `briefingAudienciaRegras.ts:30` e `pjeJt/clientePjeJt.ts:67` tinham o caractere 0x08 no lugar de `\b`. O briefing não reconhecia RG, CPF e CNH, e o robô do PJe-JT não via a opção marcada do formulário. | Trocado por `\b`. | trava contra caractere de controle |
| Escritório virtual mostrava o que não existe | Média | 13 rotinas trabalhavam sem agente dono, então não apareciam nem quando davam erro (o Google parado não aparecia). O Dr. Fábio apontava a régua de cobrança desligada em 17/11. | Cada rotina com o seu agente. | `tests/escritorioRotinasDosAgentes.test.mjs` |
| Andamentos sem triagem | Alta | 1.749 de 1.796 andamentos do mês ficaram sem abrir. Os alertas antigos do DataJud só fecham quando o texto do DJEN bate nos 180 primeiros caracteres: 326 abertos, 10 resolvidos. | Regra fixa, sem IA: **para decidir** (218), **equipe** (50) ou **rotina** (1.528), medida nos dados reais. Aba "Precisa de você" primeiro, etiqueta com o motivo e botão "Marcar a rotina como lida". | `tests/quemPrecisaAgir.test.mjs` |

## Erros e riscos que ficam (cartões abertos)

### Segurança e LGPD
- **Parceiro e estagiário veem todos os clientes, documentos e WhatsApp pela API.** Os processos já filtram por papel (`src/routes/cases.ts:45`); clientes, documentos, leads e WhatsApp não. Para assinantes com equipe isto é obrigatório.
- **Repositório público no GitHub** (cartão #6, já existia). O código mostra as regras de negócio e o mapa de rotas.
- **Token de sessão no `localStorage`.** Qualquer XSS futuro leva a sessão. O caminho seguro é cookie `HttpOnly` + `SameSite`, com CSP que restrinja scripts; hoje a CSP não restringe por causa dos `onclick` inline.
- **Sem limite de envios em `/proposta/:token/aceitar` e `/sign/:token`.** O token é longo, então o risco é baixo; o formulário do site e o agendamento já têm limite (`tooMany`).

### Ligações entre módulos
- **Google parado em 4 rotinas** (agenda, e-mail dos tribunais, Gmail da parceria, pastas do Drive): 987 falhas da agenda por semana, a cada 10 minutos, com o mesmo erro `invalid_grant`. A rotina deveria parar de tentar e mostrar a faixa "Reconectar".
- **Duas filas para o mesmo andamento:** `movement_alerts` (antiga) e a Central de andamentos. A antiga deve fechar sozinha quando o andamento for tratado na Central, ou sair.
- **~30 cópias da regra do telefone** (`fim8` em 15 serviços). Só a entrada das mensagens usa a regra nova; as outras precisam trocar.
- **Rotina da outra conversa:** o ramo `feat/intimacao-na-hora` cria `mni:intimacoes`. Ao juntar na `main`, ponha essa rotina no agente Dra. Tereza (a trava nova acusa).

### Excesso de linhas e manutenção
- `public/app.js` tem **13.236 linhas** e 263 funções num arquivo só. Cada mudança visual arrisca quebrar outra tela, e é por isso que o XSS se espalhou. Proposta: dividir por tela (`clientes.js`, `financeiro.js`, `prazos.js`), como já foi feito com `escritorio.js`, `mesa.js` e `whatsapp.js`.
- `src/crons/index.ts` tem 959 linhas com todas as rotinas. Dividir por agente deixaria claro quem faz o quê.
- 32 avisos de lint (variáveis sem uso); nenhum erro.

## Agentes: o que falta para serem autônomos (até certo ponto)

Números dos últimos 7 a 30 dias em produção:

| Agente | Situação real | O que falta |
|---|---|---|
| Dra. Lívia (atendimento) | 298 rascunhos em todo o período: 4 enviados, 50 descartados, 163 trocados por outro, 81 parados. | O gargalo é aprovar. Proposta: **3 níveis de autonomia por assunto**, decididos pela Jessica. (1) Envia sozinha: endereço, horário, documentos pedidos, "recebemos". (2) Envia se ninguém mexer em 10 min, em horário comercial. (3) Sempre pede aprovação: valor, opinião jurídica, prazo. A regra "nenhuma mensagem a cliente sem consentimento" continua; o consentimento passa a ser dado por assunto, uma vez. |
| Comercial (Bianca, Felipe, Rafael, Otávio) | Nenhuma ação registrada em 7 dias; 11 leads em 90 dias (4 ganhos, todos do WhatsApp). | Pouco volume para julgar. Ligar a triagem da Lívia ao funil: colher os dados do caso, criar o lead e oferecer horário da agenda. Custo por canal precisa do gasto com anúncios lançado. |
| Dra. Helena (documentos) e Dr. Augusto (cálculos) | 16 e 3 ações em 7 dias. | Funcionam. Falta devolver ao cliente, com aprovação, o pedido do documento que veio ruim, e mostrar a planilha na ficha. |
| Dr. Lucas (sentenças) | 1 ação em 7 dias. | Com a aba "Precisa de você", ligar a leitura dele às sentenças e acórdãos da lista, com o prazo de recurso já calculado. |
| Dra. Paula (prazos) | 0 intimações examinadas por rodada nos registros recentes. | Normal após a fila zerada em 22/12. Conferir depois que os tribunais com senha voltarem (cartão #91). |
| Dr. Bento (backup) | A prova não rodava desde 22/11 e aparecia verde. | Corrigido hoje; conferir domingo, 27/12. |
| Enzo (estagiário) e Dra. Vera (citações) | Sem rotina própria; trabalham quando chamados. | Normal. |
| Dr. Tomás (testador) | Em construção. | Para receber assinantes, é ele quem impede que uma mudança piore um agente. Prioridade média. |

**Regra para crescer a autonomia sem risco:** cada agente ganha um "placar" (quantos rascunhos foram aceitos sem mudança nas últimas 4 semanas). Acima de 90%, a Jessica pode liberar aquele assunto para envio automático. Abaixo, volta para aprovação. É o mesmo princípio do Clio: o escritório define os critérios e a IA trabalha dentro deles.

## Escritório virtual: design e funções

O que existe: sala isométrica em SVG, 28 agentes por setor, quem trabalha digita, quem está parado circula, temas por data, gabinete da Dra., painel da IA.

Propostas (precisam de prévia aprovada antes, pela regra de 17/11):
1. **A sala mostra o que importa agora.** Balão sobre o agente com o número do que ele tem para a Dra.: "3 sentenças", "81 rascunhos", "Google parado". Clicar no balão abre a fila certa, e não só a ficha do agente.
2. **Estado honesto.** O agente com rotina falhando fica de pé, com placa vermelha e o motivo em português ("o Google pediu para reconectar"), com o botão que resolve.
3. **Mesa da Dra. como caixa única.** No gabinete: andamentos para decidir, rascunhos para aprovar, propostas para aprovar e prazos da semana, numa lista só, por urgência.
4. **Mais detalhe visual, sem trocar o estilo:** monitores com o gráfico do agente (fila subindo ou descendo), luz da sala conforme o horário, crachá com o placar de acerto e um quadro na parede com os números do dia.
5. **Leve no celular:** no celular, a sala vira lista de setores com o mesmo estado (sem SVG pesado).

## Comparação com o mercado

Boa parte vem dos próprios fornecedores; trate como alegação de venda.

| Recurso | Nosso CRM | Mercado |
|---|---|---|
| Leitura de publicações e andamentos | DJEN, MNI do TJES, DataJud, e-mail; agora com triagem "precisa de você". | Astrea automatiza andamentos e traduz comunicações para o cliente ([Aurum](https://www.aurum.com.br/blog/astrea-vs-projuris/)). |
| Atendente fora do horário | Lívia, em modo rascunho. | Clio Grow AI responde, colhe dados pelos critérios do escritório e confere conflito ([Clio](https://www.clio.com/about/press/grow-ai/), [LawNext](https://www.lawnext.com/2026/10/cliocon-2026-a-quick-wrap-up-of-everything-clio-announced-today-and-its-a-lot.html)). |
| Andamento para o cliente | Não há; portal com 0 clientes ativos. | Clio transforma a atividade do caso em atualização ao cliente e mostra a fase no portal ([Clio](https://www.clio.com/about/press/clio-new-connected-experience/)). |
| Peças e cálculos | Dossiê, calculista, verificador de citações, protocolo pelo Claude. | Astrea gera peças com revisão humana; ADVBOX cobra o agente de IA à parte ([Aurum](https://www.aurum.com.br/blog/astrea-vs-advbox/)). |
| Conexão com o Claude (MCP) | 33 ferramentas. | Clio e MyCase anunciaram conectores em 2026. |
| Registro do que a IA fez | `agente_acoes` e histórico de acessos. | Clio mostra 90 dias de atividade da IA e deixa desligar por escritório. |
| Preço | Proposto: R$ 197 / 397 / 697. | Projuris ADV Start desde R$ 79/mês sem financeiro ([Aurum](https://www.aurum.com.br/blog/astrea-vs-projuris/)); EasyJur Standard R$ 1.699/mês para 15 usuários ([EasyJur](https://easyjur.com/blog/planos-e-precos/), valores sem confirmação recente). |

**Onde já somos melhores:** peça bancária ponta a ponta (dossiê, cálculo em dobro e verificação de citação), dativo, financeiro da advogada com a casa separada e o Escritório virtual como vitrine. **Onde perdemos:** portal e atualização ao cliente, triagem do lead fora do horário, permissões por equipe e aplicativo de celular.

## Plano para receber assinantes, nesta ordem

1. **Segurança mínima de SaaS (2 a 3 dias):** matriz de permissões por módulo, sessão em cookie `HttpOnly`, repositório privado, termo de uso e LGPD por escritório.
2. **Tirar a Dra. do código (2 dias, cartão #70):** 66 linhas em 38 arquivos do servidor e 19 na tela viram "Dados do escritório" em Configurações.
3. **Nova cópia por script (1 dia, cartão #69)**, com a VPS dimensionada (hoje cabem 4 a 6; cartão #73).
4. **Cobrança e liberação automáticas no Asaas (cartão #71).**
5. **Primeira semana do assinante:** assistente de configuração (OAB, tribunais, WhatsApp, Google) e o Dr. Tomás testando os agentes antes de cada versão.
6. **Valor percebido:** atualização de andamento ao cliente com aprovação, portal com a fase do processo e a Lívia com autonomia por assunto.

## Para a Jessica decidir

- **Google:** publicar o aplicativo no console (Público-alvo → Publicar aplicativo) e reconectar agenda, e-mail dos tribunais e Gmail da parceria.
- **Lívia:** quais assuntos podem sair sem aprovação (lista proposta acima).
- **Escritório virtual:** aprovar a prévia antes de mexer no visual.
