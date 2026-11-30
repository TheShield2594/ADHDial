import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { addDays, dayKey, uid } from './lib/util'

export type Energy = 'low' | 'medium' | 'high'
/** inbox = unsorted brain dump; next = ready; doing = in progress; done; someday = parked idea */
export type Status = 'inbox' | 'next' | 'doing' | 'done' | 'someday'

export interface Step {
  id: string
  text: string
  done: boolean
}

export interface Task {
  id: string
  title: string
  notes: string
  status: Status
  projectId: string | null
  energy: Energy | null
  estimate: number | null // minutes
  spent: number // minutes, logged via Focus sessions
  steps: Step[]
  /** Day the task is planned for (YYYY-MM-DD) */
  plannedFor: string | null
  /** One of the day's "Big 3" */
  big: boolean
  due: string | null
  /** "Where I left off" breadcrumb so resuming is cheap */
  leftOff: string
  rolledOver: number
  createdAt: number
  doneAt: number | null
}

export interface Project {
  id: string
  name: string
  emoji: string
  color: string
  why: string
  archived: boolean
  createdAt: number
}

export interface Note {
  id: string
  title: string
  body: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface CheckIn {
  energy: Energy
  mood: 1 | 2 | 3 | 4 | 5
  intention: string
}

export interface FocusLog {
  id: string
  taskId: string | null
  minutes: number
  at: number
}

export interface Settings {
  theme: 'auto' | 'light' | 'dark'
  calm: boolean
  focusMinutes: number
  breakMinutes: number
  sound: boolean
  bigLimit: number
  wipLimit: number
  name: string
}

export type Draft = Partial<Omit<Task, 'id' | 'createdAt'>> & { title: string }

interface State {
  tasks: Task[]
  projects: Project[]
  notes: Note[]
  checkIns: Record<string, CheckIn>
  focusLog: FocusLog[]
  shutdowns: Record<string, string>
  settings: Settings
  onboarded: boolean

  addTask: (d: Draft) => string
  updateTask: (id: string, patch: Partial<Task>) => void
  deleteTask: (id: string) => void
  completeTask: (id: string) => void
  reopenTask: (id: string) => void
  toggleStep: (taskId: string, stepId: string) => void
  addStep: (taskId: string, text: string) => void
  removeStep: (taskId: string, stepId: string) => void
  planForToday: (id: string, big?: boolean) => void
  unplan: (id: string) => void
  rollOver: (id: string) => void

  addProject: (p: Partial<Project> & { name: string }) => string
  updateProject: (id: string, patch: Partial<Project>) => void
  deleteProject: (id: string) => void

  addNote: (n?: Partial<Note>) => string
  updateNote: (id: string, patch: Partial<Note>) => void
  deleteNote: (id: string) => void

