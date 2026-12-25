import express from 'express';
import { notificationServices } from '../services/notification-services';
import { EmbedBuilder, Status } from 'discord.js';
import { compactEmbed, compactPush, notificationColors } from '../services/notification-format';
import type { Client } from 'discord.js';
import type { GameDataService } from '../services/gamedata';
import { getChannelsForRepo } from '../services/webhook-routes';
import { isDigestCommit, handleDigestCommit, type GitHubCommit } from '../services/digest-webhook';
import { syncTaskStatusOnPrMerge } from '../services/task-status-sync';
import { githubWebhookSecret, isValidGithubSignature } from './github-signature';
import { refreshWmPortalFromWebhook } from '../services/wm-portal-refresh';

/** 자기 상한을 스스로 거는 자리. 여기서 100kb 로 먼저 자르면 그 상한은 영영 안 쓰인다 */
const OWN_BODY_LIMIT = new Set(['/kl/uploads', '/kl/note', '/kl/mail/in', '/device-log']);

type RawBodyRequest = express.Request & { rawBody?: Buffer };

export function createGithubWebhookApp(client: Client, gameData: GameDataService) {
  const app = express();
  /* 몸통 읽기.
   *
   * **그림 올리는 자리만 건너뛴다** (TASK-KL-098). 기본 상한(100kb)이 여기서 먼저 걸리면
   * 413 이 나가는데, 그 오류 응답에는 CORS 헤더가 안 붙는다. 브라우저는 그것을 CORS 막힘
   * 으로 보고하고, 진짜 원인(너무 큼)은 화면 어디에도 안 나온다. 실제로 그렇게 한 번 헤맸다.
   * 그 자리는 자기 상한을 스스로 건다 (karmolab-api 의 `/kl/uploads`). */
  /* 방 라우트는 **16kb** 로 좁힌다 (change.copresence-hardening 3단계). 커서 좌표와 편집
     연산은 몇 백 바이트다. 기본 100kb 는 그 자리에서 상한이 아니라 여유다. */
  const roomJson = express.json({ limit: '16kb' });
  // 서명은 파싱 전 원본 바이트로만 검증 가능
  const githubJson = express.json({
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = Buffer.from(buf);
    },
  });
  app.use((req, res, next) => {
    if (OWN_BODY_LIMIT.has(req.path)) return next();
    if (req.path === '/webhook/github') return githubJson(req, res, next);
    return req.path.startsWith('/kl/room/') ? roomJson(req, res, next) : express.json()(req, res, next);
  });

  // YB-020 Step 2. gateway 가 살아있어도 dispatch 가 멈춘 zombie 상태 관측용.
  // discord.js 는 op0 dispatch 마다 'raw' emit. 503 판정엔 안 쓰고 (조용한
  // 시간대 false disconnected 위험) observability 신호로만 노출.
  let lastDispatchAt: number | null = null;
  client.on('raw', () => {
    lastDispatchAt = Date.now();
  });

  app.get('/health', (_req, res) => {
    const gatewayUp = client.isReady() && client.ws.status === Status.Ready;
    res.status(gatewayUp ? 200 : 503).json({
      ok: gatewayUp,
      gateway: gatewayUp ? 'connected' : 'disconnected',
      uptime_sec: Math.floor(process.uptime()),
      ws_status: client.ws.status,
      ws_ping_ms: client.ws.ping,
      ready_at: client.readyAt?.toISOString() ?? null,
      last_dispatch_at: lastDispatchAt ? new Date(lastDispatchAt).toISOString() : null,
      deps: {
        game_data_users: Object.keys(gameData.users ?? {}).length,
      },
    });
  });

  app.post('/webhook/github', async (req, res) => {
    const webhookSecret = githubWebhookSecret();
    const signatureVerified = Boolean(webhookSecret) && isValidGithubSignature((req as RawBodyRequest).rawBody, req.headers['x-hub-signature-256'], webhookSecret);
    if (webhookSecret && !signatureVerified) {
      console.warn('[Webhook] 서명 불일치로 거절');
      res.sendStatus(401);
      return;
    }
    try {
      const event = req.headers['x-github-event'];
      const payload = req.body;
      void refreshWmPortalFromWebhook({ event, payload, signatureVerified,
        deliveryId: typeof req.headers['x-github-delivery'] === 'string' ? req.headers['x-github-delivery'] : undefined,
      }).then(result => {
        if (result.outcome !== 'ignored') console.log(`[wm-portal-refresh] ${result.outcome}${result.httpStatus ? ` HTTP ${result.httpStatus}` : ''}`);
      }).catch(() => console.error('[wm-portal-refresh] failed'));
      console.log(`[Webhook] Received: ${event}`);

      const repoFullName: string | undefined = payload.repository?.full_name;
      const channelIds = getChannelsForRepo(repoFullName);

      // TASK-KAR-092: PR merge → TASK status 자동 sync (디스코드 채널 무관. 매핑
      // 없는 repo 도 KAR-092 가 작동해야 자가발전 루프 폐쇄). 2026-05-22 fix:
      // 이전엔 채널 매칭 없으면 early return → KAR-092 미발동 → fake/외부 webhook
      // 검증 불가능 + 새 repo 추가 시 sync 누락.
      if (event === 'pull_request' && payload.action === 'closed' && payload.pull_request?.merged) {
        const pr = payload.pull_request;
        void syncTaskStatusOnPrMerge(process.env, {
          prNumber: pr.number,
          prTitle: pr.title,
          prBody: pr.body,
        })
          .then(async (r) => {
            console.log(`[task-status-sync] ${r.outcome}: pushed=${r.pushed} skipped=${r.skipped} errors=${r.errors.length}`);
            if (!r.summaryLine) return;
            for (const channelId of channelIds) {
              const channel = await client.channels.fetch(channelId).catch(() => null);
              if (channel?.isSendable()) {
                await notificationServices.deliver('github', () => channel.send({ content: r.summaryLine })).catch(() => {});
              }
            }
          })
          .catch((e) => console.error('[task-status-sync] error:', e?.message ?? e));
      }

      if (channelIds.length === 0) {
        console.warn(
          `[Webhook] ${repoFullName ?? '?'} 매칭 채널 없음. 디스코드 전송 생략 (data/webhook-routes.json 확인)`,
        );
        res.sendStatus(200);
        return;
      }

      const embed = new EmbedBuilder()
        .setAuthor({ name: payload.sender?.login || 'GitHub', iconURL: payload.sender?.avatar_url })
        .setColor(0x4caf50)
        .setFooter({ text: payload.repository?.full_name || '' })
        .setTimestamp();
      let content: string | null = null;

      if (event === 'ping') {
        embed.setTitle(gameData.getMessage('Webhook_Ping_Title')).setDescription(gameData.getMessage('Webhook_Ping_Desc'));
      } else if (event === 'push') {
        if (!payload.commits || !payload.commits.length) {
          res.sendStatus(200);
          return;
        }

        // TASK-YB-004. dev-digest commit 감지: chore(digests): + digests/*.md added.
        // 해당 commit 발견 시 Yawn AI 가공 후 별도 embed 전송 + regular embed skip.
        const digestCommit = payload.commits.find((c: GitHubCommit) => isDigestCommit(c));
        if (digestCommit) {
          res.sendStatus(200);
          // async 이므로 res 먼저 보내고 AI 처리 (최대 수 초 소요)
          void handleDigestCommit(client, digestCommit, repoFullName ?? '', channelIds);
          return;
        }

        content = compactPush(repoFullName ?? 'GitHub', payload.commits, payload.compare);
        if (!content) { res.sendStatus(200); return; }
      } else if (event === 'issues') {
        embed
          .setTitle(gameData.getMessage('Webhook_Issue_Title', payload.issue?.number, payload.action))
          .setDescription(gameData.getMessage('Webhook_Issue_Desc', payload.issue?.title, payload.issue?.html_url))
          .setColor(payload.action === 'opened' ? 0xff9800 : 0x4285f4);
      } else if (event === 'pull_request') {
        const pr = payload.pull_request;
        if (!pr) {
          res.sendStatus(200);
          return;
        }
        let action: string = payload.action;
        if (action === 'closed' && pr.merged) action = 'merged';

        const colorByAction: Record<string, number> = {
          opened: 0x2cbe4e,
          reopened: 0xff9800,
          merged: 0x6f42c1,
          closed: 0xcb2431,
          ready_for_review: 0x4285f4,
        };
        if (!(action in colorByAction)) {
          console.log(`[Webhook] PR action 무시: ${action}`);
          res.sendStatus(200);
          return;
        }

        embed
          .setTitle(gameData.getMessage('Webhook_PR_Title', pr.number, action))
          .setDescription(
            gameData.getMessage(
              'Webhook_PR_Desc',
              pr.title,
              pr.html_url,
              pr.head?.ref ?? '?',
              pr.base?.ref ?? '?',
            ),
          )
          .setColor(colorByAction[action]);
      } else if (event === 'release') {
        const release = payload.release;
        if (!release || payload.action !== 'published') {
          console.log(`[Webhook] Release action 무시: ${payload.action}`);
          res.sendStatus(200);
          return;
        }
        embed
          .setTitle(gameData.getMessage('Webhook_Release_Title', release.tag_name))
          .setDescription(
            gameData.getMessage(
              'Webhook_Release_Desc',
              release.name || release.tag_name,
              release.html_url,
            ),
          )
          .setColor(release.prerelease ? 0xff9800 : 0x6f42c1);
      } else {
        console.log(`[Webhook] 처리 안 함(디스코드 미전송): ${String(event)}. push|issues|pull_request|release|ping 만 임베드`);
        res.sendStatus(200);
        return;
      }

      for (const channelId of channelIds) {
        const channel = await client.channels.fetch(channelId).catch(() => null);
        if (channel?.isSendable()) {
          const compact = content ? { color: notificationColors.change, description: content } : compactEmbed(embed.data.title ?? 'GitHub', embed.data.description ?? '', embed.data.color ?? notificationColors.change, repoFullName);
          await notificationServices.deliver('github', () => channel.send({ embeds: [compact], allowedMentions: { parse: [] } }), channelId).catch((e: unknown) =>
            console.error('[Webhook] 채널 전송 실패:', channelId, e instanceof Error ? e.message : String(e)),
          );
        }
      }

      res.sendStatus(200);
    } catch (err: unknown) {
      console.error('[Webhook] Error:', err instanceof Error ? err.message : String(err));
      res.sendStatus(500);
    }
  });

  return app;
}
