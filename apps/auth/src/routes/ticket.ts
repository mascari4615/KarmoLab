// POST /auth/ticket {aud} -> {ticket}
import { isAudienceOrigin, TICKET_AUDIENCES, type Audience } from '../http/origins.ts';
import { sendJson } from '../http/respond.ts';
import { signedIn, type Deps, type Route } from './context.ts';

export function ticketRoutes(deps: Deps): Route[] {
  const issue = signedIn(deps, (ctx, account, session) => {
    const aud = ctx.body.aud as Audience;
    sendJson(ctx.res, 200, { ticket: deps.tickets.issue({ accountId: account.id, sessionId: session.id, aud }) });
  });

  return [
    {
      method: 'POST',
      path: '/auth/ticket',
      handle: (ctx) => {
        const { aud } = ctx.body;
        if (typeof aud !== 'string' || !Object.hasOwn(TICKET_AUDIENCES, aud)) return sendJson(ctx.res, 400, { error: 'bad_audience' });
        if (!isAudienceOrigin(aud as Audience, ctx.req.headers.origin ?? '')) return sendJson(ctx.res, 403, { error: 'bad_origin' });
        return issue(ctx);
      },
    },
  ];
}
