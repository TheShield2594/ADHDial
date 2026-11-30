import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { applyOp, dayKey, normalize, seedData, type Data, type Op } from '../shared/model.ts'

export const uid = () => randomUUID().replace(/-/g, '').slice(0, 12)

/**
 * Single-user JSON file store. Small, human-readable, trivially backed up.
 * Every write goes through the shared ops, bumps `version`, and is flushed atomically.
 */
export class DB {
  data!: Data
  version = 0
  private file: string
  private saveTimer: NodeJS.Timeout | null = null

  constructor(dir: string) {
    this.file = path.join(dir, 'adhdial.json')
  }

  async load() {
    await mkdir(path.dirname(this.file), { recursive: true })
    if (existsSync(this.file)) {
      const raw = JSON.parse(await readFile(this.file, 'utf8'))
      this.data = normalize(raw.data)
      this.version = raw.version ?? 0
    } else {
      this.data = seedData(dayKey(), uid)
      await this.flush()
    }
  }

  /** Today in the user's own timezone (the browser reports it). */
  today(): string {
    return dayKey(new Date(), this.data.settings.timezone || undefined)
  }

  apply(ops: Op[]) {
    let d = this.data
    for (const op of ops) d = applyOp(d, op)
    this.data = d
    this.version++
    this.scheduleSave()
    return { version: this.version, data: this.data }
  }

  private scheduleSave() {
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      void this.flush()
    }, 250)
  }

  async flush() {
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify({ version: this.version, savedAt: new Date().toISOString(), data: this.data }, null, 1))
    await rename(tmp, this.file)
  }
}
