import { editorHasTextFocus } from '../editor/editorController'
import { fileActions } from './fileActions'

// File shortcuts, architecture §7, spike (a) FAIL branch: Monaco owns Ctrl+O/S/Shift+S/W while it has text
// focus (editor.addCommand in editorController.attachMonaco). This window listener covers every other focus
// target and stands down whenever Monaco has text focus, so each key event has exactly one owner.

type Action = () => Promise<unknown>

function actionFor(e: KeyboardEvent): Action | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null
  const key = e.code ? e.code : `Key${e.key.toUpperCase()}`
  switch (key) {
    case 'KeyS':
      return e.shiftKey ? fileActions.saveAs : fileActions.save
    case 'KeyO':
      return e.shiftKey ? null : fileActions.open
    case 'KeyW':
      return e.shiftKey ? null : fileActions.close
    default:
      return null
  }
}

export function onWindowKeyDown(e: KeyboardEvent): void {
  if (editorHasTextFocus()) return
  const action = actionFor(e)
  if (!action) return
  e.preventDefault()
  if (e.repeat) return
  void action()
}

/** Installs the window keydown listener; returns the remover. */
export function installWindowShortcuts(): () => void {
  window.addEventListener('keydown', onWindowKeyDown)
  return () => window.removeEventListener('keydown', onWindowKeyDown)
}
