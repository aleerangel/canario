import type { ExecutionContext } from 'hono';
import { createApp } from './app';
import type { ServerBindings } from './env';

const app = createApp();

export type { AppType } from './app';

export default {
  fetch(request: Request, env: ServerBindings, ctx: ExecutionContext) {
    return app.fetch(request, env, ctx);
  },
};
