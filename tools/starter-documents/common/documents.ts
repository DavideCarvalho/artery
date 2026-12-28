// Written by `artery make:documents`: what the pages of documents share.
export type Press = 'bold' | 'italic' | 'heading' | 'bulletList' | 'orderedList' | 'blockquote' | 'undo' | 'redo'

export interface Person { name: string; color: string }

export interface EditorState {
  /** `saved` once the server has kept all that was written here. */
  status: 'connecting' | 'saving' | 'saved' | 'refused'
  people: Person[]
  /** What the text at the cursor is. */
  active: string[]
  write: boolean
}

export interface OpenEditor {
  press(kind: Press): void
  close(): void
}

/** The buttons over the text: what each does, what it shows, and its words under `pages.documents.press`. */
export const BUTTONS: { kind: Press; sign: string; word: string }[] = [
  { kind: 'bold', sign: 'B', word: 'bold' },
  { kind: 'italic', sign: 'I', word: 'italic' },
  { kind: 'heading', sign: 'H', word: 'heading' },
  { kind: 'bulletList', sign: '•', word: 'bullets' },
  { kind: 'orderedList', sign: '1.', word: 'numbers' },
  { kind: 'blockquote', sign: '”', word: 'quote' },
  { kind: 'undo', sign: '↶', word: 'undo' },
  { kind: 'redo', sign: '↷', word: 'redo' },
]

export interface Version { id: number; at_ms: number; title: string; author: string; bytes: number }

/** A JSON request to the app: the editor stays open meanwhile. */
export async function send<T>(path: string, body?: unknown): Promise<T> {
  const answer = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const said = await answer.json().catch(() => ({}))
  if (!answer.ok) throw new Error(said.errors?.[0]?.message ?? said.message ?? answer.statusText)
  return said as T
}
