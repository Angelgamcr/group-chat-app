import { AuthScreen } from '@/components/auth-screen'
import { MessagingWorkspace } from '@/components/messaging-workspace'
import { createClient } from '@/lib/supabase/server'

export default async function Page() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return <AuthScreen />

  const { data: profile } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', user.id)
    .maybeSingle()

  const username = profile?.username ?? user.user_metadata?.username ?? user.email?.split('@')[0] ?? 'miembro'
  return <MessagingWorkspace userId={user.id} email={user.email ?? ''} username={username} />
}
