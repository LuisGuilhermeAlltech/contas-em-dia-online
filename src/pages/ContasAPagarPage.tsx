import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Plus, Pencil, Trash2, DollarSign, Eye, Paperclip, FileCheck, RotateCcw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useAppStore } from '@/store/appStore';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { getTodayLocalISODate } from '@/lib/date';
import { isContaEmAberto, normalizeContaStatus } from '@/lib/finance';
import { toast } from 'sonner';
import MultiVencimentosForm, { Vencimento } from '@/components/contas/MultiVencimentosForm';
import { ComprovanteUpload } from '@/components/contas/ComprovanteUpload';
import { ComprovanteViewer } from '@/components/contas/ComprovanteViewer';
import { useComprovantes } from '@/hooks/useComprovantes';
import { useSelectedCompanyScope } from '@/hooks/useEmpresas';
import PixPage, { pix } from './PixPage';

type ClasseConta = 'boleto' | 'imposto' | 'outros';
type ContaView = Tables<'contas_view'> & { classe_pagamento?: ClasseConta | null };
type Pagamento = Tables<'pagamentos'>;
type Fornecedor = Tables<'fornecedores'>;

const FORNECEDOR_NONE = '__sem_fornecedor__';
const fornecedorSelectColumns = 'id, nome, empresa, observacao, created_at';

const normalizeFornecedorNome = (nome: string) =>
  nome.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

const loadFornecedoresPorEmpresa = async (empresaSlug: string): Promise<Fornecedor[]> => {
  if (!empresaSlug) return [];

  const { data, error } = await supabase
    .from('fornecedores')
    .select(fornecedorSelectColumns)
    .eq('empresa', empresaSlug)
    .order('nome', { ascending: true });

  if (error) throw error;
  return (data || []) as Fornecedor[];
};

const loadFornecedoresPorEmpresas = async (empresaSlugs: string[]): Promise<Fornecedor[]> => {
  const uniqueSlugs = Array.from(new Set(empresaSlugs.filter(Boolean)));
  if (!uniqueSlugs.length) return [];

  let query = supabase
    .from('fornecedores')
    .select(fornecedorSelectColumns)
    .order('nome', { ascending: true });

  query = uniqueSlugs.length === 1
    ? query.eq('empresa', uniqueSlugs[0])
    : query.in('empresa', uniqueSlugs);

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as Fornecedor[];
};

interface FornecedorPickerProps {
  empresaSlug: string;
  value: string;
  onValueChange: (fornecedorId: string) => void;
}

