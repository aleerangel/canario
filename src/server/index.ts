import type { ExecutionContext } from 'hono';
import { createApp } from './app';
import { createDatabase } from './db/client';
import { resolveServerEnv, type ServerBindings } from './env';
import { dispatchScheduledEvent } from './modules/cron/service';

const app = createApp();

export type { AppType } from './app';

interface CloudflareScheduledController {
  cron: string;
  scheduledTime: number;
  noRetry(): void;
}

export default {
  fetch(request: Request, env: ServerBindings, ctx: ExecutionContext) {
    return app.fetch(request, env, ctx);
  },

  async scheduled(
    controller: CloudflareScheduledController,
    env: ServerBindings,
    ctx: ExecutionContext,
  ) {
    const serverEnv = resolveServerEnv(env);
    const connection = createDatabase(serverEnv.DATABASE_URL);
    const scheduledNow = new Date(controller.scheduledTime);

    const task = dispatchScheduledEvent(controller.cron, connection.db, serverEnv, {
      now: scheduledNow,
    }).finally(async () => {
      await connection.close();
    });

    ctx.waitUntil(task);
    await task;
  },
};
