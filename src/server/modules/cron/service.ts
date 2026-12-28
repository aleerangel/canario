import { and, eq, inArray, lt, lte, ne, sql } from 'drizzle-orm';
import type { NotificationAlertType } from '../../../domain/contracts/notifications';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../../domain/date';
import { formatCentsToBrl } from '../../../domain/money';
import {
  buildNotificationDedupKey,
  convertDailyCdiPercentToAnnualBps,
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateAlertWindow,
  parseBcbBrazilianDate,
} from '../../../domain/notifications';
import type { Database } from '../../db/client';
import {
  clients,
  creditCardInvoices,
  creditCards,
  economicIndicators,
  idempotencyKeys,
  notificationPreferences,
  notifications,
  pushSubscriptions,
  recurrences,
  sales,
  sessions,
  transactions,
  users,
} from '../../db/schema/index';
import { resolveVapidConfig, type ServerEnv } from '../../env';
import { sendWebPushNotification, type FetchLike } from '../notifications/web-push';
import { materializeRecurrenceOccurrencesInTx } from '../planning/helpers';

export const CRON_DAILY_SCHEDULE = '0 11 * * *';
export const CRON_CDI_SCHEDULE = '30 12 * * 1-5';
export const BCB_SGS_CDI_SERIES_12_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados/ultimos/1?formato=json';

const IDEMPOTENCY_RETENTION_DAYS = 30;
const BCB_TIMEOUT_MS = 5_000;

export interface DailyCronResult {
  todayIsoDate: string;
  usersProcessed: number;
  recurrencesMaterialized: number;
  notificationsCreated: number;
  pushSent: number;
  pushSubscriptionsRemoved: number;
  pushFailed: number;
  expiredIdempotencyKeysDeleted: number;
  expiredSessionsDeleted: number;
}

export interface CdiSyncCronResult {
  updated: boolean;
  fallbackPreserved: boolean;
  rateBps: number | null;
  referenceDate: string | null;
  error?: string;
}

interface CandidateAlert {
  alertType: NotificationAlertType;
  dedupKey: string;
  title: string;
  body: string;
  targetRoute: string;
}

