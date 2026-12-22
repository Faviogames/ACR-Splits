# ACR LAPS ONLINE brand and desktop UI guidelines

[Open the seven-page visual review (PDF)](ACR-LAPS-ONLINE.pdf) · [Enlarge the Session comparison](session-comparison.png) · [Open the stylesheet](../../records/ui/app.css)

![Session before and after at the same window size. The new sidebar uses a simplified stopwatch, and the status bar fits below the two recent runs.](session-comparison.png)

## What changed

The driver should be able to identify the stage, read the clock to the millisecond and tell whether capture is running at a glance. The design keeps the road photograph, dark workspace, red stopwatch hand and forward-leaning lettering. The changes give each of those elements one job.

| Area | Before | Current rule |
| --- | --- | --- |
| Identity | One textured badge at every size | Use the lettered logo in the sidebar and the stopwatch alone for app icons. |
| Session | Bright red navigation competes with publishing. Blue and red markers differ. | Mark the current view with a red edge. Use the same two red slashes for stage and section labels. |
| Timing | Tight spacing crowds the colon and decimal point. | Keep full-width digits and normal tracking. Center the main clock and right-align table values. |
| My times | Search, tags and table captions use different neutral colors. | Share field, label, row and badge styles with Session and the dialogs. |
| Compact mode | Bright parts of the photograph run behind small text. | Increase the shade behind the stage and keep the existing compact controls. |
| Dialogs | The two pilot actions have unequal widths and touch. | Give them equal width, a 12 px separation and distinct primary and secondary treatments. |

