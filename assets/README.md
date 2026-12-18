# Brand icons

PinaCode uses one Icon Composer project, `pinacode/pinacode.icon`, for iOS and macOS.
After editing it, export the default iOS rendition at 1024×1024 (1×, design generation 26)
to `pinacode/icon.png` with Icon Composer.

- Run `vp run icons:export` to generate the web, Windows and Android icons and the
  copies in `apps/web/public`. The Android adaptive icon uses the transparent
  pineapple layer so launcher masks can crop the background independently.
- On macOS with Xcode 26 or newer, run `vp run icons:export:macos` to regenerate
  `pinacode/icon-macos.png` for Electron. It extracts the native ICNS rendition
  with the Dock inset and shadow. A full-bleed preview looks oversized in the Dock.

Use `vp run icons:check` and `vp run icons:check:macos` to verify these exports.

## Legacy T3 artwork

Android masks the central 72dp of a 108dp adaptive canvas, so the Icon Composer exports cannot be
used directly: their rounded-square silhouette gets framed again and the wordmark is cropped. The
Android artwork is instead rendered from the same Icon Composer SVG sources by
`vp run icons:export:android`:

- `apps/mobile/assets/android-icon-foreground.png` and `android-icon-mark.png`: the shared
  transparent wordmark, sized to stay inside the safe zone for both the adaptive foreground and
  Android's monochrome themed icon
- `apps/mobile/assets/android-icon-background-dev.png` and `-nightly.png`: full-bleed variant
  artwork (blueprint grid and annotations; night sky and clouds). Production uses a solid color.

Rerun the export after changing a layer SVG.
