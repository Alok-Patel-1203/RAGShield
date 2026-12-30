const fs = require("fs");
const path = require("path");

const root = path.resolve("frontend/src");
const exts = [".js", ".jsx"];

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (exts.some((e) => p.endsWith(e))) out.push(p);
  }
  return out;
}

const files = walk(root);
let broken = 0;
let checked = 0;

for (const f of files) {
  const text = fs.readFileSync(f, "utf8");
  const dir = path.dirname(f);
  const re = /from\s+['"](\.\.?\/[^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text))) {
    checked++;
    const base = path.resolve(dir, m[1]);
    const exists =
      fs.existsSync(base) ||
      fs.existsSync(base + ".js") ||
      fs.existsSync(base + ".jsx");
    if (!exists) {
      broken++;
      console.log(`BROKEN: ${f} -> ${m[1]}`);
    }
  }
}

console.log(`\nChecked ${checked} relative imports; ${broken} broken.`);
