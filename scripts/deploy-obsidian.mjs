import fs from "fs";
import path from "path";

const root = process.cwd();
const target =
  process.env.CAREER_DRILL_OB_PLUGIN_DIR ||
  "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\.obsidian\\plugins\\career-drill";
const artifacts = ["manifest.json", "main.js", "styles.css", "drill-schema.json"];

for (const name of artifacts) {
  const src = path.join(root, name);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing build artifact: ${src}`);
  }
}

fs.mkdirSync(target, { recursive: true });
for (const name of artifacts) {
  const src = path.join(root, name);
  const dst = path.join(target, name);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);
  console.log(`[deploy] ${name} -> ${dst} (${stat.size} bytes)`);
}
console.log("[deploy] Career Drill plugin hot-deploy completed.");
