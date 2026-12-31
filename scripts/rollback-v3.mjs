import fs from "fs";
import path from "path";

const backupDir =
  process.env.CAREER_DRILL_BACKUP_DIR ||
  "D:\\99_ToDelete_Pending\\2027-01-01\\OB_Backups\\career_drill_v3_0_0";
const target =
  process.env.CAREER_DRILL_OB_PLUGIN_DIR ||
  "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\.obsidian\\plugins\\career-drill";
const artifacts = ["manifest.json", "main.js", "styles.css", "drill-schema.json"];

if (!fs.existsSync(backupDir)) {
  throw new Error(`Backup directory not found: ${backupDir}`);
}

fs.mkdirSync(target, { recursive: true });
for (const name of artifacts) {
  const src = path.join(backupDir, name);
  if (!fs.existsSync(src)) {
    throw new Error(`Backup artifact missing: ${src}`);
  }
  const dst = path.join(target, name);
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);
  console.log(`[rollback:v3] restored ${name} -> ${dst} (${stat.size} bytes)`);
}
console.log("[rollback:v3] Restored live Obsidian plugin to v3.0.0 baseline.");
