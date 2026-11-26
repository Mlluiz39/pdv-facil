import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, errorMessage } from '../api.js';
import { store } from '../store.js';
import { toast, toastError } from '../components/toast.js';
import { confirmDialog, openModal } from '../components/modal.js';
import { alert, card, chip, emptyState, field, kpi, pageHead, table } from '../components/ui.js';
import * as fmt from '../format.js';

/** Gestão de usuários e perfis de acesso (somente administrador). */

const STATE = { items: [] };

export async function render(host, ctx) {
  const tableHost = h('div');
  const statsHost = h('div', { class: 'grid grid--kpi' });

  mount(
    host,
    pageHead({
      eyebrow: 'Gestão',
      title: 'Usuários e acessos',
      sub: 'Administrador controla tudo; operador realiza vendas e caixa',
      actions: [
        h(
          'button',
          { class: 'btn btn--primary', type: 'button', onClick: () => userModal(null) },
          icon('plus', { size: 16 }),
          'Novo usuário',
        ),
      ],
    }),
    statsHost,
    h(
      'div',
      { class: 'grid grid--dash' },
      card({
        title: 'Equipe',
        sub: 'Perfis, situação e desempenho no mês',
        iconName: 'users',
        flush: true,
        body: tableHost,
      }),
      h(
        'div',
        { class: 'stack' },
        card({
          title: 'Permissões dos perfis',
          sub: 'O que cada perfil pode fazer',
          iconName: 'shield',
          body: h(
            'div',
            { class: 'stack', style: { gap: '14px' } },
            permissionBlock('Administrador', 'brand', [
              'Vendas, cancelamento e descontos sem limite',
              'Cadastro de produtos, clientes e usuários',
              'Ajustes de estoque e configurações do sistema',
              'Todos os relatórios e exportações',
            ]),
            permissionBlock('Operador', 'sky', [
              'Registrar vendas e vincular clientes',
              'Abrir, movimentar e fechar o caixa',
              'Consultar produtos, histórico e relatórios',
              'Cadastrar e editar clientes',
            ]),
          ),
        }),
        alert({
          tone: 'info',
          title: 'Senhas',
          text: 'As senhas são guardadas com hash scrypt e nunca saem do banco local. O administrador pode redefinir a senha de qualquer usuário.',
        }),
      ),
    ),
  );

  await reload();

  async function reload() {
    try {
      const { items } = await api.call('admin.users.list');
      STATE.items = items;
      renderStats();
      renderTable();
    } catch (error) {
      mount(tableHost, emptyState({ iconName: 'alert', title: 'Não foi possível carregar usuários', text: errorMessage(error) }));
    }
  }

  function renderStats() {
    const admins = STATE.items.filter((user) => user.role === 'admin' && user.active).length;
    const operadores = STATE.items.filter((user) => user.role === 'operador' && user.active).length;
    const sales = STATE.items.reduce((acc, user) => acc + user.salesMonth, 0);
    mount(
      statsHost,
      kpi({ tone: 'brand', iconName: 'shield', label: 'Administradores', value: String(admins), foot: 'Acesso total ao sistema' }),
      kpi({ tone: 'sky', iconName: 'user', label: 'Operadores ativos', value: String(operadores), foot: 'Frente de caixa e cadastros' }),
      kpi({ tone: 'green', iconName: 'receipt', label: 'Vendas no mês', value: String(sales), foot: 'Somadas entre a equipe' }),
    );
  }

  function renderTable() {
    if (!STATE.items.length) {
      mount(tableHost, emptyState({ iconName: 'users', title: 'Nenhum usuário', text: 'Cadastre o primeiro usuário.' }));
      return;
    }
    mount(
      tableHost,
      table({
        columns: [
          {
            label: 'Usuário',
            render: (user) =>
              h(
                'div',
                { class: 'row-3' },
                h('span', { class: `avatar ${user.role === 'admin' ? 'avatar--amber' : 'avatar--sky'}` }, fmt.initials(user.name)),
                h(
                  'div',
                  null,
                  h('div', { class: 'cell-main' }, user.name),
                  h('div', { class: 'cell-sub' }, `@${user.username}`),
                ),
              ),
          },
          {
            label: 'Perfil',
            render: (user) => chip(user.roleLabel, user.role === 'admin' ? 'brand' : 'sky'),
          },
          { label: 'Vendas no mês', render: (user) => String(user.salesMonth), align: 'center' },
          {
            label: 'Último acesso',
            render: (user) => (user.lastLoginAt ? fmt.dateTime(user.lastLoginAt) : 'nunca'),
            align: 'center',
          },
          {
            label: 'Situação',
            align: 'center',
            render: (user) => (user.active ? chip('Ativo', 'green') : chip('Inativo', 'outline')),
          },
          {
            label: '',
            align: 'right',
            render: (user) =>
              h(
                'div',
                { class: 'row-3', style: { justifyContent: 'flex-end' } },
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Redefinir senha',
                    'aria-label': `Redefinir senha de ${user.name}`,
                    onClick: () => passwordModal(user),
                  },
                  icon('lock', { size: 15 }),
                ),
                h(
                  'button',
                  {
                    class: 'btn btn--sm btn--ghost',
                    type: 'button',
                    title: 'Editar usuário',
                    'aria-label': `Editar ${user.name}`,
                    onClick: () => userModal(user),
                  },
                  icon('pencil', { size: 15 }),
                ),
                user.id === store.user?.id
                  ? null
                  : h(
                      'button',
                      {
                        class: 'btn btn--sm btn--ghost',
                        type: 'button',
                        title: user.active ? 'Desativar usuário' : 'Ativar usuário',
                        'aria-label': `${user.active ? 'Desativar' : 'Ativar'} ${user.name}`,
                        style: user.active ? { color: 'var(--danger)' } : { color: 'var(--green)' },
                        onClick: () => toggleUser(user),
                      },
                      icon(user.active ? 'circleX' : 'checkCircle', { size: 15 }),
                    ),
              ),
          },
        ],
        rows: STATE.items,
      }),
    );
  }

  function permissionBlock(title, tone, items) {
    return h(
      'div',
      { class: 'stack', style: { gap: '6px' } },
      chip(title, tone),
      h(
        'ul',
        { class: 'stack', style: { gap: '4px' } },
        ...items.map((text) =>
          h('li', { class: 'row-3', style: { gap: '8px', fontSize: '13px', color: 'var(--ink-soft)' } }, icon('check', { size: 14 }), text),
        ),
      ),
    );
  }

  // ---------------------------------------------------------------- modais

  function userModal(user) {
    const editing = Boolean(user);
    const nameInput = h('input', { class: 'input', type: 'text', value: user?.name || '', 'data-autofocus': 'true' });
    const usernameInput = h('input', {
      class: 'input',
      type: 'text',
      value: user?.username || '',
      disabled: editing,
      placeholder: 'letras, números, ponto ou hífen',
    });
    const passwordInput = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', placeholder: 'mínimo 4 caracteres' });
    const roleSelect = h('select', { class: 'select' });
    roleSelect.replaceChildren(
      ...store.catalog.roles.map((role) => h('option', { value: role.id, selected: role.id === (user?.role || 'operador') }, role.label)),
    );
    const activeCheck = h('input', { type: 'checkbox', checked: user ? user.active : true });

    const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, editing ? 'Salvar alterações' : 'Criar usuário');

    const modal = openModal({
      title: editing ? 'Editar usuário' : 'Novo usuário',
      sub: editing ? `@${user.username}` : 'Defina perfil de acesso e senha inicial',
      size: 'md',
      body: h(
        'div',
        { class: 'stack', style: { gap: '16px' } },
        h(
          'div',
          { class: 'form-grid form-grid--2' },
          field({ label: 'Nome', required: true, control: nameInput, className: 'span-2' }),
          field({ label: 'Usuário de acesso', required: !editing, control: usernameInput, hint: editing ? 'Não pode ser alterado.' : '' }),
          field({ label: 'Perfil', control: roleSelect }),
          editing
            ? null
            : field({ label: 'Senha inicial', required: true, control: passwordInput }),
        ),
        editing ? null : h('p', { class: 'field__hint' }, 'O usuário poderá trocar a senha depois em Minha conta.'),
        editing
          ? h('label', { class: 'check' }, activeCheck, 'Usuário ativo')
          : null,
      ),
      footer: [
        h('div', { class: 'grow' }),
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      saveButton.classList.add('is-loading');
      try {
        if (editing) {
          await api.call('admin.users.update', {
            id: user.id,
            name: nameInput.value.trim(),
            role: roleSelect.value,
            active: activeCheck.checked,
          });
          toast.success('Usuário atualizado', nameInput.value.trim());
        } else {
          await api.call('admin.users.create', {
            name: nameInput.value.trim(),
            username: usernameInput.value.trim(),
            password: passwordInput.value,
            role: roleSelect.value,
          });
          toast.success('Usuário criado', nameInput.value.trim());
        }
        modal.close();
        await reload();
      } catch (error) {
        toastError(error);
      } finally {
        saveButton.classList.remove('is-loading');
      }
    });
  }

  function passwordModal(user) {
    const passwordInput = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'data-autofocus': 'true' });
    const saveButton = h('button', { class: 'btn btn--primary', type: 'button' }, 'Redefinir senha');

    const modal = openModal({
      title: 'Redefinir senha',
      sub: `${user.name} (@${user.username})`,
      size: 'sm',
      body: h(
        'div',
        { class: 'stack', style: { gap: '14px' } },
        field({ label: 'Nova senha', required: true, control: passwordInput, hint: 'Mínimo de 4 caracteres.' }),
        alert({ tone: 'info', text: 'Avise o usuário sobre a nova senha; ela não pode ser consultada depois.' }),
      ),
      footer: [
        h('button', { class: 'btn btn--outline', type: 'button', onClick: () => modal.close() }, 'Cancelar'),
        h('div', { class: 'grow' }),
        saveButton,
      ],
    });

    saveButton.addEventListener('click', async () => {
      saveButton.classList.add('is-loading');
      try {
        await api.call('admin.users.setPassword', { id: user.id, password: passwordInput.value });
        modal.close();
        toast.success('Senha redefinida', user.name);
      } catch (error) {
        toastError(error);
      } finally {
        saveButton.classList.remove('is-loading');
      }
    });
  }

  async function toggleUser(user) {
    const confirmed = await confirmDialog({
      title: user.active ? 'Desativar usuário' : 'Ativar usuário',
      message: user.active
        ? `"${user.name}" não poderá mais entrar no sistema. O histórico de vendas é preservado.`
        : `"${user.name}" voltará a ter acesso ao sistema.`,
      confirmLabel: user.active ? 'Desativar' : 'Ativar',
      tone: user.active ? 'danger' : 'success',
    });
    if (!confirmed) return;
    try {
      await api.call('admin.users.update', { id: user.id, active: !user.active });
      toast.success(user.active ? 'Usuário desativado' : 'Usuário ativado', user.name);
      await reload();
    } catch (error) {
      toastError(error);
    }
  }
}
