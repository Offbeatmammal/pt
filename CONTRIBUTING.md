# Contributing

Thanks for helping. Two principles decide most questions:

1. **The user's data stays on their device.** No new network requests, no third-party scripts, fonts or services, no analytics. If a feature needs a server, it probably doesn't belong in pt.
2. **Logging must stay quick, calm and kind.** One hand, a couple of taps, no red warnings, no scolding about missed goals.

pt has no build step and no dependencies. Please keep it that way; open an issue first if you think something needs a library.

## Translations

All text lives in `locales/<language>.json`. English (`en.json`) is the reference.

To add a language:

1. Copy `locales/en.json` to `locales/<tag>.json`, using a [BCP 47](https://www.rfc-editor.org/info/bcp47) tag such as `fr`, `de` or `pt-BR`.
2. Translate the values. Leave the keys alone.
3. Add the language to `js/languages.js`, with its name written in that language.
4. Add `'locales/<tag>.json'` to `FILES` in `sw.js` so it works offline.
5. Run `node tools/check-locales.mjs` and fix anything it reports.

A regional variant (`en-US`, `fr-CA`) only needs the strings that differ from its base language; everything else falls back to the base, then to English.

### Things to know

- `{name}` placeholders are filled in by the app. Keep them, and keep their names; you can move them within the sentence.
- Some strings are plurals: an object with `one`, `other` and so on. Use the categories your language needs (see [Unicode plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html)). `other` is always required.
- Numbers, dates, times and units (`250 ml`, `8 fl oz`) are formatted by the browser for the user's locale, so they aren't in the files.
- Words for bodily functions vary a lot. Use what a nurse or physio would say to a patient in your language: plain and respectful, neither clinical nor slang.
- `choice.bristolDetail` describes the seven Bristol stool scale types. Many health services publish the scale in their own language; match their wording where you can.
- Right-to-left languages (Arabic, Hebrew, Persian, Urdu) are switched automatically. The layout uses logical CSS properties, but please check the screens and report anything that looks wrong.

## Code

- Plain ES modules, no frameworks. Build DOM with the `h()` helper in `js/dom.js`; never use `innerHTML` with anything the user or a link supplied.
- Every user-facing string goes through `t()`.
- Anything read from outside (share links, backup files) is validated before use.
- If you add a file, add it to `FILES` in `sw.js` and bump `VERSION`.
- Test on a real phone if you can, one-handed.

## Icons

Icons live in `img/`, not `icons/`: Debian's Apache aliases `/icons/` server-wide to its own icon set, which hides a site's own `icons/` folder.

`img/icon.svg` is the master artwork, `img/icon-maskable.svg` the full-bleed Android version (art inside the 80% safe zone), and `img/favicon.svg` a simplified tab icon. To regenerate the PNGs and `favicon.ico` after editing them (needs `librsvg` and ImageMagick):

```sh
rsvg-convert -w 192 -h 192 img/icon.svg -o img/icon-192.png
rsvg-convert -w 512 -h 512 img/icon.svg -o img/icon-512.png
rsvg-convert -w 512 -h 512 img/icon-maskable.svg -o img/icon-maskable-512.png
rsvg-convert -w 180 -h 180 img/icon-maskable.svg -o img/apple-touch-icon.png
for s in 16 32 48; do rsvg-convert -w $s -h $s img/favicon.svg -o /tmp/fav$s.png; done
magick /tmp/fav16.png /tmp/fav32.png /tmp/fav48.png favicon.ico
```
