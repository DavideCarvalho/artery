// The words of `messages/`, which the server puts in every page's props: see front.blood.
export type Values = Record<string, string | number>

// translate(.., 'pages.notes.count', { count: 2 }). With a `count`, the plural form of it.
export function translate(locale: string, words: Record<string, string>, key: string, values: Values = {}): string {
  let text: string | undefined = words[key]
  if (typeof values.count === 'number') {
    const form = values.count === 0 && `${key}#zero` in words ? 'zero' : new Intl.PluralRules(locale).select(values.count)
    text = words[`${key}#${form}`] ?? words[`${key}#other`] ?? text
  }
  if (text === undefined && import.meta.env.DEV) console.warn(`i18n: no message \`${key}\``)
  return (text ?? key).replace(/\{\{|\}\}|\{(\w+)\}/g, (found, name) => {
    if (!name) return found[0]
    const value = values[name]
    if (value === undefined) return found
    return typeof value === 'number' ? value.toLocaleString(locale) : value
  })
}

export const languages = [
  { locale: 'en', name: 'English' },
  { locale: 'pt-BR', name: 'Português' },
]
