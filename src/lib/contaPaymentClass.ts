export const tiposConta = ['boleto', 'cartao_credito', 'imposto', 'outros'] as const;
export type ClasseConta = (typeof tiposConta)[number];
export type Meio = 'pix' | ClasseConta;

export const meios: Record<Meio, string> = {
  pix: 'Pix',
  boleto: 'Boleto',
  cartao_credito: 'Cartão de crédito',
  imposto: 'Imposto',
  outros: 'Outros',
};

export const normalizarBusca = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

type ContaParaClassificar = {
  classe_pagamento?: ClasseConta | null;
  forma_pagamento?: string | null;
  descricao?: string | null;
  fornecedor_nome?: string | null;
  codigo_barras?: string | null;
};

export const classificar = (conta: ContaParaClassificar): Meio => {
  if (conta.classe_pagamento) return conta.classe_pagamento;
  const forma = normalizarBusca(conta.forma_pagamento || '');
  const descricao = normalizarBusca(conta.descricao || '');
  const original = (conta.descricao || '') + ' ' + (conta.fornecedor_nome || '');
  const nome = normalizarBusca(original);
  if (forma === 'imposto' || /\bDAS\b/.test(original) || /^das\b/.test(nome) || /\b(imposto[s]?|tributo[s]?|darf|dctfweb|icms|fgts|inss|gnre|iptu|ipva|simples nacional)\b/.test(nome)) return 'imposto';
  if (forma === 'pix' || /^pix(?:\s|:|-|$)/.test(nome)) return 'pix';

  // Uma fatura de cartão pode ter código de barras; a descrição explícita tem prioridade.
  // Não classifique faturas genéricas (internet/energia) ou todas as contas de um banco como cartão.
  const faturaCartao =
    /^(?:fatura\s+)?cartao(?:\s+de)?\s+credito\b/.test(descricao) ||
    /^fatura\s+(?:(?:do|de)\s+)?cartao\b/.test(descricao) ||
    /^(?:fatura|cartao)\s*(?:[-:]\s*)?(?:(?:do|de)\s+)?(?:tricard|bradesco|ourocard|inter)\b/.test(descricao) ||
    /^(?:bradesco|ourocard|inter|tricard)\s+d\d{1,2}\b[^|]*\|\s*rateio\b/.test(descricao);
  if (faturaCartao) return 'cartao_credito';
  if (forma === 'boleto' || /\bboleto[s]?\b/.test(nome) || /^(\d{44}|\d{47}|\d{48})$/.test((conta.codigo_barras || '').replace(/\D/g, ''))) return 'boleto';
  if (['cartao de credito', 'cartao credito', 'cartao_credito'].includes(forma)) return 'cartao_credito';
  return 'outros';
};
