import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
  // Cloudflare runs this every five minutes (see scripts/deploy-cloudflare.mjs),
  // so reminders no longer wait on GitHub's schedule. Hosts without a cron
  // trigger never call it.
  async scheduled(_controller: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    if (!env.REMINDER_SCHEDULER_TOKEN) return;
    const request = new Request("https://scheduler.internal/api/reminders/deliver", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.REMINDER_SCHEDULER_TOKEN },
    });
    const response = await handler.fetch(request, env, ctx as ExecutionContext<{ CONNECTORS?: ConnectorBinding }>);
    if (!response.ok) console.warn("Scheduled reminder check returned", response.status);
  },
};

export default worker;