interface OpenInvoiceAlertRow {
  invoiceId: string;
  cardName: string;
  billingMonth: string;
  closingDate: string;
  dueDate: string;
  remainingCents: number;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

/**
 * Cron Diario (08:00 BRT / 11:00 UTC — ADR-006, ARC-JOB-001):
 * 1. Garante horizonte >= 60 dias de recorrencias ativas;
 * 2. Gera alertas deduplicados (REQ-014) e dispara Web Push apenas para alertas ineditos;
 * 3. Remove inscricoes push expiradas (404/410);
 * 4. Limpa idempotency_keys (> 30 dias) e sessions expiradas.
 */
export async function runDailyCronJob(
  db: Database,
  env: ServerEnv,
  options?: {
    now?: Date;
    fetchImpl?: FetchLike;
  },
): Promise<DailyCronResult> {
  const now = options?.now ?? new Date();
  const todayIsoDate = getTodayInSaoPaulo(now);
  const vapid = resolveVapidConfig(env);

  const allUsers = await db.select({ id: users.id }).from(users);

  let recurrencesMaterialized = 0;
  let notificationsCreated = 0;
  let pushSent = 0;
  let pushSubscriptionsRemoved = 0;
  let pushFailed = 0;

  for (const user of allUsers) {
    // Passo 1: Materializar recorrencias ativas (>= 60 dias, idempotente)
    const activeRecurrences = await db
      .select()
      .from(recurrences)
      .where(and(eq(recurrences.userId, user.id), eq(recurrences.active, true)));

    if (activeRecurrences.length > 0) {
      await db.transaction(async (tx) => {
        for (const rec of activeRecurrences) {
          const { createdCount } = await materializeRecurrenceOccurrencesInTx(tx, {
            userId: user.id,
            recurrence: rec,
            referenceDate: todayIsoDate,
            now,
          });
          recurrencesMaterialized += createdCount;
        }
      });
    }

    // Passo 2: Avaliar alertas REQ-014 respeitando preferencias
    const [prefRow] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .limit(1);

    const prefs = prefRow ?? {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
    };

    const candidates: CandidateAlert[] = [];

    // 2.1 Despesas futuras / vencendo / atrasadas
    if (prefs.upcomingExpenseEnabled) {
      const expenseLimitDate = addDaysToIsoDate(todayIsoDate, prefs.upcomingExpenseDays);
      const pendingExpenses = await db
        .select({
          id: transactions.id,
          description: transactions.description,
          amountCents: transactions.amountCents,
          dueDate: transactions.dueDate,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            eq(transactions.status, 'pending'),
            eq(transactions.kind, 'expense'),
            lte(transactions.dueDate, expenseLimitDate),
          ),
        );

      for (const txRow of pendingExpenses) {
        const window = evaluateAlertWindow(txRow.dueDate, todayIsoDate, prefs.upcomingExpenseDays);
        if (window.status === 'outside') continue;

        const amountLabel = formatCentsToBrl(txRow.amountCents);
        const title =
          window.status === 'overdue'
            ? `Despesa atrasada: ${txRow.description}`
            : window.status === 'due_today'
              ? `Vence hoje: ${txRow.description}`
              : `Vence em ${window.daysUntil} dia(s): ${txRow.description}`;

        const body =
          window.status === 'overdue'
            ? `${amountLabel} venceu em ${txRow.dueDate}. Confirme o pagamento no extrato.`
            : `${amountLabel} com vencimento em ${txRow.dueDate}.`;

        candidates.push({
          alertType: 'upcoming_expense',
          dedupKey: buildNotificationDedupKey('upcoming_expense', txRow.id, todayIsoDate),
          title,
          body,
          targetRoute: '/extrato',
        });
      }
    }

    // 2.2 Fechamento e vencimento de faturas de cartao
    if (prefs.invoiceAlertsEnabled) {
      const invoiceLimitDate = addDaysToIsoDate(todayIsoDate, prefs.invoiceDaysBefore);
      const rawInvoices = await db.execute(sql`
        SELECT
          inv.id AS "invoiceId",
          cc.name AS "cardName",
          inv.billing_month AS "billingMonth",
          to_char(inv.closing_date, 'YYYY-MM-DD') AS "closingDate",
          to_char(inv.due_date, 'YYYY-MM-DD') AS "dueDate",
          GREATEST(
            0,
            COALESCE((
              SELECT SUM(
                CASE WHEN t.kind = 'refund' THEN -t.amount_cents ELSE t.amount_cents END
              )
              FROM transactions t
              WHERE t.user_id = ${user.id}
                AND t.invoice_id = inv.id
                AND t.kind IN ('expense', 'refund')
            ), 0) - COALESCE((
              SELECT SUM(ip.amount_cents)
              FROM invoice_payments ip
              WHERE ip.user_id = ${user.id}
                AND ip.invoice_id = inv.id
            ), 0)
          )::bigint AS "remainingCents"
        FROM ${creditCardInvoices} inv
        INNER JOIN ${creditCards} cc
          ON cc.id = inv.credit_card_id
         AND cc.user_id = ${user.id}
        WHERE inv.user_id = ${user.id}
          AND inv.status <> 'paid'
          AND (inv.closing_date <= ${invoiceLimitDate}::date OR inv.due_date <= ${invoiceLimitDate}::date)
      `);

      const invoiceRows = extractRows<OpenInvoiceAlertRow>(rawInvoices);
      for (const inv of invoiceRows) {
        const remainingCents = Number(inv.remainingCents ?? 0);
        if (remainingCents <= 0) continue;

        const amountLabel = formatCentsToBrl(remainingCents);

        const closingWindow = evaluateAlertWindow(
          inv.closingDate,
          todayIsoDate,
          prefs.invoiceDaysBefore,
        );
        if (closingWindow.status === 'due_today' || closingWindow.status === 'upcoming') {
          candidates.push({
            alertType: 'invoice_closing',
            dedupKey: buildNotificationDedupKey('invoice_closing', inv.invoiceId, todayIsoDate),
            title:
              closingWindow.status === 'due_today'
                ? `Fatura ${inv.cardName} fecha hoje`
                : `Fatura ${inv.cardName} fecha em ${closingWindow.daysUntil} dia(s)`,
            body: `Fatura ${inv.billingMonth} em ${amountLabel} com fechamento em ${inv.closingDate}.`,
            targetRoute: '/carteira/cartoes',
          });
        }

        const dueWindow = evaluateAlertWindow(inv.dueDate, todayIsoDate, prefs.invoiceDaysBefore);
        if (dueWindow.status !== 'outside') {
          candidates.push({
            alertType: 'invoice_due',
            dedupKey: buildNotificationDedupKey('invoice_due', inv.invoiceId, todayIsoDate),
            title:
              dueWindow.status === 'overdue'
                ? `Fatura ${inv.cardName} atrasada`
                : dueWindow.status === 'due_today'
                  ? `Fatura ${inv.cardName} vence hoje`
                  : `Fatura ${inv.cardName} vence em ${dueWindow.daysUntil} dia(s)`,
            body: `Saldo em aberto de ${amountLabel} (vencimento ${inv.dueDate}).`,
            targetRoute: '/carteira/cartoes',
          });
        }
      }
    }

    // 2.3 Fiados a vencer ou vencidos
    if (prefs.fiadoAlertsEnabled) {
      const fiadoLimitDate = addDaysToIsoDate(todayIsoDate, prefs.fiadoDaysBefore);
      const openFiados = await db
        .select({
          saleId: sales.id,
          dueDate: sales.dueDate,
          totalAmountCents: sales.totalAmountCents,
          paidAmountCents: sales.paidAmountCents,
          clientName: clients.name,
        })
        .from(sales)
        .innerJoin(clients, and(eq(clients.id, sales.clientId), eq(clients.userId, user.id)))
        .where(
          and(
            eq(sales.userId, user.id),
            eq(sales.paymentMode, 'credit_fiado'),
            ne(sales.status, 'paid'),
            lte(sales.dueDate, fiadoLimitDate),
          ),
        );

      for (const fiado of openFiados) {
        if (!fiado.dueDate) continue;
        const remainingCents = Math.max(0, fiado.totalAmountCents - fiado.paidAmountCents);
        if (remainingCents <= 0) continue;

        const window = evaluateAlertWindow(fiado.dueDate, todayIsoDate, prefs.fiadoDaysBefore);
        if (window.status === 'outside') continue;

        const alertType: NotificationAlertType =
          window.status === 'overdue' ? 'fiado_overdue' : 'fiado_upcoming';
        const amountLabel = formatCentsToBrl(remainingCents);

        candidates.push({
          alertType,
          dedupKey: buildNotificationDedupKey(alertType, fiado.saleId, todayIsoDate),
          title:
            window.status === 'overdue'
              ? `Fiado vencido: ${fiado.clientName}`
              : window.status === 'due_today'
                ? `Fiado vence hoje: ${fiado.clientName}`
                : `Fiado vence em ${window.daysUntil} dia(s): ${fiado.clientName}`,
          body: `${amountLabel} em aberto com vencimento em ${fiado.dueDate}.`,
          targetRoute: '/comercial',
        });
      }
    }

    // 2.4 Receita prevista atrasada (impacto no Livre para Gastar)
    if (prefs.overdueIncomeEnabled) {
      const overdueIncomes = await db
        .select({
          id: transactions.id,
          description: transactions.description,
          amountCents: transactions.amountCents,
          dueDate: transactions.dueDate,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            eq(transactions.status, 'pending'),
            eq(transactions.kind, 'income'),
            lt(transactions.dueDate, todayIsoDate),
          ),
        );

      for (const income of overdueIncomes) {
        const amountLabel = formatCentsToBrl(income.amountCents);
        candidates.push({
          alertType: 'overdue_income',
          dedupKey: buildNotificationDedupKey('overdue_income', income.id, todayIsoDate),
          title: `Receita prevista atrasada: ${income.description}`,
          body: `${amountLabel} prevista para ${income.dueDate} saiu da projecao do Livre para Gastar.`,
          targetRoute: '/painel',
        });
      }
    }

    // Inserir apenas alertas ineditos (ON CONFLICT DO NOTHING)
    const newlyInserted =
      candidates.length > 0
        ? await db
            .insert(notifications)
            .values(
              candidates.map((c) => ({
                userId: user.id,
                alertType: c.alertType,
                dedupKey: c.dedupKey,
                title: c.title,
                body: c.body,
                targetRoute: c.targetRoute,
                createdAt: now,
              })),
            )
            .onConflictDoNothing({
              target: [notifications.userId, notifications.dedupKey],
            })
            .returning()
        : [];

    notificationsCreated += newlyInserted.length;

    // Passo 3: Disparo Web Push apenas para alertas ineditos
    if (newlyInserted.length > 0 && prefs.pushEnabled && vapid) {
      const subs = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, user.id));

      const expiredSubIds = new Set<string>();
      const usedSubIds = new Set<string>();

      for (const alert of newlyInserted) {
        for (const sub of subs) {
          if (expiredSubIds.has(sub.id)) continue;

          const result = await sendWebPushNotification({
            subscription: {
              endpoint: sub.endpoint,
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
            payload: {
              title: alert.title,
              body: alert.body,
              targetRoute: alert.targetRoute,
              alertType: alert.alertType,
              tag: alert.dedupKey,
            },
            vapid,
            now,
            fetchImpl: options?.fetchImpl,
          });

          if (result.ok) {
            pushSent += 1;
            usedSubIds.add(sub.id);
          } else if (result.gone) {
            expiredSubIds.add(sub.id);
          } else {
            pushFailed += 1;
          }
        }
      }

      if (expiredSubIds.size > 0) {
        const deletedSubs = await db
          .delete(pushSubscriptions)
          .where(
            and(
              eq(pushSubscriptions.userId, user.id),
              inArray(pushSubscriptions.id, [...expiredSubIds]),
            ),
          )
          .returning({ id: pushSubscriptions.id });
        pushSubscriptionsRemoved += deletedSubs.length;
      }

      if (usedSubIds.size > 0) {
        await db
          .update(pushSubscriptions)
          .set({ lastUsedAt: now })
          .where(
            and(
              eq(pushSubscriptions.userId, user.id),
              inArray(pushSubscriptions.id, [...usedSubIds]),
            ),
          );
      }
    }
  }

