# 12/12/2026 — "DataJud HTTP 401": chave pública trocada pelo CNJ

## Pedido
A Dra. ganhou um caso em recurso e ele não apareceu no CRM. Ao tentar sincronizar, o DataJud deu "HTTP 401".

## Feito
- Diagnóstico em `monitoring_logs`: desde 09/12/2026, às 21h, todas as consultas ao DataJud davam 401 (~830). A última consulta certa foi em 07/12.
- Causa: o CNJ trocou a chave pública da API. Não houve mudança no código.
- A chave nova, enviada pela usuária a partir da página do CNJ, foi testada na VPS (200), trocada em `DATAJUD_API_KEY` no `.env` (backup em `/root/backups/env-antes-chave-datajud-20261212`) e o CRM foi reiniciado com `--update-env`.
- Skill nova: `.claude/skills/trocar-chave-datajud/SKILL.md`.
- Runbook (`docs/manual/14-runbook.md`): nova entrada do incidente.

## Verificado
- curl com a chave nova na API do TJES: 200, duas vezes.
- PM2 `crm-juridico` online após o reinício.
- Consulta real pelo código do CRM (`consultarProcessoDataJud`) a um processo do TJES: encontrado, com 22 andamentos.

## Decisões
- Não usar chave copiada de blogs: as fontes trazem chaves divergentes; só vale a da página do CNJ.

## Pendente
- **Dra.:** salvar o login do PJe 2º grau do TJES em Configurações → Ligação com os tribunais. Só existe o do 1º grau, então resultado de recurso não chega sozinho. O DataJud do TJES está atrasado desde julho.
- **Dra.:** mandar o número do processo do recurso ganho para registrar o resultado.

## Próxima sessão
- Conferir em `monitoring_logs` se os 401 pararam nas rodadas automáticas.
