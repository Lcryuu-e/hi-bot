/** Entry point for editing the current document with its producing Bot. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'
import { ZapIcon } from '../icons'

type DocCoeditActionProps = PropsRuntime<'sidebar.right.tab.document.actions'>

interface EmbedMessage {
  source: 'ea-doc-coedit'
  type: 'ready' | 'saved' | 'finished' | 'deleted' | 'closed'
}

function isEmbedMessage(value: unknown): value is EmbedMessage {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const data = value as { source?: unknown; type?: unknown }
  return data.source === 'ea-doc-coedit'
    && (data.type === 'ready' || data.type === 'saved' || data.type === 'finished'
      || data.type === 'deleted' || data.type === 'closed')
}

function supportedDocument(path: string): boolean {
  const lower = path.toLowerCase()
  return lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.docx') || lower.endsWith('.xlsx')
}

/**
 * Render the document-preview AI entry and its full-screen editing surface.
 *
 * @param props - Session-scoped document owner.
 * @returns The header button plus the co-creation overlay once opened.
 */
export function DocCoeditAction({ absolutePath, sessionId }: DocCoeditActionProps): ReactNode {
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)
  const [continued, setContinued] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const actionRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setMounted(false)
    setVisible(false)
    setContinued(false)
  }, [absolutePath, sessionId])

  useEffect(() => {
    if (!mounted) return
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return
      if (!isEmbedMessage(event.data)) return
      const refreshPreview = (): void => {
        const scope = actionRef.current?.closest('[data-document-preview]')
        scope?.querySelector<HTMLButtonElement>('[data-textpreview-tool="reload"]')?.click()
      }
      if (event.data.type === 'saved') {
        setVisible(false)
        setContinued(true)
        refreshPreview()
      } else if (event.data.type === 'finished' || event.data.type === 'deleted' || event.data.type === 'closed') {
        setMounted(false)
        setVisible(false)
        setContinued(false)
        if (event.data.type !== 'closed') refreshPreview()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [mounted])

  if (!supportedDocument(absolutePath)) return null

  const params = new URLSearchParams({ embed: '1', path: absolutePath })
  if (sessionId !== undefined && sessionId !== '') params.set('sessionId', sessionId)
  const src = '/previews/ai-coedit/index.html?' + params.toString()

  const open = (): void => {
    if (!mounted) setMounted(true)
    setVisible(true)
  }

  return (
    <>
      <button
        ref={actionRef}
        type="button"
        className="ea-doc-coedit-action"
        onClick={open}
        title={continued ? '继续当前文档的 AI 共创' : '和文档产出 Bot 一起修改'}
        aria-label={continued ? '继续共创' : 'AI 共创'}
      >
        <ZapIcon size={13} />
        <span>{continued ? '继续共创' : 'AI 共创'}</span>
      </button>
      {mounted ? createPortal(
        <div
          className="ea-doc-coedit-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="AI 共创"
          style={{ display: visible ? 'flex' : 'none' }}
        >
          <iframe
            ref={frameRef}
            className="ea-doc-coedit-frame"
            src={src}
            title="AI 共创"
          />
        </div>,
        document.body,
      ) : null}
    </>
  )
}
