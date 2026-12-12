# Extensão do CRM jurídico para o Claude (Desktop e Code)

Liga o Claude de cada pessoa da equipe ao CRM. Com ela, o Claude:
- reconhece sozinho o caso pelo número do processo ou pelo nome do cliente;
- traz os prazos abertos e as últimas movimentações antes de redigir;
- responde "o que tenho esta semana";
- **registra no CRM o que você produz**: pasta para protocolo, protocolo, prazo cumprido, tarefas, movimentações, cadastro, e envia as peças e documentos do computador para a ficha do cliente;
- faz no CRM tudo o que a sua tela faz, com as suas permissões.

**Versão 0.3 (11/12/2026): lê, grava, prepara as peças e leva ao protocolo.**

## O que pede o seu "sim"
O CRM recusa sem confirmação, e o Claude pergunta antes:
- excluir qualquer registro;
- gravar no financeiro (lançamento, baixa, parcela, repasse, acordo);
- mexer em usuários, backup ou configurações;
- enviar mensagem a cliente (WhatsApp ou e-mail).

Ficam fora do alcance do Claude: login, senhas, segurança e as chaves do Claude.
Tudo o que ele grava fica no histórico de Acessos como "claude ...".

## Sem instalar: conector pelo login (desde 30/11/2026)
No Claude (Desktop, navegador ou celular): Configurações → Conectores → **Adicionar conector personalizado** → cole `https://crm.advogadaleticiabarros.com.br/mcp` → entre com o login do CRM → **Autorizar**.
No Claude Code: `claude mcp add --transport http --scope user crm-juridico https://crm.advogadaleticiabarros.com.br/mcp` e depois `/mcp` para entrar.
As ferramentas são as deste pacote (`FERRAMENTAS_CONECTOR`), rodando no servidor do CRM. A diferença: o conector não lê arquivos do computador. Ele guarda o texto das peças com `crm_guardar_documento`. Para mandar PDF, DOCX ou print do computador, use a extensão abaixo.

## Peças bancárias sem reler documentos (desde 11/12/2026)
- `crm_plano_do_cliente`: quais contratos do cliente vão em cada ação (um banco e uma tese por ação) e o que está sem ação. Não usa IA nem PDF.
- `crm_dossie_da_peca`: a peça preparada pelo CRM, pronta para o Claude redigir. Traz:
  - a ficha de fatos;
  - só os contratos do banco e da tese da ação;
  - os cálculos;
  - o modelo, os fundamentos verificados e as regras da Dra.

O CRM lê os documentos do cliente uma vez só, e essa leitura serve para todas as ações dele. Se a primeira leitura passar de 45 s, a ferramenta responde "preparando" e o Claude chama de novo em cerca de 1 minuto.

## Da peça pronta ao protocolo (desde 11/12/2026)
- **Peça pronta**, dita de qualquer jeito ("pronta", "final", "pode protocolar"...): `crm_preparar_protocolo`.
  - Guarda a versão final no papel timbrado, padroniza os nomes e move a ação para Aguardando protocolo.
  - Na extensão, grava a pasta do kit em `Downloads\Protocolo - <cliente> x <banco>` (sem ponto no fim do nome), com os arquivos renomeados e na ordem.
- **Print do protocolo:** `crm_registrar_protocolo`.
- **Regras do escritório para ação bancária** (14 seções, da chegada dos documentos ao protocolo): `crm_regras_acao_bancaria`, texto em `server/regrasAcaoBancaria.js`. O Claude chama antes de analisar contratos, redigir, montar o kit ou protocolar.
  - Põe a ação em Protocolado, com o número, e guarda o comprovante no caso.
  - O CRM lança a entrada da parceria quando houver e liga o monitoramento.
  - O Claude informa quantas ações da mesa do cliente faltam.
- **Pelo conector por login:** o kit fica no CRM para baixar, e o print vai como texto transcrito.

## Como instalar no Claude Desktop
1. **No CRM:** Configurações → **Claude (extensão)** → dê um nome (ex.: "Claude do notebook") → **Gerar chave** → **Copiar**. A chave aparece uma vez só.
2. **No Claude Desktop:** abra o arquivo `crm-juridico.mcpb` (dois cliques) e confirme a instalação.
3. Nas configurações da extensão, cole a chave em **"Chave do CRM"**. O endereço já vem preenchido.
4. **Privacidade (plano Pro individual):** em Configurações → Privacidade do Claude, desligue o uso das conversas para treinar modelos. Os dados são de clientes.
5. Teste no Claude: *"o CRM está conectado?"* e depois *"o que tenho esta semana?"*.

## Como ligar no Claude Code
Gere uma chave (passo 1 acima) e rode no terminal, trocando `SUA_CHAVE`:
```sh
claude mcp add crm-juridico --scope user -e CRM_URL=https://crm.advogadaleticiabarros.com.br -e CRM_CHAVE=SUA_CHAVE -- node C:/Users/prosy/CRMLRTICIA/extensao-claude/server/index.js
```
Antes, uma vez: `cd extensao-claude && npm install --omit=dev`. Abra uma sessão nova e confira com `/mcp`.
Cada perfil do Claude Code guarda os MCPs à parte: repita em cada perfil, de preferência com uma chave para cada um.

Trocou de computador ou perdeu o notebook? Revogue a chave no CRM. Ela para de funcionar na hora.

## Como funciona
- `server/index.js`: servidor MCP local (stdio), aberto pelo Claude.
- `server/ferramentas.js`: as ferramentas. Leitura: `crm_quem_sou`, `crm_minha_semana`, `crm_identificar_caso`, `crm_resumo_caso`, `crm_plano_do_cliente`, `crm_dossie_da_peca`, `crm_rotas` (mapa da API, com a trava de cada rota). Gravação: `crm_chamar` (qualquer rota da API), `crm_preparar_protocolo`, `crm_registrar_protocolo` e `crm_enviar_arquivo` (arquivo do computador para os documentos do cliente).
- `server/instrucoes.js`: o "manual do escritório" que o Claude segue (identificar o caso sozinho, registrar sem pedir, não inventar, pedir o sim antes do que é sensível).
- `server/crm.js`: chama a API do CRM com a chave (`Authorization: Bearer crm_...`); manda `X-Claude-Confirmado: sim` só quando a pessoa confirmou.
- No CRM:
  - `src/middleware/auth.ts`: a chave vale na API inteira, com as permissões da pessoa;
  - `src/services/acessoClaude.ts`: a trava (o que passa, o que pede confirmação, o que é bloqueado, e o envio de mensagem a cliente);
  - `src/routes/claude.ts`: consultas próprias (`/api/claude/*`, inclusive `/rotas`);
  - `src/services/chavesClaude.ts`: regra das chaves (só o hash fica no banco).

## Gerar o arquivo instalável
```sh
cd extensao-claude
npm install --omit=dev
npm run validate
npm run pack        # gera crm-juridico.mcpb (não vai para o git)
```

## Próximos passos
- Resumo diário para a Jessica do que o Claude registrou.
- "Desfazer" a última gravação do Claude.
- Casos parecidos já protocolados pela Dra. como base para a peça.
