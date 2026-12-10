import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { siteSession, siteSessionStorage } from '@/integrations/supabase/siteSession';

export function SiteSessionControl() {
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

  return <Dialog open={open} onOpenChange={next => { if (!busy) { setOpen(next); setError(''); } }}>
    <DialogTrigger asChild><Button type="button" size="sm" variant="outline">Entrar</Button></DialogTrigger>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <DialogTitle>Entrar no Contas em Dia</DialogTitle>
        <DialogDescription>Use sua conta do Nilo. Os Pix aparecem junto dos boletos se sua conta já tiver acesso.</DialogDescription>
      </DialogHeader>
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
    </DialogContent>
  </Dialog>;
}
