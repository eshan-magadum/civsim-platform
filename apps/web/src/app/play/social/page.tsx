'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, MessageSquare, Send, UserPlus, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface Channel {
  id: string;
  slug: string;
  name: string;
  description: string;
}

interface ChatMsg {
  id: string;
  channelId: string;
  content: string;
  createdAt: string;
  user: {
    id: string;
    username: string;
    role: string;
    profile: { displayName: string; level: number } | null;
  };
}

interface FriendshipItem {
  id: string;
  status: string;
  requesterId: string;
  addresseeId: string;
  requester: { id: string; username: string; profile: { displayName: string; level: number } | null };
  addressee: { id: string; username: string; profile: { displayName: string; level: number } | null };
}

interface DmMsg {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  createdAt: string;
}

export default function SocialPage() {
  const [myId, setMyId] = useState<string>('');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');

  const [friends, setFriends] = useState<FriendshipItem[]>([]);
  const [friendUsername, setFriendUsername] = useState('');
  const [activePeer, setActivePeer] = useState<{ id: string; username: string } | null>(null);
  const [dms, setDms] = useState<DmMsg[]>([]);
  const [dmInput, setDmInput] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadFriends = useCallback(async () => {
    const f = await apiFetch<FriendshipItem[]>('/api/social/friends').catch(() => []);
    setFriends(f);
  }, []);

  useEffect(() => {
    apiFetch<{ id: string }>('/api/auth/me')
      .then((u) => setMyId(u.id))
      .catch(() => {});

    apiFetch<Channel[]>('/api/social/channels')
      .then((chs) => {
        setChannels(chs);
        if (chs[0]) setActiveChannelId(chs[0].id);
      })
      .catch(() => {});

    loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    if (!activeChannelId) return;
    apiFetch<ChatMsg[]>(`/api/social/channels/${activeChannelId}/messages`)
      .then(setMessages)
      .catch(() => {});

    const sock = getSocket();
    sock.emit('join:channel', activeChannelId);
    sock.on('chat:message', (msg: ChatMsg) => {
      if (msg.channelId === activeChannelId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    });
    return () => {
      sock.emit('leave:channel', activeChannelId);
      sock.off('chat:message');
    };
  }, [activeChannelId]);

  useEffect(() => {
    if (!activePeer) return;
    apiFetch<DmMsg[]>(`/api/social/dm/${activePeer.id}`)
      .then(setDms)
      .catch(() => {});

    const sock = getSocket();
    sock.on('dm:message', (dm: DmMsg) => {
      if (dm.senderId === activePeer.id || dm.receiverId === activePeer.id) {
        setDms((prev) => (prev.some((d) => d.id === dm.id) ? prev : [...prev, dm]));
      }
    });
    return () => {
      sock.off('dm:message');
    };
  }, [activePeer]);

  async function sendChannelMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim() || !activeChannelId) return;
    setErrMsg('');
    try {
      await apiFetch(`/api/social/channels/${activeChannelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: chatInput }),
      });
      setChatInput('');
    } catch (err) {
      setErrMsg((err as Error).message);
    }
  }

  async function sendFriendReq(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg('');
    try {
      await apiFetch('/api/social/friends', {
        method: 'POST',
        body: JSON.stringify({ username: friendUsername }),
      });
      setFriendUsername('');
      await loadFriends();
    } catch (err) {
      setErrMsg((err as Error).message);
    }
  }

  async function respondFriend(id: string, action: 'ACCEPT' | 'DECLINE') {
    await apiFetch(`/api/social/friends/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
    await loadFriends();
  }

  async function sendDm(e: React.FormEvent) {
    e.preventDefault();
    if (!activePeer || !dmInput.trim()) return;
    await apiFetch(`/api/social/dm/${activePeer.id}`, {
      method: 'POST',
      body: JSON.stringify({ content: dmInput }),
    });
    setDmInput('');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-[#ea6d2f]" />
          Federation Channels, DMs & Network
        </h1>
        <p className="text-sm text-[#9e9187]">
          Real-time multiplayer Socket.IO chat rooms and private diplomatic messaging.
        </p>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {errMsg}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 fintech-card rounded-3xl p-5 flex flex-col h-[520px]">
          <div className="flex gap-2 border-b border-white/[0.07] pb-3">
            {channels.map((ch) => (
              <button
                key={ch.id}
                onClick={() => setActiveChannelId(ch.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  activeChannelId === ch.id
                    ? 'bg-[#ea6d2f] text-white'
                    : 'bg-white/[0.05] text-[#b5a99f] hover:bg-white/10'
                }`}
              >
                {ch.name}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
            {messages.map((m) => (
              <div key={m.id} className="rounded-2xl bg-white/[0.04] px-3.5 py-2.5 text-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#fb923c]">
                    {m.user.profile?.displayName || m.user.username}
                  </span>
                  <span className="text-[#786c63] tabular-nums">
                    {new Date(m.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="text-[#f5efe8] mt-1">{m.content}</div>
              </div>
            ))}
          </div>

          <form onSubmit={sendChannelMessage} className="flex gap-2 pt-3 border-t border-white/[0.07]">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Broadcast message to channel..."
              className="flex-1 rounded-full bg-black/50 border border-white/10 px-4 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[#ea6d2f] text-white font-semibold text-sm flex items-center gap-1.5 hover:bg-[#f47b38]"
            >
              <Send className="w-4 h-4" /> Send
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 fintech-card rounded-3xl p-5 flex flex-col h-[520px] space-y-3">
          <form onSubmit={sendFriendReq} className="flex gap-2">
            <input
              value={friendUsername}
              onChange={(e) => setFriendUsername(e.target.value)}
              placeholder="Add friend by username (e.g. bob_mercer)"
              className="flex-1 rounded-full bg-black/50 border border-white/10 px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-full bg-emerald-500 text-slate-950 font-semibold text-xs flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" /> Add
            </button>
          </form>

          <div className="space-y-1.5 max-h-40 overflow-y-auto border-b border-white/[0.07] pb-3">
            {friends.map((f) => {
              const peer = f.requesterId === myId ? f.addressee : f.requester;
              const isPendingIncoming = f.status === 'PENDING' && f.addresseeId === myId;
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between bg-white/[0.04] px-3 py-2 rounded-xl text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">{peer.username}</span>
                    <span className="ml-2 text-[#8c7f75]">({f.status})</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isPendingIncoming && (
                      <>
                        <button
                          onClick={() => respondFriend(f.id, 'ACCEPT')}
                          className="p-1 rounded bg-emerald-500/20 text-emerald-300"
                          title="Accept"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => respondFriend(f.id, 'DECLINE')}
                          className="p-1 rounded bg-rose-500/20 text-rose-300"
                          title="Decline"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    {f.status === 'ACCEPTED' && (
                      <button
                        onClick={() => setActivePeer({ id: peer.id, username: peer.username })}
                        className="px-2.5 py-1 rounded-full bg-[#ea6d2f]/20 text-[#fb923c]"
                      >
                        DM
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {friends.length === 0 && (
              <div className="text-xs text-[#786c63]">No friendships yet. Add a citizen above!</div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-0">
            <div className="text-xs font-semibold text-[#b5a99f] mb-2">
              {activePeer ? `Private DM with ${activePeer.username}` : 'Select an accepted friend to DM'}
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 mb-2">
              {dms.map((d) => (
                <div
                  key={d.id}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs ${
                    d.senderId === myId
                      ? 'ml-auto bg-[#ea6d2f]/25 text-[#fde8d8]'
                      : 'bg-white/[0.08] text-[#f5efe8]'
                  }`}
                >
                  {d.content}
                </div>
              ))}
            </div>
            {activePeer && (
              <form onSubmit={sendDm} className="flex gap-2">
                <input
                  value={dmInput}
                  onChange={(e) => setDmInput(e.target.value)}
                  placeholder="Write private message..."
                  className="flex-1 rounded-full bg-black/50 border border-white/10 px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-full bg-[#ea6d2f] text-white font-semibold text-xs"
                >
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
