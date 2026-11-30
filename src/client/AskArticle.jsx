import { useEffect, useState } from 'react';
import { companionCopy } from './companion-copy.js';
import { Icon } from './icons.jsx';
import { readQuickPrompts, scopedQuickPrompts } from './quick-prompts.js';

const VERSION_LABELS = { original: '原文', translation: '译文', rewrite: '乔木改写' };

/** Reader on the left; Antigravity companion handoff panel stays on the right. */
export function AskArticle({ api, context, chatBridge, onClose, onManagePrompts, onClearSelection }) {
  const copy = companionCopy();
  const [question, setQuestion] = useState('');
  const [prompts, setPrompts] = useState(readQuickPrompts);
  const [expandedQuote, setExpandedQuote] = useState(false);
  const [newChat, setNewChat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canSend = Boolean(chatBridge?.canSend?.());
  const canAttach = Boolean(chatBridge?.canAttach?.());
  const contextKey = [context.key, context.version, context.selection || '', context.quoteId || ''].join('|');

  useEffect(() => {
    const reload = () => setPrompts(readQuickPrompts());
    window.addEventListener('qrs-prompts-changed', reload);
    return () => window.removeEventListener('qrs-prompts-changed', reload);
  }, []);

  useEffect(() => {
    setError('');
    setNotice('');
    setExpandedQuote(false);
  }, [contextKey]);

  async function dispatch({ customQuestion, forceNewChat = newChat, attachOnly = false } = {}) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const activeQuestion = typeof customQuestion === 'string' ? customQuestion : question;
      const prepared = await api.prepareChat({
        key: context.key,
        version: context.version,
        question: activeQuestion,
        selection: context.selection || '',
      });
      const prompt = prepared?.prompt;
      if (!prompt) throw new Error('未能生成伴读上下文');

      if (!chatBridge) {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(prompt);
          setNotice('已复制伴读提示词到剪贴板');
          return;
        }
        throw new Error('当前环境暂不支持发送或复制');
      }

      const result = attachOnly
        ? await chatBridge.attachContext(prompt)
        : await chatBridge.sendToChat(prompt, { newChat: forceNewChat });

      if (!result?.ok) {
        throw new Error('当前环境暂不支持直接发送到对话');
      }

      if (result.mode === 'send') setNotice('已发送到当前 Antigravity 对话');
      else if (result.mode === 'new-chat') setNotice('已在新对话中发送给 Antigravity Agent');
      else if (result.mode === 'context') setNotice('已附加到下条消息上下文');
      else if (result.mode === 'clipboard') setNotice('当前全页模式已自动复制提示词到剪贴板');

      if (typeof customQuestion !== 'string' && !attachOnly) {
        setQuestion('');
      }
    } catch (cause) {
      setError(cause?.message ?? String(cause));
    } finally {
      setBusy(false);
    }
  }

  const scopedPrompts = scopedQuickPrompts(prompts, context.selection);
  const primaryLabel = canSend ? '发给 Agent' : canAttach ? '附加到下条消息' : '复制伴读提示词';

  return (
    <aside className="qrs-companion" aria-label="AI 伴读">
      <header className="qrs-companion-header">
        <strong>AI 伴读</strong>
        <button type="button" className="qrs-icon" title="关闭伴读" aria-label="关闭伴读" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>
      <div className="qrs-companion-context">
        <strong>{context.title}</strong>
        <small>{VERSION_LABELS[context.version] || '原文'} · {context.selection ? copy.background : copy.article}</small>
      </div>
      <div className="qrs-agy-companion-body">
        {context.selection && (
          <section className="qrs-agy-companion-quote" aria-label={copy.passage}>
            <div className="qrs-companion-quote-heading">
              <strong>{copy.selected} · {Array.from(context.selection).length} {copy.characters}</strong>
              <span>{copy.scope}</span>
              <button
                type="button"
                aria-label={copy.remove}
                title={copy.removeHint}
                disabled={busy || !onClearSelection}
                onClick={onClearSelection}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
            <blockquote className={expandedQuote ? 'is-expanded' : ''}>{context.selection}</blockquote>
            {context.selection.length > 100 && (
              <button
                type="button"
                className="qrs-companion-quote-expand"
                aria-expanded={expandedQuote}
                onClick={() => setExpandedQuote((value) => !value)}
              >
                {expandedQuote ? copy.collapse : copy.expand}
              </button>
            )}
          </section>
        )}

        <div>
          <div className="qrs-agy-section-head">
            <span>快捷提示词</span>
            <button type="button" aria-label="新增快捷提示词" title="管理快捷提示词" onClick={onManagePrompts}>
              <Icon name="plus" size={13} /> 管理
            </button>
          </div>
          <div className="qrs-agy-prompt-list" role="group" aria-label="快捷提示词">
            {scopedPrompts.map((item) => (
              <button
                key={item.id}
                type="button"
                className="qrs-agy-prompt-chip"
                title={item.body}
                disabled={busy}
                onClick={() => void dispatch({ customQuestion: item.body })}
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>

        <div className="qrs-agy-composer">
          <textarea
            aria-label="向 Agent 提问"
            placeholder={context.selection ? '针对选中段落向 Antigravity Agent 提问（留空则概括选段）…' : '向 Antigravity Agent 提问、要求翻译或改写（留空则概括要点）…'}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                void dispatch();
              }
            }}
          />
          {canSend && (
            <div className="qrs-agy-composer-options">
              <label className="qrs-agy-newchat-toggle">
                <input
                  type="checkbox"
                  checked={newChat}
                  onChange={(event) => setNewChat(event.target.checked)}
                />
                <span>在新建对话中发送</span>
              </label>
            </div>
          )}
          <div className="qrs-agy-actions">
            <button
              type="button"
              className="qrs-agy-btn-primary"
              disabled={busy}
              onClick={() => void dispatch()}
            >
              <Icon name="wand-sparkles" size={14} />
              {busy ? '正在准备…' : primaryLabel}
            </button>
            {canSend && (
              <button
                type="button"
                className="qrs-agy-btn-secondary"
                disabled={busy}
                onClick={() => void dispatch({ forceNewChat: true })}
              >
                新对话发送
              </button>
            )}
            {canAttach && canSend && (
              <button
                type="button"
                className="qrs-agy-btn-secondary"
                disabled={busy}
                onClick={() => void dispatch({ attachOnly: true })}
              >
                附加上下文
              </button>
            )}
          </div>
        </div>

        {!canSend && !canAttach && (
          <p className="qrs-agy-hint">
            当前在全页模式（global）打开，宿主不提供对话直发接口；点击按钮将自动复制完整伴读提示词。切换到右侧辅助面板（aux_pane）可一键发给 Agent。
          </p>
        )}

        {notice && (
          <div className="qrs-companion-notice" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="关闭提示" onClick={() => setNotice('')}>
              <Icon name="x" size={13} />
            </button>
          </div>
        )}

        {error && (
          <div className="qrs-companion-error" role="alert">
            <strong>{error.includes('没有可用正文') ? '暂时无法伴读这篇文章' : '发送未完成'}</strong>
            <p>{error.includes('没有可用正文') ? '这篇文章目前没有可引用的正文。你可以稍后再试，或先阅读其他文章。' : error}</p>
          </div>
        )}
      </div>
    </aside>
  );
}