  // Passo 4: Higiene de banco (idempotency_keys > 30 dias e sessions expiradas)
  const idempotencyCutoff = new Date(
    now.getTime() - IDEMPOTENCY_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );

  const [deletedKeys, deletedSessions] = await Promise.all([
    db
      .delete(idempotencyKeys)
      .where(lt(idempotencyKeys.createdAt, idempotencyCutoff))
      .returning({ key: idempotencyKeys.key }),
    db
      .delete(sessions)
      .where(lt(sessions.expiresAt, now))
      .returning({ id: sessions.id }),
  ]);

  return {
    todayIsoDate,
    usersProcessed: allUsers.length,
    recurrencesMaterialized,
    notificationsCreated,
    pushSent,
    pushSubscriptionsRemoved,
    pushFailed,
    expiredIdempotencyKeysDeleted: deletedKeys.length,
    expiredSessionsDeleted: deletedSessions.length,
  };
}

/**
 * Cron CDI (09:30 BRT / 12:30 UTC, seg-sex — ADR-006, NFR-REL-002):
 * Consulta a serie 12 (CDI diario) no BCB SGS com timeout curto e atualiza economic_indicators ('CDI_ANNUAL').
 * Em caso de falha/timeout externo, preserva intacta a ultima taxa valida em cache.
 */
