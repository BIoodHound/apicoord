import { useEffect } from 'react'
import { SplitPane } from './components/SplitPane'
import { StatusBar } from './components/StatusBar'
import { EditorPane } from './features/editor/EditorPane'
import { editorBinding } from './features/editor/editorController'
import { bindEditor } from './features/file/fileActions'
import { PreviewPane } from './features/preview/PreviewPane'

export function App() {
  useEffect(() => {
    bindEditor(editorBinding)
    return () => bindEditor(null)
  }, [])
  return (
    <div className="app">
      <h1 className="visually-hidden">APICoord</h1>
      <main className="app-main">
        <SplitPane
          left={<EditorPane />}
          right={<PreviewPane />}
        />
      </main>
      <StatusBar />
    </div>
  )
}
