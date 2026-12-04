// TikTok's v3 chat packets carry the text in content. Older adapters use comment.
export function isTomatoCommand({content, comment}) {
  const text = typeof content === 'string' ? content : comment;
  return typeof text === 'string' && text.trim().toLowerCase() === '!tomato';
}
