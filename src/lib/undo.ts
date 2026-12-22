import { useStore, type Status, type Task } from '../store'
import { toast } from './toast'
import { celebrate } from './sound'
import { prettyDay } from './util'

/**
 * Every "throw it away" or "done" action goes through here: it happens straight away, and a
 * toast offers Undo for a few seconds. No confirm boxes, no lost work from an impulsive tap.
 */

const s = () => useStore.getState()
const short = (t: string) => (t.length > 40 ? `${t.slice(0, 38)}…` : t) || 'Untitled'

export function letGoTask(id: string, verb = 'Let go of') {
  const task = s().tasks.find((t) => t.id === id)
  if (!task) return
  s().deleteTask(id)
  toast(`${verb} “${short(task.title)}”`, () => s().restoreTask(task))
}

/** Tick it off. Repeating tasks say when they'll be back. */
export function completeTask(id: string, opts: { big?: boolean; patch?: Partial<Task>; from?: Element } = {}) {
  const before = s().tasks.find((t) => t.id === id)
  if (!before || before.status === 'done') return
  const nextId = s().completeTask(id)
  if (opts.patch) s().updateTask(id, opts.patch)
  celebrate(opts.big ?? before.big, opts.from)
  const next = nextId ? s().tasks.find((t) => t.id === nextId) : undefined
  const when = next ? next.plannedFor ?? next.due : null
  const back = when && ({ Today: 'today', Tomorrow: 'tomorrow' }[prettyDay(when)] ?? `on ${prettyDay(when)}`)
  // Reopening takes back the next copy only if it's untouched, and keeps any steps added since.
  toast(back ? `Done: “${short(before.title)}”. It’s back ${back}.` : `Done: “${short(before.title)}”`, () =>
    s().reopenTask(id, { status: before.status, steps: Object.fromEntries(before.steps.map((x) => [x.id, x.done])), leftOff: before.leftOff }),
  )
}

/**
 * Move a task to any status from a menu or a board. "Done" goes through completion (Undo toast,
 * next copy of a repeating task); leaving "Done" goes through reopening (takes that copy back).
 */
export function setTaskStatus(id: string, status: Status) {
  const t = s().tasks.find((x) => x.id === id)
  if (!t || t.status === status) return
  if (status === 'done') return completeTask(id)
  if (t.status === 'done') return s().reopenTask(id, { status })
  s().updateTask(id, { status })
}

/** Park it in Someday, no date. Undo puts its plan back. */
export function parkSomeday(id: string) {
  const t = s().tasks.find((x) => x.id === id)
  if (!t || t.status === 'done') return
  const before = { status: t.status, plannedFor: t.plannedFor, big: t.big }
  s().carryForward(id) // a missed plan day is counted before the plan is cleared
  s().updateTask(id, { status: 'someday', plannedFor: null, big: false })
  toast(`Parked “${short(t.title)}” in Someday`, () => s().updateTask(id, before))
}

export function deleteNote(id: string) {
  const note = s().notes.find((n) => n.id === id)
  if (!note) return
  s().deleteNote(id)
  toast(`Let go of “${short(note.title)}”`, () => s().restoreNote(note))
}

export function deleteProject(id: string) {
  const project = s().projects.find((p) => p.id === id)
  if (!project) return
  s().deleteProject(id)
  // Undo brings back the let-go copy, which has any edits another device made before this delete arrived.
  toast(`Let go of “${short(project.name)}”. Its tasks stay.`, () => s().undeleteProject(id))
}

/** Brain-dump item → note. Undo turns it back into the task it was. */
export function taskToNote(id: string) {
  const task = s().tasks.find((t) => t.id === id)
  if (!task) return
  const noteId = s().addNote({ title: task.title, body: task.notes })
  s().deleteTask(id, true) // it lives on as the note, so nothing goes to Recently let go
  toast(`Moved “${short(task.title)}” to Notes`, () => {
    // An edited note is kept, so undoing never throws away something written since.
    const note = s().notes.find((n) => n.id === noteId)
    if (note && note.title === task.title && note.body === task.notes) s().deleteNote(noteId, true)
    s().restoreTask(task)
  })
}
