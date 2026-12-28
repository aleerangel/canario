import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z, ZodError } from 'zod';
import { sanitizeReturnToPath } from '../domain/auth';
import {
  createCreditCardSchema,
  createInvoicePaymentSchema,
  listCardInvoicesQuerySchema,
  updateCreditCardSchema,
} from '../domain/contracts/cards';
import {
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from '../domain/contracts/categories';
import {
  commercialOverviewQuerySchema,
  createCatalogItemSchema,
  createClientSchema,
  createSaleAmortizationSchema,
  createSaleSchema,
  listCatalogItemsQuerySchema,
  listClientsQuerySchema,
  listSalesQuerySchema,
  updateCatalogItemSchema,
  updateClientSchema,
  updateSaleSchema,
} from '../domain/contracts/commercial';
import { dashboardQuerySchema } from '../domain/contracts/dashboard';
import { updatePreferencesSchema } from '../domain/contracts/me';
import {
  createPushSubscriptionSchema,
  deletePushSubscriptionSchema,
  listNotificationsQuerySchema,
  updateNotificationPreferencesSchema,
} from '../domain/contracts/notifications';
import {
  allocationSuggestionsQuerySchema,
  applyAllocationsSchema,
  createBudgetSchema,
  createRecurrenceSchema,
  planningQuerySchema,
  updateBudgetSchema,
  updateRecurrenceSchema,
} from '../domain/contracts/planning';
import {
  batchTransactionsSchema,
  createTransactionSchema,
  deleteTransactionQuerySchema,
  listTransactionsQuerySchema,
  settleTransactionSchema,
  updateTransactionSchema,
} from '../domain/contracts/transactions';
import {
  createAccountSchema,
  createReservationSchema,
  createTransferSchema,
  deleteVersionQuerySchema,
  reconcileAccountSchema,
  recordYieldSchema,
  updateAccountSchema,
  updateReservationSchema,
  walletQuerySchema,
} from '../domain/contracts/wallet';
import { wrappedQuerySchema } from '../domain/contracts/wrapped';
import { AppError, createErrorEnvelope, zodErrorToFieldErrors } from '../domain/errors';
import {
  createArcticGoogleOAuthProvider,
  generateOAuthStateAndVerifier,
  type GoogleOAuthProvider,
} from './auth/google-oauth';
import {
  authenticateWithGoogleProfile,
  OAUTH_RETURN_TO_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  OAUTH_VERIFIER_COOKIE_NAME,
  revokeSessionByCookie,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from './auth/service';
import { createDatabase, type Database } from './db/client';
import { isSecureOrigin, resolveServerEnv, type ServerEnv } from './env';
import { requireAuth, requireIdempotencyKey, type HonoAppEnv } from './middleware/auth';
import {
  createCard,
  deleteCard,
  getInvoiceDetail,
  listCardInvoices,
  listCards,
  payInvoice,
  updateCard,
} from './modules/cards/service';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from './modules/categories/service';
import {
  createCatalogItem,
  createClient,
  createSale,
  createSaleAmortization,
  deleteCatalogItem,
  deleteClient,
  deleteSale,
  deleteSaleAmortization,
  getClientDetail,
  getCommercialOverview,
  getSaleDetail,
  listCatalogItems,
  listClients,
  listSales,
  updateCatalogItem,
  updateClient,
  updateSale,
} from './modules/commercial/index';
import { getDashboardOverview } from './modules/dashboard/service';
import { getMeProfile, updateMePreferences } from './modules/me/service';
import {
  deletePushSubscription,
  getUnreadNotificationsCount,
  listNotifications,
  listPushSubscriptions,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  sendTestPushNotification,
  updateNotificationPreferences,
  upsertPushSubscription,
} from './modules/notifications/service';
import type { FetchLike } from './modules/notifications/web-push';
import {
  applyRecurrenceAllocations,
  createBudget,
  createRecurrence,
  deleteBudget,
  deleteRecurrence,
  getPlanningOverview,
  getRecurrenceAllocationSuggestions,
  listBudgets,
  listRecurrences,
  updateBudget,
  updateRecurrence,
} from './modules/planning/service';
import {
  batchTransactions,
  createTransaction,
  deleteTransaction,
  listTransactions,
  settleTransaction,
  updateTransaction,
} from './modules/transactions/service';
import {
  createAccount,
  createReservation,
  createTransfer,
  deleteAccount,
  deleteReservation,
  getWalletOverview,
  listAccounts,
  reconcileAccount,
  recordAccountYield,
  updateAccount,
  updateReservation,
} from './modules/wallet/service';
import { getMonthlyWrapped } from './modules/wrapped/service';

export interface CreateAppOptions {
  db?: Database;
  env?: ServerEnv;
  googleOAuthProvider?: GoogleOAuthProvider;
  fetchImpl?: FetchLike;
}

const OAUTH_COOKIE_TTL_SECONDS = 10 * 60;
const uuidParamSchema = z.string().uuid('Identificador invalido.');

async function parseJsonBody(c: Context<HonoAppEnv>): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Corpo JSON invalido. Nenhum dado foi alterado.',
      stateMutated: false,
    });
  }
}

