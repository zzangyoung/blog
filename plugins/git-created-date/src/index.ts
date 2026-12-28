import { QuartzTransformerPlugin } from "@quartz-community/types"
import { execFileSync } from "child_process"
import path from "path"

/**
 * Sets data.dates.created / data.dates.modified from git history.
 *
 * On CI the repo is freshly checked out, so filesystem timestamps are always
 * "now". This plugin runs after created-modified-date (order 10) and uses:
 *  - created: the date of the earliest commit in which the file was NOT empty
 *    (Obsidian often commits an empty new note first; that empty commit must
 *    not count as the creation date).
 *  - modified: the date of the latest commit touching the file.
 *
 * Deliberately NOT using `git log --follow`: rename detection matches empty
 * files to other empty files (e.g. the repo's .gitkeep), which made new notes
 * inherit the repository's first-commit date.
 *
 * Explicit frontmatter values always win. Needs enough git history in the
 * checkout (a depth-1 shallow clone only sees "now").
 */
function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
}

function getGitDates(absoluteFilePath: string): { created: Date; modified: Date } | undefined {
  try {
    const dir = path.dirname(absoluteFilePath)
    const name = path.basename(absoluteFilePath)
    const commits = git(dir, ["log", "--format=%H %ct", "--", name])
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => {
        const [hash, ts] = line.split(" ")
        return { hash, seconds: parseInt(ts, 10) }
      })
      .filter((c) => !Number.isNaN(c.seconds))
    if (commits.length === 0) return undefined

    // git log lists newest-first.
    const newest = commits[0]
    let created = commits[commits.length - 1]
    for (let i = commits.length - 1; i >= 0; i--) {
      try {
        const size = parseInt(git(dir, ["cat-file", "-s", `${commits[i].hash}:./${name}`]).trim(), 10)
        if (size > 0) {
          created = commits[i]
          break
        }
      } catch {
        // file absent in that commit (e.g. deleted); keep looking
      }
    }
    return {
      created: new Date(created.seconds * 1000),
      modified: new Date(newest.seconds * 1000),
    }
  } catch {
    return undefined
  }
}

export const GitCreatedDate: QuartzTransformerPlugin = () => {
  return {
    name: "GitCreatedDate",
    markdownPlugins(_ctx) {
      return [
        () => {
          return async (_tree: unknown, file: { data: Record<string, any> }) => {
            const data = file.data
            if (!data || !data.dates) return
            const fp: string | undefined = data.filePath
            if (!fp) return

            const absoluteFilePath = path.resolve(process.cwd(), fp)
            const dates = getGitDates(absoluteFilePath)
            if (!dates) return

            const fm = data.frontmatter || {}
            if (!fm.created) data.dates.created = dates.created
            if (!fm.modified && !fm.updated && !fm["last-modified"]) data.dates.modified = dates.modified
          }
        },
      ]
    },
  }
}
