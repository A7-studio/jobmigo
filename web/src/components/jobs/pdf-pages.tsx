import { useEffect, useRef, useState } from 'react'

/**
 * Draw every page of a PDF, so a preview looks the same in every browser, phones
 * included, where a PDF in a frame often shows nothing. pdf.js is loaded only when
 * a preview is first asked for.
 */
export function PdfPages({ blob, label }: { blob: Blob; label: string }) {
  const holder = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'drawing' | 'done' | 'failed'>('drawing')
  const [pages, setPages] = useState(0)

  useEffect(() => {
    const run = { cancelled: false }
    // Read through a function: the run can be cancelled while a page is drawn.
    const stopped = () => run.cancelled
    const box = holder.current
    if (!box) return
    setState('drawing')
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        const data = new Uint8Array(await blob.arrayBuffer())
        const task = pdfjs.getDocument({ data })
        const doc = await task.promise
        if (stopped()) return
        box.replaceChildren()
        setPages(doc.numPages)
        const ratio = window.devicePixelRatio || 1
        const width = box.clientWidth || 600
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          if (stopped()) return
          const plain = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({
            scale: (width / plain.width) * ratio,
          })
          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = '100%'
          canvas.setAttribute('aria-hidden', 'true')
          canvas.className = 'block rounded-sm bg-white shadow-sm'
          box.appendChild(canvas)
          await page.render({ canvas, viewport }).promise
        }
        await task.destroy()
        if (!stopped()) setState('done')
      } catch {
        if (!stopped()) setState('failed')
      }
    })()
    return () => {
      run.cancelled = true
    }
  }, [blob])

  return (
    <div className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={
          pages ? `${label}, ${pages} ${pages === 1 ? 'page' : 'pages'}` : label
        }
        className="max-h-[75vh] overflow-y-auto rounded-md border border-border bg-surface-sunken p-3"
      >
        <div
          ref={holder}
          className="mx-auto flex max-w-[720px] flex-col gap-3"
        />
        {state === 'drawing' ? (
          <p className="py-8 text-center text-sm text-muted">
            Drawing the pages…
          </p>
        ) : null}
        {state === 'failed' ? (
          <p className="py-8 text-center text-sm text-muted">
            The preview could not be drawn here. Open it in a new tab to see it.
          </p>
        ) : null}
      </div>
      {pages ? (
        <p className="text-xs text-muted">
          {pages} {pages === 1 ? 'page' : 'pages'}
        </p>
      ) : null}
    </div>
  )
}
