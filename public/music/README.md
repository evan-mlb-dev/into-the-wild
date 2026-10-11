# Music

The game plays original chiptune loops by default. To use your own tracks, put the audio
files in this folder and list them per slot in `manifest.json`, for example:

```json
{
  "map": ["route.ogg"],
  "battle": ["wild-battle.ogg"],
  "boss": ["gym-leader.ogg"],
  "legendary": ["legendary.ogg"]
}
```

`boss` and `legendary` fall back on `battle` when missing. Only use files you have the right to use.