  checkIn: (c: CheckIn) => void
  logFocus: (taskId: string | null, minutes: number) => void
  saveShutdown: (text: string) => void
  updateSettings: (s: Partial<Settings>) => void
  finishOnboarding: (name: string) => void
  importAll: (data: unknown) => boolean
}

const PALETTE = ['#FF6B4A', '#7C6CF2', '#2BB673', '#F2A93B', '#3BA7F2', '#E85BA8']

function seed(): Pick<State, 'tasks' | 'projects' | 'notes'> {
  const now = Date.now()
  const today = dayKey()
  const home: Project = { id: uid(), name: 'Home base', emoji: '🏡', color: PALETTE[2], why: 'A calm house = a calmer head.', archived: false, createdAt: now }
  const work: Project = { id: uid(), name: 'Work', emoji: '💼', color: PALETTE[1], why: 'Show up, do good work, log off on time.', archived: false, createdAt: now }
  const t = (title: string, extra: Partial<Task> = {}): Task => ({
    id: uid(), title, notes: '', status: 'next', projectId: null, energy: null, estimate: null, spent: 0, steps: [],
    plannedFor: null, big: false, due: null, leftOff: '', rolledOver: 0, createdAt: now, doneAt: null, ...extra,
  })
  return {
    projects: [home, work],
    tasks: [
      t('Take a tour of ADHDial', {
        plannedFor: today, big: true, energy: 'low', estimate: 5,
        steps: [
          { id: uid(), text: 'Tap a task to open it', done: false },
          { id: uid(), text: 'Press ⌘K / Ctrl+K to brain-dump anything', done: false },
          { id: uid(), text: 'Hit ▶ Focus on a task to start a timer', done: false },
        ],
      }),
      t('Reply to the email that’s been sitting there', { projectId: work.id, energy: 'medium', estimate: 10, plannedFor: today }),
      t('Prep slides for Thursday', { projectId: work.id, energy: 'high', estimate: 45, steps: [{ id: uid(), text: 'Open last month’s deck', done: false }] }),
      t('Laundry: just start one load', { projectId: home.id, energy: 'low', estimate: 5 }),
      t('Book dentist appointment', { status: 'inbox', energy: 'low', estimate: 5 }),
      t('Learn watercolor?', { status: 'someday', projectId: home.id }),
    ],
    notes: [
      {
        id: uid(), title: 'How my brain works best', pinned: true, createdAt: now, updatedAt: now,
        body: 'A living note about me. #me\n\n- Best focus time: \n- Things that help me start: \n- Things that drain me: \n\nLink to other notes like [[Ideas parking lot]].',
      },
      { id: uid(), title: 'Ideas parking lot', pinned: false, createdAt: now, updatedAt: now, body: 'Ideas go here so they stop buzzing around. #ideas\n' },
    ],
  }
}

const defaultSettings: Settings = {
  theme: 'auto', calm: false, focusMinutes: 20, breakMinutes: 5, sound: true, bigLimit: 3, wipLimit: 3, name: '',
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...seed(),
      checkIns: {},
      focusLog: [],
      shutdowns: {},
      settings: defaultSettings,
      onboarded: false,

      addTask: (d) => {
        const id = uid()
        const task: Task = {
          id, notes: '', status: 'inbox', projectId: null, energy: null, estimate: null, spent: 0, steps: [],
          plannedFor: null, big: false, due: null, leftOff: '', rolledOver: 0, createdAt: Date.now(), doneAt: null, ...d,
        }
        set((s) => ({ tasks: [task, ...s.tasks] }))
        return id
      },
      updateTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      completeTask: (id) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === id ? { ...t, status: 'done', doneAt: Date.now(), steps: t.steps.map((st) => ({ ...st, done: true })) } : t,
          ),
        })),
      reopenTask: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, status: 'next', doneAt: null } : t)) })),
      toggleStep: (taskId, stepId) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === taskId ? { ...t, steps: t.steps.map((st) => (st.id === stepId ? { ...st, done: !st.done } : st)) } : t,
          ),
        })),
      addStep: (taskId, text) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, steps: [...t.steps, { id: uid(), text, done: false }] } : t)),
        })),
      removeStep: (taskId, stepId) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, steps: t.steps.filter((st) => st.id !== stepId) } : t)) })),
      planForToday: (id, big = false) => {
        const today = dayKey()
        const { tasks, settings } = get()
        const bigCount = tasks.filter((t) => t.plannedFor === today && t.big && t.status !== 'done').length
        const asBig = big && bigCount < settings.bigLimit
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === id ? { ...t, plannedFor: today, big: asBig, status: t.status === 'inbox' || t.status === 'someday' ? 'next' : t.status } : t,
          ),
        }))
      },
      unplan: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, plannedFor: null, big: false } : t)) })),
      rollOver: (id) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === id ? { ...t, plannedFor: addDays(dayKey(), 1), big: false, rolledOver: t.rolledOver + 1 } : t,
          ),
        })),

      addProject: (p) => {
        const id = uid()
        const n = get().projects.length
        set((s) => ({
          projects: [...s.projects, { id, emoji: '✨', color: PALETTE[n % PALETTE.length], why: '', archived: false, createdAt: Date.now(), ...p }],
        }))
        return id
      },
      updateProject: (id, patch) => set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      deleteProject: (id) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          tasks: s.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)),
        })),

      addNote: (n = {}) => {
        const id = uid()
        const now = Date.now()
        set((s) => ({ notes: [{ id, title: '', body: '', pinned: false, createdAt: now, updatedAt: now, ...n }, ...s.notes] }))
        return id
      },
      updateNote: (id, patch) =>
        set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)) })),
      deleteNote: (id) => set((s) => ({ notes: s.notes.filter((n) => n.id !== id) })),

      checkIn: (c) => set((s) => ({ checkIns: { ...s.checkIns, [dayKey()]: c } })),
      logFocus: (taskId, minutes) =>
        set((s) => ({
          focusLog: [...s.focusLog, { id: uid(), taskId, minutes, at: Date.now() }],
          tasks: taskId ? s.tasks.map((t) => (t.id === taskId ? { ...t, spent: t.spent + minutes } : t)) : s.tasks,
        })),
      saveShutdown: (text) => set((s) => ({ shutdowns: { ...s.shutdowns, [dayKey()]: text } })),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      finishOnboarding: (name) => set((s) => ({ onboarded: true, settings: { ...s.settings, name } })),
      importAll: (data) => {
        if (!data || typeof data !== 'object') return false
        const d = data as Partial<State>
        if (!Array.isArray(d.tasks) || !Array.isArray(d.projects) || !Array.isArray(d.notes)) return false
        set({
          tasks: d.tasks, projects: d.projects, notes: d.notes,
          checkIns: d.checkIns ?? {}, focusLog: d.focusLog ?? [], shutdowns: d.shutdowns ?? {},
          settings: { ...defaultSettings, ...(d.settings ?? {}) }, onboarded: true,
        })
        return true
      },
    }),
    { name: 'adhdial-v1', version: 1 },
  ),
)

export const exportState = () => {
  const { tasks, projects, notes, checkIns, focusLog, shutdowns, settings } = useStore.getState()
  return { app: 'ADHDial', version: 1, exportedAt: new Date().toISOString(), tasks, projects, notes, checkIns, focusLog, shutdowns, settings }
}
