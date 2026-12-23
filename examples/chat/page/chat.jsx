import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai';

// The chat is in the address: a reload shows it again, and a new address starts a new one.
if (!location.hash) location.hash = crypto.randomUUID();
addEventListener('hashchange', () => location.reload());
const id = location.hash.slice(1);

const transport = new DefaultChatTransport({
  api: '/api/chat',
  // The server keeps the chat and reads the last message only.
  prepareSendMessagesRequest: ({ id, messages, trigger, messageId }) => ({
    body: { id, trigger, messageId, messages: messages.slice(-1) },
  }),
});

function Part({ part, answer }) {
  if (part.type === 'text') return <p>{part.text}</p>;
  if (part.type === 'reasoning') return <p className="thinking">{part.text}</p>;
  if (!part.type.startsWith('tool-')) return null;
  const what = `${part.type.slice(5).replaceAll('_', ' ')}: ${part.input?.name ?? ''}`;
  if (part.state === 'approval-requested') {
    return (
      <div className="tool">
        <strong>{what}</strong>. Allow it?{' '}
        <button className="main" onClick={() => answer({ id: part.approval.id, approved: true })}>Allow</button>{' '}
        <button onClick={() => answer({ id: part.approval.id, approved: false })}>Refuse</button>
      </div>
    );
  }
  const states = { 'output-available': 'done', 'output-error': part.errorText, 'output-denied': 'refused' };
  return <div className="tool" data-state={part.state}>{what}, {states[part.state] ?? 'working…'}</div>;
}

function Chat({ stored }) {
  const [input, setInput] = useState('');
  const { messages, sendMessage, addToolApprovalResponse, stop, status, error } = useChat({
    id,
    messages: stored,
    transport,
    // Sends the answer to an approval as soon as it is given.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === 'submitted' || status === 'streaming';

  function send(event) {
    event.preventDefault();
    if (busy || !input.trim()) return;
    sendMessage({ text: input });
    setInput('');
  }

  return (
    <>
      {messages.length === 0 && <p>Try “What is the weather in Lisbon?” or “Send an umbrella to Porto”.</p>}
      {messages.map(message => (
        <div key={message.id} className={`message ${message.role}`}>
          {message.parts.map((part, i) => <Part key={i} part={part} answer={addToolApprovalResponse} />)}
        </div>
      ))}
      {error && <p role="alert">{error.message}</p>}
      <form onSubmit={send}>
        <div>
          <input value={input} onChange={event => setInput(event.target.value)}
            aria-label="Message" placeholder="Write a message" autoFocus />
          {busy
            ? <button type="button" onClick={stop}>Stop</button>
            : <button className="main">Send</button>}
        </div>
      </form>
    </>
  );
}

const answer = await fetch(`/api/chat/${encodeURIComponent(id)}`);
const stored = answer.ok ? await answer.json() : [];
createRoot(document.getElementById('app')).render(<Chat stored={stored} />);
