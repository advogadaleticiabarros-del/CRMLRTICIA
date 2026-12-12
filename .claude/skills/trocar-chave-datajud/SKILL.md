---
name: trocar-chave-datajud
description: Trocar a chave pública do DataJud (CNJ) no servidor quando a sincronização de processo dá "DataJud HTTP 401". Use quando aparecer "DataJud HTTP 401", "datajud não deixa sincronizar" ou todo processo falhar no DataJud a partir de um mesmo horário.
---

# Trocar a chave do DataJud

O CNJ troca a chave pública da API do DataJud sem aviso. A chave fica só no `.env` da VPS, na variável `DATAJUD_API_KEY`, lida por `src/services/datajud.ts`. Ela nunca vai para o git.

## 1. Confirmar que é a chave (só leitura)
Na VPS, em `/home/crmapp/app`, leia as credenciais do banco no `.env` com `grep` (não use `source .env`: a linha `EMAIL_FROM` quebra o shell). Depois:
```sql
SELECT DATE(executed_at) d, LEFT(message,40) m, COUNT(*) FROM monitoring_logs
 WHERE source='datajud' AND executed_at > NOW() - INTERVAL 6 DAY GROUP BY 1,2 ORDER BY 1;
```
- **Só `DataJud HTTP 401`** a partir de um horário: é a chave. Siga.
- **`HTTP 429` ou timeout salteados:** é a fila do CNJ cheia, não a chave. Ver o runbook de 23/11/2026 (`freioDataJud.ts`).

## 2. Pegar a chave nova
A página https://datajud-wiki.cnj.jus.br/api-publica/acesso/ recusa leitor automático (403). Peça à pessoa para abrir a página e colar o texto depois de "APIKey" (termina em `==`). É pública, não é senha. Não use chave copiada de blog: várias estão vencidas.

## 3. Testar antes de trocar
```bash
curl -s -o /dev/null -w "%{http_code}\n" -m 60 -X POST https://api-publica.datajud.cnj.jus.br/api_publica_tjes/_search \
  -H "Authorization: APIKey <CHAVE>" -H "Content-Type: application/json" -d '{"size":1,"query":{"match_all":{}}}'
```
Precisa dar `200`.

## 4. Trocar e reiniciar
Mexe no `.env` de produção: faça só com a chave que a pessoa mandou na conversa, e com backup.
```bash
cd /home/crmapp/app
cp -p .env /root/backups/env-antes-chave-datajud-AAAAMMDD
sed -i "s|^DATAJUD_API_KEY=.*|DATAJUD_API_KEY=<CHAVE>|" .env
sudo -u crmapp pm2 restart crm-juridico --update-env
```

## 5. Conferir
```bash
sudo -u crmapp node -e 'require("dotenv").config(); require("./dist/services/datajud.js").consultarProcessoDataJud("<nº de um processo do TJES>").then(r=>console.log(r.found, r.error, (r.movements||[]).length))'
```
Precisa dar `true undefined <n>`. Na rodada seguinte do monitoramento, `monitoring_logs` não deve ter mais 401.

## Lembrete
Resultado de recurso no TJES não vem pelo DataJud (o índice do TJES está atrasado). Ele vem pelo login do **PJe 2º grau** em Configurações → Ligação com os tribunais (`mni_credenciais`).
