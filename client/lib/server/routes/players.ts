import "server-only";

import { NextResponse } from "next/server";
import { playerNameError } from "@/features/players/domain/playerName";
import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { applyNoStore, handleApiError, jsonError, jsonNoStore } from "@/lib/server/http";
import { isFeatureEnabled } from "@/lib/featureToggles";
import type { GroupScope, HandlerContext } from "@/lib/server/routes/scope";

// The player routes of one group (#265): /players, /players/[playerId] and its matchups.

/** GET and POST /players. */
export function playersRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { playerService } = await getServices(await scope.read(await params));
        return jsonNoStore(playerService.listPlayers());
      } catch (error) {
        return handleApiError(error);
      }
    },

    async POST(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.write(request, await params, "player.create");
        const payload = (await request.json().catch(() => ({}))) as { name?: string };
        const name = payload.name;
        const nameError = playerNameError(name);
        if (nameError || typeof name !== "string") {
          return jsonNoStore({ error: nameError }, { status: 400 });
        }

        const created = await withWriteLock(({ playerService }) => playerService.createPlayer(name), group);
        return jsonNoStore(created, { status: 201 });
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** PUT and DELETE /players/[playerId]. */
export function playerRoute(scope: GroupScope) {
  return {
    async PUT(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "player.update");
        const playerId = Number(resolvedParams.playerId);
        if (!Number.isInteger(playerId)) {
          return jsonError("Player not found", 404);
        }

        const payload = (await request.json().catch(() => ({}))) as { name?: string };
        const name = payload.name;
        const nameError = playerNameError(name);
        if (nameError || typeof name !== "string") {
          return jsonError(nameError ?? "Name must be provided", 400);
        }

        const updated = await withWriteLock(({ playerService }) => playerService.updatePlayer(playerId, name), group);
        return jsonNoStore(updated);
      } catch (error) {
        return handleApiError(error);
      }
    },

    async DELETE(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "player.delete");
        const playerId = Number(resolvedParams.playerId);
        if (!Number.isInteger(playerId)) {
          return jsonError("Player not found", 404);
        }

        await withWriteLock(({ playerService }) => playerService.deletePlayer(playerId), group);
        return applyNoStore(new NextResponse(null, { status: 204 }));
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** GET /players/[playerId]/matchups: the player's record against each opponent. */
export function playerMatchupsRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.read(resolvedParams);
        const playerId = Number(resolvedParams.playerId);
        if (!Number.isInteger(playerId)) {
          return jsonError("Player not found", 404);
        }

        const { playerService, matchService } = await getServices(group);
        const matchups = playerService.getPlayerMatchups(playerId, matchService.getMatches());
        const matchTotalsEnabled = isFeatureEnabled("leaderboardMatchTotals");
        const payload = matchTotalsEnabled
          ? matchups
          : matchups.map((m) => ({
              opponentId: m.opponentId,
              opponentName: m.opponentName,
              winRate: m.winRate,
              lastPlayedAt: m.lastPlayedAt,
              lastMatchId: m.lastMatchId,
            }));
        return jsonNoStore(payload);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}
