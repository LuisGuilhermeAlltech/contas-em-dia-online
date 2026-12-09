import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { siteSession } from '@/integrations/supabase/siteSession';

export function SiteSessionGate({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [access, setAccess] = useState<{ user: string; allowed: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const userId = session?.user.id;
  useEffect(() => {
    const { data } = siteSession.auth.onAuthStateChange((_event, next) => {
      if (!next) queries.removeQueries({ queryKey: ['pix-unificado'] });
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [queries]);

  useEffect(() => {
    const controller = new AbortController();
    setAccess(null);
    if (!userId) return;
    void (async () => {
      try {
        const result = await siteSession.rpc('contas_pix_acesso').abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        setAccess({
          user: userId,
          allowed: !result.error && result.data === true,
          error: result.error ? 'Não consegui verificar seu acesso agora.' :
            result.data !== true ? 'Esta conta não tem acesso ao Contas em Dia.' : '',
        });
      } catch {
        if (!controller.signal.aborted) setAccess({
          user: userId, allowed: false, error: 'Não consegui verificar seu acesso agora.',
        });
      }
    })();
    return () => controller.abort();
  }, [userId, revision]);

  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const form = e.currentTarget;
    setError('');
    setBusy(true);
    try {
      const r = await siteSession.auth.signInWithPassword({
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      });
      if (r.error) setError('Não consegui entrar. Confira seu e-mail e senha do Nilo.');
      else form.reset();
    } catch {
      setError('Não consegui entrar agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    setError('');
    try {
      const r = await siteSession.auth.signOut({ scope: 'local' });
      if (r.error) setError('Não consegui sair. Tente novamente.');
    } catch {
      setError('Não consegui sair. Tente novamente.');
    }
  }

  if (userId && access?.user === userId && access.allowed) return <>{children}</>;

  return <main className="min-h-screen bg-background p-5 grid place-items-center">
    <section className="w-full max-w-md rounded-lg border bg-card p-6 space-y-4">
      <h1 className="text-2xl font-bold">Contas em Dia</h1>
      {session === undefined && <p role="status">Verificando sessão…</p>}
      {session === null && <form onSubmit={enter} className="space-y-3">
        <p>Entre uma vez com sua conta do Nilo para ver Pix e boletos juntos.</p>
        <label className="block space-y-1"><span>E-mail</span><Input autoComplete="username" name="email" type="email" required /></label>
        <label className="block space-y-1"><span>Senha</span><Input autoComplete="current-password" name="password" type="password" required /></label>
        <Button type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar no Contas em Dia'}</Button>
      </form>}
      {session && access?.user !== userId && <p role="status">Verificando acesso…</p>}
      {session && access?.user === userId && !access?.allowed && <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => { setAccess(null); setRevision(v => v + 1); }}>Tentar novamente</Button>
        <Button type="button" variant="ghost" onClick={leave}>Trocar de conta</Button>
      </div>}
      {(error || (session && access?.user === userId && access.error)) &&
        <p role="alert" className="text-sm text-destructive">{error || access?.error}</p>}
    </section>
  </main>;
}
