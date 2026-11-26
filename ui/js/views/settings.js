import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog } from '../components/modal.js';
import { alert, card, chip, field, pageHead } from '../components/ui.js';
import * as fmt from '../format.js';

/** Configurações da loja, regras do PDV e administração do banco local. */

export async function render(host, ctx) {
  let settings = { ...store.settings };
  let dbInfo = null;
  let appInfo = store.app;

  try {
    const [settingsData, dbData] = await Promise.all([
      api.call('settings.get'),
      api.call('admin.db.info', {}, { silent: true }).catch(() => null),
    ]);
    settings = { ...settings, ...settingsData.settings };
    dbInfo = dbData ? dbData.database : null;
  } catch (error) {
    toastError(error);
  }

  // ---------------------------------------------------------------- campos

  const storeName = input(settings.store_name, 'Mercadinho Bom Preço');
  const storeDocument = input(settings.store_document, 'CNPJ ou CPF');
  const storeAddress = input(settings.store_address, 'Rua, número, bairro, cidade');
  const storePhone = input(settings.store_phone, '(00) 0000-0000');
  const storeSlogan = input(settings.store_slogan, 'Frase exibida no comprovante');
  const receiptFooter = textarea(settings.receipt_footer, 'Mensagem do rodapé do comprovante');
  const lowStockAlert = toggle(settings.low_stock_alert === '1', 'Alertar quando o estoque atingir o mínimo');
  const allowNegative = toggle(settings.allow_negative_stock === '1', 'Permitir vender mesmo sem estoque');
  const cashRequired = toggle(settings.cash_required_for_sale === '1', 'Exigir caixa aberto para registrar vendas');
  const operatorDiscount = toggle(settings.operator_can_discount === '1', 'Permitir que operadores concedam desconto');
  const maxDiscount = input(settings.max_discount_percent, '100');
  const autoPrint = toggle(settings.auto_print_receipt === '1', 'Abrir comprovante após finalizar a venda');

  const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, icon('check', { size: 16 }), 'Salvar configurações');
  saveButton.addEventListener('click', async () => {
    saveButton.classList.add('is-loading');
    try {
      const { settings: updated } = await api.call('settings.update', {
        store_name: storeName.value.trim(),
        store_document: storeDocument.value.trim(),
        store_address: storeAddress.value.trim(),
        store_phone: storePhone.value.trim(),
        store_slogan: storeSlogan.value.trim(),
        receipt_footer: receiptFooter.value.trim(),
        low_stock_alert: lowStockAlert.querySelector('input').checked ? '1' : '0',
        allow_negative_stock: allowNegative.querySelector('input').checked ? '1' : '0',
        cash_required_for_sale: cashRequired.querySelector('input').checked ? '1' : '0',
        operator_can_discount: operatorDiscount.querySelector('input').checked ? '1' : '0',
        max_discount_percent: String(Number(String(maxDiscount.value).replace(',', '.')) || 100),
        auto_print_receipt: autoPrint.querySelector('input').checked ? '1' : '0',
      });
      store.setSettings(updated);
      await ctx.refreshShell();
      toast.success('Configurações salvas', 'As mudanças já valem para as próximas operações.');
    } catch (error) {
      toastError(error);
    } finally {
      saveButton.classList.remove('is-loading');
    }
  });

  mount(
    host,
    pageHead({
      eyebrow: 'Gestão',
      title: 'Configurações',
      sub: 'Dados da loja, regras de operação e banco de dados local',
      actions: [saveButton],
    }),
    h(
      'div',
      { class: 'grid grid--2' },
      card({
        title: 'Dados da loja',
        sub: 'Aparecem no comprovante e no topo do sistema',
        iconName: 'store',
        body: h(
          'div',
          { class: 'form-grid' },
          field({ label: 'Nome da loja', required: true, control: storeName, className: 'span-full' }),
          field({ label: 'CNPJ / CPF', control: storeDocument }),
          field({ label: 'Telefone', control: storePhone }),
          field({ label: 'Endereço', control: storeAddress, className: 'span-full' }),
          field({ label: 'Slogan', control: storeSlogan, className: 'span-full' }),
        ),
      }),
      card({
        title: 'Comprovante',
        sub: 'Mensagem impressa no rodapé (bobina 80 mm)',
        iconName: 'receipt',
        body: h(
          'div',
          { class: 'stack', style: { gap: '14px' } },
          field({ label: 'Rodapé do comprovante', control: receiptFooter }),
          h(
            'div',
            { class: 'row-3', style: { flexWrap: 'wrap' } },
            chip('80 mm', 'outline'),
            chip('Não fiscal', 'amber'),
            chip('EPSON / Daruma / Elgin / Bematech', 'outline'),
          ),
        ),
      }),
      card({
        title: 'Regras de operação',
        sub: 'Comportamento da frente de caixa',
        iconName: 'settings',
        body: h(
          'div',
          { class: 'stack', style: { gap: '14px' } },
          lowStockAlert,
          allowNegative,
          cashRequired,
          operatorDiscount,
          h('div', { class: 'field', style: { maxWidth: '220px' } }, h('span', { class: 'field__label' }, 'Desconto máximo do operador (%)'), maxDiscount),
          autoPrint,
        ),
      }),
      card({
        title: 'Banco de dados local',
        sub: 'Todos os dados ficam nesta máquina',
        iconName: 'database',
        body: h(
          'div',
          { class: 'stack', style: { gap: '14px' } },
          h(
            'div',
            { class: 'stack', style: { gap: '6px' } },
            infoRow('Arquivo', dbInfo?.path || '—'),
            infoRow('Pasta de dados', dbInfo?.dataDir || store.app.dataDir || '—'),
            infoRow('Tamanho', `${dbInfo?.sizeLabel || '—'} (+ ${dbInfo?.walLabel || '0 B'} de log)`),
            infoRow('Versão do esquema', `v${dbInfo?.schemaVersion ?? '—'}`),
          ),
          dbInfo
            ? h(
                'div',
                { class: 'row-3', style: { flexWrap: 'wrap' } },
                chip(`${dbInfo.counts.products} produtos`, 'sky'),
                chip(`${dbInfo.counts.customers} clientes`, 'green'),
                chip(`${dbInfo.counts.sales} vendas`, 'violet'),
                chip(`${dbInfo.counts.users} usuários`, 'amber'),
              )
            : null,
          h(
            'div',
            { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
            h('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: backup }, icon('download', { size: 15 }), 'Fazer backup'),
            h('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: openFolder }, icon('store', { size: 15 }), 'Abrir pasta'),
            h(
              'button',
              { class: 'btn btn--sm', type: 'button', style: { color: 'var(--danger)' }, onClick: resetData },
              icon('trash', { size: 15 }),
              'Limpar dados',
            ),
          ),
          alert({
            tone: 'info',
            title: 'Backup',
            text: 'O backup gera uma cópia consistente do banco. Guarde o arquivo em outro local (pendrive ou nuvem) para não perder o histórico.',
          }),
        ),
      }),
    ),
    card({
      title: 'Sobre o sistema',
      sub: 'Identificação da instalação',
      iconName: 'info',
      body: h(
        'div',
        { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' } },
        infoRow('Versão do PDV', appInfo.version || '1.0.0'),
        infoRow('Electron', appInfo.electron || '—'),
        infoRow('Node.js', appInfo.node || '—'),
        infoRow('Plataforma', appInfo.platform || '—'),
        infoRow('Modo', appInfo.isPackaged ? 'Instalado' : 'Desenvolvimento'),
        infoRow('Banco', 'SQLite local (WAL)'),
      ),
    }),
  );

  // ---------------------------------------------------------------- ações

  async function backup() {
    try {
      const result = await api.call('admin.backup');
      if (result && result.ok) toast.success('Backup criado', result.path);
      else if (result && result.canceled) toast.info('Backup cancelado');
      else toast.warning('Não foi possível criar o backup', result?.error || '');
    } catch (error) {
      toastError(error);
    }
  }

  async function openFolder() {
    try {
      await api.call('admin.openDataFolder');
    } catch (error) {
      toastError(error);
    }
  }

  async function resetData() {
    const confirmed = await confirmDialog({
      title: 'Limpar todos os dados',
      message:
        'Isto apaga vendas, caixa, produtos, clientes e usuários, restaurando o catálogo de demonstração. Um backup é criado antes da limpeza.',
      confirmLabel: 'Continuar',
      tone: 'danger',
      input: { label: 'Digite APAGAR para confirmar', placeholder: 'APAGAR' },
    });
    if (!confirmed) return;
    try {
      const result = await api.call('admin.resetData', { confirm: String(confirmed) });
      if (result && result.ok === false) {
        toast.warning('Não foi possível limpar', result.error || '');
        return;
      }
      toast.success('Dados apagados', 'Você será redirecionado para o login.');
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      toastError(error);
    }
  }
}

// ------------------------------------------------------------------ helpers

function input(value = '', placeholder = '') {
  const el = h('input', { class: 'input', type: 'text', placeholder });
  el.value = value || '';
  return el;
}

function textarea(value = '', placeholder = '') {
  const el = h('textarea', { class: 'textarea', rows: 3, placeholder });
  el.value = value || '';
  return el;
}

function toggle(checked, label) {
  const el = h('input', { type: 'checkbox', checked });
  return h('label', { class: 'switch' }, el, h('span', { style: { fontSize: '13px', fontWeight: '550' } }, label));
}

function infoRow(label, value) {
  return h(
    'div',
    { class: 'stack', style: { gap: '1px', minWidth: '0' } },
    h('span', { class: 'summary-strip__label' }, label),
    h('span', { style: { fontSize: '13px', fontWeight: '600', wordBreak: 'break-all' } }, value),
  );
}
