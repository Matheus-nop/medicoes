import Link from "next/link";
import { Aviso } from "@/components/ui";

/** Um BM do mês que não achou região no controle (`boletins_no_controle`, 0029). */
export interface BoletimFora {
  boletim_id: number;
  numero: string;
  base: string | null;
  referencia: string | null;
  regional: string | null;
}

/**
 * A manutenção do mês vem dos boletins — e o BM cuja base não tem regional no
 * cadastro, ou tem uma que não é região do controle, fica de fora da conta.
 * Aqui ele aparece, com o caminho para acertar: é no cadastro de bases.
 */
export function BoletinsFora({ boletins, periodo }: { boletins: BoletimFora[]; periodo: string }) {
  if (boletins.length === 0) return null;
  return (
    <Aviso tom="erro">
      {boletins.length} BM(s) de {periodo.toLowerCase()} não entraram na manutenção do controle, porque a
      base não tem uma regional que seja região deste controle:{" "}
      {boletins.map((b, n) => (
        <span key={b.boletim_id}>
          {n > 0 && "; "}
          <Link href={`/boletins/${b.boletim_id}`} className="font-semibold underline">
            {b.numero}
          </Link>{" "}
          ({b.base ?? "sem base"}
          {b.regional ? ` · regional ${b.regional}` : " · sem regional"})
        </span>
      ))}
      . Acerte a regional no{" "}
      <Link href="/bases" className="font-semibold underline">
        cadastro de bases
      </Link>{" "}
      e ele entra sozinho.
    </Aviso>
  );
}
