'use client'

import { createClient } from '@/lib/supabase/client'
import useSWR from 'swr'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowRight, CircleHelp, Compass, Hash, LogOut, Menu,
  MessageCircle, MoreHorizontal, Pencil, Plus, Search, Send, Settings2,
  ShieldCheck, Trash2, Users, X,
} from 'lucide-react'

type Props = { userId: string; email: string; username: string }
type Room = {
  id: string; name: string; description: string; avatar_url: string | null
  role: 'admin' | 'member'; cleared_at: string | null; last_read_at: string; unread: number
}
type DiscoverRoom = { id: string; name: string; description: string; avatar_url: string | null; created_at: string }
type Message = { id: string; author_id: string; content: string; created_at: string; edited_at: string | null; deleted_at: string | null; username: string }
type Member = { user_id: string; role: 'admin' | 'member'; username: string }
type Confirmation = { title: string; description: string; confirmLabel: string; onConfirm: () => Promise<void> }

const supabase = createClient() as any
const initials = (name: string) => name.trim().slice(0, 2).toUpperCase()
const dateLabel = (value: string) => new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))

function GroupAvatar({ room, className = '' }: { room: Pick<DiscoverRoom, 'name' | 'avatar_url'>; className?: string }) {
  const url = room.avatar_url && (room.avatar_url.startsWith('https://') || (room.avatar_url.startsWith('/') && !room.avatar_url.startsWith('//')))
    ? room.avatar_url
    : null

  return (
    <span className={`room-avatar ${className}`} aria-hidden="true">
      <span>{initials(room.name)}</span>
      {url && <img src={url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
    </span>
  )
}

export function MessagingWorkspace({ userId, email, username }: Props) {
  const router = useRouter()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [messageText, setMessageText] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [newGroupDescription, setNewGroupDescription] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [feedback, setFeedback] = useState('')
  const [working, setWorking] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const confirmationDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!createOpen) return
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.create-group-form, .add-button, .create-text-button')) return
      setCreateOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [createOpen])

  useEffect(() => {
    const dialog = confirmationDialogRef.current
    if (!dialog) return
    if (confirmation && !dialog.open) dialog.showModal()
    else if (!confirmation && dialog.open) dialog.close()
  }, [confirmation])

  const { data: roomData, error: roomError, mutate: refreshRooms } = useSWR(
    ['rooms', userId],
    async () => {
      const [{ data: allGroups, error: groupError }, { data: memberships, error: memberError }] = await Promise.all([
        supabase.from('groups').select('id,name,description,avatar_url,created_at').order('created_at', { ascending: false }),
        supabase.from('group_members').select('group_id,role,cleared_at,last_read_at').eq('user_id', userId),
      ])
      if (groupError) throw groupError
      if (memberError) throw memberError
      const joinedById = new Map((memberships ?? []).map((item: any) => [item.group_id, item]))
      const rooms: Room[] = await Promise.all((memberships ?? []).map(async (member: any) => {
        const group = (allGroups ?? []).find((item: any) => item.id === member.group_id)
        if (!group) return null
        let count = 0
        if (member.last_read_at) {
          const { count: unreadCount, error } = await supabase.from('messages').select('id', { count: 'exact', head: true })
            .eq('group_id', group.id).gt('created_at', member.last_read_at)
          if (!error) count = unreadCount ?? 0
        }
        return { ...group, role: member.role, cleared_at: member.cleared_at, last_read_at: member.last_read_at, unread: group.id === selectedId ? 0 : count }
      })).then((items: (Room | null)[]) => items.filter((item): item is Room => item !== null))
      const discovered: DiscoverRoom[] = (allGroups ?? []).filter((group: any) => !joinedById.has(group.id))
      return { rooms, discovered }
    },
    { refreshInterval: 25000 },
  )
  const rooms = roomData?.rooms ?? []
  const discovered = roomData?.discovered ?? []
  const selectedRoom = rooms.find((room) => room.id === selectedId) ?? null

  useEffect(() => {
    if (!selectedId) return
    const channel = supabase.channel(`messages-${selectedId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `group_id=eq.${selectedId}` }, () => {
        void refreshMessages()
        void refreshRooms()
      })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
    // The active room owns this subscription; SWR revalidators are stable for this key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const { data: messages = [], error: messageError, mutate: refreshMessages } = useSWR<Message[]>(
    selectedId ? ['messages', selectedId, selectedRoom?.cleared_at] : null,
    async () => {
      const { data, error } = await supabase.from('messages')
        .select('id,author_id,content,created_at,edited_at,deleted_at')
        .eq('group_id', selectedId).order('created_at', { ascending: true }).limit(300)
      if (error) throw error
      const ids = [...new Set((data ?? []).map((item: any) => item.author_id))]
      const { data: profiles } = ids.length
        ? await supabase.from('profiles').select('id,username').in('id', ids)
        : { data: [] }
      const names = new Map((profiles ?? []).map((profile: any) => [profile.id, profile.username]))
      return (data ?? []).map((item: any) => ({ ...item, username: names.get(item.author_id) ?? 'Miembro' }))
    },
  )

  const { data: members = [], mutate: refreshMembers } = useSWR<Member[]>(
    selectedId ? ['members', selectedId] : null,
    async () => {
      const { data, error } = await supabase.from('group_members').select('user_id,role').eq('group_id', selectedId)
      if (error) throw error
      const ids = (data ?? []).map((member: any) => member.user_id)
      const { data: profiles } = ids.length
        ? await supabase.from('profiles').select('id,username').in('id', ids)
        : { data: [] }
      const names = new Map((profiles ?? []).map((profile: any) => [profile.id, profile.username]))
      return (data ?? []).map((member: any) => ({ ...member, username: names.get(member.user_id) ?? 'Miembro' }))
        .sort((a: Member, b: Member) => Number(b.role === 'admin') - Number(a.role === 'admin'))
    },
  )

  const filteredDiscover = useMemo(() => discovered.filter((group) =>
    `${group.name} ${group.description}`.toLowerCase().includes(search.toLowerCase().trim()),
  ), [discovered, search])

  useEffect(() => {
    if (!selectedId && rooms.length) setSelectedId(rooms[0].id)
    if (selectedId && !rooms.some((room) => room.id === selectedId)) setSelectedId(rooms[0]?.id ?? null)
  }, [rooms, selectedId])

  async function selectRoom(room: Room) {
    const lastReadAt = new Date().toISOString()
    const roomsToMarkRead = selectedId && selectedId !== room.id ? [selectedId, room.id] : [room.id]
    setSelectedId(room.id)
    setMobileNav(false)
    setMobileMembersOpen(false)
    const results = await Promise.all(roomsToMarkRead.map((groupId) =>
      supabase.from('group_members').update({ last_read_at: lastReadAt })
        .eq('group_id', groupId).eq('user_id', userId),
    ))
    if (results.some(({ error }) => error)) setFeedback('No se pudo actualizar el estado de lectura del grupo.')
    void refreshRooms()
  }

  async function handleSignOut() {
    setWorking(true)
    await supabase.auth.signOut()
    router.refresh()
  }

  async function createGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setFeedback('')
    const { data, error } = await supabase.rpc('create_group', {
      p_name: newGroupName.trim(), p_description: newGroupDescription.trim(),
    })
    if (error) setFeedback(error.message)
    else {
      setCreateOpen(false)
      setNewGroupName('')
      setNewGroupDescription('')
      await refreshRooms()
      setSelectedId(data)
    }
    setWorking(false)
  }

  async function joinGroup(groupId: string) {
    setWorking(true)
    setFeedback('')
    const { error } = await supabase.rpc('join_group', { p_group_id: groupId })
    if (error) setFeedback(error.message)
    else {
      await refreshRooms()
      setSelectedId(groupId)
      setSearch('')
    }
    setWorking(false)
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = messageText.trim()
    if (!content || !selectedRoom) return
    setMessageText('')
    const { error } = await supabase.from('messages').insert({ group_id: selectedRoom.id, author_id: userId, content })
    if (error) {
      setMessageText(content)
      setFeedback('No se pudo enviar el mensaje. Comprueba tu conexión e inténtalo de nuevo.')
    }
  }

  async function saveEdit(messageId: string) {
    const content = editContent.trim()
    if (!content) return
    const { error } = await supabase.from('messages').update({ content }).eq('id', messageId).eq('author_id', userId)
    if (error) setFeedback('No se pudo editar el mensaje.')
    else setEditingId(null)
  }

  function deleteMessage(messageId: string) {
    setConfirmation({
      title: 'Eliminar mensaje',
      description: 'Este mensaje se borrará para todos los miembros del grupo.',
      confirmLabel: 'Borrar mensaje',
      onConfirm: async () => {
        const { error } = await supabase.rpc('soft_delete_group_message', { p_message_id: messageId })
        if (error) setFeedback('No se pudo borrar el mensaje. Solo su autor o un administrador pueden hacerlo.')
        else await refreshMessages()
      },
    })
  }

  function clearChat() {
    if (!selectedRoom) return
    setConfirmation({
      title: 'Vaciar historial',
      description: 'Se ocultará el historial anterior solo para ti.',
      confirmLabel: 'Vaciar chat',
      onConfirm: async () => {
        const now = new Date().toISOString()
        const { error } = await supabase.from('group_members').update({ cleared_at: now, last_read_at: now })
          .eq('group_id', selectedRoom.id).eq('user_id', userId)
        if (error) setFeedback('No se pudo vaciar el historial.')
        else {
          await refreshMessages()
          await refreshRooms()
        }
      },
    })
  }

  function leaveGroup() {
    if (!selectedRoom) return
    setConfirmation({
      title: 'Salir del grupo',
      description: `¿Quieres salir de #${selectedRoom.name}?`,
      confirmLabel: 'Salir del grupo',
      onConfirm: async () => {
        const { error } = await supabase.from('group_members').delete().eq('group_id', selectedRoom.id).eq('user_id', userId)
        if (error) setFeedback('No se pudo salir del grupo.')
        else {
          setSelectedId(null)
          setMobileMembersOpen(false)
          await refreshRooms()
        }
      },
    })
  }

  async function promoteMember(member: Member) {
    const { error } = await supabase.rpc('promote_group_member', { p_group_id: selectedId, p_user_id: member.user_id })
    if (error) setFeedback('No se pudo cambiar el rol. Solo un admin del grupo puede hacerlo.')
    else {
      await refreshMembers()
      await refreshRooms()
    }
  }

  function removeMember(member: Member) {
    if (!selectedRoom) return
    setConfirmation({
      title: 'Quitar miembro',
      description: `Se quitará a ${member.username} de #${selectedRoom.name}.`,
      confirmLabel: 'Quitar miembro',
      onConfirm: async () => {
        const { error } = await supabase.rpc('remove_group_member', { p_group_id: selectedRoom.id, p_user_id: member.user_id })
        if (error) setFeedback('No se pudo sacar a este miembro.')
        else {
          await refreshMembers()
          await refreshRooms()
        }
      },
    })
  }

  function deleteGroup() {
    if (!selectedRoom || selectedRoom.role !== 'admin') return
    setConfirmation({
      title: 'Eliminar grupo',
      description: `Se eliminará #${selectedRoom.name} y todo su historial para todos los miembros. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar grupo',
      onConfirm: async () => {
        const { error } = await supabase.rpc('delete_group', { p_group_id: selectedRoom.id })
        if (error) setFeedback('No se pudo eliminar el grupo. Solo un administrador puede hacerlo.')
        else {
          setMobileMembersOpen(false)
          setSelectedId(null)
          await refreshRooms()
        }
      },
    })
  }

  async function confirmPendingAction() {
    const action = confirmation?.onConfirm
    setConfirmation(null)
    if (action) await action()
  }

  return (
    <main className="workspace-shell">
      <header className="topbar">
        <div className="brand-lockup compact"><span className="brand-mark"><MessageCircle aria-hidden="true" /></span><span>lobby<span className="brand-dot">.</span></span></div>
        <div className="topbar-center"><span className="online-pip" /> ESPACIO DE TRABAJO <span className="topbar-divider">/</span> MENSAJERÍA</div>
        <div className="topbar-user">
          <div className="user-chip"><span className="user-avatar">{initials(username)}</span><span className="user-name">{username}</span></div>
          <button className="icon-button mobile-menu" onClick={() => setMobileNav((value) => !value)} aria-label="Abrir navegación"><Menu /></button>
          <button className="signout-button" onClick={handleSignOut} disabled={working}><LogOut aria-hidden="true" /><span>Cerrar sesión</span></button>
        </div>
      </header>

      <div className="workspace-grid">
        {(mobileNav || mobileMembersOpen) && <button type="button" className="mobile-panel-backdrop" aria-label="Cerrar panel" onClick={() => { setMobileNav(false); setMobileMembersOpen(false) }} />}
        <aside className={`left-sidebar ${mobileNav ? 'mobile-open' : ''}`} aria-label="Navegación de grupos">
          <div className="sidebar-heading"><div><p className="eyebrow">TU ESPACIO</p><h2>Conversaciones</h2></div><button className="icon-button add-button" aria-label="Crear grupo" onClick={() => setCreateOpen((value) => !value)}><Plus /></button></div>
          {createOpen && <form className="create-group-form" onSubmit={createGroup}>
            <div className="create-title"><strong>Nuevo grupo</strong><button type="button" className="icon-button tiny" onClick={() => setCreateOpen(false)} aria-label="Cerrar"><X /></button></div>
            <input aria-label="Nombre del grupo" required minLength={2} maxLength={80} placeholder="Nombre del grupo" value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} />
            <textarea aria-label="Descripción del grupo" maxLength={280} placeholder="Una breve descripción" value={newGroupDescription} onChange={(event) => setNewGroupDescription(event.target.value)} />
            <button className="primary-button small-button" type="submit" disabled={working}>Crear grupo</button>
          </form>}

          <div className="section-label"><span>TUS GRUPOS</span><span className="count-label">{rooms.length.toString().padStart(2, '0')}</span></div>
          <div className="room-list">
            {rooms.map((room) => <button key={room.id} className={`room-item ${selectedRoom?.id === room.id ? 'selected' : ''}`} onClick={() => void selectRoom(room)}>
              <GroupAvatar room={room} /><span className="room-copy"><strong>{room.name}</strong><small>{room.description || 'Conversación de grupo'}</small></span>
              {room.unread > 0 && <span className="unread-badge" aria-label={`${room.unread} mensajes no leídos`}>{room.unread > 9 ? '9+' : room.unread}</span>}
            </button>)}
            {!rooms.length && <div className="sidebar-empty"><MessageCircle aria-hidden="true" /><p>Aún no estás en ningún grupo.</p><span>Descubre una conversación o crea una nueva.</span></div>}
          </div>

          <div className="discover-block">
            <div className="section-label"><span>DESCUBRIR GRUPOS</span><Compass aria-hidden="true" /></div>
            <label className="search-box"><Search aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar grupos" aria-label="Buscar grupos" /></label>
            <div className="discover-list">
              {filteredDiscover.slice(0, 8).map((group) => <div className="discover-item" key={group.id}><span className="discover-icon"><Hash aria-hidden="true" /></span><span className="discover-copy"><strong>{group.name}</strong><small>{group.description || 'Grupo abierto'}</small></span><button className="join-button" disabled={working} onClick={() => void joinGroup(group.id)} aria-label={`Unirme a ${group.name}`}><Plus /></button></div>)}
              {search && filteredDiscover.length === 0 && <p className="empty-search">No encontramos grupos con ese nombre.</p>}
              {!search && filteredDiscover.length === 0 && <p className="empty-search">No hay otros grupos para mostrar.</p>}
            </div>
            <button className="create-text-button" onClick={() => setCreateOpen((value) => !value)}><Plus aria-hidden="true" /> Crear un grupo nuevo</button>
          </div>
          <div className="sidebar-bottom"><span className="workspace-status"><span className="online-pip" /> Supabase Realtime activo</span><button className="help-link" aria-label="Información de ayuda"><CircleHelp /></button></div>
        </aside>

        <section className="chat-column" aria-label="Conversación">
          {selectedRoom ? <>
            <div className="chat-header">
              <button type="button" className="chat-title-wrap room-info-trigger" onClick={() => setMobileMembersOpen(true)} aria-label={`Ver miembros de ${selectedRoom.name}`}><GroupAvatar room={selectedRoom} className="large" /><span className="room-info-copy"><span className="chat-title-line"><strong>{selectedRoom.name}</strong><span className="private-pill"><span className="online-pip" /> EN VIVO</span></span><span className="chat-subtitle">{selectedRoom.description || 'Conversación de grupo'} <span className="title-separator">·</span> {members.length} miembros</span></span></button>
              <details className="room-menu"><summary className="icon-button" aria-label="Acciones del grupo"><MoreHorizontal /></summary><div className="menu-popover"><button onClick={() => void clearChat()}><Trash2 /> Vaciar chat para mí</button>{selectedRoom.role === 'admin' && <button className="danger-action" onClick={() => void deleteGroup()}><Trash2 /> Eliminar grupo</button>}<button className="danger-action" onClick={() => void leaveGroup()}><ArrowRight /> Salir del grupo</button></div></details>
            </div>
            <div className="chat-feed" aria-live="polite" aria-relevant="additions text">
              <div className="feed-date"><span /> <span>AHORA EN #{selectedRoom.name.toUpperCase()}</span> <span /></div>
              {messageError && <p className="inline-error">No se pudieron cargar los mensajes. {messageError.message}</p>}
              {!messageError && messages.length === 0 && <div className="message-empty"><span className="empty-mark"><MessageCircle aria-hidden="true" /></span><h2>La conversación empieza aquí.</h2><p>Comparte una idea, una pregunta o simplemente un saludo.</p></div>}
              {messages.map((message, index) => {
                const own = message.author_id === userId
                const previous = messages[index - 1]
                const showAuthor = !previous || previous.author_id !== message.author_id
                return <article className={`message-row ${own ? 'own-message' : ''} ${showAuthor ? 'new-author' : ''}`} key={message.id}>
                  {!own && <span className="message-avatar">{showAuthor ? initials(message.username) : ''}</span>}
                  <div className="message-body">
                    {showAuthor &&
                      <div className="message-meta">
                        <strong>{own ? 'Tú' : message.username}</strong>
                        {/* <time dateTime={message.created_at}>{dateLabel(message.created_at)}</time> */}
                        {message.edited_at && !message.deleted_at &&
                          <span className="edited-label">editado</span>
                        }
                      </div>
                    }
                    {message.deleted_at
                      ? <p className="message-bubble deleted-message" aria-label="Mensaje eliminado">Este mensaje fue eliminado por el usuario o el administrador.</p>
                      : editingId === message.id
                        ? <div className="edit-message">
                          <textarea aria-label="Editar mensaje" maxLength={4000} value={editContent} onChange={(event) => setEditContent(event.target.value)} />
                          <div>
                            <button className="text-button" onClick={() => setEditingId(null)}>
                              Cancelar
                            </button>
                            <button className="primary-button small-button" onClick={() => void saveEdit(message.id)}>Guardar</button>
                          </div>
                        </div>
                        : <div className="message-line">
                          <p className="message-bubble">
                            {message.content}
                          </p>
                          {(own || selectedRoom.role === 'admin')
                            ? <details className="message-actions">
                              <summary aria-label="Acciones del mensaje">
                                <MoreHorizontal />
                                <time className="own-time" dateTime={message.created_at}>
                                  {dateLabel(message.created_at)}
                                </time>
                              </summary>
                              <div className="menu-popover">
                                {own
                                  && <button onClick={() => { setEditingId(message.id); setEditContent(message.content) }}><Pencil />
                                    Editar
                                  </button>}
                                <button className="danger-action" onClick={() => void deleteMessage(message.id)}>
                                  <Trash2 />
                                  Borrar para todos
                                </button>
                              </div>
                            </details>
                            : <time className="own-time" dateTime={message.created_at}>
                              {dateLabel(message.created_at)}
                            </time>}
                        </div>}
                  </div>
                  {/* {own && !showAuthor
                    && <time className="own-time" dateTime={message.created_at}>
                      {dateLabel(message.created_at)}
                    </time>
                  } */}
                </article>
              })}
              {feedback && <p className="inline-error" role="status">{feedback}<button onClick={() => setFeedback('')} aria-label="Cerrar aviso"><X /></button></p>}
            </div>
            <form className="composer" onSubmit={sendMessage}>
              <div className="composer-box"><textarea aria-label={`Escribe en ${selectedRoom.name}`} placeholder={`Escribe algo en #${selectedRoom.name}`} value={messageText} maxLength={4000} onChange={(event) => setMessageText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); event.currentTarget.form?.requestSubmit() } }} /><div className="composer-bottom"><span>Intro para enviar <span className="keycap">⇧</span> + Intro para nueva línea</span><span className="char-count">{messageText.length}/4000</span><button className="send-button" type="submit" disabled={!messageText.trim()} aria-label="Enviar mensaje"><Send /></button></div></div>
            </form>
          </> : <div className="no-room"><div className="no-room-icon"><MessageCircle aria-hidden="true" /></div><p className="eyebrow">UN LUGAR PARA CONECTAR</p><h1>{rooms.length ? 'Elige una conversación.' : 'Encuentra tu primer grupo.'}</h1><p>{rooms.length ? 'Selecciona un grupo en la barra lateral para ver los mensajes.' : 'Únete a un grupo abierto o crea uno para empezar.'}</p><button className="primary-button" onClick={() => setCreateOpen(true)}><Plus /> Crear un grupo</button><button className="mobile-discover-link" onClick={() => setMobileNav(true)}>Descubrir grupos <ArrowRight /></button></div>}
          {roomError && <p className="inline-error page-error">No se pudo conectar con Supabase. {roomError.message}</p>}
          <div className="chat-footer"><span>Los mensajes se sincronizan en tiempo real</span><span className="footer-actions"><Settings2 aria-hidden="true" /> Lobby workspace</span></div>
        </section>

        <aside className={`members-sidebar ${mobileMembersOpen ? 'mobile-members-open' : ''}`} aria-label="Miembros del grupo">
          {selectedRoom ? <>
            <div className="members-head"><div><p className="eyebrow">EL GRUPO</p><h2>Miembros <span>{members.length}</span></h2></div><button className="icon-button member-panel-close" onClick={() => setMobileMembersOpen(false)} aria-label="Cerrar miembros"><X /></button></div>
            <div className="group-about"><span className="about-icon"><Users aria-hidden="true" /></span><p>{selectedRoom.description || 'Un espacio para conversar y compartir con el grupo.'}</p><div className="group-stats"><span><strong>{members.length}</strong> miembros</span><span><strong>{selectedRoom.role === 'admin' ? 'Admin' : 'Miembro'}</strong> tu rol</span></div></div>
            <div className="member-section"><div className="section-label"><span>PERSONAS</span><span>{members.length.toString().padStart(2, '0')}</span></div>
              {members.map((member) => <div className="member-item" key={member.user_id}><span className="member-avatar">{initials(member.username)}</span><span className="member-copy"><strong>{member.username}{member.user_id === userId ? ' (tú)' : ''}</strong><small>{member.role === 'admin' ? 'Administrador' : 'Miembro'}</small></span>
                {member.role === 'admin' && <span className="admin-badge"><ShieldCheck aria-hidden="true" /> ADMIN</span>}{selectedRoom.role === 'admin' && member.user_id !== userId && <span className="member-admin-actions">{member.role !== 'admin' && <button className="promote-button" onClick={() => void promoteMember(member)} title={`Hacer admin a ${member.username}`} aria-label={`Hacer admin a ${member.username}`}><ShieldCheck aria-hidden="true" /></button>}<button className="remove-member-button" onClick={() => void removeMember(member)} title={`Sacar a ${member.username}`} aria-label={`Sacar a ${member.username}`}><Trash2 aria-hidden="true" /></button></span>}
              </div>)}
            </div>
            <div className="members-note"><ShieldCheck aria-hidden="true" /><p>{selectedRoom.role === 'admin' ? 'Como administrador, puedes asignar roles y moderar el grupo.' : 'Solo los administradores pueden asignar roles y moderar el grupo.'}</p></div>
          </> : <div className="members-empty"><Users aria-hidden="true" /><p>Los detalles del grupo aparecerán aquí.</p></div>}
          <button className="member-invite" onClick={() => { setMobileMembersOpen(false); setMobileNav(true); document.querySelector<HTMLInputElement>('.search-box input')?.focus() }}><Plus aria-hidden="true" /> Descubrir grupos</button>

        </aside>
      </div>
      <dialog
        ref={confirmationDialogRef}
        className="confirmation-dialog"
        aria-labelledby="confirmation-title"
        aria-describedby="confirmation-description"
        onCancel={(event) => { event.preventDefault(); setConfirmation(null) }}
        onClick={(event) => { if (event.target === event.currentTarget) setConfirmation(null) }}
      >
        {confirmation && <div className="confirmation-content">
          <p className="eyebrow">CONFIRMACIÓN</p>
          <h2 id="confirmation-title">{confirmation.title}</h2>
          <p id="confirmation-description">{confirmation.description}</p>
          <div className="confirmation-actions">
            <button type="button" className="text-button" onClick={() => setConfirmation(null)}>Cancelar</button>
            <button type="button" className="primary-button confirmation-danger" onClick={() => void confirmPendingAction()}>{confirmation.confirmLabel}</button>
          </div>
        </div>}
      </dialog>
    </main>
  )
}
