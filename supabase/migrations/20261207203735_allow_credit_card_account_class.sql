ALTER TABLE public.contas
  DROP CONSTRAINT contas_classe_pagamento_chk,
  ADD CONSTRAINT contas_classe_pagamento_chk
    CHECK (classe_pagamento IN ('boleto', 'imposto', 'outros', 'cartao_credito'));