The [comparison baseline](https://github.com/Faviogames/ACR-Splits/commit/a095ffa007f759c789cd9063b1ee07aaf61a35da) and proposal use the same HTML views, sample runs and fictional pilot in Edge. The Session example fits the status bar at 1300 × 940. Longer content can still scroll. The PDF includes My times, compact mode in English and Spanish, and both confirmation dialogs.

## Name and artwork

Use **ACR LAPS ONLINE** in prose, window titles and accessible names. The graphic reads **LAPS ONLINE**. Keep the existing repository, executable, installer and data identifiers intact. Use the supplied vector lettering. Its spacing and slant are part of the artwork.

| Asset | Where to use it | Size and background |
| --- | --- | --- |
| [Full logo](../../records/ui/assets/logo.svg) | Sidebar and large placements | 144 px square by default, 132 px in the narrow sidebar. Minimum 120 px. Place on a solid graphite surface. |
| [App icon](../../records/ui/assets/laps-online-logo-v2.png) | Favicon, small placements and icon export | A 1024 px transparent-corner PNG with a dark tile. Use the symbol at sizes below 120 px. |
| [Windows icon](../../records/ui/assets/app.ico) | Executable and installer | 16, 24, 32, 48, 64, 128 and 256 px frames. Use the icon at every Windows scale. |

Keep at least half the stopwatch crown's width free around the full logo. Preserve the open white ring, the single red hand and the angle of the face. Never stretch the square, add a second outline, put the lettering across the dial or add a texture, bevel, shadow or tick marks. Use the icon tile if a light background would swallow the white ring.

### Exporting the icon

1. Edit the [SVG master](../../records/ui/assets/logo.svg). The nested `#stopwatch` has a 100 × 100 view box. Keep the lettering as paths.
2. For the icon, place the contents of that group at (10, 10) on a 120 × 120 artboard. Add a full-size `#13161B` square with a 26-unit corner radius behind it. Leave the outer corners transparent.
3. Export the whole artboard at 1024 × 1024 in sRGB to the existing `laps-online-logo-v2.png` path. The local server and favicon use that filename.
4. Run `./records/make_icon.ps1` on Windows from the repository root. Inspect the seven frames on light and dark backgrounds. The app project and Inno Setup already reference the same ICO.

## Color

The variables at the top of [app.css](../../records/ui/app.css) are the implementation reference. Use a role from the table before introducing another color. Keep photographs confined to the stage banner.

| CSS variable | sRGB | Use |
| --- | --- | --- |
| `--canvas` | `#13161B` | Workspace, input backgrounds and icon tile |
| `--chrome` | `#191D23` | Sidebar, top bar and status bar |
| `--panel` | `#1E232B` | Result, history and dialogs |
| `--raised` | `#292F39` | Neutral tags, hovered rows, disabled actions and toasts |
| `--line` | `#343B46` | Decorative separators and panel edges |
| `--control-line` | `#737E90` | Input and secondary button outlines |
| `--ink` | `#F6F7FA` | Clock, names, headings and primary text |
| `--secondary` | `#C6CEDA` | Descriptions, field labels and penalties |
| `--muted` | `#A8B3C3` | Captions, table headers, metadata and build number |
| `--red` | `#FF3948` | Hand, ONLINE, section markers, active edge and recording dot |
| `--action` | `#D32034` | Enabled primary buttons and checkbox accent |
| `--action-hover` | `#DC2035` | Hovered primary and enabled capture switch |
| `--action-pressed` | `#B4192B` | Pressed primary |
| `--focus` | `#FF929C` | Keyboard outline, error text and selected navigation icon |
| `--green` | `#76E2AC` | Connected, ready and game result read |
| `--amber` | `#FFCA76` | Preparing, waiting for the result or connection needs attention |

Use pure white on action fills. Measured text contrast is **5.22:1** by default, **4.88:1** on hover and **6.74:1** while pressed. Primary and muted text on the panel measure **14.73:1** and **7.44:1**. Field outlines against the panel measure **3.85:1**. These checks cover solid color pairs. Review text over the brightest part of each photo crop separately.

Pair every status color with a label. A green check confirms a result read from the game. Only the publication text in history says whether a run was published. Use neutral tags for Local, Pending, Published and Rejected. Reserve the recording dot for active capture. Keep paused and disconnected indicators neutral.

## Type and numbers

Use the Windows fonts already available to the client. The display family is Bahnschrift, then Arial Narrow, Segoe UI and sans-serif. The interface family is Segoe UI Variable Text, then Segoe UI and sans-serif.

| Role | Size in CSS px | Weight and treatment |
| --- | --- | --- |
| Main time | `clamp(76px, 8vw, 120px)`, compact `min(15vw, 68px)` | Display 600, line height 1.15, tabular, centered |
| Stage | 48 regular, 38 narrow, 29 compact | Display 650, line height 1.08, tracking -0.025 em |
| My times / dialog title | 42 / 28 | Same display treatment |
| Breakdown / row total / penalty | 23 / 19 / 15 | Display 600 for times, 450 for penalties |
| Navigation / primary action | 16, narrow navigation 14 | UI 600 / 650 |
| Body and controls | 14–15 | UI regular for explanations, semibold for actions |
| Section labels | 14 regular, 13 narrow | UI 700, uppercase, tracking 0.08 em |
| Location / captions | 12 / 11–13 | Keep spacing in small capitals. Preserve case in names and cars. |

Keep milliseconds, leading zeros, penalty signs and the locale's numeric separators. A missing value remains a dash. Never truncate the clock or round it to gain space. Let long stage and car labels wrap. The profile can use an ellipsis because its existing title retains the name.

## Spacing and components

Use 4 px increments for repeated gaps. Use 1 px rules for boundaries, 4 px corners on tags, 6 px on buttons and fields, and 10 px on panels and dialogs. Use the full pill shape only for switches and circles for status dots. Keep shadows for dialogs and transient messages.

| Window | Sidebar | Side gutter | Banner minimum | Top bar |
| --- | --- | --- | --- | --- |
| Up to 1000 px | 175 px | 16 px | 190 px | 72 px |
| 1001–1449 px | 210 px | 24 px | 210 px | 72 px |
| 1450 px and up | 210 px | 32 px | 250 px | 80 px |
| Compact mode | Hidden | 16 px | 145 px | 56 px |

- **Navigation.** Keep Session above My times. Preserve the history count, current-view highlight and version position. A 3 px inset edge and tinted background distinguish the selected item from a hovered item.
- **Stage.** Preserve the existing image at center 51% with cover sizing. Shade the left and bottom edges and give captions a dark backing. Keep the compact shade across the whole width. Use the paired 14 px red slashes once per section and hide them from assistive technology.
- **Timing.** Keep the three equal breakdown columns under the clock. Limit the breakdown to 750 px. Keep the action and its explanation centered below. Leave 16 px between the result and recent history.
- **History.** Use the same table rules in both views. Keep stage and car together. Preserve status, total and penalty order. Highlight the whole row on hover and keyboard focus. Never use the neutral chip as a separate button.
- **Controls.** Align the select, icon buttons and profile in 36 px boxes. Use 18 px toolbar icons and 20 px navigation icons. Keep the 40 × 24 px switch thumb position visible. Fields are at least 42 px tall.
- **Actions.** Give the primary action a minimum height of 46 px. Keep its label steady on hover and press. Disabled actions use the raised surface with muted text. Secondary actions use an outline. Small links underline on hover.
- **Dialogs.** Use a maximum width of 460 px, 32 px padding and full-width actions. Preserve the close control, disclosure, validation messages, confirmation checkbox and sign-out order. Error text sits next to its field.
- **Feedback.** Keep status and help text visible during capture. A toast can supplement the status bar. Limit transitions to 150 ms and remove them when reduced motion is requested.

## Review checklist

1. Inspect Session at 1300 × 940, a narrow client area around 924 × 681, and a wide window. Check empty, saved, paused, waiting and recording states. Use sample data with and without penalties.
2. Switch between EN and ES. Check a 32-character pilot name, a long stage, a two-digit run count and a three-digit minute value. Inspect compact mode at 430 × 535 and a smaller client area around 364 × 431.
3. Navigate by keyboard. Keep a 2 px focus outline with 3 px separation. Inset it on rows so panel clipping cannot hide it. Test the switch, profile, search, Enter and Space on a result, both dialogs and Escape.
4. Compare the same run before and after. Keep view order, capture, sign-in, upload confirmation and history behavior unchanged. Use fictional results in review images and avoid sending any live uploads.
5. Run `node records/test_language.cjs`, build the Windows project and inspect all icon sizes when artwork changes. Verify that the interface remains usable with reduced motion and on light and dark taskbars.
