import "server-only";

import { getServices, withWriteLock } from "@/lib/server/services/factory";
import { handleApiError, jsonNoStore } from "@/lib/server/http";
import { isTournamentFormat } from "@/lib/tournamentSeries";
import type { GroupScope, HandlerContext } from "@/lib/server/routes/scope";
import type { CreateTournamentRequest, RecordTournamentMatchRequest, UpdateTournamentRequest } from "@/lib/types";

// The tournament routes of one group (#265): /tournaments, /tournaments/[tournamentId]
// and its matches.

/** GET and POST /tournaments. */
export function tournamentsRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const { tournamentService } = await getServices(await scope.read(await params));
        return jsonNoStore(tournamentService.listTournaments());
      } catch (error) {
        return handleApiError(error);
      }
    },

    async POST(request: Request, { params }: HandlerContext) {
      try {
        const group = await scope.write(request, await params, "tournament.create");
        const payload = (await request.json().catch(() => ({}))) as Partial<CreateTournamentRequest>;
        const tournament = await withWriteLock(
          ({ tournamentService }) =>
            tournamentService.createTournament(
              String(payload.name ?? ""),
              Array.isArray(payload.participantIds) ? payload.participantIds.map(Number) : [],
              { kind: payload.kind, groupCount: payload.groupCount, advancePerGroup: payload.advancePerGroup, anyOrder: payload.anyOrder, formats: payload.formats },
            ),
          group,
        );
        return jsonNoStore(tournament, { status: 201 });
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** GET, PATCH and DELETE /tournaments/[tournamentId]. */
export function tournamentRoute(scope: GroupScope) {
  return {
    async GET(_request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const { tournamentService } = await getServices(await scope.read(resolvedParams));
        return jsonNoStore(tournamentService.getTournament(resolvedParams.tournamentId));
      } catch (error) {
        return handleApiError(error);
      }
    },

    async DELETE(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "tournament.delete");
        await withWriteLock(({ tournamentService }) => tournamentService.deleteTournament(resolvedParams.tournamentId), group);
        return jsonNoStore({ success: true });
      } catch (error) {
        return handleApiError(error);
      }
    },

    /** Changes a running tournament's series lengths: `{ formats }`, null for any length. */
    async PATCH(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "tournament.update");
        const payload = (await request.json().catch(() => ({}))) as Partial<UpdateTournamentRequest>;
        if (!("formats" in payload)) {
          return jsonNoStore({ error: "formats is required: the series lengths, or null for any length" }, { status: 400 });
        }
        const tournament = await withWriteLock(
          ({ tournamentService }) => tournamentService.setFormats(resolvedParams.tournamentId, payload.formats),
          group,
        );
        return jsonNoStore(tournament);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}

/** PUT /tournaments/[tournamentId]/matches/[matchId]: records a tournament match's result. */
export function tournamentMatchRoute(scope: GroupScope) {
  return {
    async PUT(request: Request, { params }: HandlerContext) {
      try {
        const resolvedParams = await params;
        const group = await scope.write(request, resolvedParams, "tournamentMatch.record");
        const { tournamentId, matchId } = resolvedParams;
        const payload = (await request.json().catch(() => ({}))) as Partial<RecordTournamentMatchRequest>;

        const winnerId = Number(payload.winnerId);
        const scores = payload.scores;
        const format = isTournamentFormat(payload.format) ? payload.format : "bo1";

        if (!Number.isFinite(winnerId) || winnerId <= 0) {
          return jsonNoStore({ error: "Valid winnerId is required" }, { status: 400 });
        }
        if (
          !Array.isArray(scores) ||
          scores.length === 0 ||
          !scores.every((g) => Array.isArray(g) && g.length === 2 && Number.isFinite(g[0]) && Number.isFinite(g[1]))
        ) {
          return jsonNoStore({ error: "Scores must be an array of [p1, p2] game pairs" }, { status: 400 });
        }

        const tournament = await withWriteLock(
          ({ tournamentService }) =>
            tournamentService.recordMatchResult(
              tournamentId,
              matchId,
              winnerId,
              scores.map(([p1, p2]) => [Number(p1), Number(p2)] as [number, number]),
              format,
            ),
          group,
        );
        return jsonNoStore(tournament);
      } catch (error) {
        return handleApiError(error);
      }
    },
  };
}
