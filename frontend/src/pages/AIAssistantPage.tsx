import { type FormEvent, useState } from 'react'
import api from '../api/client'

interface Message {
  role: 'user' | 'assistant'
  text: string
}

export default function AIAssistantPage() {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!question.trim()) return

    const q = question.trim()
    setQuestion('')
    setError('')
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setLoading(true)

    try {
      const res = await api.post<{ answer: string }>('/ai/query', { question: q })
      setMessages(prev => [...prev, { role: 'assistant', text: res.data.answer }])
    } catch {
      setError('Failed to get a response. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-care-text mb-0.5">AI Assistant</h2>
        <p className="text-sm text-care-muted">Ask questions about your hospital network.</p>
      </div>

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto space-y-3 mb-4">
        {messages.length === 0 && (
          <div className="text-center py-12 text-care-muted text-sm">
            <p className="text-3xl mb-3">✦</p>
            <p>Ask anything about your hospitals, contracts, or audit activity.</p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-care-teal text-white rounded-br-sm'
                  : 'bg-white border border-care-border text-care-text rounded-bl-sm'
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-care-border px-4 py-2.5 rounded-2xl rounded-bl-sm text-care-muted text-sm">
              Thinking…
            </div>
          </div>
        )}

        {error && <p className="text-center text-red-500 text-sm">{error}</p>}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={e => setQuestion(e.target.value)}
          placeholder="Ask about hospitals, contracts, audit logs…"
          className="flex-1 px-4 py-2.5 rounded-xl border border-care-border text-sm text-care-text placeholder:text-care-muted focus:outline-none focus:ring-2 focus:ring-care-teal focus:border-transparent bg-white"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="px-4 py-2.5 bg-care-teal hover:bg-care-teal-dark text-white text-sm font-medium rounded-xl transition-colors disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  )
}
