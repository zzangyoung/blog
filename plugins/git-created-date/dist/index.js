// src/index.ts
import { execFileSync } from "child_process";
import path from "path";
function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
}
function getGitDates(absoluteFilePath) {
  try {
    const dir = path.dirname(absoluteFilePath);
    const name = path.basename(absoluteFilePath);
    const commits = git(dir, ["log", "--format=%H %ct", "--", name]).split("\n").map((line) => line.trim()).filter((line) => line.length > 0).map((line) => {
      const [hash, ts] = line.split(" ");
      return { hash, seconds: parseInt(ts, 10) };
    }).filter((c) => !Number.isNaN(c.seconds));
    if (commits.length === 0) return void 0;
    const newest = commits[0];
    let created = commits[commits.length - 1];
    for (let i = commits.length - 1; i >= 0; i--) {
      try {
        const size = parseInt(git(dir, ["cat-file", "-s", `${commits[i].hash}:./${name}`]).trim(), 10);
        if (size > 0) {
          created = commits[i];
          break;
        }
      } catch {
      }
    }
    return {
      created: new Date(created.seconds * 1e3),
      modified: new Date(newest.seconds * 1e3)
    };
  } catch {
    return void 0;
  }
}
var GitCreatedDate = () => {
  return {
    name: "GitCreatedDate",
    markdownPlugins(_ctx) {
      return [
        () => {
          return async (_tree, file) => {
            const data = file.data;
            if (!data || !data.dates) return;
            const fp = data.filePath;
            if (!fp) return;
            const absoluteFilePath = path.resolve(process.cwd(), fp);
            const dates = getGitDates(absoluteFilePath);
            if (!dates) return;
            const fm = data.frontmatter || {};
            if (!fm.created) data.dates.created = dates.created;
            if (!fm.modified && !fm.updated && !fm["last-modified"]) data.dates.modified = dates.modified;
          };
        }
      ];
    }
  };
};
export {
  GitCreatedDate
};
