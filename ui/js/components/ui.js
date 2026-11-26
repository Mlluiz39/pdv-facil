import { h } from '../dom.js';
import { icon, paymentIcons } from '../icons.js';
import * as fmt from '../format.js';

/** Blocos reutilizáveis da interface. */

/**
 * Campo de formulário com rótulo, dica e erro.
 * @param {{label?: string, hint?: string, required?: boolean, control: Node, error?: string, id?: string, class?: string}} options
 */
export function field({ label, hint, required = false, control, error, className = '' }) {
  return h(
    'div',
    { class: `field ${className}`.trim() },
    label
      ? h(
          'label',
          { class: 'field__label', for: control?.id || undefined },
          label,
          required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null,
        )
      : null,
    control,
    error ? h('div', { class: 'field__error' }, icon('alert', { size: 13 }), error) : null,
    !error && hint ? h('div', { class: 'field__hint' }, hint) : null,
  );
}

/** Entrada de texto simples. */
export function textField(options) {
  const {
    label,
    hint,
    required,
    value = '',
    placeholder = '',
    type = 'text',
    id,
    name,
    onInput,
    onEnter,
    autofocus,
    maxLength,
    inputMode,
    error,
    disabled,
    className = '',
  } = options;
  const control = h('input', {
    class: `input ${className}`.trim(),
    type,
    id,
    name,
    value,
    placeholder,
    disabled: disabled || undefined,
    autofocus: autofocus || undefined,
    maxlength: maxLength,
    inputmode: inputMode,
    autocomplete: 'off',
    'aria-invalid': error ? 'true' : undefined,
    'data-autofocus': autofocus ? 'true' : undefined,
    onInput,
    onKeydown: onEnter
      ? (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onEnter(event);
          }
        }
      : undefined,
  });
  return field({ label, hint, required, control, error });
}

/** Campo monetário (aceita vírgula). */
export function moneyField(options) {
  const { label, hint, required, value = '', placeholder = '0,00', id, onInput, onEnter, autofocus, disabled, error } = options;
  const control = h('input', {
    class: 'input input--money',
    type: 'text',
    inputmode: 'decimal',
    id,
    value,
    placeholder,
    disabled: disabled || undefined,
    autocomplete: 'off',
    'aria-invalid': error ? 'true' : undefined,
    'data-autofocus': autofocus ? 'true' : undefined,
    onInput,
    onKeydown: onEnter
      ? (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onEnter(event);
          }
        }
      : undefined,
  });
  return field({ label, hint, required, control, error });
}

/** Seleção. */
export function selectField(options) {
  const { label, hint, required, options: items = [], value, id, onChange, disabled, error } = options;
  const control = h(
    'select',
    {
      class: 'select',
      id,
      disabled: disabled || undefined,
      'aria-invalid': error ? 'true' : undefined,
      onChange,
    },
    ...items.map((item) =>
      h('option', { value: item.value ?? item.id, selected: String(item.value ?? item.id) === String(value) }, item.label),
    ),
  );
  return field({ label, hint, required, control, error });
}

/** Área de texto. */
export function textareaField(options) {
  const { label, hint, value = '', id, placeholder = '', rows = 3, onInput, required, error } = options;
  const control = h('textarea', {
    class: 'textarea',
    id,
    rows,
    placeholder,
    'aria-invalid': error ? 'true' : undefined,
    onInput,
  });
  control.value = value;
  return field({ label, hint, required, control, error });
}

/** Cartão com cabeçalho. */
export function card({ title, sub, actions = null, body, foot = null, flush = false, iconName = null, className = '' }) {
  return h(
    'section',
    { class: `card ${className}`.trim() },
    title
      ? h(
          'header',
          { class: 'card__head' },
          h(
            'div',
            null,
            h(
              'div',
              { class: 'card__title' },
              iconName ? icon(iconName, { size: 18 }) : null,
              title,
            ),
            sub ? h('div', { class: 'card__sub' }, sub) : null,
          ),
          actions ? h('div', { class: 'row-3' }, actions) : null,
        )
      : null,
    h('div', { class: `card__body ${flush ? 'card__body--flush' : ''}`.trim() }, body),
    foot ? h('footer', { class: 'card__foot' }, foot) : null,
  );
}

