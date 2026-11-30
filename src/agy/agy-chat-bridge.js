export function createAgyChatBridge(app) {
  const getCaps = () => app?.getHostCapabilities?.() || {};

  return {
    canSend() {
      return Boolean(getCaps().message);
    },
    canAttach() {
      return Boolean(getCaps().updateModelContext);
    },
    canOpenLinks() {
      return Boolean(getCaps().openLinks);
    },
    async sendToChat(text, { newChat = false } = {}) {
      const value = String(text || '').trim();
      if (!value) return { ok: false, reason: 'empty' };
      const caps = getCaps();
      if (caps.message) {
        await app.sendMessage(
          { role: 'user', content: [{ type: 'text', text: value }] },
          newChat
            ? { _meta: { 'com.google.antigravity/message': { target: 'new' } } }
            : undefined,
        );
        return { ok: true, mode: newChat ? 'new-chat' : 'send' };
      }
      if (caps.updateModelContext) {
        await app.updateModelContext({ content: [{ type: 'text', text: value }] });
        return { ok: true, mode: 'context' };
      }
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return { ok: true, mode: 'clipboard' };
      }
      return { ok: false, reason: 'unsupported' };
    },
    async attachContext(text) {
      const value = String(text || '').trim();
      if (!value) return { ok: false, reason: 'empty' };
      const caps = getCaps();
      if (caps.updateModelContext) {
        await app.updateModelContext({ content: [{ type: 'text', text: value }] });
        return { ok: true, mode: 'context' };
      }
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return { ok: true, mode: 'clipboard' };
      }
      return { ok: false, reason: 'unsupported' };
    },
    async openLink(url) {
      const value = String(url || '').trim();
      if (!/^https?:\/\//i.test(value)) return false;
      const caps = getCaps();
      if (caps.openLinks && typeof app?.openLink === 'function') {
        await app.openLink({ url: value });
        return true;
      }
      if (typeof window?.open === 'function') {
        window.open(value, '_blank', 'noopener,noreferrer');
        return true;
      }
      return false;
    },
  };
}
