// Ícones de linha, desenhados à mão, os mesmos do Estoque. Sem biblioteca: são
// duas formas, e uma dependência de ícones traz duas mil.

type Props = { className?: string };

function Desenho({
  children,
  className = "size-full",
}: Props & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {children}
    </svg>
  );
}

const svg = (d: React.ReactNode) =>
  function Icone({ className = "size-full" }: Props) {
    return <Desenho className={className}>{d}</Desenho>;
  };

export const IconeMedicoes = svg(
  <>
    <path d="M9 3.5h6v2.5H9z" />
    <path d="M9 4.75H7.5A1.5 1.5 0 0 0 6 6.25V19a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V6.25a1.5 1.5 0 0 0-1.5-1.5H15" />
    <path d="M9 10h3.5M9 13.5h3.5M9 17h3.5" />
    <path d="M15 10h.01M15 13.5h.01M15 17h.01" />
  </>,
);

// A prancheta com o relógio: o boletim que ainda está recebendo OMs.
export const IconeAbertos = svg(
  <>
    <path d="M9 3.5h6v2.5H9z" />
    <path d="M9 4.75H7.5A1.5 1.5 0 0 0 6 6.25V19a1.5 1.5 0 0 0 1.5 1.5h3.5M15 4.75h1.5A1.5 1.5 0 0 1 18 6.25V10" />
    <path d="M9 10h4M9 13.5h2" />
    <circle cx="16.5" cy="16.5" r="4" />
    <path d="M16.5 14.5v2l1.3 1.2" />
  </>,
);

export const IconePainel = svg(
  <>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </>,
);

export const IconeLancar = svg(
  <>
    <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
    <path d="M3.5 9h17M3.5 14.5h17M9.5 4v16M15 4v16" />
  </>,
);

/** A medição de locação: a máquina com o calendário do mês. */
export const IconeLocacao = svg(
  <>
    <rect x="3" y="5" width="12" height="11" rx="1.5" />
    <path d="M3 9h12M7 3.5v3M11 3.5v3" />
    <circle cx="17.5" cy="17.5" r="3.5" />
    <path d="M17.5 15.8v1.9l1.2.8" />
  </>,
);

export const IconeReceber = svg(
  <>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.6" />
    <path d="M6 9.5v.01M18 14.5v.01" />
  </>,
);

export const IconeBase = svg(
  <>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </>,
);

export const IconeArquivo = svg(
  <>
    <path d="M3.5 7.5h17v11a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z" />
    <path d="M2.5 4.5h19v3h-19z" />
    <path d="M10 11.5h4" />
  </>,
);

// A folha do contrato com a assinatura no pé.
export const IconeContrato = svg(
  <>
    <path d="M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5z" />
    <path d="M14 3.5v4h4" />
    <path d="M9 10.5h6M9 13.5h4" />
    <path d="M9 17.5c.8-.9 1.4-.9 1.9 0s1 .9 1.6 0 1.1-.9 1.5-.2" />
  </>,
);

// A folha com a foto no meio: o relatório de manutenção que vai com a OM.
export const IconeRelatorio = svg(
  <>
    <path d="M6 3.5h12A1.5 1.5 0 0 1 19.5 5v14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5z" />
    <path d="M8 7h8v5.5H8z" />
    <path d="M8 11.5l2.5-2 2 1.5 1.5-1 2 1.5" />
    <path d="M8 15.5h8M8 18h5" />
  </>,
);

export const IconeUsuarios = svg(
  <>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
    <path d="M16 5.6a3.2 3.2 0 0 1 0 4.8M17.5 14.8c2 .6 3.2 2.3 3.2 4.7" />
  </>,
);


/** Pendentes de faturamento: a folha medida com o relógio — falta virar nota. */
export const IconePendentes = svg(
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4" />
    <path d="M14 3l5 5v2" />
    <path d="M8.5 8.5h4M8.5 12h2.5" />
    <circle cx="17" cy="17" r="4.5" />
    <path d="M17 15v2.2l1.4 1" />
  </>,
);
