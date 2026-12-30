# Darknet file processing

The game requires `DarkscapeNavigator.exe` on `home` to unlock the darknet API. Until you buy it through the TOR router, `run automate.js` skips the locked service and a direct launch on home prints an unlock hint and exits. Neither script makes the purchase. After buying it, rerun the launcher or start the agent directly.

Sync both scripts to `home`. Use `run darknet-agent.js` on `home` or start it through `run automate.js`. The [home manager](../src/darknet-agent.js) starts [darknet-field.js](../src/darknet-field.js) on `darkweb` if needed and stays on home to collect reports. Each worker needs only the field script and passes its version to the next worker. A second home launch reports the manager's PID and exits.

## Choosing the next solver

On home, use `run darknet-agent.js --models` to print the saved list and exit. You can run it while the manager is active. It leaves the queues, saved data and workers alone.

The list puts older worker versions first to highlight upgrade delays. Within each version, the highest counts come first. Read the current version's rows to choose which solver to work on next.

| Agent | Reports | Model |
| --- | ---: | --- |
| v7 | 3 | Model X |
| v8 | 24 | Model Y |
| v8 | 15 | Model Z |

In this example, home runs v8. Model Y leads the current list. The three X reports came from v7 workers after the upgrade. Each one disappears ten minutes after home received it. At zero, the row disappears. A quiet worker can still be running an old version.

Each report counts one encounter with an online, locked neighbor for which the worker has no matching solver. A failed attempt by an existing solver adds nothing. The partial `FreshInstall_1.0` solver only covers some cases. Even a host with too little RAM to run a worker can contribute a report.

A worker counts a continuously visible neighbor once. Two workers seeing the same host can each count it. A returning neighbor or a restarted worker can add another report. Treat this as a guide to how often workers encounter each model.

Reserve port **4851** for model reports. Workers send the model ID and their own version, with no hostnames or clues. If the port is full, a worker retries on the next scan while the encounter continues. Version 7 is the first worker that sends these reports.

Home checks the port and prunes expired reports once a second. It saves the current counts and individually timed older reports in `/darknet/models.json`. Restarting the same manager version keeps the tally. Starting the manager with an upgraded field version resets the list. New reports from older workers then count for ten minutes each. Viteburner leaves this file in the game.

## Manual unlocks

