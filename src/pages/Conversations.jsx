import { useCallback, useEffect, useState } from 'react'
import { Search, RefreshCw } from 'lucide-react'
import ChatWindow from '../components/ChatWindow'
import {
  getConversations,
  getConversationsLite,
  getConversation,
  sendReply,
  sendWelcomeTemplate,
  getMessagingConfig,
  getWebhookStatus,
  formatApiError,
  pingBackend,
  isBackendUnreachable,
} from '../services/api'
import { usePoll } from '../hooks/usePoll'

const POLL_MS = Number(import.meta.env.VITE_POLL_INTERVAL_MS) || 5000
const LIST_POLL_MS = 15000
const BACKEND_DOWN_MSG =
  'Backend is not running. In a second terminal: cd backend → uvicorn app.main:app --reload --port 8000'

function sortMessages(msgs) {
  return [...msgs].sort(
    (a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0)
  )
}

function mergeWithPending(serverMessages, pending) {
  if (!pending.length) return sortMessages(serverMessages)
  const serverIds = new Set(serverMessages.map((m) => m.id))
  const stillPending = pending.filter((p) => !serverIds.has(p.id))
  return sortMessages([...serverMessages, ...stillPending])
}

export default function Conversations() {
  const [list, setList] = useState([])
  const [selected, setSelected] = useState(null)
  const [messages, setMessages] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [loadingList, setLoadingList] = useState(true)
  const [loadingChat, setLoadingChat] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const [connectionHint, setConnectionHint] = useState(null)
  const [newPhone, setNewPhone] = useState('')
  const [templateVars, setTemplateVars] = useState('')
  const [templateSending, setTemplateSending] = useState(false)
  const [templateFeedback, setTemplateFeedback] = useState(null)
  const [templateLabel, setTemplateLabel] = useState('welcome_messages')
  const [showTemplateVars, setShowTemplateVars] = useState(false)
  const [backendOnline, setBackendOnline] = useState(true)

  const loadList = useCallback((silent = false, { lite = false } = {}) => {
    if (!silent) setLoadingList(true)
    const params = { search: search || undefined, status: status || undefined }
    const fetcher = lite ? getConversationsLite : getConversations
    return fetcher(params)
      .then((res) => {
        setBackendOnline(true)
        setList(res.data.items)
      })
      .catch((err) => {
        if (isBackendUnreachable(err)) setBackendOnline(false)
        console.error(err)
      })
      .finally(() => {
        if (!silent) setLoadingList(false)
      })
  }, [search, status])

  const loadChat = useCallback((conv, { silent = false } = {}) => {
    if (!conv?.id) return Promise.resolve()
    if (!silent) setLoadingChat(true)
    return getConversation(conv.id)
      .then((res) => {
        setMessages((prev) => {
          const pending = prev.filter((m) => m.pending)
          return mergeWithPending(res.data.messages || [], pending)
        })
      })
      .catch((err) => {
        if (isBackendUnreachable(err)) setBackendOnline(false)
        console.error(err)
      })
      .finally(() => {
        if (!silent) setLoadingChat(false)
      })
  }, [])

  useEffect(() => {
    loadList()
  }, [loadList])

  useEffect(() => {
    pingBackend()
      .then(() => setBackendOnline(true))
      .catch(() => setBackendOnline(false))
    const id = setInterval(() => {
      pingBackend()
        .then(() => setBackendOnline(true))
        .catch(() => setBackendOnline(false))
    }, 10000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    getWebhookStatus()
      .then((res) => setConnectionHint(res.data?.status_label || null))
      .catch(() => setConnectionHint(null))
    getMessagingConfig()
      .then((res) => {
        const name = res.data?.welcome_template_name
        if (name) setTemplateLabel(name)
        const defaults = res.data?.welcome_template_body_params
        if (defaults?.length) {
          setTemplateVars(defaults.join(', '))
          setShowTemplateVars(true)
        }
      })
      .catch(() => {})
  }, [])

  usePoll(
    () => {
      if (selected) loadChat(selected, { silent: true })
    },
    POLL_MS,
    backendOnline && Boolean(selected?.id)
  )

  usePoll(
    () => loadList(true, { lite: true }),
    LIST_POLL_MS,
    backendOnline
  )

  const selectConversation = (conv) => {
    setSelected(conv)
    setSendError(null)
    loadChat(conv)
  }

  const handleSend = async (text) => {
    if (!selected) return
    const pendingId = `pending-${Date.now()}`
    const optimistic = {
      id: pendingId,
      role: 'assistant',
      message: text,
      timestamp: new Date().toISOString(),
      pending: true,
    }
    setMessages((prev) => sortMessages([...prev, optimistic]))
    setSending(true)
    setSendError(null)
    try {
      await sendReply(selected.id, text)
      await loadChat(selected, { silent: true })
      loadList(true)
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== pendingId))
      setSendError(formatApiError(err, 'Failed to send message'))
    } finally {
      setSending(false)
    }
  }

  const openConversationById = async (convId, phone) => {
    setSearch('')
    const [listRes, detailRes] = await Promise.all([
      getConversations({ status: status || undefined }),
      getConversation(convId),
    ])
    setList(listRes.data.items)
    const d = detailRes.data
    const conv = {
      id: d.id,
      phone: d.phone || phone,
      status: d.status,
      message_count: d.messages?.length ?? 0,
      last_message: d.messages?.length
        ? d.messages[d.messages.length - 1].message
        : null,
    }
    setSelected(conv)
    setSendError(null)
    setMessages(sortMessages(d.messages || []))
  }

  const handleSendWelcome = async (e) => {
    e.preventDefault()
    setTemplateFeedback(null)
    if (!newPhone.trim()) {
      setTemplateFeedback({ type: 'error', text: 'Enter phone with country code (e.g. 919876543210).' })
      return
    }
    if (templateSending) return

    const bodyParams = templateVars
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    setTemplateSending(true)
    try {
      const res = await sendWelcomeTemplate(newPhone.trim(), bodyParams.length ? bodyParams : null)
      setNewPhone('')
      setTemplateFeedback({
        type: 'ok',
        text: `Welcome template sent to +${res.data.phone}.`,
      })
      await openConversationById(res.data.conversation_id, res.data.phone)
    } catch (err) {
      setTemplateFeedback({
        type: 'error',
        text: formatApiError(err, 'Template send failed'),
      })
    } finally {
      setTemplateSending(false)
    }
  }

  return (
    <div className="flex h-full flex-col p-4">
      {!backendOnline && (
        <div
          role="alert"
          className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {BACKEND_DOWN_MSG}
        </div>
      )}

      <header className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Conversations</h1>
          {connectionHint && backendOnline && (
            <p className="mt-1 text-xs text-slate-500">{connectionHint}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            loadList()
            if (selected) loadChat(selected)
          }}
          className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <RefreshCw size={12} />
          Refresh
        </button>
      </header>

      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex w-72 flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={handleSendWelcome}
            className="space-y-2 border-b border-slate-200 p-3 dark:border-slate-800"
          >
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              New customer
            </p>
            <p className="text-xs text-slate-500">
              Sends Meta template <span className="font-mono">{templateLabel}</span>
            </p>
            <input
              type="tel"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="919876543210"
              className="w-full rounded-md border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              disabled={templateSending}
            />
            <button
              type="button"
              onClick={() => setShowTemplateVars((v) => !v)}
              className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              {showTemplateVars ? 'Hide template fields' : 'Template has {{name}}? Add fields'}
            </button>
            {showTemplateVars && (
              <input
                type="text"
                value={templateVars}
                onChange={(e) => setTemplateVars(e.target.value)}
                placeholder="e.g. Raj, Tekisho (comma-separated)"
                className="w-full rounded-md border border-slate-200 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
                disabled={templateSending}
              />
            )}
            <button
              type="submit"
              disabled={templateSending || !newPhone.trim()}
              className="w-full rounded-md bg-brand-600 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {templateSending ? 'Sending…' : 'Send welcome message'}
            </button>
            {templateFeedback && (
              <p
                className={`text-xs ${
                  templateFeedback.type === 'ok'
                    ? 'text-green-700 dark:text-green-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {templateFeedback.text}
              </p>
            )}
          </form>

          <div className="space-y-2 border-b border-slate-200 p-2 dark:border-slate-800">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search phone..."
                className="w-full rounded-md border border-slate-200 bg-transparent py-1.5 pl-7 pr-2 text-sm dark:border-slate-700"
              />
            </div>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-sm dark:border-slate-700"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingList ? (
              <p className="p-3 text-xs text-slate-500">Loading...</p>
            ) : list.length === 0 ? (
              <p className="p-3 text-xs text-slate-500">No conversations yet</p>
            ) : (
              list.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => selectConversation(conv)}
                  className={`w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50 ${
                    selected?.id === conv.id ? 'bg-brand-50 dark:bg-brand-500/10' : ''
                  }`}
                >
                  <p className="font-medium">+{conv.phone}</p>
                  <p className="truncate text-xs text-slate-500">
                    {conv.last_message || 'No messages'}
                  </p>
                  <span className="text-[10px] uppercase text-slate-400">
                    {conv.status} · {conv.message_count} msgs
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {selected && (
            <div className="border-b border-slate-200 px-4 py-2 dark:border-slate-800">
              <p className="text-sm font-medium">+{selected.phone}</p>
              <p className="text-xs text-slate-500">Reply here after they respond</p>
            </div>
          )}
          <ChatWindow
            messages={messages}
            loading={loadingChat}
            conversationId={selected?.id}
            onSend={handleSend}
            sending={sending}
            sendError={sendError}
          />
        </div>
      </div>
    </div>
  )
}
