// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChatPanel from './ChatPanel.jsx';

afterEach(cleanup);

const MESSAGES = [
  { id: 'welcome', role: 'assistant', content: 'Hello there' },
  { id: 'u1', role: 'user', content: 'Run it' },
];

describe('ChatPanel', () => {
  it('renders conversation messages', () => {
    render(<ChatPanel messages={MESSAGES} loading={false} onSendMessage={() => {}} />);
    expect(screen.getByText('Hello there')).toBeTruthy();
    expect(screen.getByText('Run it')).toBeTruthy();
  });

  it('submits the typed draft and clears it', () => {
    const onSend = vi.fn();
    render(<ChatPanel messages={MESSAGES} loading={false} onSendMessage={onSend} />);

    const input = screen.getByPlaceholderText(/Ask e\.g\./);
    fireEvent.change(input, { target: { value: 'Run $300 weekly' } });
    fireEvent.submit(input.closest('form'));

    expect(onSend).toHaveBeenCalledWith('Run $300 weekly');
    expect(input.value).toBe('');
  });

  it('sends a message when a quick prompt is clicked', () => {
    const onSend = vi.fn();
    render(<ChatPanel messages={MESSAGES} loading={false} onSendMessage={onSend} />);

    fireEvent.click(screen.getByText('What does Squeeze mean?'));
    expect(onSend).toHaveBeenCalledWith('What does Squeeze mean?');
  });
});
