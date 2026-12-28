// TikTok's v3 chat packets carry the text in content. Older adapters use comment.
export function chatCommand({content,comment,userIdentity,user}) {
  const text=typeof content==='string'?content:comment;
  if(typeof text!=='string')return;
  const command=text.trim().toLowerCase();
  if(command==='!tomato')return {command};
  if(command!=='!freethekitty')return;
  // Only inspect the sender on this message. Moderation can change mid-stream.
  // BadgeSceneType.ADMIN is 1 in the installed v3 TikTok protocol.
  const attr=user?.userAttr;
  if(userIdentity?.isModeratorOfAnchor===true ||
     attr?.isAdmin===true || attr?.isSuperAdmin===true ||
     (Array.isArray(user?.badgeList)&&user.badgeList.some(b=>b?.sceneType===1))){
    return {command,isModerator:true};
  }
}
