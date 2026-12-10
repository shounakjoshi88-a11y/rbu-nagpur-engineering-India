---
name: solid-color-pro-web
description: Build professional, credible websites and web UI that use a solid-color theme (flat fills, no gradients, no glow, no glass) and look like a human design team made them, not a generator. Covers color systems, palette matching, contrast, button sizing and placement, typography, spacing, layout, forms, tables, navigation, imagery, motion, copy, mobile-first design and mobile browser optimization (thumb zone, touch targets, safe areas, mobile forms, performance budgets, iOS and Android browser quirks), and a pre-delivery audit. Use this skill whenever the user asks for a website, landing page, company site, portfolio, dashboard, web app UI, or any frontend that should look professional, clean, corporate, trustworthy, minimal, or "not AI-looking", and whenever they mention solid colors, flat design, color theme, color coding, button placement, or consistent styling, and whenever mobile, phone, responsive, or mobile-browser performance is mentioned, even if they never say "skill" or "professional". Also use it when reviewing or fixing an existing site that feels generic, cluttered, or mismatched.
---

# Solid-Color Professional Web Design

One master reference. Read all of it before building. Every rule here exists because breaking it is a common reason a site looks amateur or machine-made.

## 0. How to use this file

1. Read sections 1 to 3 to set direction.
2. Pick or derive a palette from section 4 and write the tokens from section 5.
3. Build using sections 6 to 16, designing the phone layout first.
4. Apply section 19 (mobile) to every page. It is part of the build, not a later pass.
5. Run the audit in section 20 before delivering.
6. If a user instruction conflicts with a rule here, the user wins. Say what tradeoff it creates in one sentence, then do what they asked.

Core stance: professional design is mostly restraint and consistency. It is not decoration. A site looks expensive when spacing, alignment, type, and color follow a system with no exceptions, and looks cheap when every section has a new idea.

---

## 1. What "solid color theme" means here

A solid-color theme is built from flat, uniform fills. The hierarchy comes from value (light vs dark), hue, spacing, and type, never from effects.

**Allowed**
- Flat background fills in a small set of surface colors.
- Solid borders (1px) in a neutral that matches the palette.
- Solid text colors from a defined ramp.
- A single flat shadow style used for floating layers only (menus, modals, popovers). Neutral, low opacity, no color tint.
- Solid color blocks as section backgrounds to create rhythm.
- Photography and real product screenshots, placed inside the grid, not blended into color with overlays.

**Not allowed**
- Gradients of any kind: backgrounds, buttons, text fills, borders, hero washes, "mesh" gradients, radial glows behind elements.
- Glassmorphism, frosted blur panels, translucent cards on busy backgrounds.
- Colored or glowing shadows. Neon outlines. Inner glows.
- Decorative blobs, orbs, blurred circles, grid-dot or noise textures used as filler.
- Multiple competing accent colors.

Exception: if the user explicitly asks for one of these, do it, but keep it to one place.

---

## 2. Design process (do this before any code)

Write a short plan. Keep it to the page, not essays.

1. **Subject and audience.** One sentence each. Who is this for, what must they do on the page (call, buy, sign up, read, apply)?
2. **Primary action.** Name the one thing the site wants most. Every page gets exactly one primary action style, repeated consistently.
3. **Tone.** Pick two adjectives from: formal, calm, technical, warm, authoritative, approachable, precise. These choose the palette and type.
4. **Tokens.** Color (section 5), type (section 7), spacing, radius, button spec. Write them down once, then reuse. Do not invent values mid-build.
5. **Page inventory.** List sections in order. Cut any section that does not help the primary action or answer a real visitor question.
6. **Phone plan.** Name the top two or three things a phone visitor must do, where the primary action sits in the thumb zone (section 19.5), and what the first screen at 360 by 640 shows.
7. **Review the plan against the slop list (sections 17 and 19.17).** If any part of the plan is what you would produce for any similar prompt, change it.

---

## 3. Principles that separate professional from generated

1. **One system, no exceptions.** Same radius everywhere (except where hierarchy deliberately differs), same button heights, same border color, same spacing steps.
2. **One accent.** One brand hue does the work of buttons, links, active states, and focus. Neutrals do everything else.
3. **Hierarchy by size, weight, and space.** Not by color variety, boxes, or icons.
4. **Whitespace is structure.** Group related things closely, separate unrelated things generously. Proximity beats borders.
5. **Fewer containers.** Do not put every block in a card. Cards are for items that are comparable, clickable, or separable (products, plans, people, articles). Plain text on a section background is often better.
6. **Real content.** Specific, plain copy. Real numbers where available. No filler (section 16).
7. **Alignment.** Everything snaps to a grid and a shared left edge. Misalignment of 2px reads as sloppy.
8. **Restraint in motion and decoration.** Spend boldness in one place at most.

---

## 4. Palette system

### 4.1 Architecture of a palette

Every palette has these roles. Name them semantically, not by color.

| Role | Purpose | Notes |
|---|---|---|
| `bg` | Page background | Usually white or a very light neutral. |
| `surface` | Cards, inputs, menus | Same as bg or one step off it. |
| `surface-alt` | Alternating section bands, table stripes, sidebars | 3 to 5% darker than bg (light theme). |
| `border` | Dividers, input outlines, card outlines | Low contrast (about 1.3 to 1.5 vs bg). |
| `border-strong` | Input borders on hover, emphasized dividers | One step darker than border. |
| `text` | Headings and body | Not pure black. Tinted slightly toward the brand hue. |
| `text-muted` | Secondary text, captions, helper text | Must still pass 4.5:1. |
| `brand` | Primary buttons, links, active nav, key fills | The single accent. |
| `brand-hover` | Hover state of brand fills | Darker on light themes, lighter on dark. |
| `brand-active` | Pressed state | One more step beyond hover. |
| `brand-tint` | Selected rows, soft badges, info banners | Very light brand hue. |
| `on-brand` | Text and icons on brand fills | White or near-black, whichever passes. |
| `accent` (optional) | Rare secondary emphasis | Use only as a fill with dark text, or as a thin rule. Never invent more than one. |
| `success`, `warning`, `danger`, `info` | Status only | Never used decoratively. |

### 4.2 The 60 / 30 / 10 split

- About 60% of the screen: `bg` and `surface` (neutral).
- About 30%: text, borders, `surface-alt` bands, and imagery.
- About 10% or less: brand color. If brand covers more than a sixth of the viewport on a content page, it is overused. Exception: a deliberate full-bleed brand-colored hero or footer band is fine as long as it is one or two bands on the whole page.

### 4.3 Matching colors (this is where most sites fail)

