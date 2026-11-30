// Skopíruje herný engine do Supabase Edge Function (Deno nevie importovať mimo priečinka funkcie).
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
const src = "packages/engine/src";
const dst = "supabase/functions/game/engine";
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
for (const f of readdirSync(src)) if (f.endsWith(".ts")) cpSync(`${src}/${f}`, `${dst}/${f}`);
console.log(`Engine skopírovaný do ${dst}`);
