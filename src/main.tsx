import { createRoot } from 'react-dom/client'
import './app.css'
import { createStore } from './bridge'
import { App } from './App'
const root = createRoot(document.getElementById('root')!)
createStore()
  .then((store) => root.render(<App store={store} />))
  .catch(() => {
    root.render(
      <main className="stack fatal">
        <h1>Lecture impossible</h1>
        <p>Minute ne peut pas ouvrir vos données sur cet appareil. Rien n’a été remplacé.</p>
        <button className="primary" onClick={() => location.reload()}>
          Réessayer
        </button>
      </main>,
    )
  })
