import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classificar, meios, tiposConta } from '../src/lib/contaPaymentClass.ts';
const codigo_barras = '1'.repeat(47);
test('opção explícita nunca perde para a descrição', () => {
  for (const classe_pagamento of tiposConta) {
    assert.equal(classificar({ classe_pagamento, descricao:'Pix Fatura Tricard', codigo_barras }), classe_pagamento);
  }
});
test('cartões claros aparecem separados, mesmo se pagos via boleto', () => {
  for (const descricao of ['Fatura Tricard', 'Cartão Tricard', 'Fatura do cartão', 'Cartão de crédito', 'Bradesco D15 Unidade Exemplo | Rateio 01/2025']) {
    assert.equal(classificar({ descricao, forma_pagamento:'boleto', codigo_barras }), 'cartao_credito');
  }
  assert.equal(meios.cartao_credito, 'Cartão de crédito');
});
test('rótulos ambíguos não viram cartão, nem reclassificam pix e boletos', () => {
  assert.equal(classificar({ descricao:'Fatura de internet' }), 'outros');
  assert.equal(classificar({ descricao:'Bradesco' }), 'outros');
  assert.equal(classificar({ descricao:'Cartão de débito' }), 'outros');
  assert.equal(classificar({ descricao:'Pix Fatura Tricard' }), 'pix');
  assert.equal(classificar({ descricao:'DAS Simples Nacional', codigo_barras }), 'imposto');
  assert.equal(classificar({ descricao:'Fornecedor X', codigo_barras, forma_pagamento:'cartao de credito' }), 'boleto');
  assert.equal(classificar({ descricao:'Boleto Friobom' }), 'boleto');
});
