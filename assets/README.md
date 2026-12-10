# assets/

Etherea ships **no binary assets**: every texture, sound and model is generated procedurally in the browser, so the game has no missing-file failure modes and no licensing questions.

Optional overrides (all safe to leave empty):

* Add `<meta name="etherea-assets">` to `index.html` and create `assets/manifest.json`:
  `{ "textures": { "grass": "assets/textures/grass.jpg", "rock": "assets/textures/rock.jpg" } }`
  Keys that can be overridden: `grass dirt cobble rock bark birchBark leaf leafPink plank ashlar marble parquet waterNormal`.
  A file that fails to load is logged and the procedural texture is used instead.
* Do not add copyrighted music. Songs are opened on Spotify through the original track links.