function parseUuidParam(rawId: string, fieldName = 'id'): string {
  const parsed = uuidParamSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      message: 'Identificador informado e invalido. Nenhum dado foi alterado.',
      stateMutated: false,
      details: {
        fieldErrors: {
          [fieldName]: ['Identificador deve ser um UUID valido.'],
        },
      },
    });
  }
  return parsed.data;
}

function requireSessionContext(c: Context<HonoAppEnv>) {
  const user = c.get('user');
  if (!user) {
    throw new AppError({
      code: 'UNAUTHORIZED',
      message: 'Sessao obrigatoria.',
      stateMutated: false,
    });
  }
  return { db: c.get('db'), user };
}

function requireMutationContext(c: Context<HonoAppEnv>) {
  const user = c.get('user');
  const idempotencyKey = c.get('idempotencyKey');
  if (!user || !idempotencyKey) {
    throw new AppError({
      code: 'UNAUTHORIZED',
      message: 'Sessao obrigatoria.',
      stateMutated: false,
    });
  }
  return { db: c.get('db'), user, idempotencyKey };
}

export function createApp(options: CreateAppOptions = {}) {
  const app = new Hono<HonoAppEnv>();

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(error.toEnvelope(), error.httpStatus as ContentfulStatusCode);
    }

    if (error instanceof ZodError) {
      return c.json(
        createErrorEnvelope({
          code: 'VALIDATION_ERROR',
          message: 'Os dados informados sao invalidos. Nenhum dado foi alterado.',
          stateMutated: false,
          details: { fieldErrors: zodErrorToFieldErrors(error) },
        }),
        422,
      );
    }

    return c.json(
      createErrorEnvelope({
        code: 'INTERNAL_ERROR',
        message: 'Erro interno inesperado. Nenhum saldo ou registro foi alterado.',
        stateMutated: false,
      }),
      500,
    );
  });

  app.use('/api/v1/*', async (c, next) => {
    if (c.req.path === '/api/v1/health') {
      await next();
      return;
    }

    const serverEnv = options.env ?? resolveServerEnv(c.env);
    c.set('serverEnv', serverEnv);

    if (options.db) {
      c.set('db', options.db);
      await next();
      return;
    }

    const connection = createDatabase(serverEnv.DATABASE_URL);
    c.set('db', connection.db);
    try {
      await next();
    } finally {
      await connection.close();
    }
  });

  function resolveGoogleProvider(env: ServerEnv): GoogleOAuthProvider {
    if (options.googleOAuthProvider) {
      return options.googleOAuthProvider;
    }
    const redirectUri = `${env.APP_BASE_URL.replace(/\/+$/, '')}/api/v1/auth/google/callback`;
    return createArcticGoogleOAuthProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri,
    });
  }

  const routes = app
    .get('/api/v1/health', (c) => {
      return c.json({ status: 'ok' as const, service: 'canario' as const }, 200);
    })
    .get('/api/v1/auth/google', (c) => {
      const env = c.get('serverEnv');
      const secure = isSecureOrigin(env.APP_BASE_URL);
      const returnTo = sanitizeReturnToPath(c.req.query('returnTo'));
      const { state, codeVerifier } = generateOAuthStateAndVerifier();

      setCookie(c, OAUTH_STATE_COOKIE_NAME, state, {
        httpOnly: true,
        secure,
        sameSite: 'Lax',
        path: '/',
        maxAge: OAUTH_COOKIE_TTL_SECONDS,
      });
      setCookie(c, OAUTH_VERIFIER_COOKIE_NAME, codeVerifier, {
        httpOnly: true,
        secure,
        sameSite: 'Lax',
        path: '/',
        maxAge: OAUTH_COOKIE_TTL_SECONDS,
      });
      setCookie(c, OAUTH_RETURN_TO_COOKIE_NAME, returnTo, {
        httpOnly: true,
        secure,
        sameSite: 'Lax',
        path: '/',
        maxAge: OAUTH_COOKIE_TTL_SECONDS,
      });

      const provider = resolveGoogleProvider(env);
      const authUrl = provider.createAuthorizationURL(state, codeVerifier);
      return c.redirect(authUrl.toString(), 302);
    })
    .get('/api/v1/auth/google/callback', async (c) => {
      const env = c.get('serverEnv');
      const db = c.get('db');
      const secure = isSecureOrigin(env.APP_BASE_URL);
      const wantsJson = (c.req.header('Accept') ?? '').includes('application/json');

      const code = c.req.query('code');
      const state = c.req.query('state');
      const storedState = getCookie(c, OAUTH_STATE_COOKIE_NAME);
      const storedVerifier = getCookie(c, OAUTH_VERIFIER_COOKIE_NAME);
      const storedReturnTo = sanitizeReturnToPath(getCookie(c, OAUTH_RETURN_TO_COOKIE_NAME));

      deleteCookie(c, OAUTH_STATE_COOKIE_NAME, { path: '/' });
      deleteCookie(c, OAUTH_VERIFIER_COOKIE_NAME, { path: '/' });
      deleteCookie(c, OAUTH_RETURN_TO_COOKIE_NAME, { path: '/' });

      if (!code || !state || !storedState || !storedVerifier || state !== storedState) {
        if (wantsJson) {
          throw new AppError({
            code: 'UNAUTHORIZED',
            message: 'Estado OAuth invalido ou expirado. Tente entrar novamente.',
            stateMutated: false,
          });
        }
        return c.redirect('/entrar?error=UNAUTHORIZED', 302);
      }

      const provider = resolveGoogleProvider(env);

      try {
        const profile = await provider.exchangeCodeForProfile(code, storedVerifier);
        const { user, signedCookieValue } = await authenticateWithGoogleProfile(
          db,
          env,
          profile,
        );

        setCookie(c, SESSION_COOKIE_NAME, signedCookieValue, {
          httpOnly: true,
          secure,
          sameSite: 'Lax',
          path: '/',
          maxAge: SESSION_TTL_SECONDS,
        });

        if (wantsJson) {
          return c.json({ user }, 200);
        }

        return c.redirect(storedReturnTo, 302);
      } catch (error) {
        if (error instanceof AppError && !wantsJson) {
          return c.redirect(`/entrar?error=${encodeURIComponent(error.code)}`, 302);
        }
        throw error;
      }
    })
    .post('/api/v1/auth/logout', async (c) => {
      const env = c.get('serverEnv');
      const db = c.get('db');
      const cookieValue = getCookie(c, SESSION_COOKIE_NAME);

      await revokeSessionByCookie(db, env, cookieValue);
      deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });

      return c.json({ ok: true as const }, 200);
    })
    .get('/api/v1/me', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await getMeProfile(db, user.id);
      return c.json(payload, 200);
    })
    .patch('/api/v1/me/preferences', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = updatePreferencesSchema.parse(await parseJsonBody(c));
      const result = await updateMePreferences(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    // ---- MOD-005: Categorias, Planejamento, Orcamentos e Recorrencias ----
    .get('/api/v1/categories', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listCategoriesQuerySchema.parse(c.req.query());
      const payload = await listCategories(db, user.id, query);
      return c.json(payload, 200);
    })
    .post('/api/v1/categories', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createCategorySchema.parse(await parseJsonBody(c));
      const result = await createCategory(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/categories/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const categoryId = parseUuidParam(c.req.param('id'), 'categoryId');
      const parsed = updateCategorySchema.parse(await parseJsonBody(c));
      const result = await updateCategory(db, user.id, categoryId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/categories/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const categoryId = parseUuidParam(c.req.param('id'), 'categoryId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteCategory(
        db,
        user.id,
        categoryId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/planning', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = planningQuerySchema.parse(c.req.query());
      const payload = await getPlanningOverview(db, user.id, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/budgets', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const month = c.req.query('month');
      const payload = await listBudgets(db, user.id, month);
      return c.json(payload, 200);
    })
    .post('/api/v1/budgets', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createBudgetSchema.parse(await parseJsonBody(c));
      const result = await createBudget(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/budgets/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const budgetId = parseUuidParam(c.req.param('id'), 'budgetId');
      const parsed = updateBudgetSchema.parse(await parseJsonBody(c));
      const result = await updateBudget(db, user.id, budgetId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/budgets/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const budgetId = parseUuidParam(c.req.param('id'), 'budgetId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteBudget(
        db,
        user.id,
        budgetId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/recurrences', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await listRecurrences(db, user.id);
      return c.json(payload, 200);
    })
    .post('/api/v1/recurrences', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createRecurrenceSchema.parse(await parseJsonBody(c));
      const result = await createRecurrence(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/recurrences/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const recurrenceId = parseUuidParam(c.req.param('id'), 'recurrenceId');
      const parsed = updateRecurrenceSchema.parse(await parseJsonBody(c));
      const result = await updateRecurrence(db, user.id, recurrenceId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/recurrences/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const recurrenceId = parseUuidParam(c.req.param('id'), 'recurrenceId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteRecurrence(
        db,
        user.id,
        recurrenceId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/recurrences/:id/allocation-suggestions', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const recurrenceId = parseUuidParam(c.req.param('id'), 'recurrenceId');
      const query = allocationSuggestionsQuerySchema.parse(c.req.query());
      const payload = await getRecurrenceAllocationSuggestions(db, user.id, recurrenceId, query);
      return c.json(payload, 200);
    })
    .post('/api/v1/recurrences/:id/apply-allocations', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const recurrenceId = parseUuidParam(c.req.param('id'), 'recurrenceId');
      const parsed = applyAllocationsSchema.parse(await parseJsonBody(c));
      const result = await applyRecurrenceAllocations(
        db,
        user.id,
        recurrenceId,
        idempotencyKey,
        parsed,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    // ---- MOD-006: Painel Principal e Motor Analitico ----
    .get('/api/v1/dashboard', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = dashboardQuerySchema.parse(c.req.query());
      const payload = await getDashboardOverview(db, user.id, query);
      return c.json(payload, 200);
    })
    // ---- MOD-003: Carteira, Contas, Caixinhas, Reservas e Transferencias ----
    .get('/api/v1/wallet', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = walletQuerySchema.parse(c.req.query());
      const payload = await getWalletOverview(db, user.id, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/accounts', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await listAccounts(db, user.id);
      return c.json(payload, 200);
    })
    .post('/api/v1/accounts', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createAccountSchema.parse(await parseJsonBody(c));
      const result = await createAccount(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/accounts/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const accountId = parseUuidParam(c.req.param('id'), 'accountId');
      const parsed = updateAccountSchema.parse(await parseJsonBody(c));
      const result = await updateAccount(db, user.id, accountId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/accounts/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const accountId = parseUuidParam(c.req.param('id'), 'accountId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteAccount(
        db,
        user.id,
        accountId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/accounts/:id/reconcile', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const accountId = parseUuidParam(c.req.param('id'), 'accountId');
      const parsed = reconcileAccountSchema.parse(await parseJsonBody(c));
      const result = await reconcileAccount(db, user.id, accountId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/accounts/:id/yield', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const accountId = parseUuidParam(c.req.param('id'), 'accountId');
      const parsed = recordYieldSchema.parse(await parseJsonBody(c));
      const result = await recordAccountYield(db, user.id, accountId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/transfers', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createTransferSchema.parse(await parseJsonBody(c));
      const result = await createTransfer(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/reservations', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createReservationSchema.parse(await parseJsonBody(c));
      const result = await createReservation(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/reservations/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const reservationId = parseUuidParam(c.req.param('id'), 'reservationId');
      const parsed = updateReservationSchema.parse(await parseJsonBody(c));
      const result = await updateReservation(db, user.id, reservationId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/reservations/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const reservationId = parseUuidParam(c.req.param('id'), 'reservationId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteReservation(
        db,
        user.id,
        reservationId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    // ---- MOD-004: Cartoes de Credito, Faturas e Pagamentos ----
    .get('/api/v1/cards', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await listCards(db, user.id);
      return c.json(payload, 200);
    })
    .post('/api/v1/cards', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createCreditCardSchema.parse(await parseJsonBody(c));
      const result = await createCard(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/cards/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const cardId = parseUuidParam(c.req.param('id'), 'cardId');
      const parsed = updateCreditCardSchema.parse(await parseJsonBody(c));
      const result = await updateCard(db, user.id, cardId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/cards/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const cardId = parseUuidParam(c.req.param('id'), 'cardId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteCard(
        db,
        user.id,
        cardId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/cards/:id/invoices', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const cardId = parseUuidParam(c.req.param('id'), 'cardId');
      const query = listCardInvoicesQuerySchema.parse(c.req.query());
      const payload = await listCardInvoices(db, user.id, cardId, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/invoices/:id', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const invoiceId = parseUuidParam(c.req.param('id'), 'invoiceId');
      const payload = await getInvoiceDetail(db, user.id, invoiceId);
      return c.json(payload, 200);
    })
    .post('/api/v1/invoices/:id/payments', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const invoiceId = parseUuidParam(c.req.param('id'), 'invoiceId');
      const parsed = createInvoicePaymentSchema.parse(await parseJsonBody(c));
      const result = await payInvoice(db, user.id, invoiceId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    // ---- MOD-002: Livro-Razao, Extrato e Acoes em Lote ----
    .get('/api/v1/transactions', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listTransactionsQuerySchema.parse(c.req.query());
      const payload = await listTransactions(db, user.id, query);
      return c.json(payload, 200);
    })
    .post('/api/v1/transactions', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createTransactionSchema.parse(await parseJsonBody(c));
      const result = await createTransaction(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/transactions/batch', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = batchTransactionsSchema.parse(await parseJsonBody(c));
      const result = await batchTransactions(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/transactions/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const transactionId = parseUuidParam(c.req.param('id'), 'transactionId');
      const parsed = updateTransactionSchema.parse(await parseJsonBody(c));
      const result = await updateTransaction(db, user.id, transactionId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/transactions/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const transactionId = parseUuidParam(c.req.param('id'), 'transactionId');
      const query = deleteTransactionQuerySchema.parse(c.req.query());
      const result = await deleteTransaction(db, user.id, transactionId, idempotencyKey, query);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/transactions/:id/settle', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const transactionId = parseUuidParam(c.req.param('id'), 'transactionId');
      const parsed = settleTransactionSchema.parse(await parseJsonBody(c));
      const result = await settleTransaction(db, user.id, transactionId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    // ---- MOD-007: Comercial Enxuto, Fiados e Raio-X Comercial ----
    .get('/api/v1/commercial/overview', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = commercialOverviewQuerySchema.parse(c.req.query());
      const payload = await getCommercialOverview(db, user.id, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/commercial/catalog', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listCatalogItemsQuerySchema.parse(c.req.query());
      const payload = await listCatalogItems(db, user.id, query);
      return c.json(payload, 200);
    })
    .post('/api/v1/commercial/catalog', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createCatalogItemSchema.parse(await parseJsonBody(c));
      const result = await createCatalogItem(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/commercial/catalog/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const itemId = parseUuidParam(c.req.param('id'), 'itemId');
      const parsed = updateCatalogItemSchema.parse(await parseJsonBody(c));
      const result = await updateCatalogItem(db, user.id, itemId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/commercial/catalog/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const itemId = parseUuidParam(c.req.param('id'), 'itemId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteCatalogItem(
        db,
        user.id,
        itemId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/commercial/clients', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listClientsQuerySchema.parse(c.req.query());
      const payload = await listClients(db, user.id, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/commercial/clients/:id', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const clientId = parseUuidParam(c.req.param('id'), 'clientId');
      const payload = await getClientDetail(db, user.id, clientId);
      return c.json(payload, 200);
    })
    .post('/api/v1/commercial/clients', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createClientSchema.parse(await parseJsonBody(c));
      const result = await createClient(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/commercial/clients/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const clientId = parseUuidParam(c.req.param('id'), 'clientId');
      const parsed = updateClientSchema.parse(await parseJsonBody(c));
      const result = await updateClient(db, user.id, clientId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/commercial/clients/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const clientId = parseUuidParam(c.req.param('id'), 'clientId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteClient(
        db,
        user.id,
        clientId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/commercial/sales', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listSalesQuerySchema.parse(c.req.query());
      const payload = await listSales(db, user.id, query);
      return c.json(payload, 200);
    })
    .get('/api/v1/commercial/sales/:id', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const saleId = parseUuidParam(c.req.param('id'), 'saleId');
      const payload = await getSaleDetail(db, user.id, saleId);
      return c.json(payload, 200);
    })
    .post('/api/v1/commercial/sales', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createSaleSchema.parse(await parseJsonBody(c));
      const result = await createSale(db, user.id, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .patch('/api/v1/commercial/sales/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const saleId = parseUuidParam(c.req.param('id'), 'saleId');
      const parsed = updateSaleSchema.parse(await parseJsonBody(c));
      const result = await updateSale(db, user.id, saleId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/commercial/sales/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const saleId = parseUuidParam(c.req.param('id'), 'saleId');
      const query = deleteVersionQuerySchema.parse(c.req.query());
      const result = await deleteSale(
        db,
        user.id,
        saleId,
        idempotencyKey,
        query.expectedVersion,
      );
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/commercial/sales/:id/amortizations', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const saleId = parseUuidParam(c.req.param('id'), 'saleId');
      const parsed = createSaleAmortizationSchema.parse(await parseJsonBody(c));
      const result = await createSaleAmortization(db, user.id, saleId, idempotencyKey, parsed);
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete(
      '/api/v1/commercial/sales/:id/amortizations/:amortizationId',
      requireAuth,
      requireIdempotencyKey,
      async (c) => {
        const { db, user, idempotencyKey } = requireMutationContext(c);
        const saleId = parseUuidParam(c.req.param('id'), 'saleId');
        const amortizationId = parseUuidParam(c.req.param('amortizationId'), 'amortizationId');
        const result = await deleteSaleAmortization(
          db,
          user.id,
          saleId,
          amortizationId,
          idempotencyKey,
        );
        return c.json(result.body, result.status as ContentfulStatusCode);
      },
    )
    .get('/api/v1/wrapped', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = wrappedQuerySchema.parse(c.req.query());
      const payload = await getMonthlyWrapped(db, {
        userId: user.id,
        businessModeEnabled: user.businessModeEnabled,
        query,
      });
      return c.json(payload, 200);
    })
    .get('/api/v1/notifications', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const query = listNotificationsQuerySchema.parse(c.req.query());
      const payload = await listNotifications(db, user.id, query, c.get('serverEnv'));
      return c.json(payload, 200);
    })
    .get('/api/v1/notifications/unread-count', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await getUnreadNotificationsCount(db, user.id);
      return c.json(payload, 200);
    })
    .patch('/api/v1/notifications/:id/read', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const notificationId = parseUuidParam(c.req.param('id'), 'id');
      const result = await markNotificationAsRead(db, {
        userId: user.id,
        notificationId,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/notifications/read-all', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const result = await markAllNotificationsAsRead(db, {
        userId: user.id,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .put('/api/v1/notifications/preferences', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = updateNotificationPreferencesSchema.parse(await parseJsonBody(c));
      const result = await updateNotificationPreferences(db, {
        userId: user.id,
        input: parsed,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .get('/api/v1/push/subscriptions', requireAuth, async (c) => {
      const { db, user } = requireSessionContext(c);
      const payload = await listPushSubscriptions(db, user.id, c.get('serverEnv'));
      return c.json(payload, 200);
    })
    .post('/api/v1/push/subscriptions', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const parsed = createPushSubscriptionSchema.parse(await parseJsonBody(c));
      const result = await upsertPushSubscription(db, {
        userId: user.id,
        input: parsed,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/push/subscriptions', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const endpointFromQuery = c.req.query('endpoint');
      const parsed = endpointFromQuery
        ? deletePushSubscriptionSchema.parse({ endpoint: endpointFromQuery })
        : deletePushSubscriptionSchema.parse(await parseJsonBody(c));
      const result = await deletePushSubscription(db, {
        userId: user.id,
        endpoint: parsed.endpoint,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .delete('/api/v1/push/subscriptions/:id', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const subscriptionId = parseUuidParam(c.req.param('id'), 'id');
      const result = await deletePushSubscription(db, {
        userId: user.id,
        subscriptionId,
        idempotencyKey,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    })
    .post('/api/v1/push/test', requireAuth, requireIdempotencyKey, async (c) => {
      const { db, user, idempotencyKey } = requireMutationContext(c);
      const result = await sendTestPushNotification(db, {
        userId: user.id,
        env: c.get('serverEnv'),
        idempotencyKey,
        fetchImpl: options.fetchImpl,
      });
      return c.json(result.body, result.status as ContentfulStatusCode);
    });

  return routes;
}

export type AppType = ReturnType<typeof createApp>;
