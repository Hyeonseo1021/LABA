import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import Icon from './Icons'
import type { ArchiveItem } from './data'

async function documentText(blob: Blob) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter: (part) => part.name === 'word/document.xml' && part.originalSize <= 8 * 1024 * 1024,
  })
  const xml = strFromU8(files['word/document.xml'])
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error()
  const text = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join('')
  ).join('\n')
  if (!text.trim()) throw Error()
  return text
}

export function ArchivePreview({ file, download }: { file: ArchiveItem; download: (i: ArchiveItem) => Promise<Blob> }) {
  const [page, go] = useState(1)
  const [zoom, scale] = useState(100)
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [retry, setRetry] = useState(0)
  const [error, fail] = useState('')
  const panel = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const nas = file.source === 'nas'
  const image = /^image\/(png|jpeg|webp|gif)$/.test(file.mimeType ?? '')
  const docx = file.fileName?.toLowerCase().endsWith('.docx')
  const supported = image || docx || file.mimeType === 'application/pdf'
  useEffect(() => {
    if (file.source !== 'upload' || !supported) return
    let active = true
    let src = ''
    let dispose: (() => void) | undefined
    fail('')
    setText('')
    setUrl('')
    setPdf(undefined)
    async function load() {
      const blob = await download(file)
      if (!active) return
      if (image) {
        src = URL.createObjectURL(blob)
        setUrl(src)
      } else if (docx) {
        const result = await documentText(blob)
        if (active) setText(result)
      } else {
        const [lib, worker] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ])
        const data = await blob.arrayBuffer()
        if (!active) return
        lib.GlobalWorkerOptions.workerSrc = worker.default
        const task = lib.getDocument({ data })
        dispose = () => {
          void task.destroy()
        }
        const result = await task.promise
        if (active) setPdf(result)
      }
    }
    void load().catch(() => {
      if (active) fail('미리보기를 불러오지 못했습니다. 파일과 열람 권한을 확인하세요.')
    })
    return () => {
      active = false
      dispose?.()
      if (src) URL.revokeObjectURL(src)
    }
  }, [file.id, file.version, download, retry])
  useEffect(() => {
    if (!pdf) return
    let active = true
    let stop: (() => void) | undefined
    void pdf
      .getPage(page)
      .then((p) => {
        const target = canvas.current
        if (!active || !target) return
        const base = p.getViewport({ scale: 1 })
        const viewport = p.getViewport({ scale: Math.min(2, 3200 / Math.max(base.width, base.height)) })
        target.width = viewport.width
        target.height = viewport.height
        const render = p.render({ canvas: target, viewport })
        stop = () => render.cancel()
        return render.promise
      })
      .catch(() => {
        if (active) fail('페이지를 표시할 수 없습니다.')
      })
    return () => {
      active = false
      stop?.()
    }
  }, [pdf, page])
  const total = pdf?.numPages ?? 1
  return (
    <section className="preview-panel card" ref={panel}>
      <div className="preview-toolbar">
        <span>{nas ? 'NAS 자료 안내' : docx ? 'DOCX 텍스트' : '문서 미리보기'}</span>
        {pdf && (
          <div>
            <button disabled={page <= 1} onClick={() => go(page - 1)} aria-label="이전 페이지">
              ‹
            </button>
            {page} / {total}
            <button disabled={page >= total} onClick={() => go(page + 1)} aria-label="다음 페이지">
              ›
            </button>
          </div>
        )}
        {(pdf || url || text) && (
          <div>
            <button aria-label="축소" disabled={zoom <= 50} onClick={() => scale(zoom - 25)}>
              −
            </button>
            {zoom}%
            <button aria-label="확대" disabled={zoom >= 250} onClick={() => scale(zoom + 25)}>
              ＋
            </button>
            <button
              aria-label="전체 화면"
              onClick={() =>
                void (document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen())
              }
            >
              ⛶
            </button>
          </div>
        )}
      </div>
      {error ? (
        <div className="preview-fallback">
          <p>{error}</p>
          <button className="button" onClick={() => setRetry(retry + 1)}>
            다시 시도
          </button>
        </div>
      ) : pdf || url || text ? (
        <div className="paper-scroll" data-zoom={zoom} key={page}>
          {pdf ? (
            <canvas ref={canvas} style={{ width: zoom + '%' }} />
          ) : text ? (
            <article style={{ fontSize: zoom + '%' }}>{text}</article>
          ) : (
            <img src={url} alt={file.name} style={{ width: zoom + '%' }} />
          )}
        </div>
      ) : (
        <div className="preview-fallback">
          <Icon name={nas ? 'folder' : 'file'} size={44} />
          <h2>{file.name}</h2>
          <p>
            {nas
              ? file.location
                ? '연구실 내부망에서 경로를 복사해 탐색기에 붙여 넣어 주세요.'
                : 'NAS 경로는 등록한 PC와 계정에만 저장됩니다.'
              : file.source === 'link'
                ? '외부 링크로 연결된 자료입니다.'
                : supported
                  ? '서버에서 미리보기를 불러오는 중…'
                  : '이 형식은 미리보기를 지원하지 않습니다.'}
          </p>
          {file.location && <code>{file.location}</code>}
        </div>
      )}
    </section>
  )
}
