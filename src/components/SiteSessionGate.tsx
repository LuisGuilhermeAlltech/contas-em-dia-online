import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { siteSession, siteSessionStorage } from '@/integrations/supabase/siteSession';

export function SiteSessionGate({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const previousUser = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const { data } = siteSession.auth.onAuthStateChange((_event, next) => {
      const nextUser = next?.user.id ?? null;
      const wasLoggedIn = !!previousUser.current;
      if (wasLoggedIn && previousUser.current !== nextUser) queries.clear();
      previousUser.current = nextUser;
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [queries]);

  const userId = session?.user.id;
  const acesso = useQuery({
    queryKey: ['site-owner-access', userId],
    enabled: !!userId,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await siteSession.rpc('contas_pix_acesso').abortSignal(signal);
      if (result.error) throw new Error('Não consegui confirmar seu acesso.');
      return result.data === true;
    },
  });

  if (session && acesso.data === true && !acesso.isError) return <>{children}</>;

  return <main className="min-h-screen grid place-items-center bg-background px-4 py-10">
    <section aria-labelledby="site-login-title" className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-sm">
      <h1 id="site-login-title" className="text-2xl font-semibold">Contas em Dia</h1>
      {session === undefined || (session && acesso.isPending) ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">Verificando seu acesso…</p>
      ) : session ? (
        <div className="mt-3 space-y-3">
          <p role="alert" className="text-sm text-destructive">{acesso.isError
            ? 'Não consegui confirmar seu acesso. Tente novamente.'
            : 'Esta conta não tem acesso ao portal. Saia e entre com a conta autorizada.'}</p>
          {acesso.isError && <Button type="button" disabled={acesso.isFetching} onClick={() => void acesso.refetch()}>Tentar novamente</Button>}
          <SiteSessionControl />
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-muted-foreground">Entre uma vez com sua conta de sempre para ver Pix, boletos e outras contas juntos.</p>
          <SiteSessionControl embedded />
        </div>
      )}
    </section>
  </main>;
}

export function SiteSessionControl({ embedded = false }: { embedded?: boolean }) {
  const queries = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latestUser = useRef<string>();
  useEffect(() => {
    const { data } = siteSession.auth.onAuthStateChange((_event, next) => {
      const previous = latestUser.current;
      latestUser.current = next?.user.id;
      if (previous && previous !== latestUser.current) {
        queries.removeQueries({ queryKey: ['pix-unificado', previous] });
      }
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, [queries]);

  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const fields = new FormData(form);
    setError('');
    setBusy(true);
    siteSessionStorage.chooseForLogin(fields.has('rememberDevice'));
    try {
      const result = await siteSession.auth.signInWithPassword({
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      });
      if (result.error) setError('Não consegui entrar. Confira seu e-mail e senha do Nilo.');
      else { form.reset(); setOpen(false); }
    } catch {
      setError('Não consegui entrar agora. Tente novamente.');
    } finally {
      siteSessionStorage.finishLogin();
      setBusy(false);
    }
  }

  async function leave() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await siteSession.auth.signOut({ scope: 'local' });
      if (result.error) setError('Não consegui sair. Tente novamente.');
    } catch {
      setError('Não consegui sair. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  if (session === undefined) return null;
  if (session) return <div>
    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={leave}>Sair</Button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;

  const loginForm = (
      <form onSubmit={enter} className="space-y-3">
        <label className="block space-y-1"><span>E-mail</span><Input autoComplete="username" name="email" type="email" required /></label>
        <label className="block space-y-1"><span>Senha</span><Input autoComplete="current-password" name="password" type="password" required /></label>
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm">
            <input name="rememberDevice" type="checkbox" aria-describedby="remember-device-help" />
            Manter conectado neste dispositivo
          </label>
          <p id="remember-device-help" className="text-xs text-muted-foreground">Use só em um dispositivo pessoal, não no computador compartilhado da loja.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
  );
  if (embedded) return loginForm;

  return <Dialog open={open} onOpenChange={next => { if (!busy) { setOpen(next); setError(''); } }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline">Entrar</Button></DialogTrigger>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <DialogTitle>Entrar no Contas em Dia</DialogTitle>
        <DialogDescription>Use a mesma conta do portal.</DialogDescription>
      </DialogHeader>
      {loginForm}
    </DialogContent>
  </Dialog>;
}