/** Indicador pastel do painel. */
export function kpi({ tone = 'sky', iconName = 'chart', label, value, foot = null }) {
  return h(
    'article',
    { class: `kpi kpi--${tone}` },
    h(
      'div',
      { class: 'kpi__top' },
      h('span', { class: 'kpi__label' }, label),
      h('span', { class: 'kpi__icon', 'aria-hidden': 'true' }, icon(iconName, { size: 17 })),
    ),
    h('strong', { class: 'kpi__value' }, value),
    foot ? h('div', { class: 'kpi__foot' }, foot) : null,
  );
}

/**
 * Cartão de indicador no formato da referência:
 * bloco pastel alto (162 px) com etiqueta, ícone e valor + rodapé branco.
 */
export function kpiCard({ tone = 'sky', iconName = 'chart', label, value, foot = null }) {
  return h(
    'article',
    { class: 'card kpi-card' },
    h(
      'div',
      { class: `kpi-card__pastel kpi--${tone}` },
      h(
        'div',
        { class: 'kpi-card__top' },
        h('span', { class: 'kpi__label' }, label),
        h('span', { class: 'kpi__icon', 'aria-hidden': 'true' }, icon(iconName, { size: 16 })),
      ),
      h('strong', { class: 'kpi-card__value' }, value),
    ),
    h('div', { class: 'kpi-card__foot' }, foot),
  );
}

/** Chip/etiqueta. */
export function chip(label, tone = '', iconName = null) {
  return h(
    'span',
    { class: `chip ${tone ? `chip--${tone}` : ''}`.trim() },
    iconName ? icon(iconName, { size: 13 }) : null,
    label,
  );
}

/** Estado vazio. */
export function emptyState({ iconName = 'package', title, text = '', action = null }) {
  return h(
    'div',
    { class: 'empty' },
    h('div', { class: 'empty__icon' }, icon(iconName, { size: 24 })),
    h('div', { class: 'empty__title' }, title),
    text ? h('p', { class: 'empty__text' }, text) : null,
    action,
  );
}

/** Avatar com iniciais. */
export function avatar(name, tone = '') {
  return h('span', { class: `avatar ${tone ? `avatar--${tone}` : ''}`.trim(), 'aria-hidden': 'true' }, fmt.initials(name));
}

/** Tecla. */
export function keycap(label) {
  return h('kbd', null, label);
}

/**
 * Tabela com cabeçalho e corpo montados a partir de colunas.
 * @param {{columns: Array<{key?: string, label: string, align?: 'left'|'right'|'center', render: Function, width?: string}>,
 *          rows: Array<object>, empty?: Node|string, onRowClick?: Function, compact?: boolean}} options
 */
export function table({ columns, rows, empty = null, onRowClick = null, compact = false }) {
  if (!rows.length && empty) return empty;

  const head = h(
    'thead',
    null,
    h(
      'tr',
      null,
      ...columns.map((column) =>
        h('th', { class: column.align === 'right' ? 'right' : column.align === 'center' ? 'center' : '', style: column.width ? { width: column.width } : null }, column.label),
      ),
    ),
  );

  const body = h(
    'tbody',
    null,
    ...rows.map((row, index) =>
      h(
        'tr',
        {
          class: onRowClick ? 'is-clickable' : '',
          tabindex: onRowClick ? '0' : null,
          onClick: onRowClick ? () => onRowClick(row) : null,
          onKeydown: onRowClick
            ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onRowClick(row);
                }
              }
            : null,
        },
        ...columns.map((column) =>
          h(
            'td',
            { class: column.align === 'right' ? 'right num' : column.align === 'center' ? 'center' : '' },
            column.render(row, index),
          ),
        ),
      ),
    ),
  );

  return h(
    'div',
    { class: 'table-wrap' },
    h('table', { class: `table ${compact ? 'table--compact' : ''}`.trim() }, head, body),
  );
}

/** Badge de status de venda. */
export function statusBadge(status, label) {
  const tone = status === 'cancelada' ? 'danger' : 'green';
  return chip(label, tone);
}

/** Selo da forma de pagamento. */
export function paymentBadge(methodId, label) {
  const toneMap = { dinheiro: 'green', pix: 'sky', debito: 'violet', credito: 'indigo', voucher: 'amber' };
  return h(
    'span',
    { class: `chip chip--${toneMap[methodId] || 'outline'}` },
    icon(paymentIcons[methodId] || 'dollar', { size: 13 }),
    label || methodId,
  );
}

