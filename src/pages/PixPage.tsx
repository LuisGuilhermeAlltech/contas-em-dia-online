import { useEffect, useState, type FormEvent } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { pixUrl, pixPublishableKey } from '@/integrations/supabase/pixConfig';

type Pix = { id: string; area: string; recebedor: string; centavos: number; cobranca: string; pago_em: string | null };
export const pix = createClient(pixUrl, pixPublishableKey, {
  auth: { storage: sessionStorage, storageKey: 'contas-em-dia-pix', detectSessionInUrl: false },
});
const areas = [['lider','Grupo Líder'],['alltech','AllTech'],['pessoal','Luis Guilherme']];
const money = (n: number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Fortaleza'}).format(new Date());
const formatDate = (iso: string) => iso.split('-').reverse().join('/');
const errorText = 'Não consegui consultar os Pix agora. Tente novamente e não considere o saldo como zerado.';

export default function PixPage({ initialArea = 'todas' }: { initialArea?: string } = {}) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready,setReady] = useState(false);
  const [rows,setRows] = useState<Pix[] | null>(null);
  const [authorized,setAuthorized] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [selected,setSelected] = useState(initialArea);
  const [paid,setPaid] = useState(false);
  const [newOpen,setNewOpen] = useState(false);
  const [settle,setSettle] = useState<Pix | null>(null);
  function refresh() { setRows(null); setError(''); setRevision(v=>v+1); }
  const [revision,setRevision] = useState(0);
  useEffect(()=>{
    const { data } = pix.auth.onAuthStateChange((_event, next)=>{setSession(next);setReady(true);});
    return () => data.subscription.unsubscribe();
  },[]);
  const userId = session?.user.id;
  useEffect(()=>{
    setAuthorized(false); setRows(null);
    if (!userId) return;
    let active = true;
    async function load() {
      const access = await pix.rpc('contas_pix_acesso');
      if (!active) return;
      if (access.error || access.data !== true) {
        setError(access.error ? errorText : 'Esta conta do Nilo não tem acesso aos Pix.');
        return;
      }
      const result = await pix.rpc('contas_pix_listar').abortSignal(controller.signal);
      if (!active) return;
      setAuthorized(true);
      if (result.error || !Array.isArray(result.data)) setError(errorText);
      else setRows(result.data as Pix[]);
    }
    const controller = new AbortController();
    load().catch(()=>{if(active) setError(errorText);});
    return ()=>{active=false;controller.abort();};
  },[userId,revision]);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const f = new FormData(e.currentTarget); const form = e.currentTarget;
    setBusy(true); setError('');
    try {
      const {error} = await pix.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('senha'))});
      if (error) setError('Não consegui entrar. Confira seu e-mail e senha do Nilo.');
      else form.reset();
    } catch {setError('Não consegui entrar agora. Tente novamente.');} finally {setBusy(false);}
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || !authorized) return;
    const f = new FormData(e.currentTarget);
    const [whole, fraction=''] = String(f.get('valor')).trim().replace(',','.').split('.');
    const centavos = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
    const item = {area:String(f.get('area')),recebedor:String(f.get('recebedor')).trim(),centavos,cobranca:String(f.get('data'))};
    if (!Number.isSafeInteger(centavos) || centavos <= 0 || !item.recebedor) { setError('Informe um recebedor e um valor válido.'); return; }
    setBusy(true);setError('');
    try {
      const r=await pix.from('contas_pix_privados').insert(item);
      if(r.error) setError('Não foi possível salvar. Atualize a lista antes de tentar de novo.');
      else {setNewOpen(false);setSelected(initialArea);setPaid(false);refresh();}
    } catch {setError('Não foi possível confirmar o registro. Confira a lista.');} finally {setBusy(false);}
  }

  async function baixa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || !settle || !authorized) return;
    const f=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try {
      const r=await pix.from('contas_pix_privados').update({pago_em:String(f.get('pago_em'))}).eq('id',settle.id).is('pago_em',null).select('id').maybeSingle();
      if(r.error || !r.data) setError('Não foi possível confirmar a baixa. Atualize a lista antes de tentar de novo.');
      else {setSettle(null);refresh();}
    } catch {setError('Não foi possível confirmar a baixa. Confira a lista.');} finally {setBusy(false);}
  }

  const visible = (rows || []).filter(r=>(selected==='todas'||r.area===selected) && !!r.pago_em===paid);
  const showData = !!session && authorized;
  return <section className="mx-auto max-w-5xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-2xl font-bold">Pagamentos Pix</h2>
      <p className="text-sm text-muted-foreground">Controle separado dos boletos. Dar baixa aqui não faz um pagamento.</p></div>
      {session && <Button variant="outline" onClick={async()=>{const r=await pix.auth.signOut({scope:'local'}); if(r.error) setError('Não consegui sair. Tente novamente.'); else {setNewOpen(false);setSettle(null);setRows(null);setError('');}}}>Sair da área Pix</Button>}
    </div>
    {!ready && <p role="status">Verificando acesso…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {ready && !session && <form onSubmit={login} className="max-w-md space-y-3 rounded-lg border bg-card p-4">
      <p className="font-medium">Entre com sua conta do Nilo</p>
      <label className="block space-y-1"><span>E-mail</span><Input name="email" autoComplete="username" type="email" required /></label>
      <label className="block space-y-1"><span>Senha</span><Input name="senha" autoComplete="current-password" type="password" required /></label>
      <Button disabled={busy} type="submit">{busy?'Entrando…':'Entrar'}</Button>
    </form>}
    {session && !authorized && !error && <p role="status">Carregando Pix…</p>}
    {session && error && <Button variant="outline" onClick={refresh}>Atualizar lista</Button>}
    {showData && <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Área<select className="rounded border bg-background p-2" value={selected} onChange={e=>setSelected(e.target.value)}><option value="todas">Todas</option>{areas.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <div className="flex gap-1"><Button variant={!paid?'default':'outline'} onClick={()=>setPaid(false)}>Pendentes</Button><Button variant={paid?'default':'outline'} onClick={()=>setPaid(true)}>Pagos</Button></div>
        <Button variant="outline" onClick={()=>setNewOpen(v=>!v)}>{newOpen?'Fechar cadastro':'Novo Pix'}</Button>
      </div>
      {newOpen && <form onSubmit={save} className="grid gap-2 rounded-lg border p-4 sm:grid-cols-2">
        <label>Recebedor<Input name="recebedor" maxLength={160} required /></label>
        <label>Valor (R$)<Input name="valor" inputMode="decimal" pattern="[0-9]{1,7}([,.][0-9]{1,2})?" placeholder="100,00" required /></label>
        <label>Data da cobrança<Input name="data" type="date" required defaultValue={today()} /></label>
        <label className="grid gap-1">Área<select className="rounded border bg-background p-2" name="area" defaultValue={selected==='todas'?'lider':selected}>{areas.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <Button disabled={busy} type="submit">Salvar Pix pendente</Button>
      </form>}
      {settle && <form onSubmit={baixa} className="space-y-2 rounded-lg border p-4">
        <p>Registrar pagamento de <strong>{settle.recebedor}</strong>, {money(settle.centavos)}?</p>
        <label className="block max-w-xs">Data do pagamento<Input type="date" max={today()} defaultValue={today()} name="pago_em" required /></label>
        <div className="flex gap-2"><Button disabled={busy} type="submit">Confirmar baixa</Button><Button disabled={busy} type="button" variant="outline" onClick={()=>setSettle(null)}>Cancelar</Button></div>
      </form>}
      {rows && <><p className="font-semibold">{visible.length} {paid?'pagos':'pendentes'} · {money(visible.reduce((acc,r)=>acc+r.centavos,0))}</p>
      <ul className="grid gap-2">{visible.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3"><div><strong>{r.recebedor}</strong><p className="text-sm text-muted-foreground">{areas.find(([id])=>id===r.area)?.[1]} · Cobrança {formatDate(r.cobranca)}{r.pago_em?' · Pago em '+formatDate(r.pago_em):''}</p></div><div className="flex flex-wrap items-center gap-3"><span className="font-semibold tabular-nums">{money(r.centavos)}</span>{!r.pago_em && <Button variant="outline" size="sm" onClick={()=>setSettle(r)}>Dar baixa</Button>}</div></li>)}</ul>
      {!visible.length && <p>Nenhum Pix {paid?'pago':'pendente'} nesta área.</p>}</>}
      {!rows && !error && <p role="status">Carregando Pix…</p>}
    </>}
  </section>;
}
