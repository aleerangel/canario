---
doc_id: ADR-006
title: Estratégia de Web Push (iOS 16.4+ PWA / Desktop) e Agendamento via Cloudflare Cron Triggers
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-004
  - PRD-003
  - PRD-004
superseded_by: null
last_updated: 2026-12-27
---

# `ADR-006` — Estratégia de Web Push e Agendamento via Cron Triggers

## 1. Contexto e Problema

O Canário 1.0 exige **Web Push confiável com o app fechado** em Desktop e iPhone (`iOS 16.4+` instalado na Tela de Início — `NFR-PLAT-003`, `REQ-014`) e **atualização automática assíncrona da taxa CDI oficial** com fallback em cache (`NFR-REL-002`, `BR-009`), tudo sob custo **US\$ 0/mês** e eliminando falhas críticas do legado (endpoint cron bloqueado por middleware/RLS e segredos VAPID/cron hardcoded — `AUD-SYN-006`).

## 2. Alternativas Consideradas

1. **Web Push via Web Crypto API nativa (`crypto.subtle` — VAPID ES256 + RFC 8291) + Cloudflare Workers Cron Triggers:**
   - *Prós:* Custo US\$ 0/mês no mesmo Worker da API; execução pontual sem janela de ±59 min; dispensa expor rota HTTP pública para cron (acionamento interno via handler `scheduled()`); Web Crypto nativa executa em ~1–3 ms de CPU (dentro do limite de 10 ms do Workers Free para os 1–3 dispositivos do titular único).
   - *Contras:* Não usa biblioteca Node `web-push` diretamente (exige implementação enxuta ou pacote Web-Crypto-native compatível com `workerd`).
2. **GitHub Actions `schedule` chamando endpoint HTTP protegido por `CRON_SECRET`:**
   - *Prós:* Gratuito (2.000 min/mês em repositório privado).
   - *Contras:* Atrasos frequentes de 5–20 min em horários de pico UTC, pausa automática de workflows se o repositório ficar 60 dias sem commit e exige superfície HTTP exposta.

## 3. Decisão

Adotar a **Alternativa 1**:
1. **Protocolo Web Push:** Padrão W3C Push API com autenticação **VAPID (`ES256`)** e criptografia de payload **RFC 8291 (`aes128gcm`)** implementados sobre **`crypto.subtle` (Web Crypto API nativa)**, com chaves VAPID armazenadas estritamente em *Secrets* do Cloudflare Workers.
2. **Gestão de Dispositivos e Higiene:** Inscrições salvas por dispositivo (`push_subscriptions`) após gesto explícito do usuário no PWA; qualquer resposta `404` ou `410 Gone` dos serviços push (Apple APNs Web / FCM / Mozilla) remove automaticamente a inscrição expirada.
3. **Agendamentos Nativos (`Cloudflare Cron Triggers` em UTC equivalentes a `America/Sao_Paulo`):**
   - **Notificações diárias (`08:00 BRT` / `11:00 UTC`, diário):** avalia vencimentos próximos, faturas fechando/vencendo, fiados a vencer/vencidos e receitas previstas atrasadas (`REQ-014`), persiste alertas in-app com chave de deduplicação diária (`dedup_key`) e dispara Web Push apenas para alertas inéditos do dia.
   - **Atualização da taxa CDI (`09:30 BRT` / `12:30 UTC`, seg–sex):** consulta a série oficial do Banco Central (SGS), atualiza o registro em cache no Neon Postgres e, em caso de erro/timeout externo, registra log estruturado preservando intacta a última taxa válida (`NFR-REL-002`).
4. **Isolamento de Execução:** O handler `scheduled()` acessa o banco diretamente pela camada de serviço interna do Worker com contexto explícito do titular único, nunca dependendo de cookie de sessão ou middleware de rota HTTP.

## 4. Consequências

* **Positivas:** Elimina 100% das causas-raiz de `AUD-SYN-006` (zero middleware bloqueando cron, zero segredo no código, zero duplicidade diária); custo zero e precisão de horário; operação resiliente mesmo se a API externa do Banco Central oscilar.
* **Trade-offs e cuidados:** Em iOS, o fluxo de ativação de notificações em `/notificacoes` deve verificar `display-mode: standalone` e orientar o usuário a adicionar o PWA à Tela de Início antes de solicitar `Notification.requestPermission()`.
