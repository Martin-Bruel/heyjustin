# heyjustin brand

The logo reads "justin". The official name is **HeyJustin**: domain, app
stores, trademark. In running text, write "Justin" or "HeyJustin" with a
capital; the logo is lower case on purpose.

## Logo

"justin" in Figtree Bold. Its j is a check mark with the j's dot: the
receipt is sent, read and validated. Every file in [`assets/`](assets/) is built by
[`build-brand.py`](build-brand.py) from the same geometry; change it there,
never by hand.

| File | Use |
|---|---|
| `justin-logo.svg` / `.png` | Light backgrounds: sage j, ink letters |
| `justin-logo-on-dark.svg` / `.png` | Dark backgrounds: light sage j, paper letters |
| `justin-logo-ink.svg` | One colour, ink (print, stamps) |
| `justin-logo-white.svg` / `.png` | White, on photos or coloured backgrounds |

- **Baseline**: the j's point goes below the baseline, like any j. Next to
  text, align the logo on its baseline, not on its box.
- **Clear space**: at least the height of the "u" all around, from the ink
  (the j's point included).
- **Smallest size**: 80 px wide on screen. Smaller, use the icon.
- Do not recolour the j alone, stretch, outline, or add effects.

## Icon

The j-coche alone.

| File | Use |
|---|---|
| `justin-mark.svg` | The j-coche, no background |
| `justin-icon.svg`, `justin-icon-1024/512/192.png` | App icon, square: iOS and Android round the corners |
| `justin-icon-rounded.svg` | Rounded square, for the web |
| `justin-icon-dark.svg` | On ink |
| `apple-touch-icon.png` | iPhone home screen (180) |
| `justin-whatsapp-profile.png` | The WhatsApp number's profile picture (640, cropped to a circle by WhatsApp) |
| `favicon.ico`, `favicon-16/32.png` | Browser tab: a bigger, thicker j to hold at 16 px |

## Colours

| Name | Hex | Use |
|---|---|---|
| Ink | `#1F2A25` | Text, dark backgrounds |
| Paper | `#F6F5F0` | Backgrounds |
| Sage | `#4A6658` | The j, links, buttons, any sage text |
| Light sage | `#A9C2B4` | The j and accents on ink; never text on paper |

Contrast (WCAG AA asks 4.5:1 for text, 3:1 for large text and controls):

| Pair | Ratio |
|---|---|
| Ink on paper | 13.6:1 |
| Sage on paper | 5.8:1 |
| White on sage (button) | 6.3:1 |
| Light sage on ink | 7.8:1 |

A lighter sage (`#5E7D6E`, 4.1:1 on paper) is for decoration only. Status
colours (error, warning) are not chosen yet: never tell states apart by
colour alone.

## Typeface

[Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy, SIL Open
Font License: free for commercial use, embedding and changes (a changed
version may not keep the name). The website uses it too, self-hosted:
headings 600–700, text 400–500.
