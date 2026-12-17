# Pocket Cutscene *(Working Title)* — Project Handoff

> **Context:** Originated from `bayar-sendiri`, where testers (cousins) got hooked on the retro JRPG camera viewfinder and wanted to save photos from it. This document captures the validated product insight, locked decisions, MVP scope, P2 roadmap, and reusable design tokens so development can start cleanly in a **new standalone repository**.

---

## 1. Origin & Core Insight

Testing the receipt-scanner camera in `bayar-sendiri` revealed two truths that define this product:

1. **The "Viewfinder Illusion":** In `bayar-sendiri`, the saved image is a plain JPEG — all the charm lives in the surrounding retro UI (`Departure Mono`, doubled-border JRPG panel, warm paper/slate/gold palette, octagonal dither-shadow shutter, punchy flash). Exporting the raw photo — or slapping generic TV scanlines onto it — breaks the illusion immediately.
2. **The Accidental Digicam Bonus:** `getUserMedia` without high-res constraints bypasses aggressive iOS/Android HDR and computational over-sharpening, yielding a softer, rawer lo-fi look. Paired with **baked-in retro UI + palette cohesion**, the output becomes an artifact people actually want to save and share.

**Core rule:** Never treat the UI and the photo as separate layers. The exported **9:16 image** must look like it came out of a single cohesive handheld machine.

---

## 2. Problem Statement

> **How might we preserve the tactile, retro-UI magic that made the `bayar-sendiri` camera feel special — inside a 100% client-side, baked-in 9:16 photo artifact that friends and cousins actually want to save and share — without shipping a generic TV-scanline filter app?**

---

## 3. Locked Decisions

| Decision | Choice |
| --- | --- |
| **Repository** | Brand-new standalone repository |
| **Runtime** | **100% client-side PWA** — zero backend, zero API calls, zero AI vision tokens, offline-capable |
| **Export aspect ratio** | **9:16** (native Instagram Stories / WhatsApp Status / full-bleed phone screen; e.g., `1080×1920` or crisp `720×1280` pixel-scaled) |
| **Language** | **English only** |
| **Visual DNA** | Softened **Game Boy Color (GBC)–inspired palettes** adjusted to be warm, muted, and easy on the eyes — starting from the proven JRPG Slate + Gold palette |
| **Stack** | SvelteKit 2 + Svelte 5 (runes) + TypeScript + vanilla CSS + `@sveltejs/adapter-static` + HTML5 `<canvas>` compositor |
| **Target audience & goal** | Fun, shareable pocket toy for friends & cousins (joy & group-chat virality, low stakes, 1–2 week polish budget) |

---

## 4. Recommended Direction: 3-Cartridge Pocket Camera

A tactile pocket camera PWA that opens directly to a full-bleed retro viewfinder. Users swap between **3 interchangeable cartridges** right on the camera and export a single baked-in **9:16 PNG/JPEG**:

### Cartridge 1 — **Cutscene** *(Flagship)*
- **Photo treatment:** Subtle, palette-harmonized lo-fi handheld grade (soft un-HDR'd capture + gentle warmth/tint matching the active palette; never loud CRT stripes).
- **Baked-in UI:** The doubled-border JRPG `.panel` dialogue box rendered in `Departure Mono` with a blinking/baked `▼` continue glyph.
- **Dialogue system (Zero-Cringe Rule):** Auto-picks a **dry, classic RPG phrase** from a curated English deck on capture. Users can:
  - Tap `🎲` to shuffle a new phrase
  - Pick from a quick scrollable list / vibe tags (*Everyday, Food, Party, Dramatic*)
  - Tap the text directly to type a custom 1-line caption
  - *Guiding tone:* Dry 90s RPG grammar (never forced jokes or "Say cheese!" copy). The juxtaposition between mundane real life and a deadpan RPG textbox is the comedy.

### Cartridge 2 — **Field HUD** *(Zero-Prose Option)*
- **Photo treatment:** Same cohesive lo-fi handheld grade.
- **Baked-in UI:** Deadpan retro field-camera telemetry in `Departure Mono` — date/time (`2026.12.17 19:42`), persistent local shot counter (`IMG_0014`), subtle corner reticles, and optional short 1-word tag. Zero prose, zero cringe risk; works for aesthetic selfies and scenic shots.

### Cartridge 3 — **Dither Slip** *(Full Palette-Matched Artifact)*
- **Photo treatment:** Real-time **4×4 ordered Bayer dithering** quantized into the active **4-color softened GBC palette**, so the photo and UI share the exact same 4 colors.
- **Baked-in UI:** Framed as a crisp handheld/thermal cartridge card with a minimal footer (`MEMORY #014 · 17 DEC 2026`).

---

## 5. Key Assumptions to Validate

- [ ] **The baked-in 9:16 output holds up outside the viewfinder** — *Validation:* Ship a barebones Day-2 prototype that composites onto `<canvas>` and exports a 9:16 image; shoot 5 real indoor/outdoor photos and share with cousins before polishing extra palettes.
- [ ] **Dry RPG phrases feel charming, not cringy, even for non-gamers** — *Validation:* Test 30–40 starter phrases on everyday dinner/hangout photos and prune any lines cousins skip repeatedly.
- [ ] **Softened GBC 4-color dithering stays readable on faces and dim indoor lighting** — *Validation:* Test Bayer dithering in dim restaurant/bedroom light on Day 2–3; tune luminance/contrast curve early so portraits don't turn muddy.
- [ ] **Saving to Camera Roll is effortless on real iOS Safari & Android Chrome** — *Validation:* Test `navigator.share({ files: [file] })` on actual phones immediately (never rely on desktop browser testing for mobile camera or file saving).

---

## 6. Phased Scope

### P0 — Week 1 MVP *(Ship to Cousins to Validate)*
- [ ] Live full-bleed 9:16 viewfinder (`getUserMedia`, front/back camera flip with horizontal mirror for front cam, octagonal shutter button, 0.1s brightness flash)
- [ ] Pixel-crisp `<canvas>` 9:16 compositor matching the exact `object-fit: cover` preview crop and rendering `Departure Mono` via `document.fonts.ready`
- [ ] All **3 MVP Cartridges**:
  - **Cutscene** (30–40 curated dry English RPG phrases + `🎲` shuffle + quick picker + tap-to-edit)
  - **Field HUD** (auto date/time + `localStorage` shot counter)
  - **Dither Slip** (4-color ordered Bayer dither + cartridge footer)
- [ ] **3 Starter Softened-GBC Palettes** (proves the palette switcher early):
  1. **Paper & Gold** *(default — from `bayar-sendiri`)*: `#eae6d8` / `#b8863f` / `#4a5164` / `#1a1d24`
  2. **Soft DMG Sage** *(easy-on-the-eye Game Boy green)*: e.g., `#e4e8d5` / `#8ca072` / `#485c45` / `#1b241d`
  3. **Warm Dusk Berry** *(soft GBC sunset/plum)*: e.g., `#efe5dc` / `#c97b63` / `#5d4a66` / `#1f1924`
- [ ] 1-tap export via **Web Share API** (`Save Image` / WhatsApp / IG Story) with `<a download>` fallback
- [ ] Installable PWA (`manifest.webmanifest`, icons, offline service worker, `viewport-fit=cover`)

### P1 — Week 2 Polish *(After Cousins Validate P0)*
- [ ] Expand softened GBC palette collection to **6–8 curated palettes** (e.g., *Oceanic Slate*, *Sepia Pocket*, *Amber CRT*, *Lavender Milk*, *Midnight Indigo*) with tactile swatch switcher
- [ ] Expand phrase deck (~60–80 lines) grouped into light vibe filters (*Everyday / Food / Party / Dramatic*)
- [ ] Quiet secondary **"Import from Photo Roll"** button (`<input type="file" accept="image/*">`) feeding into the exact same 9:16 `<canvas>` pipeline
- [ ] Optional mute-able 8-bit shutter click SFX + light haptic feedback

### P2 — Future Expansion
- [ ] **Battle HUD Cartridge:** Classic JRPG turn-based battle overlay baked into the 9:16 shot:
  - Top encounter bar or target plate (e.g. `"WILD RAMEN APPEARED!"` or editable target name + pixel HP bar)
  - Bottom 2×2 JRPG command `.panel` (`▶ ATTACK`, `DEFEND`, `ITEMS`, `RUN`) where the user can tap any command to move the `▶` cursor before saving (and optionally customize or shuffle the encounter line / HP fill level)
- [ ] Additional tactile cartridges only if real usage asks for them (never clutter the selector)

---

## 7. Not Doing (and Why)

- **No backend, accounts, or AI vision APIs** — keeps it 100% client-side, instant offline, $0 to host, and avoids API costs or try-hard AI humor.
- **No manual photo-editor sliders (exposure, saturation, RGB knobs)** — turns a joyful pocket toy into a sluggish editing tool; curated softened-GBC palettes are the taste layer.
- **No standalone "TV scanlines" filter mode** — honors the core finding that raw scanlines alone feel like a generic 2-minute gimmick.
- **No video / GIF / boomerang recording** — mobile browser canvas-to-video encoding is fragile and would consume the entire 2-week budget.
- **No in-app cloud gallery or social feed** — Camera Roll + WhatsApp/Instagram Stories already handle storage and sharing better.
- **No native App Store wrapper (Capacitor/Swift)** — a PWA URL lands on a cousin's phone in 10 seconds with zero store review friction.

---

## 8. Starter Curated RPG Phrase Deck *(English Only — Dry & Non-Cringy)*

Keep phrases short (1–2 lines max in `Departure Mono` at 9:16 width) and deadpan:

- **Everyday / Save Point**
  - `Save point reached.`
  - `Nothing happened.`
  - `You feel a strange sense of peace.`
  - `Don't forget to save your progress.`
  - `A quiet moment passes.`
  - `The air feels different here.`
  - `You checked the area. Looks promising.`
  - `Time moves a little slower here.`
- **Food & Drink**
  - `You rested here. HP fully restored.`
  - `A wild snack appeared.`
  - `MP +20. Ready to continue.`
  - `You found a rare item!`
  - `It was surprisingly effective.`
  - `Party hunger decreased.`
  - `This looks like a good place to refuel.`
- **Friends / Party**
  - `Party morale increased!`
  - `A new companion joined the party.`
  - `The party is debating the next move.`
  - `Everyone pretended to know the way.`
  - `Side quest accepted.`
  - `Your party looks slightly underleveled.`
  - `Good company. +10 LUCK.`
- **Dramatic / Ominous**
  - `Something important is about to happen.`
  - `It wasn't very effective...`
  - `You sense a boss fight nearby.`
  - `No turning back now.`
  - `The path ahead is unclear.`
  - `Critical hit.`
  - `You chose to ignore the warning.`

---

## 9. Reusable Design System & Assets from `bayar-sendiri`

Copy these directly into the new repo as the visual foundation:

### Font Asset
- Copy `static/fonts/DepartureMono.otf` from `bayar-sendiri` to `static/fonts/DepartureMono.otf` in the new repo.
- Enforce crisp pixel rendering globally:
  ```css
  @font-face {
    font-family: 'Departure Mono';
    src: url('/fonts/DepartureMono.otf') format('opentype');
    font-display: swap;
  }
  body {
    font-family: 'Departure Mono', monospace;
    -webkit-font-smoothing: none;
    font-smooth: never;
  }
  ```

### Design Rules
- **Hard edges everywhere:** `border-radius: 0`, zero blurred `box-shadow`s.
- **Dither, not opacity:** Use diagonal hatch SVG patterns for shadows/textures rather than translucent blur.
- **Stepped motion:** Use `steps()` timing functions for UI animations (e.g., blinking `▼` caret).

### Base Palette Tokens (`Paper & Gold` — Palette #1)
```css
:root {
  --color-bg-1: #eae6d8;     /* paper (lightest) */
  --color-bg-0: #ded7c4;     /* surface */
  --color-bg-2: #d3cbb4;     /* mantle */
  --color-text: #1a1d24;     /* ink (darkest) */
  --color-theme-1: #b8863f;  /* gold accent */
  --color-divider: #4a5164;  /* slate */
  --color-error: #a5432c;    /* dim red */
}
```
*(In the new app, drive palettes via `data-palette="..."` CSS custom properties so the entire viewfinder UI **and** the `<canvas>` baker read from the exact same 4-color palette definition object!)*

### Doubled-Border JRPG `.panel`
```css
.panel {
  position: relative;
  border: 2px solid var(--color-text);
  background: var(--color-bg-1);
}
.panel::before {
  content: '';
  position: absolute;
  inset: 4px;
  border: 1px solid var(--color-divider);
  pointer-events: none;
}
```

### Octagonal Pixel Shutter & Dithered Offset Shadow
```css
.shutter {
  --octagon: polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%);
  width: 80px;
  height: 80px;
  border-radius: 0;
  clip-path: var(--octagon);
  border: 2px solid var(--color-text);
  background: var(--color-bg-1);
  position: relative;
}
.shutter::before {
  content: '';
  height: 100%;
  width: 100%;
  top: 8px;
  left: 6px;
  position: absolute;
  z-index: -1;
  clip-path: var(--octagon);
  background-color: var(--color-bg-1);
  background-image: url("data:image/svg+xml,%3Csvg width='12' height='12' viewBox='0 0 12 12' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%231a1d24' fill-opacity='0.85' fill-rule='evenodd'%3E%3Cpath d='M10 0h2L0 12V10zM12 10v2H10z'/%3E%3C/g%3E%3C/svg%3E");
  border: var(--color-divider) solid 1px;
}
.shutter:active {
  transform: translate(6px, 4px);
}
.shutter:active::before {
  display: none;
}
```

---

## 10. Key Technical Notes for the New Repo

1. **Draw directly onto `<canvas>` — do NOT use `html-to-image`:**
   - Canvas compositing is instant, works reliably offline on iOS Safari, guarantees exact **9:16** output dimensions (e.g., `1080×1920`), and lets you run pixel-level Bayer dithering cleanly.
   - Always `await document.fonts.ready` before drawing `Departure Mono` text onto canvas.
   - Mirror the `.panel` doubled border (`strokeRect` outer + inset inner rect), text wrapping, and `▼` glyph in a single pure TypeScript renderer module (`src/lib/renderer.ts`) so preview edits (shuffling phrases, swapping palettes) re-render the captured photo **non-destructively**!
2. **Non-destructive post-capture tweaking (huge UX win):**
   - Keep the raw captured frame in memory (`ImageBitmap` or offscreen canvas) after shutter press. That way the user can **shuffle RPG phrases, edit text, or even switch palettes/cartridges *after* taking the photo** before hitting Save!
3. **Exact `object-fit: cover` 9:16 crop math:**
   - Compute source crop rectangle `(sx, sy, sw, sh)` from `(video.videoWidth, video.videoHeight)` to match `9/16` so the saved image never stretches or shifts unexpectedly from what the user framed.
   - When `facingMode === 'user'` (front camera), flip horizontally on both preview (`transform: scaleX(-1)`) and canvas (`ctx.scale(-1, 1)`), while keeping overlaid UI text un-mirrored!
4. **Dither Slip performance on mobile:**
   - Run real-time 4×4 Bayer dithering on a downscaled internal resolution (e.g., `180×320` or `216×384` — genuine Game Boy / pocket-screen crispness!), then draw it onto the `1080×1920` export canvas with `ctx.imageSmoothingEnabled = false`. This is both **blazing fast at 30fps on phones** and produces authentic razor-sharp square pixels.
5. **iOS Safari & Android Export:**
   - Convert canvas via `canvas.toBlob(..., 'image/png')` (PNG preserves razor-sharp pixel borders and dithered dots without JPEG artifacts; optionally test size — at 9:16, crisp PNG or high-quality WebP/JPEG).
   - Prefer `navigator.share({ files: [new File([blob], filename, { type: 'image/png' })] })` when `navigator.canShare?.({ files })` is true — this opens iOS's native Share Sheet with **"Save Image"** straight to Camera Roll + instant WhatsApp/IG sharing.
   - Fall back to `<a download>` on desktop browsers.
6. **Camera permissions & lifecycle:**
   - Always stop active `MediaStreamTrack`s when switching front/back cameras, entering review state, or on `visibilitychange` (tab backgrounded) so iOS doesn't lock the camera hardware.
   - Set `playsinline` and `muted` on `<video>` (required for autoplay on iOS Safari).

---

## 11. Suggested Kickoff Order in the New Repo

1. Scaffold SvelteKit + TypeScript + `@sveltejs/adapter-static` + copy `DepartureMono.otf` and base CSS tokens.
2. **Milestone 1 (Day 1–2):** Live 9:16 viewfinder + front/back flip + raw capture + `<canvas>` 9:16 baker for **Cutscene** cartridge + Web Share API export. **Test on real iOS/Android immediately.**
3. **Milestone 2 (Day 3–4):** Add **Field HUD** + **Dither Slip** (4×4 Bayer at low internal res + `imageSmoothingEnabled = false`) + 3 starter softened-GBC palettes + post-capture non-destructive shuffle/edit.
4. **Milestone 3 (Day 5):** Send URL to cousins, collect real shots & feedback.
5. **Milestone 4 (Week 2 — P1):** Expand softened-GBC palettes (6–8), refine phrase deck, add quiet photo-roll import, polish PWA manifest/offline caching.
6. **Milestone 5 (P2):** Build the **Battle HUD** cartridge (`ATTACK / DEFEND / ITEMS / RUN` + encounter header).
