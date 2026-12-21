# pi-tps-basalt

A pi extension that shows what a Basalt server is doing in pi's footer: the prompt it is reading, then the tokens generated so far and the speed. It reads the server's `/status` once a second, so it also covers requests pi makes outside the chat, such as compaction summaries.

It polls the current model's `baseUrl` with `/v1` removed. Servers that are not Basalt are checked every 10 seconds and show nothing.

## Install

Add the repo path to `packages` in `~/.pi/agent/settings.json`, then restart pi:

```json
"packages": ["C:\\Repos\\pi-tps-basalt"]
```
