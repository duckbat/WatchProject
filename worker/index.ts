import handler from 'vinext/server/fetch-handler';

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    return handler.fetch(request, env, ctx);
  },
  // Cron trigger (wrangler.jsonc, every 5 minutes): refreshes the most overdue popular watch, so each popular watch is
  // collected once a day. REFRESH_BATCH watches per run (default 1, about 40 source requests per watch).
  scheduled(_controller: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    // Loaded on demand: a static import would put the 15 MB catalog on every request's cold start.
    const run = async () => {
      const { runScheduledRefresh } = await import('../lib/market-archive/scheduled-refresh');
      return runScheduledRefresh(Math.min(10, Math.max(1, Number(env.REFRESH_BATCH) || 1)));
    };
    ctx.waitUntil(
      run().then(
        (r) => console.log(JSON.stringify({ event: 'scheduled-refresh', ...r })),
        (e) =>
          console.error(
            JSON.stringify({ event: 'scheduled-refresh-failed', message: e instanceof Error ? e.message : String(e) }),
          ),
      ),
    );
  },
};

export default worker;
