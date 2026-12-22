# pi-tps-basalt

A pi extension that shows what a Basalt server is doing, on one line under the input box that never disappears:

```
read      8.5k / 31.2k    2766 tok/s     0m 08s left  ██░░░░░░░░   27%
think              236      93 tok/s     0m 03s
write              644     126 tok/s     0m 06s
idle               749     137 tok/s     0m 07s
```

- `read`: prompt tokens read, reading speed, time left.
- `think` and `write`: tokens generated, speed, time spent.
- `wait`: the request is queued.
- `idle`: the last reply's numbers.
- `-`: the current model's server is not Basalt.

It reads `/status` and `/slots` from the current model's `baseUrl` with `/v1` removed, so it also covers requests pi makes outside the chat, such as compaction summaries.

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