function FornecedorPicker({ empresaSlug, value, onValueChange }: FornecedorPickerProps) {
  const queryClient = useQueryClient();
  const [adicionando, setAdicionando] = useState(false);
  const [novoFornecedorNome, setNovoFornecedorNome] = useState('');

  const { data: fornecedores = [], isLoading } = useQuery<Fornecedor[]>({
    queryKey: ['fornecedores', empresaSlug],
    queryFn: () => loadFornecedoresPorEmpresa(empresaSlug),
    enabled: Boolean(empresaSlug),
    staleTime: 1000 * 60 * 10,
  });

  const adicionarFornecedorMutation = useMutation({
    mutationFn: async ({ nome, empresa }: { nome: string; empresa: string }) => {
      const nomeLimpo = nome.trim().replace(/\s+/g, ' ');
      if (!nomeLimpo || !empresa) {
        throw new Error('Dados invalidos');
      }

      const existentes = await loadFornecedoresPorEmpresa(empresa);
      const fornecedorExistente = existentes.find(
        (fornecedor) => normalizeFornecedorNome(fornecedor.nome) === normalizeFornecedorNome(nomeLimpo)
      );

      if (fornecedorExistente) {
        return fornecedorExistente;
      }

      const { data, error } = await supabase
        .from('fornecedores')
        .insert({ nome: nomeLimpo, empresa })
        .select(fornecedorSelectColumns)
        .single();

      if (error) throw error;
      return data as Fornecedor;
    },
    onSuccess: (fornecedor) => {
      queryClient.setQueryData<Fornecedor[]>(
        ['fornecedores', fornecedor.empresa],
        (current = []) => {
          if (current.some((item) => item.id === fornecedor.id)) return current;
          return [...current, fornecedor].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        }
      );
      onValueChange(fornecedor.id);
      setNovoFornecedorNome('');
      setAdicionando(false);
      toast.success('Fornecedor salvo');
    },
    onError: () => {
      toast.error('Erro ao salvar fornecedor');
    },
  });

  const handleAdicionarFornecedor = () => {
    adicionarFornecedorMutation.mutate({ nome: novoFornecedorNome, empresa: empresaSlug });
  };

  const fornecedorValue = value || FORNECEDOR_NONE;
  const salvarFornecedorDisabled =
    !empresaSlug || !novoFornecedorNome.trim() || adicionarFornecedorMutation.isPending;

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Label>Fornecedor</Label>
          <Select
            value={fornecedorValue}
            onValueChange={(selected) =>
              onValueChange(selected === FORNECEDOR_NONE ? '' : selected)
            }
            disabled={!empresaSlug || isLoading}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={FORNECEDOR_NONE}>Sem fornecedor</SelectItem>
              {fornecedores.map((fornecedor) => (
                <SelectItem key={fornecedor.id} value={fornecedor.id}>
                  {fornecedor.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setAdicionando((current) => !current)}
          disabled={!empresaSlug}
          aria-label="Adicionar fornecedor"
          title="Adicionar fornecedor"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>

      {adicionando && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Input
            value={novoFornecedorNome}
            onChange={(event) => setNovoFornecedorNome(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (!salvarFornecedorDisabled) handleAdicionarFornecedor();
              }
            }}
            placeholder="Nome do fornecedor"
            disabled={adicionarFornecedorMutation.isPending}
          />
          <Button
            type="button"
            onClick={handleAdicionarFornecedor}
            disabled={salvarFornecedorDisabled}
          >
            {adicionarFornecedorMutation.isPending ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>
      )}
    </div>
  );
}

interface ContaFormData {
  descricao: string;
  classe_pagamento?: ClasseConta | null;
  valor_original: string;
  data_vencimento: string;
  codigo_barras: string;
  fornecedor_id: string;
}

interface CriarContaPayload extends ContaFormData {
  empresaSlug: string;
  empresaId: string;
  vencimentos?: Vencimento[];
}

type PixLinha = { id: string; area: string; recebedor: string; cobranca: string; centavos: number; pago_em: string | null };
type Meio = 'pix' | 'boleto' | 'imposto' | 'outros';
const meios = { pix:'Pix', boleto:'Boleto', imposto:'Imposto', outros:'Outros' };
const normalizarBusca = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const classificar = (conta: ContaView): Meio => {
  if (conta.classe_pagamento) return conta.classe_pagamento;
  const forma = normalizarBusca(conta.forma_pagamento || '');
  const original = (conta.descricao || '') + ' ' + (conta.fornecedor_nome || '');
  const nome = normalizarBusca(original);
  if (forma === 'imposto' || /\bDAS\b/.test(original) || /^das\b/.test(nome) || /\b(imposto[s]?|tributo[s]?|darf|dctfweb|icms|fgts|inss|gnre|iptu|ipva|simples nacional)\b/.test(nome)) return 'imposto';
  if (forma === 'pix' || /^pix(?:\s|:|-|$)/.test(nome)) return 'pix';
  if (forma === 'boleto' || /\bboleto[s]?\b/.test(nome) || /^(\d{44}|\d{47}|\d{48})$/.test((conta.codigo_barras || '').replace(/\D/g,''))) return 'boleto';
  return 'outros';
};

export default function ContasAPagarPage() {
  const queryClient = useQueryClient();
  const { selectedCompanyId } = useAppStore();
  const {
    selectedOption,
    selectedCompanySlugs,
    stores,
    slugToName,
    isGroupSelection,
  } = useSelectedCompanyScope(selectedCompanyId);

  const [meio, setMeio] = useState<'todos' | Meio>(()=>new URLSearchParams(window.location.search).get('aba')==='pix'?'pix':'todos');
  const [pixUser, setPixUser] = useState<string | null>(null);
  const [pixModal, setPixModal] = useState(false);
  const [pixBaixa, setPixBaixa] = useState<PixLinha | null>(null);
  const [pixData, setPixData] = useState('');
  useEffect(()=>{
    const {data}=pix.auth.onAuthStateChange((_event,s)=>setPixUser(s?.user.id || null));
    return ()=>data.subscription.unsubscribe();
  },[]);
  const {data: pixRows, isError: pixError, isLoading: pixLoading, refetch: recarregarPix} = useQuery<PixLinha[]>({
    queryKey:['pix-unificado',pixUser],
    enabled:!!pixUser,
    staleTime:0,
    queryFn: async ({signal})=>{
      const acesso=await pix.rpc('contas_pix_acesso').abortSignal(signal);
      if(acesso.error || acesso.data!==true) throw new Error('Acesso Pix indisponível');
      const resultado=await pix.rpc('contas_pix_listar').abortSignal(signal);
      if(resultado.error || !Array.isArray(resultado.data)) throw new Error('Lista Pix indisponível');
      return resultado.data as PixLinha[];
    },
  });
  const baixarPix=useMutation({
    mutationFn:async (linha:PixLinha)=>{
      const r=await pix.from('contas_pix_privados').update({pago_em:pixData}).eq('id',linha.id).is('pago_em',null).select('id').maybeSingle();
      if(r.error || !r.data) throw new Error('Baixa não confirmada');
    },
    retry:false,
    onSuccess:()=>{setPixBaixa(null);void recarregarPix();toast.success('Baixa do Pix registrada');},
    onError:()=>{void recarregarPix();toast.error('Não consegui confirmar a baixa. Confira a lista antes de tentar de novo.');},
  });
  const [somenteAbertas, setSomenteAbertas] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [lojaFilter, setLojaFilter] = useState('todas');
  const [fornecedorFilter, setFornecedorFilter] = useState('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [periodoInicio, setPeriodoInicio] = useState('');
  const [periodoFim, setPeriodoFim] = useState('');
  const [novaContaLojaSlug, setNovaContaLojaSlug] = useState('');

  const [novaConta, setNovaConta] = useState<ContaFormData>({
    descricao: '',
    valor_original: '',
    data_vencimento: '',
    codigo_barras: '',
    fornecedor_id: '',
  });
  const [vencimentos, setVencimentos] = useState<Vencimento[]>([]);
  const [dialogNova, setDialogNova] = useState(false);

  const [pagamentoDialog, setPagamentoDialog] = useState(false);
  const [contaSelecionada, setContaSelecionada] = useState<ContaView | null>(null);
  const [valorPagamento, setValorPagamento] = useState('');
  const [arquivoComprovante, setArquivoComprovante] = useState<File | null>(null);
  
  // Viewer de comprovante
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerPagamentoId, setViewerPagamentoId] = useState<string | null>(null);
  
  // Anexar comprovante depois
  const [anexarDialog, setAnexarDialog] = useState(false);
  const [pagamentoParaAnexar, setPagamentoParaAnexar] = useState<Pagamento | null>(null);
  const [arquivoAnexar, setArquivoAnexar] = useState<File | null>(null);
  
  const { uploadComprovante, uploading } = useComprovantes();

  const [editDialog, setEditDialog] = useState(false);
  const [contaEdit, setContaEdit] = useState<ContaView | null>(null);
  const [editForm, setEditForm] = useState<ContaFormData>({
    descricao: '',
    valor_original: '',
    data_vencimento: '',
    codigo_barras: '',
    fornecedor_id: '',
  });

  const [historicoDialog, setHistoricoDialog] = useState(false);
  const [historico, setHistorico] = useState<Pagamento[]>([]);

  const novaContaEmpresaSlug = isGroupSelection
    ? novaContaLojaSlug
    : selectedCompanySlugs[0] || selectedCompanyId;
  const editContaEmpresaSlug = contaEdit?.empresa || '';
  const fornecedorFilterEmpresaSlugs =
    isGroupSelection && lojaFilter !== 'todas' ? [lojaFilter] : selectedCompanySlugs;

  const handleNovaContaLojaChange = (slug: string) => {
    setNovaContaLojaSlug(slug);
    setNovaConta((current) => ({ ...current, fornecedor_id: '' }));
  };

  useEffect(() => {
    const firstStoreSlug = stores[0]?.slug || '';

    setNovaContaLojaSlug((current) =>
      stores.some((store) => store.slug === current) ? current : firstStoreSlug
    );

    if (!isGroupSelection) {
      setLojaFilter('todas');
      return;
    }

    setLojaFilter((current) => {
      if (current === 'todas') return current;
      return stores.some((store) => store.slug === current) ? current : 'todas';
    });
  }, [stores, isGroupSelection]);

  useEffect(() => {
    setNovaConta((current) =>
      current.fornecedor_id ? { ...current, fornecedor_id: '' } : current
    );
  }, [novaContaEmpresaSlug]);

  const { data: fornecedoresFiltro = [] } = useQuery<Fornecedor[]>({
    queryKey: ['fornecedores-filtro', fornecedorFilterEmpresaSlugs],
    queryFn: () => loadFornecedoresPorEmpresas(fornecedorFilterEmpresaSlugs),
    enabled: fornecedorFilterEmpresaSlugs.length > 0,
    staleTime: 1000 * 60 * 10,
  });

  useEffect(() => {
    if (
      fornecedorFilter !== 'todos' &&
      fornecedorFilter !== FORNECEDOR_NONE &&
      !fornecedoresFiltro.some((fornecedor) => fornecedor.id === fornecedorFilter)
    ) {
      setFornecedorFilter('todos');
    }
  }, [fornecedorFilter, fornecedoresFiltro]);

  const invalidateFinancialQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['contas', selectedCompanyId] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-empresa'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-geral'] });
    queryClient.invalidateQueries({ queryKey: ['contas-vencidas-hoje-v2'] });
    queryClient.invalidateQueries({ queryKey: ['relatorio-fluxo'] });
    queryClient.invalidateQueries({ queryKey: ['relatorio-categoria'] });
    queryClient.invalidateQueries({ queryKey: ['relatorio-forma-pagamento'] });
    queryClient.invalidateQueries({ queryKey: ['relatorio-fornecedor'] });
  };

  // Buscar contas
  const { data: contasBase = [], isLoading, isError } = useQuery<ContaView[]>({
    queryKey: [
      'contas',
      selectedCompanyId,
      somenteAbertas,
      statusFilter,
      lojaFilter,
      fornecedorFilter,
      periodoInicio,
      periodoFim,
    ],
    queryFn: async () => {
      if (!selectedCompanySlugs.length) return [];

      let query = supabase
        .from('contas_classe_view' as 'contas_view')
        .select('*')
        .is('deleted_at',null)
        .order('vencimento', { ascending: true }).order('id');

      if (selectedCompanySlugs.length === 1) {
        query = query.eq('empresa', selectedCompanySlugs[0]);
      } else {
        query = query.in('empresa', selectedCompanySlugs);
      }

      if (statusFilter==='paga') query=query.eq('status','Pago');
      else if (somenteAbertas || statusFilter==='pendente' || statusFilter==='vencida') query=query.in('status',['Pendente','Parcial']);

      if (periodoInicio) {
        query = query.gte('vencimento', periodoInicio);
      }

      if (periodoFim) {
        query = query.lte('vencimento', periodoFim);
      }

      if (fornecedorFilter === FORNECEDOR_NONE) {
        query = query.is('fornecedor_id', null);
      } else if (fornecedorFilter !== 'todos') {
        query = query.eq('fornecedor_id', fornecedorFilter);
      }

      const dados: ContaView[]=[];
      for(let offset=0;;offset+=500){
        const {data,error}=await query.range(offset,offset+499);
        if(error) throw error;
        dados.push(...(data||[]));
        if(!data || data.length<500) break;
      }
      let result = dados;
      const hoje = getTodayLocalISODate();
      
      // Filtrar por status manualmente
      if (somenteAbertas && statusFilter !== 'paga') {
        result = result.filter((conta) => isContaEmAberto(conta.status));
      }
      
      if (statusFilter !== 'all') {
        if (statusFilter === 'pendente') {
          result = result.filter((conta) => isContaEmAberto(conta.status));
        } else if (statusFilter === 'vencida') {
          result = result.filter((conta) => {
            const vencimento = conta.vencimento || '';
            return isContaEmAberto(conta.status) && vencimento < hoje;
          });
        } else if (statusFilter === 'paga') {
          result = result.filter((conta) => normalizeContaStatus(conta.status) === 'paga');
        }
      }

      if (isGroupSelection && lojaFilter !== 'todas') {
        result = result.filter((conta) => conta.empresa === lojaFilter);
      }
      
      return result;
    },
    enabled: selectedCompanySlugs.length > 0,
  });

  const normalizeDescricaoPayload = (descricao: string) => {
    const descricaoLimpa = descricao.trim().replace(/\s+/g, ' ');
    return descricaoLimpa || null;
  };

  // Mutation: criar conta
  const criarContaMutation = useMutation({
    mutationFn: async (dados: CriarContaPayload) => {
      // Se há múltiplos vencimentos
      if (dados.vencimentos && dados.vencimentos.length > 1) {
        const grupoId = crypto.randomUUID();
        const contasParaInserir = dados.vencimentos.map((venc: Vencimento) => ({
          descricao: normalizeDescricaoPayload(dados.descricao),
          valor_total: Number(dados.valor_original),
          vencimento: venc.data,
          empresa: dados.empresaSlug,
          empresa_id: dados.empresaId,
          total_pago: 0,
          parcela_numero: venc.parcela,
          total_parcelas: dados.vencimentos.length,
          grupo_parcela_id: grupoId,
          codigo_barras: dados.codigo_barras || null,
          fornecedor_id: dados.fornecedor_id || null,
          ...{ classe_pagamento: dados.classe_pagamento || null },
        }));

        const { error } = await supabase.from('contas').insert(contasParaInserir);
        if (error) throw error;
      } else {
        // Vencimento único
        const { error } = await supabase.from('contas').insert({
          descricao: normalizeDescricaoPayload(dados.descricao),
          valor_total: Number(dados.valor_original),
          vencimento: dados.data_vencimento,
          empresa: dados.empresaSlug,
          empresa_id: dados.empresaId,
          total_pago: 0,
          parcela_numero: 1,
          total_parcelas: 1,
          grupo_parcela_id: null,
          codigo_barras: dados.codigo_barras || null,
          fornecedor_id: dados.fornecedor_id || null,
          ...{ classe_pagamento: dados.classe_pagamento || null },
        });
        if (error) throw error;
      }
    },
    onSuccess: (_data, variables) => {
      const quantidade = variables.vencimentos?.length || 1;
      if (quantidade > 1) {
        toast.success(`${quantidade} contas criadas com sucesso`);
      } else {
        toast.success('Conta criada com sucesso');
      }
      invalidateFinancialQueries();
      setDialogNova(false);
      setNovaConta({
        descricao: '',
        valor_original: '',
        data_vencimento: '',
        codigo_barras: '',
        fornecedor_id: '',
      });
      setVencimentos([]);
    },
    onError: () => {
      toast.error('Erro ao criar conta');
    },
  });

  // Mutation: registrar pagamento
  const pagarContaMutation = useMutation({
    mutationFn: async ({ contaId, valor, arquivo }: { contaId: string; valor: number; arquivo?: File | null }) => {
      const { data: pagamento, error } = await supabase
        .from('pagamentos')
        .insert({
          conta_id: contaId,
          valor,
          data: getTodayLocalISODate(),
        })
        .select('id')
        .single();
      
      if (error) throw error;
      
      // Se há arquivo, fazer upload do comprovante
      if (arquivo && pagamento?.id) {
        const uploadResult = await uploadComprovante(pagamento.id, arquivo);
        if (!uploadResult.success) {
          console.warn('Falha ao anexar comprovante:', uploadResult.error);
          // Não falha a operação, apenas avisa
          toast.warning('Pagamento registrado, mas falha ao anexar comprovante');
        }
      }
      
      return pagamento;
    },
    onSuccess: () => {
      toast.success('Pagamento registrado');
      invalidateFinancialQueries();
      setPagamentoDialog(false);
      setValorPagamento('');
      setContaSelecionada(null);
      setArquivoComprovante(null);
    },
    onError: () => {
      toast.error('Erro ao registrar pagamento');
    },
  });

  // Mutation: editar conta
  const editarContaMutation = useMutation({
    mutationFn: async ({ id, dados }: { id: string; dados: ContaFormData }) => {
      const { error } = await supabase
        .from('contas')
        .update({
          descricao: normalizeDescricaoPayload(dados.descricao),
          valor_total: Number(dados.valor_original),
          vencimento: dados.data_vencimento,
          codigo_barras: dados.codigo_barras || null,
          fornecedor_id: dados.fornecedor_id || null,
          ...{ classe_pagamento: dados.classe_pagamento || null },
        })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Conta atualizada');
      invalidateFinancialQueries();
      setEditDialog(false);
      setContaEdit(null);
    },
    onError: () => {
      toast.error('Erro ao atualizar conta');
    },
  });

  // Mutation: excluir conta (hard delete - sem soft delete disponível)
  const excluirContaMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('contas')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Conta excluída');
      invalidateFinancialQueries();
    },
    onError: () => {
      toast.error('Erro ao excluir conta');
    },
  });

  // Mutation: excluir pagamento
  const excluirPagamentoMutation = useMutation({
    mutationFn: async (pagamentoId: string) => {
      // Primeiro exclui comprovantes associados
      await supabase
        .from('comprovantes_pagamento')
        .delete()
        .eq('pagamento_id', pagamentoId);
      
      // Depois exclui o pagamento
      const { error } = await supabase
        .from('pagamentos')
        .delete()
        .eq('id', pagamentoId);
      if (error) throw error;
    },
    onSuccess: (_data, pagamentoId) => {
      toast.success('Pagamento excluído');
      // Atualiza o histórico local
      setHistorico((prev) => prev.filter((pagamento) => pagamento.id !== pagamentoId));
      invalidateFinancialQueries();
    },
    onError: () => {
      toast.error('Erro ao excluir pagamento');
    },
  });

  // Mutation: reabrir conta removendo todos os pagamentos vinculados
  const reabrirContaMutation = useMutation({
    mutationFn: async (contaId: string) => {
      const { data: pagamentos, error: pagamentosError } = await supabase
        .from('pagamentos')
        .select('id')
        .eq('conta_id', contaId);

      if (pagamentosError) throw pagamentosError;

      const pagamentoIds = (pagamentos || []).map((pagamento) => pagamento.id);

      if (pagamentoIds.length > 0) {
        const { data: comprovantes, error: comprovantesError } = await supabase
          .from('comprovantes_pagamento')
          .select('arquivo_url')
          .in('pagamento_id', pagamentoIds);

        if (comprovantesError) throw comprovantesError;

        const arquivos = (comprovantes || [])
          .map((comprovante) => comprovante.arquivo_url)
          .filter(Boolean);

        if (arquivos.length > 0) {
          const { error: storageError } = await supabase.storage
            .from('comprovantes-boletos')
            .remove(arquivos);

          if (storageError) {
            console.warn('Falha ao remover arquivos de comprovante:', storageError);
          }
        }

        const { error } = await supabase
          .from('pagamentos')
          .delete()
          .eq('conta_id', contaId);

        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success('Conta voltou para não paga');
      setHistorico([]);
      setHistoricoDialog(false);
      invalidateFinancialQueries();
    },
    onError: () => {
      toast.error('Erro ao voltar conta para não paga');
    },
  });

  const handleExcluirPagamento = (pagamentoId: string) => {
    if (confirm('Tem certeza que deseja excluir este pagamento? O saldo da conta será recalculado.')) {
      excluirPagamentoMutation.mutate(pagamentoId);
    }
  };

  const handleCriarConta = () => {
    // Validação básica
    if (!novaConta.valor_original) {
      toast.error('Preencha o valor');
      return;
    }

    const empresaSlug = isGroupSelection
      ? novaContaLojaSlug
      : selectedCompanySlugs[0] || selectedCompanyId;

    const empresaSelecionada = selectedOption?.stores.find(
      (store) => store.slug === empresaSlug
    );

    if (!empresaSelecionada?.id || !empresaSelecionada.slug) {
      toast.error('Selecione uma loja válida para criar a conta');
      return;
    }

    const payloadBase: CriarContaPayload = {
      ...novaConta,
      empresaSlug: empresaSelecionada.slug,
      empresaId: empresaSelecionada.id,
    };

    // Se há múltiplos vencimentos, validá-los
    if (vencimentos.length > 1) {
      const vencimentosInvalidos = vencimentos.some(v => !v.data);
      if (vencimentosInvalidos) {
        toast.error('Todas as datas de vencimento devem ser preenchidas');
        return;
      }
      criarContaMutation.mutate({ ...payloadBase, vencimentos });
    } else {
      // Vencimento único
      if (!novaConta.data_vencimento) {
        toast.error('Preencha a data de vencimento');
        return;
      }
      criarContaMutation.mutate(payloadBase);
    }
  };

  const handlePagar = (conta: ContaView) => {
    setContaSelecionada(conta);
    setValorPagamento(String(Number(conta.saldo) || 0));
    setPagamentoDialog(true);
  };

  const handleConfirmarPagamento = () => {
    if (!contaSelecionada || !valorPagamento) {
      toast.error('Valor inválido');
      return;
    }
    const valor = Number(valorPagamento);
    if (isNaN(valor) || valor <= 0) {
      toast.error('Valor inválido');
      return;
    }
    if (!contaSelecionada.id) {
      toast.error('Conta inválida');
      return;
    }
    pagarContaMutation.mutate({ contaId: contaSelecionada.id, valor, arquivo: arquivoComprovante });
  };

  const handleAnexarComprovante = async () => {
    if (!pagamentoParaAnexar || !arquivoAnexar) {
      toast.error('Selecione um arquivo');
      return;
    }
    
    const result = await uploadComprovante(pagamentoParaAnexar.id, arquivoAnexar);
    if (result.success) {
      toast.success('Comprovante anexado com sucesso');
      setAnexarDialog(false);
      setPagamentoParaAnexar(null);
      setArquivoAnexar(null);
    } else {
      toast.error(result.error || 'Erro ao anexar comprovante');
    }
  };

  const handleVerComprovante = (pagamentoId: string) => {
    setViewerPagamentoId(pagamentoId);
    setViewerOpen(true);
  };

  const handleAbrirAnexar = (pagamento: Pagamento) => {
    setPagamentoParaAnexar(pagamento);
    setArquivoAnexar(null);
    setAnexarDialog(true);
  };

  const handleEditar = async (conta: ContaView) => {
    setContaEdit(conta);
    const { data } = await supabase
      .from('contas')
      .select('codigo_barras, fornecedor_id')
      .eq('id', conta.id as string)
      .single();

    setEditForm({
      descricao: conta.descricao || '',
      classe_pagamento: conta.classe_pagamento || null,
      valor_original: String(conta.valor_total || ''),
      data_vencimento: conta.vencimento || '',
      codigo_barras: data?.codigo_barras || '',
      fornecedor_id: data?.fornecedor_id || '',
    });
    setEditDialog(true);
  };

  const handleSalvarEdicao = () => {
    if (!contaEdit || !editForm.valor_original || !editForm.data_vencimento) {
      toast.error('Preencha valor e vencimento');
      return;
    }
    if (!contaEdit.id) {
      toast.error('Conta inválida');
      return;
    }
    editarContaMutation.mutate({ id: contaEdit.id, dados: editForm });
  };

  const handleExcluir = (id: string) => {
    if (confirm('Tem certeza que deseja excluir esta conta?')) {
      excluirContaMutation.mutate(id);
    }
  };

  const handleReabrirConta = (conta: ContaView) => {
    if (!conta.id) {
      toast.error('Conta inválida');
      return;
    }

    if (
      confirm(
        'Voltar esta conta para não paga? Todos os pagamentos e comprovantes vinculados serão removidos, e o saldo voltará ao valor original.'
      )
    ) {
      reabrirContaMutation.mutate(conta.id);
    }
  };

  const handleVerHistorico = async (conta: ContaView) => {
    const { data, error } = await supabase
      .from('pagamentos')
      .select('*')
      .eq('conta_id', conta.id)
      .order('data', { ascending: false });

    if (error) {
      toast.error('Erro ao carregar histórico');
      return;
    }

    setHistorico(data || []);
    setContaSelecionada(conta);
    setHistoricoDialog(true);
  };

  const areaPix = selectedCompanySlugs.some(s=>s.startsWith('alltech')) ? 'alltech' : selectedCompanySlugs.includes('grupo-lider') ? 'lider' : selectedCompanySlugs.includes('luis-guilherme') ? 'pessoal' : null;
  const termo=normalizarBusca(searchTerm);
  const hojeLista=getTodayLocalISODate();
  const fimSemana=new Date(hojeLista+'T12:00:00');
  fimSemana.setDate(fimSemana.getDate()+7);
  const ate=fimSemana.toISOString().slice(0,10);
  const basePix=(pixUser && pixRows && areaPix && fornecedorFilter==='todos' && lojaFilter==='todas' ? pixRows : []).filter(p=>
    p.area===areaPix &&
    (!periodoInicio || p.cobranca>=periodoInicio) && (!periodoFim || p.cobranca<=periodoFim) &&
    (statusFilter==='paga' ? !!p.pago_em :
      statusFilter==='vencida' ? !p.pago_em && p.cobranca<hojeLista :
      somenteAbertas || statusFilter==='pendente' ? !p.pago_em : true));
  type LinhaTela=ContaView & { fontePix?: PixLinha; meio: Meio };
  const linhas: LinhaTela[]=[
    ...contasBase.map(c=>({...c,meio:classificar(c)})),
    ...basePix.map(p=>({...({
      id:p.id, descricao:p.recebedor, fornecedor_nome:null, empresa:'Pix da área',
      vencimento:p.cobranca, valor_total:p.centavos/100, status:p.pago_em?'Pago':'Pendente',
      total_pago:p.pago_em?p.centavos/100:0, saldo:p.pago_em?0:p.centavos/100,
    } as ContaView),fontePix:p,meio:'pix' as const})),
  ];
  const contas=linhas.filter(c=>(meio==='todos'||meio===c.meio) &&
    (!termo || normalizarBusca((c.descricao||'')+' '+(c.fornecedor_nome||'')).includes(termo)))
    .sort((a,b)=>(a.vencimento||'9999').localeCompare(b.vencimento||'9999') || String(a.id).localeCompare(String(b.id)));
  const resumo=(pred:(c:LinhaTela)=>boolean)=>contas.reduce((total,c)=>total+(isContaEmAberto(c.status)&&pred(c)?Number(c.saldo||0):0),0);
  const totalAberto = contas.reduce((sum, c) => {
    return isContaEmAberto(c.status) ? sum + (Number(c.saldo) || 0) : sum;
  }, 0);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl font-bold text-foreground">Contas a Pagar</h2>
        <Dialog open={dialogNova} onOpenChange={open=>{if(open)setNovaConta(f=>({...f,classe_pagamento:meio==='boleto'||meio==='imposto'||meio==='outros'?meio:null}));setDialogNova(open);}}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Nova Conta
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Criar Nova Conta</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <label className="grid gap-1 text-sm font-medium">Tipo da conta<select className="rounded-md border bg-background p-2" value={novaConta.classe_pagamento || 'auto'} onChange={e=>setNovaConta({...novaConta,classe_pagamento:e.target.value==='auto'?null:e.target.value as ClasseConta})}><option value="auto">Identificar pela descrição ou código</option><option value="boleto">Boleto</option><option value="imposto">Imposto</option><option value="outros">Outros</option></select></label>
              <div>
                <Label>Descrição (opcional)</Label>
                <Input
                  value={novaConta.descricao}
                  onChange={(e) => setNovaConta({ ...novaConta, descricao: e.target.value })}
                  placeholder="Ex: Aluguel, boleto, etc."
                />
              </div>
              <div>
                <Label>Valor</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={novaConta.valor_original}
                  onChange={(e) =>
                    setNovaConta({ ...novaConta, valor_original: e.target.value })
                  }
                  placeholder="0.00"
                />
              </div>

              {isGroupSelection && (
                <div>
                  <Label>Loja</Label>
                  <Select value={novaContaLojaSlug} onValueChange={handleNovaContaLojaChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a loja" />
                    </SelectTrigger>
                    <SelectContent>
                      {stores.map((store) => (
                        <SelectItem key={store.id} value={store.slug}>
                          {store.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <FornecedorPicker
                empresaSlug={novaContaEmpresaSlug}
                value={novaConta.fornecedor_id}
                onValueChange={(fornecedorId) =>
                  setNovaConta({ ...novaConta, fornecedor_id: fornecedorId })
                }
              />

              {/* Campo de vencimento único - só aparece se não há múltiplos vencimentos */}
              {vencimentos.length <= 1 && (
                <div>
                  <Label>Vencimento</Label>
                  <Input
                    type="date"
                    value={novaConta.data_vencimento}
                    onChange={(e) =>
                      setNovaConta({ ...novaConta, data_vencimento: e.target.value })
                    }
                  />
                </div>
              )}

              {/* Código de barras */}
              <div>
                <Label>Código de Barras</Label>
                <Input
                  value={novaConta.codigo_barras}
                  onChange={(e) => setNovaConta({ ...novaConta, codigo_barras: e.target.value })}
                  placeholder="Cole o código de barras aqui"
                />
              </div>

              {/* Seção de múltiplos vencimentos */}
              <div className="pt-4">
                <h3 className="text-sm font-medium mb-3">Repetição / Parcelas (opcional)</h3>
                <MultiVencimentosForm 
                  onVencimentosChange={setVencimentos}
                />
              </div>
            </div>
            <DialogFooter>
              <Button 
                onClick={handleCriarConta}
                disabled={criarContaMutation.isPending}
              >
                {criarContaMutation.isPending ? 'Criando...' : 'Criar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <section aria-label="Tipos de conta" className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap gap-2">
          {(['todos','pix','boleto','imposto','outros'] as const).map(m=><Button key={m} size="sm" variant={meio===m?'default':'outline'} aria-pressed={meio===m} onClick={()=>setMeio(m)}>{m==='todos'?'Todos':meios[m]}</Button>)}
          {areaPix && <Button size="sm" variant="outline" onClick={()=>setPixModal(true)}>{pixRows?'Novo Pix / gerenciar':'Entrar para ver Pix'}</Button>}
        </div>
        {areaPix && (meio==='todos'||meio==='pix') && !pixRows && <p role="status" className="text-sm text-muted-foreground">{pixLoading?'Carregando Pix privados…':pixError?'Não foi possível carregar os Pix privados. O total não os inclui.':'Entre com o Nilo para incluir os Pix privados nesta lista e no total.'}</p>}
        {meio==='outros' && <p className="text-sm text-muted-foreground">Aqui ficam contas antigas sem indicação suficiente de Pix, boleto ou imposto.</p>}
        {isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar as demais contas. O total pode estar incompleto.</p>}
      </section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Em aberto',totalAberto],
          ['Vencidas',resumo(c=>!!c.vencimento && c.vencimento<hojeLista)],
          ['Vencem hoje',resumo(c=>c.vencimento===hojeLista)],
          ['Próximos 7 dias',resumo(c=>!!c.vencimento && c.vencimento>hojeLista && c.vencimento<=ate)],
        ].map(([rotulo,valor])=><div key={rotulo} className="min-w-0 rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{rotulo}</p><p className="font-bold tabular-nums">{isLoading?'…':formatCurrency(Number(valor))}</p></div>)}
      </div>
      <Dialog open={pixModal} onOpenChange={open=>{setPixModal(open);if(!open && pixUser)void recarregarPix();}}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Gerenciar Pix</DialogTitle></DialogHeader><PixPage initialArea={areaPix || 'todas'} /></DialogContent>
      </Dialog>
      <Dialog open={!!pixBaixa} onOpenChange={open=>{if(!open&&!baixarPix.isPending)setPixBaixa(null);}}>
        <DialogContent><DialogHeader><DialogTitle>Dar baixa no Pix</DialogTitle></DialogHeader>
          {pixBaixa && <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!baixarPix.isPending)baixarPix.mutate(pixBaixa);}}>
            <p>{pixBaixa.recebedor} · {formatCurrency(pixBaixa.centavos/100)}. Isso só registra um pagamento já feito.</p>
            <Label htmlFor="pix-data-baixa">Data do pagamento</Label>
            <Input id="pix-data-baixa" type="date" required max={hojeLista} value={pixData} onChange={e=>setPixData(e.target.value)} />
            <Button type="submit" disabled={baixarPix.isPending}>Confirmar baixa</Button>
          </form>}
        </DialogContent>
      </Dialog>

      {/* Filtros */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            className={
              isGroupSelection
                ? 'grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 [&>*]:min-w-0'
                : 'grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-5 [&>*]:min-w-0'
            }
          >
            <div>
              <Label>Buscar</Label>
              <Input
                placeholder="Descrição ou fornecedor…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            {isGroupSelection && (
              <div>
                <Label>Loja</Label>
                <Select value={lojaFilter} onValueChange={setLojaFilter}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas</SelectItem>
                    {stores.map((store) => (
                      <SelectItem key={store.id} value={store.slug}>
                        {store.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>Fornecedor</Label>
              <Select value={fornecedorFilter} onValueChange={setFornecedorFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  <SelectItem value={FORNECEDOR_NONE}>Sem fornecedor</SelectItem>
                  {fornecedoresFiltro.map((fornecedor) => (
                    <SelectItem key={fornecedor.id} value={fornecedor.id}>
                      {isGroupSelection
                        ? `${fornecedor.nome} - ${slugToName.get(fornecedor.empresa) || fornecedor.empresa}`
                        : fornecedor.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="pendente">Pendente</SelectItem>
                  <SelectItem value="vencida">Vencida</SelectItem>
                  <SelectItem value="paga">Paga</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Período Início</Label>
              <Input
                type="date"
                value={periodoInicio}
                onChange={(e) => setPeriodoInicio(e.target.value)}
              />
            </div>
            <div>
              <Label>Período Fim</Label>
              <Input
                type="date"
                value={periodoFim}
                onChange={(e) => setPeriodoFim(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center mt-4 space-x-2">
            <Switch checked={somenteAbertas} onCheckedChange={setSomenteAbertas} />
            <Label>Somente abertas (quando o status for Todos)</Label>
          </div>
        </CardContent>
      </Card>

      {/* Tabela */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Contas ({isLoading?'…':contas.length})</CardTitle>
          {!isLoading && !contas.length && <p className="text-sm text-muted-foreground">Nenhuma conta nos filtros atuais.</p>}
        </CardHeader>
        <CardContent className="min-w-0">
          <div className="w-full overflow-x-auto">
            <table className={isGroupSelection ? 'block w-full lg:table lg:min-w-[1080px]' : 'block w-full lg:table lg:min-w-[960px]'}>
              <thead className="hidden lg:table-header-group">
                <tr className="border-b">
                  <th className="text-left p-2">Vencimento</th>
                  {isGroupSelection && <th className="text-left p-2">Loja</th>}
                  <th className="text-left p-2">Fornecedor</th>
                  <th className="text-left p-2">Descrição</th>
                  <th className="text-right p-2">Valor Original</th>
                  <th className="text-right p-2">Valor Pago</th>
                  <th className="text-right p-2">Valor em Aberto</th>
                  <th className="text-center p-2">Status</th>
                  <th className="text-center p-2">Ações</th>
                </tr>
              </thead>
              <tbody className="grid gap-3 lg:table-row-group">
                {contas.map((conta) => {
                  const statusNormalizado = normalizeContaStatus(conta.status);
                  const temPagamento = Number(conta.total_pago) > 0;
                  const statusLabel =
                    statusNormalizado === 'paga'
                      ? 'Pago'
                      : statusNormalizado === 'parcial'
                      ? 'Parcial'
                      : conta.vencimento && conta.vencimento<hojeLista ? 'Vencida' : 'Pendente';

                  return (
                    <tr key={(conta.fontePix?'pix:':'conta:')+conta.id} className="grid grid-cols-2 gap-x-1 rounded-lg border p-2 hover:bg-muted/50 lg:table-row lg:rounded-none lg:border-x-0 lg:border-t-0 lg:p-0">
                      <td className="p-2 text-sm"><span className="mr-1 text-muted-foreground lg:hidden">Vence:</span>{formatDate(conta.vencimento)}</td>
                      {isGroupSelection && (
                        <td className="p-2">
                          {slugToName.get(conta.empresa || '') || conta.empresa || '-'}
                        </td>
                      )}
                      <td className="hidden p-2 lg:table-cell">{conta.fornecedor_nome || '-'}</td>
                      <td className="col-span-2 row-start-1 p-2"><span className="mr-2 inline-block rounded-md bg-muted px-2 py-0.5 text-xs font-semibold">{meios[conta.meio]}</span>{conta.descricao || conta.fornecedor_nome || '-'}</td>
                      <td className="hidden p-2 text-right lg:table-cell">{formatCurrency(Number(conta.valor_total) || 0)}</td>
                      <td className="hidden p-2 text-right lg:table-cell">
                        {formatCurrency(Number(conta.total_pago) || 0)}
                      </td>
                      <td className="p-2 text-right font-bold"><span className="mr-1 text-xs font-normal text-muted-foreground lg:hidden">Saldo:</span>
                        {formatCurrency(Number(conta.saldo) || 0)}
                      </td>
                      <td className="p-2 text-center">
                        <span
                          className={`px-2 py-1 rounded text-xs font-semibold ${
                            statusNormalizado === 'paga'
                              ? 'bg-green-100 text-green-800'
                              : statusNormalizado === 'parcial'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-orange-100 text-orange-800'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="col-span-2 p-2 text-center">
                        {conta.fontePix ? (
                          isContaEmAberto(conta.status) && <Button size="sm" variant="outline" onClick={()=>{setPixData(hojeLista);setPixBaixa(conta.fontePix!);}}>Dar baixa</Button>
                        ) : <div className="flex items-center justify-center gap-1">
                          {isContaEmAberto(conta.status) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handlePagar(conta)}
                            >
                              <DollarSign className="h-4 w-4" />
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => void handleEditar(conta)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleVerHistorico(conta)}
                            title="Ver histórico"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {temPagamento && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleReabrirConta(conta)}
                              title="Voltar para não paga"
                              disabled={reabrirContaMutation.isPending}
                            >
                              <RotateCcw className="h-4 w-4 text-amber-600" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleExcluir(conta.id as string)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 text-right">
            <p className="text-lg font-bold">
              Total em Aberto: {formatCurrency(totalAberto)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Dialog: Pagamento */}
      <Dialog open={pagamentoDialog} onOpenChange={(open) => {
        setPagamentoDialog(open);
        if (!open) setArquivoComprovante(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar Pagamento</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p>
              Conta: <strong>{contaSelecionada?.descricao || '-'}</strong>
            </p>
            <p>
              Vencimento: <strong>{formatDate(contaSelecionada?.vencimento)}</strong>
            </p>
            <p>
              Valor em Aberto:{' '}
              <strong>{formatCurrency(Number(contaSelecionada?.saldo) || 0)}</strong>
            </p>
            <div>
              <Label>Valor do Pagamento</Label>
              <Input
                type="number"
                step="0.01"
                value={valorPagamento}
                onChange={(e) => setValorPagamento(e.target.value)}
              />
            </div>
            <ComprovanteUpload
              file={arquivoComprovante}
              onFileChange={setArquivoComprovante}
              disabled={pagarContaMutation.isPending || uploading}
            />
          </div>
          <DialogFooter>
            <Button 
              onClick={handleConfirmarPagamento}
              disabled={pagarContaMutation.isPending || uploading}
            >
              {pagarContaMutation.isPending || uploading ? 'Processando...' : 'Confirmar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Editar */}
      <Dialog open={editDialog} onOpenChange={setEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Conta</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <label className="grid gap-1 text-sm font-medium">Tipo da conta<select className="rounded-md border bg-background p-2" value={editForm.classe_pagamento || 'auto'} onChange={e=>setEditForm({...editForm,classe_pagamento:e.target.value==='auto'?null:e.target.value as ClasseConta})}><option value="auto">Identificar pela descrição ou código</option><option value="boleto">Boleto</option><option value="imposto">Imposto</option><option value="outros">Outros</option></select></label>
            <div>
              <Label>Descrição (opcional)</Label>
              <Input
                value={editForm.descricao}
                onChange={(e) => setEditForm({ ...editForm, descricao: e.target.value })}
              />
            </div>
            <div>
              <Label>Valor</Label>
              <Input
                type="number"
                step="0.01"
                value={editForm.valor_original}
                onChange={(e) =>
                  setEditForm({ ...editForm, valor_original: e.target.value })
                }
              />
            </div>
            <div>
              <Label>Vencimento</Label>
              <Input
                type="date"
                value={editForm.data_vencimento}
                onChange={(e) =>
                  setEditForm({ ...editForm, data_vencimento: e.target.value })
                }
              />
            </div>
            <FornecedorPicker
              empresaSlug={editContaEmpresaSlug}
              value={editForm.fornecedor_id}
              onValueChange={(fornecedorId) =>
                setEditForm({ ...editForm, fornecedor_id: fornecedorId })
              }
            />
            <div>
              <Label>Código de Barras</Label>
              <Input
                value={editForm.codigo_barras}
                onChange={(e) => setEditForm({ ...editForm, codigo_barras: e.target.value })}
                placeholder="Cole o código de barras aqui"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSalvarEdicao}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Histórico */}
      <Dialog open={historicoDialog} onOpenChange={setHistoricoDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Histórico de Pagamentos</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p>
              Conta: <strong>{contaSelecionada?.descricao || '-'}</strong>
            </p>
            {historico.length === 0 ? (
              <p className="text-muted-foreground">Nenhum pagamento registrado.</p>
            ) : (
              <div className="space-y-2">
                {historico.map((pag) => (
                  <div key={pag.id} className="border p-2 rounded">
                    <div className="flex justify-between items-start">
                      <div>
                        <p>
                          <strong>Data:</strong> {formatDate(pag.data)}
                        </p>
                        <p>
                          <strong>Valor:</strong> {formatCurrency(pag.valor)}
                        </p>
                        {pag.forma && (
                          <p>
                            <strong>Forma:</strong> {pag.forma}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleVerComprovante(pag.id)}
                          title="Ver comprovante"
                        >
                          <FileCheck className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleAbrirAnexar(pag)}
                          title="Anexar comprovante"
                        >
                          <Paperclip className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleExcluirPagamento(pag.id)}
                          title="Excluir pagamento"
                          disabled={excluirPagamentoMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Anexar Comprovante */}
      <Dialog open={anexarDialog} onOpenChange={(open) => {
        setAnexarDialog(open);
        if (!open) {
          setArquivoAnexar(null);
          setPagamentoParaAnexar(null);
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anexar Comprovante</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Anexe o comprovante de pagamento. O arquivo será mantido por 1 ano.
            </p>
            <ComprovanteUpload
              file={arquivoAnexar}
              onFileChange={setArquivoAnexar}
              disabled={uploading}
            />
          </div>
          <DialogFooter>
            <Button
              onClick={handleAnexarComprovante}
              disabled={!arquivoAnexar || uploading}
            >
              {uploading ? 'Enviando...' : 'Anexar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Viewer de Comprovante */}
      <ComprovanteViewer
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        pagamentoId={viewerPagamentoId}
        contaDescricao={contaSelecionada?.descricao || undefined}
      />
    </div>
  );
}
