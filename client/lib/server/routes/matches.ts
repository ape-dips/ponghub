import "server-only";

import { NextResponse } from "next/server";
import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { isFeatureEnabled } from "@/lib/featureToggles";
import type { GroupScope, HandlerContext } from "@/lib/server/routes/scope";

// The match routes of one group (#265): /matches, /matches/[matchId] and /matchup.

/** GET and POST /matches. */
export function matchesRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { matchService } = await getServices(await scope.read(await params));
        return jsonNoStore(matchService.listMatches());
      } catch (error) {
        return handleApiError(error);
      }
    },

    async POST(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.write(request, await params, "match.record");
        const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const match = await withWriteLock(({ matchService }) => matchService.recordMatch(payload), group);
        return jsonNoStore(match, { status: 201 });
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** PUT and DELETE /matches/[matchId]. */
export function matchRoute(scope: GroupScope) {
  return {
    async PUT(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "match.update");
        const matchId = Number(resolvedParams.matchId);
        if (!Number.isInteger(matchId)) {
          return jsonError("Match was not found", 404);
        }

        const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const match = await withWriteLock(({ matchService }) => matchService.updateMatch(matchId, payload), group);
        return jsonNoStore(match, { status: 200 });
      } catch (error) {
        return handleApiError(error);
      }
    },

    async DELETE(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "match.delete");
        const matchId = Number(resolvedParams.matchId);
        if (!Number.isInteger(matchId)) {
          return jsonError("Match was not found", 404);
        }

        await withWriteLock(({ matchService }) => matchService.deleteMatch(matchId), group);
        return applyNoStore(new NextResponse(null, { status: 204 }));
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** GET /matchup?player_one=&player_two=: the preview before two players meet. */
export function matchupRoute(scope: GroupScope) {
  return {
    async GET(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.read(await params);
        const url = new URL(request.url);
        const playerOneId = url.searchParams.get("player_one");
        const playerTwoId = url.searchParams.get("player_two");

        if (!playerOneId || !playerTwoId) {
          return jsonError("Both player_one and player_two query params are required", 400);
        }

        const playerOne = Number(playerOneId);
        const playerTwo = Number(playerTwoId);
        if (!Number.isInteger(playerOne) || !Number.isInteger(playerTwo)) {
          return jsonError("Both player_one and player_two query params are required", 400);
        }

        const { matchService } = await getServices(group);
        const preview = matchService.matchupPreview(playerOne, playerTwo);
        const matchTotalsEnabled = isFeatureEnabled("leaderboardMatchTotals");
        const payload = matchTotalsEnabled
          ? preview
          : {
              ...preview,
              headToHead: {
                playerOneWinRate: preview.headToHead.playerOneWinRate,
                playerTwoWinRate: preview.headToHead.playerTwoWinRate,
                lastGame: preview.headToHead.lastGame,
              },
            };
        return jsonNoStore(payload);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}
