'use client'

import { useState } from 'react'
import { useBook } from './book-context'
import { ImportDialog } from './import-dialog'
import { Outline } from './outline'
import { PagesView } from './pages-view'
import { Shell } from './shell'
import { SidePane } from './side-pane'

export function Workspace() {
  const [importing, setImporting] = useState(false)
  const { part } = useBook()
  return (
    <>
      <Shell title={part.title} outline={<Outline onImport={() => setImporting(true)} />} main={<PagesView />} side={<SidePane />} />
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  )
}
