import { useEffect, useRef, useState } from 'react'
import { Send, Trash2 } from 'lucide-react'

export default function ChatWindow({
  messages,
  loading,
  conversationId,
  onSend,
  sending,
  sendError,
  onClearChat,
}) {
  const [draft, setDraft] = useState('')
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, conversationId])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!draft.trim() || !conversationId || sending) return
    onSend(draft.trim())
    setDraft('')
  }

  if (!conversationId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-4 text-center text-sm text-slate-500">
        <p>Select a chat from the list, or use <strong>New customer</strong> on the left.</p>
        <p className="mt-2 text-xs">
          Left = welcome template for new numbers. Here = normal reply after they message you.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <div className="flex items-center justify-end border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
        <button
          onClick={() => {
            if (window.confirm('Clear all messages in this conversation?')) {
              onClearChat?.()
            }
          }}
          title="Clear chat history"
          className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"
        >
          <Trash2 size={13} />
          Clear chat
        </button>
      </div>
      {sendError && (
        <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {sendError}
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <p className="text-sm text-slate-500">Loading messages...</p>
        ) : !messages?.length ? (
          <p className="text-sm text-slate-500">No messages yet. Send a reply below.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {messages.map((msg) => {
              const isCustomer = msg.role === 'user'
              return (
                <div
                  key={msg.id}
                  className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
                      isCustomer
                        ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                        : 'bg-brand-500 text-white'
                    } ${msg.pending ? 'opacity-70' : ''}`}
                  >
                    <p>{msg.message}</p>
                    <p
                      className={`mt-1 text-[10px] ${
                        isCustomer ? 'text-slate-400' : 'text-brand-100'
                      }`}
                    >
                      {msg.pending
                        ? 'Sending…'
                        : msg.timestamp
                          ? new Date(msg.timestamp).toLocaleString()
                          : ''}
                    </p>
                  </div>
                </div>
              )
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a reply to send on WhatsApp..."
          className="flex-1 rounded-md border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          disabled={sending}
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="flex items-center gap-1 rounded-md bg-brand-600 px-3 py-2 text-sm text-white hover:bg-brand-700 disabled:opacity-50"
        >
          <Send size={14} />
          {sending ? 'Sending...' : 'Send'}
        </button>
      </form>
    </div>
  )
}
