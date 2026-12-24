# ACR Splits

![ACR Splits identity, lettering, symbol, colours and timing specimen](board.png)

[Open the responsive specimen](index.html) · [Downloadable source files](../../records/ui/assets/brand) · [Design tokens](../../records/ui/assets/brand/tokens.css)

**One start. Every split counts.** Use this line for one-attempt events only. In Spanish, use “Una salida. Cada parcial cuenta.” Write **ACR Splits** in navigation, app titles, installer copy and prose. Use “Splits” on second mention. Keep “Assetto Corsa Rally” for the game. Describe the service as independent community competition.

## The Chicane

Two matching shapes frame the road. Follow it in from the upper right and the point of the lower shape marks the first apex. The point of the upper shape marks the second. The road between them draws the **S** in Splits.

The shapes are identical, turned 180° around the same centre. The diagonal through the middle runs at 45°. Both the symbol and the lettering lean forward by 8°. Keep the two pieces together in one colour and leave the road clear. The wordmark uses outlines so it can load offline before the font.

| Master | Placement | Minimum |
| --- | --- | --- |
| [Full lockup](../../records/ui/assets/brand/logo.svg) | Ink navigation, site header, social artwork | 144 px wide |
| [Ink lockup](../../records/ui/assets/brand/ink.svg) | Yellow and paper fields, print | 144 px wide |
| [Yellow symbol](../../records/ui/assets/brand/symbol.svg) | Standalone on Ink when the name is already visible | 24 px square |
| [App icon](../../records/ui/assets/brand/mark.svg) · [512 px PNG](../../records/ui/assets/brand/icon.png) | Taskbar, favicon, avatars and compact screens | 16 px square |

Leave clear space of one quarter of the symbol width on all sides, except at system icon boundaries. Use the full lockup when room permits. Reserve the yellow rounded square for the app icon. Keep the aspect ratio, lettering, corner radius and negative space intact. Avoid outlines, glows, road markings and placement over busy photos. Regenerate the Windows icon with `records/make_icon.ps1` after changing the PNG.

## Colour and hierarchy

| Token | Hex | Job |
| --- | --- | --- |
| Signal | #FFDA16 | Calendar header, active selection and next action. Pair with Ink. |
| Ink | #101416 | Canvas, type on Signal, inverse buttons |
| Sheet | #1C2225 | Entry rows and dialogs |
| Rule | #384145 | Decorative separators |
| Paper | #F6F7EF | Primary type on Ink or Sheet |
| Ash | #B6C0BF | Supporting type on dark surfaces |
| Accepted | #70E7BC | Confirmed time, with text |
| Incident | #FF9282 | Failure or retirement, with text and recovery |

Use yellow for open entries, the next action and the driver’s own time at the finish. Never put white copy on yellow. Give keyboard focus a visible contrasting ring. Use text for approval, penalties and pending states. Keep at least 4.5:1 contrast for body text. Use a route line or enlarged cropped symbol for decoration, kept clear of text. Actual course data must be identified separately.

## Type, rhythm and motion

Ship **Archivo Variable** locally. Use the supplied Latin file from @fontsource-variable/archivo 5.3.1 with its [SIL Open Font License](../../records/ui/assets/brand/OFL.txt). Fall back to Segoe UI and sans-serif. Use sentence case and preserve accents. Reserve capitals for short markers like SS 01 and DNF.

| Use | Size / weight | Setting |
| --- | --- | --- |
| Desktop rally name | 24 / 850 | Tight tracking, allow wrap |
| Entry and section headings | 16–17 / 750 | Separate the car from the rally name |
| Body and actions | 13–14 / 450–700 | 1.4 line height |
| Labels | 12–13 / 700 | Up to .12em tracking |
| Times | 14 in tables, 22 for the rally total / 700 | Tabular digits, aligned decimals, milliseconds |

Build on a 4 px grid. Use 8 px between related labels, 12–16 px between groups and 7–10 px corner radii. Use 34 px primary controls on Windows and at least 44 px for touch. Use a single 48 px desktop header with the logo, language and driver account. Keep the full content width for rallies and standings. Stack controls before translating or truncating a car name. Fade controls over 160 ms on hover. Use 32 px rows and sticky column headers for results. Give the car its own column. Allow scrolling instead of shrinking text. Preserve focus and the visible driver when standings change. Respect reduced motion. No autoplay or flashing countdown.

## The driver journey

1. **Find a rally** first. Show which entries are open, the local deadline and the next action. Keep recorder dashboards, history and administration out of the driver app. Show timing issues only where the driver can act on them.
2. **Join rally** after an eligible car selection and a clear one-start rule. Distinguish a seat request from approval. Keep the same title and car on both screens.
3. **Launch game** from the Windows app. Explain any missing installation, provide a recheck and protect the only start with explicit confirmation. Preparation never consumes it.
4. **Leaderboard** shows place, driver, total including penalties and gap to first. Highlight the driver. Show provisional status, keep access during the event and offer a retry for unsent times. Never turn a pending time into an invented rank.

Write the next useful action in the driver's language. “Open Steam, then try again” / “Abre Steam y vuelve a intentarlo”. Avoid internal protocol names, unexplained codes and marketing copy in errors.

## Website handoff

The [responsive header and rally invitation](website.html) use the same SVGs and local font as the desktop. Open the file directly in a browser. Package the source kit from the repository root with `git archive --format=zip --output=ACR-Splits-brand.zip HEAD docs/brand records/ui/assets/brand`. The directory structure keeps the specimen and website example functional offline.

Copy the complete `records/ui/assets/brand` directory into the site's static assets. Serve the CSS and WOFF2 together. Use `logo.svg` with alt text “ACR Splits”, use `mark.svg` as the favicon and load `tokens.css` once. Leave the SVG paths untouched. Use the same assets for announcements and installer artwork. Verify both languages, keyboard navigation, narrow layouts and offline font loading before shipping.
