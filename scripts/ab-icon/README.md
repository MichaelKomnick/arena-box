# AB (ArenaBox) app icon: themed variants

Handoff note for adding the app icon to the project. The design is final: the **card fan**, a front card with two fanned cards behind it, with angular, slanted "AB" lettering inside the front card.

## Files

- `make_icons.py`: builds the icon for any number of color themes (standard-library Python only)
- `themes.example.json`: three sample themes showing the format

## Run it

```sh
brew install librsvg            # once, for PNG output (rsvg-convert)
python3 make_icons.py themes.json --out out
open out/preview.html           # all themes side by side
```

Each theme produces `out/<name>.svg` and `out/<name>.png` (1024×1024, full bleed, no rounded corners; iOS and Android apply their own mask).

## Theme format

`themes.json` is a list of objects. Only `name` is required; any color left out falls back to the original purple/gold.

| Key | Colors | What it colors |
|---|---|---|
| `bg` | 3 | Background radial gradient: center, middle, edge |
| `face` | 2 | Front card face, top-left to bottom-right |
| `faceBack` | 2 | The two back cards (keep a bit darker than `face`) |
| `edge` | 3 | Card border gradient |
| `innerLine` | 1 | Thin inset line on each card (drawn at 35% opacity) |
| `letter` | 4 | Letter fill, top to bottom |
| `outline` | 1 | Letter outline |
| `glow` | 1 | Glow behind the letters |
| `highlight` | 1 | Small shine marks on the letters |

To build it from the app's themes, map each theme's primary/background colors to `bg`, `face` and `faceBack`, and its accent color to `edge`, `letter` and `glow`. Gold letters work on most dark themes. For **light themes**, darken the background or change `letter`, `outline` and `edge` so the letters stay readable.

## Wiring into the app (switchable by theme)

- **iOS:** use alternate app icons. Add each PNG as an extra icon set in the asset catalog, turn on *Include all app icon assets* (or list them under `CFBundleAlternateIcons`), and call `UIApplication.shared.setAlternateIconName("<IconName>")` when the user picks a theme (`nil` switches back to the default). iOS shows the user a short confirmation alert each time.
- **Android:** add an `<activity-alias>` per theme in `AndroidManifest.xml`, each with its own `android:icon`, and enable one alias / disable the others with `PackageManager.setComponentEnabledSetting`. For adaptive icons, the full-bleed PNG works as the foreground with a solid background, or export the background separately if you want parallax.