1. **Tint neutrals toward the brand hue.** Do not use a pure gray (#808080 family) beside a blue brand. Use a slightly blue-leaning gray. For a green brand, a slightly green-leaning gray. A neutral with the same undertone as the brand feels designed. A mismatched one feels pasted together.
2. **Never use pure black text** on white. Use a deep tinted near-black (examples in the palettes). Never use pure #FFF text on a dark brand if a softer near-white is available, though pure white on brand fills is fine and usually passes.
3. **Hover and pressed states** come from lightness steps of the same hue, not from opacity changes. On light themes, go darker by about 8 to 10% lightness for hover and another 8 to 10% for pressed. On dark themes, go lighter for hover.
4. **Borders match the neutral ramp**, not black at low opacity. Opacity borders look different over every background and produce muddy edges.
5. **Tints must come from the brand hue.** `brand-tint` is the brand hue at roughly 92 to 95% lightness, low saturation. Do not hand-pick a random light color.
6. **One warm or one cool direction.** If neutrals are cool, the accent should not be a warm yellow-beige pairing unless it is intentional (see the navy plus gold palette, where gold is only a thin accent).
7. **Status colors are fixed and slightly muted.** Do not let the brand color double as a status color. A blue brand should not be your "info" color if info banners would be mistaken for interactive elements. Where brand and info are close, make info use the neutral tint style.
8. **Images must sit with the palette.** Choose photos whose dominant tones do not fight the brand hue. Do not overlay brand-colored tints or gradients on photos. If text must sit on a photo, use a solid dark panel or put the text beside the photo, not over it.
9. **Charts and data viz**: use the brand color for the primary series, neutrals (gray ramp) for comparison series, and status colors only when the data is a status. Do not generate a rainbow.
10. **Check every pairing.** Do not assume. Compute contrast (section 4.5).

### 4.4 Ready palettes (contrast-verified)

Pick one. Do not mix palettes. Adjust the brand hue only if the user supplies a brand color, and then rebuild the whole ramp around that hue (section 4.6).

Shared across all light palettes (these were verified):
```
success      #17713F   tint #E4F4EB   (6.05:1 on white, 5.31:1 on its tint)
warning      #9A5B00   tint #FDF1DC   (5.43:1 on white, 4.86:1 on its tint)
danger       #B42318   tint #FDE8E6   (6.57:1 on white, 5.59:1 on its tint)
info         #1D5FBF   tint #E6F0FC   (6.10:1 on white, 5.30:1 on its tint)
```

**A. Navy Institutional** (law, finance, consulting, B2B services, insurance)
```
bg #FFFFFF  surface-alt #F4F6F9  border #D5DBE5
text #121A2B  text-muted #4A5568
brand #14305E  hover #0E2547  active #091B38  tint #E7EDF7  on-brand #FFFFFF
accent #B4872F (fill only, with #121A2B text at 5.34:1; never as text on white)
```
Brand on bg is 13.0:1. Text on bg is 17.4:1. Muted on bg is 7.5:1.

**B. Forest Green** (sustainability, agriculture, wealth, wellness, outdoor)
```
bg #FFFFFF  surface-alt #F3F6F4  border #D3DDD7
text #14201A  text-muted #475A4F
brand #1F5A3D  hover #184A32  active #123A27  tint #E5F0E9  on-brand #FFFFFF
accent #8A6414 (5.37:1 on white, safe for text and fills)
```
Brand on bg is 8.1:1.

**C. Signal Blue** (SaaS, software, dashboards, developer products)
```
bg #FFFFFF  surface-alt #F5F7FA  border #DCE1E9
text #10151F  text-muted #4B5565
brand #2457D6  hover #1C47B3  active #163890  tint #E8EFFC  on-brand #FFFFFF
accent #0F766E (5.47:1 on white)
```
Brand on bg is 6.2:1. Because info (#1D5FBF) is close to brand, render info banners with the neutral `surface-alt` style plus an info icon, not a blue fill.

**D. Oxblood** (publishing, higher education, legal, heritage institutions, hospitality)
```
bg #FFFFFF  surface-alt #F7F4F4  border #E0D6D7
text #1E1416  text-muted #5B4B4E
brand #7A1F2B  hover #651822  active #50121B  tint #F6E9EB  on-brand #FFFFFF
accent #1F3A5F (11.5:1 on white)
```
Danger (#B42318) is close to this brand. In this palette, never use brand color for error states and always pair errors with an icon and message text.

**E. Clinical Teal** (healthcare, clinics, biotech, medical devices)
```
bg #FFFFFF  surface-alt #F2F7F7  border #D0DEDF
text #112123  text-muted #44595B
brand #0F6F73  hover #0B5B5F  active #084649  tint #E0F1F1  on-brand #FFFFFF
accent #8A4B08 (6.79:1 on white)
```
Brand on bg is 5.9:1. Do not use brand teal text smaller than 14px bold or 16px regular below 4.5:1; it passes, but keep long text in `text`.

**F. Graphite and Rust** (construction, manufacturing, logistics, trades, engineering)
```
bg #FFFFFF  surface-alt #F5F5F4  border #DDDCD9
text #1A1A18  text-muted #55534E
brand #B8410A  hover #9A3607  active #7C2B05  tint #FBEBE1  on-brand #FFFFFF
accent #262626 (graphite, 15.1:1 on white)
```
Brand on bg is 5.5:1. On brand-tint it is 4.76:1, so keep tint backgrounds for badges at 14px bold or larger.

**G. Ink (dark theme)** (cybersecurity, developer tools, infrastructure, analytics)
```
bg #0E1116  surface #151A21  surface-alt #151A21  border #27303B
text #E6EAF0  text-muted #9AA5B4
brand #4DA3F5  hover #6BB4F7  active #2F8FE8  tint #13263B  on-brand #0B1220
accent #E3B341 (9.7:1 on bg)
success #4CC38A  tint #12281D   warning #E8B04A  tint #2A200C
danger #F27A70  tint #2E1513    info #6BB4F7  tint #13263B
```
Verified: text on bg 15.7:1, muted on bg 7.6:1, brand on bg 7.1:1, on-brand on brand 7.0:1. Dark theme rules: separate surfaces by lightness steps and 1px borders, not shadows. Border contrast against bg is only about 1.4:1 which is intentional; surface vs bg is about 1.08:1, so always add the border to cards. Never use pure #000 for bg. No neon glows.

**H. Indigo and Stone** (education, nonprofits, communities, creative studios)
```
bg #FFFFFF  surface-alt #F6F5F3  border #E0DDD8
text #1B1A22  text-muted #55525F
brand #3B3FA3  hover #2F3385  active #25286A  tint #ECECF8  on-brand #FFFFFF
accent #B45309 (fill only, check contrast before using as text)
```
Brand on bg is 8.7:1. Warm stone neutrals with a cool brand is a deliberate pairing. Do not add a cream hero and terracotta to make it "warmer".

### 4.5 Contrast rules (non-negotiable)

- Body text on its background: at least 4.5:1. Target 7:1 or more for main text.
- Large text (24px regular or 19px bold and up): at least 3:1.
- UI boundaries that identify a control (input border, checkbox outline, focus ring): at least 3:1 against the adjacent color. A 1.4:1 decorative divider is fine, but an input border that is the only thing marking the field needs 3:1. Use `border-strong` (about #8B95A5 on white, 3:1 or better) for input outlines.
- Text on brand fills: at least 4.5:1.
- Placeholder text: at least 4.5:1 if it carries meaning (use text-muted). Never use a placeholder as the label.
- Disabled controls are exempt from contrast rules, but must still be visibly different and not look like normal buttons.
- Never rely on color alone. Pair errors, success, links in body text, and chart series with an icon, underline, label, or pattern.
- When in doubt, compute it. A short script is enough:
```python
def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def ratio(a,b):
    la,lb=sorted([lum(a),lum(b)],reverse=True)
    return (la+0.05)/(lb+0.05)
```

### 4.6 Building a palette from a user's brand color

1. Take the brand hex. If its contrast with white is below 4.5:1, darken it for `brand` (buttons and text links) and keep the original only for large fills where text on it passes.
2. Compute `hover` by reducing lightness about 8%, `active` by about 16%, keeping hue.
3. `tint` is the same hue at about 93% lightness and roughly 40 to 60% saturation, then check text on it.
4. Neutrals: take the brand hue, set saturation to 5 to 10%, and generate the ramp: 98% (surface-alt), 88% to 90% (border), 70% (border-strong, tune for 3:1), 35% (text-muted), 10 to 12% (text).
5. Verify all pairings in section 4.5.
6. Test the palette against the real content, not just swatches.

### 4.7 Color-coding systems

When the UI needs categories or statuses:
- Status (success, warning, danger, info) uses the fixed status colors, always with an icon and text label.
- Categories use at most five hues, equal lightness, low saturation, shown as a small dot or a tinted badge with text. Never use only color to identify a category.
- Priority or severity uses a sequence of one hue at increasing darkness, not a rainbow.
- Keep the mapping consistent site-wide. If "Pending" is amber on one page, it is amber everywhere.
- Provide a legend wherever more than two colors encode meaning.

---

## 5. Token template (copy, then swap values)

```css
:root {
  /* color: palette C (Signal Blue) shown as the example */
  --bg: #FFFFFF;
  --surface: #FFFFFF;
  --surface-alt: #F5F7FA;
  --border: #DCE1E9;
  --border-strong: #8B95A5;
  --text: #10151F;
  --text-muted: #4B5565;
  --brand: #2457D6;
  --brand-hover: #1C47B3;
  --brand-active: #163890;
  --brand-tint: #E8EFFC;
  --on-brand: #FFFFFF;
  --accent: #0F766E;

  --success: #17713F;  --success-tint: #E4F4EB;
  --warning: #9A5B00;  --warning-tint: #FDF1DC;
  --danger:  #B42318;  --danger-tint:  #FDE8E6;
  --info:    #1D5FBF;  --info-tint:    #E6F0FC;

  --focus: var(--brand);

  /* spacing: 4px base */
  --s-1: 4px;  --s-2: 8px;  --s-3: 12px; --s-4: 16px;
  --s-5: 24px; --s-6: 32px; --s-7: 48px; --s-8: 64px;
  --s-9: 96px; --s-10: 128px;

  /* radius: pick one family and stick to it */
  --r-sm: 4px;   /* badges, tags */
  --r-md: 6px;   /* buttons, inputs */
  --r-lg: 10px;  /* cards, modals */

  /* the only shadow, for floating layers */
  --shadow-float: 0 8px 24px rgba(16, 21, 31, 0.12), 0 1px 2px rgba(16, 21, 31, 0.08);

  /* type */
  --font-body: "Source Sans 3", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-head: "Source Sans 3", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;

  /* layout */
  --container: 1200px;
  --container-narrow: 720px;
  --gutter: 24px;
  --header-h: 72px;
}

@media (prefers-color-scheme: dark) {
  /* only add if a dark theme is requested; use palette G values */
}
```

Rules for tokens:
- Components reference tokens only. No raw hex in component CSS.
- No token for a color you do not use.
- Do not add intermediate radii. Three at most.
- The shadow token applies to menus, popovers, dropdowns, and modals only. Cards and buttons get none.

---

## 6. Typography

### 6.1 Choosing type

Use one family, or two that are clearly different in role. Professional, readable, widely loved options:

- Sans for UI and body: Source Sans 3, IBM Plex Sans, Public Sans, Work Sans, Libre Franklin, DM Sans, Instrument Sans, Figtree, Atkinson Hyperlegible (for accessibility focus).
- Serif for headings or editorial tone: Source Serif 4, Newsreader, Libre Caslon Text, Lora, Merriweather.
- Mono for code and data: IBM Plex Mono, JetBrains Mono.

Pairings that work:
- IBM Plex Sans body plus IBM Plex Serif headings (institutional, technical).
- Source Serif 4 headings plus Source Sans 3 body (editorial, formal).
- A single family at several weights (the safest professional result).

Avoid: more than two families, decorative display fonts for headings on corporate sites, and fonts with no weight range. Load only the weights used (usually 400, 500 or 600, 700). Always set a real fallback stack. Self-host or load via the allowed font service of the environment. If unsure of font availability, fall back to the system stack, which already looks professional.

### 6.2 Scale

Use a fixed modular scale, base 16px, ratio about 1.2 to 1.25, rounded.

```
Body            16px  / 1.6   (17 to 18px for long reading pages)
Small / caption 14px  / 1.5   (never below 12px)
H6 / label      14px  / 1.4   weight 600
H5              18px  / 1.4
H4              20px  / 1.35
H3              24px  / 1.3
H2              32px  / 1.25  (36 to 40px on desktop marketing pages)
H1              40px  / 1.15  (48 to 56px on desktop heroes, 32 to 36px on mobile)
Display (rare)  64px  / 1.05  hero only, one per site
```

Use `clamp()` for H1 and H2 to scale between mobile and desktop. Example: `font-size: clamp(2rem, 1.4rem + 2.2vw, 3.5rem);`

### 6.3 Details that signal quality

- **Line length**: 60 to 75 characters for body copy (`max-width: 65ch`). Never full-width paragraphs on desktop.
- **Line height**: 1.5 to 1.65 for body, 1.1 to 1.25 for large headings. Serif body gets slightly more.
- **Weight**: body 400, UI labels 500, headings 600 or 700. Do not use 800 or 900 except in a deliberate display role.
- **Letter spacing**: default for body. Slightly negative (-0.01em to -0.02em) for headings above 32px. Never positive tracking on lowercase text.
- **Case**: sentence case for headings, buttons, nav, and labels. Avoid all caps except for tiny abbreviations, and avoid tracked-out all-caps eyebrow labels above headings.
- **Alignment**: left-align body text and most headings. Center only short, standalone statements (a hero line, a closing call to action). Never center-align paragraphs of more than two or three lines.
- **Numbers**: `font-variant-numeric: tabular-nums;` in tables, prices, and stats so columns align.
- **Hierarchy**: at most three visible text sizes in any one section.
- **No single-word accenting.** Do not color, italicize, or underline one word in a heading to make it "pop".
- **Links in body copy** are underlined or otherwise clearly distinguishable, in the brand color, with a visible hover state.
- **Hyphenation and widows**: `text-wrap: balance` on headings, `text-wrap: pretty` on paragraphs.
- **Truncation**: do not truncate important text. If you must, show the full text on hover or in a detail view.

---

## 7. Spacing, grid, and layout

### 7.1 Spacing scale

Use only the scale tokens (4, 8, 12, 16, 24, 32, 48, 64, 96, 128). Do not use arbitrary pixel values.

- Inside a button: padding from the button spec (section 8).
- Between a label and its input: 6 to 8px.
- Between form fields: 20 to 24px.
- Between a heading and its paragraph: 12 to 16px.
- Between paragraphs: 16px (1em).
- Between related blocks in a section: 24 to 32px.
- Between sections: 80 to 120px on desktop, 56 to 72px on mobile.
- Card inner padding: 24px (20px on mobile). Compact cards: 16px.
- Outer page padding (gutter): 24px desktop, 16px mobile (set the phone value as the token default, see 19.15).

Spacing rule of thumb: space around a group is greater than space inside it. If two items are not related, the gap between them is at least double the gap between related items.

### 7.2 Container and grid

- Max container width 1200px (1120 to 1280 acceptable). Centered with `margin-inline: auto`.
- Long reading content: 680 to 760px container.
- 12-column grid with 24px gutters on desktop, 4 columns on mobile. Build with CSS Grid or Flexbox, not absolute positioning.
- Breakpoints: 640px (large phone), 768px (tablet), 1024px (small desktop), 1280px (desktop). Design mobile first. Full phone rules are in section 19.
- Keep a consistent left edge. Section headings, body text, and cards all begin on the same grid line within a section.
- Use consistent column counts: 2, 3, or 4 equal columns for card rows. Avoid 5 or 7. If there are 5 items, use a 3 + 2 layout with the same column widths, or switch to a list.

### 7.3 Section rhythm

Alternate section backgrounds sparingly to separate content: `bg`, then `surface-alt`, then `bg`. A solid brand-colored band can appear once (a closing call to action or a stat band). Never alternate more than three background colors on a page. Never use a diagonal or wave divider between sections.

### 7.4 Page skeleton (marketing / company site)

```
Header (sticky or static, 64 to 80px)
Hero (one headline, one supporting sentence, one primary action, optionally one secondary)
Proof (client names, numbers, or a short testimonial)
Core content sections (services, product, how it works, case studies), each answering one visitor question
Supporting detail (pricing, FAQ, team) only if relevant
Closing call to action (same action as hero)
Footer
```

Do not add sections for completeness. Each one must earn its place.

---

## 8. Buttons (full specification)

Buttons are the most scrutinized element on a professional site. Get these exact.

### 8.1 Sizes

| Size | Height | Horizontal padding | Font size | Use |
|---|---|---|---|---|
| Small | 32px | 12px | 13 to 14px | Table rows, toolbars, dense UI |
| Medium (default) | 40px | 16px | 14 to 15px | Forms, cards, most actions |
| Large | 48px | 24px | 16px | Hero and closing calls to action |

- Touch targets must be at least 44 by 44 CSS pixels on touch devices. Use `@media (pointer: coarse)` to raise small and medium buttons to 44px high.
- Minimum width 88px for text buttons so short labels (like "OK") do not look stubby. Icon-only buttons are square (32, 40, or 48px) with a visible accessible name via `aria-label`.
- Gap between icon and text: 8px. Icon size: 16px in small and medium, 20px in large.
- Never mix sizes within one button group. A row of actions uses one size.
- Do not make buttons larger than 48px high on a content page. Buttons that dominate the page look desperate.

### 8.2 Shape and type

- Radius: 6px (the `--r-md` token). Range 4 to 8px. Match input radius exactly so buttons and inputs sit together cleanly. Fully rounded pills are a distinct brand choice; do not use them by default, and never mix pill buttons with square inputs.
- Font weight 600 (or 500 on dark themes). Sentence case. No letter spacing. No uppercase.
- No arrows appended to labels by default. Use a trailing icon only when it communicates something (external link, download, next step in a flow).
- Single line. Do not allow wrapping; keep labels to one to three words, verb first: "Request a quote", "Save changes", "Download report". Avoid "Submit", "Click here", "Learn more" where a specific verb exists.
- Line height equals height for single-line labels, or use flex centering.

### 8.3 Variants

Define exactly four, and use them with discipline.

1. **Primary**: solid `brand` fill, `on-brand` text, no border. One per view or per card region. This is the action you most want.
2. **Secondary**: transparent or `surface` fill, 1px `border-strong` outline, `text` color. For alternative actions next to a primary.
3. **Tertiary / ghost**: no fill, no border, `brand` text (underline on hover). For low-importance actions and inline links styled as actions.
4. **Destructive**: solid `danger` fill with white text for irreversible actions (delete, remove), or a secondary-style outline with `danger` text when the action is not the main one. Use red only for destruction, never for emphasis.

Do not invent a fifth style per section. Do not use the accent color for buttons.

### 8.4 States (every button needs all of them)

| State | Primary | Secondary |
|---|---|---|
| Default | `brand` fill | `surface` fill, `border-strong` outline |
| Hover | `brand-hover` fill | `surface-alt` fill |
| Active (pressed) | `brand-active` fill | `border` darker, `surface-alt` fill |
| Focus-visible | 2px `--focus` outline, 2px offset, on every button | same |
| Disabled | `border` fill, `text-muted` text, `cursor: not-allowed`, no hover | same, with lowered contrast |
| Loading | label stays, spinner replaces icon or sits left of label, button width does not change, `aria-busy="true"`, clicks disabled | same |

- Transition on `background-color` and `border-color` only, 120 to 160ms, `ease-out`. No scaling, bouncing, lifting, or glowing on hover.
- No `transform: translateY(-2px)` hover lifts. No box-shadow growth on hover.
- Focus ring must be visible against every background where the button appears. Use `:focus-visible`, never remove outlines without replacement.

### 8.5 Placement rules

**General**
- One primary button per screen section. If two actions compete, one is secondary.
- Primary is visually heaviest; secondary sits beside it, never above or below at the same weight.
- Gap between adjacent buttons: 12px (small and medium), 16px (large).
- Place buttons after the content they act on, aligned to the content's text edge. Do not float buttons in the middle of whitespace.

**Hero**
- Headline, one supporting sentence (max 2 lines), then the action row. Spacing: 24 to 32px between supporting text and the buttons.
- Primary on the left, secondary to its right, both left-aligned if the hero text is left-aligned. If the hero is centered, center the action row.
- Large size (48px). Equal heights. Do not add a third button.

**Header / navigation**
- Nav links left or center, the single primary call to action on the far right, medium size or small (36 to 40px). Utility links (log in) as tertiary text next to it.
- Do not put more than one filled button in the header.

**Forms**
- Primary action on the left under the last field, aligned with the field edge, followed by the secondary (cancel) on its right. In dense or Windows-style dialogs, primary on the right is also acceptable; choose one convention for the entire site.
- Full-width primary button on mobile and in narrow cards (like login), 48px high.
- Never place a destructive action beside a primary without clear separation or confirmation.

**Dialogs and modals**
- Footer right-aligned: secondary (Cancel) then primary (Confirm), 12px gap, matching sizes. Destructive dialogs use the destructive button as the confirm action, and Cancel is the default focus.
- Close icon button top right, 32px, ghost style.

**Cards and lists**
- Card with one action: put it at the bottom of the card, left-aligned, as a tertiary link or a secondary button. Do not make every card button primary; it would produce a wall of competing brand fills. Use primary only when the card is a plan or product with a single purchasing action, and then use the same style on every card in the row (highlight the recommended one with a primary and the rest as secondary).
- Align card actions to the same baseline across a row using `margin-top: auto` in a flex column.

**Tables and toolbars**
- Row actions: small icon buttons or a single tertiary text button; overflow menu for three or more.
- Toolbar primary action on the far right, filters and search to the left.

**Sticky bars and mobile**
- Sticky bottom bar with a full-width primary button, 48px, 16px side padding, safe-area inset padding, and a 1px top border. One action only.
- Do not stack more than two buttons vertically on mobile. Stack with 12px gap, primary first.

**Closing section**
- Repeat the hero's primary action with the same label. Do not invent a new label.

### 8.6 Reference CSS

```css
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  height: 40px; padding: 0 16px; min-width: 88px;
  font: 600 15px/1 var(--font-body);
  border: 1px solid transparent; border-radius: var(--r-md);
  cursor: pointer; text-decoration: none; white-space: nowrap;
  transition: background-color 140ms ease-out, border-color 140ms ease-out, color 140ms ease-out;
}
.btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.btn--sm { height: 32px; padding: 0 12px; font-size: 13px; min-width: 72px; }
.btn--lg { height: 48px; padding: 0 24px; font-size: 16px; }
@media (pointer: coarse) { .btn { min-height: 44px; } }

.btn--primary { background: var(--brand); color: var(--on-brand); }
.btn--primary:hover { background: var(--brand-hover); }
.btn--primary:active { background: var(--brand-active); }

.btn--secondary { background: var(--surface); color: var(--text); border-color: var(--border-strong); }
.btn--secondary:hover { background: var(--surface-alt); }
.btn--secondary:active { background: var(--border); }

.btn--ghost { background: transparent; color: var(--brand); padding: 0 8px; }
.btn--ghost:hover { background: var(--brand-tint); }

.btn--danger { background: var(--danger); color: #fff; }
.btn--danger:hover { filter: none; background: #9A1D14; }

.btn[disabled], .btn[aria-disabled="true"] {
  background: var(--border); color: var(--text-muted); border-color: transparent;
  cursor: not-allowed;
}
.btn[aria-busy="true"] { pointer-events: none; }
.btn-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
```
On touch devices, wrap every `:hover` rule above in `@media (hover: hover) and (pointer: fine)` and keep the `:active` rules, so taps do not leave a stuck hover color (section 19.6).

---

## 9. Navigation and header

- Height 64 to 80px on desktop (56 to 64px on phones, see 19.9). Logo left, links center or right, one primary button far right.
- Maximum 5 to 7 top-level links. Group the rest.
- Background `bg` or `surface` with a 1px bottom `border`, or a solid brand band (use `on-brand` text and a lighter hover). No blur, no transparency, no shadow while at rest. A subtle 1px border appears on scroll if the header is sticky; no shadow growth.
- Link style: 15 to 16px, weight 500, `text-muted` default, `text` on hover, active page shown with `text` color plus a 2px solid brand underline offset 8px, or `brand` text. Pick one scheme.
- Link padding gives at least 44px tall hit areas.
- Mobile: hamburger at 1024px or below, opening a full-width solid panel (no overlay blur), links in 18px, 56px rows, primary button full width at the bottom. Close button visible. Trap focus and close on Escape.
- Dropdowns: `surface` fill, 1px border, `--shadow-float`, 8px padding, 8px radius, items 40px tall with `brand-tint` hover.
- Breadcrumbs for deep content: 14px, `text-muted`, separated by a simple slash or chevron, last item `text`.
- Footer navigation columns: headings 14px weight 600, links 14 to 15px `text-muted`, 12px vertical spacing.

---

## 10. Hero section

- Left-aligned text beside real imagery or product screenshot, or a clean typographic hero on a solid color. Not a centered stack of badge, headline, subhead, two buttons, and logo strip by default.
- Headline: say what the organization does or offers in plain language, in under 12 words. No slogans of the form "Reimagine the future of X".
- Supporting sentence: one or two lines, `text-muted` or `text`, 18 to 20px, max width 560 to 600px.
- Actions as in section 8.5.
- Vertical padding 80 to 120px desktop, 56px mobile. Do not make the hero full viewport height just to look dramatic.
- Imagery: real photo, real screenshot, or a flat solid-color diagram. No stock-style abstract 3D, no floating UI mockups with gradients, no generic "dashboard" illustrations.
- Optional proof under the hero: one line of numbers or client names in `text-muted`. Not both a badge and a logo strip.

---

## 11. Sections, cards, and content patterns

### 11.1 Cards

- Use when items are parallel and comparable. Otherwise do not.
- Style: `surface` fill, 1px `border`, `--r-lg` radius, 24px padding, no shadow. Hover (only if clickable): border becomes `border-strong` and the title gets an underline or color change. No lift.
- All cards in a row share height, structure, and alignment.
- Structure: optional image (aspect ratio fixed, e.g. 3:2), title (18 to 20px, 600), 1 to 3 lines of description (`text-muted`), optional meta, action.
- Do not put an icon in a colored rounded square at the top of every card. That is the signature of generated feature grids. Use an icon only when it is a meaningful label, in the brand or text color, at 24px, with no container.

### 11.2 Feature and service sections

- Prefer a two-column layout: a left-aligned heading and short paragraph, and a right-hand list or a stack of rows divided by 1px borders, each with a title and a sentence. This reads as editorial and organized.
- Or a plain 3-column grid with headings and text, no boxes.
- Number items only if they are a true sequence (steps in a process). Do not use 01, 02, 03 as decoration.

### 11.3 Stats

- Use only real figures. A stat band is a solid-color row (brand or surface-alt) with three to four figures, each a large number (40 to 56px, weight 600, tabular) and a short label (14 to 16px). No gradient numbers, no animation counters.

### 11.4 Testimonials

- Real name, role, and organization, with a photo if available. Quote at 18 to 22px, left-aligned. No giant quotation marks as decoration, no five-star rows unless they are real ratings with a source.

### 11.5 Pricing

- 2 to 4 plans in equal-width columns. Each plan: name, price (large, tabular), short descriptor, feature list with consistent checkmarks, one button.
- Recommended plan: primary button and a 2px brand border or a small "Recommended" tag. Others use secondary buttons. Do not scale the recommended card up.
- List features in the same order across plans, and show missing features as muted text, not hidden.
- Monthly and annual toggle: segmented control, 40px, solid fills.

### 11.6 FAQ

- Accordion rows divided by 1px borders. Question 16 to 18px weight 600, chevron on the right, answer in `text-muted` at 16px. One open at a time is optional. Do not wrap each item in a card.

### 11.7 Logo strip

- Grayscale or single-color logos at consistent height (24 to 32px) and spacing, only for real clients. If there are none, omit it.

### 11.8 Closing call to action

- Solid brand band or `surface-alt` band, one headline, one sentence, one button (large). On a brand band, use an `on-brand` filled button inverted: `surface` fill with `brand` text, or `on-brand` outline.

### 11.9 Footer

- Solid fill (`surface-alt` with top border, or a dark neutral / brand). Logo plus one-line description left, 3 to 4 link columns, legal row at the bottom with copyright and policy links in 13 to 14px.
- No newsletter box unless the site really sends one. No giant brand word or decorative footer art.

---

## 12. Forms and inputs

- Labels above inputs, 14px, weight 500, `text`. Never use placeholder as the label.
- Input: 40px high (48px on mobile and in large forms), 12px horizontal padding, 16px font (prevents mobile zoom), `surface` fill, 1px `border-strong`, radius `--r-md`, text `text`, placeholder `text-muted`.
- Hover: border darkens slightly. Focus: 2px `--focus` outline offset 0 (or border `brand` plus a 3px `brand-tint` ring). Error: border `danger`, message below in `danger` 14px with an icon. Disabled: `surface-alt` fill.
- Helper text 13 to 14px `text-muted`, 6px below the field.
- Field spacing 20 to 24px. Group related fields in a two-column row only if they are short and related (first name, last name; city, postal code).
- Required marking: mark optional fields with "(optional)", or mark required with a text note; never rely on a red asterisk alone.
- Selects, checkboxes, radios, and toggles use the same border color, radius family, and brand fill when selected. Checkbox 20px, radius 4px, brand fill with white check. Radio 20px circle with a brand fill dot. Toggle 40 by 24px, track `border-strong` off and `brand` on, white thumb.
- Validation messages are specific: "Enter a valid email, for example name@company.com", not "Invalid input".
- Validate on blur and on submit. Do not show errors while the user is still typing the first time.
- Form width: single-column forms max 480 to 560px.
- Success state replaces the form or appears as a solid `success-tint` banner with an icon and text, not a confetti animation.

---

## 13. Tables, lists, and data

- Header row: `surface-alt` fill, 14px, weight 600, `text`, sticky on long tables. Rows 48px high (40 compact), 1px bottom `border`, no vertical lines unless the data is dense.
- Numeric columns right-aligned with `tabular-nums`. Text columns left-aligned. Headers align with their column.
- Hover row `surface-alt` or `brand-tint` for selectable rows. Selected row `brand-tint` with a 3px left brand edge is allowed.
- Zebra striping only for wide tables, using `surface-alt`.
- Status in tables: small tinted badge with text and icon.
- Mobile: horizontal scroll in a wrapper, or restructure rows into stacked cards with labels. Keep the key column pinned if scrolling.
- Empty states: one sentence saying what is empty and one primary action to fill it. No cartoon illustrations.
- Badges: 24px high, 8px horizontal padding, 13px weight 500, radius `--r-sm`, tint fill with the matching dark text color from the same hue.
- Tabs: 44px high, 15px weight 500, active tab with 2px brand bottom border and `text` color, inactive `text-muted`, 24px gaps, a 1px bottom border across the row.
- Pagination: 40px square buttons, current page filled `brand-tint` with `brand` text, others ghost.

---

## 14. Icons, imagery, and illustration

- One icon set only (Lucide, Phosphor Regular, Heroicons Outline, Material Symbols Rounded or Sharp). Same stroke weight (1.5 or 2px), same grid (24px), same corner style, always. Mixing sets is an instant tell.
- Icon color: `text`, `text-muted`, or `brand`. Never multi-color or gradient icons.
- Never use emoji as icons or decorations on professional sites.
- Photography: real, well-lit, consistent in color grade and treatment. Fixed aspect ratios (3:2, 4:3, 16:9, 1:1 for people). `object-fit: cover`. Radius matches cards (or 0 for full-bleed). Alt text on every meaningful image, empty alt on decorative ones.
- If real photography is not available, use a solid `surface-alt` placeholder block with a caption of what will go there, or typography and solid shapes. Do not fake it with gradient blobs or AI-looking abstract art.
- Illustrations (if any): flat, two to three colors from the palette, consistent line weight, used sparingly. No isometric 3D clip art.
- Product screenshots: crop to the relevant region, 1px border, `--r-lg` radius, no tilted perspective, no floating drop shadow, no device frames unless the product is a device.
- Favicon and logo: simple, solid, readable at 16px. If there is no logo, set the wordmark in the heading typeface at weight 600 with no ornament.

---

## 15. Motion

- Default is no non-user-triggered motion. Use none, or one moment at most (a single, short entrance on the hero).
- Interaction feedback is welcome: hover color changes (120 to 160ms), accordion open (200ms height and rotate), dropdown fade (120ms), toast slide.
- Never animate every section on scroll. No parallax, no floating elements, no marquees, no typewriter text, no animated gradient anything, no cursor effects.
- Respect `prefers-reduced-motion: reduce`: disable non-essential transitions.
- Easing: `ease-out` for entrances, `ease-in-out` for state toggles. Durations 120 to 240ms. Never over 400ms.

---

## 16. Copywriting for a professional tone

- Say what it is and what the visitor can do, in plain words.
- Specific beats clever. Prefer "Audit and penetration testing for fintech teams" to "Securing tomorrow's digital frontier".
- Sentence case headings. No exclamation marks. No emoji.
- Short paragraphs (2 to 4 lines). One idea per paragraph.
- Buttons name the outcome: "Book a consultation", "View pricing", "Download the report".
- Do not use these filler patterns: "In today's fast-paced world", "seamless", "cutting-edge", "next-generation", "revolutionize", "unlock the power of", "elevate your", "empower", "game-changer", "supercharge", "all-in-one solution", "take it to the next level", "built for the future".
- Do not use fake stats, fake testimonials, fake company names like "Acme" or "John Doe", fake round numbers like "10,000+ users" or "99.9%" unless supplied by the user. Use clearly labeled placeholders in brackets when real content is unavailable: "[Client name]".
- Error and empty messages say what happened and what to do next, without apology or jokes.
- Keep a consistent verb for each action throughout the flow (if the button says "Publish", the confirmation says "Published").

---

## 17. The slop list (do not do any of this)

Visual
- Any gradient, glow, glass, blur panel, aurora or mesh background, dotted grid texture, noise overlay.
- Hero with a badge pill ("New: v2.0 is here") above the headline.
- Centered hero stack followed by two buttons and a logo cloud as the default layout.
- Every section wrapped in a rounded card with the same soft shadow.
- Icons inside colored rounded squares at the top of every feature card.
- Three-up feature grid as the answer to every section.
- Uppercase, tracked-out "eyebrow" labels above every heading.
- Numbered 01 / 02 / 03 markers when the content is not a sequence.
- A single word in a headline highlighted by color, italic, or underline.
- Pill-shaped buttons with arrow glyphs on every action.
- Hover lift animations on all cards and buttons.
- Scroll-triggered fade-up on every section.
- Pure black text on pure white, or pure black backgrounds.
- Several accent colors at once; teal plus purple plus orange.
- Random border radii (4, 12, 20, 9999) in one page.
- Heavy shadows on cards at rest.
- Stock photos of people pointing at laptops, handshakes, or 3D abstract shapes.
- Dashboard mockups with fake charts floating at a tilt.

Default-palette tells (avoid unless the brief demands them)
- Warm cream background with a high-contrast serif display and a terracotta or clay accent.
- Near-black background with a single acid-green or vermilion accent and a monospace label font.
- Broadsheet layout with hairline rules everywhere and zero radius.
- Purple-blue gradient on white.

Structural
- Sections that exist only to fill space (a "Why choose us" with generic points, a fake "How it works" with 3 steps for a non-process business).
- A newsletter signup, "Trusted by" strip, or testimonial block with invented content.
- Footer with a giant faded wordmark.
- Placeholder text left in: "Lorem ipsum", "Your text here", "Feature one".

Code
- Raw hex values scattered across components instead of tokens.
- `!important` to win specificity battles.
- Fixed pixel widths for text containers, absolute positioning for layout.
- Overly generic class names that collide (e.g. `.section`, `.container`, `.btn` redefined in several places). Namespace or scope.
- Missing `alt`, `lang`, viewport meta, or visible focus styles.

---

## 18. Responsive, accessibility, and quality floor

This is the baseline. Section 19 goes deeper on phones and wins for screens under 768px.

- Mobile first. Test at 360, 390, 768, 1024, 1280, and 1440px widths.
- No horizontal scroll at any width. Wide tables and code scroll within their own containers.
- Images responsive (`max-width: 100%`, `height: auto`, `srcset` where possible).
- Semantic HTML: one `h1`, ordered headings, `header`, `nav`, `main`, `section`, `footer`, `button` for actions, `a` for navigation. Lists as `ul` / `ol`.
- Keyboard: all interactive elements reachable, logical tab order, visible `:focus-visible`, skip link ("Skip to main content") as the first focusable element, Escape closes overlays.
- ARIA only where native semantics are insufficient. Buttons that toggle use `aria-expanded`. Icon buttons have `aria-label`.
- Targets at least 44px on touch. Spacing between adjacent targets at least 8px.
- Forms: labels bound with `for` / `id`, `autocomplete` attributes, `inputmode` for numbers, errors linked with `aria-describedby`.
- `prefers-reduced-motion` and, if a dark theme is built, `prefers-color-scheme` respected. Define both themes with tokens and check contrast in both.
- `html { color-scheme: light; }` (or `light dark` when both are supported) so form controls render correctly.
- Set `::selection { background: var(--brand-tint); color: var(--text); }` for a quiet matching touch.
- Performance: no layout shift (set image dimensions), lazy-load below-the-fold images, minimal font weights, no heavy libraries for simple effects.
- Language attribute set, page `title` and `meta description` written like a human.

Base reset to start from:
```css
*, *::before, *::after { box-sizing: border-box; }
html { color-scheme: light; -webkit-text-size-adjust: 100%; scroll-padding-top: var(--header-h); }
body { margin: 0; background: var(--bg); color: var(--text); font: 400 16px/1.6 var(--font-body); }
h1, h2, h3, h4 { font-family: var(--font-head); color: var(--text); margin: 0 0 var(--s-3); text-wrap: balance; }
h1 { font-size: clamp(2rem, 1.4rem + 2.2vw, 3.5rem); line-height: 1.15; font-weight: 700; letter-spacing: -0.015em; }
h2 { font-size: clamp(1.625rem, 1.3rem + 1.2vw, 2.25rem); line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; }
h3 { font-size: 1.5rem; line-height: 1.3; font-weight: 600; }
h4 { font-size: 1.25rem; line-height: 1.35; font-weight: 600; }
p { margin: 0 0 var(--s-4); max-width: 65ch; text-wrap: pretty; }
a { color: var(--brand); text-underline-offset: 3px; }
a:hover { color: var(--brand-hover); }
img, svg, video { max-width: 100%; height: auto; display: block; }
.container { width: min(100% - 2 * var(--gutter), var(--container)); margin-inline: auto; }
.section { padding-block: clamp(56px, 8vw, 112px); }
.section--alt { background: var(--surface-alt); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-lg); padding: var(--s-5); }
::selection { background: var(--brand-tint); color: var(--text); }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
```
Class names above are generic for illustration. In a real build, scope or prefix them to avoid collisions, and make sure section-level and component-level rules cannot cancel each other (for example, set section padding on the section class only, not also on children).

---

## 19. Mobile-first design and mobile browser optimization

Most visitors arrive on a phone, on a mid-range device, on a mobile network, with one hand, often outdoors. A professional site is judged on that screen first. This section is mandatory for every page, not a later pass. Where this section conflicts with an earlier section for screens under 768px, this section wins.

### 19.1 Mindset and non-negotiables

1. **Design the phone layout first**, then enhance upward with `min-width` media queries. Never design desktop and "shrink" it.
2. **One column, one job per screen-height.** A phone viewport shows roughly 560 to 700px of usable height. Each screenful should deliver one idea and, where relevant, one action.
3. **Content before chrome.** Headers, banners, and sticky bars must not eat more than about 25% of the viewport height in total.
4. **Reachability.** Frequent and primary actions live where a thumb reaches (section 19.5).
5. **Speed is design.** A page that takes four seconds to show its headline looks unprofessional regardless of how it is styled (section 19.13).
6. **Never block user control.** Do not disable pinch zoom, do not hijack scroll, do not trap the back button, do not cover content with popups.
7. **Same site, same system.** The same tokens, radius, button variants, and type scale apply on phones. Only sizes, spacing, and arrangement change.
8. **Real devices beat emulators.** Emulate during the build, verify on at least one real iPhone and one real Android phone before declaring done (section 19.16). If real devices are unavailable, say so in the delivery note.

### 19.2 Phone sizes and breakpoints

Design and test for these CSS widths:

| Width | Represents |
|---|---|
| 320 | Smallest supported (old and compact phones). Nothing may break. |
| 360 | Most common Android width. Primary design target. |
| 375 to 393 | Most iPhones. |
| 412 to 430 | Large phones. |
| 600 | Small tablets, foldables, phones in landscape. |
| 768 | Tablet portrait. Switch to the tablet layout here. |

- Write base CSS for 360px with no media query. Add `@media (min-width: 640px)`, `768px`, `1024px`, `1280px` upward.
- Use `min-width` queries (mobile first). Avoid stacks of `max-width` overrides.
- Prefer **container queries** (`container-type: inline-size`) for components that appear in different column widths, and fluid `clamp()` values over breakpoint jumps for type and spacing.
- Landscape phones are short (about 360 to 430px tall). Add a landscape rule (section 19.15) so sticky elements do not consume the screen.
- Content must still be usable at 320px, and at 200% browser zoom and large system font sizes (use `rem` for type and `em` or tokens for spacing, never fixed `px` heights on text containers).

### 19.3 Document head setup

Every page head contains:

```html
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0E1116" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```

Rules:
- **Never** add `user-scalable=no` or `maximum-scale=1`. Pinch zoom is an accessibility requirement.
- `viewport-fit=cover` lets the page draw under notches and home indicators. Only use it if you also apply `env(safe-area-inset-*)` padding (section 19.4). Otherwise omit it.
- `theme-color` colors the browser's address bar on Android Chrome and Safari's toolbar. Set it to the **exact solid color of the header** (or the page `bg` if the header is `bg`). It is the one place a raw hex is allowed outside the token block, and it must equal the token value. Include the dark variant only if a dark theme exists.
- `color-scheme` content `light` stops Samsung Internet and Chrome "auto dark" from inverting a light-only site into muddy colors. Use `light dark` only when both themes are built and tested.
- `format-detection telephone=no` stops iOS from turning random digit strings into blue links. Then wrap real phone numbers in `tel:` links yourself.
- Provide an `apple-touch-icon` (180 by 180, solid background, no transparency) so a saved shortcut looks professional.

### 19.4 Viewport units, safe areas, and fixed elements

- **Never use `100vh` for layout.** On phones it is taller than the visible area while the browser toolbar is showing, which hides bottom content behind it. Use:
  - `100svh` (small viewport, toolbar visible) for layouts that must always fit.
  - `100dvh` (dynamic) for full-screen panels and dialogs.
  - Declare a `100vh` fallback first, then the modern unit.
- Apply safe-area insets to anything fixed or sticky at the screen edges, and to the page side padding if `viewport-fit=cover` is on:
  `padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));`
- Total fixed and sticky elements on a phone screen: **two at most** (for example a sticky header and a sticky bottom action bar). Never a third (chat bubbles, floating buttons, promo ribbons).
- Fixed bars and on-screen keyboards do not mix (especially on iOS Safari). Hide any sticky bottom bar while an input is focused (section 19.15 includes the rule).
- Anchored sections need `scroll-padding-top` equal to the sticky header height plus 8px so headings are not hidden after an anchor jump. Form fields need `scroll-margin-top` for the same reason.
- Set the `html` background to the color visible when the user overscrolls (rubber-band). Pick the `bg` color, or the footer color if the footer is dark and the page ends on it.
- Do not rely on `position: fixed` for the hero or backgrounds; it jitters on mobile browsers.

### 19.5 Thumb zone and action placement

- Reach on a phone, from easiest to hardest: bottom center, bottom sides and middle, upper middle, top corners. The top corners are the hardest to reach one-handed.
- **Primary action:** full width, 48px high, in the lower half of its section. For pages with a single dominant goal (call, quote, book, apply, buy), add a sticky bottom action bar (section 19.11) that appears once the hero action scrolls out of view.
- **Menu button:** top right, 44 by 44px minimum, with an accessible name. Do not place essential actions only in the top corners.
- **Do not put important controls on the extreme left or right edges.** iOS and Android use edge swipes for back navigation. Horizontal carousels must have inner padding so a swipe does not start on the edge zone.
- **Destructive actions** are never adjacent to or below the primary at the same size. Keep at least 24px between them, use outline style, and confirm.
- Stack buttons vertically with 12px gaps, primary first (top). Never more than two stacked.
- Place the primary action after the content it acts on, and again at the end of long pages (same label).
- Avoid floating action buttons. They cover content, collide with sticky bars, and are an app pattern, not a professional site pattern.
- One-hand test: with a thumb only, can you open the menu, reach the primary action, and complete the form? If not, move things.

### 19.6 Touch targets, hover, and touch behavior

**Sizes**
- Minimum interactive target: **44 by 44 CSS px** (Apple guidance). Use **48px** for primary buttons and form inputs (Material guidance). WCAG 2.2 sets 24px as the absolute minimum; do not build to the minimum.
- Gap between adjacent targets: **8px or more**. Stacked list rows 48 to 56px tall.
- Small visual elements (an 18px icon, a 20px checkbox) get a larger invisible hit area with padding or a pseudo-element (`::after { content: ""; position: absolute; inset: -12px; }`) rather than looking big.
- Text links inside paragraphs are hard to hit. Keep paragraphs free of dense link clusters; put link groups in lists with 44px rows; give inline links the underline style from section 6.3.
- Whole cards that are clickable have **one** link (stretched with a pseudo-element on the title link), not several tiny ones.

**Hover does not exist on touch**
- Wrap every `:hover` rule inside `@media (hover: hover) and (pointer: fine)`. Otherwise tapped elements keep a stuck hover color on iOS and Android.
- Every interactive element has an `:active` state that is visible on press (use `brand-active` for primary, `border` fill for secondary). This replaces hover as the touch feedback.
- Never put information, menus, or actions behind hover only (tooltips as the sole explanation, hover dropdowns, hover reveals).
- Keep keyboard `:focus-visible` rings; Bluetooth keyboards and switch controls exist on phones.

**Touch behavior**
- `touch-action: manipulation` on buttons, links, and controls removes the 300ms double-tap delay and the accidental double-tap zoom without disabling pinch zoom.
- Set `-webkit-tap-highlight-color: transparent` only because you provide your own `:active` state. Otherwise leave the default.
- Do not disable text selection or long-press on content.
- No custom scrolling, scroll snapping on the page body, scroll-linked animation, or pull-to-refresh replacement.

### 19.7 Typography on phones

- Body text **16px minimum**, 17px for long reading pages. Never below 14px for secondary text, and nothing below 12px anywhere.
- Line height 1.5 to 1.6. Line length is naturally short on phones; do not add `max-width` hacks that leave wide empty margins.
- Headings at 360px: H1 32px (up to 36px at 430px and above), H2 24 to 28px, H3 20 to 22px. Use `clamp()` as in section 6.2. A hero H1 should wrap to **four lines or fewer**; if it wraps to five, shorten the headline.
- Use `rem` units so users' font-size preferences and OS text scaling work. Test at 200% text size: no clipped text, no overlapping elements, no fixed-height boxes cutting text.
- Weight 400 body, 500 labels, 600 buttons and headings. Thin weights (300 and under) vanish on phone screens in sunlight. Never go below 400 for body.
- Left-align everything except one short centered statement. Centered multi-line paragraphs on phones are hard to read.
- No letter-spacing tricks, no all caps, no text over images.
- Avoid hyphenated or broken-looking words: use `overflow-wrap: break-word;` on containers and `hyphens: manual`. Long emails and URLs must wrap and never cause horizontal scroll.
- Font loading: on phones, the system font stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) costs nothing and looks professional. If a web font is used, one family, at most two files (regular and semibold, or one variable font), WOFF2 only, subsetted to Latin if the language allows, `font-display: swap`, and a fallback with matched metrics (`size-adjust`) to prevent layout shift.
- Numbers (prices, phone numbers, stats): `font-variant-numeric: tabular-nums`.

### 19.8 Layout patterns on phones

**General**
- Single column. Outer gutter 16px (override the 24px default in section 5 with the mobile value). Section vertical padding 56 to 72px. Gaps between related blocks 24px.
- Use CSS Grid or Flexbox. Add `min-width: 0` to flex and grid children that contain long text or images so they can shrink instead of overflowing.
- Images: `max-width: 100%; height: auto;`. Full-bleed images may extend to the screen edge; text never does.
- No horizontal page scroll at any width. Test with the script in section 19.15.

**Hero**
- Order: headline, one supporting sentence, action(s), then the image. Text first on phones even if the image is left or right on desktop.
- Top padding 32 to 48px (not the 80 to 120px of desktop). The hero height is whatever its content needs; never `100vh`.
- Actions stacked and full width (48px), primary first. No third button.
- **First-screen test:** at 360 by 640 and 390 by 844, the header, headline, supporting sentence, and the primary button must be visible without scrolling.

**Cards and grids**
- Card rows become one column. Cards with an image keep a fixed aspect ratio. Card padding 20px. Do not render two columns of tiny cards on a phone unless each is a simple square tile (for example logos or categories) of at least 140px width.
- Lists of rows divided by 1px borders usually beat cards on phones.

**Carousels**
- Use only for truly browsable collections (products, case studies), never for key information. Implement with native scroll and `scroll-snap`, let the next item **peek** by about 15% so people know it scrolls, and keep it keyboard accessible. No auto-advance, no dots-only controls, no infinite loops.

**Tables** (section 13 applies, plus):
- Two or three columns of short data: allow horizontal fit with smaller padding.
- More columns: restructure each row into a stacked block with a label and value per line (CSS in 19.15), or scroll inside a wrapper with a pinned first column and a visible edge shadow-free hint (a cut-off column). Never let a table widen the page.

**Tabs**
- Four or fewer short labels: equal-width segmented control. More: a horizontally scrollable tab row with the active tab scrolled into view, 44px tall. Very long tab sets become an accordion or a select.

**Pricing**
- Stack the plans vertically with the recommended plan first or visually marked, with the same card structure. Keep feature lists identical in order. Billing toggle at the top, 44px.

**FAQ and long content**
- Accordions (44 to 56px question rows) for long secondary content. Never hide critical information (price, hours, address, contact, eligibility) inside an accordion or a tab.

**Footer**
- Link groups either as a simple single column with group headings or as accordions. Rows 44px. Legal links wrap onto separate lines. Contact details as tap links.

**Contact and location actions**
- Phone: `<a href="tel:+..." >`. Email: `mailto:`. Address: link to the maps app with the address query. WhatsApp or SMS links only if the business uses them. Use full-width secondary buttons or list rows with a clear label and the number visible as text.
- Do not embed an interactive map on the first load. Use a static solid placeholder with an "Open in Maps" button, or lazy-load the embed after a tap.
- Video embeds: show a poster with a play button (facade) and load the iframe on tap.
- Downloads: link text states the file type and size ("Annual report, PDF, 2.4 MB").

### 19.9 Navigation on phones

- Header: **56 to 64px** tall (this overrides section 9's 64 to 80px on phones). Logo left, menu button right. One primary button in the header is optional on phones; if the goal is a call, a compact "Call" button is acceptable. Never two filled buttons.
- Menu button: 44 by 44px, hamburger icon from the site's one icon set plus an accessible name; adding the visible word "Menu" is clearer than an icon alone for general audiences.
- Menu panel: solid `bg` fill, full width, opens below the header and fills the remaining height (`100dvh`), links 18px with 56px rows and 1px dividers, primary button full width after the links, visible Close control. No blur, no translucent overlay, no slide-in from a side with a dimmed page unless it is a dialog with a solid scrim (19.11).
- Accessibility and behavior: `aria-expanded` and `aria-controls` on the button, focus moves into the panel, Escape closes it, focus returns to the button, background content is `inert` while open, the page behind does not scroll (`overscroll-behavior: contain` on the panel and a body scroll lock).
- Sub-navigation: use an inline accordion inside the panel, not nested flyouts.
- Do not hide the header on scroll down and show it on scroll up by default; it causes toolbar and layout jitter. A plain sticky header at a compact height is better. If it is static, it must not be sticky at all on landscape phones.
- A bottom tab bar (3 to 5 items, icon plus text label, 56px plus safe-area padding, current item in `brand`) is only for web apps and dashboards used repeatedly. Marketing and company sites use the top header.
- Search: if the site needs it, a 44px search button in the header that opens a full-width input panel; `type="search"`, `enterkeyhint="search"`.
- Breadcrumbs: show only the parent link with a back chevron ("Services") on phones, or truncate in the middle; never let them wrap to three lines.

### 19.10 Forms on phones

Forms are where phone users leave. Make them short, large, and correctly typed.

- Single column, labels above, 48px inputs, **16px font minimum** (below 16px iOS Safari zooms the page on focus). Field gap 20 to 24px.
- Primary submit: full width, 48px, directly under the last field, with a specific label ("Request a quote").
- Ask only for what is needed. Every extra field costs completions. Use "(optional)" on optional fields.
- Use the correct type, mode, and autofill hints so the right keyboard and suggestions appear:

| Field | Markup |
|---|---|
| Email | `type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false"` |
| Phone | `type="tel" inputmode="tel" autocomplete="tel"` |
| Full name | `autocomplete="name" autocapitalize="words"` (or `given-name` and `family-name`) |
| Street address | `autocomplete="address-line1"`, then `address-level2`, `postal-code`, `country-name` |
| Postal code | `autocomplete="postal-code"` and `inputmode="numeric"` only where codes are digits only |
| One-time code | `autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]*"` |
| Quantity, amount | `inputmode="numeric"` or `"decimal"` |
| Website | `type="url" inputmode="url" autocapitalize="none"` |
| Search | `type="search" enterkeyhint="search"` |
| Password | `autocomplete="current-password"` or `"new-password"`; allow paste; show a text "Show" toggle |

- `enterkeyhint` ("next", "go", "send", "done") labels the keyboard's action key. The last field uses "send" or "go".
- Choices: 2 to 5 options use radios or a segmented control in 48px rows, not a select. Longer lists use the native `<select>` (the OS picker is the best mobile control). Do not build custom dropdowns. Dates use native `type="date"` unless the flow is complex.
- Remove iOS default input styling (inner shadow and rounding): `-webkit-appearance: none; appearance: none;` and set border and radius from tokens. If you remove a select's native arrow, add a solid inline SVG chevron.
- Do not use placeholder as a label. Do not use floating labels.
- Validation: on blur and on submit. Show the message beside the field in `danger` with an icon. After a failed submit, move focus to the first invalid field or to an error summary at the top, and scroll it into view clear of the sticky header.
- Keep typed data on error. Never clear the form.
- Long forms: break into steps with a text progress indicator ("Step 2 of 4"), a Back control, and no more than about five fields per step.
- Checkboxes and radios: the whole label row is the tap target (48px min).
- File upload: a button labeled with the action ("Upload photo"), `accept` types set, `capture` only if direct camera use is the point.
- Sticky submit bars and soft keyboards: hide the bar while any input is focused, or keep the submit button in normal flow.
- Success: replace the form with a clear confirmation and next step.
- Logins: `autocomplete` attributes enable password managers and passkeys. Do not block paste, do not auto-focus a field on load if it opens the keyboard over the content.

### 19.11 Overlays, banners, and sticky elements

- **Total viewport budget:** header + any sticky bar + any banner together must leave at least 70% of the screen for content. In landscape, make sticky elements static.
- **Sticky bottom action bar** (the one allowed sticky bottom element): solid `bg`, 1px top `border`, 12px vertical padding plus safe-area inset, one full-width 48px primary button. Show it only after the hero action scrolls out of view, and hide it near the final CTA band and while an input is focused.
- **Cookie and consent banners:** a solid bar at the bottom no taller than about 30% of the viewport, short text, two buttons of identical size and visual weight ("Accept" and "Reject" or "Manage"), no dark patterns, no full-screen walls. It must not cover the sticky action bar: when both exist, the consent bar sits above and disappears after a choice.
- **Popups and interstitials on arrival are not allowed**: no newsletter popups, no app-install takeovers, no discount modals. They harm usability and search ranking on mobile. Use an inline section at the end of an article if a newsletter really exists.
- **Dialogs** (use the native `<dialog>` element): on phones a dialog is either a bottom sheet (rounded top corners `--r-lg`, solid `surface`, max 85dvh, scrolls inside) or full screen. Footer buttons stack full width, primary first. Close control 44px. Background is `inert`, with a neutral solid scrim at about 50% opacity and **no blur**. Focus is trapped, Escape closes, focus returns on close.
- **Toasts:** bottom of the screen above any sticky bar, solid fill, 4 to 6 seconds, never the only way to deliver important information.
- **Chat widgets and third-party overlays:** avoid. If the business requires one, move it so it never covers the primary button or the sticky bar, and size it to the same 44px minimum.
- App-install prompts: do not show them on a marketing site.

### 19.12 Color and contrast on phone screens

Solid colors are an advantage on phones: they render crisp, compress well, and stay legible at low brightness. Apply these adjustments:

- Phones are used in sunlight, at low brightness, and on cheap panels. Aim for **7:1 on body text** (not just 4.5:1), and 4.5:1 or better on every muted caption. Keep `text-muted` for 14px and above only.
- Control boundaries (input outline, checkbox) must reach 3:1; on phones use `border-strong` for every control, not the faint `border`.
- Hairline dividers and 3 to 5% `surface-alt` bands can disappear at low brightness. Use the stronger end of the range for `surface-alt` bands, and add a 1px `border` to separate cards from the page. Never separate two surfaces by a color difference alone.
- **Brand area shrinks on phones.** A full-width stack turns a "10% brand" band into an entire screen of color. Limit solid brand bands to the closing CTA and the footer, each no taller than one screen.
- Press feedback: `brand-active` on `:active` for primary buttons, `border` fill on secondary. This is the touch equivalent of hover.
- Body links are always underlined (there is no hover to reveal them).
- Status colors always come with an icon and text, as everywhere, but also with a larger target when actionable.
- Charts: direct labels on or beside series (legends take too much room), no more than five series, series distinguished by label or pattern and not by color alone.
- `theme-color` matches the header; `<meta name="color-scheme">` matches the themes you built (section 19.3). If a dark theme exists, use palette G's ramp rather than inverting the light palette, and check every pairing in both themes, at reduced screen brightness.
- Support `prefers-contrast: more` by strengthening `border` and `text-muted` tokens, and `forced-colors: active` by keeping real borders on buttons and inputs (do not rely on background color to show a control).

### 19.13 Performance on mobile browsers

Test targets on a mid-range Android phone over slow 4G (use Lighthouse mobile with throttling, or Chrome DevTools "Slow 4G" and 4x CPU slowdown):

| Metric | Target |
|---|---|
| Largest Contentful Paint | 2.5 s or less |
| Interaction to Next Paint | 200 ms or less |
| Cumulative Layout Shift | 0.1 or less |
| Initial transfer (marketing page) | about 1 MB or less, excluding lazy-loaded media |
| JavaScript | about 100 to 150 KB compressed, or none |
| Web fonts | at most 2 files, about 100 KB total, or the system stack |

How to hit them:
- **HTML and CSS first.** A professional company site rarely needs a JavaScript framework. Use plain HTML, one stylesheet (inlined if the build is a single file), and a small script for the menu, accordion, and form. No animation libraries, no jQuery for simple effects, no carousel libraries.
- **Images are the biggest cost.**
  - Provide `srcset` and `sizes` so a phone downloads a phone-sized file. Serve AVIF or WebP with a JPEG fallback.
  - Always set `width` and `height` (or `aspect-ratio`) to prevent layout shift.
  - The LCP image (usually the hero image) gets `fetchpriority="high"` and **never** `loading="lazy"`. Every image below the first screen gets `loading="lazy"` and `decoding="async"`.
  - Crop and compress; do not ship a 4000px photo for a 360px slot. Use `object-fit: cover` and `object-position` to keep the subject in frame; use `<picture>` for different crops on phone and desktop.
  - No text baked into images. Logos and icons are inline SVG (one set, no icon fonts).
- **Fonts:** see 19.7. Preload only the single most important font file.
- **Render path:** no render-blocking third-party scripts; load analytics and widgets after interaction or at idle, with `async` or `defer`. No more than two third-party origins.
- **Below-the-fold work:** `content-visibility: auto` with `contain-intrinsic-size` on long sections to cut rendering cost.
- **Interaction cost:** passive scroll and touch listeners, no layout reads in loops, debounce resize handlers, use CSS (`position: sticky`, `scroll-snap`, `:has`, `<details>`) instead of JavaScript when possible.
- **Paint cost:** no blur, backdrop filters, large shadows, or filter effects (already banned for design reasons; they also cripple scrolling on cheap phones). Do not use `will-change` as a habit.
- **Media:** no autoplay video on phones, no background video. If video is needed: `preload="none"`, a poster image, captions, and user-initiated play.
- **Network:** compress text (Brotli or gzip), long cache lifetimes on hashed assets, `preconnect` only to origins that are certainly used.
- **Stability:** reserve space for anything that loads late (embeds, ads, banners) so content does not jump. Do not inject banners above existing content after load.

### 19.14 Mobile browser quirks and fixes

| Browser or context | Problem | Fix |
|---|---|---|
| iOS Safari | Page zooms in when an input under 16px is focused | Inputs 16px or larger |
| iOS Safari, Android Chrome | `100vh` hides content behind the toolbar | `svh` and `dvh` with a `vh` fallback |
| iOS Safari | Default gradients, shadows, and rounding on buttons and inputs | `-webkit-appearance: none; appearance: none;` and set every property from tokens |
| iOS Safari | Auto-links phone numbers, dates, and addresses in blue | `format-detection` meta, and write real `tel:` links |
| iOS Safari | Notch and home indicator overlap | `viewport-fit=cover` plus `env(safe-area-inset-*)` |
| iOS Safari | Fixed bottom elements jump with the toolbar and keyboard | Avoid fixed elements near forms; hide the bar while an input is focused |
| iOS Safari | `position: sticky` stops working inside a parent with `overflow` | Do not put `overflow: hidden` or `auto` on ancestors of sticky elements; use `overflow: clip` where you must |
| iOS Safari | Rubber-band overscroll reveals the root background | Set `html { background: var(--bg) }` (or footer color) |
| iOS Safari | Date and time inputs render differently | Use native inputs; set a clear border, height, and `min-width: 0` to prevent overflow |
| Android Chrome | Pull-to-refresh and overscroll glow inside panels | `overscroll-behavior: contain` on menu panels and dialogs |
| Android Chrome | Address bar color is default | `theme-color` meta matching the header |
| Samsung Internet, Chrome auto dark | Forced inversion of light sites | `color-scheme` meta and CSS `color-scheme` set correctly |
| Firefox Android | Different default scrollbars and form control styling | Style controls from tokens; test once |
| In-app browsers (Instagram, Facebook, LinkedIn, WhatsApp) | Reduced features, odd viewport, blocked popups, no install | Avoid `window.open` popups and `target=_blank` dependencies for essential flows; test the page there; keep the page usable without JavaScript for the main content |
| All mobile browsers | Landscape leaves about 360px of height | Static header and bar in landscape; reduce padding |
| All mobile browsers | Long words, URLs, and emails force sideways scroll | `overflow-wrap: break-word` and `min-width: 0` on flex and grid children |
| All mobile browsers | Foldables and tablets break fixed breakpoints | Container queries and fluid sizing |

### 19.15 Reference mobile CSS and JavaScript

Append after the base styles in section 18. Class names are generic; prefix them in a real build. Token names come from section 5. In the token block, set the phone values as the default (`--gutter: 16px; --header-h: 60px;`) and raise them in the `min-width: 768px` rule below. This supersedes the desktop-first defaults in section 5.

```css
/* ---------- Mobile layer ---------- */
:root {
  --gutter: 16px;
  --header-h: 60px;
  --scrim: rgba(16, 21, 31, 0.5);      /* the only translucent value allowed; no blur */
}
@media (min-width: 768px) {
  :root { --gutter: 24px; --header-h: 72px; }
}

html {
  -webkit-text-size-adjust: 100%; text-size-adjust: 100%;
  background: var(--bg);                       /* rubber-band color */
  scroll-padding-top: calc(var(--header-h) + 8px);
}
body {
  min-height: 100vh; min-height: 100dvh;
  overflow-wrap: break-word;
  -webkit-tap-highlight-color: transparent;    /* only because :active styles exist */
}

/* Touch behavior */
a, button, summary, label, [role="button"], input, select, textarea { touch-action: manipulation; }

/* Controls: consistent sizing and no iOS default styling */
input, select, textarea, button { font: inherit; }
input:not([type="checkbox"]):not([type="radio"]), select, textarea {
  min-height: 48px; font-size: 16px;           /* 16px prevents iOS focus zoom */
  padding: 0 12px; border-radius: var(--r-md);
  border: 1px solid var(--border-strong); background: var(--surface); color: var(--text);
  -webkit-appearance: none; appearance: none;
  scroll-margin-top: calc(var(--header-h) + 16px);
}
textarea { padding-block: 12px; min-height: 120px; }
button, [type="button"], [type="submit"] { -webkit-appearance: none; appearance: none; }

/* Hover only where hover exists; :active gives touch feedback */
.btn--primary:active { background: var(--brand-active); }
.btn--secondary:active { background: var(--border); }
@media (hover: hover) and (pointer: fine) {
  .btn--primary:hover { background: var(--brand-hover); }
  .btn--secondary:hover { background: var(--surface-alt); }
  a:hover { color: var(--brand-hover); }
}

/* Header with safe areas */
.site-header {
  position: sticky; top: 0; z-index: 50;
  height: calc(var(--header-h) + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) max(var(--gutter), env(safe-area-inset-right, 0px)) 0 max(var(--gutter), env(safe-area-inset-left, 0px));
  display: flex; align-items: center; justify-content: space-between;
  background: var(--bg); border-bottom: 1px solid var(--border);
}
.menu-btn { width: 44px; height: 44px; display: inline-grid; place-items: center; background: transparent; border: 0; color: var(--text); }

/* Full-screen solid menu panel */
.nav-panel {
  position: fixed; left: 0; right: 0; bottom: 0;
  top: calc(var(--header-h) + env(safe-area-inset-top, 0px));
  background: var(--bg); overflow-y: auto; overscroll-behavior: contain;
  padding: var(--s-4) var(--gutter) calc(var(--s-5) + env(safe-area-inset-bottom, 0px));
}
.nav-panel a { display: flex; align-items: center; min-height: 56px; font-size: 18px; font-weight: 500; color: var(--text); text-decoration: none; border-bottom: 1px solid var(--border); }
.nav-panel .btn { width: 100%; height: 48px; margin-top: var(--s-5); }
body.nav-open { overflow: hidden; }

/* Hero on phones */
.hero { padding-block: var(--s-7) var(--s-8); }
.hero .btn-row { flex-direction: column; align-items: stretch; gap: 12px; }
.hero .btn-row .btn { width: 100%; height: 48px; }
@media (min-width: 640px) {
  .hero .btn-row { flex-direction: row; align-items: center; }
  .hero .btn-row .btn { width: auto; }
}

/* Sticky bottom action bar (one primary action) */
.cta-bar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 40;
  padding: 12px max(var(--gutter), env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px)) max(var(--gutter), env(safe-area-inset-left, 0px));
  background: var(--bg); border-top: 1px solid var(--border);
  transform: translateY(100%); visibility: hidden;
  transition: transform 160ms ease-out, visibility 0s linear 160ms;
}
.cta-bar.is-visible { transform: none; visibility: visible; transition-delay: 0s; }
.cta-bar .btn { width: 100%; height: 48px; }
body:has(input:focus, textarea:focus, select:focus) .cta-bar { display: none; }  /* keyboard open */
@media (min-width: 768px) { .cta-bar { display: none; } }

/* Native-scroll carousel with a peek (use sparingly) */
.snap-row {
  display: grid; grid-auto-flow: column; grid-auto-columns: 85%; gap: var(--s-3);
  overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain;
  margin-inline: calc(var(--gutter) * -1); padding-inline: var(--gutter); scroll-padding-inline: var(--gutter);
  scrollbar-width: none;
}
.snap-row::-webkit-scrollbar { display: none; }
.snap-row > * { scroll-snap-align: start; }
@media (min-width: 768px) {
  .snap-row { grid-auto-flow: row; grid-template-columns: repeat(3, 1fr); grid-auto-columns: auto; overflow: visible; margin-inline: 0; padding-inline: 0; }
}

/* Table that restacks on phones; add data-label to each td */
.table-wrap { overflow-x: auto; }
@media (max-width: 639px) {
  .table-stack thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .table-stack, .table-stack tbody, .table-stack tr, .table-stack td { display: block; width: 100%; }
  .table-stack tr { border: 1px solid var(--border); border-radius: var(--r-lg); padding: var(--s-3) var(--s-4); margin-bottom: var(--s-3); background: var(--surface); }
  .table-stack td { display: flex; justify-content: space-between; gap: var(--s-4); padding: var(--s-2) 0; border: 0; text-align: right; }
  .table-stack td::before { content: attr(data-label); color: var(--text-muted); font-weight: 500; text-align: left; }
}

/* Cost control for long pages */
.section--defer { content-visibility: auto; contain-intrinsic-size: auto 640px; }

/* Landscape phones: reclaim height */
@media (orientation: landscape) and (max-height: 500px) {
  .site-header { position: static; }
  .cta-bar { display: none; }
  .hero { padding-block: var(--s-6); }
}

/* Accessibility preferences */
@media (prefers-contrast: more) { :root { --border: var(--border-strong); } }
@media (forced-colors: active) { .btn, input, select, textarea { border: 1px solid ButtonText; } }
```

Show the sticky bar only after the hero action leaves the screen:
```js
const heroCta = document.querySelector('#hero-cta');
const bar = document.querySelector('.cta-bar');
if (heroCta && bar && 'IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => bar.classList.toggle('is-visible', !e.isIntersecting))
    .observe(heroCta);
}
```

Find what causes horizontal scroll (run in the browser console at 360px):
```js
[...document.querySelectorAll('*')]
  .filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth)
  .map(el => el.tagName.toLowerCase() + '.' + el.className);
```

Responsive image pattern:
```html
<img src="hero-800.jpg"
     srcset="hero-480.jpg 480w, hero-800.jpg 800w, hero-1200.jpg 1200w"
     sizes="(min-width: 1024px) 560px, 100vw"
     width="1200" height="800" alt="Describe the real content"
     fetchpriority="high" decoding="async">
<!-- below the fold: loading="lazy" decoding="async", never on the LCP image -->
```

### 19.16 Mobile testing protocol

Run all of these before delivering. Report what could not be tested.

1. **Widths in the browser emulator:** 320, 360, 390, 430, 600, 768 portrait. Landscape: 667 by 375 and 844 by 390. No horizontal scroll, no overlap, no cut-off text, no sticky elements covering content.
2. **First-screen test** at 360 by 640 and 390 by 844 (section 19.8).
3. **Zoom and text size:** browser zoom at 200%, and system text size at the largest setting if possible. Everything still readable and usable.
4. **Touch audit:** every interactive element is at least 44 by 44px with 8px between targets; run the overflow script; tap every button and verify there is visible `:active` feedback and no stuck hover.
5. **Keyboard on phone:** open every form field and check the correct keyboard, autofill, `enterkeyhint`, that the focused field is not hidden under a sticky element, and that the submit button is reachable with the keyboard open.
6. **Throttled performance:** Lighthouse (mobile) plus DevTools Slow 4G and 4x CPU slowdown. Check LCP, CLS, INP, total transfer, and the LCP element is the one you expect.
7. **Real devices:** at minimum one iPhone (Safari) and one Android phone (Chrome). Check toolbar behavior while scrolling, notch and home-indicator padding, overscroll color, `theme-color`, menu open and close, forms, `tel:` links.
8. **One-thumb test:** operate the main journey with one thumb.
9. **Brightness test:** lower the screen brightness to about 30% and confirm text, borders, and buttons are still distinguishable.
10. **Offline and slow behavior:** the page must not show a blank screen while fonts or images load; text should appear immediately in the fallback font.
11. **In-app browser check:** open the link inside a messaging or social app browser if the site will be shared there.

### 19.17 Mobile slop list (do not do any of this)

- A scaled-down desktop layout: tiny text, two-column cards at 360px, a shrunken desktop table.
- Hamburger icon under 44px, or a menu that opens as a blurred, translucent overlay.
- Fixed header taller than 64px, plus a sticky bar, plus a cookie banner, plus a chat bubble, all at once.
- Cookie wall that covers most of the screen, or Accept given more weight than Reject.
- Newsletter, discount, or app-install popup on arrival.
- Hover-only menus, tooltips, or reveals. Hover styles that stick after a tap.
- `100vh` heroes, full-screen background video, parallax, scroll hijacking, scroll-triggered animation on every section.
- Auto-advancing carousels, carousels with no peek, or carousels holding the only copy of key information.
- Disabled zoom, text under 16px in inputs, placeholder-as-label, floating labels.
- Wrong keyboards (text keyboard for phone numbers, no `autocomplete`), custom dropdowns replacing the native select.
- Floating action buttons, floating "back to top" buttons with shadows, floating social share bars.
- Text over photos, text baked into images, full-width images with no width and height set (layout shift).
- Embedded interactive maps and video iframes loaded on page open.
- Tiny footer links, adjacent links with no spacing, phone numbers that are not tap links.
- Desktop-sized images downloaded on phones, icon fonts, five font files, large JavaScript bundles for static content.
- A mobile "version" with different content or missing information compared with desktop.

---

## 20. Pre-delivery audit

Go through every item. Fix, then ship.

**Color**
- [ ] Only one brand hue plus neutrals. No gradients, glows, glass, blurs.
- [ ] Neutrals are tinted toward the brand hue.
- [ ] Every text and control pairing passes the contrast rules (4.5:1 body, 3:1 large and control boundaries).
- [ ] Brand covers roughly 10% of the page or less (except one deliberate band).
- [ ] Hover, active, focus, disabled colors derived from the same hue ramp.
- [ ] Status colors used only for status, always with an icon or text.
- [ ] No raw hex outside the token block.

**Buttons**
- [ ] Heights are 32, 40, or 48px only. Same size within each group.
- [ ] Exactly one primary per section. Variants limited to four.
- [ ] Radius equals input radius. No pills unless brand-required.
- [ ] Labels are verb first, sentence case, one line.
- [ ] Hover is a color change only, with focus-visible rings present.
- [ ] Placement follows 8.5: hero left-aligned primary then secondary, header single CTA right, dialogs right-aligned with Cancel before Confirm, mobile full width at 48px.
- [ ] Touch targets are 44px or larger on touch devices.

**Layout and type**
- [ ] One or two font families, a fixed type scale, body line length of 65ch or less.
- [ ] All spacing from the token scale. Section gaps consistent.
- [ ] Left edges aligned within each section. Card rows equal height with aligned actions.
- [ ] Headings sentence case, no single-word accenting, no tracked-out eyebrows.
- [ ] Cards used only for comparable or clickable items.

**Content**
- [ ] No placeholder text, no invented stats, clients, or testimonials.
- [ ] Hero says what the organization does in plain words.
- [ ] Every section answers a real visitor question and supports the primary action.
- [ ] Icons from one set, no emoji, no stock-style imagery.

**Quality**
- [ ] No horizontal scroll at 360px. Checked at 360, 768, 1024, 1440.
- [ ] Keyboard path works, skip link present, focus visible, semantic landmarks.
- [ ] `prefers-reduced-motion` handled. Motion is limited to interaction feedback and at most one entrance.
- [ ] Images have dimensions and alt text.
- [ ] Squint test: blur your eyes and confirm a clear primary action and a clear hierarchy.
- [ ] Removal test: remove one decorative element. If nothing is lost, leave it out.

**Mobile (section 19)**
- [ ] Viewport meta is correct and zoom is not disabled. `theme-color` matches the header. `color-scheme` matches the themes built.
- [ ] Checked at 320, 360, 390, 430, 600, 768 portrait and at 667 by 375 landscape. No horizontal scroll, no overlap.
- [ ] First screen at 360 by 640 shows the header, headline, supporting sentence, and primary button.
- [ ] Every touch target is at least 44px with 8px spacing. Primary buttons and inputs are 48px. Primary buttons are full width on phones.
- [ ] Inputs are 16px or larger, with correct `type`, `inputmode`, `autocomplete`, and `enterkeyhint`.
- [ ] All `:hover` rules are inside `(hover: hover)`. Every control has a visible `:active` state.
- [ ] No `100vh` layout; `svh` and `dvh` used. Safe-area insets applied to fixed and sticky elements.
- [ ] At most two sticky or fixed elements. Consent banner is compact and balanced. No popups or interstitials on arrival.
- [ ] Tables restack or scroll in their own container. Carousels peek and use native scroll. No critical content hidden in tabs, accordions, or carousels.
- [ ] Phone, email, and address are tap links.
- [ ] Images have `srcset`, `sizes`, dimensions; the LCP image has `fetchpriority="high"` and is not lazy; below-fold images are lazy.
- [ ] Fonts are the system stack or at most two WOFF2 files, with no layout shift.
- [ ] Contrast holds at low brightness (body at 7:1 target). Brand bands are limited to the CTA and footer.
- [ ] Performance budgets in 19.13 met under Slow 4G and 4x CPU throttling.
- [ ] Tested at 200% text size, and on a real iPhone and a real Android phone (or the gap is stated in the delivery note).

---

## 21. Quick industry cheatsheet

| Sector | Palette | Type | Layout character |
|---|---|---|---|
| Law, finance, consulting | A Navy or D Oxblood | Serif headings plus sans body | Formal, left-aligned, generous space, text-led |
| SaaS, software | C Signal Blue | One sans family | Product screenshots, clear pricing, dense but orderly |
| Healthcare | E Clinical Teal | Humanist sans | Calm, large type, strong contrast, plain language |
| Cybersecurity, dev tools | G Ink (dark) or C | Sans plus mono for data | Technical, tables and code blocks, no neon |
| Construction, industrial | F Graphite and Rust | Sturdy sans | Photography-led, big phone and quote actions |
| Education, nonprofit | H Indigo and Stone | Friendly sans or serif | Warm photography, clear donate or apply action |
| Sustainability, agriculture | B Forest | Sans plus serif accent | Image-led, restrained, real data |
| Publishing, heritage, hospitality | D Oxblood | Serif body | Editorial grid, large imagery |

Phone emphasis by sector: local services and trades (tap-to-call and sticky call bar), healthcare (large type, booking form with correct keyboards, address and hours as tap links), SaaS (short sign-up form, restacked pricing, no heavy product video), law and finance (readable long text, one clear contact action), publishing and hospitality (fast images with `srcset`, menu or reading view first), nonprofits (one donate or apply action in the sticky bar).

---

## 22. When building or fixing, in order

1. Write the tokens (section 5) from a chosen palette, with the phone values as the defaults (19.15).
2. Write the base styles, the button system, and the mobile layer (sections 8.6, 18, 19.15).
3. Build the header, hero, and footer first so the frame is consistent, at 360px width first.
4. Build each section with the smallest pattern that does the job, phone layout first, then enhance upward.
5. Test at phone widths and throttled performance (19.16), run the audit (section 20), compute any contrast you are unsure of, and fix.
6. Deliver with a short note: palette chosen and why, the single primary action, how the phone experience works (first screen, sticky action, menu), what was and was not tested on real devices, and anything that needs real content from the user.

If reviewing an existing site: list violations by category (color, buttons, spacing, type, content, accessibility), fix systemic issues through tokens first, then per-component issues.
