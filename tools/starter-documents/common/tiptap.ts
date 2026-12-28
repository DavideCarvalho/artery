// Written by `artery make:documents`: the editor of a document, which the page puts in an element.
// It is loaded in the browser alone. Tiptap has more to add: https://tiptap.dev/docs/editor/extensions
import { HocuspocusProvider } from '@hocuspocus/provider'
import { Editor } from '@tiptap/core'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import StarterKit from '@tiptap/starter-kit'
import type { EditorState, OpenEditor, Person } from './documents'

// Dark enough for white letters.
const COLORS = ['#b3001b', '#8a4b00', '#4d6b00', '#00705a', '#00629b', '#5046c8', '#8b2fb0', '#a8005f']

/** The same person has the same color for everybody. */
function colorOf(name: string) {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) >>> 0
  return COLORS[sum % COLORS.length]
}

export function openEditor(element: HTMLElement, room: string, name: string, label: string, write: boolean, changed: (state: EditorState) => void): OpenEditor {
  const me = { name, color: colorOf(name) }
  const state: EditorState = { status: 'connecting', people: [], active: [], write }
  // The cookie of who is signed in goes with the socket, so there is no token.
  const provider = new HocuspocusProvider({
    url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/documents/live`,
    name: room,
  })
  const editor = new Editor({
    element,
    editable: write,
    extensions: [
      // Collaboration brings its own undo, which leaves alone what others wrote.
      StarterKit.configure({ undoRedo: false, link: { openOnClick: false } }),
      Collaboration.configure({ document: provider.document }),
      CollaborationCaret.configure({ provider, user: me }),
    ],
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label } },
    onTransaction: ({ editor }) => {
      const active = ['bold', 'italic', 'bulletList', 'orderedList', 'blockquote'].filter((kind) => editor.isActive(kind))
      if (editor.isActive('heading', { level: 2 })) active.push('heading')
      if (active.join() !== state.active.join()) tell({ active })
    },
  })

  function tell(news: Partial<EditorState>) {
    Object.assign(state, news)
    if (editor.isEditable !== state.write) editor.setEditable(state.write)
    changed({ ...state })
  }

  function look() {
    if (state.status === 'refused') return
    const connected = provider.configuration.websocketProvider.status === 'connected' && provider.isSynced
    tell({ status: !connected ? 'connecting' : provider.hasUnsyncedChanges ? 'saving' : 'saved' })
  }

  provider.on('authenticated', ({ scope }: { scope: string }) => tell({ write: scope === 'read-write' }))
  provider.on('authenticationFailed', () => tell({ status: 'refused', write: false }))
  for (const event of ['status', 'synced', 'unsyncedChanges']) provider.on(event, look)
  provider.on('awarenessChange', ({ states }: { states: { user?: Person }[] }) => {
    const people = new Map<string, Person>()
    for (const { user } of states) if (user?.name) people.set(user.name, user)
    tell({ people: [...people.values()] })
  })

  return {
    press(kind) {
      const chain = editor.chain().focus()
      const pressed = {
        bold: () => chain.toggleBold(),
        italic: () => chain.toggleItalic(),
        heading: () => chain.toggleHeading({ level: 2 }),
        bulletList: () => chain.toggleBulletList(),
        orderedList: () => chain.toggleOrderedList(),
        blockquote: () => chain.toggleBlockquote(),
        undo: () => chain.undo(),
        redo: () => chain.redo(),
      }
      pressed[kind]().run()
    },
    close() {
      editor.destroy()
      provider.destroy()
    },
  }
}
