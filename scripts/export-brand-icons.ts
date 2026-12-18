#!/usr/bin/env node
import * as NodeURL from "node:url";
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import sharp from "sharp";

import { DEVELOPMENT_PUBLIC_ICON_OVERRIDES } from "./lib/brand-assets.ts";
import { encodePngIco, WINDOWS_ICON_SIZES } from "./lib/icon-export.ts";

class IconExportError extends Schema.TaggedError<IconExportError>()("IconExportError", {
  operation: Schema.Literals(["render", "check"]),
  path: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    return this.operation === "check"
      ? `Outdated icon: ${this.path}`
      : `Failed to render icon: ${this.path}`;
  }
}

const root = new URL("../", import.meta.url);
const master = new URL("assets/pinacode/icon.png", root);
const check = process.argv.includes("--check");
Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const emit = Effect.fn("icons.emit")(function* (path: string, data: Uint8Array) {
    const target = NodeURL.fileURLToPath(new URL(path, root));
    if (!check) return yield* fs.writeFile(target, data);
    const current = yield* fs.readFile(target);
    if (!Buffer.from(current).equals(data))
      return yield* new IconExportError({ operation: "check", path });
  });

  const foreground = new URL("assets/pinacode/pinacode.icon/Assets/download.png", root);
  // Android masks the middle 72dp of a 108dp adaptive icon.
  const adaptive = yield* Effect.tryPromise({
    try: () =>
      sharp(NodeURL.fileURLToPath(foreground))
        .resize(308, 308)
        .extend({ top: 83, bottom: 41, left: 64, right: 60, background: "transparent" })
        .png()
        .toBuffer(),
    catch: (cause) =>
      new IconExportError({ operation: "render", path: foreground.pathname, cause }),
  });
  yield* emit("assets/pinacode/android/foreground.png", adaptive);

  // Match the visible iOS gradient inside the launcher mask and extend it to the layer edges.
  const background = yield* Effect.tryPromise({
    try: () =>
      sharp(
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="432" height="432">
      <linearGradient id="sky" x2="0" y2="100%">
        <stop offset="22%" stop-color="#000000"/>
        <stop offset="50%" stop-color="#102f57"/>
        <stop offset="83.33%" stop-color="#0e60b6"/>
      </linearGradient>
      <rect width="432" height="432" fill="url(#sky)"/>
    </svg>`),
      )
        .removeAlpha()
        .png()
        .toBuffer(),
    catch: (cause) =>
      new IconExportError({
        operation: "render",
        path: "assets/pinacode/android/background.png",
        cause,
      }),
  });
  yield* emit("assets/pinacode/android/background.png", background);

  const launcher = yield* Effect.tryPromise({
    try: async () => {
      const layers = await sharp(background)
        .composite([{ input: adaptive }])
        .png()
        .toBuffer();
      const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192">
        <rect width="192" height="192" rx="42" fill="white"/>
      </svg>`);
      return sharp(layers)
        .extract({ left: 72, top: 72, width: 288, height: 288 })
        .resize(192, 192)
        .composite([{ input: mask, blend: "dest-in" }])
        .png()
        .toBuffer();
    },
    catch: (cause) =>
      new IconExportError({
        operation: "render",
        path: "assets/pinacode/android/launcher.png",
        cause,
      }),
  });
  yield* emit("assets/pinacode/android/launcher.png", launcher);

  const webSizes = [16, 32, 180, 192, 512];
  const renditions = yield* Effect.forEach(
    [...new Set([...WINDOWS_ICON_SIZES, ...webSizes])],
    (size) =>
      Effect.gen(function* () {
        const contents = yield* Effect.tryPromise({
          try: () => sharp(NodeURL.fileURLToPath(master)).resize(size, size).png().toBuffer(),
          catch: (cause) =>
            new IconExportError({ operation: "render", path: master.pathname, cause }),
        });
        if (webSizes.includes(size)) yield* emit("assets/pinacode/icon-" + size + ".png", contents);
        return { size, contents };
      }),
    { concurrency: "unbounded" },
  );
  yield* emit(
    "assets/pinacode/icon.ico",
    encodePngIco(renditions.filter(({ size }) => size <= 256 && size !== 180 && size !== 192)),
  );
  for (const { sourceRelativePath, targetRelativePath } of DEVELOPMENT_PUBLIC_ICON_OVERRIDES) {
    yield* emit(
      targetRelativePath,
      yield* fs.readFile(NodeURL.fileURLToPath(new URL(sourceRelativePath, root))),
    );
  }
}).pipe(Effect.provide(NodeFileSystem.layer), NodeRuntime.runMain);
