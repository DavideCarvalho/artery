import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { BUTTONS, type EditorState, type OpenEditor } from './documents'

export default function Editor({ room, name, write }: { room: string; name: string; write: boolean }) {
  const t = useT()
  const place = useRef<HTMLDivElement>(null)
  const editor = useRef<OpenEditor | undefined>(undefined)
  const [state, setState] = useState<EditorState>({ status: 'connecting', people: [], active: [], write })

  useEffect(() => {
    let left = false
    import('./tiptap').then(({ openEditor }) => {
      // The reader may have gone to another page meanwhile.
      if (!left) editor.current = openEditor(place.current!, room, name, t('pages.documents.text'), write, setState)
    })
    return () => {
      left = true
      editor.current?.close()
      editor.current = undefined
    }
  }, [room])

  return (
    <>
      <div className="document-bar">
        <span aria-live="polite">{t(`pages.documents.status.${state.status}`)}</span>
        <ul className="people" aria-label={t('pages.documents.people')}>
          {state.people.map((one) => <li key={one.name} style={{ backgroundColor: one.color }}>{one.name}</li>)}
        </ul>
      </div>
      {!state.write && state.status !== 'refused' ? <p>{t('pages.documents.read_only')}</p> : null}
      <div className="editor">
        {state.write ? (
          <div role="toolbar" aria-label={t('pages.documents.tools')}>
            {BUTTONS.map((one) => (
              <button key={one.kind} type="button" title={t(`pages.documents.press.${one.word}`)} aria-label={t(`pages.documents.press.${one.word}`)} aria-pressed={state.active.includes(one.kind)} onClick={() => editor.current?.press(one.kind)}>{one.sign}</button>
            ))}
          </div>
        ) : null}
        <div ref={place} className="written" />
      </div>
    </>
  )
}
