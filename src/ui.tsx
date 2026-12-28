import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { Client } from './types'
import { initials } from './format'
export function Avatar({ client }: { client: Client }) {
  return (
    <span aria-hidden className={'avatar ' + client.color}>
      {initials(client.name)}
    </span>
  )
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return createPortal(
    <dialog
      className="sheet"
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top) onClose()
      }}
    >
      <div className="sheet-header between">
        <h2 id={id}>{title}</h2>
        <button className="icon" aria-label="Fermer" type="button" onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      <div className="sheet-content">{children}</div>
    </dialog>,
    document.body,
  )
}
export function Confirm({
  title,
  detail,
  onClose,
  onConfirm,
}: {
  title: string
  detail: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        <p>{detail}</p>
        <div className="row">
          <button className="secondary grow" onClick={onClose}>
            Annuler
          </button>
          <button className="danger grow" onClick={onConfirm}>
            Confirmer
          </button>
        </div>
      </div>
    </Sheet>
  )
}