export async function runCdiSyncCronJob(
  db: Database,
  options?: {
    now?: Date;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
  },
): Promise<CdiSyncCronResult> {
  const now = options?.now ?? new Date();
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? BCB_TIMEOUT_MS;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(BCB_SGS_CDI_SERIES_12_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`BCB SGS retornou HTTP ${response.status}`);
    }

    const payload = (await response.json()) as unknown;
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new Error('Payload vazio retornado pelo BCB SGS.');
    }

    const latest = payload[payload.length - 1] as { data?: unknown; valor?: unknown };
    if (typeof latest?.data !== 'string' || typeof latest?.valor !== 'string') {
      throw new Error('Estrutura de registro invalida no BCB SGS.');
    }

    const referenceDate = parseBcbBrazilianDate(latest.data);
    const rateBps = convertDailyCdiPercentToAnnualBps(latest.valor);

    await db
      .insert(economicIndicators)
      .values({
        code: 'CDI_ANNUAL',
        rateBps,
        referenceDate,
        fetchedAt: now,
      })
      .onConflictDoUpdate({
        target: economicIndicators.code,
        set: {
          rateBps,
          referenceDate,
          fetchedAt: now,
        },
      });

    return {
      updated: true,
      fallbackPreserved: false,
      rateBps,
      referenceDate,
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Erro desconhecido ao consultar BCB SGS.';

    console.error(
      JSON.stringify({
        level: 'error',
        job: 'cdi_sync',
        message: 'Falha ao atualizar CDI no BCB SGS; mantendo ultimo valor valido em cache.',
        error: errorMessage,
        timestamp: now.toISOString(),
      }),
    );

    const [existing] = await db
      .select()
      .from(economicIndicators)
      .where(eq(economicIndicators.code, 'CDI_ANNUAL'))
      .limit(1);

    return {
      updated: false,
      fallbackPreserved: true,
      rateBps: existing?.rateBps ?? null,
      referenceDate: existing?.referenceDate ?? null,
      error: errorMessage,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Despacha o evento Cloudflare Cron Trigger conforme a expressao cron configurada.
 */
export async function dispatchScheduledEvent(
  cronExpression: string,
  db: Database,
  env: ServerEnv,
  options?: {
    now?: Date;
    fetchImpl?: FetchLike;
  },
): Promise<{ job: 'daily' | 'cdi' | 'unknown'; result: unknown }> {
  if (cronExpression === CRON_DAILY_SCHEDULE) {
    const result = await runDailyCronJob(db, env, options);
    return { job: 'daily', result };
  }

  if (cronExpression === CRON_CDI_SCHEDULE) {
    const result = await runCdiSyncCronJob(db, options);
    return { job: 'cdi', result };
  }

  console.warn(
    JSON.stringify({
      level: 'warn',
      job: 'scheduled_unknown',
      cronExpression,
      message: 'Expressao cron desconhecida recebida no handler scheduled().',
    }),
  );
  return { job: 'unknown', result: null };
}
