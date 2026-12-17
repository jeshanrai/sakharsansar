# Our Story — video assets

Drop these self-hosted video files here. Until they exist, each player shows a
poster still, so the page is never broken.

| File | Used by | What it is | Tips |
|------|---------|-----------|------|
| `farm-loop.mp4` | StoryWelcomeSection ("Nice to meet us") | Short, **silent**, looping farm/valley clip. Autoplays muted. | 8–20s, 1080p, ~4:3 crop, keep under ~6 MB (it autoplays). No audio needed. |
| `jaggery-stirring.mp4` + `jaggery-stirring-poster.jpg` | StoryProcessSection ("How it's made") | Vertical phone clip of thick jaggery worked with a wooden paddle. Muted, looping, lazy-loaded. Poster is the clip's first frame. | 9:16 portrait, H.264, no audio, keep under ~1 MB. When swapping it, use a new filename so caches can't serve the old clip. |

Posters: the players currently reuse `/hero.jpg` and `/farmers/farmer1.jpg`.
To use dedicated stills, add `farm-poster.jpg` / `making-poster.jpg` here and
update the `poster=` prop in the two sections.

Encoding hint (ffmpeg):
```
ffmpeg -i input.mov -vf "scale=1920:-2" -c:v libx264 -crf 24 -preset slow -an farm-loop.mp4
```
(`-an` drops audio — use it for the silent farm loop only.)