/**
 * Gráfico de barras verticais.
 * @param {Array<{label: string, totalCents: number, total: string, count: number, weekday?: string, fullLabel: string}>} series
 */
export function barChart(series) {
  const max = Math.max(1, ...series.map((item) => item.totalCents));
  const lastIndex = series.length - 1;
  return h(
    'div',
    { class: 'bars', role: 'img', 'aria-label': 'Vendas dos últimos dias' },
    ...series.map((item, index) =>
      h(
        'div',
        { class: `bar ${index === lastIndex ? 'bar--today' : ''}`.trim(), title: `${item.fullLabel}: ${item.total}` },
        h(
          'div',
          { class: 'bar__track' },
          h('div', {
            class: 'bar__fill',
            style: { height: `${Math.max(3, Math.round((item.totalCents / max) * 100))}%` },
          }),
          h('span', { class: 'bar__value' }, item.count ? item.total : ''),
        ),
        h('span', { class: 'bar__label' }, item.weekday || item.label),
      ),
    ),
  );
}

/**
 * Lista de barras horizontais (ranking).
 * @param {Array<{label: string, value: string, weight: number, tone?: string}>} items
 */
export function hbarList(items) {
  const max = Math.max(1, ...items.map((item) => item.weight));
  return h(
    'div',
    { class: 'hbar', style: { gap: '12px' } },
    ...items.map((item) =>
      h(
        'div',
        { class: 'hbar__row' },
        h('span', { class: 'hbar__label' }, item.label),
        h('span', { class: 'hbar__value' }, item.value),
        h(
          'div',
          { class: 'hbar__track', style: { gridColumn: '1 / -1' } },
          h('div', {
            class: `hbar__fill ${item.tone ? `hbar__fill--${item.tone}` : ''}`.trim(),
            style: { width: `${Math.max(3, Math.round((item.weight / max) * 100))}%` },
          }),
        ),
      ),
    ),
  );
}

/**
 * Donut de participação por forma de pagamento.
 * @param {Array<{label: string, totalCents: number, total: string, percent: number, tone: string}>} items
 */
