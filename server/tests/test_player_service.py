from __future__ import annotations

import pytest

from server.services.players import PlayerService


def test_list_players_normalizes_stats_and_achievements(player_service: PlayerService) -> None:
    players = player_service.list_players()
    assert players, "Expected seeded players to be returned"

    alice = next(player for player in players if player["name"] == "Alice")

    season_stats = alice["seasons"]["1"]

    assert season_stats["matchesPlayed"] == season_stats["wins"] + season_stats["losses"]
    assert season_stats["winRate"] == pytest.approx(0.6666, rel=1e-3)
    assert season_stats["matchups"] == []
    assert season_stats["finalElo"] is None
    assert season_stats["bestElo"] is None
    assert season_stats["worstElo"] is None
    assert alice["achievement_unlocked"] == ["ace"]
    assert alice["achievements"] == [{"id": "ace", "name": "First to 11"}]


def test_create_player_assigns_new_id_and_persists(player_service: PlayerService, storage) -> None:
    created = player_service.create_player("  Charlie  ")

    assert created["id"] == 3
    assert created["name"] == "Charlie"
    assert created["seasons"]["1"] == {
        "matchesPlayed": 0,
        "wins": 0,
        "losses": 0,
        "winRate": 0,
        "finalElo": None,
        "bestElo": None,
        "worstElo": None,
        "matchups": [],
    }
    assert storage.players_data[-1]["name"] == "Charlie"


def test_create_player_rejects_duplicate_names(player_service: PlayerService) -> None:
    with pytest.raises(ValueError):
        player_service.create_player("alice")


def test_update_player_rejects_conflicting_names(player_service: PlayerService) -> None:
    player_service.create_player("Charlie")

    with pytest.raises(ValueError):
        player_service.update_player(2, "Charlie")


def test_build_head_to_head_reports_recent_game(player_service: PlayerService) -> None:
    matches = [
        {
            "id": 10,
            "players": [1, 2],
            "winner": 1,
            "scores": [11, 9],
            "played_at": "2025-01-05T12:00:00Z",
        },
        {
            "id": 12,
            "players": [1, 2],
            "winner": 2,
            "scores": [8, 11],
            "played_at": "2025-02-01T15:45:00Z",
        },
    ]

    summary = player_service.build_head_to_head(1, 2, matches)

    assert summary["totalMatches"] == 2
    assert summary["playerOneWins"] == 1
    assert summary["playerTwoWins"] == 1
    assert summary["lastGame"]["matchId"] == 12
    assert summary["lastGame"]["scores"] == [8, 11]
    assert summary["lastGame"]["winnerId"] == 2
    assert summary["lastGame"]["winnerName"] == "Bob"


def test_derive_stats_snapshot_counts_matches(player_service: PlayerService) -> None:
    matches = [
        {"players": [1, 2], "winner": 1},
        {"players": [1, 3], "winner": 3},
        {"players": [2, 3], "winner": 2},
    ]

    snapshot = player_service.derive_stats_snapshot(1, matches)

    assert snapshot == {
        "matchesPlayed": 2,
        "wins": 1,
        "losses": 1,
        "matchups": {
            "2": {"wins": 1, "losses": 0, "lastPlayedAt": None, "lastMatchId": None},
            "3": {"wins": 0, "losses": 1, "lastPlayedAt": None, "lastMatchId": None},
        },
    }
