# Adding decor items

Every item in the mushroom home is **one picture** in `web/art/items/` plus **one line** in `web/art/items/catalog.json`.

## The easy way: send me a sheet

1. Make a sheet in Nano Banana: one category per sheet, a 3 by 2 grid of 6 items on a solid magenta (#FF00FF) background, each item centred in its cell with space around it, no shadows, no text.
2. Attach the picture in our chat and tell me the category and the names (left to right, top to bottom), and which holiday it unlocks for, if any.
3. I cut it into single pictures, add the lines, and send back the updated app.

To swap one of my placeholders for your art, give the new item the same name as the placeholder (for example "Pink armchair"). It keeps its place in the list, its holiday and anything already in her room.

## Doing it yourself

The cutter is `tools/cut_sheet.py` (needs Python 3 with Pillow and numpy):

```
python3 tools/cut_sheet.py sofas.png --cat seat --names "Velvet sofa, Rocking chair, Pink pouf, Bean bag, Chaise, Stool"
```

- `--height 44` sets how tall the item is in the room (the room is 180 x 390 room pixels, the pet is about 50 tall, the tall bookshelf 114, your pink armchair 56 and rocking chair 62). Give one number or one per item: `--height "44, 60, 18"`.
- `--unlock hanukkah` makes them holiday items. Choices: `start` (always there), `gift` (only you can hand it out), `christmas` (December), `rosh_hashanah`, `yom_kippur`, `sukkot`, `hanukkah`, `tu_bishvat`, `purim`, `passover`, `shavuot`.
- `--width 70` sets the width instead of the height (handy for rugs and banners). A list works too, with 0 meaning "use the height": `--width "0, 0, 66"`.
- `--place wall` for things that hang, `flat` for rugs. Wall art, certificates and rugs get this by themselves.
- `--blobs` finds items by shape when the sheet isn't a neat grid. `--dry-run` only makes the preview.
- It saves a preview next to your sheet (`sofas_cut.png`) so you can check the cut.

## One line in catalog.json

```
{"id": "velvet_sofa", "name": "Velvet sofa", "cat": "seat", "place": "floor", "unlock": "start", "shadow": true, "file": "items/velvet_sofa.png", "size": [70, 44]},
```

| Field | Meaning |
|---|---|
| `id` | short unique name, letters and underscores |
| `name` | what she sees |
| `cat` | tab in the add sheet: seat, shelf, table, small, lamp, rug, wall, cert, plant, holiday |
| `place` | `floor` (stands; can go on tables and shelves), `wall` (hangs), `flat` (rugs, under everything) |
| `unlock` | see the list above |
| `size` | `[width, height]` in room pixels. The picture can be 1x, 2x, 3x or 4x that size; the app scales it. |
| `shadow` | soft shadow on the floor (big furniture) |
| `fileOn`, `light`, `glow` | lamps: a second picture for "on", where the bulb is (`[x, y]` inside the item) and how far the light spreads |
| `candles` | the menorah: `items/menorah_{n}.png`, one picture for each night, 0 to 8 |
| `kind: "certificate"`, `doc` | certificate frames: `doc` is the `[x, y, w, h]` box inside the frame where her photo goes. With `--cat cert` the cutter finds the blank paper and sets it for you. |

`start_layout` at the end of the file is the room a new plant starts with.

## Holidays

The app works out the Jewish holidays from the Hebrew calendar, so nothing needs updating each year. Items unlock from the evening a holiday starts (the day before on the normal calendar) and stay unlocked for good. On each holiday she gets a short hello with a nudge to decorate at home too. From writer mode (tap the version number in the menu five times) you can hand out a locked item early: open decorate, tap Add, and tap the locked item.

## Certificates

Certificate photos are **not** files in this folder. Add them in the app: Menu, Certificates, take or pick a photo, type the caption (like "Math excellence"). The app keeps a shrunk copy in your Firebase database with this plant and never puts it on the website. Then, while decorating, add a certificate frame and pick the photo. Tapping the frame opens the photo big.

## Lamps and the menorah

A lamp has two pictures: `file` (off) and `fileOn` (lit, used in the evening), plus `light`, the spot the glow comes from. The menorah has one picture per night, `menorah_0.png` to `menorah_8.png` (the shamash plus that many candles, filled from the right). For your second batch of sheets, `sheets/batch2/cut_all.py` made these from your lit pictures automatically. Run it again after replacing a sheet in that folder.

## Redrawing the pet

Put one picture per mood in a folder, named idle, wiggle, blush, rain, dry, overwatered and sleep (each a single row of frames on magenta), plus outfits (3x2: straw hat, beanie, crown, scarf, glasses, bow), outfits2 (3x2: mushroom cap, wizard hat, daisy crown, blue scarf, sunglasses, sailor collar) and bubbles (one row: heart, envelope, plant food, sun, pot). Then:

    python3 tools/cut_pet.py ../sheets/pet

It lines every frame up by the pot, so the pet never jumps between frames or moods, finds the head, neck and eyes in each frame for the outfits, turns the thought bubbles drawn into the thirsty frames into separate bubbles, and updates `web/art/art.json`. Joe's current sheets are in `sheets/pet`.
