#!/usr/bin/env bash
# watch-agents.sh <terminal>...
# Prints one line per event: an agent finishing or disappearing. Exits when
# every agent is done or gone. Meant for Monitor or a background Bash call.
# herdr sometimes doesn't answer on a busy laptop, so an agent is only called
# gone after `hc get` fails three times in a row.
pending=" $* "
while [ -n "${pending// /}" ]; do
  for t in $pending; do
    j=""
    for attempt in 1 2 3; do
      j=$(hc get --json "$t" 2>/dev/null)
      [ -n "$j" ] && break
      [ "$attempt" -lt 3 ] && sleep 5
    done
    if [ -z "$j" ]; then
      echo "$t: gone"
      pending=${pending/ $t / }
      continue
    fi
    if echo "$j" | grep -qE '"(status|state)":"(done|idle|exited|dead)"'; then
      echo "$t: done"
      pending=${pending/ $t / }
    fi
  done
  [ -n "${pending// /}" ] && sleep 60
done

exit 0
