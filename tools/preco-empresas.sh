#!/bin/sh
# Novo preço do plano Empresas (aprovado em 14/12/2026): R$ 199/mês com até 20 pacientes + R$ 7,90 por paciente acima de 20.
# Muda só a linha "empresas" da tabela planos; não toca em assinaturas nem no Asaas.
set -e
SQL='docker exec -i supabase-db sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -v ON_ERROR_STOP=1 -At -h 127.0.0.1 -U supabase_admin -d postgres"'
echo "== planos antes:"; echo "select codigo, preco_mensal, preco_anual, preco_por_paciente from planos order by codigo" | eval $SQL
echo "update planos set preco_por_paciente = 7.90 where codigo = 'empresas'" | eval $SQL
echo "== planos depois:"; echo "select codigo, preco_mensal, preco_anual, preco_por_paciente from planos order by codigo" | eval $SQL
