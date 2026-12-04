#!/usr/bin/env bash

set -u

echo "======================================"
echo "       CODEX SESSION RECOVERY"
echo "======================================"

# Find Codex app-server processes from VS Code extension
declare -a PIDS=()
declare -a PPIDS=()
declare -a ELAPSED=()

while read -r pid ppid elapsed args; do
    [[ -z "${pid:-}" ]] && continue

    if [[ "$args" == *"/.vscode-server/extensions/openai.chatgpt-"* ]] &&
       [[ "$args" == *" app-server "* ]]; then

        PIDS+=("$pid")
        PPIDS+=("$ppid")
        ELAPSED+=("$elapsed")
    fi
done < <(ps -eo pid=,ppid=,etimes=,args=)

COUNT=${#PIDS[@]}

if (( COUNT == 0 )); then
    echo "No Codex app-server processes found."
    exit 0
fi

echo
echo "Found $COUNT Codex process(es):"

NEWEST=0

for ((i=0; i<COUNT; i++)); do
    printf "PID: %-10s Parent: %-10s Running: %s seconds\n" \
        "${PIDS[$i]}" "${PPIDS[$i]}" "${ELAPSED[$i]}"

    if (( ELAPSED[i] < ELAPSED[NEWEST] )); then
        NEWEST=$i
    fi
done

if (( COUNT == 1 )); then
    echo
    echo "Only one Codex process exists. Nothing to clean."
    exit 0
fi

KEEP_PID="${PIDS[$NEWEST]}"

echo
echo "Newest process: $KEEP_PID"
echo "This process will be preserved."
echo
echo "Older Codex app-server processes will be stopped."
echo "This can interrupt conversations running in those processes."
read -r -p "Continue? (y/N): " CONFIRM

if [[ "$CONFIRM" != "y" && "$CONFIRM" != "Y" ]]; then
    echo "Cancelled. No processes changed."
    exit 0
fi

for ((i=0; i<COUNT; i++)); do
    PID="${PIDS[$i]}"

    [[ "$PID" == "$KEEP_PID" ]] && continue

    if kill -0 "$PID" 2>/dev/null; then
        echo "Stopping stale Codex process: $PID"
        kill -TERM "$PID"
    fi
done

sleep 3

echo
echo "======================================"
echo "          CLEANUP RESULTS"
echo "======================================"

for ((i=0; i<COUNT; i++)); do
    PID="${PIDS[$i]}"

    if kill -0 "$PID" 2>/dev/null; then
        echo "STILL RUNNING: $PID"
    else
        echo "STOPPED: $PID"
    fi
done

echo
echo "Preserved Codex PID: $KEEP_PID"
echo
echo "If the chat remains locked, check whether"
echo "the same conversation is open in another client."