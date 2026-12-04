// TikTok's wire IDs exceed JavaScript's safe integer range.
function numericId(...values) {
  for (const value of values) {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) continue;
    const id = String(value ?? '');
    if (/^[1-9]\d{0,31}$/.test(id)) return id;
  }
}

export function readTreeReset(chat, allowedSenders) {
  if (!allowedSenders) return null;
  const text = chat.content ?? chat.comment;
  if (typeof text !== 'string' || text.trim() !== '!reset') return null;
  const senderId = numericId(chat.user?.id, chat.user?.userId, chat.user?.idStr, chat.userId);
  const allowedIds = Array.isArray(allowedSenders) ? allowedSenders : [allowedSenders];
  if (!senderId || !allowedIds.includes(senderId)) return null;
  const messageId = numericId(chat.common?.msgId, chat.event?.msgId, chat.common?.messageId, chat.msgId);
  if (!messageId) return null;
  return {action: 'resetCommand', text: '!reset', senderId, messageId};
}
