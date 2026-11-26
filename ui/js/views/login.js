import { h, mount } from '../dom.js';
import { icon } from '../icons.js';
import { errorMessage } from '../api.js';
import { store } from '../store.js';

/**
 * Tela de acesso. Também é o "cartão de visitas" do produto:
 * a coluna esquerda reaproveita a narrativa da apresentação do sistema.
 */

const FEATURES = [
  {
    iconName: 'cart',
    title: 'Frente de caixa',
    text: 'Busca por nome ou código de barras, carrinho, desconto e cálculo de troco.',
  },
  {
    iconName: 'wallet',
    title: 'Controle operacional',
    text: 'Abertura e fechamento de caixa, sangrias, suprimentos e conferência de valores.',
  },
  {
    iconName: 'chart',
    title: 'Gestão do negócio',
    text: 'Produtos, estoque, clientes, usuários, histórico e relatórios em um só lugar.',
  },
];

export function render(root, { onSubmit }) {
  const errorBox = h('div', { class: 'login__error', role: 'alert' });
  const userInput = h('input', {
    class: 'input',
    id: 'login-user',
    type: 'text',
    autocomplete: 'username',
    placeholder: 'seu usuário',
    'aria-label': 'Usuário',
    'data-autofocus': 'true',
  });
  const passwordInput = h('input', {
    class: 'input',
    id: 'login-pass',
    type: 'password',
    autocomplete: 'current-password',
    placeholder: '••••••',
    'aria-label': 'Senha',
  });
  const submitButton = h('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit' }, 'Entrar no PDV');

  const form = h(
    'form',
    {
      class: 'login__form',
      onSubmit: async (event) => {
        event.preventDefault();
        errorBox.classList.remove('is-visible');
        const username = userInput.value.trim();
        const password = passwordInput.value;
        if (!username || !password) {
          errorBox.textContent = 'Informe o usuário e a senha para continuar.';
          errorBox.classList.add('is-visible');
          (username ? passwordInput : userInput).focus();
          return;
        }
        submitButton.classList.add('is-loading');
        submitButton.disabled = true;
        try {
          await onSubmit({ username, password });
        } catch (error) {
          errorBox.textContent = errorMessage(error);
          errorBox.classList.add('is-visible');
          passwordInput.value = '';
          passwordInput.focus();
        } finally {
          submitButton.classList.remove('is-loading');
          submitButton.disabled = false;
        }
      },
    },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'login-user' }, 'Usuário'),
      h(
        'div',
        { class: 'input-wrap' },
        h('span', { class: 'input-wrap__icon' }, icon('user', { size: 17 })),
        userInput,
      ),
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'login-pass' }, 'Senha'),
      h(
        'div',
        { class: 'input-wrap' },
        h('span', { class: 'input-wrap__icon' }, icon('lock', { size: 17 })),
        passwordInput,
      ),
    ),
    errorBox,
    submitButton,
  );

  const aside = h(
    'aside',
    { class: 'login__aside' },
    h(
      'div',
      { class: 'login__aside-content' },
      h(
        'div',
        { class: 'login__brand' },
        h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('store', { size: 20 })),
        h(
          'div',
          { class: 'brand-text' },
          h('strong', { style: { fontSize: '18px' } }, 'PDV Offline'),
          h('span', null, 'Ponto de venda local'),
        ),
      ),
      h('p', { class: 'eyebrow' }, 'Sistema de ponto de venda'),
      h('h1', { class: 'login__headline' }, 'Vendas, caixa e gestão em uma única solução.'),
      h(
        'p',
        { class: 'login__lead' },
        'Uma operação simples, organizada e preparada para funcionar sem depender da internet — o banco de dados fica nesta máquina.',
      ),
      h(
        'div',
        { class: 'login__features' },
        ...FEATURES.map((feature) =>
          h(
            'div',
            { class: 'login__feature' },
            h('span', { class: 'login__feature-icon' }, icon(feature.iconName, { size: 17 })),
            h(
              'div',
              null,
              h('div', { class: 'login__feature-title' }, feature.title),
              h('div', { class: 'login__feature-text' }, feature.text),
            ),
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'login__aside-foot' },
      icon('wifiOff', { size: 15 }),
      h('span', null, 'Operação 100% local • dados em SQLite nesta máquina'),
    ),
  );

  const panel = h(
    'div',
    { class: 'login__panel' },
    h(
      'div',
      { class: 'login__card' },
      h('h2', { class: 'login__card-title' }, 'Acessar o sistema'),
      h('p', { class: 'login__card-sub' }, 'Informe suas credenciais para abrir a operação do dia.'),
      form,
      h(
        'div',
        { class: 'login__hint' },
        h('strong', null, 'Primeiro acesso?'),
        ' O usuário ',
        h('strong', null, 'admin'),
        ' com a senha ',
        h('strong', null, 'admin'),
        ' é criado automaticamente. Troque a senha em Minha conta após entrar.',
      ),
    ),
  );

  mount(root, h('div', { class: 'login' }, aside, panel));
  window.setTimeout(() => userInput.focus(), 60);
}

/** Nome da loja é usado no rodapé da tela de login quando já hidratado. */
export function storeLabel() {
  return store.settings.store_name || 'PDV Offline';
}