export function donutChart(items, centerLabel = 'Total') {
  const colors = {
    sky: '#0d7ea8',
    green: '#1a6f45',
    violet: '#6c4bb6',
    indigo: '#3f4fa8',
    amber: '#a4690a',
    brand: '#c2541f',
    rose: '#b5344a',
  };
  const total = items.reduce((acc, item) => acc + item.totalCents, 0);
  let cursor = 0;
  const stops = items.map((item) => {
    const from = cursor;
    cursor += total ? (item.totalCents / total) * 100 : 0;
    return `${colors[item.tone] || '#d9622b'} ${from.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });

  const donut = h(
    'div',
    {
      class: 'donut',
      role: 'img',
      'aria-label': items.map((item) => `${item.label}: ${item.total}`).join(', '),
      style: { background: stops.length ? `conic-gradient(${stops.join(', ')})` : 'conic-gradient(var(--canvas-deep) 0 100%)' },
    },
    h(
      'div',
      { class: 'donut__center' },
      h('div', null, h('strong', null, items.length ? fmt.money(total) : '—'), h('span', null, centerLabel)),
    ),
  );

  return h(
    'div',
    { class: 'row', style: { gap: '18px', alignItems: 'center' } },
    donut,
    h(
      'div',
      { class: 'legend grow' },
      ...items.map((item) =>
        h(
          'div',
          { class: 'legend__item' },
          h('span', { class: 'legend__dot', style: { background: colors[item.tone] || '#d9622b' } }),
          h('span', { class: 'truncate' }, item.label),
          h('span', { class: 'legend__value' }, item.total),
        ),
      ),
      items.length ? null : h('span', { class: 'faint', style: { fontSize: '13px' } }, 'Nenhum pagamento no período.'),
    ),
  );
}

/** Cabeçalho de página com título, subtítulo e ações. */
export function pageHead({ title, sub = '', actions = null, eyebrow = null }) {
  return h(
    'div',
    { class: 'page-head' },
    h(
      'div',
      { class: 'page-head__text' },
      eyebrow ? h('div', { class: 'eyebrow', style: { marginBottom: '4px' } }, eyebrow) : null,
      h('h1', { class: 'page-head__title' }, title),
      sub ? h('p', { class: 'page-head__sub' }, sub) : null,
    ),
    actions ? h('div', { class: 'toolbar' }, actions) : null,
  );
}

/** Faixa de resumo numérico. */
export function summaryStrip(items) {
  return h(
    'div',
    { class: 'summary-strip' },
    ...items.map((item) =>
      h(
        'div',
        { class: 'summary-strip__item' },
        h('span', { class: 'summary-strip__label' }, item.label),
        h('span', { class: 'summary-strip__value', style: item.tone ? { color: item.tone } : null }, item.value),
      ),
    ),
  );
}

/** Aviso inline. */
export function alert({ tone = 'info', title = '', text = '', action = null }) {
  const iconName = tone === 'danger' ? 'alert' : tone === 'success' ? 'checkCircle' : tone === 'warning' ? 'alert' : 'info';
  const alertTone = tone === 'warning' ? '' : tone;
  return h(
    'div',
    { class: `alert ${alertTone ? `alert--${alertTone}` : ''}`.trim(), role: tone === 'danger' ? 'alert' : 'status' },
    icon(iconName, { size: 18 }),
    h(
      'div',
      { class: 'grow', style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
      title ? h('strong', null, title) : null,
      text ? h('span', null, text) : null,
    ),
    action,
  );
}

/** Bloco de carregamento (esqueleto). */
export function skeleton(height = 120) {
  return h('div', {
    class: 'card',
    style: {
      height: `${height}px`,
      background: 'linear-gradient(100deg, var(--surface-sunken), var(--surface), var(--surface-sunken))',
      animation: 'fade-in 900ms ease-in-out infinite alternate',
    },
  });
}

/** Lista de itens (timeline/movimentações). */
export function listItem({ iconName, title, meta, value, tone = '' }) {
  return h(
    'div',
    { class: 'list__item' },
    h('div', { class: 'list__icon' }, icon(iconName, { size: 16 })),
    h('div', { class: 'list__body' }, h('div', { class: 'list__title' }, title), meta ? h('div', { class: 'list__meta' }, meta) : null),
    value ? h('div', { class: `list__value ${tone === 'in' ? 'list__value--in' : tone === 'out' ? 'list__value--out' : ''}`.trim() }, value) : null,
  );
}

/** Grade de períodos rápidos (datas). */
export function periodPills({ from, to, onChange, options = [] }) {
  const defaults = [
    { id: 'today', label: 'Hoje' },
    { id: 'yesterday', label: 'Ontem' },
    { id: 'week', label: '7 dias' },
    { id: 'month', label: 'Este mês' },
    { id: 'lastMonth', label: 'Mês anterior' },
  ];
  const all = options.length ? options : defaults;
  const host = h('div', { class: 'pills' });
  const isActive = (id) => {
    const today = fmt.today();
    if (id === 'today') return from === today && to === today;
    if (id === 'yesterday') {
      const yesterday = fmt.addDays(today, -1);
      return from === yesterday && to === yesterday;
    }
    if (id === 'week') return from === fmt.addDays(today, -6) && to === today;
    if (id === 'month') return from === fmt.startOfMonth(today) && to === today;
    if (id === 'lastMonth') {
      const lastMonthRef = fmt.addDays(fmt.startOfMonth(today), -1);
      return from === fmt.startOfMonth(lastMonthRef) && to === fmt.endOfMonth(lastMonthRef);
    }
    return false;
  };
  const render = () => {
    host.replaceChildren(
      ...all.map((option) =>
        h(
          'button',
          {
            type: 'button',
            class: `pill ${isActive(option.id) ? 'is-active' : ''}`.trim(),
            onClick: () => onChange(rangeFor(option.id)),
          },
          option.label,
        ),
      ),
    );
  };
  render();
  return { el: host, refresh: render };
}

/** Calcula o intervalo de um período pré-definido. */
export function rangeFor(id) {
  const today = fmt.today();
  if (id === 'today') return { from: today, to: today };
  if (id === 'yesterday') {
    const yesterday = fmt.addDays(today, -1);
    return { from: yesterday, to: yesterday };
  }
  if (id === 'week') return { from: fmt.addDays(today, -6), to: today };
  if (id === 'month') return { from: fmt.startOfMonth(today), to: today };
  if (id === 'lastMonth') {
    const lastMonthRef = fmt.addDays(fmt.startOfMonth(today), -1);
    return { from: fmt.startOfMonth(lastMonthRef), to: fmt.endOfMonth(lastMonthRef) };
  }
  return { from: today, to: today };
}