Unlocking a server in the Dark Net browser gives you access. Bitburner [checks each script's own session](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/DarkNet/effects/offlineServerHandling.ts#L95-L121) before allowing it to copy or start a worker there. A neighboring agent with a session can deploy automatically. The existing ZeroLogon check also remains available after an agent restarts.

If an unlocked neighbor has enough RAM but the observing agent lacks a session, the agent prints a terminal notice with the target hostname. Start `darknet-field.js` on that host in the Dark Net browser. Leave the arguments empty. The agents recognize this as a manual launch and leave it running. They never read your browser password. Each observer prints once while the same condition persists, so several neighbors can report the same host.

## RAM and upgrades

Use `mem darknet-agent.js` and `mem darknet-field.js` on home to check the installed scripts. The manager checks space on `darkweb` at startup. Field workers check each neighbor against their own one-thread RAM cost. Used RAM already includes the server owner's blocked RAM. An exact fit is enough. If space is short, the worker skips copying and launching there and checks again on the next five-second scan.

After syncing both scripts, stop the old manager on home and run `run darknet-agent.js` again. The version 7 worker replaces older versioned workers only after the new process starts. For a manual worker started without arguments, restart it yourself to load an update. Keep the local maps and home inventory in place so saved receipts survive the upgrade.

If a remote host lacks RAM for both versions, stop just the old worker on that host to free space. For `darkweb`, restart the home manager to retry the launch. Other reachable hosts get another chance on the next five-second neighbor scan. If the field script is missing, sync it to home and restart the manager. Home can still collect reports from existing workers when startup fails.

## Cache rewards

Workers automatically open every `.cache` and `.d.cache` they find. [Opening consumes the cache](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/NetscriptFunctions/Darknet.ts#L286-L300) and [reduces karma](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/DarkNet/effects/cacheFiles.ts#L657-L727). Each success prints the filename, host, reward message and karma change to the terminal and shows the same message in a five-second toast. The worker suppresses the game's default toast. A failed attempt produces a log warning and the worker retries if the cache is still present.

Look for status `opened` in the local map or home inventory. The `receipt` contains `openedAt` and the game's reward details, including `message`, `karmaLoss` and any generated file paths. The worker can resend a saved receipt after the cache has disappeared without repeating either notification. Newly generated readable files enter the ordinary scan on the next pass.

## Home inventory

On `home`, use `cat /darknet/inventory.json` after the first report. Each entry records the source host, original path, status, first observation time at home, length when available and the path of the saved copy. The inventory keeps earlier versions. A null path means only metadata was collected.

The manager writes new copies under `/darknet/files/`. It checks the home root, the original path and the archive for matching names and compares the complete text, including whitespace and case. It checks all numbered copies before choosing the first free suffix. For example, three agents can report the same name and produce just two files.

| Source | Original | Contents | Saved path |
| --- | --- | --- | --- |
| darkweb | `notes.txt` | `alpha` | `/darknet/files/notes.txt` |
| beta | `notes.txt` | `ALPHA` | `/darknet/files/notes-1.txt` |
| gamma | `notes.txt` | `alpha` | `/darknet/files/notes.txt` |

The manager reuses exact matches, including files already on `home`. New archive names use the basename and replace characters outside letters, digits, dots, hyphens and underscores with underscores. Text and JSON keep their extensions. Literature and messages are saved as raw text with an extra `.txt` extension. Cache receipts and oversized file metadata go in the index only. Viteburner excludes the inventory and archive from downloads to the project.

Workers send reports over [Netscript port](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/NetscriptFunctions/Port.ts) **4850**. Reserve that port for this script. A full port delays delivery until a later scan. Workers resend currently present files when they restart or detect a new home manager. Home checks the queue once per second, processes up to 32 reports at a time and removes each valid report after saving it. If the index is unreadable, a write fails or another script's message is at the head of the queue, the manager warns and retries. The queue is temporary and resets when the game restarts.

## Local discoveries

Each worker keeps its own `/darknet-map.txt`. Look under `map[hostname].files[filename]` for the latest observation. A clue's `server` field identifies the server named in the clue. The map key identifies where the agent found it. File findings do not trigger solver attempts.

## Handling rules

| File | Purpose and handling |
| --- | --- |
| `.cache` | Claim the reward on the host, print it to the terminal, show a toast and send the receipt to `home`. |
| `.txt` | Read labeled notes and [Bitburner's generated clues](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/DarkNet/effects/effects.ts). Keep named passwords, unnamed reminders, partial hints and common password candidates distinct. |
| `.lit` | Strip markup and look for labeled clues in the literature. Never render the HTML. |
| `.msg` | Read messages as plain text and look for the same labels as in notes. |
| `.json` | Parse JSON and collect recognized fields from each object, including nested objects and arrays. On a syntax error, save the exact input in `raw` with status `invalid-json`. |

Recognized fields include `server`, `modelId`, `password`, `passwordHint`, `passwordLength`, `passwordFormat` and `data`. Text labels accept `:` or `=`. The agent also accepts `hostname`, `model`, `hint` and `clue` as aliases. It stores results in `findings` and leaves the original readable files intact. Logs show file names and counts or status, without clue values.

## Refresh and recovery

- A scan visits each supported path once and excludes the root map. The agent reads text and JSON again when creation or modification time changes. It ignores access time. [Netscript metadata](https://github.com/bitburner-official/bitburner-src/blob/v3.0.2/src/NetscriptFunctions.ts#L1053-L1083) is unavailable for messages and literature, so the agent tracks these fixed game assets by name.
- When a file disappears, its last observation stays in the map with `missing: true`. Reappearance triggers a fresh observation. Use the stored status to distinguish empty files and files longer than 65,536 UTF-16 code units. The length check happens after reading because metadata omits file size. Oversized content is neither parsed nor stored.
- A read failure leaves the last good observation intact. The agent retries on the next scan and warns once per failure. If the map is unreadable or has an unexpected structure, the agent leaves it untouched and keeps discoveries in memory. They persist across restarts only after a successful save.

Run `node --test tools/darknet*.test.mjs` for the simulated Netscript checks.
