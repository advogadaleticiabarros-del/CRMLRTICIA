---
name: assinaturas-saas
description: Assinaturas do CRM jurídico vendido pela Satelis - cadastrar escritório, liberar ou bloquear assinatura, gerar chave de licença, mudar preço ou plano, ver uso de IA e conferir por que uma cópia está só leitura. Use quando a Jessica falar em assinante, plano, preço, liberar, bloquear, licença, implantação ou escritório novo no CRM.
---

# Assinaturas do CRM jurídico (SaaS da Satelis)

## Quando usar
- Escritório novo vai testar ou assinar o CRM.
- Pagou: liberar. Não pagou: conferir a carência ou bloquear.
- Mudar preço, limite ou módulo de um plano.
- Uma cópia diz "só para consulta" ou "limite de IA" e alguém pergunta por quê.

**O CRM da Dra. Letícia não entra aqui.** Ele roda em "modo casa": sem `SAAS_LICENCA_*` no `.env`, sem licença e sem limite. Nunca coloque essas variáveis no `.env` de `/home/crmapp/app`.

## Onde fica cada coisa
| O quê | Onde |
|---|---|
| Painel (planos, preços, escritórios, chave) | Satelis Central → aba **Assinaturas** (https://central.179-199-128-68.sslip.io até o DNS de central.satelis.tech) |
| Regras (situação, carência, mensalidade, limites) | `SATELITES ORGANIZACAO/licenca.js` (testes em `test/licenca.test.js`) |
| Rotas da Central | `SATELITES ORGANIZACAO/assinaturas.js` (`/api/saas/*` com login; `POST /api/licenca` com o cabeçalho `X-Licenca`) |
| Tabelas da Central | `saas_planos`, `saas_modulos`, `saas_escritorios` (contêiner `satelis-central-mysql`) |
| Lado do CRM | `src/services/licencaSaas.ts` (regras), `licencaSaasMysql.ts` (banco, rede, trava, vagas), `usoIa.ts` (`chaveIa`, cota), `public/licenca.js` (aviso) |
| Custos e preços | `docs/pesquisas/2026-12-22-custos-e-precos-saas.md` |

## Regras que valem
- **Situações:**
  - escritório novo nasce **em teste por 14 dias**;
  - **ativo:** pago até a data marcada;
  - **em atraso:** até 10 dias depois do vencimento, com aviso e gravando normalmente;
  - **só leitura:** depois da carência, com o teste vencido ou bloqueado à mão;
  - **cancelado:** só leitura.
- **"Liberar"** marca ativo e pago por mais 1 mês (ou 1 ano, no ciclo anual), contando do vencimento atual se ainda não venceu.
- **Só leitura nunca apaga nem esconde dado.** Continuam funcionando o login, os webhooks e as pontes do tribunal e do Obsidian.
- **IA:** a chave é do escritório, no `.env` da cópia dele. O limite do plano conta todas as chamadas do mês, menos a Laya. Ao chegar no limite, a IA para até o dia 1º.
- **Usuários:** o limite conta só a equipe ativa. Cliente e parceiro do portal não ocupam vaga.
- **Central fora do ar:** a cópia segue com a última licença por 7 dias.

## Passo a passo
1. **Escritório novo:** aba Assinaturas → "+ Novo escritório" (nome, responsável, OAB, subdomínio, plano, módulos). Depois, "Abrir" → "Gerar chave".
2. **Ligar a cópia dele:** no `.env` da cópia do escritório:
   ```
   SAAS_LICENCA_URL=https://central.179-199-128-68.sslip.io
   SAAS_LICENCA_CHAVE=satl_...
   ```
   Reinicie a cópia. Em até 15 minutos, "Último contato" aparece na Central.
   *Ainda falta o script que cria a cópia (banco, PM2, nginx); por enquanto, essa parte é manual. Ver as pendências no ESTADO.*
3. **Pagou:** "Liberar" (sugere +1 mês; dá para trocar a data).
4. **Bloquear:** "Abrir" → "Bloquear". Para cancelar, mude a situação para "Cancelado".
5. **Preço de um plano:** "Planos e preços" → "Editar". O preço novo vale para todos os escritórios **sem** valor combinado.
6. **Desconto para um escritório:** "Abrir" → "Valor combinado por mês".

## O que pede o "sim" da Jessica
- Bloquear ou cancelar um escritório.
- Mudar o preço de um plano.
- Gerar chave nova para um escritório que já tem chave, porque a antiga para de valer na hora.
- Qualquer mudança no `.env` da cópia de um escritório.

## Como conferir
- **Testes da Central:** `cd "C:\Users\prosy\Desktop\PROJETOS\SATELITES ORGANIZACAO"; npm test`.
- **Testes do CRM:** `npm run build; node --test tests/licencaSaas.test.mjs`.
- **Ponta a ponta:** o roteiro de 22/12 sobe um MySQL descartável no Docker (`mysql:8.4`, URL com `?ssl={"rejectUnauthorized":false}`) e confere login, planos, escritório, chave, CRM recebendo a licença, bloquear, liberar e chave antiga invalidada (22 verificações). Ver o relatório `docs/contexto/relatorios/2026-12-22-assinaturas-saas.md`.
- **Cópia em só leitura:** na Central, veja a situação e o "Último contato" do escritório. Se o último contato tiver mais de 7 dias, o problema é rede ou chave, não pagamento.
