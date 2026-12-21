// The keys a league (a group, in storage's words) owns, each stored at the
// environment's prefix + the league's namespace (`g:<id>:`, "" for the legacy
// league) + its name. KvStorage (lib/server/storage.ts) reads and saves them;
// deleting a league (#326) and moving the legacy league to a normal league
// (scripts/move-legacy-league.mjs, #413) go through this list, so a key a
// league owns must be on it (tests/unit/groupKeys.test.ts checks KvStorage's).
// Plain JavaScript so the script can import it without a build.

/** A league's key names, as KvStorage uses them. */
export const GROUP_KEY = Object.freeze({
  players: "players",
  matches: "matches",
  /** The highest match id ever handed out (#139), as a one-item list. */
  lastMatchId: "matches:lastId",
  seasons: "seasons",
  tournaments: "tournaments",
});

/** Every key a league owns. Not its write lock, which only lives while a write runs. */
export const GROUP_DATA_KEYS = Object.freeze(Object.values(GROUP_KEY));

/** The league's write lock (KvStorage.withWriteLock). */
export const GROUP_WRITE_LOCK = "lock:writes";
