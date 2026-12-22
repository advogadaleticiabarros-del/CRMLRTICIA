# Custos, preços e mínimo de assinantes do CRM jurídico (22/12/2026)

Pedido da Jessica: "preciso saber qual o meu custo hoje com ele, praticando tudo que tem lá dentro, qual o valor que deveria cobrar, qual o mínimo de quantidade de assinaturas, qual seria a implantação". Continuação de `2026-11-28-levantamento-saas.md`.

## Decisões da Jessica (22/12/2026)
- **Cada escritório usa a própria chave de IA.** O custo da IA sai da conta da Satelis, e o plano limita as chamadas por mês.
- **Mesma VPS por enquanto.**
- **Preços e planos abaixo aprovados** ("pode praticar esses valores").
- **O software é da Satelis** (da Jessica), cedido ao escritório da Dra. Letícia para ajudar no desenvolvimento, e feito em parceria com advogados.

## Uso real do CRM da Dra. (produção, só leitura, 22/12/2026)
- 221 clientes, 244 processos, 8 usuários, 1.268 documentos, banco de 1 GB, processo do CRM com ~340 MB de memória.
- Chamadas de IA: out/2026 ≈ 1.600, nov ≈ 7.500, dez até o dia 22 ≈ 14.000 (OpenAI 12.953). Cerca de 18 mil por mês no ritmo de dezembro.
- Custo da IA com essa carga, no GPT-6 Luna (US$ 0,10 e 0,50 por milhão de tokens) e Sol só na redação da peça: **cerca de R$ 85 a 115 por mês** (dólar PTAX R$ 5,68 em 21/12). É estimativa: o CRM conta chamadas, não tokens. O número exato está na página de faturamento da OpenAI.

## Custo por escritório (sem a IA, que é do escritório)
| Item | R$/mês |
|---|---|
| Parte do servidor | 10 |
| E-mail, cópia de segurança e taxa da cobrança | 15 |
| WhatsApp (Uazapi), por número | 20 a 60 (usado 40) |
| **Total, plano com WhatsApp** | **≈ 65** |

Fixos do SaaS: cerca de R$ 1.500 por mês, sem contar o tempo da Jessica. Entram aí a VPS, a verificação de segurança do Google (cerca de R$ 300 por mês, porque a leitura do Gmail é um acesso restrito), domínio, e-mail pago, contador e o Claude para manutenção.

## Planos aprovados
| Plano | Mensal | Anual (−15%) | Implantação | Usuários | IA/mês | WhatsApp |
|---|---|---|---|---|---|---|
| Essencial | R$ 197 | R$ 2.009,40 | R$ 990 | 2 | 1.500 | — |
| Profissional | R$ 397 | R$ 4.049,40 | R$ 1.990 | 5 | 6.000 | 1 |
| Escritório | R$ 697 | R$ 7.109,40 | R$ 2.990 | 10 | 20.000 | 1 + Claude ligado ao CRM |

Módulos: Parceria R$ 49, Obsidian R$ 29, usuário extra R$ 49, número de WhatsApp extra R$ 69.

Comparação de mercado (páginas oficiais e comparativos, nov–dez/2026): Projuris Solo R$ 79, ADVBOX Essencial R$ 220 + ativação, EasyJur R$ 229 + adesão; Astrea Light grátis no 1º ano. Nenhum deles tem agentes de IA, peça redigida, WhatsApp integrado nem o Claude ligado ao CRM.

## Mínimo de assinantes
- Com a IA por conta do escritório, sobram cerca de **R$ 290 por assinante no Profissional** (R$ 397 − R$ 65 de custo − ~10% de imposto).
- **Para pagar os custos fixos:** 1.500 ÷ 290 ≈ **6 assinantes**.
- **Com R$ 5.000 de retirada:** ≈ **23 assinantes**.
- **Limite da VPS atual:** ela tem ~2,4 GB livres, e cada cópia usa ~340 MB mais o banco. Cabem **4 a 6 escritórios**. A partir daí, VPS nova (a KVM 2 sai por R$ 43 por mês, renovando a ~R$ 78).

## Implantação
- **Essencial, R$ 990:** configuração, importação da planilha de clientes e 1 treinamento.
- **Profissional, R$ 1.990:** o anterior, mais a importação dos processos pela OAB, a ligação do WhatsApp e do Google e a ponte do tribunal instalada.
- **Escritório, R$ 2.990:** o anterior, mais os modelos de peça do escritório e 3 treinamentos.

## Fontes
- Uso: banco de produção, consulta só de leitura de 22/12/2026.
- Dólar: Banco Central do Brasil, PTAX USD, extraído em 22/12/2026.
- VPS: hostinger.com/br/vps-hosting e horadecodar.com.br (comparativo KVM, nov/2026).
- WhatsApp: wafly.com.br/comparativos/preco-uazapi e qualapi.com.br. Preço oficial da Uazapi não publicado; confirmar na contratação.
- Concorrentes: advogestao.com.br/melhor-software-juridico, asquadz.ai/blog/quanto-custa-software-juridico, marketingadvogadosbrasil.com.br/astrea-vs-projuris.
