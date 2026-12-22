# 22/12/2026: assinaturas do CRM jurídico (SaaS da Satelis)

## Pedido
Jessica: "vou escalar o CRM jurídico que fiz, preciso de um painel de admin, onde libero as assinaturas, preciso definir preços e planos [...] (sem ser o da Dra. Letícia, ele fica do jeito que está) [...] qual o meu custo hoje [...] qual o valor que deveria cobrar, qual o mínimo de quantidade de assinaturas, qual seria a implantação".

Ela decidiu em seguida:
- "cada escritório usa sua própria chave";
- "por enquanto vamos usar a mesma VPS";
- "pode praticar esses valores";
- "precisamos de limites para o uso da IA";
- "o software é meu, da Satelis, está cedido para ajuda no desenvolvimento".

## Feito
- **Estudo de custos e preços:** `docs/pesquisas/2026-12-22-custos-e-precos-saas.md`.
  - Uso real medido em produção: cerca de 18 mil chamadas de IA por mês.
  - Planos: Essencial R$ 197, Profissional R$ 397, Escritório R$ 697.
  - Implantação de R$ 990 a 2.990.
  - Equilíbrio com cerca de 6 assinantes; cerca de 23 para R$ 5.000 de retirada.
- **Satelis Central, aba Assinaturas** (projeto `Desktop\PROJETOS\SATELITES ORGANIZACAO`, commit local `2254278`, sem remoto), publicada na VPS:
  - planos e módulos editáveis, escritórios, Liberar e Bloquear, chave de licença, resumo de receita, custo e sobra;
  - `POST /api/licenca` para as cópias do CRM;
  - regras em `licenca.js`, rotas em `assinaturas.js`.
- **CRM** (este commit):
  - `src/services/licencaSaas.ts` (regras) e `licencaSaasMysql.ts` (banco, rede, trava, vagas);
  - `chaveIa()` e a cota em `usoIa.ts`, aplicadas em `aiAssistant`, `assistenteVozMysql`, `briefingAudienciaJob` e `whatsappTranscricao`;
  - trava de gravação e rota `GET /api/licenca` em `app.ts`;
  - limite de usuários em `routes/users.ts`;
  - aviso no topo da tela em `public/licenca.js`;
  - `iniciarLicencaSaas` em `index.ts`;
  - variáveis em `.env.example`.
- **Docs:** manual 13 (seção nova), 16 e 17; skill nova `.claude/skills/assinaturas-saas`.

## Verificado
- **Central:** 17 testes (13 de regras e 4 antigos) passando. Ponta a ponta com MySQL 8.4 descartável no Docker: 22 verificações aprovadas, incluindo a licença de verdade de ponta a ponta:
  - login com código de 6 dígitos;
  - planos e preços;
  - subdomínio repetido;
  - chave;
  - o CRM recebendo a licença;
  - bloquear deixa o CRM só leitura, liberar faz voltar a gravar;
  - chave errada ou antiga recusada;
  - histórico.
- **Tela no navegador** (Playwright, computador 1366 e celular 390): sem erro de JavaScript; três ajustes de layout feitos.
- **Produção da Central:** backup `banco-20261222-1727` antes de publicar; serviço ativo, `/api/saude` 200, `/api/licenca` com chave errada → 401; 3 planos e 4 módulos no banco; 0 escritórios.
- **CRM:** `tsc` ok, lint com 0 erros, 9 testes novos ok. `npm test`: 2.083 aprovados e 1 falha (`extensaoClaude.test.mjs`, manifesto). A falha vem de trabalho de outra sessão ainda sem commit (`crm_registrar_peticao`, `extensao-claude/`), que não entra neste commit.
- **Não verificado:** o CRM inteiro rodando como assinante (cópia com `.env` de licença), porque o script de criar a cópia ainda não existe. O modo casa no CRM da Dra. depende do CI e do deploy deste commit.

## Decisões e porquês
- **O painel fica na Satelis Central, não no CRM:** o software é da Satelis, e a Central já tem login com código de 6 dígitos e histórico.
- **"Modo casa" pela ausência das variáveis:** assim o CRM da Dra. não muda nada e não depende da Central.
- **Falta de pagamento deixa só leitura, nunca apaga nem esconde:** pela LGPD, e porque o escritório precisa ver os prazos.
- **Carência e tolerância:** 10 dias de carência depois do vencimento; 7 dias de tolerância com a Central fora do ar.
- **IA:** o limite conta chamadas (o CRM não mede tokens) e não conta a Laya. A chave fica no `.env` da cópia.
- **O `.env` é lido na hora:** o módulo é carregado antes de `config/env`, e ler na criação faria a cópia cair no modo casa.

## Pendente
- **Script de criar a cópia de um escritório:** banco num contêiner MySQL próprio dos assinantes, `.env`, PM2, nginx e certificado, mais o deploy para todas as cópias. Sem ele, o 1º assinante é montado à mão.
- **Capacidade da VPS (Jessica):** cabem 4 a 6 cópias (~2,4 GB livres). A partir daí, VPS nova.
- **Tirar a Dra. do código:** passar nome, OAB, domínio, telefones e timbrado para a configuração do escritório (~150 pontos, levantamento de 28/11). É preciso antes do 1º cliente real.
- **Cobrança automática:** Asaas recorrente que libera sozinho ao pagar. Hoje é "Liberar" à mão.
- **Chave de IA pela tela** (Configurações), em vez do `.env`.
- **Limite de usuários:** reativar um usuário ainda não confere a vaga, só criar.
- **Documentos (Jessica):** termo de cessão Satelis → escritório da Dra., contrato de assinatura e acordo de operadora de dados (LGPD).
- **DNS de central.satelis.tech** (já pendente na Central).

## Próxima sessão
Começar pelo script de criar a cópia de um assinante, com um escritório fictício num subdomínio de teste. Skills: `assinaturas-saas`, `codebase-design`, `verification-before-completion`.
