# pi-tps-basalt

A pi extension that replaces pi's "Working..." text with what the Basalt server is doing:

```
read   2766 tok/s  ██░░░░░░░░  27%   8.5k/31.2k  0m08s left
think    93 tok/s    236 tok  0m03s
write   126 tok/s    644 tok  0m06s
tools   126 tok/s    749 tok  0m07s
```

- `read`: reading speed, new prompt tokens read (cached ones are left out), time left.
- `think` and `write`: speed, tokens generated, time spent.
- `tools`: pi is running a tool. The numbers are the last reply's.
- `wait`: the request is sent and the server has not started on it.

During compaction the line sits above the input box, near pi's own compaction text.

It reads `/status` and `/slots` from the current model's `baseUrl` with `/v1` removed, while the agent runs. With a server that is not Basalt, pi keeps its own text.

## Install

Add the repo path to `packages` in `~/.pi/agent/settings.json`, then restart pi:

```json
"packages": ["C:\\Repos\\pi-tps-basalt"]
```

Remove `npm:pi-prefill` if it is there. Its bar shows the same read a second time.

## Bar color

Set a pi theme color name (`accent`, `success`, `warning`, `error`, `muted`) or a hex code in `~/.pi/agent/settings.json`, then restart pi. The default is `success`.

```json
"tpsBasalt": { "barColor": "#ff8800" }
```

## Test

```bash
npm test
```
