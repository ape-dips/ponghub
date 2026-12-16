#!/usr/bin/env bash
# watch-agents.sh <budget-usd> <terminal>...
# Prints one line per event: an agent passing the budget (once), finishing, or disappearing.
# Exits when every agent is done or gone. Meant for Monitor or a background Bash call.
budget=$1
shift
pending=" $* "
warned=" "
while [ -n "${pending// /}" ]; do
  for t in $pending; do
    j=$(hc get --json "$t" 2>/dev/null)
    if [ -z "$j" ]; then
      echo "$t: gone"
      pending=${pending/ $t / }
      continue
    fi
    cost=$(hc read "$t" 2>/dev/null | grep -oE '\$[0-9.]+ session' | tail -1 | grep -oE '[0-9.]+')
    if [ -n "$cost" ] && [[ "$warned" != *" $t "* ]] && awk "BEGIN{exit !($cost >= $budget)}"; then
      echo "$t: passed \$$budget (now \$$cost)"
      warned="$warned$t "
    fi
    if echo "$j" | grep -qE '"(status|state)":"(done|idle|exited|dead)"'; then
      echo "$t: done at \$${cost:-?}"
      pending=${pending/ $t / }
    fi
  done
  [ -n "${pending// /}" ] && sleep 60
done

exit 0
