import esbuild from "esbuild";
import { copy } from "esbuild-plugin-copy";

const watch = process.argv.includes("--watch");

/** @type {import("esbuild").BuildOptions} */
const options = {
  entryPoints: ["src/background.ts", "src/content.ts", "src/popup/popup.ts", "src/options/options.ts"],
  bundle: true,
  format: "iife",
  outbase: "src",
  outdir: "dist",
  logLevel: "info",
  sourcemap: watch ? "inline" : false,
  minify: !watch,
  plugins: [
    copy({
      resolveFrom: "cwd",
      assets: [
        { from: "static/**/*", to: "dist" },
      ],
    }),
  ],
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("Watching for changes...");
} else {
  await esbuild.build(options);
}
